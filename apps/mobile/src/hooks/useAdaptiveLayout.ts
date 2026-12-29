import { useEffect, useMemo, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import {
  getMinTapTarget,
  getScreenMargin,
  getTypeScale,
  layoutTokens,
  spacing,
  type LayoutTier,
} from '../theme';

export interface AdaptiveLayout {
  width: number;
  height: number;
  tier: LayoutTier;
  isCompact: boolean;
  isMedium: boolean;
  isExpanded: boolean;
  isTablet: boolean;
  isLandscape: boolean;
  railWidth: number;
  contentWidth: number;
  maxContentWidth: number;
  screenMargin: number;
  minTarget: number;
  primaryTarget: number;
  choiceTileHeight: number;
  canTwoPane: boolean;
  typeScale: ReturnType<typeof getTypeScale>;
}

/**
 * Reads live window dimensions and computes the v1.3 adaptive tier, rail width,
 * minimum tap targets, typography scale, and whether two >=320dp panes fit side by side.
 */
export function useAdaptiveLayout(paneGap: number = spacing.xl): AdaptiveLayout {
  const nativeDims = useWindowDimensions();
  const [webDims, setWebDims] = useState(() =>
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: nativeDims.width, height: nativeDims.height },
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const sync = () => {
      setWebDims({ width: window.innerWidth, height: window.innerHeight });
    };
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  const width = Platform.OS === 'web' ? webDims.width : nativeDims.width;
  const height = Platform.OS === 'web' ? webDims.height : nativeDims.height;

  return useMemo(() => {
    const tier: LayoutTier =
      width < layoutTokens.compactBreakpoint
        ? 'compact'
        : width < layoutTokens.expandedBreakpoint
          ? 'medium'
          : 'expanded';

    const isCompact = tier === 'compact';
    const isMedium = tier === 'medium';
    const isExpanded = tier === 'expanded';
    const isTablet = !isCompact;
    const isLandscape = width > height;

    const railWidth = isCompact
      ? 0
      : isExpanded || isLandscape
        ? layoutTokens.railLandscapeWidth
        : layoutTokens.railPortraitWidth;

    const contentWidth = Math.max(0, width - railWidth);
    const screenMargin = getScreenMargin(tier);
    const usableWidth = Math.min(contentWidth, layoutTokens.maxContentWidth) - screenMargin * 2;
    const narrowestPane = (usableWidth - paneGap) * 0.44;
    const canTwoPane = isTablet && narrowestPane >= layoutTokens.minPaneWidth;

    return {
      width,
      height,
      tier,
      isCompact,
      isMedium,
      isExpanded,
      isTablet,
      isLandscape,
      railWidth,
      contentWidth,
      maxContentWidth: layoutTokens.maxContentWidth,
      screenMargin,
      minTarget: getMinTapTarget(tier),
      primaryTarget: isCompact
        ? layoutTokens.primaryTargetCompact
        : layoutTokens.minTargetTablet,
      choiceTileHeight: isCompact
        ? layoutTokens.primaryTargetCompact
        : layoutTokens.choiceTileTablet,
      canTwoPane,
      typeScale: getTypeScale(tier),
    };
  }, [width, height, paneGap]);
}
