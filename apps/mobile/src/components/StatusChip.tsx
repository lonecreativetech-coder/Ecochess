import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts, radii, spacing } from '../theme';

type ChipTone = 'success' | 'pending' | 'error' | 'neutral';

interface StatusChipProps {
  label: string;
  tone?: ChipTone;
  icon?: keyof typeof Ionicons.glyphMap;
}

const TONE_MAP: Record<
  ChipTone,
  { bg: string; fg: string; defaultIcon: keyof typeof Ionicons.glyphMap }
> = {
  success: {
    bg: colors.successLight,
    fg: colors.success,
    defaultIcon: 'checkmark-circle',
  },
  pending: {
    bg: colors.pendingLight,
    fg: colors.pending,
    defaultIcon: 'time',
  },
  error: {
    bg: colors.dangerLight,
    fg: colors.error,
    defaultIcon: 'close-circle',
  },
  neutral: {
    bg: colors.offWhite,
    fg: colors.charcoal,
    defaultIcon: 'information-circle',
  },
};

export function StatusChip({ label, tone = 'neutral', icon }: StatusChipProps) {
  const cfg = TONE_MAP[tone];
  return (
    <View style={[styles.chip, { backgroundColor: cfg.bg }]}>
      <Ionicons name={icon ?? cfg.defaultIcon} size={14} color={cfg.fg} />
      <Text style={[styles.text, { color: cfg.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    alignSelf: 'flex-start',
  },
  text: {
    fontFamily: fonts.button,
    fontSize: 12,
  },
});
