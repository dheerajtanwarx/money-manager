import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Avatar, BigButton, Card, Chips, EmptyState, Fab, Icon, Money, StatusBadge, Txt } from '../../../components';
import { font, radius, spacing, touch, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { addMonthsKey, formatDate, monthEnd, monthKey, monthStart, todayISO } from '@mm/core/lib/date';
import type { RootScreenProps } from '../../../app/types';
import { allTenantDetails, listRooms, monthCollection, syncAllTenants, type RoomRow, type TenantDetail } from '@mm/core/features/rentals/repo';
import { rescheduleRentReminders } from '../reminders';
import { settingNumber, useSettings } from '../../settings/store';
import { monthLabel } from '@mm/core/features/workers/format';

export function RentalsScreen({ navigation }: RootScreenProps<'Rentals'>) {
  const { c } = useTheme();
  const settings = useSettings((s) => s.values);
  const [rooms, setRooms] = useState<RoomRow[]>([]);
  const [details, setDetails] = useState<TenantDetail[]>([]);
  const [tab, setTab] = useState<'rooms' | 'past'>('rooms');
  const [month, setMonth] = useState(monthKey(todayISO()));

  const load = useCallback(async () => {
    await syncAllTenants();
    const [r, d] = await Promise.all([listRooms(), allTenantDetails(todayISO(), settingNumber(settings, 'rentOverdueAfterDays'))]);
    setRooms(r);
    setDetails(d);
    void rescheduleRentReminders().catch(() => undefined);
  }, [settings]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const summary = monthCollection(details, monthStart(month), monthEnd(month));
  const past = details.filter((d) => !d.tenant.active);
  const byTenant = new Map(details.map((d) => [d.tenant.id, d]));

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: 120 }}>
        {/* Monthly collection summary */}
        <Card style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Pressable onPress={() => setMonth(addMonthsKey(month, -1))} hitSlop={10} accessibilityRole="button" style={{ padding: spacing.xs }}><Icon name="chevron-left" color={c.text} size={28} /></Pressable>
            <Txt variant="title" style={{ flex: 1, textAlign: 'center' }}>{monthLabel(month)}</Txt>
            <Pressable onPress={() => setMonth(addMonthsKey(month, 1))} hitSlop={10} accessibilityRole="button" style={{ padding: spacing.xs }}><Icon name="chevron-right" color={c.text} size={28} /></Pressable>
          </View>
          <View style={{ flexDirection: 'row' }}>
            <Stat label={t('rent.expected')}><Money paise={summary.expected} size="lg" /></Stat>
            <Stat label={t('rent.collected')}><Money paise={summary.collected} size="lg" color={c.green} /></Stat>
            <Stat label={t('rent.pending')}><Money paise={summary.pending} size="lg" color={summary.pending > 0 ? c.red : c.textMuted} /></Stat>
          </View>
        </Card>

        <Chips value={tab} onChange={setTab} options={[{ value: 'rooms', label: `${t('rent.rooms')} (${rooms.length})` }, { value: 'past', label: `${t('rent.pastTenants')} (${past.length})` }]} />

        {tab === 'rooms' ? (
          rooms.length === 0 ? <EmptyState message={t('rent.emptyRooms')} actionLabel={t('rent.addRoom')} onAction={() => navigation.navigate('RoomForm', {})} /> :
          rooms.map((r) => {
            const d = r.tenant_id ? byTenant.get(r.tenant_id) : undefined;
            const open = d?.charges.filter((x) => x.balance > 0) ?? [];
            const worst = open.find((x) => x.status === 'overdue') ?? open[0];
            return (
              <Card key={r.id} onPress={() => (d ? navigation.navigate('TenantDetail', { tenantId: d.tenant.id, name: d.tenant.name }) : navigation.navigate('TenantForm', { roomId: r.id }))}
                accessibilityLabel={r.name} style={{ gap: spacing.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                  <View style={{ width: 52, height: 52, borderRadius: radius.md, backgroundColor: d ? '#FDF0DF' : c.greyBg, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={d ? 'home-account' : 'home-outline'} color={d ? '#C26A0A' : c.grey} size={28} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt style={{ fontSize: font.lg }} bold>{r.name}</Txt>
                    <Txt variant="muted">{d ? d.tenant.name : t('rent.vacant')}</Txt>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    {d ? (
                      d.balance > 0 ? <Money paise={d.balance} color={c.red} size="lg" /> : <Money paise={d.tenant.rent} size="md" color={c.textMuted} />
                    ) : <Money paise={r.rent} size="md" color={c.textMuted} />}
                    {d ? (worst ? <StatusBadge status={worst.status === 'upcoming' ? 'upcoming' : worst.status} /> : <StatusBadge status="paid" />) : (
                      <Pressable onPress={() => navigation.navigate('RoomForm', { roomId: r.id })} hitSlop={10} accessibilityRole="button">
                        <Txt bold color={c.primary}>{t('common.edit')}</Txt>
                      </Pressable>
                    )}
                  </View>
                </View>
                {!d ? <BigButton kind="outline" label={`+ ${t('rent.addTenant')}`} onPress={() => navigation.navigate('TenantForm', { roomId: r.id })} /> : null}
              </Card>
            );
          })
        ) : (
          past.length === 0 ? <EmptyState message={t('rent.emptyTenants')} /> :
          past.map((d) => (
            <Pressable key={d.tenant.id} onPress={() => navigation.navigate('TenantDetail', { tenantId: d.tenant.id, name: d.tenant.name })} accessibilityRole="button"
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touch + 24, padding: spacing.md, backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.border }}>
              <Avatar name={d.tenant.name} />
              <View style={{ flex: 1 }}>
                <Txt bold>{d.tenant.name}</Txt>
                <Txt variant="muted">{d.room?.name} · {t('rent.movedOut', { date: formatDate(d.tenant.move_out) })}</Txt>
              </View>
              <Money paise={Math.abs(d.balance)} color={d.balance > 0 ? c.red : d.balance < 0 ? c.green : c.textMuted} size="md" />
            </Pressable>
          ))
        )}
      </ScrollView>
      <Fab label={t('rent.addRoom')} icon="home-plus" onPress={() => navigation.navigate('RoomForm', {})} />
    </View>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return <View style={{ flex: 1, gap: 2 }}>{children}<Txt variant="small">{label}</Txt></View>;
}
