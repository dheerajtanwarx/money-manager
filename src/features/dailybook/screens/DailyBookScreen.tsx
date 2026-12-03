import React, { useCallback, useState } from 'react';
import { FlatList, Modal, Pressable, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AmountDisplay, AmountKeypad, BigButton, Card, DateField, EmptyState, EntryRow, Money, Txt } from '../../../components';
import { font, radius, spacing, touch, useTheme } from '../../../theme';
import { t } from '../../../i18n';
import { addDays, todayISO, type ISODate } from '../../../lib/date';
import { evaluate } from '../../../lib/calc';
import { toPaise, toRupees } from '../../../lib/money';
import type { RootScreenProps } from '../../../app/types';
import type { PayMode } from '../../../db/types';
import { loadDay, type DayBook } from '../repo';
import { settingNumber, useSettings } from '../../settings/store';
import { useScopeLabel } from '../../settings/useScopeLabel';

const SOURCE_LABEL: Record<string, string> = {
  worker_payments: 'Workers', emi_payments: 'EMI', rent_payments: 'Rent', debt_payments: 'Udhaar',
};

/** Khatabook-style cashbook: one day at a time with automatic In / Out / balance totals. */
export function DailyBookScreen({ navigation }: RootScreenProps<'DailyBook'>) {
  const { c } = useTheme();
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
    <View style={{ padding: spacing.lg, gap: spacing.md }}>
      {/* Day switcher */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <ArrowButton label="◀" a11y={t('daily.prev')} onPress={() => setDate(addDays(date, -1))} />
        <View style={{ flex: 1 }}><DateField value={date} onChange={setDate} shortcuts={false} /></View>
        <ArrowButton label="▶" a11y={t('daily.next')} onPress={() => setDate(addDays(date, 1))} disabled={isToday} />
      </View>

      {/* Totals */}
      <Card>
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="muted">{t('daily.todayIn')}</Txt>
            <Money paise={book?.dayIn ?? 0} tone="in" size="xl" />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="muted">{t('daily.todayOut')}</Txt>
            <Money paise={book?.dayOut ?? 0} tone="out" size="xl" />
          </View>
        </View>
        <View style={{ height: 1, backgroundColor: c.border, marginVertical: spacing.md }} />
        <Row label={t('daily.dayBalance')}><Money paise={dayNet} tone="auto" signed /></Row>
        <Pressable onPress={() => { setOpeningExpr(opening ? String(toRupees(opening)) : ''); setOpeningModal(true); }} accessibilityRole="button" accessibilityHint={t('daily.setOpening')}>
          <Row label={`${t('daily.totalBalance')} ✎`}><Money paise={book?.closingBalance ?? 0} tone="auto" size="xl" /></Row>
        </Pressable>
      </Card>

      <BigButton kind="outline" label={t('dashboard.quickSale')}
        onPress={() => navigation.navigate('TxForm', { type: 'income', categoryName: 'Kulfi Sale', scope: 'business', date, title: t('form.todaysSale') })} />
    </View>
  );

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <FlatList
        data={book?.rows ?? []}
        keyExtractor={(r) => r.source + r.source_id}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <EntryRow
            title={item.title}
            subtitle={[item.category, t(`modes.${item.mode as PayMode}`), item.scope === 'business' ? scopeLabel('business') : null,
              item.source !== 'transactions' ? t('daily.autoEntry', { module: SOURCE_LABEL[item.source] ?? item.source }) : null].filter(Boolean).join(' · ')}
            amount={item.amount}
            direction={item.direction === 'income' ? 'in' : 'out'}
            onPress={item.source === 'transactions' ? () => navigation.navigate('TxForm', { type: item.direction, id: item.source_id }) : undefined}
          />
        )}
        ListEmptyComponent={<EmptyState message={t('daily.empty')} />}
        contentContainerStyle={{ paddingBottom: spacing.xl }}
      />

      {/* Big OUT / IN buttons */}
      <View style={{ flexDirection: 'row', gap: spacing.md, padding: spacing.md, backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border }}>
        <BigButton kind="red" label={t('daily.cashOut')} style={{ flex: 1 }} onPress={() => navigation.navigate('TxForm', { type: 'expense', date })} />
        <BigButton kind="green" label={t('daily.cashIn')} style={{ flex: 1 }} onPress={() => navigation.navigate('TxForm', { type: 'income', date })} />
      </View>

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

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 40 }}>
      <Txt variant="title">{label}</Txt>
      {children}
    </View>
  );
}

function ArrowButton({ label, a11y, onPress, disabled }: { label: string; a11y: string; onPress: () => void; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y}
      style={{ width: touch, height: touch, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, opacity: disabled ? 0.3 : 1 }}>
      <Txt style={{ fontSize: font.lg }}>{label}</Txt>
    </Pressable>
  );
}
