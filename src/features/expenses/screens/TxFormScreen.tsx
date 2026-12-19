import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Alert, Keyboard, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AmountDisplay, AmountKeypad, BigButton, Chips, DateField, Field, PhotoField, Txt, confirmDelete, useToast } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t, catName } from '@mm/core/i18n';
import { todayISO, type ISODate } from '@mm/core/lib/date';
import { evaluate } from '@mm/core/lib/calc';
import { toPaise, toRupees } from '@mm/core/lib/money';
import type { Category, PayMode, Scope } from '@mm/core/db/types';
import type { RootScreenProps } from '../../../app/types';
import { listCategories } from '@mm/core/features/categories/repo';
import { deleteTx, getTx, insertTx, restoreTx, updateTx } from '@mm/core/features/expenses/repo';
import { useScopeLabel } from '../../settings/useScopeLabel';

const MODES: readonly PayMode[] = ['cash', 'upi', 'bank', 'card'];

export function TxFormScreen({ route, navigation }: RootScreenProps<'TxForm'>) {
  const { type, id, categoryName, title } = route.params;
  const { c } = useTheme();
  const scopeLabel = useScopeLabel();
  const showToast = useToast((s) => s.show);
  const isIncome = type === 'income';

  const [expr, setExpr] = useState('');
  const [keypad, setKeypad] = useState(true);
  const [scope, setScope] = useState<Scope>(route.params.scope ?? 'home');
  const [date, setDate] = useState<ISODate>(route.params.date ?? todayISO());
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [mode, setMode] = useState<PayMode>('cash');
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [partyId, setPartyId] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);

  useLayoutEffect(() => {
    const tone = isIncome ? c.green : c.red;
    navigation.setOptions({
      title: title ?? t(id ? (isIncome ? 'form.editIncome' : 'form.editExpense') : (isIncome ? 'form.newIncome' : 'form.newExpense')),
      headerStyle: { backgroundColor: c.surface }, headerTintColor: tone, headerTitleStyle: { fontSize: 17, fontWeight: '600', color: tone },
    });
  }, [navigation, id, isIncome, title, c]);

  useEffect(() => {
    void (async () => {
      const cats = await listCategories(type);
      setCategories(cats);
      if (id) {
        const tx = await getTx(id);
        if (!tx) return;
        setExpr(String(toRupees(tx.amount)));
        setKeypad(false);
        setScope(tx.scope); setDate(tx.date); setCategoryId(tx.category_id); setMode(tx.mode);
        setNote(tx.note ?? ''); setPhoto(tx.attachment_uri); setPartyId(tx.party_id);
      } else if (categoryName) {
        const preset = cats.find((x) => x.name === categoryName);
        if (preset) { setCategoryId(preset.id); if (preset.scope) setScope(preset.scope); }
      }
    })();
  }, [id, type, categoryName]);

  // Expense categories belong to one scope; income categories may be shared (scope null).
  const visibleCats = useMemo(() => categories.filter((x) => x.scope === null || x.scope === scope), [categories, scope]);

  const onScope = (s: Scope) => {
    setScope(s);
    const cur = categories.find((x) => x.id === categoryId);
    if (cur && cur.scope !== null && cur.scope !== s) setCategoryId(null);
  };

  const save = async () => {
    const value = evaluate(expr);
    if (value === null || value <= 0) {
      Alert.alert(expr ? t('form.invalidAmount') : t('form.amountRequired'));
      setKeypad(true);
      return;
    }
    const input = { type, scope, amount: toPaise(value), date, category_id: categoryId, mode, note: note.trim() || null, attachment_uri: photo, party_id: partyId };
    if (id) await updateTx(id, input);
    else await insertTx(input);
    showToast(t('common.saved'));
    navigation.goBack();
  };

  const remove = async () => {
    if (!id || !(await confirmDelete())) return;
    const row = await deleteTx(id);
    if (row) showToast(t('common.deleted'), () => restoreTx(row));
    navigation.goBack();
  };

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.surface }}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg + 2 }} keyboardShouldPersistTaps="handled">
        <AmountDisplay expr={expr} active={keypad} tone={isIncome ? 'in' : 'out'} onPress={() => { Keyboard.dismiss(); setKeypad(true); }} />

        <Field
          label={isIncome ? t('form.fromWhere') : t('form.forWhat')}
          placeholder={isIncome ? t('form.fromWhere') : t('form.forWhat')}
          value={note} onChangeText={setNote} onFocus={() => setKeypad(false)}
        />

        <View style={{ gap: spacing.sm }}>
          <Txt variant="muted" style={{ fontWeight: '500' }}>{t('form.scope')}</Txt>
          <Chips options={[{ value: 'home', label: scopeLabel('home') }, { value: 'business', label: scopeLabel('business') }]} value={scope} onChange={onScope} />
        </View>

        <View style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Txt variant="muted" style={{ fontWeight: '500' }}>{t('common.category')}</Txt>
            <Pressable onPress={() => navigation.navigate('Categories')} accessibilityRole="button" hitSlop={12}>
              <Txt bold color={c.primary}>{t('common.edit')}</Txt>
            </Pressable>
          </View>
          <Chips wrap options={visibleCats.map((x) => ({ value: x.id, label: catName(x.name) }))} value={categoryId ?? ''} onChange={(v) => setCategoryId(v === categoryId ? null : v)} />
        </View>

        <DateField label={t('common.date')} value={date} onChange={setDate} />

        <View style={{ gap: spacing.sm }}>
          <Txt variant="muted" style={{ fontWeight: '500' }}>{t('common.mode')}</Txt>
          <Chips options={MODES.map((m) => ({ value: m, label: t(`modes.${m}`) }))} value={mode} onChange={setMode} />
        </View>

        {!isIncome ? <PhotoField value={photo} onChange={setPhoto} /> : null}

        {id ? <BigButton kind="danger" label={t('common.delete')} onPress={() => void remove()} /> : null}
      </ScrollView>

      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.sm, gap: spacing.sm, backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border }}>
        <BigButton kind={isIncome ? 'green' : 'red'} label={t('common.save')} onPress={() => void save()} />
        {keypad ? <AmountKeypad expr={expr} onChange={setExpr} /> : null}
      </View>
    </SafeAreaView>
  );
}
