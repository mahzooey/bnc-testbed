const express = require("express");
const path = require("path");
const { simulateCharge } = require("./charge");
const { classifyDecline } = require("./decline-router");
const { executeRecovery } = require("./recovery");
const { logOutcome, getMetrics, getTransactions } = require("./logger");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "../dashboard")));

// ─── Charge Endpoint ────────────────────────────────────────────────────────

/**
 * POST /v1/charge
 * Simulates a payment charge attempt and triggers decline recovery if needed.
 *
 * Body: { card_number, amount, currency, merchant_id, idempotency_key }
 */
app.post("/v1/charge", (req, res) => {
  const { card_number, amount, currency = "USD", merchant_id, idempotency_key } = req.body;

  if (!card_number || !amount || !merchant_id) {
    return res.status(400).json({
      error: "missing_fields",
      message: "card_number, amount, and merchant_id are required",
    });
  }

  const tx_id = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const charge_result = simulateCharge(card_number, amount);

  if (charge_result.success) {
    logOutcome({
      tx_id,
      merchant_id,
      amount,
      currency,
      card_number: maskCard(card_number),
      status: "success",
      decline_code: null,
      strategy: null,
      attempt: 1,
    });

    return res.status(200).json({
      tx_id,
      status: "success",
      amount,
      currency,
      message: "Payment processed successfully",
    });
  }

  // Declined — classify and recover
  const decline = classifyDecline(charge_result.decline_code);
  const recovery = executeRecovery({ tx_id, decline, amount, currency, merchant_id, card_number });

  logOutcome({
    tx_id,
    merchant_id,
    amount,
    currency,
    card_number: maskCard(card_number),
    status: "declined",
    decline_code: charge_result.decline_code,
    category: decline.category,
    strategy: decline.strategy,
    attempt: 1,
    recovery_scheduled: recovery.scheduled,
  });

  return res.status(402).json({
    tx_id,
    status: "declined",
    decline_code: charge_result.decline_code,
    category: decline.category,
    customer_message: decline.customer_message,
    recovery: {
      strategy: decline.strategy,
      scheduled: recovery.scheduled,
      next_attempt: recovery.next_attempt || null,
      prompt: recovery.prompt || null,
    },
  });
});

// ─── Metrics Endpoints ───────────────────────────────────────────────────────

app.get("/v1/dashboard/metrics", (req, res) => {
  res.json(getMetrics());
});

app.get("/v1/dashboard/transactions", (req, res) => {
  res.json(getTransactions());
});

// ─── Serve Dashboard ─────────────────────────────────────────────────────────

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "../dashboard/index.html"));
});

// ─── Start ───────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Decline Recovery Engine running at http://localhost:${PORT}`);
  console.log(`Dashboard: http://localhost:${PORT}/`);
  console.log(`API:       POST http://localhost:${PORT}/v1/charge`);
});

function maskCard(number) {
  return `****${number.slice(-4)}`;
}
