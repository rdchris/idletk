// Display only. Keep the underlying measurement for calculations and sorting.
const meterUnits = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'];
const meterDecimals = [0, 1, 2, 3].map(maximumFractionDigits =>
  new Intl.NumberFormat('en-US', {useGrouping:false, maximumFractionDigits}));

function meterNumber(value, smallDigits = 1) {
  if (!Number.isFinite(value)) return '—';
  let scaled = value, unit = 0;
  while (Math.abs(scaled) >= 999.95 && unit < meterUnits.length - 1) {
    scaled /= 1000;
    unit++;
  }
  return meterDecimals[unit ? 1 : smallDigits].format(scaled) + meterUnits[unit];
}
