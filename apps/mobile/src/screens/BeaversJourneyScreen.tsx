import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { AdaptiveScreen } from '../components/AdaptiveScreen';
import { RankBadge } from '../components/RankBadge';
import { colors, fonts, radii, shadows, spacing, tierColorMap, typeScale } from '../theme';

const DEFAULT_TIERS = [
  { tier: 1, name: 'Sprout', minPoints: 0 },
  { tier: 2, name: 'Sapling', minPoints: 500 },
  { tier: 3, name: 'Dam Builder', minPoints: 1500 },
  { tier: 4, name: 'Wetland Keeper', minPoints: 3500 },
  { tier: 5, name: 'River Guardian', minPoints: 7000 },
  { tier: 6, name: 'Ocean Guardian', minPoints: 13000 },
];

export function BeaversJourneyScreen() {
  const { user, config } = useAuth();
  const currentTier = user?.rank?.tier ?? 1;
  const ep = user?.epLifetime ?? 0;
  const tiers = config?.tierThresholds ?? DEFAULT_TIERS;

  return (
    <AdaptiveScreen>
      <Text style={styles.title} accessibilityRole="header">Beaver&apos;s Journey</Text>
      <Text style={styles.subtitle}>
        Your lifetime Eco Points (EP): {ep.toLocaleString()} EP. Spending Green Points (GP) never lowers your rank.
      </Text>

      <View style={styles.list}>
        {tiers.map((t, idx) => {
          const next = tiers[idx + 1];
          const range = next
            ? `${t.minPoints.toLocaleString()} – ${(next.minPoints - 1).toLocaleString()} EP`
            : `${t.minPoints.toLocaleString()}+ EP`;
          const isCurrent = t.tier === currentTier;
          const reached = ep >= t.minPoints;
          const colorInfo = tierColorMap[t.tier] ?? tierColorMap[1];
          const remaining = Math.max(0, t.minPoints - ep);

          return (
            <View
              key={t.tier}
              style={[
                styles.tierCard,
                isCurrent && { borderColor: colorInfo.bg, borderWidth: 2 },
              ]}
            >
              <View style={styles.tierRow}>
                <RankBadge tier={t.tier} name={t.name} />
                <Text style={styles.range}>{range}</Text>
              </View>
              <Text style={styles.statusText}>
                {isCurrent
                  ? 'Current tier'
                  : reached
                    ? 'Unlocked ✓'
                    : `${remaining.toLocaleString()} EP to unlock`}
              </Text>
            </View>
          );
        })}
      </View>
    </AdaptiveScreen>
  );
}

const styles = StyleSheet.create({
  title: { ...typeScale.screenTitle, color: colors.deepGreen },
  subtitle: { ...typeScale.body, color: colors.midGrey },
  list: { gap: spacing.md },
  tierCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.lg,
    gap: spacing.xs,
    ...shadows.card,
  },
  tierRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  range: { fontFamily: fonts.button, fontSize: 13, color: colors.charcoal },
  statusText: { ...typeScale.caption },
});
