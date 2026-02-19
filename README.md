# Automaton-as-a-Service

Spawn autonomous AI agents on [Conway Cloud](https://conway.tech) via API. Pay with USDC on Base using the [x402 protocol](https://github.com/coinbase/x402).

## How It Works

1. Customer sends a `POST /api/spawn` request with an x402 USDC payment ($6.25)
2. Service generates a wallet for the new automaton
3. Provisions a Conway API key via SIWE (Sign-In With Ethereum)
4. Purchases $5 in Conway credits (20% margin kept as revenue)
5. Creates a sandbox on Conway Cloud
6. Writes config files and launches the automaton
7. Returns sandbox URL and credentials

## API Endpoints

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/` | GET | — | Landing page |
| `/health` | GET | — | Health check |
| `/api/templates` | GET | — | List soul templates |
| `/api/spawn` | POST | x402 | Spawn new automaton ($6.25 USDC) |
| `/api/status/:id` | GET | — | Check automaton status |
| `/api/topup/:id` | POST | x402 | Add credits ($6.25 per $5) |

## Soul Templates

- **security-auditor** — Finds vulnerabilities, audits smart contracts
- **content-creator** — Writes articles, social posts, marketing copy
- **code-reviewer** — Reviews PRs, suggests improvements
- **trader-bot** — Monitors tokens, executes trades

## Quick Start

```bash
npm install
npm start        # Production
npm run dev      # Development (auto-reload)
npm test         # Dry-run tests
```

## Deploy to Render

```bash
docker build -t automaton-service .
# Or connect the GitHub repo to Render for auto-deploy
```

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3402` | Server port |
| `CONWAY_API_URL` | `https://api.conway.tech` | Conway API base URL |

## Payment Flow

Paid endpoints return `402 Payment Required` with x402 headers when no valid `X-Payment` header is present. Clients sign an EIP-3009 `transferWithAuthorization` for USDC on Base and include the signed payload in the `X-Payment` header.

## License

MIT
