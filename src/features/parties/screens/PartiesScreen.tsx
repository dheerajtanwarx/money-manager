import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Avatar, BigButton, BrandHeader, CardLink, Chips, Divider, EmptyState, Fab, Field, HeaderTabs, Icon, Money, OverlapCard, SearchBar, Sheet, SplitStat, Txt } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { fromNow } from '@mm/core/lib/date';
import { addParty, listParties, partyTotals, type PartyFilter, type PartyRow, type PartySort } from '@mm/core/features/parties/repo';
import { remindOnWhatsApp, reminderText } from '../remind';
import { useSettings } from '../../settings/store';

type Kind = 'customer' | 'supplier';

export function PartiesScreen() {
  const { c } = useTheme();
  const nav = useNavigation();
  const business = useSettings((s) => s.values.businessName) ?? '';
  const [kind, setKind] = useState<Kind>('customer');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PartyFilter>('all');
  const [sort, setSort] = useState<PartySort>('recent');
  const [rows, setRows] = useState<PartyRow[]>([]);
  const [totals, setTotals] = useState({ get: 0, give: 0 });
  const [filterOpen, setFilterOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');

  const load = useCallback(async () => {
    const [list, tot] = await Promise.all([listParties(kind, search, filter, sort), partyTotals(kind)]);
    setRows(list);
    setTotals(tot);
  }, [kind, search, filter, sort]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const saveNew = async () => {
    if (!newName.trim()) return;
    const id = await addParty({ name: newName, phone: newPhone.trim() || null, kind });
    const name = newName.trim();
    setAdding(false); setNewName(''); setNewPhone('');
    nav.navigate('PartyLedger', { partyId: id, name });
  };

  const addLabel = t(kind === 'customer' ? 'parties.addCustomer' : 'parties.addSupplier');
  const filtered = filter !== 'all' || sort !== 'recent';

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BrandHeader>
        <HeaderTabs tabs={[{ value: 'customer', label: t('parties.customers') }, { value: 'supplier', label: t('parties.suppliers') }]} value={kind} onChange={setKind} />
      </BrandHeader>

      <OverlapCard>
        <SplitStat
          left={{ label: t('parties.youWillGive'), value: <Money paise={totals.give} color={c.green} size="xl" /> }}
          right={{ label: t('parties.youWillGet'), value: <Money paise={totals.get} color={c.red} size="xl" /> }} />
        <CardLink label={t('parties.report')} onPress={() => nav.navigate('Reports')} />
      </OverlapCard>

      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.sm }}>
        <SearchBar value={search} onChangeText={setSearch} placeholder={t(kind === 'customer' ? 'parties.searchCustomer' : 'parties.searchSupplier')}
          actions={[{ icon: filtered ? 'filter' : 'filter-variant', label: t('parties.filters'), onPress: () => setFilterOpen(true), active: filtered }]} />
      </View>

      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        style={{ backgroundColor: rows.length ? c.surface : c.bg }}
        contentContainerStyle={{ paddingBottom: 96 }}
        ItemSeparatorComponent={() => <Divider inset={72} />}
        renderItem={({ item }) => <PartyListRow row={item} onPress={() => nav.navigate('PartyLedger', { partyId: item.id, name: item.name })}
          onRemind={() => void remindOnWhatsApp(item.phone, reminderText(item.name, item.balance, business))} />}
        ListEmptyComponent={
          <EmptyState icon="account-group-outline" title="" message={search || filter !== 'all' ? t('parties.noMatch') : t(kind === 'customer' ? 'parties.emptyCustomers' : 'parties.emptySuppliers')} />
        }
      />

      <Fab label={addLabel} icon="account-plus" onPress={() => setAdding(true)} />

      {/* Filter sheet */}
      <Sheet visible={filterOpen} onClose={() => setFilterOpen(false)} title={t('parties.filterTitle')}>
        <Txt variant="label">{t('parties.filters')}</Txt>
        <Chips wrap value={filter} onChange={setFilter} options={[
          { value: 'all', label: t('parties.filterAll') }, { value: 'get', label: t('parties.filterGet') },
          { value: 'give', label: t('parties.filterGive') }, { value: 'settled', label: t('parties.filterSettled') },
        ]} />
        <Txt variant="label">{t('parties.sortBy')}</Txt>
        <Chips wrap value={sort} onChange={setSort} options={[
          { value: 'recent', label: t('parties.sortRecent') }, { value: 'highest', label: t('parties.sortHighest') },
          { value: 'name', label: t('parties.sortName') }, { value: 'oldest', label: t('parties.sortOldest') },
        ]} />
        <BigButton label={t('common.save')} onPress={() => setFilterOpen(false)} />
      </Sheet>

      {/* Add party sheet */}
      <Sheet visible={adding} onClose={() => setAdding(false)} title={addLabel}>
        <Field label={t('parties.name')} value={newName} onChangeText={setNewName} autoFocus autoCapitalize="words" />
        <Field label={t('parties.phone')} value={newPhone} onChangeText={setNewPhone} keyboardType="phone-pad" />
        <BigButton label={t('common.save')} onPress={() => void saveNew()} disabled={!newName.trim()} />
      </Sheet>
    </View>
  );
}

function PartyListRow({ row, onPress, onRemind }: { row: PartyRow; onPress: () => void; onRemind: () => void }) {
  const { c } = useTheme();
  const get = row.balance > 0;
  const give = row.balance < 0;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={row.name}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 72, backgroundColor: pressed ? c.surfaceAlt : c.surface })}>
      <Avatar name={row.name} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt numberOfLines={1} style={{ fontSize: 16, fontWeight: '500' }}>{row.name}</Txt>
        <Txt variant="muted">{fromNow(row.last_activity)}</Txt>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Money paise={Math.abs(row.balance)} color={get ? c.red : give ? c.green : c.textMuted} size="lg" />
        {get ? (
          <Pressable onPress={onRemind} hitSlop={12} accessibilityRole="button" accessibilityLabel={`${t('parties.remind')} ${row.name}`}
            style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Txt color={c.primary} style={{ fontSize: 12, fontWeight: '700', letterSpacing: 0.4 }}>{t('parties.remind').toUpperCase()}</Txt>
            <Icon name="chevron-right" size={16} color={c.primary} />
          </Pressable>
        ) : (
          <Txt style={{ fontSize: 12 }} color={c.textMuted}>{give ? t('parties.youWillGive') : t('parties.settled')}</Txt>
        )}
      </View>
    </Pressable>
  );
}
