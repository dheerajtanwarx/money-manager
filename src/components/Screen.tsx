import React from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { spacing, useTheme } from '../theme';

export interface ScreenProps {
  children: React.ReactNode;
  scroll?: boolean;
  /** Sticky footer, e.g. big action buttons. */
  footer?: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}

export function Screen({ children, scroll = true, footer, contentStyle }: ScreenProps) {
  const { c } = useTheme();
  const content = [{ padding: spacing.md, gap: spacing.md }, contentStyle];
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? (
        <ScrollView contentContainerStyle={[content, { paddingBottom: spacing.xxl * 2 }]} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, content]}>{children}</View>
      )}
      {footer ? (
        <View style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, gap: spacing.md, flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border }}>
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}
