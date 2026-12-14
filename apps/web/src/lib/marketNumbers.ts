// Bounded wire decimals. Subtract before converting to plot coordinates:
// e.g. 10.000000000000000001 and 10 must stay distinguishable.
export const marketDecimal = /^(0|[1-9]\d{0,29})(\.\d{1,64})?$/;
export function scaledPrice(value: string) {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(64, '0'));
}
export function priceDigits(value: bigint) {
  const raw = value.toString().padStart(65, '0');
  return `${raw.slice(0, -64)}.${raw.slice(-64)}`.replace(/0+$/, '').replace(/\.$/, '');
}

/** Round once from decimal digits, never from a binary float. */
export function readablePrice(value?: string | null, extra = 0) {
  if (!value || !marketDecimal.test(value)) return 'Unavailable';
  const [whole = '', fraction = ''] = value.split('.');
  const zeroes = whole === '0' ? Math.max(0, fraction.search(/[1-9]/)) : 0;
  if (whole.length > 10 || zeroes > 8) {
    const digits = (whole + fraction).replace(/^0+/, '');
    const fixed = (BigInt(digits.slice(0, 5).padEnd(5, '0')) + BigInt((digits[5] ?? '0') >= '5')).toString();
    const exponent = (whole === '0' ? -zeroes - 1 : whole.length - 1) + (fixed.length - 5);
    return `$${fixed[0]}.${fixed.slice(1, 5)}e${exponent}`;
  }
  const places = Math.min(64, Math.max(whole === '0' ? zeroes + 4 : whole.length === 1 ? 3 : 2, extra));
  const next = fraction[places] ?? '0';
  const rounded = (BigInt(whole + fraction.slice(0, places).padEnd(places, '0')) + BigInt(next >= '5')).toString().padStart(places + 1, '0');
  const prefix = rounded.slice(0, -places).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `$${prefix}.${rounded.slice(-places).replace(/0+$/, '').padEnd(2, '0')}`;
}

// Display-only return over two observations. Keep direction even when the
// difference is much smaller than display precision. Never used for orders.
export function observedChange(from: string, to: string) {
  if (!marketDecimal.test(from) || !marketDecimal.test(to)) return null;
  const first = scaledPrice(from);
  if (!first) return null;
  const delta = scaledPrice(to) - first;
  return Number(delta * 100n) / Number(first);
}
