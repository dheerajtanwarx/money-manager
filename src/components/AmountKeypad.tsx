import React from 'react';
import { Pressable, View } from 'react-native';
import { Txt } from './Txt';
import { font, radius, spacing, useTheme } from '../theme';
import { evaluate, hasOperator, pressKey } from '../lib/calc';
import { formatINR, toPaise } from '../lib/money';

const ROWS = [
  ['7', '8', '9', '÷'],
  ['4', '5', '6', '×'],
  ['1', '2', '3', '-'],
  ['.', '0', '⌫', '+'],
] as const;

/** Big amount display; shows the live calculated result when the user types a sum like "120+80". */
export function AmountDisplay({ expr, active, onPress, tone }: { expr: string; active: boolean; onPress: () => void; tone: 'in' | 'out' }) {
  const { c } = useTheme();
  const value = evaluate(expr);
  const color = tone === 'in' ? c.green : c.red;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Amount"
      style={{ borderWidth: 2, borderColor: active ? color : c.border, borderRadius: radius.md, padding: spacing.lg, backgroundColor: c.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Txt bold color={color} style={{ fontSize: font.huge }}>₹ </Txt>
        <Txt bold color={expr ? c.text : c.textMuted} style={{ fontSize: font.huge, flex: 1 }} numberOfLines={1} adjustsFontSizeToFit>
          {expr || '0'}
        </Txt>
      </View>
      {hasOperator(expr) ? (
        <Txt bold color={color} style={{ fontSize: font.lg, marginTop: spacing.xs }}>
          = {value === null ? '…' : formatINR(toPaise(value))}
        </Txt>
      ) : null}
    </Pressable>
  );
}

/** Khatabook-style keypad with a built-in calculator. Long-press ⌫ to clear. */
export function AmountKeypad({ expr, onChange }: { expr: string; onChange: (next: string) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: spacing.xs, backgroundColor: c.surfaceAlt, padding: spacing.sm, borderRadius: radius.md }}>
      {ROWS.map((row) => (
        <View key={row.join('')} style={{ flexDirection: 'row', gap: spacing.xs }}>
          {row.map((k) => {
            const isOp = k === '÷' || k === '×' || k === '-' || k === '+';
            return (
              <Pressable key={k}
                onPress={() => onChange(pressKey(expr, k))}
                onLongPress={k === '⌫' ? () => onChange('') : undefined}
                accessibilityRole="button" accessibilityLabel={k === '⌫' ? 'Backspace' : k}
                style={({ pressed }) => ({
                  flex: 1, height: 54, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: pressed ? c.border : isOp ? c.greyBg : c.surface,
                })}>
                <Txt bold color={isOp ? c.primary : c.text} style={{ fontSize: font.xl }}>{k === '-' ? '−' : k}</Txt>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
