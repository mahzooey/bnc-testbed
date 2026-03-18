/**
 * charge.js
 * Simulates a payment processor charge response.
 * In production, this would call Stripe, Square, Braintree, etc.
 *
 * Card number prefixes map to specific decline scenarios for testing.
 */

const SIMULATED_DECLINES = {
  "4000000000000002": "card_declined",
  "4000000000000069": "expired_card",
  "4000000000000127": "security_violation",
  "4000000000000119": "insufficient_funds",
  "4000000000000341": "do_not_honor",
  "4000000000000259": "try_again_later",
  "4000000000000360": "card_velocity_exceeded",
  "4000000000000101": "stolen_card",
  "4000000000000091": "lost_card",
  "4000000000000150": "fraudulent",
};

/**
 * Simulates sending a charge to a payment processor.
 * @param {string} card_number - The full card number
 * @param {number} amount - Charge amount in cents
 * @returns {{ success: boolean, decline_code?: string }}
 */
function simulateCharge(card_number, amount) {
  // Check for exact match first
  if (SIMULATED_DECLINES[card_number]) {
    return { success: false, decline_code: SIMULATED_DECLINES[card_number] };
  }

  // Check prefix match (for testing flexibility)
  for (const [prefix, code] of Object.entries(SIMULATED_DECLINES)) {
    if (card_number.startsWith(prefix.slice(0, 8))) {
      return { success: false, decline_code: code };
    }
  }

  // All other cards succeed (including 4242424242424242)
  return { success: true };
}

module.exports = { simulateCharge };
