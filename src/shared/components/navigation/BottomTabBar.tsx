import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native';

import {
  colors,
  layout,
  maxFontSizeMultiplier,
  radius,
  spacing,
  typography,
  fontFamily,
} from '@/shared/theme';

import { AppText } from '../AppText';
import type { InteractionState } from '../interaction';

/**
 * Meroday navigation. Used as the `tabBar` of Expo Router's JS tabs.
 *
 * - Phones: a bottom tab bar. Active tab: dark icon + label on a soft pill; inactive: muted.
 *   Labels shrink slightly rather than truncate so longer German labels fit 4 tabs.
 * - Wide screens (layout sets `tabBarPosition: 'left'`): a Linear-style sidebar with the
 *   brand at the top and one row per destination.
 * - Icon comes from each screen's `tabBarIcon` option, label from `title`.
 */
export function BottomTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: BottomTabBarProps) {
  const focusedKey = state.routes[state.index]?.key;
  const position = focusedKey ? descriptors[focusedKey]?.options.tabBarPosition : undefined;
  const sidebar = position === 'left';

  const items = state.routes.map((route, index) => {
    const descriptor = descriptors[route.key];
    if (!descriptor) return null;
    const { options } = descriptor;
    const focused = index === state.index;
    const label = typeof options.title === 'string' ? options.title : route.name;
    const color = focused ? colors.textPrimary : colors.textMuted;

    const onPress = () => {
      const event = emitter.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });
      if (!focused && !event.defaultPrevented) navigateToTab(route.key);
    };
    const onLongPress = () => emitter.emit({ type: 'tabLongPress', target: route.key });

    const common = {
      testID: options.tabBarButtonTestID ?? `tab-${route.name}`,
      onPress,
      onLongPress,
      accessibilityRole: 'tab' as const,
      accessibilityState: { selected: focused },
      accessibilityLabel:
        options.tabBarAccessibilityLabel ??
        (Platform.OS === 'ios' ? `${label}, ${index + 1} / ${state.routes.length}` : label),
    };

    if (sidebar) {
      return (
        <Pressable
          key={route.key}
          {...common}
          style={({ pressed, hovered }: InteractionState) => [
            styles.sideItem,
            hovered && !focused && styles.sideItemHovered,
            (focused || pressed) && styles.sideItemActive,
          ]}
        >
          {options.tabBarIcon?.({ focused, color, size: 18 })}
          <AppText
            numberOfLines={1}
            maxFontSizeMultiplier={maxFontSizeMultiplier.chrome}
            style={[styles.sideLabel, { color }, focused && styles.labelActive]}
          >
            {label}
          </AppText>
        </Pressable>
      );
    }

    return (
      <Pressable key={route.key} {...common} style={styles.tab}>
        <View style={[styles.indicator, focused && styles.indicatorActive]}>
          {options.tabBarIcon?.({ focused, color, size: 21 })}
        </View>
        <AppText
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          maxFontSizeMultiplier={maxFontSizeMultiplier.chrome}
          style={[styles.label, { color }, focused && styles.labelActive]}
        >
          {label}
        </AppText>
      </Pressable>
    );
  });

  if (sidebar) {
    return (
      <View
        accessibilityRole="tablist"
        style={[
          styles.sidebar,
          { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg },
        ]}
      >
        <View
          style={styles.brand}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Image source={require('../../../../assets/brand-mark.png')} style={styles.mark} />
          <AppText variant="subheading" maxFontSizeMultiplier={maxFontSizeMultiplier.chrome}>
            Meroday
          </AppText>
        </View>
        <View style={styles.sideList}>{items}</View>
      </View>
    );
  }

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}
    >
      {items}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderStrong,
    paddingTop: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  tab: {
    flex: 1,
    minHeight: layout.tabBarHeight,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxs,
    paddingHorizontal: spacing.xxs,
  },
  indicator: {
    width: 52,
    height: 28,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indicatorActive: {
    backgroundColor: colors.surfaceMuted,
  },
  label: {
    ...typography.caption,
    fontSize: 11,
    lineHeight: 14,
  },
  labelActive: {
    fontFamily: fontFamily.uiMedium,
  },
  sidebar: {
    width: layout.sidebarWidth,
    backgroundColor: colors.background,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    paddingHorizontal: spacing.md,
    gap: spacing.xl,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  mark: {
    width: 24,
    height: 24,
    borderRadius: radius.sm,
  },
  sideList: {
    gap: spacing.xxs,
  },
  sideItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + spacing.xxs,
    minHeight: 36,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
  },
  sideItemHovered: {
    backgroundColor: colors.surfaceMuted,
  },
  sideItemActive: {
    backgroundColor: colors.border,
  },
  sideLabel: {
    ...typography.label,
    fontFamily: fontFamily.ui,
  },
});
