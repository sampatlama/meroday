import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { colors, radius } from '@/shared/theme';

import { AppText } from './AppText';

const SIZES = { xs: 24, sm: 36, md: 44, lg: 64, xl: 96 } as const;

export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

export interface AvatarProps {
  name: string;
  size?: keyof typeof SIZES;
  /** Profile picture URL; initials are shown when missing or when it fails to load. */
  uri?: string | null;
  testID?: string;
}

/** Profile picture or initials. Decorative: the name is always shown next to it as text. */
export function Avatar({ name, size = 'md', uri, testID }: AvatarProps) {
  const dimension = SIZES[size];
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showImage = Boolean(uri) && failedUri !== uri;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}
      style={[styles.base, { width: dimension, height: dimension }]}
    >
      {showImage ? (
        <Image
          source={{ uri: uri! }}
          style={{ width: dimension, height: dimension, borderRadius: dimension / 2 }}
          onError={() => setFailedUri(uri ?? null)}
          testID={testID ? `${testID}-image` : undefined}
        />
      ) : (
        <AppText
          variant={size === 'lg' || size === 'xl' ? 'heading' : size === 'xs' ? 'caption' : 'label'}
          tone="secondary"
          maxFontSizeMultiplier={1}
        >
          {getInitials(name)}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
