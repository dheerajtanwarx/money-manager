import React from 'react';
import { formatINR, type Paise } from '@mm/core/lib/money';
import { Txt, type TxtProps } from './Txt';
import { font, useTheme } from '../theme';

export interface MoneyProps extends Omit<TxtProps, 'children'> {
  paise: Paise;
  /** 'in' = green, 'out' = red, undefined = default text colour. */
  tone?: 'in' | 'out' | 'auto';
  size?: keyof typeof font;
  /** Show + for positive amounts. */
  signed?: boolean;
}

export function Money({ paise, tone, size = 'lg', signed, style, ...rest }: MoneyProps) {
  const { c } = useTheme();
  const resolved = tone === 'auto' ? (paise < 0 ? 'out' : paise > 0 ? 'in' : undefined) : tone;
  const color = resolved === 'in' ? c.green : resolved === 'out' ? c.red : c.text;
  return (
    <Txt bold color={color} style={[{ fontSize: font[size], fontWeight: '700', fontVariant: ['tabular-nums'] }, style]} {...rest}>
      {formatINR(paise, { signed })}
    </Txt>
  );
}
