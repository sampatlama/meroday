import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { colors, layout, spacing, useIsWideLayout } from '@/shared/theme';

export interface ScreenProps {
  children: ReactNode;
  /** Wrap content in a ScrollView (default true). */
  scroll?: boolean;
  centered?: boolean;
  /**
   * Safe-area edges to pad. Tab screens use the default (top only) because the tab bar
   * already handles the bottom inset.
   */
  edges?: Edge[];
  style?: ViewStyle;
  testID?: string;
}

/** Base container for every screen: safe-area aware, themed background, consistent padding. */
export function Screen({
  children,
  scroll = true,
  centered = false,
  edges = ['top'],
  style,
  testID,
}: ScreenProps) {
  const wide = useIsWideLayout();
  const content = (
    <View style={[styles.content, wide && styles.contentWide, centered && styles.centered, style]}>
      {children}
    </View>
  );

  return (
    <SafeAreaView testID={testID} edges={edges} style={styles.safeArea}>
      {/* Keeps focused inputs visible above the keyboard on iOS (Android resizes natively). */}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {scroll ? (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {content}
          </ScrollView>
        ) : (
          content
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  content: {
    flex: 1,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: layout.screenPaddingHorizontal,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.xl,
  },
  // Desktop/tablet: more air around the content column.
  contentWide: {
    paddingHorizontal: spacing.xxl,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xxxl,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
