import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';

export const AVATAR_IDS = [
  'beaver_1',
  'beaver_2',
  'beaver_3',
  'beaver_4',
  'beaver_5',
  'beaver_6',
] as const;

const AVATAR_THEMES: Record<
  string,
  { bg: string; fur: string; accent: string }
> = {
  beaver_1: { bg: colors.lightGreenTint, fur: '#8B5A2B', accent: colors.forestGreen },
  beaver_2: { bg: '#E6F4F1', fur: '#7C4D25', accent: colors.tierWetlandKeeper },
  beaver_3: { bg: '#FDF4E7', fur: '#9A6332', accent: colors.tierDamBuilder },
  beaver_4: { bg: '#EBF3FA', fur: '#6E421E', accent: colors.tierRiverGuardian },
  beaver_5: { bg: '#EAF4EC', fur: '#A46E3E', accent: colors.tierSapling },
  beaver_6: { bg: '#E7EEF7', fur: '#5E3818', accent: colors.tierOceanGuardian },
};

interface BeaverAvatarProps {
  avatarId?: string | null;
  size?: number;
}

export function BeaverAvatar({ avatarId, size = 44 }: BeaverAvatarProps) {
  const theme = AVATAR_THEMES[avatarId ?? 'beaver_1'] ?? AVATAR_THEMES.beaver_1;

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: 'hidden',
        backgroundColor: theme.bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 64 64">
        {/* Ears */}
        <Circle cx="18" cy="18" r="7" fill={theme.fur} />
        <Circle cx="46" cy="18" r="7" fill={theme.fur} />
        <Circle cx="18" cy="18" r="3.5" fill="#D4A373" />
        <Circle cx="46" cy="18" r="3.5" fill="#D4A373" />
        {/* Head */}
        <Circle cx="32" cy="34" r="20" fill={theme.fur} />
        {/* Cheeks */}
        <Ellipse cx="32" cy="41" rx="13" ry="9" fill="#E6C39C" />
        {/* Eyes */}
        <Circle cx="24" cy="30" r="3.2" fill={colors.charcoal} />
        <Circle cx="40" cy="30" r="3.2" fill={colors.charcoal} />
        <Circle cx="25" cy="29" r="1.1" fill={colors.white} />
        <Circle cx="41" cy="29" r="1.1" fill={colors.white} />
        {/* Nose */}
        <Ellipse cx="32" cy="36" rx="4.5" ry="3" fill={colors.charcoal} />
        {/* Buck teeth */}
        <Rect x="29" y="40" width="2.7" height="5" rx="1" fill={colors.white} />
        <Rect x="32.3" y="40" width="2.7" height="5" rx="1" fill={colors.white} />
        {/* Scarf / bandana */}
        <Path
          d="M14 51 Q32 58 50 51 L54 64 L10 64 Z"
          fill={theme.accent}
        />
      </Svg>
    </View>
  );
}
