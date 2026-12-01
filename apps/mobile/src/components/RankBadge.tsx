import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fonts, radii, spacing, tierColorMap } from '../theme';

interface RankBadgeProps {
  tier: number;
  name?: string;
  onPress?: () => void;
}

export function RankBadge({ tier, name, onPress }: RankBadgeProps) {
  const info = tierColorMap[tier] ?? tierColorMap[1];
  const label = name ?? info.name;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={[styles.badge, { backgroundColor: info.bg }]}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`Beaver's Journey tier: ${label}`}
    >
      <Ionicons name="shield-checkmark" size={14} color={info.fg} />
      <Text style={[styles.text, { color: info.fg }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.pill,
    alignSelf: 'flex-start',
  },
  text: {
    fontFamily: fonts.button,
    fontSize: 12,
  },
});
