import React from 'react';
import { Pressable, View } from 'react-native';
import { Icon, Txt } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { PIN_LENGTH } from '@mm/core/features/settings/logic';

/** Four dots and a big 3×4 number pad. `extra` fills the bottom-left key (e.g. fingerprint). */
export function PinPad({ value, onChange, disabled, extra, onColor }: {
  value: string; onChange: (v: string) => void; disabled?: boolean;
  extra?: { icon: React.ComponentProps<typeof Icon>['name']; label: string; onPress: () => void }; onColor?: string;
}) {
  const { c } = useTheme();
  const fg = onColor ?? c.text;
  const press = (k: string) => {
    if (disabled) return;
    if (k === 'del') onChange(value.slice(0, -1));
    else if (value.length < PIN_LENGTH) onChange(value + k);
  };
  return (
    <View style={{ gap: spacing.xl, width: '100%', maxWidth: 340, alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing.lg }} accessibilityLabel={`${value.length} / ${PIN_LENGTH}`}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <View key={i} style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: fg, backgroundColor: i < value.length ? fg : 'transparent' }} />
        ))}
      </View>
      <View style={{ gap: spacing.sm }}>
        {[['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']].map((row) => (
          <View key={row[0]} style={{ flexDirection: 'row' }}>{row.map((k) => <Key key={k} k={k} fg={fg} onPress={press} disabled={disabled} />)}</View>
        ))}
        <View style={{ flexDirection: 'row' }}>
          {extra ? (
            <Pressable onPress={extra.onPress} accessibilityRole="button" accessibilityLabel={extra.label} style={{ flex: 1, height: 64, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={extra.icon} color={fg} size={30} />
            </Pressable>
          ) : <View style={{ flex: 1 }} />}
          <Key k="0" fg={fg} onPress={press} disabled={disabled} />
          <Key k="del" fg={fg} onPress={press} disabled={disabled} />
        </View>
      </View>
    </View>
  );
}

function Key({ k, fg, onPress, disabled }: { k: string; fg: string; onPress: (k: string) => void; disabled?: boolean }) {
  return (
    <Pressable onPress={() => onPress(k)} disabled={disabled} accessibilityRole="button" accessibilityLabel={k === 'del' ? t('lock.delete') : k}
      style={({ pressed }) => ({ flex: 1, height: 64, alignItems: 'center', justifyContent: 'center', borderRadius: 32, backgroundColor: pressed ? 'rgba(127,127,127,0.25)' : 'transparent' })}>
      {k === 'del' ? <Icon name="backspace-outline" color={fg} size={28} /> : <Txt style={{ fontSize: 30, fontWeight: '500' }} color={fg}>{k}</Txt>}
    </Pressable>
  );
}
