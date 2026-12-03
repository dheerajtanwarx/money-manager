import React, { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Txt } from './Txt';
import { Chips } from './Chips';
import { radius, spacing, touch, useTheme } from '../theme';
import { addDays, formatDate, todayISO, toISO, type ISODate } from '../lib/date';
import { t } from '../i18n';

/** Date picker showing DD/MM/YYYY, with Today / Yesterday shortcuts. */
export function DateField({ value, onChange, label, shortcuts = true }: { value: ISODate; onChange: (d: ISODate) => void; label?: string; shortcuts?: boolean }) {
  const { c } = useTheme();
  const [iosOpen, setIosOpen] = useState(false);
  const today = todayISO();
  const yesterday = addDays(today, -1);

  const open = () => {
    const current = new Date(value + 'T00:00:00');
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: current, mode: 'date', onChange: (e, d) => { if (e.type === 'set' && d) onChange(toISO(d)); } });
    } else {
      setIosOpen((o) => !o);
    }
  };

  const quick = value === today ? 'today' : value === yesterday ? 'yesterday' : 'other';
  return (
    <View style={{ gap: spacing.sm }}>
      {label ? <Txt variant="label">{label}</Txt> : null}
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${label ?? t('common.date')} ${formatDate(value)}`}
        style={{ minHeight: touch, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Txt style={{ fontSize: 20 }}>📅</Txt>
        <Txt variant="title">{formatDate(value)}</Txt>
      </Pressable>
      {shortcuts ? (
        <Chips
          options={[{ value: 'today', label: t('common.today') }, { value: 'yesterday', label: t('common.yesterday') }]}
          value={quick}
          onChange={(v) => onChange(v === 'today' ? today : yesterday)}
        />
      ) : null}
      {iosOpen && Platform.OS === 'ios' ? (
        <DateTimePicker value={new Date(value + 'T00:00:00')} mode="date" display="inline" onChange={(_, d) => { if (d) { onChange(toISO(d)); setIosOpen(false); } }} />
      ) : null}
    </View>
  );
}
