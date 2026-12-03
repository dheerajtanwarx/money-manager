import React from 'react';
import { Text, type TextProps } from 'react-native';
import { font, useTheme } from '../theme';

type Variant = 'body' | 'muted' | 'title' | 'heading' | 'label' | 'small';

export interface TxtProps extends TextProps {
  variant?: Variant;
  color?: string;
  bold?: boolean;
}

/** Themed text with readable defaults. Use for every visible string. */
export function Txt({ variant = 'body', color, bold, style, ...rest }: TxtProps) {
  const { c } = useTheme();
  const base = {
    body: { fontSize: font.md, color: c.text },
    muted: { fontSize: font.sm, color: c.textMuted },
    small: { fontSize: 12, color: c.textMuted },
    label: { fontSize: 12, color: c.textMuted, fontWeight: '600' as const, textTransform: 'uppercase' as const, letterSpacing: 0.4 },
    title: { fontSize: 16, color: c.text, fontWeight: '600' as const },
    heading: { fontSize: font.xl, color: c.text, fontWeight: '700' as const },
  }[variant];
  return <Text maxFontSizeMultiplier={1.4} style={[base, color ? { color } : null, bold ? { fontWeight: '600' } : null, style]} {...rest} />;
}
