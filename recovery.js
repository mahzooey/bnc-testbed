/**
 * recovery.js
 * Executes the recovery strategy determined by the decline classifier.
 *
 * Strategies:
 *   retry            — Schedule async retry with backoff
 *   account_updater  — Simulate Visa VAU / Mastercard ABU lookup
 *   prompt_alternate — Return a prompt payload for the frontend
 *   prompt_reenter   — Ask customer to re-enter payment details
 *   block            — No action; log for fraud review
 */

const { simulateCharge } = require("./charge");
const { logOutcome } = require("./logger");

/**
 * @param {object} params
 * @param {string} params.tx_id        - Original transaction ID
 * @param {object} params.decline      - Classified decline policy
 * @param {number} params.amount       - Charge amount
 * @param {string} params.currency
 * @param {string} params.merchant_id
 * @param {string} params.card_number
 */
function executeRecovery({ tx_id, decline, amount, currency, merchant_id, card_number }) {
  const { strategy, retry_policy, account_updater } = decline;

  switch (strategy) {
    case "retry":
      return scheduleRetry({ tx_id, decline, amount, currency, merchant_id, card_number });

    case "account_updater":
      return runAccountUpdater({ tx_id, decline, amount, currency, merchant_id, card_number });

    case "prompt_alternate":
      return {
        scheduled: false,
        prompt: buildAlternatePaymentPrompt(),
      };

    case "prompt_reenter":
      return {
        scheduled: false,
        prompt: {
          type: "reenter_payment",
          message: "Please check your card details and try again.",
          fields: ["card_number", "expiry", "cvv"],
        },
      };

    case "block":
      // No recovery action — log internally
      console.log(`[FRAUD FLAG] tx_id=${tx_id} flagged for review. No retry.`);
      return { scheduled: false, blocked: true };

    default:
      return { scheduled: false };
  }
}

// ─── Strategy Implementations ─────────────────────────────────────────────

function scheduleRetry({ tx_id, decline, amount, currency, merchant_id, card_number }) {
  const { retry_policy } = decline;
  if (!retry_policy || retry_policy.max_attempts === 0) {
    return { scheduled: false };
  }

  const delay = retry_policy.delays_ms[0];
  const next_attempt = new Date(Date.now() + delay).toISOString();

  // In production: enqueue a job in BullMQ / SQS
  // Here: simulate with setTimeout (demo only)
  setTimeout(() => {
    attemptRetry({ tx_id, decline, amount, currency, merchant_id, card_number, attempt: 2 });
  }, Math.min(delay, 5000)); // cap at 5s for demo purposes

  return {
    scheduled: true,
    next_attempt,
    max_attempts: retry_policy.max_attempts,
  };
}

function attemptRetry({ tx_id, decline, amount, currency, merchant_id, card_number, attempt }) {
  const idempotency_key = `${tx_id}:${attempt}`;
  const result = simulateCharge(card_number, amount);

  logOutcome({
    tx_id,
    merchant_id,
    amount,
    currency,
    card_number: `****${card_number.slice(-4)}`,
    status: result.success ? "recovered" : "retry_failed",
    decline_code: result.decline_code || null,
    strategy: "retry",
    attempt,
    idempotency_key,
  });

  if (result.success) {
    console.log(`[RECOVERY SUCCESS] tx_id=${tx_id} recovered on attempt ${attempt}`);
  } else if (attempt < decline.retry_policy.max_attempts) {
    const nextDelay = decline.retry_policy.delays_ms[attempt - 1] || 86400000;
    setTimeout(() => {
      attemptRetry({ tx_id, decline, amount, currency, merchant_id, card_number, attempt: attempt + 1 });
    }, Math.min(nextDelay, 5000));
  } else {
    console.log(`[RETRY EXHAUSTED] tx_id=${tx_id} — all retries failed`);
  }
}

function runAccountUpdater({ tx_id, decline, amount, currency, merchant_id, card_number }) {
  // Simulate a ~50% success rate for account updater (realistic industry benchmark)
  const updaterSuccess = Math.random() > 0.5;

  if (updaterSuccess) {
    const updated_card = generateUpdatedCard(card_number);
    setTimeout(() => {
      const result = simulateCharge(updated_card, amount);
      logOutcome({
        tx_id,
        merchant_id,
        amount,
        currency,
        card_number: `****${updated_card.slice(-4)}`,
        status: result.success ? "recovered" : "account_updater_failed",
        strategy: "account_updater",
        attempt: 2,
      });
    }, 2000);

    return {
      scheduled: true,
      strategy: "account_updater",
      message: "Account updater lookup in progress",
    };
  }

  // Updater failed — fall back to customer prompt
  return {
    scheduled: false,
    prompt: buildAlternatePaymentPrompt("Your card has expired. Please update your payment details."),
  };
}

function buildAlternatePaymentPrompt(message = "Please choose an alternate payment method.") {
  return {
    type: "alternate_payment",
    message,
    options: [
      { method: "apple_pay", label: "Apple Pay" },
      { method: "google_pay", label: "Google Pay" },
      { method: "new_card", label: "Add a new card" },
      { method: "bank_transfer", label: "Pay by bank" },
    ],
  };
}

function generateUpdatedCard(original) {
  // Simulate an updated card (new expiry, same BIN) — always returns a success card
  return "4242424242424242";
}

module.exports = { executeRecovery };
