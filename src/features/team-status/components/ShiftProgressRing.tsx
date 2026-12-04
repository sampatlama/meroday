import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';

import { colors } from '@/shared/theme';

export interface ShiftProgressRingProps {
  /** 0 = shift just started, 1 = shift finished (ring closed). */
  progress: number;
  /** Diameter of the content (avatar) inside the ring. */
  size: number;
  color: string;
  children: ReactNode;
  testID?: string;
}

const STROKE = 3;
const GAP = 2;
/** Space the ring adds on each side; pad ring-less avatars by this to keep rows aligned. */
export const RING_INSET = STROKE + GAP;

/**
 * A ring around the avatar that fills clockwise from 12 o'clock as the shift elapses.
 * Built from two clipped half-rings rotated with Animated (no SVG dependency); each change
 * of `progress` animates smoothly from the previous value.
 */
export function ShiftProgressRing({
  progress,
  size,
  color,
  children,
  testID,
}: ShiftProgressRingProps) {
  const outer = size + 2 * (STROKE + GAP);
  const half = outer / 2;
  // State (not a ref) so the animated value can be used during render.
  const [value] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(value, {
      toValue: Math.min(1, Math.max(0, progress)),
      duration: 800,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [progress, value]);

  // First half (right side) turns 0→180° while progress goes 0→0.5, then stays.
  const firstHalf = value.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['0deg', '180deg', '180deg'],
  });
  // Second half (left side) turns 0→180° while progress goes 0.5→1.
  const secondHalf = value.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['0deg', '0deg', '180deg'],
  });

  const ring = { width: outer, height: outer, borderRadius: half, borderWidth: STROKE };
  const halfRing = (side: 'left' | 'right') => ({
    position: 'absolute' as const,
    top: 0,
    [side]: 0,
    width: half,
    height: outer,
    borderWidth: STROKE,
    borderColor: color,
    ...(side === 'left'
      ? { borderRightWidth: 0, borderTopLeftRadius: half, borderBottomLeftRadius: half }
      : { borderLeftWidth: 0, borderTopRightRadius: half, borderBottomRightRadius: half }),
  });

  return (
    <View
      testID={testID}
      style={{ width: outer, height: outer }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.abs, ring, { borderColor: colors.border }]} />

      {/* Right clip: a left half-ring rotating clockwise into view. */}
      <View style={[styles.clip, { left: half, width: half, height: outer }]}>
        <Animated.View
          style={{
            position: 'absolute',
            left: -half,
            width: outer,
            height: outer,
            transform: [{ rotate: firstHalf }],
          }}
        >
          <View style={halfRing('left')} />
        </Animated.View>
      </View>

      {/* Left clip: a right half-ring rotating clockwise into view. */}
      <View style={[styles.clip, { left: 0, width: half, height: outer }]}>
        <Animated.View
          style={{
            position: 'absolute',
            left: 0,
            width: outer,
            height: outer,
            transform: [{ rotate: secondHalf }],
          }}
        >
          <View style={halfRing('right')} />
        </Animated.View>
      </View>

      <View style={[styles.abs, styles.center, { width: outer, height: outer }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute', top: 0, left: 0 },
  clip: { position: 'absolute', top: 0, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
