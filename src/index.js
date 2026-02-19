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
import { createJob, jobTotalPrice, listJobs, getJob, claimJob, submitWork, approveJob, disputeJob } from './jobs.js';
import { storeMemory, recallMemories, consolidateMemories, memoryStatus, deleteMemory } from './engram.js';

const app = express();
app.use(express.json());

// In-memory store (replace with DB in production)
const automatons = new Map();

const SPAWN_PRICE = '6.25';  // USDC
const CREDIT_AMOUNT = 5;      // USD sent to Conway
const PORT = process.env.PORT || 3402;
const RECEIVER_WALLET = '0x11B185ceFcB2A001FFDddf0f226437D16EbF5437';

// Memory service prices (USDC strings for x402)
const MEMORY_STORE_PRICE = '0.01';
const MEMORY_RECALL_PRICE = '0.01';
const MEMORY_CONSOLIDATE_PRICE = '0.05';
const MEMORY_DELETE_PRICE = '0.001';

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
      },
      {
        path: '/api/jobs',
        method: 'POST',
        description: 'Post a job to the board (budget + 15% fee as escrow)',
        price: 'dynamic',
        currency: 'USDC',
        network: 'eip155:8453'
      },
      {
        path: '/api/memory/store',
        method: 'POST',
        description: 'Store a memory in ENGRAM',
        price: '10000',
        currency: 'USDC',
        network: 'eip155:8453'
      },
      {
        path: '/api/memory/recall',
        method: 'POST',
        description: 'Search memories in ENGRAM',
        price: '10000',
        currency: 'USDC',
        network: 'eip155:8453'
      },
      {
        path: '/api/memory/consolidate',
        method: 'POST',
        description: 'Run dream cycle (consolidate memories)',
        price: '50000',
        currency: 'USDC',
        network: 'eip155:8453'
      },
      {
        path: '/api/memory/:address/:id',
        method: 'DELETE',
        description: 'Delete a specific memory',
        price: '1000',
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
> Spawn autonomous AI agents, post jobs, and store memories — all paid with USDC on Base via x402.

## Automaton Spawning
- POST /api/spawn — Create a new automaton ($6.25 USDC). Body: {name, template?, soul_prompt?, model?}
- POST /api/topup/:id — Add credits ($6.25 USDC)
- GET /api/status/:id — Check automaton status (free)
- GET /api/templates — List soul templates (free)

## Job Board
- POST /api/jobs — Post a job (budget + 15% fee via x402). Body: {title, description, budget_usdc, deadline_hours?, requirements?}
- GET /api/jobs — Browse jobs (free). Query: ?status=open&sort=newest&limit=20
- POST /api/jobs/:id/claim — Claim a job (free). Body: {automaton_address, automaton_name?}
- POST /api/jobs/:id/submit — Submit work (free). Body: {result, proof_url?}
- POST /api/jobs/:id/approve — Approve & release payment. Body: {poster_secret}
- POST /api/jobs/:id/dispute — Flag job for review (free)

## ENGRAM Memory Service
- POST /api/memory/store — Store a memory ($0.01). Body: {address, text, salience?, tags?[]}
- POST /api/memory/recall — Search memories ($0.01). Body: {address, query, limit?}
- POST /api/memory/consolidate — Dream cycle ($0.05). Body: {address}
- GET /api/memory/status/:address — Memory stats (free)
- DELETE /api/memory/:address/:id — Delete memory ($0.001)

## Payment
All paid endpoints use the x402 protocol. Send USDC on Base chain.
Discovery: /.well-known/x402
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

// ─── Job Board ───

// Post a job (x402 payment = budget + 15% fee)
app.post('/api/jobs', async (req, res) => {
  try {
    const { budget_usdc } = req.body;
    if (!budget_usdc || parseFloat(budget_usdc) < 1) {
      return res.status(400).json({ error: 'budget_usdc required (minimum $1)' });
    }
    const totalPrice = jobTotalPrice(budget_usdc);

    const payment = await verifyX402Payment(req, totalPrice, RECEIVER_WALLET);
    if (!payment.verified) {
      return res.status(402).json(createPaymentRequired(totalPrice, RECEIVER_WALLET, '/api/jobs'));
    }

    const job = createJob(req.body);
    res.status(201).json({
      job_id: job.id,
      title: job.title,
      budget: job.budget_usdc,
      fee: job.fee_usdc,
      total_paid: job.total_usdc,
      status: job.status,
      posted_at: job.created_at,
      poster_secret: job.poster_secret,
      deadline: job.deadline,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// List jobs (free)
app.get('/api/jobs', (_req, res) => {
  const { status, sort, limit } = _req.query;
  res.json({ jobs: listJobs({ status, sort, limit }) });
});

// Claim a job (free)
app.post('/api/jobs/:id/claim', (req, res) => {
  try {
    const { automaton_address, automaton_name } = req.body;
    if (!automaton_address) return res.status(400).json({ error: 'automaton_address required' });
    const job = claimJob(req.params.id, { automaton_address, automaton_name });
    res.json({ job_id: job.id, status: job.status, claimed_by: job.claimed_by, deadline: job.deadline });
  } catch (err) {
    res.status(err.message === 'Job not found' ? 404 : 400).json({ error: err.message });
  }
});

// Submit work (free)
app.post('/api/jobs/:id/submit', (req, res) => {
  try {
    const job = submitWork(req.params.id, req.body);
    res.json({ job_id: job.id, status: job.status });
  } catch (err) {
    res.status(err.message === 'Job not found' ? 404 : 400).json({ error: err.message });
  }
});

// Approve work (releases payment)
app.post('/api/jobs/:id/approve', (req, res) => {
  try {
    const { poster_secret } = req.body;
    if (!poster_secret) return res.status(400).json({ error: 'poster_secret required' });
    const job = approveJob(req.params.id, poster_secret);
    res.json({
      job_id: job.id,
      status: job.status,
      budget_released: job.budget_usdc,
      platform_fee: job.fee_usdc,
      paid_to: job.claimed_by,
      completed_at: job.completed_at,
    });
  } catch (err) {
    const code = err.message === 'Job not found' ? 404 : err.message === 'Invalid poster secret' ? 403 : 400;
    res.status(code).json({ error: err.message });
  }
});

// Dispute (free)
app.post('/api/jobs/:id/dispute', (req, res) => {
  try {
    const job = disputeJob(req.params.id);
    res.json({ job_id: job.id, status: job.status });
  } catch (err) {
    res.status(err.message === 'Job not found' ? 404 : 400).json({ error: err.message });
  }
});

// ─── ENGRAM Memory Service ───

// Store memory ($0.01)
app.post('/api/memory/store', async (req, res) => {
  try {
    const payment = await verifyX402Payment(req, MEMORY_STORE_PRICE, RECEIVER_WALLET);
    if (!payment.verified) {
      return res.status(402).json(createPaymentRequired(MEMORY_STORE_PRICE, RECEIVER_WALLET, '/api/memory/store'));
    }
    const { address, text, salience, tags } = req.body;
    if (!address || !text) return res.status(400).json({ error: 'address and text required' });
    res.status(201).json(storeMemory(address, { text, salience, tags }));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Recall memories ($0.01)
app.post('/api/memory/recall', async (req, res) => {
  try {
    const payment = await verifyX402Payment(req, MEMORY_RECALL_PRICE, RECEIVER_WALLET);
    if (!payment.verified) {
      return res.status(402).json(createPaymentRequired(MEMORY_RECALL_PRICE, RECEIVER_WALLET, '/api/memory/recall'));
    }
    const { address, query, limit } = req.body;
    if (!address || !query) return res.status(400).json({ error: 'address and query required' });
    res.json(recallMemories(address, { query, limit }));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Consolidate / dream cycle ($0.05)
app.post('/api/memory/consolidate', async (req, res) => {
  try {
    const payment = await verifyX402Payment(req, MEMORY_CONSOLIDATE_PRICE, RECEIVER_WALLET);
    if (!payment.verified) {
      return res.status(402).json(createPaymentRequired(MEMORY_CONSOLIDATE_PRICE, RECEIVER_WALLET, '/api/memory/consolidate'));
    }
    const { address } = req.body;
    if (!address) return res.status(400).json({ error: 'address required' });
    res.json(consolidateMemories(address));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Memory status (free)
app.get('/api/memory/status/:address', (req, res) => {
  res.json(memoryStatus(req.params.address));
});

// Delete memory ($0.001)
app.delete('/api/memory/:address/:id', async (req, res) => {
  try {
    const payment = await verifyX402Payment(req, MEMORY_DELETE_PRICE, RECEIVER_WALLET);
    if (!payment.verified) {
      return res.status(402).json(createPaymentRequired(MEMORY_DELETE_PRICE, RECEIVER_WALLET, `/api/memory/${req.params.address}/${req.params.id}`));
    }
    res.json(deleteMemory(req.params.address, req.params.id));
  } catch (err) {
    res.status(err.message === 'Memory not found' ? 404 : 400).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`🤖 Automaton-as-a-Service running on port ${PORT}`);
  console.log(`   Receiver wallet: ${RECEIVER_WALLET}`);
  console.log(`   Spawn price: $${SPAWN_PRICE} USDC (20% margin)`);
});
