import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { encodeQr, QR_QUIET_ZONE, qrRuns } from '../domain/qrCode';

export interface QrCodeProps {
  value: string;
  /** Rendered width and height in points (rounded down to whole modules). */
  size: number;
  accessibilityLabel: string;
  testID?: string;
}

/**
 * Black-on-white QR code drawn with plain views (one rectangle per horizontal run), so it
 * works on web and native without an SVG dependency. Whole-pixel modules keep it crisp.
 */
export function QrCode({ value, size, accessibilityLabel, testID }: QrCodeProps) {
  const { runs, modules } = useMemo(() => {
    const matrix = encodeQr(value);
    return { runs: qrRuns(matrix), modules: matrix.size + QR_QUIET_ZONE * 2 };
  }, [value]);
  const moduleSize = Math.max(1, Math.floor(size / modules));
  const side = moduleSize * modules;

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={[styles.canvas, { width: side, height: side }]}
    >
      {runs.map((run) => (
        <View
          key={`${run.y}:${run.x}`}
          style={[
            styles.module,
            {
              left: (run.x + QR_QUIET_ZONE) * moduleSize,
              top: (run.y + QR_QUIET_ZONE) * moduleSize,
              width: run.length * moduleSize,
              height: moduleSize,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: {
    backgroundColor: '#ffffff',
    position: 'relative',
  },
  module: {
    position: 'absolute',
    backgroundColor: '#000000',
  },
});
