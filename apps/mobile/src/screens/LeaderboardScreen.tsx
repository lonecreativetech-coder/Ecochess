import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { apiRequest } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AdaptiveScreen } from '../components/AdaptiveScreen';
import { BeaverAvatar } from '../components/BeaverAvatar';
import { RankBadge } from '../components/RankBadge';
import { EmptyState, ErrorState, SkeletonCard } from '../components/StateViews';
import { TwoPane } from '../components/TwoPane';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { colors, fonts, radii, shadows, spacing, typeScale } from '../theme';

interface LeaderboardRow {
  id: string;
  entityId: string;
  entityName: string;
  avatarId: string | null;
  xpTotal: number;
  averageEp: number;
  activeStudentCount: number;
  rank: number;
}

export function LeaderboardScreen() {
  const { user, config } = useAuth();
  const navigation = useNavigation<any>();
  const layout = useAdaptiveLayout();
  const [scope, setScope] = useState<'individual' | 'school'>('individual');
  const [period, setPeriod] = useState<'monthly' | 'all_time'>('monthly');
  const [items, setItems] = useState<LeaderboardRow[]>([]);
  const [myRank, setMyRank] = useState<LeaderboardRow | null>(null);
  const [mySchool, setMySchool] = useState<LeaderboardRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      const [listRes, meRes] = await Promise.all([
        apiRequest<{ items: LeaderboardRow[]; updatedAt: string | null }>(
          `/leaderboard?scope=${scope}&period=${period}`,
        ),
        apiRequest<{
          individual: LeaderboardRow | null;
          school: LeaderboardRow | null;
        }>(`/leaderboard/me?period=${period}`),
      ]);
      setItems(listRes.data.items);
      setMyRank(meRes.data.individual);
      setMySchool(meRes.data.school);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [scope, period]);

  useEffect(() => {
    load();
  }, [load]);

  const userInList = items.some((row) => row.entityId === user?.id);
  const tiers = config?.tierThresholds ?? [];
  const epLeft =
    user?.rank?.nextTier
      ? Math.max(0, user.rank.nextTier.minPoints - user.epLifetime)
      : 0;

  const leaderboardPane = (
    <View style={{ gap: spacing.lg }}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Ranks</Text>
        <Pressable
          style={styles.tiersBtn}
          onPress={() => navigation.navigate('BeaversJourney')}
        >
          <Text style={styles.tiersText}>6 Tiers ›</Text>
        </Pressable>
      </View>

      <View style={styles.toggleRow}>
        <Pressable
          style={[
            styles.toggleBtn,
            scope === 'individual' && styles.toggleBtnActive,
          ]}
          onPress={() => setScope('individual')}
        >
          <Text
            style={[
              styles.toggleText,
              scope === 'individual' && styles.toggleTextActive,
            ]}
          >
            Individual
          </Text>
        </Pressable>
        <Pressable
          style={[
            styles.toggleBtn,
            scope === 'school' && styles.toggleBtnActive,
          ]}
          onPress={() => setScope('school')}
        >
          <Text
            style={[
              styles.toggleText,
              scope === 'school' && styles.toggleTextActive,
            ]}
          >
            School
          </Text>
        </Pressable>
      </View>

      <View style={styles.periodRow}>
        <Pressable
          style={[
            styles.periodPill,
            period === 'monthly' && styles.periodPillActive,
          ]}
          onPress={() => setPeriod('monthly')}
        >
          <Text
            style={[
              styles.periodText,
              period === 'monthly' && styles.periodTextActive,
            ]}
          >
            This Month
          </Text>
        </Pressable>
        <Pressable
          style={[
            styles.periodPill,
            period === 'all_time' && styles.periodPillActive,
          ]}
          onPress={() => setPeriod('all_time')}
        >
          <Text
            style={[
              styles.periodText,
              period === 'all_time' && styles.periodTextActive,
            ]}
          >
            All-Time
          </Text>
        </Pressable>
      </View>

      {loading ? (
        <>
          <SkeletonCard height={64} />
          <SkeletonCard height={64} />
          <SkeletonCard height={64} />
        </>
      ) : error ? (
        <ErrorState onRetry={load} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No rankings yet"
          message={
            scope === 'school'
              ? 'Schools appear once they reach the minimum active student threshold.'
              : 'Complete a lesson or puzzle to appear on the leaderboard!'
          }
        />
      ) : (
        <View style={styles.listCard}>
          {items.map((row) => {
            const isMe = scope === 'individual' && row.entityId === user?.id;
            return (
              <View
                key={row.id}
                style={[styles.row, isMe && styles.rowHighlight]}
              >
                <Text style={[styles.rankCol, isMe && styles.textHighlight]}>
                  #{row.rank}
                </Text>
                {scope === 'individual' && (
                  <BeaverAvatar avatarId={row.avatarId} size={32} />
                )}
                <View style={styles.nameCol}>
                  <Text
                    style={[styles.nameText, isMe && styles.textHighlight]}
                  >
                    {row.entityName} {isMe ? '(You)' : ''}
                  </Text>
                  {scope === 'school' && (
                    <Text style={styles.activeSub}>
                      {row.activeStudentCount} active students
                    </Text>
                  )}
                </View>
                <Text style={[styles.xpCol, isMe && styles.textHighlight]}>
                  {scope === 'school'
                    ? `${row.averageEp.toLocaleString()} avg EP`
                    : `${row.xpTotal.toLocaleString()} EP`}
                </Text>
              </View>
            );
          })}

          {scope === 'individual' && !userInList && myRank && (
            <View style={[styles.row, styles.rowHighlight, { marginTop: 8 }]}>
              <Text style={[styles.rankCol, styles.textHighlight]}>
                #{myRank.rank}
              </Text>
              <BeaverAvatar avatarId={myRank.avatarId} size={32} />
              <View style={styles.nameCol}>
                <Text style={[styles.nameText, styles.textHighlight]}>
                  {myRank.entityName} (You)
                </Text>
              </View>
              <Text style={[styles.xpCol, styles.textHighlight]}>
                {myRank.xpTotal.toLocaleString()} EP
              </Text>
            </View>
          )}
        </View>
      )}

      {mySchool && (
        <View style={styles.schoolCard}>
          <Text style={styles.schoolTitle}>
            Your school: {mySchool.entityName}
          </Text>
          <Text style={styles.schoolSub}>
            Ranked #{mySchool.rank} · {mySchool.averageEp.toLocaleString()} avg EP ({mySchool.activeStudentCount} active)
          </Text>
        </View>
      )}
    </View>
  );

  const journeyPane = layout.canTwoPane ? (
    <View style={styles.listCard}>
      <Text style={styles.journeyHeading}>Beaver&apos;s Journey</Text>
      {user?.rank?.nextTier && (
        <Text style={styles.journeySub}>
          {epLeft.toLocaleString()} EP to {user.rank.nextTier.name}
        </Text>
      )}
      {tiers.map((t) => {
        const isCurrent = user?.rank?.tier === t.tier;
        return (
          <View
            key={t.tier}
            style={[styles.tierRow, isCurrent && styles.tierRowCurrent]}
          >
            <RankBadge tier={t.tier} name={t.name} />
            <Text style={styles.tierMin}>{t.minPoints.toLocaleString()} EP</Text>
          </View>
        );
      })}
    </View>
  ) : null;

  return (
    <AdaptiveScreen
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
    >
      <TwoPane ratio="56-44" left={leaderboardPane} right={journeyPane} />
    </AdaptiveScreen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  journeyHeading: {
    ...typeScale.cardTitle,
    color: colors.deepGreen,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  journeySub: {
    ...typeScale.caption,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  tierRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
  },
  tierRowCurrent: {
    backgroundColor: colors.lightGreenTint,
  },
  tierMin: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.midSlateGrey,
  },
  title: { ...typeScale.screenTitle, color: colors.deepGreen },
  tiersBtn: {
    backgroundColor: colors.lightGreenTint,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.pill,
  },
  tiersText: { fontFamily: fonts.button, fontSize: 13, color: colors.deepGreen },
  toggleRow: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderRadius: radii.pill,
    padding: spacing.xs,
    ...shadows.card,
  },
  toggleBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleBtnActive: { backgroundColor: colors.forestGreen },
  toggleText: { fontFamily: fonts.button, fontSize: 14, color: colors.midGrey },
  toggleTextActive: { color: colors.white },
  periodRow: { flexDirection: 'row', gap: spacing.sm },
  periodPill: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  periodPillActive: {
    backgroundColor: colors.deepGreen,
    borderColor: colors.deepGreen,
  },
  periodText: { fontFamily: fonts.button, fontSize: 12, color: colors.charcoal },
  periodTextActive: { color: colors.white },
  listCard: {
    backgroundColor: colors.white,
    borderRadius: radii.cardLg,
    padding: spacing.md,
    gap: spacing.xs,
    ...shadows.card,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
  },
  rowHighlight: { backgroundColor: colors.forestGreen },
  rankCol: {
    width: 38,
    fontFamily: fonts.button,
    fontSize: 14,
    color: colors.charcoal,
  },
  nameCol: { flex: 1 },
  nameText: { fontFamily: fonts.button, fontSize: 14, color: colors.charcoal },
  activeSub: { ...typeScale.caption },
  xpCol: { fontFamily: fonts.button, fontSize: 14, color: colors.charcoal },
  textHighlight: { color: colors.white },
  schoolCard: {
    backgroundColor: colors.lightGreenTint,
    borderRadius: radii.card,
    padding: spacing.lg,
  },
  schoolTitle: { ...typeScale.cardTitle, color: colors.deepGreen },
  schoolSub: { ...typeScale.body, color: colors.charcoal, marginTop: 2 },
});
