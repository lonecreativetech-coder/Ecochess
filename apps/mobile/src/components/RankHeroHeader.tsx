import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import type { AppConfigData, UserProfile } from '../auth/AuthContext';
import { useMotionBudget } from '../hooks/useMotionBudget';
import { colors, fonts, radii, spacing, tierColorMap } from '../theme';
import { RANK_RIPPLE_DURATION_MS } from '../utils/motionPresets';
import { BeaverAvatar } from './BeaverAvatar';
import { ProgressBar } from './ProgressBar';

const TIER_GRADIENTS: Record<number, [string, string]> = {
  1: ['#1B7A43', '#8BC98F'],
  2: ['#0F4C2A', '#4F9F5C'],
  3: ['#7C4D1B', '#C98A4A'],
  4: ['#1F5753', '#3E8E89'],
  5: ['#194266', '#2E6FA7'],
  6: ['#0B2442', '#143C6B'],
};

interface RankHeroHeaderProps {
  user: UserProfile;
  config?: AppConfigData | null;
  onPressProfile: () => void;
  onPressJourney: () => void;
}

export function RankHeroHeader({
  user,
  config,
  onPressProfile,
  onPressJourney,
}: RankHeroHeaderProps) {
  const tier = user.rank?.tier ?? 1;
  const tierInfo = tierColorMap[tier] ?? tierColorMap[1];
  const [startColor, endColor] = tierInfo.gradient;
  const { reduceMotion } = useMotionBudget();
  const prevTierRef = useRef(tier);
  const rippleScale = useSharedValue(0.3);
  const rippleOpacity = useSharedValue(0);

  useEffect(() => {
    if (tier > prevTierRef.current && !reduceMotion) {
      rippleScale.value = 0.3;
      rippleOpacity.value = 0.35;
      rippleScale.value = withTiming(2.4, { duration: RANK_RIPPLE_DURATION_MS });
      rippleOpacity.value = withTiming(0, { duration: RANK_RIPPLE_DURATION_MS });
    }
    prevTierRef.current = tier;
  }, [tier, reduceMotion, rippleScale, rippleOpacity]);

  const rippleStyle = useAnimatedStyle(() => ({
    opacity: rippleOpacity.value,
    transform: [{ scale: rippleScale.value }],
  }));

  const thresholds = config?.tierThresholds;
  const currentStep = thresholds?.find((t) => t.tier === tier);
  const currentMin =
    currentStep?.minPoints ??
    (tier === 1
      ? 0
      : tier === 2
        ? 500
        : tier === 3
          ? 1500
          : tier === 4
            ? 3500
            : tier === 5
              ? 7000
              : 13000);
  const nextStep = thresholds?.find((t) => t.tier === tier + 1);
  const nextMin = nextStep?.minPoints ?? user.rank?.nextTier?.minPoints ?? null;
  const ep = user.epLifetime ?? user.lifetimeGreenPoints ?? 0;
  const progress =
    nextMin !== null && nextMin > currentMin
      ? Math.max(0, Math.min(1, (ep - currentMin) / (nextMin - currentMin)))
      : 1;
  const epNeeded = nextMin !== null ? Math.max(0, nextMin - ep) : 0;

  return (
    <View style={styles.wrapper}>
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient id="heroGrad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={startColor} stopOpacity="1" />
            <Stop offset="1" stopColor={endColor} stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#heroGrad)" />
        {/* Subtle checkerboard motif */}
        <Rect x="12" y="12" width="22" height="22" fill="#FFFFFF" opacity="0.06" />
        <Rect x="56" y="12" width="22" height="22" fill="#FFFFFF" opacity="0.06" />
        <Rect x="34" y="34" width="22" height="22" fill="#FFFFFF" opacity="0.06" />
        <Rect x="78" y="34" width="22" height="22" fill="#FFFFFF" opacity="0.06" />
        {/* Contrast scrim for lighter Tier 1 / Tier 3 gradients */}
        {(tier === 1 || tier === 3) && (
          <Rect x="0" y="0" width="100%" height="100%" fill="#0F2A1A" opacity="0.22" />
        )}
      </Svg>

      <View style={styles.topRow}>
        <View style={styles.greetingCol}>
          <Text style={styles.welcome}>
            Welcome back, {user.firstName ?? user.name ?? 'Student'}
          </Text>
          <Pressable
            onPress={onPressJourney}
            style={styles.journeyPill}
            accessibilityRole="button"
            accessibilityLabel={`Beaver's Journey, current rank ${user.rank?.name ?? tierInfo.name}`}
          >
            <Ionicons name="shield-checkmark" size={14} color={colors.white} />
            <Text style={styles.journeyText}>
              Beaver&apos;s Journey · {user.rank?.name ?? tierInfo.name}
            </Text>
            <Ionicons name="chevron-forward" size={14} color={colors.white} />
          </Pressable>
        </View>

        <Pressable
          onPress={onPressProfile}
          style={styles.profileBtn}
          accessibilityRole="button"
          accessibilityLabel="Open Profile"
        >
          <BeaverAvatar avatarId={user.avatarId} size={42} />
          {user.username && (
            <Text style={styles.usernameTag}>@{user.username}</Text>
          )}
        </Pressable>
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metricBox}>
          <Text style={styles.metricLabel}>Eco Points (EP)</Text>
          <Text style={styles.metricValue}>{ep.toLocaleString()} EP</Text>
        </View>
        <View style={styles.metricBoxRight}>
          <Text style={styles.metricLabel}>Green Points (GP) · Streak</Text>
          <Text style={styles.metricValue}>
            {(user.gpBalance ?? 0).toLocaleString()} GP · 🔥{user.streakCount}
          </Text>
        </View>
      </View>

      <View style={styles.progressWrap}>
        <ProgressBar
          progress={progress}
          color={colors.white}
          trackColor="rgba(255,255,255,0.28)"
          height={8}
          reduceMotion={reduceMotion}
        />
        <Text style={styles.progressCaption}>
          {nextMin !== null
            ? `${Math.round(progress * 100)}% to ${user.rank.nextTier?.name} · ${epNeeded.toLocaleString()} EP needed`
            : 'Top tier reached — Ocean Guardian!'}
        </Text>
      </View>
      <Animated.View pointerEvents="none" style={[styles.rippleRing, rippleStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: radii.cardLg,
    padding: spacing.lg,
    overflow: 'hidden',
    gap: spacing.md,
  },
  rippleRing: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(255,255,255,0.45)',
    alignSelf: 'center',
    top: 20,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  greetingCol: {
    flex: 1,
    gap: spacing.xs,
  },
  welcome: {
    fontFamily: fonts.heading,
    fontSize: 20,
    color: colors.white,
  },
  journeyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.pill,
    alignSelf: 'flex-start',
  },
  journeyText: {
    fontFamily: fonts.button,
    fontSize: 12,
    color: colors.white,
  },
  profileBtn: {
    alignItems: 'center',
    gap: 2,
  },
  usernameTag: {
    fontFamily: fonts.button,
    fontSize: 11,
    color: colors.white,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  metricBox: {
    gap: 2,
  },
  metricBoxRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  metricLabel: {
    fontFamily: fonts.body,
    fontSize: 11,
    color: 'rgba(255,255,255,0.85)',
  },
  metricValue: {
    fontFamily: fonts.celebration,
    fontSize: 22,
    color: colors.white,
  },
  progressWrap: {
    gap: spacing.xs,
  },
  progressCaption: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: 'rgba(255,255,255,0.9)',
  },
});
