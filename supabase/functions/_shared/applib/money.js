// Synced copy of src/lib/money.js -- see scope.js in this same directory for
// why. Trimmed to formatMoney, which trades.js here words its warnings with.
//
// `formatMoney` is a MAGNITUDE formatter: it drops the sign. One formatter per
// number of decimals, made once.
const formatters = new Map();
function numberFormat(decimals) {
  if (!formatters.has(decimals)) {
    formatters.set(decimals, new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }));
  }
  return formatters.get(decimals);
}

export function formatMoney(amount, { decimals = 0 } = {}) {
  const n = Number(amount) || 0;
  return numberFormat(decimals).format(Math.abs(n));
}
