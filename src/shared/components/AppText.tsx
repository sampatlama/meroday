import { Text, type TextProps } from 'react-native';

import {
  colors,
  maxFontSizeMultiplier,
  typography,
  type ColorToken,
  type TypographyVariant,
} from '@/shared/theme';

export type TextTone =
  'primary' | 'secondary' | 'muted' | 'accent' | 'danger' | 'warning' | 'success' | 'inverse';

const toneColor: Record<TextTone, ColorToken> = {
  primary: 'textPrimary',
  secondary: 'textSecondary',
  muted: 'textMuted',
  accent: 'accent',
  danger: 'danger',
  warning: 'warning',
  success: 'success',
  inverse: 'textInverse',
};

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  tone?: TextTone;
  align?: 'left' | 'center' | 'right';
}

/** The only text primitive. Applies a typography token and a semantic color. */
export function AppText({
  variant = 'body',
  tone = 'primary',
  align,
  style,
  maxFontSizeMultiplier: maxScale = maxFontSizeMultiplier.content,
  ...rest
}: AppTextProps) {
  return (
    <Text
      maxFontSizeMultiplier={maxScale}
      style={[
        typography[variant],
        { color: colors[toneColor[tone]] },
        align && { textAlign: align },
        style,
      ]}
      {...rest}
    />
  );
}
