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

  // Neutrals
  charcoal: '#1F2A24',
  midGrey: '#8A8A8A',
  offWhite: '#F7F7F5',
  white: '#FFFFFF',
  border: '#E5E7EB',
  skeleton: '#E8EAE6',

  // Chessboard
  boardDark: '#5A8F69',
  boardLight: '#F3F4F0',
  boardSelected: '#BCE3C5',
  legalDot: 'rgba(27, 122, 67, 0.45)',

  // Text & surface aliases
  background: '#F7F7F5',
  card: '#FFFFFF',
  text: '#1F2A24',
  textMuted: '#8A8A8A',

  // Semantic
  success: '#2E8B57',
  successLight: '#E8F3EC',
  pending: '#C98A4A',
  pendingLight: '#FDF4E7',
  warning: '#C98A4A',
  warningLight: '#FDF4E7',
  error: '#B23A3A',
  danger: '#B23A3A',
  dangerLight: '#FBEAEA',
} as const;

export const tierColorMap: Record<number, { bg: string; fg: string; name: string }> = {
  1: { bg: colors.tierSprout, fg: colors.deepGreen, name: 'Sprout' },
  2: { bg: colors.tierSapling, fg: colors.white, name: 'Sapling' },
  3: { bg: colors.tierDamBuilder, fg: colors.white, name: 'Dam Builder' },
  4: { bg: colors.tierWetlandKeeper, fg: colors.white, name: 'Wetland Keeper' },
  5: { bg: colors.tierRiverGuardian, fg: colors.white, name: 'River Guardian' },
  6: { bg: colors.tierOceanGuardian, fg: colors.white, name: 'Ocean Guardian' },
};

export const fonts = {
  celebration: 'Baloo2_700Bold',
  heading: 'Poppins_600SemiBold',
  cardTitle: 'Poppins_500Medium',
  button: 'Poppins_600SemiBold',
  body: 'Inter_400Regular',
  caption: 'Inter_400Regular',
} as const;

export const typeScale = {
  celebration: { fontFamily: fonts.celebration, fontSize: 28, lineHeight: 34 },
  screenTitle: { fontFamily: fonts.heading, fontSize: 22, lineHeight: 28 },
  cardTitle: { fontFamily: fonts.cardTitle, fontSize: 17, lineHeight: 23 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  caption: { fontFamily: fonts.caption, fontSize: 12, lineHeight: 16, color: colors.midGrey },
  button: { fontFamily: fonts.button, fontSize: 14, lineHeight: 18 },
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  screenMargin: 20,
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

export const minTapTarget = 44;
