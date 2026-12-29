import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { useMotionBudget } from '../hooks/useMotionBudget';
import { colors, fonts, radii, shadows, spacing } from '../theme';
import { BeaverAvatar } from './BeaverAvatar';

export interface NavRailItem {
  name: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon?: keyof typeof Ionicons.glyphMap;
}

interface NavigationShellProps {
  items: NavRailItem[];
  activeRoute: string;
  onSelectRoute: (routeName: string) => void;
  onOpenProfile?: () => void;
  children: React.ReactNode;
}

const COMPANION_TIPS = [
  'Check every square before you move!',
  'Keep faces out of EcoScan photos.',
  'Every verified sachet adds Green Points!',
  'Puzzles grow your Eco Points (EP) fast.',
  'Tap a piece to see its legal squares.',
];

/**
 * Adaptive navigation shell: renders the left navigation rail (88dp portrait / 104dp landscape)
 * with tap-to-cheer Eco-Beaver companion and Profile avatar on tablet widths (>=600dp),
 * and passes straight through on compact phones where the 64dp bottom tab bar is shown.
 */
export function NavigationShell({
  items,
  activeRoute,
  onSelectRoute,
  onOpenProfile,
  children,
}: NavigationShellProps) {
  const layout = useAdaptiveLayout();
  const { reduceMotion } = useMotionBudget();
  const { user } = useAuth();
  const [tipIndex, setTipIndex] = useState<number | null>(null);
  const cheerScale = useSharedValue(1);
  const cheerRotate = useSharedValue(0);

  useEffect(() => {
    if (!layout.isTablet && tipIndex !== null) {
      setTipIndex(null);
    }
  }, [layout.isTablet, tipIndex]);

  const companionStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: cheerScale.value },
      { rotate: `${cheerRotate.value}deg` },
    ],
  }));

  if (!layout.isTablet) {
    return <View style={styles.flex}>{children}</View>;
  }

  const handleCompanionTap = () => {
    if (user?.hapticsEnabled && Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    if (!reduceMotion) {
      cheerScale.value = withSequence(
        withSpring(1.12, { damping: 11, stiffness: 180, mass: 0.8 }),
        withSpring(1.0, { damping: 11, stiffness: 180, mass: 0.8 }),
      );
      cheerRotate.value = withSequence(
        withSpring(-8, { damping: 10, stiffness: 200 }),
        withSpring(8, { damping: 10, stiffness: 200 }),
        withSpring(0, { damping: 12, stiffness: 200 }),
      );
    }
    setTipIndex((prev) =>
      prev === null ? 0 : (prev + 1) % COMPANION_TIPS.length,
    );
  };

  return (
    <View style={styles.shellRow}>
      <SafeAreaView
        edges={['top', 'bottom', 'left']}
        style={[styles.rail, { width: layout.railWidth }]}
      >
        <View style={styles.railTop}>
          <View style={styles.brandMark}>
            <Ionicons name="leaf" size={22} color={colors.white} />
          </View>
        </View>

        <View style={styles.railNav}>
          {items.map((item) => {
            const active = activeRoute === item.name;
            return (
              <Pressable
                key={item.name}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={item.label}
                onPress={() => {
                  if (user?.hapticsEnabled && Platform.OS !== 'web') {
                    Haptics.selectionAsync().catch(() => {});
                  }
                  onSelectRoute(item.name);
                }}
                style={({ pressed }) => [
                  styles.railItem,
                  active && styles.railItemActive,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name={active ? (item.activeIcon ?? item.icon) : item.icon}
                  size={24}
                  color={active ? colors.forestGreen : colors.midSlateGrey}
                />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.railLabel,
                    active && styles.railLabelActive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.railBottom}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Eco-Beaver companion"
            onPress={handleCompanionTap}
            style={styles.companionBtn}
          >
            <Animated.View style={companionStyle}>
              <BeaverAvatar avatarId={user?.avatarId} size={44} />
            </Animated.View>
          </Pressable>

          {onOpenProfile && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open Profile"
              onPress={onOpenProfile}
              style={({ pressed }) => [
                styles.profileBtn,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="person-circle-outline"
                size={28}
                color={colors.deepGreen}
              />
              <Text style={styles.profileLabel}>Profile</Text>
            </Pressable>
          )}
        </View>
      </SafeAreaView>

      <View style={styles.contentArea}>
        {children}
        {tipIndex !== null && (
          <Pressable
            onPress={() => setTipIndex(null)}
            style={styles.tipBubble}
            accessibilityRole="button"
            accessibilityLabel="Dismiss companion tip"
          >
            <Text style={styles.tipText}>{COMPANION_TIPS[tipIndex]}</Text>
            <Text style={styles.tipDismiss}>Tap to close</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shellRow: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: colors.offWhite,
  },
  rail: {
    backgroundColor: colors.white,
    borderRightWidth: 1,
    borderRightColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.sm,
  },
  railTop: {
    alignItems: 'center',
  },
  brandMark: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.forestGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  railNav: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.sm,
    width: '100%',
  },
  railItem: {
    minHeight: 56,
    borderRadius: radii.card,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    gap: 4,
  },
  railItemActive: {
    backgroundColor: colors.lightGreenTint,
  },
  railLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    color: colors.midSlateGrey,
  },
  railLabelActive: {
    fontFamily: fonts.button,
    color: colors.forestGreen,
  },
  railBottom: {
    alignItems: 'center',
    gap: spacing.md,
  },
  companionBtn: {
    minWidth: 56,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
  },
  profileBtn: {
    minWidth: 56,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.card,
    paddingHorizontal: spacing.xs,
  },
  profileLabel: {
    fontFamily: fonts.body,
    fontSize: 11,
    color: colors.deepGreen,
    marginTop: 2,
  },
  contentArea: {
    flex: 1,
    position: 'relative',
  },
  tipBubble: {
    position: 'absolute',
    left: spacing.lg,
    bottom: spacing.xl,
    maxWidth: 320,
    backgroundColor: colors.deepGreen,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.card,
    ...shadows.card,
  },
  tipText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: colors.white,
  },
  tipDismiss: {
    fontFamily: fonts.caption,
    fontSize: 11,
    color: colors.lightGreenTint,
    marginTop: 4,
  },
  pressed: {
    opacity: 0.8,
  },
});
