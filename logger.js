/**
 * logger.js
 * In-memory outcome store and metrics aggregator.
 * In production: write to a database (Postgres, DynamoDB, etc.)
 */

const outcomes = [];

function logOutcome(entry) {
  outcomes.push({
    ...entry,
    timestamp: new Date().toISOString(),
  });
}

function getTransactions() {
  return outcomes.slice().reverse().slice(0, 50); // latest 50
}

function getMetrics() {
  const total = outcomes.length;
  const successes = outcomes.filter((o) => o.status === "success").length;
  const declines = outcomes.filter((o) => o.status === "declined").length;
  const recovered = outcomes.filter((o) => o.status === "recovered").length;
  const retryFailed = outcomes.filter((o) => o.status === "retry_failed").length;

  const declineBreakdown = {};
  outcomes
    .filter((o) => o.decline_code)
    .forEach((o) => {
      declineBreakdown[o.decline_code] = (declineBreakdown[o.decline_code] || 0) + 1;
    });

  const categoryBreakdown = { soft: 0, hard: 0, fraud: 0 };
  outcomes
    .filter((o) => o.category)
    .forEach((o) => {
      categoryBreakdown[o.category] = (categoryBreakdown[o.category] || 0) + 1;
    });

  const totalDeclinedAmount = outcomes
    .filter((o) => o.status === "declined")
    .reduce((sum, o) => sum + (o.amount || 0), 0);

  const recoveredAmount = outcomes
    .filter((o) => o.status === "recovered")
    .reduce((sum, o) => sum + (o.amount || 0), 0);

  const recoveryRate = declines > 0 ? ((recovered / declines) * 100).toFixed(1) : 0;

  return {
    total_transactions: total,
    successes,
    declines,
    recovered,
    retry_failed: retryFailed,
    recovery_rate_pct: parseFloat(recoveryRate),
    total_declined_amount: totalDeclinedAmount,
    recovered_amount: recoveredAmount,
    decline_breakdown: declineBreakdown,
    category_breakdown: categoryBreakdown,
    generated_at: new Date().toISOString(),
  };
}

// Seed with sample data so dashboard isn't empty on first load
function seedSampleData() {
  const sampleDeclines = [
    { decline_code: "insufficient_funds", category: "soft", strategy: "retry", amount: 4999 },
    { decline_code: "insufficient_funds", category: "soft", strategy: "retry", amount: 2499 },
    { decline_code: "do_not_honor", category: "soft", strategy: "retry", amount: 9900 },
    { decline_code: "expired_card", category: "hard", strategy: "account_updater", amount: 1999 },
    { decline_code: "card_declined", category: "hard", strategy: "prompt_alternate", amount: 7500 },
    { decline_code: "card_declined", category: "hard", strategy: "prompt_alternate", amount: 3200 },
    { decline_code: "try_again_later", category: "soft", strategy: "retry", amount: 5500 },
    { decline_code: "stolen_card", category: "fraud", strategy: "block", amount: 12000 },
    { decline_code: "security_violation", category: "fraud", strategy: "prompt_reenter", amount: 800 },
    { decline_code: "card_velocity_exceeded", category: "soft", strategy: "retry", amount: 2200 },
    { decline_code: "insufficient_funds", category: "soft", strategy: "retry", amount: 6750 },
    { decline_code: "fraudulent", category: "fraud", strategy: "block", amount: 15000 },
  ];

  // Seed successful transactions
  for (let i = 0; i < 20; i++) {
    logOutcome({
      tx_id: `tx_seed_success_${i}`,
      merchant_id: "merchant_demo",
      amount: Math.floor(Math.random() * 10000) + 500,
      currency: "USD",
      card_number: "****4242",
      status: "success",
      decline_code: null,
      strategy: null,
      attempt: 1,
    });
  }

  // Seed declines
  sampleDeclines.forEach((d, i) => {
    logOutcome({
      tx_id: `tx_seed_decline_${i}`,
      merchant_id: "merchant_demo",
      amount: d.amount,
      currency: "USD",
      card_number: "****0002",
      status: "declined",
      ...d,
      attempt: 1,
    });
  });

  // Seed some recoveries
  [0, 1, 2, 6, 10].forEach((i) => {
    logOutcome({
      tx_id: `tx_seed_decline_${i}`,
      merchant_id: "merchant_demo",
      amount: sampleDeclines[i].amount,
      currency: "USD",
      card_number: "****4242",
      status: "recovered",
      strategy: "retry",
      attempt: 2,
    });
  });
}

seedSampleData();

module.exports = { logOutcome, getTransactions, getMetrics };
