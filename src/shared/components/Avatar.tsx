import { StyleSheet, View } from 'react-native';

import { colors, radius } from '@/shared/theme';

import { AppText } from './AppText';

const SIZES = { sm: 36, md: 44, lg: 64 } as const;

export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

export interface AvatarProps {
  name: string;
  size?: keyof typeof SIZES;
}

/** Initials avatar. Decorative: the name is always shown next to it as text. */
export function Avatar({ name, size = 'md' }: AvatarProps) {
  const dimension = SIZES[size];
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.base, { width: dimension, height: dimension }]}
    >
      <AppText
        variant={size === 'lg' ? 'heading' : 'label'}
        tone="accent"
        maxFontSizeMultiplier={1}
      >
        {getInitials(name)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.pill,
    backgroundColor: colors.accentSubtleStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
