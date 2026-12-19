import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { BigButton, Card, Chips, EmptyState, Field, Money, Screen, Txt } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { monthKey, todayISO } from '@mm/core/lib/date';
import { sumPaise } from '@mm/core/lib/money';
import type { RootScreenProps } from '../../../app/types';
import { listFamily, type FamilyMember } from '@mm/core/features/family/repo';
import { addParty } from '@mm/core/features/parties/repo';

export function FamilyScreen({ navigation }: RootScreenProps<'Family'>) {
  const { c } = useTheme();
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('Brother');
  const [phone, setPhone] = useState('');
  const relations = t('family.relations').split(',');

  const load = useCallback(async () => setMembers(await listFamily(monthKey(todayISO()))), []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const save = async () => {
    const finalName = name.trim() || relation;
    await addParty({ name: finalName, phone: phone.trim() || null, kind: 'family', relation });
    setName(''); setPhone(''); setAdding(false);
    await load();
  };

  return (
    <Screen footer={!adding ? <BigButton label={t('family.addPerson')} onPress={() => setAdding(true)} style={{ flex: 1 }} /> : undefined}>
      {members.length > 0 ? (
        <Card>
          <View style={{ flexDirection: 'row' }}>
            <View style={{ flex: 1 }}><Txt variant="muted">{t('family.thisMonth')}</Txt><Money paise={sumPaise(members.map((m) => m.monthReceived))} tone="in" size="xl" /></View>
            <View style={{ flex: 1 }}><Txt variant="muted">{t('family.toReturn')}</Txt><Money paise={sumPaise(members.map((m) => m.toReturn))} tone="out" size="xl" /></View>
          </View>
        </Card>
      ) : null}

      {adding ? (
        <Card style={{ gap: spacing.md }}>
          <Txt variant="title">{t('family.addPerson')}</Txt>
          <Txt variant="label">{t('family.relation')}</Txt>
          <Chips wrap options={relations.map((r) => ({ value: r, label: r }))} value={relation} onChange={setRelation} />
          <Field label={t('family.name')} placeholder={relation} value={name} onChangeText={setName} />
          <Field label={t('family.phone')} keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <BigButton kind="outline" label={t('common.cancel')} onPress={() => setAdding(false)} style={{ flex: 1 }} />
            <BigButton label={t('common.save')} onPress={() => void save()} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : null}

      {members.length === 0 && !adding ? <EmptyState message={t('family.empty')} actionLabel={t('family.addPerson')} onAction={() => setAdding(true)} /> : null}

      {members.map((m) => (
        <Card key={m.id} onPress={() => navigation.navigate('FamilyPerson', { partyId: m.id, name: m.name })} accessibilityLabel={m.name}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.greenBg, alignItems: 'center', justifyContent: 'center' }}>
              <Txt variant="title" color={c.green}>{m.name.slice(0, 1).toUpperCase()}</Txt>
            </View>
            <View style={{ flex: 1 }}>
              <Txt variant="title">{m.name}</Txt>
              <Txt variant="muted">{[m.relation, `${t('family.total')}: `].filter(Boolean).join(' · ')}<Money paise={m.totalReceived} size="sm" /></Txt>
              {m.toReturn > 0 ? <Txt variant="muted" color={c.red}>{t('family.toReturn')}: <Money paise={m.toReturn} size="sm" tone="out" /></Txt> : null}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Txt variant="small">{t('family.thisMonth')}</Txt>
              <Money paise={m.monthReceived} tone="in" />
            </View>
          </View>
        </Card>
      ))}
    </Screen>
  );
}
