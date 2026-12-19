import React from 'react';
import { Pressable, View } from 'react-native';
import { Txt } from './Txt';
import { Icon } from './Icon';
import { spacing, useTheme } from '../theme';
import { evaluate, hasOperator, pressKey } from '@mm/core/lib/calc';
import { formatINR, toPaise } from '@mm/core/lib/money';
import { t } from '@mm/core/i18n';

const ROWS = [
  ['1', '2', '3', '×'],
  ['4', '5', '6', '÷'],
  ['7', '8', '9', '-'],
  ['.', '0', '⌫', '+'],
] as const;

/** Big ₹ amount on a coloured underline; shows the live result for sums like "120+80". */
export function AmountDisplay({ expr, active, onPress, tone }: { expr: string; active: boolean; onPress: () => void; tone: 'in' | 'out' }) {
  const { c } = useTheme();
  const value = evaluate(expr);
  const color = tone === 'in' ? c.green : c.red;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${t('common.amount')} ${expr || '0'}`} style={{ gap: 4 }}>
      <Txt variant="muted" color={active ? color : c.textMuted} style={{ fontWeight: '500' }}>{t('common.amount')}</Txt>
      <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 2, borderColor: active ? color : c.border, paddingBottom: 4 }}>
        <Txt color={color} style={{ fontSize: 30, fontWeight: '700' }}>₹ </Txt>
        <Txt color={expr ? color : c.textMuted} style={{ fontSize: 30, fontWeight: '700', flex: 1 }} numberOfLines={1} adjustsFontSizeToFit>
          {expr ? expr.replace(/-/g, '−') : '0'}
        </Txt>
      </View>
      {hasOperator(expr) ? (
        <Txt color={c.textMuted} style={{ fontSize: 15, fontWeight: '600' }}>
          = {value === null ? '…' : formatINR(toPaise(value), { showPaise: true })}
        </Txt>
      ) : null}
    </Pressable>
  );
}

/** Khatabook-style calculator keypad on a grey panel. Long-press ⌫ to clear. */
export function AmountKeypad({ expr, onChange }: { expr: string; onChange: (next: string) => void }) {
  const { c, isDark } = useTheme();
  return (
    <View style={{ gap: 6, backgroundColor: isDark ? c.bg : '#E9ECF1', padding: 6, marginHorizontal: -spacing.md, marginBottom: -spacing.sm }}>
      {ROWS.map((row) => (
        <View key={row.join('')} style={{ flexDirection: 'row', gap: 6 }}>
          {row.map((k) => {
            const isOp = k === '÷' || k === '×' || k === '-' || k === '+';
            return (
              <Pressable key={k}
                onPress={() => onChange(pressKey(expr, k))}
                onLongPress={k === '⌫' ? () => onChange('') : undefined}
                accessibilityRole="button" accessibilityLabel={k === '⌫' ? t('lock.delete') : k}
                style={({ pressed }) => ({
                  flex: 1, height: 48, borderRadius: 6, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: pressed ? c.border : isOp ? (isDark ? c.surfaceAlt : '#DCE3EE') : c.surface,
                })}>
                {k === '⌫' ? <Icon name="backspace-outline" size={22} color={c.text} />
                  : <Txt color={isOp ? c.primary : c.text} style={{ fontSize: 22, fontWeight: isOp ? '700' : '500' }}>{k === '-' ? '−' : k}</Txt>}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
