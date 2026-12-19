import React, { useCallback, useMemo, useState } from 'react';
import { SectionList, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BigButton, Card, Chips, DateField, EmptyState, EntryRow, Money, SearchBar, Txt, confirmDelete, useToast } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t, catName } from '@mm/core/i18n';
import { addDays, formatDate, monthEnd, monthKey, monthStart, startOfWeekISO, todayISO, type ISODate } from '@mm/core/lib/date';
import { sumPaise, type Paise } from '@mm/core/lib/money';
import type { Category, Scope, TxType } from '@mm/core/db/types';
import { listCategories } from '@mm/core/features/categories/repo';
import { deleteTx, ledgerTotal, listTx, restoreTx, type TxRow } from '@mm/core/features/expenses/repo';
import { useScopeLabel } from '../../settings/useScopeLabel';

type Period = 'today' | 'week' | 'month' | 'all' | 'custom';
type ScopeFilter = 'all' | Scope;

function periodRange(p: Period, from: ISODate, to: ISODate): { from: ISODate | null; to: ISODate | null } {
  const today = todayISO();
  switch (p) {
    case 'today': return { from: today, to: today };
    case 'week': return { from: startOfWeekISO(today), to: addDays(startOfWeekISO(today), 6) };
    case 'month': return { from: monthStart(monthKey(today)), to: monthEnd(monthKey(today)) };
    case 'custom': return { from, to };
    default: return { from: null, to: null };
  }
}

/** Shared list for the Expenses and Income tabs: totals, filters, search, grouped by date. */
export function TxListScreen({ type }: { type: TxType }) {
  const { c } = useTheme();
  const nav = useNavigation();
  const scopeLabel = useScopeLabel();
  const showToast = useToast((s) => s.show);
  const isIncome = type === 'income';

  const [scope, setScope] = useState<ScopeFilter>('all');
  const [period, setPeriod] = useState<Period>('month');
  const [from, setFrom] = useState<ISODate>(addDays(todayISO(), -30));
  const [to, setTo] = useState<ISODate>(todayISO());
  const [categoryId, setCategoryId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<TxRow[]>([]);
  const [cats, setCats] = useState<Category[]>([]);
  const [summary, setSummary] = useState<{ today: Paise; week: Paise; month: Paise }>({ today: 0, week: 0, month: 0 });

  const load = useCallback(async () => {
    const range = periodRange(period, from, to);
    const s = scope === 'all' ? null : scope;
    const today = todayISO();
    const wk = startOfWeekISO(today);
    const m = monthKey(today);
    const [list, categories, d, w, mo] = await Promise.all([
      listTx({ type, scope: s, from: range.from, to: range.to, categoryId: categoryId === 'all' ? null : categoryId, search }),
      listCategories(type),
      ledgerTotal(type, today, today, s),
      ledgerTotal(type, wk, addDays(wk, 6), s),
      ledgerTotal(type, monthStart(m), monthEnd(m), s),
    ]);
    setRows(list);
    setCats(categories);
    setSummary({ today: d, week: w, month: mo });
  }, [type, scope, period, from, to, categoryId, search]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const sections = useMemo(() => {
    const map = new Map<string, TxRow[]>();
    for (const r of rows) {
      const list = map.get(r.date) ?? [];
      list.push(r);
      map.set(r.date, list);
    }
    return [...map.entries()].map(([date, data]) => ({ date, data, total: sumPaise(data.map((x) => x.amount)) }));
  }, [rows]);

  const listTotal = sumPaise(rows.map((r) => r.amount));
  const visibleCats = cats.filter((x) => scope === 'all' || x.scope === null || x.scope === scope);
  const tone = isIncome ? 'in' : 'out';

  const add = () => nav.navigate('TxForm', { type, scope: scope === 'all' ? undefined : scope });

  const remove = async (row: TxRow) => {
    if (!(await confirmDelete())) return;
    const deleted = await deleteTx(row.id);
    await load();
    if (deleted) showToast(t('common.deleted'), async () => { await restoreTx(deleted); await load(); });
  };

  const header = (
    <View style={{ padding: spacing.lg, gap: spacing.md }}>
      <Card>
        <View style={{ flexDirection: 'row' }}>
          {([['today', summary.today], ['thisWeek', summary.week], ['thisMonth', summary.month]] as const).map(([k, v]) => (
            <View key={k} style={{ flex: 1, gap: 2 }}>
              <Txt variant="muted">{t(`common.${k}`)}</Txt>
              <Money paise={v} tone={tone} size="md" />
            </View>
          ))}
        </View>
      </Card>
      <SearchBar value={search} onChangeText={setSearch} />
      <Chips options={[{ value: 'all', label: t('common.all') }, { value: 'home', label: scopeLabel('home') }, { value: 'business', label: scopeLabel('business') }]}
        value={scope} onChange={(v) => { setScope(v); setCategoryId('all'); }} />
      <Chips options={[
        { value: 'today', label: t('common.today') }, { value: 'week', label: t('common.thisWeek') }, { value: 'month', label: t('common.thisMonth') },
        { value: 'all', label: t('common.allTime') }, { value: 'custom', label: t('common.custom') },
      ]} value={period} onChange={setPeriod} />
      {period === 'custom' ? (
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <View style={{ flex: 1 }}><DateField label={t('common.from')} value={from} onChange={setFrom} shortcuts={false} /></View>
          <View style={{ flex: 1 }}><DateField label={t('common.to')} value={to} onChange={setTo} shortcuts={false} /></View>
        </View>
      ) : null}
      <Chips options={[{ value: 'all', label: t('common.all') }, ...visibleCats.map((x) => ({ value: x.id, label: x.name }))]} value={categoryId} onChange={setCategoryId} />
      {rows.length > 0 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Txt variant="muted">{t('list.periodTotal')} · {t('common.entries', { n: rows.length })}</Txt>
          <Money paise={listTotal} tone={tone} />
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: c.bg }}>
      <SectionList
        sections={sections}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={header}
        stickySectionHeadersEnabled
        renderSectionHeader={({ section }) => (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: c.surfaceAlt }}>
            <Txt bold>{formatDate(section.date)}</Txt>
            <Money paise={section.total} tone={tone} size="md" />
          </View>
        )}
        renderItem={({ item }) => (
          <EntryRow
            title={item.note || item.party_name || catName(item.category_name) || t('common.category')}
            subtitle={[catName(item.category_name), item.party_name, t(`modes.${item.mode}`), item.scope === 'business' ? scopeLabel('business') : null, item.attachment_uri ? '📎' : null].filter(Boolean).join(' · ')}
            amount={item.amount}
            direction={tone}
            onPress={() => nav.navigate('TxForm', { type, id: item.id })}
            onLongPress={() => void remove(item)}
          />
        )}
        ListEmptyComponent={<EmptyState message={t(isIncome ? 'list.emptyIncome' : 'list.emptyExpense')} actionLabel={t(isIncome ? 'list.addIncome' : 'list.addExpense')} onAction={add} />}
        ListFooterComponent={rows.length > 0 ? <Txt variant="small" style={{ textAlign: 'center', padding: spacing.lg }}>{t('list.longPressHint')}</Txt> : undefined}
        contentContainerStyle={{ paddingBottom: spacing.xxl * 2 }}
      />
      <View style={{ padding: spacing.md, backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border }}>
        <BigButton kind={isIncome ? 'green' : 'red'} label={t(isIncome ? 'list.addIncome' : 'list.addExpense')} onPress={add} />
      </View>
    </SafeAreaView>
  );
}
