import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Avatar, Chips, EmptyState, Fab, Money, SearchBar, Txt } from '../../../components';
import { font, radius, spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { todayISO } from '@mm/core/lib/date';
import type { RootScreenProps } from '../../../app/types';
import { workerSummaries, type WorkerSummary } from '@mm/core/features/workers/repo';
import { salaryLabel } from '@mm/core/features/workers/format';

export function WorkersScreen({ navigation }: RootScreenProps<'Workers'>) {
  const { c } = useTheme();
  const [rows, setRows] = useState<WorkerSummary[]>([]);
  const [show, setShow] = useState<'active' | 'inactive'>('active');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => setRows(await workerSummaries(todayISO())), []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const visible = rows.filter((w) => (show === 'active' ? w.active : !w.active) && w.name.toLowerCase().includes(search.trim().toLowerCase()));
  const due = rows.filter((w) => w.active).reduce((s, w) => s + Math.max(0, w.balance), 0);
  const adv = rows.filter((w) => w.active).reduce((s, w) => s + Math.max(0, -w.balance), 0);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <FlatList
        data={visible}
        keyExtractor={(w) => w.id}
        contentContainerStyle={{ paddingBottom: 120 }}
        ListHeaderComponent={
          <View style={{ padding: spacing.md, gap: spacing.md }}>
            <View style={{ flexDirection: 'row', backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.border }}>
              <View style={{ flex: 1, padding: spacing.md, borderRightWidth: 1, borderColor: c.border }}>
                <Money paise={due} color={c.orange} size="xl" />
                <Txt variant="muted">{t('staff.totalDue')}</Txt>
              </View>
              <View style={{ flex: 1, padding: spacing.md }}>
                <Money paise={adv} color={c.primary} size="xl" />
                <Txt variant="muted">{t('staff.totalAdvance')}</Txt>
              </View>
            </View>
            <SearchBar value={search} onChangeText={setSearch} placeholder={t('staff.search')} />
            <Chips value={show} onChange={setShow} options={[{ value: 'active', label: t('staff.active') }, { value: 'inactive', label: t('staff.inactive') }]} />
          </View>
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => navigation.navigate('WorkerDetail', { workerId: item.id, name: item.name })} accessibilityRole="button" accessibilityLabel={item.name}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 80, backgroundColor: pressed ? c.surfaceAlt : c.surface, borderBottomWidth: 1, borderColor: c.border })}>
            <Avatar name={item.name} bg="#FBF3DA" fg="#8A6D12" />
            <View style={{ flex: 1 }}>
              <Txt style={{ fontSize: font.lg }} numberOfLines={1}>{item.name}</Txt>
              <Txt variant="muted">{salaryLabel(item.salary_type, item.salary_amount)}</Txt>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Money paise={Math.abs(item.balance)} color={item.balance > 0 ? c.orange : item.balance < 0 ? c.primary : c.textMuted} size="xl" />
              <Txt variant="small" color={item.balance > 0 ? c.orange : item.balance < 0 ? c.primary : c.textMuted}>
                {(item.balance > 0 ? t('staff.due') : item.balance < 0 ? t('staff.advance') : t('staff.clear')).toUpperCase()}
              </Txt>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={<EmptyState message={t('staff.empty')} actionLabel={t('staff.addStaff')} onAction={() => navigation.navigate('WorkerForm', {})} />}
      />
      <Fab label={t('staff.addStaff')} icon="account-plus" onPress={() => navigation.navigate('WorkerForm', {})} />
    </View>
  );
}
