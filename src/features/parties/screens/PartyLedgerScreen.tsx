import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, BigButton, BottomBar, CardLink, EmptyState, Icon, Money, OverlapCard, Txt, type IconName } from '../../../components';
import { radius, spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { formatDate, formatTime, todayISO } from '@mm/core/lib/date';
import { formatINR } from '@mm/core/lib/money';
import type { Party, PartyEntry } from '@mm/core/db/types';
import type { RootScreenProps } from '../../../app/types';
import { addEntry, getParty, listEntries } from '@mm/core/features/parties/repo';
import { partyBalance, pendingInterest, settlementEntry, withRunningBalance } from '@mm/core/features/parties/logic';
import { callPhone, remindBySms, remindOnWhatsApp, reminderText } from '../remind';
import { shareStatement } from '../statement';
import { useSettings } from '../../settings/store';
import { LinkedNotes } from '../../notes/LinkedNotes';

const shadowSm = { elevation: 1, shadowColor: '#0B1F44', shadowOpacity: 0.05, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } } as const;

export function PartyLedgerScreen({ route, navigation }: RootScreenProps<'PartyLedger'>) {
  const { partyId } = route.params;
  const { c } = useTheme();
  const business = useSettings((s) => s.values.businessName) ?? '';
  const [party, setParty] = useState<Party | null>(null);
  const [entries, setEntries] = useState<PartyEntry[]>([]);

  const load = useCallback(async () => {
    const [p, e] = await Promise.all([getParty(partyId), listEntries(partyId)]);
    if (!p) { navigation.goBack(); return; }
    setParty(p);
    setEntries(e);
  }, [partyId, navigation]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const name = party?.name ?? route.params.name;
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: () => (
        <Pressable onPress={() => navigation.navigate('PartySettings', { partyId })} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }} accessibilityRole="button">
          <Avatar name={name} size={36} bg="#FFFFFF" fg={c.brand} />
          <View style={{ maxWidth: 200 }}>
            <Txt color={c.onBrand} style={{ fontSize: 17, fontWeight: '600' }} numberOfLines={1}>{name}</Txt>
            <Txt color={c.brandMuted} style={{ fontSize: 12 }}>{t('parties.viewSettings')}</Txt>
          </View>
        </Pressable>
      ),
      headerRight: () => (
        <View style={{ flexDirection: 'row', gap: spacing.lg }}>
          <Pressable onPress={() => navigation.navigate('PartySettings', { partyId })} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('parties.settings')}>
            <Icon name="cog" color={c.onBrand} />
          </Pressable>
        </View>
      ),
    });
  }, [navigation, name, party?.phone, partyId, c]);

  const balance = partyBalance(entries);
  const interest = party && party.interest_rate > 0
    ? pendingInterest(entries, { rate: party.interest_rate, period: party.interest_period, from: party.interest_from }, todayISO())
    : 0;
  const rows = useMemo(() => withRunningBalance(entries).reverse(), [entries]);

  const settle = () => {
    const entry = settlementEntry(balance, todayISO());
    if (!entry || !party) return;
    const get = balance > 0;
    Alert.alert(get ? t('parties.markReceived') : t('parties.markRepaid'),
      t(get ? 'parties.settleConfirmGet' : 'parties.settleConfirmGive', { amount: formatINR(entry.amount), name: party.name }), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.save'), onPress: async () => {
          await addEntry({ party_id: partyId, kind: entry.kind, amount: entry.amount, date: entry.date, note: t(get ? 'parties.settleNoteGet' : 'parties.settleNoteGive'), attachment_uri: null });
          await load();
        } },
      ]);
  };

  const postInterest = async () => {
    if (interest === 0) return;
    await addEntry({ party_id: partyId, kind: interest > 0 ? 'gave' : 'got', amount: Math.abs(interest), date: todayISO(),
      note: t('parties.interestNote', { date: formatDate(todayISO()) }), attachment_uri: null, is_interest: true });
    await load();
  };

  const message = reminderText(name, balance, business);
  const actions: { icon: IconName; label: string; onPress: () => void }[] = [
    { icon: 'file-pdf-box', label: t('parties.report'), onPress: () => { if (party) void shareStatement(party, entries, business); } },
    { icon: 'whatsapp', label: t('parties.whatsapp'), onPress: () => void remindOnWhatsApp(party?.phone ?? null, message) },
    { icon: 'message-text-outline', label: t('parties.sms'), onPress: () => void remindBySms(party?.phone ?? null, message) },
    { icon: 'phone-outline', label: t('parties.call'), onPress: () => void callPhone(party?.phone ?? null) },
  ];

  const header = (
    <View>
      <OverlapCard>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md + 2 }}>
          <Txt style={{ fontSize: 16, fontWeight: '500' }}>{balance > 0 ? t('parties.willGet') : balance < 0 ? t('parties.willGive') : t('parties.settledUp')}</Txt>
          <Money paise={Math.abs(balance)} color={balance > 0 ? c.red : balance < 0 ? c.green : c.textMuted} size="xl" />
        </View>
        {interest !== 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderTopWidth: 1, borderColor: c.border, backgroundColor: c.orangeBg }}>
            <View style={{ flex: 1 }}>
              <Txt variant="muted">{t('parties.interestTill')} · {party?.interest_rate}% {t(party?.interest_period === 'year' ? 'parties.perYear' : 'parties.perMonth')}</Txt>
              <Money paise={Math.abs(interest)} color={c.orange} size="md" />
            </View>
            <Pressable onPress={() => void postInterest()} accessibilityRole="button" hitSlop={6}
              style={{ borderWidth: 1, borderColor: c.orange, borderRadius: radius.sm, paddingHorizontal: spacing.md, minHeight: 36, justifyContent: 'center' }}>
              <Txt color={c.orange} style={{ fontSize: 13, fontWeight: '700' }}>{t('parties.addInterest').toUpperCase()}</Txt>
            </Pressable>
          </View>
        ) : null}
        {balance !== 0 ? <CardLink label={balance > 0 ? t('parties.markReceived') : t('parties.markRepaid')} onPress={settle} icon="check-circle-outline" /> : null}
      </OverlapCard>

      {/* Report · WhatsApp · SMS · Call */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingVertical: spacing.md, marginHorizontal: spacing.md }}>
        {actions.map((a) => (
          <Pressable key={a.label} onPress={a.onPress} accessibilityRole="button" accessibilityLabel={a.label}
            style={({ pressed }) => ({ alignItems: 'center', gap: 4, minWidth: 64, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.border }}>
              <Icon name={a.icon} color={a.icon === 'whatsapp' ? '#25A244' : c.primary} size={22} />
            </View>
            <Txt style={{ fontSize: 12 }}>{a.label}</Txt>
          </Pressable>
        ))}
      </View>

      {rows.length > 0 ? (
        <View style={{ flexDirection: 'row', paddingHorizontal: spacing.md, paddingBottom: 6 }}>
          <Txt variant="label" style={{ flex: 1, paddingLeft: spacing.md }}>{t('parties.entries')}</Txt>
          <Txt variant="label" style={{ width: 92, textAlign: 'right', paddingRight: spacing.sm }}>{t('parties.gave')}</Txt>
          <Txt variant="label" style={{ width: 92, textAlign: 'right', paddingRight: spacing.sm }}>{t('parties.got')}</Txt>
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={header}
        ListEmptyComponent={<EmptyState icon="swap-vertical" title="" message={t('parties.noEntries')} />}
        ListFooterComponent={<View style={{ padding: spacing.md }}><LinkedNotes type="party" id={partyId} /></View>}
        contentContainerStyle={{ paddingBottom: spacing.xl }}
        renderItem={({ item }) => (
          <Pressable onPress={() => navigation.navigate('PartyEntryForm', { partyId, kind: item.kind, id: item.id })} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', marginHorizontal: spacing.md, marginBottom: 6, backgroundColor: pressed ? c.surfaceAlt : c.surface, borderRadius: radius.md, minHeight: 64, overflow: 'hidden', ...shadowSm })}>
            <View style={{ flex: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: 4 }}>
              <Txt variant="muted" style={{ fontSize: 12 }}>{formatDate(item.date)} · {formatTime(item.created_at)}</Txt>
              <View style={{ alignSelf: 'flex-start', backgroundColor: item.running > 0 ? c.redBg : item.running < 0 ? c.greenBg : c.greyBg, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 }}>
                <Txt style={{ fontSize: 11, fontWeight: '600' }} color={item.running > 0 ? c.red : item.running < 0 ? c.green : c.textMuted}>{t('parties.bal', { amount: formatINR(Math.abs(item.running)) })}</Txt>
              </View>
              {item.note ? <Txt numberOfLines={2} style={{ fontSize: 14 }}>{item.is_interest ? `${t('parties.interest')} · ` : ''}{item.note}</Txt> : null}
              {item.attachment_uri ? <Icon name="paperclip" size={14} color={c.textMuted} /> : null}
            </View>
            <View style={{ width: 92, alignItems: 'flex-end', justifyContent: 'center', paddingRight: spacing.sm, backgroundColor: c.balanceBg }}>
              {item.kind === 'gave' ? <Money paise={item.amount} color={c.red} size="md" /> : null}
            </View>
            <View style={{ width: 92, alignItems: 'flex-end', justifyContent: 'center', paddingRight: spacing.sm }}>
              {item.kind === 'got' ? <Money paise={item.amount} color={c.green} size="md" /> : null}
            </View>
          </Pressable>
        )}
      />
      <BottomBar>
        <BigButton kind="red" label={t('parties.gaveBtn')} style={{ flex: 1 }} onPress={() => navigation.navigate('PartyEntryForm', { partyId, kind: 'gave' })} />
        <BigButton kind="green" label={t('parties.gotBtn')} style={{ flex: 1 }} onPress={() => navigation.navigate('PartyEntryForm', { partyId, kind: 'got' })} />
      </BottomBar>
    </SafeAreaView>
  );
}
