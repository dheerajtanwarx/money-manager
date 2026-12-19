import React from 'react';
import { Image, Pressable, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { Txt } from './Txt';
import { Icon } from './Icon';
import { radius, spacing, useTheme } from '../theme';
import { t } from '@mm/core/i18n';
import { newId } from '@mm/core/lib/id';

/** Copy a picked image into the app's own folder so it survives cache clean-up and is included in backups later. */
function persist(uri: string): string {
  const dir = new Directory(Paths.document, 'attachments');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const ext = uri.split('.').pop()?.split('?')[0] ?? 'jpg';
  const dest = new File(dir, `${newId()}.${ext}`);
  new File(uri).copy(dest);
  return dest.uri;
}

export function PhotoField({ value, onChange, label }: { value: string | null; onChange: (uri: string | null) => void; label?: string }) {
  const { c } = useTheme();

  const pick = async (camera: boolean) => {
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.5 };
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = res.canceled ? undefined : res.assets[0];
    if (asset) onChange(persist(asset.uri));
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <Txt variant="muted" style={{ fontWeight: '500' }}>{label ?? t('form.billPhoto')}</Txt>
      {value ? (
        <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
          <Image source={{ uri: value }} style={{ width: 72, height: 72, borderRadius: radius.md, backgroundColor: c.surfaceAlt }} />
          <Pressable onPress={() => onChange(null)} accessibilityRole="button" style={{ padding: spacing.md }}>
            <Txt bold color={c.red}>{t('form.removePhoto')}</Txt>
          </Pressable>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {([['camera-outline', t('form.camera'), true], ['image-outline', t('form.gallery'), false]] as const).map(([icon, text, cam]) => (
            <Pressable key={text} onPress={() => void pick(cam)} accessibilityRole="button" accessibilityLabel={text}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 40, paddingHorizontal: spacing.md,
                borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.surfaceAlt : c.surface })}>
              <Icon name={icon} size={20} color={c.primary} />
              <Txt style={{ fontWeight: '500' }} color={c.primary}>{text}</Txt>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}
