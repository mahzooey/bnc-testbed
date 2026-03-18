/**
 * decline-router.js
 * The core of the decline recovery engine.
 *
 * Maps decline codes to:
 *   - category (soft / hard / fraud)
 *   - recovery strategy
 *   - retry policy
 *   - safe customer-facing message
 *
 * This is the highest-value piece of the system — the mapping
 * encodes product decisions about how to handle each failure mode.
 * In production, this config would be merchant-configurable.
 */

const DECLINE_POLICIES = {
  // ── Soft Declines ─────────────────────────────────────────────────────────
  insufficient_funds: {
    category: "soft",
    strategy: "retry",
    retry_policy: {
      max_attempts: 3,
      delays_ms: [1800000, 86400000, 172800000], // 30min, 24h, 48h
      rationale: "Wait for account funding cycle; end-of-month paydays may resolve",
    },
    customer_message: "Your payment couldn't be processed. Please try again or use a different payment method.",
  },

  do_not_honor: {
    category: "soft",
    strategy: "retry",
    retry_policy: {
      max_attempts: 2,
      delays_ms: [3600000, 86400000], // 1h, 24h
      rationale: "Generic issuer block — often clears after a short delay",
    },
    customer_message: "Your payment was declined. Please contact your bank or try a different card.",
  },

  try_again_later: {
    category: "soft",
    strategy: "retry",
    retry_policy: {
      max_attempts: 3,
      delays_ms: [1800000, 7200000, 86400000], // 30min, 2h, 24h
      rationale: "Temporary issuer outage; exponential backoff appropriate",
    },
    customer_message: "There was a temporary issue processing your payment. We'll retry automatically.",
  },

  card_velocity_exceeded: {
    category: "soft",
    strategy: "retry",
    retry_policy: {
      max_attempts: 2,
      delays_ms: [3600000, 7200000], // 1h, 2h — wait for velocity window to reset
      rationale: "Velocity limits reset on hourly/daily windows",
    },
    customer_message: "Your card has reached its transaction limit. We'll retry shortly.",
  },

  transaction_not_allowed: {
    category: "soft",
    strategy: "prompt_alternate",
    retry_policy: {
      max_attempts: 1,
      delays_ms: [1800000],
      rationale: "Geographic or merchant category block — retry once, then prompt for alternate",
    },
    customer_message: "This transaction isn't allowed on your card. Please try a different payment method.",
  },

  // ── Hard Declines ─────────────────────────────────────────────────────────
  card_declined: {
    category: "hard",
    strategy: "prompt_alternate",
    retry_policy: { max_attempts: 0 },
    customer_message: "Your card was declined. Please use a different payment method.",
  },

  expired_card: {
    category: "hard",
    strategy: "account_updater",
    retry_policy: { max_attempts: 0 },
    customer_message: "Your card has expired. Please update your payment details.",
    account_updater: {
      enabled: true,
      rationale: "Visa VAU / Mastercard ABU can retrieve updated credentials automatically",
      fallback: "prompt_alternate",
    },
  },

  invalid_card_number: {
    category: "hard",
    strategy: "prompt_reenter",
    retry_policy: { max_attempts: 0 },
    customer_message: "Your card details don't appear to be valid. Please check and try again.",
  },

  // ── Fraud / Risk Declines ─────────────────────────────────────────────────
  stolen_card: {
    category: "fraud",
    strategy: "block",
    retry_policy: {
      max_attempts: 0,
      rationale: "Never retry — retrying flagged stolen cards triggers network-level merchant flags",
    },
    customer_message: "Your payment couldn't be completed. Please contact your bank.",
    internal_flag: "fraud_review",
  },

  lost_card: {
    category: "fraud",
    strategy: "block",
    retry_policy: { max_attempts: 0 },
    customer_message: "Your payment couldn't be completed. Please contact your bank.",
    internal_flag: "fraud_review",
  },

  fraudulent: {
    category: "fraud",
    strategy: "block",
    retry_policy: { max_attempts: 0 },
    customer_message: "Your payment couldn't be completed. Please contact your bank.",
    internal_flag: "fraud_review",
  },

  security_violation: {
    category: "fraud",
    strategy: "prompt_reenter",
    retry_policy: { max_attempts: 0 },
    customer_message: "We couldn't verify your card details. Please check your card number, expiry, and CVV.",
  },
};

/**
 * Classifies a decline code and returns the full policy.
 * Falls back to a safe default for unknown codes.
 *
 * @param {string} decline_code
 * @returns {object} decline policy
 */
function classifyDecline(decline_code) {
  const policy = DECLINE_POLICIES[decline_code];

  if (!policy) {
    // Unknown code — treat as soft decline with conservative retry
    return {
      category: "soft",
      strategy: "retry",
      retry_policy: { max_attempts: 1, delays_ms: [3600000] },
      customer_message: "Your payment couldn't be processed. Please try again.",
      unknown_code: true,
      original_code: decline_code,
    };
  }

  return { ...policy, decline_code };
}

module.exports = { classifyDecline, DECLINE_POLICIES };
