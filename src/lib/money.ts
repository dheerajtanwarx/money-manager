/**
 * All money is stored and calculated as integer paise to avoid floating point errors.
 * ₹1 = 100 paise.
 */
export type Paise = number;

/** Convert a rupee amount (number or user-typed string like "1,250.50") to integer paise. */
export function toPaise(rupees: number | string): Paise {
  const n = typeof rupees === 'string' ? Number(rupees.replace(/[₹,\s]/g, '')) : rupees;
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function toRupees(paise: Paise): number {
  return paise / 100;
}

/** Group digits Indian style: 1234567 -> "12,34,567". */
function groupIndian(intDigits: string): string {
  if (intDigits.length <= 3) return intDigits;
  const last3 = intDigits.slice(-3);
  const rest = intDigits.slice(0, -3);
  return rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3;
}

export interface FormatOptions {
  /** Always show paise (".00"). Default: only show when non-zero. */
  showPaise?: boolean;
  /** Prefix with ₹. Default true. */
  symbol?: boolean;
  /** Show "+" for positive amounts. */
  signed?: boolean;
}

/** Format paise as Indian Rupees, e.g. 10000000 -> "₹1,00,000". */
export function formatINR(paise: Paise, opts: FormatOptions = {}): string {
  const { showPaise = false, symbol = true, signed = false } = opts;
  const negative = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const p = abs % 100;
  let out = groupIndian(String(rupees));
  if (showPaise || p !== 0) out += '.' + String(p).padStart(2, '0');
  if (symbol) out = '₹' + out;
  if (negative) out = '-' + out;
  else if (signed && abs > 0) out = '+' + out;
  return out;
}

/** Sum a list of paise values. */
export function sumPaise(values: readonly Paise[]): Paise {
  return values.reduce((a, b) => a + b, 0);
}

/** Multiply paise by a ratio and round to the nearest paisa. */
export function mulRound(paise: Paise, ratio: number): Paise {
  return Math.round(paise * ratio);
}
