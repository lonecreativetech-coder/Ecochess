import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { apiRequest } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { PillButton } from '../components/PillButton';
import { ScreenContainer } from '../components/ScreenContainer';
import { StatusChip } from '../components/StatusChip';
import { colors, fonts, radii, shadows, spacing, typeScale } from '../theme';

interface PendingLog {
  id: string;
  bagCount: number;
  createdAt: string;
  user: { firstName: string | null; username: string | null };
}

interface RosterStudent {
  id: string;
  firstName: string | null;
  username: string | null;
  lifetimeGreenPoints: number;
  streakCount: number;
}

export function FacilitatorScreen() {
  const { signOut } = useAuth();
  const [tab, setTab] = useState<'queue' | 'roster' | 'preview'>('queue');
  const [queue, setQueue] = useState<PendingLog[]>([]);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [cohorts, setCohorts] = useState<Array<{ id: string; name: string }>>(
    [],
  );
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [dashRes, qRes] = await Promise.all([
        apiRequest<{
          cohorts: Array<{ id: string; name: string }>;
        }>('/facilitator/dashboard'),
        apiRequest<PendingLog[]>('/waste-logs?status=pending'),
      ]);
      setCohorts(dashRes.data.cohorts);
      setQueue(qRes.data);
      if (dashRes.data.cohorts[0]) {
        const rRes = await apiRequest<RosterStudent[]>(
          `/facilitator/cohorts/${dashRes.data.cohorts[0].id}/roster`,
        );
        setRoster(rRes.data);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleReview = async (
    id: string,
    decision: 'approved' | 'rejected',
  ) => {
    try {
      await apiRequest(`/waste-logs/${id}`, {
        method: 'PATCH',
        body: {
          decision,
          note: decision === 'rejected' ? 'Photo unclear, please retake' : undefined,
        },
      });
      await load();
    } catch {
      Alert.alert('Error', 'Could not update waste log.');
    }
  };

  return (
    <ScreenContainer
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
    >
      <View style={styles.topRow}>
        <Text style={styles.title}>Facilitator Dashboard</Text>
        <Pressable onPress={signOut}>
          <Text style={styles.signOut}>Sign out</Text>
        </Pressable>
      </View>

      <View style={styles.segmented}>
        {(['queue', 'roster', 'preview'] as const).map((t) => (
          <Pressable
            key={t}
            style={[styles.segBtn, tab === t && styles.segBtnActive]}
            onPress={() => setTab(t)}
          >
            <Text style={[styles.segText, tab === t && styles.segTextActive]}>
              {t === 'queue'
                ? `Review (${queue.length})`
                : t === 'roster'
                  ? 'Roster'
                  : 'Student View'}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'preview' && (
        <View style={styles.previewBanner}>
          <StatusChip label="Preview Mode — progress is not saved" tone="pending" />
          <Text style={styles.muted}>
            Read-only sandbox for lessons and puzzles.
          </Text>
        </View>
      )}

      {tab === 'queue' && (
        <View style={styles.list}>
          {queue.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.muted}>No pending EcoScan submissions.</Text>
            </View>
          ) : (
            queue.map((item) => (
              <View key={item.id} style={styles.card}>
                <Text style={styles.cardTitle}>
                  {item.user.firstName ?? 'Student'} (@{item.user.username ?? 'user'})
                </Text>
                <Text style={styles.muted}>{item.bagCount} sachet bags</Text>
                <View style={styles.actionRow}>
                  <View style={{ flex: 1 }}>
                    <PillButton
                      label="✓ Approve"
                      onPress={() => handleReview(item.id, 'approved')}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <PillButton
                      label="✗ Reject"
                      variant="danger"
                      onPress={() => handleReview(item.id, 'rejected')}
                    />
                  </View>
                </View>
              </View>
            ))
          )}
        </View>
      )}

      {tab === 'roster' && (
        <View style={styles.list}>
          <Text style={styles.caption}>
            Cohort: {cohorts[0]?.name ?? 'Assigned Cohort'}
          </Text>
          {roster.map((s) => (
            <View key={s.id} style={styles.card}>
              <Text style={styles.cardTitle}>
                {s.firstName ?? 'Student'} · @{s.username ?? 'user'}
              </Text>
              <Text style={styles.muted}>
                {s.lifetimeGreenPoints.toLocaleString()} EP · 🔥 {s.streakCount}
              </Text>
            </View>
          ))}
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: { ...typeScale.screenTitle, color: colors.deepGreen },
  signOut: { fontFamily: fonts.button, fontSize: 13, color: colors.error },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderRadius: radii.pill,
    padding: spacing.xs,
    ...shadows.card,
  },
  segBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: { backgroundColor: colors.forestGreen },
  segText: { fontFamily: fonts.button, fontSize: 13, color: colors.midGrey },
  segTextActive: { color: colors.white },
  previewBanner: {
    backgroundColor: colors.pendingLight,
    borderRadius: radii.card,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  list: { gap: spacing.md },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.lg,
    gap: spacing.sm,
    ...shadows.card,
  },
  cardTitle: { ...typeScale.cardTitle, color: colors.charcoal },
  muted: { ...typeScale.body, color: colors.midGrey },
  caption: { ...typeScale.caption },
  actionRow: { flexDirection: 'row', gap: spacing.sm },
});
