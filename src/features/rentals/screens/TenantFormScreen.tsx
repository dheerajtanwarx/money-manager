import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { BigButton, Chips, DateField, Field, PhotoField, Screen, SearchBar, Sheet, Txt } from '../../../components';
import { radius, spacing, touch, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { todayISO, type ISODate } from '@mm/core/lib/date';
import { toPaise, toRupees } from '@mm/core/lib/money';
import type { RootScreenProps } from '../../../app/types';
import { getTenant, listRooms, saveTenant, type RoomRow } from '@mm/core/features/rentals/repo';
import { rescheduleRentReminders } from '../reminders';
import { listParties, type PartyRow } from '@mm/core/features/parties/repo';

export function TenantFormScreen({ route, navigation }: RootScreenProps<'TenantForm'>) {
  const id = route.params.tenantId;
  const { c } = useTheme();
  const [rooms, setRooms] = useState<RoomRow[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [roomId, setRoomId] = useState<string>(route.params.roomId ?? '');
  const [moveIn, setMoveIn] = useState<ISODate>(todayISO());
  const [rent, setRent] = useState('');
  const [deposit, setDeposit] = useState('');
  const [idProof, setIdProof] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [khataMode, setKhataMode] = useState<'new' | 'existing'>('new');
  const [parties, setParties] = useState<PartyRow[]>([]);
  const [partyId, setPartyId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickSearch, setPickSearch] = useState('');

  useLayoutEffect(() => { navigation.setOptions({ title: t(id ? 'rent.editTenant' : 'rent.addTenant') }); }, [navigation, id]);

  useEffect(() => {
    void (async () => {
      const r = await listRooms();
      setRooms(r);
      setParties(await listParties('customer', '', 'all', 'name'));
      if (id) {
        const tn = await getTenant(id);
        if (!tn) return;
        setName(tn.name); setPhone(tn.phone ?? ''); setRoomId(tn.room_id ?? ''); setMoveIn(tn.move_in);
        setRent(String(toRupees(tn.rent))); setDeposit(tn.deposit ? String(toRupees(tn.deposit)) : ''); setIdProof(tn.id_proof_uri); setNote(tn.note ?? '');
      } else if (route.params.roomId) {
        const room = r.find((x) => x.id === route.params.roomId);
        if (room?.rent) setRent(String(toRupees(room.rent)));
      }
    })();
  }, [id, route.params.roomId]);

  const onRoom = (rid: string) => {
    setRoomId(rid);
    const room = rooms.find((x) => x.id === rid);
    if (room?.rent && !id) setRent(String(toRupees(room.rent)));
  };

  const save = async () => {
    if (!name.trim() || !roomId || toPaise(rent) <= 0) { Alert.alert(t('rent.required')); return; }
    const tid = await saveTenant({
      name, phone: phone.trim() || null, room_id: roomId, move_in: moveIn, rent: toPaise(rent), deposit: toPaise(deposit),
      id_proof_uri: idProof, note: note.trim() || null,
    }, id, khataMode === 'existing' ? partyId : null);
    void rescheduleRentReminders().catch(() => undefined);
    if (id) navigation.goBack();
    else navigation.replace('TenantDetail', { tenantId: tid, name: name.trim() });
  };

  const availableRooms = rooms.filter((r) => !r.tenant_id || r.tenant_id === id || r.id === roomId);
  const picked = parties.find((p) => p.id === partyId);
  const day = Number(moveIn.slice(8, 10));

  return (
    <Screen footer={<BigButton label={t('common.save')} onPress={() => void save()} style={{ flex: 1 }} />}>
      <Field label={t('rent.tenantName')} value={name} onChangeText={setName} autoCapitalize="words" autoFocus={!id} />
      <Field label={t('rent.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <View style={{ gap: spacing.sm }}>
        <Txt variant="muted" style={{ fontWeight: '500' }}>{t('rent.room')}</Txt>
        {availableRooms.length === 0 ? <Txt color={c.red}>{t('rent.noRooms')}</Txt> :
          <Chips wrap value={roomId} onChange={onRoom} options={availableRooms.map((r) => ({ value: r.id, label: r.name }))} />}
      </View>
      <DateField label={t('rent.moveIn')} value={moveIn} onChange={setMoveIn} />
      <Txt variant="muted">{t('rent.cycleHint', { day })}</Txt>
      <Field label={t('rent.rent')} value={rent} onChangeText={setRent} keyboardType="decimal-pad" style={{ fontSize: 22, fontWeight: '700' }} />
      <Field label={t('rent.deposit')} value={deposit} onChangeText={setDeposit} keyboardType="decimal-pad" />

      {!id ? (
        <View style={{ gap: spacing.sm }}>
          <Txt variant="muted" style={{ fontWeight: '500' }}>{t('rent.khata')}</Txt>
          <Chips value={khataMode} onChange={setKhataMode} options={[{ value: 'new', label: t('rent.khataNew') }, { value: 'existing', label: t('rent.khataExisting') }]} />
          {khataMode === 'existing' ? (
            <Pressable onPress={() => setPicking(true)} accessibilityRole="button"
              style={{ minHeight: touch, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: spacing.lg, justifyContent: 'center' }}>
              <Txt color={picked ? c.text : c.textMuted}>{picked?.name ?? t('rent.khataPick')}</Txt>
            </Pressable>
          ) : null}
          <Txt variant="small">{t('rent.khataHint')}</Txt>
        </View>
      ) : null}

      <PhotoField label={t('rent.idProof')} value={idProof} onChange={setIdProof} />
      <Field label={t('rent.note')} value={note} onChangeText={setNote} multiline />

      <Sheet visible={picking} onClose={() => setPicking(false)} title={t('rent.khataPick')}>
        <SearchBar value={pickSearch} onChangeText={setPickSearch} />
        <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
          {parties.filter((p) => p.name.toLowerCase().includes(pickSearch.trim().toLowerCase())).map((p) => (
            <Pressable key={p.id} onPress={() => { setPartyId(p.id); setPicking(false); if (!name) setName(p.name); if (!phone && p.phone) setPhone(p.phone); }} accessibilityRole="button"
              style={({ pressed }) => ({ minHeight: touch + 4, justifyContent: 'center', paddingHorizontal: spacing.sm, borderBottomWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.surfaceAlt : 'transparent' })}>
              <Txt bold>{p.name}</Txt>
            </Pressable>
          ))}
        </ScrollView>
      </Sheet>
    </Screen>
  );
}
