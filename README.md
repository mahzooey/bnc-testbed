# Decline Recovery Engine

A payments decline classification and recovery engine built to demonstrate product management skills in the payments domain.

This project simulates the core logic of how a production payments system should handle card declines — not as a binary pass/fail, but as a classification and routing problem with measurable recovery outcomes.

---

## The Problem

Industry research suggests 10–30% of card declines are recoverable. Most payment integrations treat a decline as a terminal event. This represents a significant revenue leakage problem for merchants, and a solvable one.

The challenge isn't technical — it's a product design problem: **which recovery strategy is right for which decline type, and how do you execute it without triggering fraud systems or annoying customers?**

---

## What This Project Demonstrates

| Skill | How It Shows Up |
|-------|----------------|
| **Payments domain knowledge** | Correct decline taxonomy (soft/hard/fraud), awareness of issuer behavior, retry timing rationale |
| **System design** | Async retry architecture, idempotency on retries, fraud code guard rails |
| **API design** | Clean REST contract, structured error responses with actionable recovery payloads |
| **Data & metrics** | Recovery rate, revenue recovered, category breakdown — defined before building |
| **Product documentation** | Full PRD with trade-offs, out-of-scope decisions, and open questions |

---

## Architecture

```
POST /v1/charge
      │
      ▼
 Charge Simulator
      │
   decline?
      │
      ▼
 Decline Classifier ──► { category, strategy, retry_policy, customer_message }
      │
   ┌──┴─────────────────────┐
   │                        │
 Soft                    Hard / Fraud
   │                        │
   ▼                        ▼
Retry Engine           Customer Prompt
(async, backoff)       Account Updater
   │
   ▼
Outcome Logger ──► Dashboard Metrics
```

**Key design decisions are documented in [`/docs/architecture.md`](./docs/architecture.md).**

---

## Getting Started

```bash
# Install dependencies
npm install

# Start the server
npm start

# Open dashboard
open http://localhost:3000
```

### Test the API directly

```bash
# Successful charge
curl -X POST http://localhost:3000/v1/charge \
  -H "Content-Type: application/json" \
  -d '{"card_number":"4242424242424242","amount":4999,"merchant_id":"demo"}'

# Soft decline (insufficient funds) — triggers retry
curl -X POST http://localhost:3000/v1/charge \
  -H "Content-Type: application/json" \
  -d '{"card_number":"4000000000000119","amount":4999,"merchant_id":"demo"}'

# Hard decline (expired card) — triggers account updater
curl -X POST http://localhost:3000/v1/charge \
  -H "Content-Type: application/json" \
  -d '{"card_number":"4000000000000069","amount":4999,"merchant_id":"demo"}'

# Fraud decline — blocked, no retry
curl -X POST http://localhost:3000/v1/charge \
  -H "Content-Type: application/json" \
  -d '{"card_number":"4000000000000150","amount":4999,"merchant_id":"demo"}'
```

---

## Test Card Reference

| Card Number | Scenario | Category | Strategy |
|-------------|----------|----------|----------|
| `4242424242424242` | Success | — | — |
| `4000000000000119` | Insufficient funds | Soft | Retry (30min, 24h, 48h) |
| `4000000000000341` | Do not honor | Soft | Retry (1h, 24h) |
| `4000000000000259` | Try again later | Soft | Retry with backoff |
| `4000000000000002` | Card declined | Hard | Prompt alternate payment |
| `4000000000000069` | Expired card | Hard | Account Updater → prompt |
| `4000000000000127` | Security violation | Fraud | Prompt re-enter details |
| `4000000000000150` | Fraudulent | Fraud | Block, no retry |
| `4000000000000101` | Stolen card | Fraud | Block, no retry |

---

## API Reference

### `POST /v1/charge`

**Request**
```json
{
  "card_number": "4000000000000119",
  "amount": 4999,
  "currency": "USD",
  "merchant_id": "merchant_abc"
}
```

**Success Response (200)**
```json
{
  "tx_id": "tx_1710000000000_abc123",
  "status": "success",
  "amount": 4999,
  "currency": "USD"
}
```

**Decline Response (402)**
```json
{
  "tx_id": "tx_1710000000000_abc123",
  "status": "declined",
  "decline_code": "insufficient_funds",
  "category": "soft",
  "customer_message": "Your payment couldn't be processed. Please try again or use a different payment method.",
  "recovery": {
    "strategy": "retry",
    "scheduled": true,
    "next_attempt": "2026-03-18T14:30:00.000Z",
    "max_attempts": 3
  }
}
```

### `GET /v1/dashboard/metrics`
Returns aggregated recovery metrics.

### `GET /v1/dashboard/transactions`
Returns the 50 most recent transaction outcomes.

---

## Project Structure

```
decline-recovery-engine/
├── README.md                  ← You are here
├── PRD.md                     ← Full product requirements document
├── package.json
├── docs/
│   └── architecture.md        ← System design decisions
├── api/
│   ├── server.js              ← Express API + routing
│   ├── charge.js              ← Payment simulator
│   ├── decline-router.js      ← Decline classifier (core logic)
│   ├── recovery.js            ← Recovery strategy executor
│   └── logger.js              ← Outcome store + metrics
└── dashboard/
    └── index.html             ← Single-page metrics dashboard
```

---

## What's Out of Scope (and Why)

See [`PRD.md`](./PRD.md#out-of-scope-v1) for the full rationale. The short version: this project intentionally stops at the classification and recovery logic layer. Real processor integration, ML-based decline prediction, and 3DS flows are all meaningful extensions but would obscure the product thinking, which is the point of this project.

---

## Background

Built as a portfolio project to demonstrate technical product management skills in the payments domain — specifically: decline taxonomy, recovery strategy design, async retry architecture, and metrics definition.

The code is intentionally approachable (Node.js + Express, no framework overhead) so the product logic is easy to read and discuss in an interview context.
