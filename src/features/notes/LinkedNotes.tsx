import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Txt } from '../../components';
import { spacing, useTheme } from '../../theme';
import { t } from '@mm/core/i18n';
import { listNotes, type LinkType, type NoteRow } from '@mm/core/features/notes/repo';
import { NoteCard } from './NoteCard';

/** "Notes" section shown on a worker / party / tenant / loan page. */
export function LinkedNotes({ type, id, limit = 5 }: { type: LinkType; id: string; limit?: number }) {
  const { c } = useTheme();
  const nav = useNavigation();
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [showAll, setShowAll] = useState(false);

  useFocusEffect(useCallback(() => { void listNotes({ linkedType: type, linkedId: id }).then(setNotes); }, [type, id]));

  const visible = showAll ? notes : notes.slice(0, limit);
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Txt variant="label">{t('notes.linkedNotes')} ({notes.length})</Txt>
        <Pressable onPress={() => nav.navigate('NoteForm', { linkedType: type, linkedId: id })} hitSlop={12} accessibilityRole="button">
          <Txt bold color={c.primary}>{t('notes.addLinked')}</Txt>
        </Pressable>
      </View>
      {notes.length === 0 ? <Txt variant="muted">{t('notes.noLinked')}</Txt> : null}
      {visible.map((n) => <NoteCard key={n.id} note={n} showDate onPress={() => nav.navigate('NoteForm', { id: n.id })} />)}
      {!showAll && notes.length > limit ? (
        <Pressable onPress={() => setShowAll(true)} accessibilityRole="button" style={{ padding: spacing.sm }}>
          <Txt bold color={c.primary}>{t('common.viewAll')}</Txt>
        </Pressable>
      ) : null}
    </View>
  );
}
