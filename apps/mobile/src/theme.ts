export type LayoutTier = 'compact' | 'medium' | 'expanded';

export const colors = {
  // Brand
  forestGreen: '#1B7A43',
  deepGreen: '#0F4C2A',
  lightGreenTint: '#E8F3EC',

  // Semantic aliases
  primary: '#0F4C2A',
  primaryButton: '#1B7A43',
  primaryLight: '#E8F3EC',
  primaryTint: '#E8F3EC',

  // Rank tiers (Beaver's Journey)
  tierSprout: '#8BC98F',
  tierSapling: '#4F9F5C',
  tierDamBuilder: '#C98A4A',
  tierWetlandKeeper: '#3E8E89',
  tierRiverGuardian: '#2E6FA7',
  tierOceanGuardian: '#143C6B',

  // Neutrals (v1.3: retired #8A8A8A in favor of Mid Slate Grey #5E6B64)
  charcoal: '#1F2A24',
  midSlateGrey: '#5E6B64',
  midGrey: '#5E6B64',
  offWhite: '#F7F7F5',
  white: '#FFFFFF',
  hairline: '#DCE3DE',
  border: '#DCE3DE',
  skeleton: '#E8EAE6',

  // Chessboard (v1.3 Section 9)
  boardDark: '#5B8E6D',
  boardLight: '#F3F5F2',
  boardSelected: '#BCE3C5',
  legalDot: 'rgba(27, 122, 67, 0.45)',

  // Text & surface aliases
  background: '#F7F7F5',
  card: '#FFFFFF',
  text: '#1F2A24',
  textMuted: '#5E6B64',

  // Semantic (v1.3 Section 3, verified >= 4.5:1 text-on-tint contrast; pending darkened to #945400 on #FFF6E5)
  success: '#1B7A43',
  successLight: '#E7F4EC',
  pending: '#945400',
  pendingLight: '#FFF6E5',
  warning: '#945400',
  warningLight: '#FFF6E5',
  error: '#C62828',
  danger: '#C62828',
  dangerLight: '#FDECEC',
  errorLight: '#FDECEC',
} as const;

export const tierColorMap: Record<
  number,
  { bg: string; fg: string; name: string; gradient: readonly [string, string] }
> = {
  1: { bg: colors.tierSprout, fg: colors.deepGreen, name: 'Sprout', gradient: ['#4FA374', '#8BC98F'] },
  2: { bg: colors.tierSapling, fg: colors.white, name: 'Sapling', gradient: ['#3A8A50', '#6DBB7A'] },
  3: { bg: colors.tierDamBuilder, fg: colors.white, name: 'Dam Builder', gradient: ['#B5742F', '#E0A86A'] },
  4: { bg: colors.tierWetlandKeeper, fg: colors.white, name: 'Wetland Keeper', gradient: ['#2F7C78', '#5FB3AE'] },
  5: { bg: colors.tierRiverGuardian, fg: colors.white, name: 'River Guardian', gradient: ['#235F94', '#5A9BD4'] },
  6: { bg: colors.tierOceanGuardian, fg: colors.white, name: 'Ocean Guardian', gradient: ['#0F2F57', '#2E5F9E'] },
};

export const fonts = {
  celebration: 'Baloo2_700Bold',
  heading: 'Poppins_600SemiBold',
  cardTitle: 'Poppins_500Medium',
  button: 'Poppins_600SemiBold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  caption: 'Inter_400Regular',
} as const;

export const typeScale = {
  celebration: { fontFamily: fonts.celebration, fontSize: 28, lineHeight: 34 },
  hero: { fontFamily: fonts.celebration, fontSize: 28, lineHeight: 34 },
  screenTitle: { fontFamily: fonts.heading, fontSize: 22, lineHeight: 28 },
  cardTitle: { fontFamily: fonts.cardTitle, fontSize: 17, lineHeight: 23 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  caption: { fontFamily: fonts.caption, fontSize: 12, lineHeight: 16, color: colors.midSlateGrey },
  button: { fontFamily: fonts.button, fontSize: 14, lineHeight: 18 },
} as const;

export function getTypeScale(tier: LayoutTier) {
  if (tier === 'compact') {
    return typeScale;
  }
  return {
    celebration: { fontFamily: fonts.celebration, fontSize: 38, lineHeight: 44 },
    hero: { fontFamily: fonts.celebration, fontSize: 38, lineHeight: 44 },
    screenTitle: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 34 },
    cardTitle: { fontFamily: fonts.cardTitle, fontSize: 20, lineHeight: 26 },
    body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24 },
    caption: { fontFamily: fonts.caption, fontSize: 13, lineHeight: 18, color: colors.midSlateGrey },
    button: { fontFamily: fonts.button, fontSize: 16, lineHeight: 20 },
  } as const;
}

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  screenMargin: 20,
  tabletScreenMargin: 28,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  card: 16,
  cardLg: 20,
  pill: 999,
} as const;

export const shadows = {
  card: {
    shadowColor: colors.charcoal,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
} as const;

export const layoutTokens = {
  compactBreakpoint: 600,
  expandedBreakpoint: 840,
  minPaneWidth: 320,
  maxContentWidth: 1200,
  tabBarHeight: 64,
  railPortraitWidth: 88,
  railLandscapeWidth: 104,
  minTargetCompact: 44,
  primaryTargetCompact: 48,
  minTargetTablet: 56,
  choiceTileTablet: 72,
} as const;

export const minTapTarget = 44;

export function getMinTapTarget(tier: LayoutTier): number {
  return tier === 'compact'
    ? layoutTokens.minTargetCompact
    : layoutTokens.minTargetTablet;
}

export function getScreenMargin(tier: LayoutTier): number {
  return tier === 'compact'
    ? spacing.screenMargin
    : spacing.tabletScreenMargin;
}
