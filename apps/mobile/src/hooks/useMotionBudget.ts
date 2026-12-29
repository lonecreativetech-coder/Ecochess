import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { useAuth } from '../auth/AuthContext';

export type MotionBudgetLevel = 'full' | 'reduced' | 'off';
export type FunLevel = 'playful' | 'calm';

export interface MotionBudget {
  budget: MotionBudgetLevel;
  reduceMotion: boolean;
  funLevel: FunLevel;
  maxConfetti: number;
  maxConcurrentAnimations: number;
}

const THREE_GB_BYTES = 3 * 1024 * 1024 * 1024;

function defaultFunLevelForAgeBand(ageBand?: string | null): FunLevel {
  if (
    ageBand === '15_17' ||
    ageBand === '18_PLUS' ||
    ageBand === '15-17' ||
    ageBand === '18+'
  ) {
    return 'calm';
  }
  return 'playful';
}

function detectLowRam(): boolean {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
    const devMem = (navigator as { deviceMemory?: number }).deviceMemory;
    if (typeof devMem === 'number' && devMem > 0 && devMem < 3) {
      return true;
    }
  }
  return false;
}

/**
 * Computes the v1.3 motion budget ('full' | 'reduced' | 'off') from OS Reduce Motion,
 * user preference, Fun level (defaulted from age band), and low-RAM device detection.
 */
export function useMotionBudget(overrideFunLevel?: FunLevel): MotionBudget {
  const { user } = useAuth();
  const [osReduceMotion, setOsReduceMotion] = useState(false);
  const [isLowRam, setIsLowRam] = useState(detectLowRam);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setOsReduceMotion(enabled);
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => setOsReduceMotion(enabled),
    );

    // Optional expo-device RAM check on native if installed
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Device = require('expo-device') as { totalMemory?: number | null };
      if (
        typeof Device?.totalMemory === 'number' &&
        Device.totalMemory > 0 &&
        Device.totalMemory < THREE_GB_BYTES
      ) {
        setIsLowRam(true);
      }
    } catch {
      // expo-device not installed; fall back to navigator.deviceMemory on web
    }

    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  return useMemo(() => {
    const userFunLevel = (user as { funLevel?: FunLevel } | null)?.funLevel;
    const funLevel: FunLevel =
      overrideFunLevel ?? userFunLevel ?? defaultFunLevelForAgeBand(user?.ageBand);

    const reduceMotion = osReduceMotion || user?.reduceMotion === true;

    if (reduceMotion) {
      return {
        budget: 'off',
        reduceMotion: true,
        funLevel,
        maxConfetti: 0,
        maxConcurrentAnimations: 0,
      };
    }

    if (funLevel === 'calm' || isLowRam) {
      return {
        budget: 'reduced',
        reduceMotion: false,
        funLevel,
        maxConfetti: 0,
        maxConcurrentAnimations: 3,
      };
    }

    return {
      budget: 'full',
      reduceMotion: false,
      funLevel,
      maxConfetti: 20,
      maxConcurrentAnimations: 6,
    };
  }, [osReduceMotion, isLowRam, user, overrideFunLevel]);
}
