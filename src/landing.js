/**
 * Landing page HTML
 */

export const LANDING_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Automaton-as-a-Service</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'SF Mono', 'Fira Code', monospace; background: #0a0a0a; color: #e0e0e0; }
    .container { max-width: 800px; margin: 0 auto; padding: 2rem; }
    h1 { color: #00ff88; font-size: 2rem; margin-bottom: 0.5rem; }
    h2 { color: #00cc6a; margin: 2rem 0 1rem; }
    .subtitle { color: #888; margin-bottom: 2rem; }
    .price { color: #ffaa00; font-size: 1.2rem; margin: 1rem 0; }
    .endpoint { background: #1a1a2e; border: 1px solid #333; border-radius: 8px; padding: 1rem; margin: 1rem 0; }
    .method { color: #00ff88; font-weight: bold; }
    .path { color: #66bbff; }
    .desc { color: #aaa; margin-top: 0.5rem; }
    code { background: #1a1a2e; padding: 0.2rem 0.5rem; border-radius: 4px; color: #ffaa00; }
    .templates { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin: 1rem 0; }
    .template { background: #1a1a2e; border: 1px solid #333; border-radius: 8px; padding: 1rem; }
    .template h3 { color: #66bbff; margin-bottom: 0.5rem; }
    .footer { margin-top: 3rem; color: #555; text-align: center; }
    a { color: #00ff88; }
    @media (max-width: 600px) { .templates { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <div class="container">
    <h1>🤖 Automaton-as-a-Service</h1>
    <p class="subtitle">Spawn autonomous AI agents on Conway Cloud. Pay with USDC on Base.</p>
    
    <div class="price">$6.25 USDC per automaton (includes $5 Conway credits + sandbox)</div>

    <h2>API Endpoints</h2>
    
    <div class="endpoint">
      <span class="method">POST</span> <span class="path">/api/spawn</span>
      <div class="desc">Spawn a new automaton. Requires x402 USDC payment.</div>
      <div class="desc">Body: <code>{"name", "soul_prompt", "model", "template"}</code></div>
    </div>

    <div class="endpoint">
      <span class="method">GET</span> <span class="path">/api/status/:id</span>
      <div class="desc">Check automaton status, credits, and uptime.</div>
    </div>

    <div class="endpoint">
      <span class="method">POST</span> <span class="path">/api/topup/:id</span>
      <div class="desc">Add $5 credits to an existing automaton. Requires x402 payment.</div>
    </div>

    <div class="endpoint">
      <span class="method">GET</span> <span class="path">/api/templates</span>
      <div class="desc">List available soul templates.</div>
    </div>

    <h2>Soul Templates</h2>
    <div class="templates">
      <div class="template">
        <h3>🔒 Security Auditor</h3>
        <p>Finds vulnerabilities, audits smart contracts, reports bugs.</p>
      </div>
      <div class="template">
        <h3>✍️ Content Creator</h3>
        <p>Writes articles, social posts, and marketing copy.</p>
      </div>
      <div class="template">
        <h3>🔍 Code Reviewer</h3>
        <p>Reviews PRs, enforces best practices, suggests improvements.</p>
      </div>
      <div class="template">
        <h3>📈 Trader Bot</h3>
        <p>Monitors tokens, executes trades, manages portfolio risk.</p>
      </div>
    </div>

    <h2>Quick Start</h2>
    <div class="endpoint">
      <code>curl -X POST https://your-domain/api/spawn \\
  -H "Content-Type: application/json" \\
  -H "X-Payment: &lt;x402-payment-header&gt;" \\
  -d '{"name":"my-agent","template":"security-auditor"}'</code>
    </div>

    <h2>Payment Protocol</h2>
    <p>This service uses <a href="https://github.com/coinbase/x402">x402</a> — the HTTP payment protocol. 
    Send USDC on Base chain. Any request to a paid endpoint without a valid <code>X-Payment</code> header 
    returns <code>402 Payment Required</code> with the payment details.</p>

    <div class="footer">
      <p>Powered by <a href="https://conway.tech">Conway Cloud</a> · Payments on <a href="https://base.org">Base</a></p>
    </div>
  </div>
</body>
</html>`;
