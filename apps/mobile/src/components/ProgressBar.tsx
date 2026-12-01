import React, { useEffect } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { colors, radii } from '../theme';

interface ProgressBarProps {
  progress: number; // 0 to 1
  color?: string;
  trackColor?: string;
  height?: number;
  reduceMotion?: boolean;
}

export function ProgressBar({
  progress,
  color = colors.forestGreen,
  trackColor = colors.lightGreenTint,
  height = 10,
  reduceMotion = false,
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(1, progress));
  const width = useSharedValue(clamped);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((osReduce) => {
        if (reduceMotion || osReduce) {
          width.value = clamped;
        } else {
          width.value = withTiming(clamped, { duration: 400 });
        }
      })
      .catch(() => {
        width.value = clamped;
      });
  }, [clamped, reduceMotion, width]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${Math.round(width.value * 100)}%`,
  }));

  return (
    <View style={[styles.track, { backgroundColor: trackColor, height }]}>
      <Animated.View
        style={[styles.fill, { backgroundColor: color, height }, fillStyle]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  fill: {
    borderRadius: radii.pill,
  },
});
