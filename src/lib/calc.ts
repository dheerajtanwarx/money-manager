/**
 * Tiny calculator for the amount keypad (Khatabook style): "120+80×2-15" -> 265.
 * Supports + − × ÷ (and * /), decimals and operator precedence. No eval().
 */
export type CalcOp = '+' | '-' | '×' | '÷';

const OPS: Record<string, CalcOp> = { '+': '+', '-': '-', '−': '-', '×': '×', '*': '×', 'x': '×', '÷': '÷', '/': '÷' };

export function isOperator(ch: string): boolean {
  return ch in OPS;
}

/** Evaluate an expression. Returns null if it is empty or invalid (e.g. "5+", "÷3", "1/0"). */
export function evaluate(expr: string): number | null {
  const s = expr.replace(/[\s,₹]/g, '');
  if (!s) return null;
  const nums: number[] = [];
  const ops: CalcOp[] = [];
  let i = 0;
  let expectNumber = true;
  while (i < s.length) {
    if (expectNumber) {
      const m = /^\d*\.?\d+|^\d+\.?/.exec(s.slice(i));
      if (!m) return null;
      nums.push(Number(m[0]));
      i += m[0].length;
      expectNumber = false;
    } else {
      const op = OPS[s[i] as string];
      if (!op) return null;
      ops.push(op);
      i += 1;
      expectNumber = true;
    }
  }
  if (expectNumber) return null; // trailing operator

  // First pass: × and ÷
  const n2: number[] = [nums[0] as number];
  const o2: CalcOp[] = [];
  for (let k = 0; k < ops.length; k++) {
    const op = ops[k] as CalcOp;
    const rhs = nums[k + 1] as number;
    if (op === '×' || op === '÷') {
      const lhs = n2.pop() as number;
      if (op === '÷' && rhs === 0) return null;
      n2.push(op === '×' ? lhs * rhs : lhs / rhs);
    } else {
      o2.push(op);
      n2.push(rhs);
    }
  }
  // Second pass: + and −
  let result = n2[0] as number;
  for (let k = 0; k < o2.length; k++) {
    const rhs = n2[k + 1] as number;
    result = o2[k] === '+' ? result + rhs : result - rhs;
  }
  if (!Number.isFinite(result)) return null;
  return Math.round(result * 100) / 100;
}

/** True if the expression contains an operator (so the UI should show "= result"). */
export function hasOperator(expr: string): boolean {
  return /[+\-−×÷*/]/.test(expr.replace(/^-/, ''));
}

/**
 * Apply a keypad key to the current expression, preventing invalid input:
 * double operators replace each other, max 2 decimals per number, no leading operator.
 */
export function pressKey(expr: string, key: string): string {
  if (key === 'C') return '';
  if (key === '⌫') return expr.slice(0, -1);
  if (key === '=') {
    const v = evaluate(expr);
    return v === null ? expr : String(v);
  }
  const last = expr.slice(-1);
  if (isOperator(key)) {
    if (!expr) return '';
    if (isOperator(last)) return expr.slice(0, -1) + key;
    if (last === '.') return expr.slice(0, -1) + key;
    return expr + key;
  }
  const current = /[\d.]*$/.exec(expr)?.[0] ?? '';
  if (key === '.') {
    if (current.includes('.')) return expr;
    return expr + (current === '' ? '0.' : '.');
  }
  if (/^\d$/.test(key)) {
    if (/\.\d{2}$/.test(current)) return expr; // max 2 decimals
    if (current === '0') return expr.slice(0, -1) + key; // no leading zeros
    if (current.replace('.', '').length >= 9) return expr; // sane max length
    return expr + key;
  }
  return expr;
}
