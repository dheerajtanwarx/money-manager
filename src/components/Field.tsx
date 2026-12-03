import React, { useState } from 'react';
import { Switch, TextInput, View, type TextInputProps } from 'react-native';
import { Txt } from './Txt';
import { font, radius, spacing, touch, useTheme } from '../theme';

/** Outlined text input; the border turns blue while typing. */
export function Field({ label, style, onFocus, onBlur, ...rest }: TextInputProps & { label?: string }) {
  const { c } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Txt variant="muted" style={{ fontWeight: '500' }}>{label}</Txt> : null}
      <TextInput
        placeholderTextColor={c.textMuted}
        accessibilityLabel={label}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        style={[{ minHeight: touch, borderRadius: radius.md, borderWidth: focused ? 1.5 : 1, borderColor: focused ? c.primary : c.border,
          backgroundColor: c.surface, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: font.md, color: c.text }, style]}
        {...rest}
      />
    </View>
  );
}

/** Settings-style row: title, optional hint, switch on the right. */
export function SwitchRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touch, paddingVertical: spacing.xs }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={{ fontWeight: '500' }}>{label}</Txt>
        {hint ? <Txt variant="muted">{hint}</Txt> : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label}
        trackColor={{ true: c.primary + '88', false: c.border }} thumbColor={value ? c.primary : '#F4F4F4'} />
    </View>
  );
}
