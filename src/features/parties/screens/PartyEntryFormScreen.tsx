import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Alert, Keyboard, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AmountDisplay, AmountKeypad, BigButton, DateField, Field, PhotoField, confirmDelete, useToast } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { todayISO } from '@mm/core/lib/date';
import { evaluate } from '@mm/core/lib/calc';
import { toPaise, toRupees } from '@mm/core/lib/money';
import type { RootScreenProps } from '../../../app/types';
import { addEntry, deleteEntry, getEntry, getParty, restoreEntry, updateEntry } from '@mm/core/features/parties/repo';

/** "You gave ₹" / "You got ₹" entry for one party, with calculator keypad. */
export function PartyEntryFormScreen({ route, navigation }: RootScreenProps<'PartyEntryForm'>) {
  const { partyId, id } = route.params;
  const { c } = useTheme();
  const showToast = useToast((s) => s.show);
  const [kind, setKind] = useState(route.params.kind);
  const [expr, setExpr] = useState(route.params.amount ? String(route.params.amount / 100) : '');
  const [keypad, setKeypad] = useState(true);
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState(route.params.note ?? '');
  const [photo, setPhoto] = useState<string | null>(null);
  const [isInterest, setIsInterest] = useState(false);
  const [name, setName] = useState('');

  useEffect(() => {
    void (async () => {
      const p = await getParty(partyId);
      setName(p?.name ?? '');
      if (!id) return;
      const e = await getEntry(id);
      if (!e) return;
      setKind(e.kind); setExpr(String(toRupees(e.amount))); setDate(e.date); setNote(e.note ?? ''); setPhoto(e.attachment_uri);
      setIsInterest(!!e.is_interest); setKeypad(false);
    })();
  }, [id, partyId]);

  const gave = kind === 'gave';
  useLayoutEffect(() => {
    // White header with a red / green title, like Khatabook's entry screen.
    navigation.setOptions({
      title: id ? t('parties.editEntry') : t(gave ? 'parties.gaveTo' : 'parties.gotFrom', { name }),
      headerStyle: { backgroundColor: c.surface }, headerTintColor: gave ? c.red : c.green,
      headerTitleStyle: { fontSize: 17, fontWeight: '600', color: gave ? c.red : c.green },
    });
  }, [navigation, id, gave, name, c]);

  const save = async () => {
    const v = evaluate(expr);
    if (v === null || v <= 0) { Alert.alert(expr ? t('form.invalidAmount') : t('form.amountRequired')); setKeypad(true); return; }
    const input = { kind, amount: toPaise(v), date, note: note.trim() || null, attachment_uri: photo, is_interest: isInterest };
    if (id) await updateEntry(id, input);
    else await addEntry({ ...input, party_id: partyId });
    navigation.goBack();
  };

  const remove = async () => {
    if (!id || !(await confirmDelete())) return;
    const row = await deleteEntry(id);
    if (row) showToast(t('common.deleted'), () => restoreEntry(row));
    navigation.goBack();
  };

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView style={{ backgroundColor: c.surface }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
        <AmountDisplay expr={expr} active={keypad} tone={gave ? 'out' : 'in'} onPress={() => { Keyboard.dismiss(); setKeypad(true); }} />
        {expr ? (
          <>
            <Field placeholder={t('parties.details')} value={note} onChangeText={setNote} onFocus={() => setKeypad(false)} multiline />
            <DateField value={date} onChange={setDate} />
            <PhotoField value={photo} onChange={setPhoto} />
          </>
        ) : null}
        {id ? <BigButton kind="danger" label={t('common.delete')} onPress={() => void remove()} /> : null}
      </ScrollView>
      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.sm, gap: spacing.sm, backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border }}>
        <BigButton kind={gave ? 'red' : 'green'} label={t('common.save')} onPress={() => void save()} disabled={!expr} />
        {keypad ? <AmountKeypad expr={expr} onChange={setExpr} /> : null}
      </View>
    </SafeAreaView>
  );
}
