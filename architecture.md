# Architecture: Decline Recovery Engine

## Overview

The Decline Recovery Engine is a lightweight Node.js API that simulates the core logic of a payments decline handling system. It is intentionally scoped to demonstrate the **classification and routing logic** — the hardest product problem — rather than real processor integration.

---

## Components

### 1. Charge API (`POST /v1/charge`)
Accepts a payment request and returns either a success or a structured decline response. In simulation mode, the decline type is driven by the card number prefix passed in (see test card table below).

### 2. Decline Classifier (`decline-router.js`)
The core of the system. Maps raw decline codes to:
- A **category** (soft / hard / fraud)
- A **recommended recovery strategy**
- A **retry policy** (max attempts, backoff intervals)
- A **customer message** (safe to display)

### 3. Recovery Executor (`recovery.js`)
Receives a classified decline and executes the appropriate action:
- Schedules a retry job (with delay)
- Calls the account updater simulation
- Generates an alternate payment prompt payload

### 4. Outcome Logger
Every transaction attempt — initial and recovery — is logged to an in-memory store (or JSON file) with: timestamp, transaction ID, amount, decline code, strategy applied, outcome.

### 5. Dashboard (`/dashboard`)
A single-page HTML dashboard that reads from the outcome log and renders:
- Decline breakdown by type (donut chart)
- Recovery rate over time (line chart)
- Revenue recovered (summary cards)
- Recent transaction feed

---

## Data Flow

```
POST /v1/charge
  { card_number, amount, currency, merchant_id }
          |
          v
    simulate_charge()
    → returns success OR decline_code
          |
       decline?
          |
          v
    classify_decline(decline_code)
    → { category, strategy, retry_policy, customer_message }
          |
     ┌────┴──────────────┐
     |                   |
  soft decline        hard/fraud
     |                   |
     v                   v
 schedule_retry()   prompt_alternate()
 → logs attempt     → returns prompt payload
     |
     v
 outcome logged
 → { tx_id, decline_code, strategy, attempt_n, result, timestamp }
          |
          v
    GET /v1/dashboard/metrics
    → aggregated outcome data → rendered in dashboard
```

---

## Test Card Reference

Use these card number prefixes to simulate specific decline scenarios in the API:

| Card Prefix | Simulated Decline | Category |
|-------------|------------------|----------|
| `4000000000000002` | `card_declined` | Hard |
| `4000000000000069` | `expired_card` | Hard |
| `4000000000000127` | `security_violation` | Fraud |
| `4000000000000119` | `insufficient_funds` | Soft |
| `4000000000000341` | `do_not_honor` | Soft |
| `4000000000000259` | `try_again_later` | Soft |
| `4242424242424242` | *(success)*         | — |

---

## Key Design Decisions

### Async retries (not synchronous)
Retrying a declined card synchronously within the original request adds latency and increases fraud signal noise. All retries are scheduled as delayed jobs. In production, this would use a job queue (e.g., BullMQ, SQS). In this simulation, `setTimeout` is used to demonstrate the pattern.

### Idempotency keys on retries
Every retry generates a unique idempotency key: `{original_tx_id}:{attempt_number}`. This ensures that if a retry request is sent twice (e.g., due to a network timeout), the processor only charges once.

### No retries on fraud codes
Hard rule enforced in the classifier. Fraud codes (`fraudulent`, `stolen_card`, `lost_card`) have `max_retries: 0` and `strategy: 'block'`. This prevents the engine from being misconfigured into retrying flagged cards.

### Merchant-configurable strategy (future)
The decline → strategy mapping is isolated in a single config object (`DECLINE_POLICIES`). In v2, this can be moved to a per-merchant config store, allowing customization without code changes.

---

## Limitations (by design)

- No real processor integration — all declines are simulated
- In-memory storage only — data resets on server restart
- No authentication on API endpoints — this is a portfolio demo, not production code
- Retry jobs use `setTimeout` — in production, use a persistent job queue

---

## Future Architecture (v2 concepts)

```
                    ┌─────────────────┐
                    │  Merchant Config │  ← per-merchant strategy overrides
                    └────────┬────────┘
                             │
POST /charge ──► Classifier ─┤
                             ├──► Retry Queue (BullMQ / SQS)
                             ├──► Account Updater (Visa VAU API)
                             ├──► Notification Service (email/SMS)
                             └──► Analytics Event Stream (Segment / Kafka)
```
