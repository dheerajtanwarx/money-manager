import React from 'react';
import { Pressable, View } from 'react-native';
import { Txt } from './Txt';
import { Icon, type IconName } from './Icon';
import { spacing, useTheme } from '../theme';

export interface GridTile { key: string; label: string; icon: IconName; color: string; tint: string; badge?: string }

/** Icon grid (4 per row): soft coloured circle + short label. Placed inside a Card. */
export function ModuleGrid({ tiles, onPress, columns = 4 }: { tiles: readonly GridTile[]; onPress: (key: string) => void; columns?: number }) {
  const { c, isDark } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.lg }}>
      {tiles.map((tile) => (
        <Pressable key={tile.key} onPress={() => onPress(tile.key)} accessibilityRole="button" accessibilityLabel={tile.label}
          style={({ pressed }) => ({ width: `${100 / columns}%`, alignItems: 'center', gap: 6, opacity: pressed ? 0.6 : 1, paddingHorizontal: 2 })}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: isDark ? c.surfaceAlt : tile.tint, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={tile.icon} size={24} color={tile.color} />
          </View>
          <Txt style={{ textAlign: 'center', fontSize: 12, lineHeight: 15 }} numberOfLines={2}>{tile.label}</Txt>
          {tile.badge ? <Txt variant="small" style={{ position: 'absolute', top: -4, right: 6 }}>{tile.badge}</Txt> : null}
        </Pressable>
      ))}
    </View>
  );
}
