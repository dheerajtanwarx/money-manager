import React, { useCallback, useLayoutEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BigButton, Card, Icon, Money, StatusBadge, Txt } from '../../../components';
import { radius, spacing, touch, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { addDays, formatDate, todayISO } from '@mm/core/lib/date';
import { formatINR } from '@mm/core/lib/money';
import type { RootScreenProps } from '../../../app/types';
import { deleteTenant, syncTenantCharges, tenantDetail, undoMoveOut, type TenantDetail } from '@mm/core/features/rentals/repo';
import { currentPeriod } from '@mm/core/features/rentals/logic';
import { rescheduleRentReminders } from '../reminders';
import { callPhone, remindOnWhatsApp } from '../../parties/remind';
import { settingNumber, useSettings } from '../../settings/store';
import { LinkedNotes } from '../../notes/LinkedNotes';

export function TenantDetailScreen({ route, navigation }: RootScreenProps<'TenantDetail'>) {
  const { tenantId } = route.params;
  const { c } = useTheme();
  const settings = useSettings((s) => s.values);
  const [d, setD] = useState<TenantDetail | null>(null);
  const today = todayISO();

  const load = useCallback(async () => {
    await syncTenantCharges(tenantId);
    const x = await tenantDetail(tenantId, todayISO(), settingNumber(settings, 'rentOverdueAfterDays'));
    if (!x) { navigation.goBack(); return; }
    setD(x);
  }, [tenantId, settings, navigation]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  useLayoutEffect(() => {
    navigation.setOptions({
      title: d?.tenant.name ?? route.params.name,
      headerRight: () => (
        <View style={{ flexDirection: 'row', gap: spacing.lg }}>
          <Pressable onPress={() => void callPhone(d?.tenant.phone ?? null)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('parties.call')}>
            <Icon name="phone" color={c.onBrand} />
          </Pressable>
          <Pressable onPress={() => navigation.navigate('TenantForm', { tenantId })} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.edit')}>
            <Icon name="pencil" color={c.onBrand} />
          </Pressable>
        </View>
      ),
    });
  }, [navigation, d, route.params.name, tenantId, c.onBrand]);

  if (!d) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  const { tenant, room, party, charges, balance } = d;
  const period = currentPeriod(tenant.move_in, today);
  const active = !!tenant.active;
  const roomName = room?.name ?? '';
  const oldestOpen = [...charges].reverse().find((x) => x.balance > 0);

  const remind = () => {
    const msg = t('rent.remindMsg', {
      name: tenant.name, room: roomName, amount: formatINR(Math.max(0, balance)),
      period: oldestOpen ? `${formatDate(oldestOpen.date)} – ${formatDate(oldestOpen.period_end)}` : `${formatDate(period.start)} – ${formatDate(period.end)}`,
      business: settings.businessName ?? '',
    });
    void remindOnWhatsApp(tenant.phone, msg);
  };

  const remove = () => {
    Alert.alert(t('rent.deleteTenant'), t('rent.deleteTenantBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: async () => { await deleteTenant(tenantId); void rescheduleRentReminders(); navigation.goBack(); } },
    ]);
  };

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl }}>
        <Card style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Txt variant="title">{balance > 0 ? t('rent.balanceDue') : balance < 0 ? t('rent.advance') : t('rent.allPaid')}</Txt>
            <Money paise={Math.abs(balance)} size="xxl" color={balance > 0 ? c.red : balance < 0 ? c.green : c.textMuted} />
          </View>
          <Txt variant="muted">{roomName} · {formatINR(tenant.rent)} {t('pdf.perMonth')} · {t('rent.depositHeld')} {formatINR(tenant.deposit)}</Txt>
          <Txt variant="muted">{t('rent.moveIn')}: {formatDate(tenant.move_in)}</Txt>
          {active ? (
            <View style={{ backgroundColor: c.surfaceAlt, borderRadius: radius.sm, padding: spacing.md, gap: 2 }}>
              <Txt bold>{t('rent.currentPeriod')}: {formatDate(period.start)} – {formatDate(period.end)}</Txt>
              <Txt variant="muted">{t('rent.periodCompletes', { date: formatDate(period.end) })}</Txt>
              <Txt variant="muted">{t('rent.nextCycle', { date: formatDate(addDays(period.end, 1)) })}</Txt>
            </View>
          ) : (
            <StatusBadge status="upcoming" label={t('rent.movedOut', { date: formatDate(tenant.move_out) })} />
          )}
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
            <BigButton kind="outline" label={t('rent.openKhata')} style={{ flex: 1 }}
              onPress={() => party && navigation.navigate('PartyLedger', { partyId: party.id, name: party.name })} />
            <BigButton kind="outline" label={t('rent.remind')} style={{ flex: 1 }} onPress={remind} />
          </View>
        </Card>

        <Txt variant="label">{t('rent.periods')}</Txt>
        <Card style={{ padding: 0 }}>
          {charges.map((ch) => (
            <View key={ch.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touch + 16, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: 1, borderColor: c.border }}>
              <View style={{ flex: 1 }}>
                <Txt bold>{formatDate(ch.date)} – {formatDate(ch.period_end)}</Txt>
                <Txt variant="small">
                  {ch.prorated ? `${t('rent.prorated')} · ` : ''}{ch.paid > 0 && ch.balance > 0 ? t('rent.paidOf', { paid: formatINR(ch.paid), amount: formatINR(ch.amount) }) : ''}
                </Txt>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Money paise={ch.amount} size="md" />
                <StatusBadge status={ch.status} />
              </View>
            </View>
          ))}
        </Card>

        {tenant.id_proof_uri ? <Image source={{ uri: tenant.id_proof_uri }} style={{ width: '100%', height: 200, borderRadius: radius.md }} resizeMode="contain" /> : null}

        <LinkedNotes type="tenant" id={tenantId} />

        {active ? (
          <BigButton kind="outline" label={t('rent.moveOut')} onPress={() => navigation.navigate('MoveOut', { tenantId })} />
        ) : (
          <BigButton kind="outline" label={t('rent.undoMoveOut')} onPress={async () => { await undoMoveOut(tenantId); void rescheduleRentReminders(); await load(); }} />
        )}
        <BigButton kind="danger" label={t('rent.deleteTenant')} onPress={remove} />
      </ScrollView>

      {party ? (
        <View style={{ padding: spacing.md, backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border }}>
          <BigButton kind="green" label={t('rent.collect')}
            onPress={() => navigation.navigate('PartyEntryForm', { partyId: party.id, kind: 'got', amount: Math.max(0, oldestOpen?.balance ?? 0) || undefined, note: t('rent.title') })} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}
