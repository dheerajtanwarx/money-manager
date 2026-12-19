import React, { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { create } from 'zustand';
import { Txt } from './Txt';
import { radius, spacing, useTheme } from '../theme';
import { t } from '@mm/core/i18n';

interface ToastState {
  message: string | null;
  undo: (() => void | Promise<void>) | null;
  show: (message: string, undo?: () => void | Promise<void>) => void;
  hide: () => void;
}

export const useToast = create<ToastState>((set) => ({
  message: null,
  undo: null,
  show: (message, undo) => set({ message, undo: undo ?? null }),
  hide: () => set({ message: null, undo: null }),
}));

/** Global snackbar with optional Undo. Mount once near the root. */
export function UndoToast() {
  const { c } = useTheme();
  const { message, undo, hide } = useToast();
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(hide, 5000);
    return () => clearTimeout(id);
  }, [message, hide]);
  if (!message) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: spacing.lg, right: spacing.lg, bottom: 96 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.text, borderRadius: radius.md, padding: spacing.md, gap: spacing.md }}>
        <Txt color={c.bg} style={{ flex: 1 }}>{message}</Txt>
        {undo ? (
          <Pressable accessibilityRole="button" onPress={async () => { const u = undo; hide(); await u(); }} style={{ padding: spacing.sm, minHeight: 44, justifyContent: 'center' }}>
            <Txt bold color={c.toastAction}>{t('common.undo')}</Txt>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
