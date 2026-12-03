import React from 'react';
import { Switch, TextInput, View, type TextInputProps } from 'react-native';
import { Txt } from './Txt';
import { font, radius, spacing, touch, useTheme } from '../theme';

export function Field({ label, style, ...rest }: TextInputProps & { label?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      {label ? <Txt variant="label">{label}</Txt> : null}
      <TextInput
        placeholderTextColor={c.textMuted}
        accessibilityLabel={label}
        style={[{ minHeight: touch, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, fontSize: font.md, color: c.text }, style]}
        {...rest}
      />
    </View>
  );
}

export function SwitchRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touch, backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: value ? c.orange : c.border, padding: spacing.md }}>
      <View style={{ flex: 1 }}>
        <Txt variant="title">{label}</Txt>
        {hint ? <Txt variant="muted">{hint}</Txt> : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );
}
