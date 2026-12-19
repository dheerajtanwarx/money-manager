import React, { useCallback, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { BigButton, Card, Chips, Field, Screen, Txt, confirmDelete, useToast } from '../../../components';
import { font, spacing, touch, useTheme } from '../../../theme';
import { t, catName } from '@mm/core/i18n';
import type { Category, Scope, TxType } from '@mm/core/db/types';
import { addCategory, listCategories, removeCategory, renameCategory, restoreCategory } from '@mm/core/features/categories/repo';
import { useScopeLabel } from '../../settings/useScopeLabel';

type Group = 'expense-home' | 'expense-business' | 'income';

function groupOf(g: Group): { type: TxType; scope: Scope | null } {
  if (g === 'income') return { type: 'income', scope: null };
  return { type: 'expense', scope: g === 'expense-home' ? 'home' : 'business' };
}

export function CategoriesScreen() {
  const { c } = useTheme();
  const scopeLabel = useScopeLabel();
  const showToast = useToast((s) => s.show);
  const [group, setGroup] = useState<Group>('expense-home');
  const [cats, setCats] = useState<Category[]>([]);
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);

  const load = useCallback(async () => {
    const { type, scope } = groupOf(group);
    const all = await listCategories(type, true);
    setCats(type === 'income' ? all : all.filter((x) => x.scope === scope));
  }, [group]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const add = async () => {
    if (!newName.trim()) return;
    const { type, scope } = groupOf(group);
    await addCategory(newName, type, scope);
    setNewName('');
    await load();
  };

  const saveRename = async () => {
    if (editing && editing.name.trim()) await renameCategory(editing.id, editing.name);
    setEditing(null);
    await load();
  };

  const remove = async (cat: Category) => {
    if (!(await confirmDelete(`${t('common.delete')} "${cat.name}"?`))) return;
    const result = await removeCategory(cat.id);
    showToast(result === 'archived' ? t('categories.archived') : t('common.deleted'), result === 'archived' ? async () => { await restoreCategory(cat.id); await load(); } : undefined);
    await load();
  };

  return (
    <Screen>
      <Chips wrap value={group} onChange={(g) => { setGroup(g); setEditing(null); }} options={[
        { value: 'expense-home', label: `${t('common.expense')} · ${scopeLabel('home')}` },
        { value: 'expense-business', label: `${t('common.expense')} · ${scopeLabel('business')}` },
        { value: 'income', label: t('categories.incomeAll') },
      ]} />

      <Card style={{ gap: spacing.md }}>
        <Field placeholder={t('categories.namePlaceholder')} value={newName} onChangeText={setNewName} onSubmitEditing={() => void add()} returnKeyType="done" />
        <BigButton label={t('categories.add')} onPress={() => void add()} disabled={!newName.trim()} />
      </Card>

      <Card style={{ padding: 0 }}>
        {cats.map((cat) => (
          <View key={cat.id} style={{ flexDirection: 'row', alignItems: 'center', minHeight: touch + 8, paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderColor: c.border, gap: spacing.md, opacity: cat.archived ? 0.5 : 1 }}>
            {editing?.id === cat.id ? (
              <TextInput autoFocus value={editing.name} onChangeText={(name) => setEditing({ id: cat.id, name })} onSubmitEditing={() => void saveRename()} onBlur={() => void saveRename()}
                style={{ flex: 1, fontSize: font.md, color: c.text, minHeight: touch }} />
            ) : (
              <Pressable style={{ flex: 1, minHeight: touch, justifyContent: 'center' }} onPress={() => setEditing({ id: cat.id, name: cat.name })} accessibilityRole="button" accessibilityHint={t('categories.rename')}>
                <Txt>{catName(cat.name)}{cat.archived ? `  (${t('categories.archived')})` : ''}</Txt>
              </Pressable>
            )}
            {cat.archived ? (
              <Pressable onPress={async () => { await restoreCategory(cat.id); await load(); }} hitSlop={12} accessibilityRole="button">
                <Txt bold color={c.primary}>{t('categories.restore')}</Txt>
              </Pressable>
            ) : (
              <Pressable onPress={() => void remove(cat)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`${t('common.delete')} ${cat.name}`}>
                <Txt bold color={c.red}>✕</Txt>
              </Pressable>
            )}
          </View>
        ))}
      </Card>
    </Screen>
  );
}
