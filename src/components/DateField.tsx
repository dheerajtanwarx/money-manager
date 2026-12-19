import React, { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Txt } from './Txt';
import { Icon } from './Icon';
import { radius, spacing, touch, useTheme } from '../theme';
import { addDays, formatDate, todayISO, toISO, type ISODate } from '@mm/core/lib/date';
import { t } from '@mm/core/i18n';

/** Date button showing DD/MM/YYYY with a calendar icon; optional Today / Yesterday shortcuts. */
export function DateField({ value, onChange, label, shortcuts = true, compact = false }: {
  value: ISODate; onChange: (d: ISODate) => void; label?: string; shortcuts?: boolean; compact?: boolean;
}) {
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

  const shown = value === today ? `${t('common.today')}, ${formatDate(value)}` : value === yesterday ? `${t('common.yesterday')}, ${formatDate(value)}` : formatDate(value);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Txt variant="muted" style={{ fontWeight: '500' }}>{label}</Txt> : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
        <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${label ?? t('common.date')} ${formatDate(value)}`}
          style={{ minHeight: compact ? 40 : touch, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface,
            paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, alignSelf: 'flex-start' }}>
          <Icon name="calendar-month-outline" size={20} color={c.primary} />
          <Txt style={{ fontWeight: '500' }}>{shown}</Txt>
          <Icon name="menu-down" size={20} color={c.textMuted} />
        </Pressable>
        {shortcuts && value !== today ? (
          <Pressable onPress={() => onChange(today)} accessibilityRole="button" hitSlop={8} style={{ paddingHorizontal: spacing.sm, minHeight: 40, justifyContent: 'center' }}>
            <Txt color={c.primary} style={{ fontWeight: '600' }}>{t('common.today')}</Txt>
          </Pressable>
        ) : null}
        {shortcuts && value === today ? (
          <Pressable onPress={() => onChange(yesterday)} accessibilityRole="button" hitSlop={8} style={{ paddingHorizontal: spacing.sm, minHeight: 40, justifyContent: 'center' }}>
            <Txt color={c.primary} style={{ fontWeight: '600' }}>{t('common.yesterday')}</Txt>
          </Pressable>
        ) : null}
      </View>
      {iosOpen && Platform.OS === 'ios' ? (
        <DateTimePicker value={new Date(value + 'T00:00:00')} mode="date" display="inline" onChange={(_, d) => { if (d) { onChange(toISO(d)); setIosOpen(false); } }} />
      ) : null}
    </View>
  );
}
