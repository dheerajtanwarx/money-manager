import React, { useCallback, useState } from 'react';
import { FlatList, Modal, Pressable, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AmountDisplay, AmountKeypad, BigButton, BottomBar, BrandHeader, CardLink, DateField, EmptyState, Icon, Money, OverlapCard, Txt, type IconName } from '../../../components';
import { radius, spacing, useTheme } from '../../../theme';
import { t, catName, type StringKey } from '@mm/core/i18n';
import { addDays, todayISO, type ISODate } from '@mm/core/lib/date';
import { evaluate } from '@mm/core/lib/calc';
import { toPaise, toRupees } from '@mm/core/lib/money';
import type { PayMode } from '@mm/core/db/types';
import { loadDay, type DayBook } from '@mm/core/features/dailybook/repo';
import { settingNumber, useSettings } from '../../settings/store';
import { useScopeLabel } from '../../settings/useScopeLabel';

const SOURCE_LABEL: Record<string, StringKey> = {
  worker_payments: 'more.staff', emi_payments: 'more.loans', rent_payments: 'more.rentals', debt_payments: 'modules.debts', party_entries: 'more.rentals',
};

/** Khatabook-style cashbook: one day at a time with automatic In / Out / balance totals. */
export function DailyBookScreen() {
  const { c } = useTheme();
  const navigation = useNavigation();
  const scopeLabel = useScopeLabel();
  const settings = useSettings((s) => s.values);
  const setSetting = useSettings((s) => s.set);
  const opening = settingNumber(settings, 'openingBalance');
  const [date, setDate] = useState<ISODate>(todayISO());
  const [book, setBook] = useState<DayBook | null>(null);
  const [openingModal, setOpeningModal] = useState(false);
  const [openingExpr, setOpeningExpr] = useState('');

  const load = useCallback(async () => setBook(await loadDay(date, opening)), [date, opening]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const isToday = date === todayISO();
  const dayNet = (book?.dayIn ?? 0) - (book?.dayOut ?? 0);

  const saveOpening = async () => {
    const v = evaluate(openingExpr);
    await setSetting('openingBalance', String(toPaise(v ?? 0)));
    setOpeningModal(false);
  };

  const header = (
    <View>
      <OverlapCard>
        <View style={{ flexDirection: 'row' }}>
          <Pressable onPress={() => { setOpeningExpr(opening ? String(toRupees(opening)) : ''); setOpeningModal(true); }} accessibilityRole="button" accessibilityHint={t('daily.setOpening')}
            style={{ flex: 1, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, gap: 2 }}>
            <Money paise={book?.closingBalance ?? 0} tone="auto" size="xl" />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Txt variant="muted">{t('daily.totalBalance')}</Txt>
              <Icon name="pencil-outline" size={14} color={c.textMuted} />
            </View>
          </Pressable>
          <View style={{ flex: 1, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, gap: 2, borderLeftWidth: 1, borderColor: c.border }}>
            <Money paise={dayNet} tone="auto" size="xl" signed />
            <Txt variant="muted">{t('daily.dayBalance')}</Txt>
          </View>
        </View>
        <CardLink label={t('reports.title')} onPress={() => navigation.navigate('Reports')} />
      </OverlapCard>

      {/* Day switcher */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.md }}>
        <ArrowButton icon="chevron-left" a11y={t('daily.prev')} onPress={() => setDate(addDays(date, -1))} />
        <DateField value={date} onChange={setDate} shortcuts={false} compact />
        <ArrowButton icon="chevron-right" a11y={t('daily.next')} onPress={() => setDate(addDays(date, 1))} disabled={isToday} />
      </View>
      <Pressable onPress={() => navigation.navigate('TxForm', { type: 'income', categoryName: 'Kulfi Sale', scope: 'business', date, title: t('form.todaysSale') })}
        accessibilityRole="button" style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: spacing.sm, paddingHorizontal: spacing.md }}>
        <Icon name="ice-pop" size={18} color={c.accent} />
        <Txt color={c.accent} style={{ fontWeight: '700', fontSize: 13, letterSpacing: 0.4 }}>{`+ ${t('form.todaysSale')}`.toUpperCase()}</Txt>
      </Pressable>

      {/* Column headings + day totals */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: spacing.md, paddingBottom: 6 }}>
        <Txt variant="label" style={{ flex: 1, paddingLeft: spacing.md }}>{t('common.entries', { n: book?.rows.length ?? 0 })}</Txt>
        <View style={{ width: 96, alignItems: 'flex-end', paddingRight: spacing.sm }}>
          <Txt variant="label">{t('daily.todayOut')}</Txt>
          <Money paise={book?.dayOut ?? 0} color={c.red} size="sm" />
        </View>
        <View style={{ width: 96, alignItems: 'flex-end', paddingRight: spacing.sm }}>
          <Txt variant="label">{t('daily.todayIn')}</Txt>
          <Money paise={book?.dayIn ?? 0} color={c.green} size="sm" />
        </View>
      </View>
    </View>
  );

  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: c.bg }}>
      <BrandHeader />
      <FlatList
        data={book?.rows ?? []}
        keyExtractor={(r) => r.source + r.source_id}
        ListHeaderComponent={header}
        renderItem={({ item }) => {
          const out = item.direction !== 'income';
          const sub = [catName(item.category), t(`modes.${item.mode as PayMode}`), item.scope === 'business' ? scopeLabel('business') : null,
            item.source !== 'transactions' ? t('daily.autoEntry', { module: SOURCE_LABEL[item.source] ? t(SOURCE_LABEL[item.source]!) : item.source }) : null].filter(Boolean).join(' · ');
          return (
            <Pressable disabled={item.source !== 'transactions'} onPress={() => navigation.navigate('TxForm', { type: item.direction, id: item.source_id })}
              accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', marginHorizontal: spacing.md, marginBottom: 6, minHeight: 60, borderRadius: 8, overflow: 'hidden', backgroundColor: pressed ? c.surfaceAlt : c.surface })}>
              <View style={{ flex: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, justifyContent: 'center', gap: 2 }}>
                <Txt numberOfLines={1} style={{ fontWeight: '500' }}>{item.title}</Txt>
                <Txt variant="muted" numberOfLines={1} style={{ fontSize: 12 }}>{sub}</Txt>
              </View>
              <View style={{ width: 96, alignItems: 'flex-end', justifyContent: 'center', paddingRight: spacing.sm, backgroundColor: c.balanceBg }}>
                {out ? <Money paise={item.amount} color={c.red} size="md" /> : null}
              </View>
              <View style={{ width: 96, alignItems: 'flex-end', justifyContent: 'center', paddingRight: spacing.sm }}>
                {!out ? <Money paise={item.amount} color={c.green} size="md" /> : null}
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={<EmptyState icon="book-open-page-variant-outline" title="" message={t('daily.empty')} />}
        contentContainerStyle={{ paddingBottom: spacing.xl }}
      />

      <BottomBar>
        <BigButton kind="red" label={t('daily.cashOut')} style={{ flex: 1 }} onPress={() => navigation.navigate('TxForm', { type: 'expense', date })} />
        <BigButton kind="green" label={t('daily.cashIn')} style={{ flex: 1 }} onPress={() => navigation.navigate('TxForm', { type: 'income', date })} />
      </BottomBar>

      <Modal visible={openingModal} transparent animationType="slide" onRequestClose={() => setOpeningModal(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0007' }}>
          <View style={{ backgroundColor: c.bg, padding: spacing.lg, gap: spacing.md, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg }}>
            <Txt variant="heading">{t('daily.openingBalance')}</Txt>
            <Txt variant="muted">{t('daily.openingHint')}</Txt>
            <AmountDisplay expr={openingExpr} active tone="in" onPress={() => undefined} />
            <AmountKeypad expr={openingExpr} onChange={setOpeningExpr} />
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              <BigButton kind="outline" label={t('common.cancel')} style={{ flex: 1 }} onPress={() => setOpeningModal(false)} />
              <BigButton label={t('common.save')} style={{ flex: 1 }} onPress={() => void saveOpening()} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function ArrowButton({ icon, a11y, onPress, disabled }: { icon: IconName; a11y: string; onPress: () => void; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y} hitSlop={6}
      style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, opacity: disabled ? 0.3 : 1 }}>
      <Icon name={icon} size={24} color={c.primary} />
    </Pressable>
  );
}
