import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, View } from 'react-native';
import { Txt } from './Txt';
import { radius, spacing, useTheme } from '../theme';
import { t } from '@mm/core/i18n';

/** Bottom sheet for short forms and filters. Tap outside to close. */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={{ flex: 1, backgroundColor: '#0006' }} onPress={onClose} accessibilityLabel={t('common.cancel')} />
        <View style={{ backgroundColor: c.surface, padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.md, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg }}>
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.border, marginBottom: spacing.xs }} />
          <Txt variant="title" style={{ fontSize: 18 }}>{title}</Txt>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
