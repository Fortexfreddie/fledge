/**
 * Exact decimal-string helpers for browser-side *estimates only*.
 * Submitted/stored money always comes from the server response; these
 * helpers never use floating point.
 */

export function isUsdAmountInput(value: string): boolean {
  return /^\d+(\.\d{1,2})?$/.test(value.trim());
}

function toScaled(value: string): { int: bigint; scale: number } | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) return null;
  const whole = match[1]!;
  const fraction = match[2] ?? '';
  return { int: BigInt(`${whole}${fraction}` || '0'), scale: fraction.length };
}

/**
 * units = amountUsd / priceUsd, computed with BigInt and truncated to
 * 8 decimal places (display estimate only).
 */
export function estimateUnits(amountUsd: string, priceUsd: string): string | null {
  const amount = toScaled(amountUsd);
  const price = toScaled(priceUsd);
  if (!amount || !price || price.int === 0n) return null;
  const outScale = 8;
  const numerator = amount.int * 10n ** BigInt(price.scale + outScale);
  const denominator = price.int * 10n ** BigInt(amount.scale);
  const scaled = numerator / denominator;
  const digits = scaled.toString().padStart(outScale + 1, '0');
  const whole = digits.slice(0, -outScale) || '0';
  const fraction = digits.slice(-outScale).replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole;
}

/** Format a non-negative decimal string for display, trimming excess zeros. */
export function trimDecimal(value: string): string {
  if (!/\d/.test(value)) return value;
  const trimmed = value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return trimmed || '0';
}

/**
 * amount * numerator / denominator, truncated to cents (display only).
 * Returns a plain decimal string like "12.30".
 */
export function multiplyRatio(amountUsd: string, numeratorPrice: string, denominatorPrice: string): string | null {
  const amount = toScaled(amountUsd);
  const numerator = toScaled(numeratorPrice);
  const denominator = toScaled(denominatorPrice);
  if (!amount || !numerator || !denominator || denominator.int === 0n) return null;
  const outScale = 2;
  const top = amount.int * numerator.int * 10n ** BigInt(denominator.scale + outScale);
  const bottom = denominator.int * 10n ** BigInt(amount.scale + numerator.scale);
  const cents = top / bottom;
  const digits = cents.toString().padStart(outScale + 1, '0');
  return `${digits.slice(0, -outScale)}.${digits.slice(-outScale)}`;
}
