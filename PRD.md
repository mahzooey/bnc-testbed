# Product Requirements Document
## Decline Recovery Engine

**Author:** Brandee Shin  
**Status:** v1.0 — In Progress  
**Last Updated:** March 2026

---

## Problem Statement

Payment declines are one of the highest-impact, least-addressed problems in commerce. Industry data suggests that 10–30% of card declines are recoverable — representing billions in lost revenue annually that merchants never recapture simply because they lack the tooling to respond intelligently.

Today, some payment integrations treat a decline as a terminal event. The card fails, the customer sees an error, and the merchant loses the sale. Other payment integrations implement a basic retry logic that spams retrying a failed card regardless of the decline type or for how long. Constant retries can get a merchant rate limited by their payfac or gateway. This could lead to restriction of API access or account ban. It is worthwhile to try to capture a loss sale but it should be done with intent.

This project builds a **decline recovery engine** a system that classifies decline types, maps them to the appropriate recovery strategy, and executes recovery with measurable outcomes.

---

## Users & Stakeholders

| Who | Need |
|-----|------|
| **Merchants** | Recover lost revenue, reduce involuntary churn |
| **Developers** | Clear API contract, predictable error taxonomy |
| **Finance teams** | Auditability, reconciliation, recovery reporting |
| **End customers** | Frictionless experience when possible, clear prompts when not |

---

## Decline Taxonomy

Not all declines are the same. The recovery strategy depends entirely on the decline type.

### Soft Declines (Potentially Recoverable)
These are temporary rejections — the card and account are valid, but something situational blocked the transaction.

| Code | Reason | Recovery Strategy |
|------|--------|-------------------|
| `insufficient_funds` | Account balance too low | Retry after 24–48h, prompt for alternate payment |
| `do_not_honor` | Generic issuer block | Single retry with delay; escalate to customer if persists |
| `transaction_not_allowed` | Velocity or geo limit | Retry after cooldown or route to alternate processor |
| `card_velocity_exceeded` | Too many attempts | Back off; retry after 1h window reset |
| `try_again_later` | Temporary issuer outage | Exponential backoff retry |

### Hard Declines (Terminal)
These indicate a fundamental problem with the card or account. Retrying is wasteful and may trigger fraud flags.

| Code | Reason | Recovery Strategy |
|------|--------|-------------------|
| `card_declined` | Generic permanent decline | Prompt customer for new payment method |
| `expired_card` | Card past expiry date | Trigger account updater; prompt if unavailable |
| `invalid_card_number` | Card number doesn't exist | Prompt customer to re-enter |
| `stolen_card` | Issuer flagged as stolen | Do not retry; log for fraud review |
| `lost_card` | Reported lost | Do not retry; log for fraud review |

### Fraud / Risk Declines
Treated separately — recovery must not circumvent fraud controls.

| Code | Reason | Recovery Strategy |
|------|--------|-------------------|
| `fraudulent` | Issuer or network flagged | No retry; route to manual review |
| `security_violation` | CVV/AVS mismatch | Prompt customer to verify details |

---

## Recovery Strategies

### 1. Smart Retry
Apply exponential backoff for transient failures. Respect issuer windows.

- **When:** Soft declines (try_again_later, do_not_honor, velocity)
- **Logic:** Retry at T+30min, T+2h, T+24h — stop after 3 attempts
- **Guard:** Never retry hard declines or fraud flags

### 2. Account Updater
Card networks (Visa, Mastercard) provide updated card credentials when a card is reissued. Account Updater services retrieve the new card and recharge automatically — zero customer friction.

- **When:** Expired card, card replaced (but not lost/stolen)
- **Partners:** Visa Account Updater (VAU), Mastercard Automatic Billing Updater (ABU)
- **Success rate:** 40–60% for expired card declines

### 3. Alternate Payment Prompt
When the card is unrecoverable, present the customer with alternative options before they abandon.

- **When:** Hard declines, failed retries
- **Options:** Different card, digital wallet (Apple Pay, Google Pay), BNPL, bank transfer
- **UX principle:** One-click alternatives reduce abandonment by ~30%

### 4. Passive Monitoring (Dunning)
For subscription merchants: continue attempting on a defined schedule while keeping the customer informed.

- **When:** Recurring billing failures
- **Logic:** Retry on days 1, 3, 7, 14 after initial failure
- **Communication:** Email/SMS nudges timed with retry attempts

---

## Success Metrics

| Metric | Definition | Target |
|--------|-----------|--------|
| **Recovery Rate** | % of declined transactions successfully recovered | > 25% of soft declines |
| **Time to Recovery** | Median time from decline to successful charge | < 48 hours |
| **Hard Decline Accuracy** | % of hard declines correctly classified (no wasted retries) | > 95% |
| **Revenue Recovered** | $ value of transactions recovered in a period | KPI for merchant dashboards |
| **Retry Exhaustion Rate** | % of soft declines that exhaust all retries without recovery | Track for strategy tuning |
| **Customer Prompt CTR** | % of customers who act on alternate payment prompt | > 40% |

---

## System Design

```
Charge Request
      |
      v
 [Charge API]
      |
  decline?
      |
      v
[Decline Classifier]
      |
   ┌──┴──────────────────┐
   |                     |
 Soft                  Hard / Fraud
   |                     |
   v                     v
[Retry Engine]     [Customer Prompt]
   |                [Account Updater]
   v
[Outcome Logger]
      |
      v
[Recovery Dashboard]
```

**Key design decisions:**

1. **Classifier is the core product.** The API is commodity; the intelligence is in how decline codes are mapped to actions. This mapping should be configurable by merchants.

2. **Retries are async.** Synchronous retries hurt conversion (latency) and trigger fraud signals. All retries run as background jobs.

3. **Idempotency on every retry.** Each retry uses a unique idempotency key derived from the original transaction ID + attempt number, preventing double charges.

4. **No retries on fraud codes.** Hard rule. A misconfigured retry on a `stolen_card` can trigger network-level merchant flags.

---

## Out of Scope (v1)

| Feature | Reason Excluded |
|---------|----------------|
| Real payment processor integration | Requires merchant account setup; simulator demonstrates the logic equally well |
| Machine learning decline prediction | Valuable v2 feature; requires transaction history data not available at launch |
| 3DS / Strong Customer Authentication flows | Complex auth layer; separate project scope |
| Multi-currency / cross-border routing | Out of initial merchant target segment |

---

## Open Questions

- Should merchants be able to override the decline → strategy mapping? (Likely yes — add merchant config layer in v2)
- What's the right retry window for `insufficient_funds`? End-of-month payday timing could inform this.
- Should customer prompt show decline reason? (Probably not — "your card was declined" is better UX than surfacing raw codes)

---

## Appendix: Decline Code Reference

Full mapping of ISO 8583 / Visa / Mastercard response codes to categories used in this system available in `/docs/decline-codes.md`.
