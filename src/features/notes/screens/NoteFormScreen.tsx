import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { BigButton, DateField, Field, Icon, Screen, SearchBar, Sheet, Txt, confirmDelete, useToast } from '../../../components';
import { radius, spacing, touch, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { todayISO } from '@mm/core/lib/date';
import type { RootScreenProps } from '../../../app/types';
import { deleteNote, getNote, linkTargets, restoreNote, saveNote, type LinkTarget, type LinkType } from '@mm/core/features/notes/repo';

export function NoteFormScreen({ route, navigation }: RootScreenProps<'NoteForm'>) {
  const { id } = route.params;
  const { c } = useTheme();
  const showToast = useToast((s) => s.show);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [date, setDate] = useState(todayISO());
  const [link, setLink] = useState<{ type: LinkType; id: string } | null>(
    route.params.linkedType && route.params.linkedId ? { type: route.params.linkedType, id: route.params.linkedId } : null,
  );
  const [targets, setTargets] = useState<LinkTarget[]>([]);
  const [picking, setPicking] = useState(false);
  const [pickSearch, setPickSearch] = useState('');

  useLayoutEffect(() => { navigation.setOptions({ title: t(id ? 'notes.editNote' : 'notes.newNote') }); }, [navigation, id]);

  useEffect(() => {
    void linkTargets().then(setTargets);
    if (!id) return;
    void (async () => {
      const n = await getNote(id);
      if (!n) return;
      setTitle(n.title); setBody(n.body ?? ''); setDate(n.date);
      setLink(n.linked_type && n.linked_id ? { type: n.linked_type, id: n.linked_id } : null);
    })();
  }, [id]);

  const linked = link ? targets.find((x) => x.type === link.type && x.id === link.id) : undefined;

  const save = async () => {
    if (!title.trim()) { Alert.alert(t('notes.titleRequired')); return; }
    await saveNote({ title, body: body.trim() || null, date, linked_type: link?.type ?? null, linked_id: link?.id ?? null }, id);
    showToast(t('common.saved'));
    navigation.goBack();
  };

  const remove = async () => {
    if (!id || !(await confirmDelete())) return;
    const row = await deleteNote(id);
    if (row) showToast(t('common.deleted'), () => restoreNote(row));
    navigation.goBack();
  };

  const filteredTargets = targets.filter((x) => x.name.toLowerCase().includes(pickSearch.trim().toLowerCase()));

  return (
    <Screen footer={<BigButton label={t('common.save')} onPress={() => void save()} style={{ flex: 1 }} disabled={!title.trim()} />}>
      <Field label={t('notes.noteTitle')} placeholder={t('notes.noteTitlePlaceholder')} value={title} onChangeText={setTitle} autoFocus={!id} />
      <DateField label={t('common.date')} value={date} onChange={setDate} />
      <Field label={t('notes.body')} value={body} onChangeText={setBody} multiline style={{ minHeight: 140, textAlignVertical: 'top' }} />

      <View style={{ gap: spacing.sm }}>
        <Txt variant="muted" style={{ fontWeight: '500' }}>{t('notes.link')}</Txt>
        <Pressable onPress={() => setPicking(true)} accessibilityRole="button"
          style={{ minHeight: touch, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingHorizontal: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Icon name="link-variant" color={link ? c.primary : c.textMuted} />
          <Txt style={{ flex: 1 }} color={link ? c.text : c.textMuted}>
            {linked ? `${t(`notes.linkTypes.${linked.type}`)} · ${linked.name}` : t('notes.linkPick')}
          </Txt>
          {link ? (
            <Pressable onPress={() => setLink(null)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('notes.unlink')}>
              <Icon name="close-circle" color={c.textMuted} />
            </Pressable>
          ) : null}
        </Pressable>
      </View>

      {id ? <BigButton kind="danger" label={t('common.delete')} onPress={() => void remove()} /> : null}

      <Sheet visible={picking} onClose={() => setPicking(false)} title={t('notes.linkPick')}>
        <SearchBar value={pickSearch} onChangeText={setPickSearch} placeholder={t('notes.linkSearch')} />
        <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
          {filteredTargets.map((x) => (
            <Pressable key={x.type + x.id} onPress={() => { setLink({ type: x.type, id: x.id }); setPicking(false); }} accessibilityRole="button"
              style={({ pressed }) => ({ minHeight: touch + 4, justifyContent: 'center', paddingHorizontal: spacing.sm, borderBottomWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.surfaceAlt : 'transparent' })}>
              <Txt bold>{x.name}</Txt>
              <Txt variant="small">{t(`notes.linkTypes.${x.type}`)}{x.sub && x.type !== 'worker' && x.type !== 'tenant' ? ` · ${x.sub}` : ''}</Txt>
            </Pressable>
          ))}
        </ScrollView>
      </Sheet>
    </Screen>
  );
}
