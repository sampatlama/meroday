import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import {
  colors,
  layout,
  maxFontSizeMultiplier,
  spacing,
  typography,
  fontFamily,
} from '@/shared/theme';

import { AppText } from '../AppText';

/**
 * Meroday bottom navigation. Used as the `tabBar` of Expo Router's JS tabs.
 *
 * - Icon comes from each screen's `tabBarIcon` option, label from `title`.
 * - Active tab: accent icon + label with a pill indicator; inactive: muted.
 * - Labels shrink slightly rather than truncate so longer German labels fit 4 tabs on small phones.
 */
export function BottomTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: BottomTabBarProps) {
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}
    >
      {state.routes.map((route, index) => {
        const descriptor = descriptors[route.key];
        if (!descriptor) return null;
        const { options } = descriptor;
        const focused = index === state.index;
        const label = typeof options.title === 'string' ? options.title : route.name;
        const color = focused ? colors.accent : colors.textMuted;

        const onPress = () => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        };
        const onLongPress = () => emitter.emit({ type: 'tabLongPress', target: route.key });

        return (
          <Pressable
            key={route.key}
            testID={options.tabBarButtonTestID ?? `tab-${route.name}`}
            onPress={onPress}
            onLongPress={onLongPress}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={
              options.tabBarAccessibilityLabel ??
              (Platform.OS === 'ios' ? `${label}, ${index + 1} / ${state.routes.length}` : label)
            }
            style={styles.tab}
          >
            <View style={[styles.indicator, focused && styles.indicatorActive]}>
              {options.tabBarIcon?.({ focused, color, size: 22 })}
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
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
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
    width: 56,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indicatorActive: {
    backgroundColor: colors.accentSubtle,
  },
  label: {
    ...typography.caption,
    fontSize: 12,
    lineHeight: 16,
  },
  labelActive: {
    fontFamily: fontFamily.uiMedium,
  },
});
