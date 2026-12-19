import React, { useCallback, useState } from 'react';
import { SectionList, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Chips, DateField, EmptyState, Fab, SearchBar, Txt, confirmDelete, useToast } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { addDays, formatDate, monthEnd, monthKey, monthStart, startOfWeekISO, todayISO, type ISODate } from '@mm/core/lib/date';
import type { RootScreenProps } from '../../../app/types';
import { deleteNote, listNotes, restoreNote, type LinkType, type NoteRow } from '@mm/core/features/notes/repo';
import { NoteCard } from '../NoteCard';

type Period = 'all' | 'today' | 'week' | 'month' | 'custom';

export function NotesScreen({ navigation }: RootScreenProps<'Notes'>) {
  const { c } = useTheme();
  const showToast = useToast((s) => s.show);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<Period>('all');
  const [link, setLink] = useState<'all' | LinkType>('all');
  const [from, setFrom] = useState<ISODate>(addDays(todayISO(), -30));
  const [to, setTo] = useState<ISODate>(todayISO());

  const load = useCallback(async () => {
    const today = todayISO();
    const range: Record<Period, [ISODate | null, ISODate | null]> = {
      all: [null, null], today: [today, today], week: [startOfWeekISO(today), addDays(startOfWeekISO(today), 6)],
      month: [monthStart(monthKey(today)), monthEnd(monthKey(today))], custom: [from, to],
    };
    const [f, tt] = range[period];
    setNotes(await listNotes({ search, from: f, to: tt, linkedType: link === 'all' ? null : link }));
  }, [search, period, link, from, to]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const sections = groupByDate(notes);
  const filtering = !!search || period !== 'all' || link !== 'all';

  const remove = async (n: NoteRow) => {
    if (!(await confirmDelete())) return;
    const row = await deleteNote(n.id);
    await load();
    if (row) showToast(t('common.deleted'), async () => { await restoreNote(row); await load(); });
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <SectionList
        sections={sections}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{ paddingBottom: 120 }}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <View style={{ padding: spacing.md, gap: spacing.md }}>
            <SearchBar value={search} onChangeText={setSearch} placeholder={t('notes.search')} />
            <Chips value={period} onChange={setPeriod} options={[
              { value: 'all', label: t('common.allTime') }, { value: 'today', label: t('common.today') },
              { value: 'week', label: t('common.thisWeek') }, { value: 'month', label: t('common.thisMonth') }, { value: 'custom', label: t('common.custom') },
            ]} />
            {period === 'custom' ? (
              <View style={{ flexDirection: 'row', gap: spacing.md }}>
                <View style={{ flex: 1 }}><DateField label={t('common.from')} value={from} onChange={setFrom} shortcuts={false} /></View>
                <View style={{ flex: 1 }}><DateField label={t('common.to')} value={to} onChange={setTo} shortcuts={false} /></View>
              </View>
            ) : null}
            <Chips value={link} onChange={setLink} options={[
              { value: 'all', label: t('common.all') }, { value: 'worker', label: t('notes.linkTypes.worker') },
              { value: 'party', label: t('notes.linkTypes.party') }, { value: 'tenant', label: t('notes.linkTypes.tenant') }, { value: 'loan', label: t('notes.linkTypes.loan') },
            ]} />
          </View>
        }
        renderSectionHeader={({ section }) => (
          <Txt variant="label" style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xs }}>{formatDate(section.date)}</Txt>
        )}
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.sm }}>
            <NoteCard note={item} onPress={() => navigation.navigate('NoteForm', { id: item.id })} onLongPress={() => void remove(item)} />
          </View>
        )}
        ListEmptyComponent={<EmptyState message={filtering ? t('notes.noMatch') : t('notes.empty')} actionLabel={t('notes.add')} onAction={() => navigation.navigate('NoteForm', {})} />}
      />
      <Fab label={t('notes.add')} icon="note-plus" onPress={() => navigation.navigate('NoteForm', {})} />
    </View>
  );
}

function groupByDate(notes: readonly NoteRow[]) {
  const map = new Map<string, NoteRow[]>();
  for (const n of notes) map.set(n.date, [...(map.get(n.date) ?? []), n]);
  return [...map.entries()].map(([date, data]) => ({ date, data }));
}
