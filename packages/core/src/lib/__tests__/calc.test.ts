import { evaluate, pressKey, hasOperator } from '../calc.ts';

describe('calc.evaluate', () => {
  test('plain numbers', () => {
    expect(evaluate('245')).toBe(245);
    expect(evaluate('99.5')).toBe(99.5);
    expect(evaluate('')).toBeNull();
  });
  test('adds up daily items like Khatabook', () => {
    expect(evaluate('120+80+45')).toBe(245);
    expect(evaluate('500-120')).toBe(380);
  });
  test('operator precedence', () => {
    expect(evaluate('100+20×3')).toBe(160);
    expect(evaluate('30×12÷4')).toBe(90);
    expect(evaluate('10-4÷2')).toBe(8);
  });
  test('accepts * and / and rounds to paise', () => {
    expect(evaluate('10*3/4')).toBe(7.5);
    expect(evaluate('10÷3')).toBe(3.33);
  });
  test('invalid input', () => {
    expect(evaluate('5+')).toBeNull();
    expect(evaluate('÷3')).toBeNull();
    expect(evaluate('5÷0')).toBeNull();
    expect(evaluate('5++3')).toBeNull();
  });
});

describe('calc.pressKey', () => {
  const type = (keys: string[]) => keys.reduce(pressKey, '');
  test('builds expressions', () => {
    expect(type(['1', '2', '0', '+', '8', '0'])).toBe('120+80');
  });
  test('replaces a repeated operator', () => {
    expect(type(['5', '+', '×', '2'])).toBe('5×2');
  });
  test('no leading operator, no double dot, max 2 decimals', () => {
    expect(type(['+', '5'])).toBe('5');
    expect(type(['1', '.', '.', '5'])).toBe('1.5');
    expect(type(['1', '.', '2', '5', '9'])).toBe('1.25');
    expect(type(['.', '5'])).toBe('0.5');
    expect(type(['0', '0', '7'])).toBe('7');
  });
  test('equals, backspace, clear', () => {
    expect(type(['2', '0', '+', '5', '='])).toBe('25');
    expect(type(['2', '0', '⌫'])).toBe('2');
    expect(type(['2', '0', 'C'])).toBe('');
  });
  test('hasOperator', () => {
    expect(hasOperator('120+80')).toBe(true);
    expect(hasOperator('120')).toBe(false);
  });
});
