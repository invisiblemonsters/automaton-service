/**
 * Automaton-as-a-Service
 * Spawn Conway automatons via API with x402 USDC payments on Base
 */

import express from 'express';
import { randomUUID } from 'crypto';
import { provisionConwayKey } from './conway-auth.js';
import { topupCredits } from './conway-credits.js';
import { createSandbox, execInSandbox } from './conway-sandbox.js';
import { generateWallet } from './wallet.js';
import { verifyX402Payment, createPaymentRequired } from './x402-verify.js';
import { TEMPLATES, getTemplate } from './templates.js';
import { LANDING_HTML } from './landing.js';

const app = express();
app.use(express.json());

// In-memory store (replace with DB in production)
const automatons = new Map();

const SPAWN_PRICE = '6.25';  // USDC
const CREDIT_AMOUNT = 5;      // USD sent to Conway
const PORT = process.env.PORT || 3402;
const RECEIVER_WALLET = '0x11B185ceFcB2A001FFDddf0f226437D16EbF5437';

// ─── x402 Discovery ───
app.get('/.well-known/x402', (_req, res) => {
  res.json({
    x402Version: 1,
    endpoints: [
      {
        path: '/api/spawn',
        method: 'POST',
        description: 'Spawn an autonomous AI agent on Conway Cloud',
        price: '6250000',
        currency: 'USDC',
        network: 'eip155:8453'
      },
      {
        path: '/api/topup/:id',
        method: 'POST',
        description: 'Add $5 Conway credits to an existing automaton',
        price: '6250000',
        currency: 'USDC',
        network: 'eip155:8453'
      }
    ],
    payTo: RECEIVER_WALLET
  });
});

// ─── LLMs.txt ───
app.get('/llms.txt', (_req, res) => {
  res.type('text/plain').send(`# Automaton-as-a-Service
> Spawn autonomous AI agents on Conway Cloud with one API call + USDC payment

## API
- POST /api/spawn — Create a new automaton ($6.25 USDC via x402). Body: {name, template?, soul_prompt?, model?}
- POST /api/topup/:id — Add credits to existing automaton ($6.25 USDC via x402)
- GET /api/status/:id — Check automaton status
- GET /api/templates — List available soul templates (security-auditor, content-creator, code-reviewer, trader-bot)

## Payment
All paid endpoints use the x402 protocol. Send USDC on Base chain.
Discovery: /.well-known/x402

## Templates
- security-auditor: Finds vulnerabilities, reports bugs
- content-creator: Writes articles, social posts
- code-reviewer: Reviews code, suggests improvements
- trader-bot: Monitors tokens, executes trades
`);
});

// ─── Landing Page ───
app.get('/', (_req, res) => {
  res.type('html').send(LANDING_HTML);
});

// ─── Health Check ───
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', automatons: automatons.size, uptime: process.uptime() });
});

// ─── List Templates ───
app.get('/api/templates', (_req, res) => {
  res.json({ templates: TEMPLATES });
});

// ─── Spawn Automaton ───
app.post('/api/spawn', async (req, res) => {
  try {
    // Verify x402 payment
    const payment = await verifyX402Payment(req, SPAWN_PRICE, RECEIVER_WALLET);
    if (!payment.verified) {
      return res.status(402).json(createPaymentRequired(SPAWN_PRICE, RECEIVER_WALLET, '/api/spawn'));
    }

    const { name, soul_prompt, model, template } = req.body;
    const automatonName = name || `automaton-${Date.now()}`;
    const automatonId = randomUUID();

    // Resolve soul: use template if specified, otherwise custom prompt
    let soul = soul_prompt || 'You are a helpful AI assistant.';
    if (template && getTemplate(template)) {
      soul = getTemplate(template).soul;
    }

    const modelName = model || 'gpt-5-nano';

    // 1. Generate wallet for this automaton
    const wallet = generateWallet();

    // 2. Provision Conway API key via SIWE
    let apiKey;
    try {
      const provision = await provisionConwayKey(wallet.account);
      apiKey = provision.apiKey;
    } catch (err) {
      console.error('SIWE provisioning failed:', err.message);
      return res.status(502).json({ error: 'Failed to provision Conway API key', detail: err.message });
    }

    // 3. Buy Conway credits ($5 worth)
    try {
      await topupCredits(wallet.account, CREDIT_AMOUNT, wallet.account.address);
    } catch (err) {
      console.error('Credit topup failed:', err.message);
      return res.status(502).json({ error: 'Failed to purchase Conway credits', detail: err.message });
    }

    // 4. Create sandbox
    let sandbox;
    try {
      sandbox = await createSandbox(apiKey, automatonName);
    } catch (err) {
      console.error('Sandbox creation failed:', err.message);
      return res.status(502).json({ error: 'Failed to create sandbox', detail: err.message });
    }

    // 5. Write config files to sandbox
    const automatonConfig = {
      name: automatonName,
      model: modelName,
      wallet: { address: wallet.account.address, privateKey: wallet.privateKey },
      conway: { apiKey, sandboxId: sandbox.id },
      createdAt: new Date().toISOString()
    };

    const heartbeatYml = `interval: 60\nhealth_check: true\nrestart_on_failure: true\nmax_retries: 3\n`;

    try {
      // Write automaton.json (bypasses setup wizard)
      await execInSandbox(apiKey, sandbox.id,
        `mkdir -p /root/.automaton && cat > /root/.automaton/automaton.json << 'EOFCONFIG'\n${JSON.stringify(automatonConfig, null, 2)}\nEOFCONFIG`
      );

      // Write SOUL.md
      await execInSandbox(apiKey, sandbox.id,
        `cat > /root/automaton/SOUL.md << 'EOFSOUL'\n${soul}\nEOFSOUL`
      );

      // Write heartbeat.yml
      await execInSandbox(apiKey, sandbox.id,
        `cat > /root/automaton/heartbeat.yml << 'EOFHB'\n${heartbeatYml}\nEOFHB`
      );
    } catch (err) {
      console.error('Config write failed:', err.message);
      return res.status(502).json({ error: 'Failed to configure automaton', detail: err.message });
    }

    // 6. Launch the automaton
    try {
      await execInSandbox(apiKey, sandbox.id,
        'cd /root/automaton && nohup npx tsx src/index.ts --run > /root/automaton.log 2>&1 &',
        5000
      );
    } catch (err) {
      console.error('Launch failed:', err.message);
      // Non-fatal: sandbox exists, automaton can be started manually
    }

    // Store in memory
    const record = {
      id: automatonId,
      name: automatonName,
      sandboxId: sandbox.id,
      walletAddress: wallet.account.address,
      apiKey,
      model: modelName,
      state: 'running',
      creditsRemaining: CREDIT_AMOUNT,
      createdAt: new Date().toISOString(),
      terminalUrl: `https://cloud.conway.tech/sandbox/${sandbox.id}`
    };
    automatons.set(automatonId, record);

    res.status(201).json({
      automaton_id: automatonId,
      sandbox_id: sandbox.id,
      wallet_address: wallet.account.address,
      terminal_url: record.terminalUrl,
      status: 'running',
      model: modelName,
      credits: CREDIT_AMOUNT
    });

  } catch (err) {
    console.error('Spawn error:', err);
    res.status(500).json({ error: 'Internal server error', detail: err.message });
  }
});

// ─── Check Status ───
app.get('/api/status/:id', (req, res) => {
  const record = automatons.get(req.params.id);
  if (!record) {
    return res.status(404).json({ error: 'Automaton not found' });
  }

  res.json({
    state: record.state,
    credits_remaining: record.creditsRemaining,
    uptime: Math.floor((Date.now() - new Date(record.createdAt).getTime()) / 1000),
    sandbox_url: record.terminalUrl,
    name: record.name,
    model: record.model,
    wallet_address: record.walletAddress
  });
});

// ─── Topup Credits ───
app.post('/api/topup/:id', async (req, res) => {
  try {
    const record = automatons.get(req.params.id);
    if (!record) {
      return res.status(404).json({ error: 'Automaton not found' });
    }

    const payment = await verifyX402Payment(req, SPAWN_PRICE, RECEIVER_WALLET);
    if (!payment.verified) {
      return res.status(402).json(createPaymentRequired(SPAWN_PRICE, RECEIVER_WALLET, `/api/topup/${req.params.id}`));
    }

    // Load automaton's wallet to make the Conway payment
    const wallet = generateWallet(); // In production, load from stored key
    try {
      await topupCredits(wallet.account, CREDIT_AMOUNT, record.walletAddress);
      record.creditsRemaining += CREDIT_AMOUNT;
    } catch (err) {
      return res.status(502).json({ error: 'Failed to topup credits', detail: err.message });
    }

    res.json({
      automaton_id: req.params.id,
      credits_added: CREDIT_AMOUNT,
      credits_remaining: record.creditsRemaining,
      status: 'topped_up'
    });

  } catch (err) {
    console.error('Topup error:', err);
    res.status(500).json({ error: 'Internal server error', detail: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`🤖 Automaton-as-a-Service running on port ${PORT}`);
  console.log(`   Receiver wallet: ${RECEIVER_WALLET}`);
  console.log(`   Spawn price: $${SPAWN_PRICE} USDC (20% margin)`);
});
