import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { useMotionBudget } from '../hooks/useMotionBudget';
import { colors, radii, spacing, typeScale } from '../theme';
import { PLAYFUL_SPRING } from '../utils/motionPresets';

interface PillButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  haptic?: boolean;
  style?: ViewStyle;
}

export function PillButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  haptic = true,
  style,
}: PillButtonProps) {
  const layout = useAdaptiveLayout();
  const { reduceMotion } = useMotionBudget();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    if (reduceMotion || disabled || loading) return;
    scale.value = withSpring(0.94, PLAYFUL_SPRING);
  };

  const handlePressOut = () => {
    if (reduceMotion || disabled || loading) return;
    scale.value = withSequence(
      withSpring(1.03, PLAYFUL_SPRING),
      withSpring(1.0, PLAYFUL_SPRING),
    );
  };

  const handlePress = () => {
    if (haptic && Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onPress();
  };

  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled || loading}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.base,
          { minHeight: layout.primaryTarget },
          styles[variant],
          (disabled || loading) && styles.disabled,
          pressed && !disabled && styles.pressed,
          style,
        ]}
      >
      {loading ? (
        <ActivityIndicator
          color={variant === 'primary' || variant === 'danger' ? colors.white : colors.forestGreen}
        />
      ) : (
        <Text
          style={[
            styles.label,
            variant === 'secondary' && styles.labelSecondary,
            variant === 'ghost' && styles.labelGhost,
          ]}
        >
          {label}
        </Text>
      )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    backgroundColor: colors.forestGreen,
  },
  secondary: {
    backgroundColor: colors.lightGreenTint,
    borderWidth: 1,
    borderColor: colors.forestGreen,
  },
  danger: {
    backgroundColor: colors.error,
  },
  ghost: {
    backgroundColor: 'transparent',
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.85,
  },
  label: {
    ...typeScale.button,
    color: colors.white,
  },
  labelSecondary: {
    color: colors.deepGreen,
  },
  labelGhost: {
    color: colors.forestGreen,
  },
});
