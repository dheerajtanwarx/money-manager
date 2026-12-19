import React, { useCallback, useLayoutEffect, useState } from 'react';
import { Pressable, SectionList, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import dayjs from 'dayjs';
import { BigButton, Card, EmptyState, EntryRow, Money, StatusBadge, Txt, confirmDelete, useToast } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { formatDate, monthKey } from '@mm/core/lib/date';
import { sumPaise } from '@mm/core/lib/money';
import type { RootScreenProps } from '../../../app/types';
import { familyHistory, type FamilyEntry } from '@mm/core/features/family/repo';
import { deleteTx, restoreTx } from '@mm/core/features/expenses/repo';
import { deleteEntry, deleteParty, restoreEntry } from '@mm/core/features/parties/repo';
import { LinkedNotes } from '../../notes/LinkedNotes';

export function FamilyPersonScreen({ route, navigation }: RootScreenProps<'FamilyPerson'>) {
  const { partyId, name } = route.params;
  const { c } = useTheme();
  const showToast = useToast((s) => s.show);
  const [entries, setEntries] = useState<FamilyEntry[]>([]);

  const load = useCallback(async () => setEntries(await familyHistory(partyId)), [partyId]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const removePerson = useCallback(async () => {
    if (!(await confirmDelete(undefined, t('family.deletePerson', { name })))) return;
    await deleteParty(partyId);
    navigation.goBack();
  }, [name, navigation, partyId]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: name,
      headerRight: () => (
        <Pressable onPress={() => void removePerson()} accessibilityRole="button" hitSlop={12}>
          <Txt bold color={c.onBrand}>{t('common.delete')}</Txt>
        </Pressable>
      ),
    });
  }, [navigation, name, removePerson, c.onBrand]);

  const received = entries.filter((e) => e.kind !== 'returned');
  const sections = groupByMonth(entries);

  const total = sumPaise(received.map((e) => e.amount));
  const toReturn = Math.max(0, sumPaise(entries.map((e) => (e.kind === 'borrowed' ? e.amount : e.kind === 'returned' ? -e.amount : 0))));

  const remove = async (e: FamilyEntry) => {
    if (!(await confirmDelete())) return;
    if (e.kind === 'gift') {
      const row = await deleteTx(e.id);
      if (row) showToast(t('common.deleted'), async () => { await restoreTx(row); await load(); });
    } else {
      const row = await deleteEntry(e.id);
      if (row) showToast(t('common.deleted'), async () => { await restoreEntry(row); await load(); });
    }
    await load();
  };

  const open = (e: FamilyEntry) => {
    if (e.kind === 'gift') navigation.navigate('TxForm', { type: 'income', id: e.id });
    else navigation.navigate('PartyEntryForm', { partyId, kind: e.kind === 'borrowed' ? 'got' : 'gave', id: e.id });
  };

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <SectionList
        sections={sections}
        keyExtractor={(e) => e.kind + e.id}
        ListHeaderComponent={
          <View style={{ padding: spacing.lg }}>
            <Card>
              <View style={{ flexDirection: 'row' }}>
                <View style={{ flex: 1 }}><Txt variant="muted">{t('family.total')}</Txt><Money paise={total} tone="in" size="xl" /></View>
                <View style={{ flex: 1 }}><Txt variant="muted">{t('family.toReturn')}</Txt><Money paise={toReturn} tone={toReturn > 0 ? 'out' : undefined} size="xl" /></View>
              </View>
            </Card>
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: c.surfaceAlt }}>
            <Txt bold>{dayjs(section.month + '-01').format('MMMM YYYY')}</Txt>
            <Money paise={section.total} tone="in" size="md" />
          </View>
        )}
        renderItem={({ item }) => (
          <EntryRow
            title={item.note || t(item.kind === 'gift' ? 'family.gift' : item.kind === 'borrowed' ? 'family.loan' : 'family.returned')}
            subtitle={formatDate(item.date)}
            amount={item.amount}
            direction={item.kind === 'returned' ? 'out' : 'in'}
            onPress={() => open(item)}
            onLongPress={() => void remove(item)}
            right={item.kind === 'borrowed' ? <StatusBadge status="due" label={t('family.loan')} />
              : item.kind === 'returned' ? <StatusBadge status="paid" label={t('family.returned')} /> : undefined}
          />
        )}
        ListEmptyComponent={<EmptyState message={t('family.emptyHistory')} />}
        ListFooterComponent={<View style={{ padding: spacing.lg }}><LinkedNotes type="party" id={partyId} /></View>}
      />
      <View style={{ flexDirection: 'row', gap: spacing.md, padding: spacing.md, backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border }}>
        {toReturn > 0 ? (
          <BigButton kind="red" label={t('family.returnMoney')} style={{ flex: 1 }} onPress={() => navigation.navigate('PartyEntryForm', { partyId, kind: 'gave' })} />
        ) : null}
        <BigButton kind="green" label={t('family.received')} style={{ flex: 1 }} onPress={() => navigation.navigate('ReceiveMoney', { partyId, name })} />
      </View>
    </SafeAreaView>
  );
}

function groupByMonth(entries: readonly FamilyEntry[]) {
  const map = new Map<string, FamilyEntry[]>();
  for (const e of entries) {
    const k = monthKey(e.date);
    map.set(k, [...(map.get(k) ?? []), e]);
  }
  return [...map.entries()].map(([month, data]) => ({ month, data, total: sumPaise(data.filter((x) => x.kind !== 'returned').map((x) => x.amount)) }));
}
