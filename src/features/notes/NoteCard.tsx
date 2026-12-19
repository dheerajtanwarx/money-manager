import React from 'react';
import { Pressable, View } from 'react-native';
import { Icon, Txt } from '../../components';
import { radius, spacing, useTheme } from '../../theme';
import { t } from '@mm/core/i18n';
import { formatDate } from '@mm/core/lib/date';
import type { NoteRow } from '@mm/core/features/notes/repo';

const LINK_ICON = { worker: 'account-hard-hat', party: 'account', tenant: 'home-account', loan: 'bank' } as const;

export function NoteCard({ note, onPress, onLongPress, showDate = false }: { note: NoteRow; onPress: () => void; onLongPress?: () => void; showDate?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityRole="button" accessibilityLabel={note.title}
      style={({ pressed }) => ({ backgroundColor: pressed ? c.surfaceAlt : c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, borderLeftWidth: 5, borderLeftColor: '#0E7C86', padding: spacing.md, gap: 4 })}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
        <Txt variant="title" style={{ flex: 1 }} numberOfLines={2}>{note.title}</Txt>
        {showDate ? <Txt variant="muted">{formatDate(note.date)}</Txt> : null}
      </View>
      {note.body ? <Txt variant="muted" numberOfLines={3}>{note.body}</Txt> : null}
      {note.linked_type && note.linked_name ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
          <Icon name={LINK_ICON[note.linked_type]} size={16} color={c.primary} />
          <Txt variant="small" color={c.primary}>{t(`notes.linkTypes.${note.linked_type}`)} · {note.linked_name}</Txt>
        </View>
      ) : null}
    </Pressable>
  );
}
