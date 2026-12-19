import React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Txt } from './Txt';
import { Icon, type IconName } from './Icon';
import { initials } from './Avatar';
import { spacing, useTheme } from '../theme';
import { useSettings } from '../features/settings/store';
import { t } from '@mm/core/i18n';

/**
 * Blue top bar: business badge + name (tap to edit the profile) and optional icon actions.
 * `children` render inside the blue area (tabs). Follow it with <OverlapCard> for the Khatabook summary card.
 */
export function BrandHeader({ children, actions }: {
  children?: React.ReactNode; title?: string;
  actions?: readonly { icon: IconName; label: string; onPress: () => void }[];
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const nav = useNavigation();
  const business = useSettings((s) => s.values.businessName) || t('app.name');
  return (
    <View style={{ backgroundColor: c.brand, paddingTop: insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, height: 56, gap: spacing.md }}>
        <Pressable onPress={() => nav.navigate('BusinessProfile')} accessibilityRole="button" accessibilityLabel={business}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2 }}>
          <View style={{ width: 32, height: 32, borderRadius: 6, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
            <Txt color={c.brand} style={{ fontSize: 13, fontWeight: '800' }}>{initials(business)}</Txt>
          </View>
          <Txt color={c.onBrand} numberOfLines={1} style={{ fontSize: 18, fontWeight: '600', flexShrink: 1 }}>{business}</Txt>
          <Icon name="chevron-down" size={20} color={c.onBrand} />
        </Pressable>
        {actions?.map((a) => (
          <Pressable key={a.label} onPress={a.onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={a.label}>
            <Icon name={a.icon} size={24} color={c.onBrand} />
          </Pressable>
        ))}
      </View>
      {children}
    </View>
  );
}

/** Underlined text tabs on the blue header (CUSTOMERS / SUPPLIERS), equal width. */
export function HeaderTabs<T extends string>({ tabs, value, onChange }: { tabs: readonly { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row' }}>
      {tabs.map((tb) => {
        const active = tb.value === value;
        return (
          <Pressable key={tb.value} onPress={() => onChange(tb.value)} accessibilityRole="tab" accessibilityState={{ selected: active }}
            style={{ flex: 1, alignItems: 'center', height: 44, justifyContent: 'flex-end' }}>
            <Txt color={active ? c.onBrand : c.brandMuted} style={{ fontSize: 14, fontWeight: '700', letterSpacing: 0.6, paddingBottom: 10 }}>{tb.label.toUpperCase()}</Txt>
            <View style={{ height: 3, width: '60%', borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: active ? c.tabIndicator : 'transparent' }} />
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Card that sits half on the blue header. It paints its own short blue band behind the top half,
 * so it is never clipped inside a ScrollView or FlatList. Place it right below <BrandHeader /> or a stack header.
 */
export function OverlapCard({ children }: { children: React.ReactNode }) {
  const { c, isDark } = useTheme();
  return (
    <View>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 32, backgroundColor: c.brand }} />
      <View style={{ marginHorizontal: spacing.md, marginTop: spacing.xs, backgroundColor: c.surface, borderRadius: 8,
        ...(isDark ? { borderWidth: 1, borderColor: c.border } : { elevation: 3, shadowColor: '#0B1F44', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }) }}>
        {children}
      </View>
    </View>
  );
}

/** Two figures side by side with a divider: e.g. "You will give ₹X | You will get ₹Y". */
export function SplitStat({ left, right }: {
  left: { label: string; value: React.ReactNode }; right: { label: string; value: React.ReactNode };
}) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row' }}>
      {[left, right].map((s, i) => (
        <View key={i} style={{ flex: 1, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, gap: 2, borderLeftWidth: i ? 1 : 0, borderColor: c.border }}>
          {s.value}
          <Txt variant="muted">{s.label}</Txt>
        </View>
      ))}
    </View>
  );
}

/** "VIEW REPORT ›" style link row at the bottom of a summary card. */
export function CardLink({ label, onPress, icon = 'chevron-right' }: { label: string; onPress: () => void; icon?: IconName }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, height: 40, borderTopWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.surfaceAlt : 'transparent', borderBottomLeftRadius: 8, borderBottomRightRadius: 8 })}>
      <Txt color={c.primary} style={{ fontSize: 13, fontWeight: '700', letterSpacing: 0.5 }}>{label.toUpperCase()}</Txt>
      <Icon name={icon} size={18} color={c.primary} />
    </Pressable>
  );
}
