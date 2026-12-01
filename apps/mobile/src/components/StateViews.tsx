import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radii, shadows, spacing, typeScale } from '../theme';
import { BeaverAvatar } from './BeaverAvatar';
import { PillButton } from './PillButton';

export function SkeletonCard({ height = 92 }: { height?: number }) {
  return <View style={[styles.skeleton, { height }]} />;
}

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.stateCard}>
      <BeaverAvatar avatarId="beaver_1" size={64} />
      <Text style={styles.stateTitle}>{title}</Text>
      <Text style={styles.stateMsg}>{message}</Text>
      {actionLabel && onAction && (
        <PillButton label={actionLabel} onPress={onAction} />
      )}
    </View>
  );
}

export function ErrorState({
  message = 'Could not load data. Check your connection and try again.',
  onRetry,
}: {
  message?: string;
  onRetry: () => void;
}) {
  return (
    <View style={styles.stateCard}>
      <BeaverAvatar avatarId="beaver_3" size={56} />
      <Text style={styles.stateTitle}>Something went wrong</Text>
      <Text style={styles.stateMsg}>{message}</Text>
      <PillButton label="Try Again" variant="secondary" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  skeleton: {
    backgroundColor: colors.skeleton,
    borderRadius: radii.card,
    width: '100%',
  },
  stateCard: {
    backgroundColor: colors.white,
    borderRadius: radii.cardLg,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
    ...shadows.card,
  },
  stateTitle: {
    ...typeScale.cardTitle,
    color: colors.deepGreen,
    textAlign: 'center',
  },
  stateMsg: {
    ...typeScale.body,
    color: colors.midGrey,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
});
