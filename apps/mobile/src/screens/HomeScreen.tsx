import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AdaptiveScreen } from '../components/AdaptiveScreen';
import { BeaverAvatar } from '../components/BeaverAvatar';
import { PillButton } from '../components/PillButton';
import { RankHeroHeader } from '../components/RankHeroHeader';
import { EmptyState, ErrorState, SkeletonCard } from '../components/StateViews';
import { StatusChip } from '../components/StatusChip';
import { TwoPane } from '../components/TwoPane';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { colors, fonts, radii, shadows, spacing, typeScale } from '../theme';

interface LessonSummary {
  id: string;
  title: string;
  track: 'CHESS_TACTICS' | 'ECO_LITERACY';
  order: number;
  xpValue: number;
  completed: boolean;
}

interface DailyPuzzle {
  id: string;
  title: string;
  difficultyTier: number;
  boardPosition: string;
  xpValue: number;
  solved: boolean;
}

interface AnnouncementItem {
  id: string;
  title: string;
  excerpt: string;
  body: string;
  type: 'URGENT' | 'WORKSHOP' | 'EVENT' | 'OFFER' | 'NEWS';
  isPinned: boolean;
  publishAt: string;
  isRead: boolean;
}

interface EventSummary {
  id: string;
  title: string;
  date: string;
  venue: string;
  maxCapacity: number | null;
  currentRegistrations: number;
}

export function HomeScreen() {
  const { user, config, refreshProfile } = useAuth();
  const navigation = useNavigation<any>();
  const layout = useAdaptiveLayout();
  const [subTab, setSubTab] = useState<'today' | 'announcements'>('today');
  const [lessons, setLessons] = useState<LessonSummary[]>([]);
  const [dailyPuzzle, setDailyPuzzle] = useState<DailyPuzzle | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [nextEvent, setNextEvent] = useState<EventSummary | null>(null);
  const [selectedAnn, setSelectedAnn] = useState<AnnouncementItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    setError(false);
    try {
      const [lessonsRes, dailyRes, annRes, eventsRes] = await Promise.all([
        apiRequest<LessonSummary[]>('/lessons'),
        apiRequest<DailyPuzzle | null>('/puzzles/daily').catch(() => null),
        apiRequest<AnnouncementItem[]>('/announcements').catch(() => null),
        apiRequest<EventSummary[]>('/events').catch(() => null),
      ]);
      setLessons(lessonsRes.data);
      setDailyPuzzle(dailyRes?.data ?? null);
      if (annRes) {
        setAnnouncements(annRes.data);
        setUnreadCount(
          typeof annRes.meta?.unreadCount === 'number'
            ? annRes.meta.unreadCount
            : 0,
        );
      }
      setNextEvent(eventsRes?.data?.[0] ?? null);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshProfile(), loadData()]);
    setRefreshing(false);
  };

  const openAnnouncement = async (item: AnnouncementItem) => {
    setSelectedAnn(item);
    if (!item.isRead) {
      try {
        await apiRequest(`/announcements/${item.id}/read`, { method: 'POST' });
        setAnnouncements((prev) =>
          prev.map((a) => (a.id === item.id ? { ...a, isRead: true } : a)),
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // ignore
      }
    }
  };

  if (!user) return null;

  const urgentPinned = announcements.find(
    (a) => a.isPinned && a.type === 'URGENT',
  );
  const nextChess =
    lessons.find((l) => l.track === 'CHESS_TACTICS' && !l.completed) ??
    lessons.find((l) => l.track === 'CHESS_TACTICS');
  const nextEco =
    lessons.find((l) => l.track === 'ECO_LITERACY' && !l.completed) ??
    lessons.find((l) => l.track === 'ECO_LITERACY');

  const autoFreezeToday =
    user.lastAutoFreezeDate &&
    new Date(user.lastAutoFreezeDate).toDateString() ===
      new Date().toDateString();

  const leftPane = (
    <View style={{ gap: spacing.lg }}>
      <RankHeroHeader
        user={user}
        config={config}
        onPressProfile={() => navigation.navigate('Profile')}
        onPressJourney={() => navigation.navigate('BeaversJourney')}
      />

      {autoFreezeToday && (
        <View style={styles.freezeBanner}>
          <Ionicons name="shield-checkmark" size={18} color={colors.deepGreen} />
          <Text style={styles.freezeText}>
            A Streak Freeze protected your streak! Keep going today.
          </Text>
        </View>
      )}

      {layout.canTwoPane && (
        <View style={styles.companionCard}>
          <BeaverAvatar avatarId={user.avatarId} size={56} />
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Eco-Beaver Companion</Text>
            <Text style={styles.cardBody}>
              Solve a puzzle or log sachets to keep your Beaver&apos;s Journey climbing.
            </Text>
          </View>
        </View>
      )}
    </View>
  );

  const rightPane = (
    <View style={{ gap: spacing.lg }}>
      <View style={styles.segmented}>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: subTab === 'today' }}
          style={[styles.segBtn, subTab === 'today' && styles.segBtnActive]}
          onPress={() => setSubTab('today')}
        >
          <Text
            style={[styles.segText, subTab === 'today' && styles.segTextActive]}
          >
            Today
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: subTab === 'announcements' }}
          accessibilityLabel={
            unreadCount > 0
              ? `Announcements, ${unreadCount} unread`
              : 'Announcements'
          }
          style={[
            styles.segBtn,
            subTab === 'announcements' && styles.segBtnActive,
          ]}
          onPress={() => setSubTab('announcements')}
        >
          <View style={styles.annLabelRow}>
            <Text
              style={[
                styles.segText,
                subTab === 'announcements' && styles.segTextActive,
              ]}
            >
              Announcements
            </Text>
            {unreadCount > 0 && <View style={styles.unreadDot} />}
          </View>
        </Pressable>
      </View>

      {loading ? (
        <>
          <SkeletonCard height={90} />
          <SkeletonCard height={110} />
          <SkeletonCard height={90} />
        </>
      ) : error ? (
        <ErrorState onRetry={loadData} />
      ) : subTab === 'today' ? (
        <>
          {urgentPinned && (
            <Pressable
              style={styles.urgentCard}
              onPress={() => openAnnouncement(urgentPinned)}
            >
              <StatusChip label="Urgent" tone="pending" icon="megaphone" />
              <Text style={styles.cardTitle}>{urgentPinned.title}</Text>
              <Text style={styles.cardBody}>{urgentPinned.excerpt}</Text>
            </Pressable>
          )}

          {user.firstGoal === 'help_environment' && (
            <Pressable
              style={styles.ecoBanner}
              onPress={() => navigation.navigate('Record')}
            >
              <View style={styles.cardInfo}>
                <Text style={styles.ecoTitle}>Record your impact</Text>
                <Text style={styles.ecoSubtitle}>
                  Log pure-water sachets to earn Green Points (GP) + EP bonus
                </Text>
              </View>
              <View style={styles.ecoCta}>
                <Text style={styles.ecoCtaText}>EcoScan</Text>
              </View>
            </Pressable>
          )}

          {user.firstGoal === 'join_events' && nextEvent && (
            <Pressable
              style={styles.card}
              onPress={() => navigation.navigate('Activity')}
            >
              <View style={styles.cardRow}>
                <View style={styles.cardInfo}>
                  <Text style={styles.kicker}>
                    Upcoming Event
                    {nextEvent.maxCapacity
                      ? ` · ${Math.max(0, nextEvent.maxCapacity - nextEvent.currentRegistrations)} spots left`
                      : ''}
                  </Text>
                  <Text style={styles.cardTitle}>{nextEvent.title}</Text>
                  <Text style={styles.cardBody}>
                    {new Date(nextEvent.date).toDateString()} · {nextEvent.venue}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={colors.forestGreen}
                />
              </View>
            </Pressable>
          )}

          {nextChess && (
            <View style={styles.card}>
              <View style={styles.cardRow}>
                <View style={styles.cardInfo}>
                  <Text style={styles.kicker}>
                    Continue Learning · +{nextChess.xpValue} EP
                  </Text>
                  <Text style={styles.cardTitle}>{nextChess.title}</Text>
                </View>
                <PillButton
                  label={nextChess.completed ? 'Review' : 'Start'}
                  onPress={() =>
                    navigation.navigate('Lesson', { lessonId: nextChess.id })
                  }
                />
              </View>
            </View>
          )}

          {dailyPuzzle && (
            <Pressable
              style={styles.puzzleCard}
              onPress={() =>
                navigation.navigate('Puzzle', { puzzleId: dailyPuzzle.id })
              }
            >
              <View style={styles.puzzleTop}>
                <View style={styles.cardInfo}>
                  <Text style={styles.kicker}>
                    Daily Puzzle · +{dailyPuzzle.xpValue} EP
                  </Text>
                  <Text style={styles.cardTitle}>{dailyPuzzle.title}</Text>
                  <Text style={styles.playLink}>
                    Interactive 8×8 board · Play Now →
                  </Text>
                </View>
                <View style={styles.miniBoard}>
                  {[0, 1, 2, 3].map((r) => (
                    <View key={r} style={styles.miniRow}>
                      {[0, 1, 2, 3].map((c) => (
                        <View
                          key={c}
                          style={[
                            styles.miniCell,
                            {
                              backgroundColor:
                                (r + c) % 2 === 1
                                  ? colors.forestGreen
                                  : colors.lightGreenTint,
                            },
                          ]}
                        >
                          {r === 1 && c === 2 && (
                            <Text style={styles.miniPiece}>♞</Text>
                          )}
                          {r === 0 && c === 1 && (
                            <Text style={styles.miniPiece}>♚</Text>
                          )}
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              </View>
            </Pressable>
          )}

          {nextEco && (
            <View style={styles.card}>
              <View style={styles.cardRow}>
                <View style={styles.cardInfo}>
                  <Text style={styles.kicker}>
                    Eco-Literacy · +{nextEco.xpValue} EP
                  </Text>
                  <Text style={styles.cardTitle}>{nextEco.title}</Text>
                </View>
                <PillButton
                  label={nextEco.completed ? 'Review' : 'Start'}
                  variant="secondary"
                  onPress={() =>
                    navigation.navigate('Lesson', { lessonId: nextEco.id })
                  }
                />
              </View>
            </View>
          )}

          {user.firstGoal !== 'help_environment' && (
            <Pressable
              style={styles.ecoBanner}
              onPress={() => navigation.navigate('Record')}
            >
              <View style={styles.cardInfo}>
                <Text style={styles.ecoTitle}>Record your impact</Text>
                <Text style={styles.ecoSubtitle}>
                  Log pure-water sachets to earn Green Points (GP) + EP bonus
                </Text>
              </View>
              <View style={styles.ecoCta}>
                <Text style={styles.ecoCtaText}>EcoScan</Text>
              </View>
            </Pressable>
          )}

          {user.firstGoal !== 'join_events' && nextEvent && (
            <Pressable
              style={styles.card}
              onPress={() => navigation.navigate('Activity')}
            >
              <View style={styles.cardRow}>
                <View style={styles.cardInfo}>
                  <Text style={styles.kicker}>
                    Upcoming Event
                    {nextEvent.maxCapacity
                      ? ` · ${Math.max(0, nextEvent.maxCapacity - nextEvent.currentRegistrations)} spots left`
                      : ''}
                  </Text>
                  <Text style={styles.cardTitle}>{nextEvent.title}</Text>
                  <Text style={styles.cardBody}>
                    {new Date(nextEvent.date).toDateString()} · {nextEvent.venue}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={colors.forestGreen}
                />
              </View>
            </Pressable>
          )}
        </>
      ) : layout.canTwoPane && selectedAnn ? (
        <View style={styles.card}>
          <View style={styles.annHeader}>
            <StatusChip
              label={selectedAnn.type}
              tone={selectedAnn.type === 'URGENT' ? 'pending' : 'neutral'}
            />
            <Pressable
              onPress={() => setSelectedAnn(null)}
              style={{ minHeight: layout.minTarget, justifyContent: 'center' }}
            >
              <Text style={styles.playLink}>← Back to list</Text>
            </Pressable>
          </View>
          <Text style={styles.modalTitle}>{selectedAnn.title}</Text>
          <Text style={styles.cardBody}>{selectedAnn.body}</Text>
        </View>
      ) : (
        <View style={{ gap: spacing.md }}>
          {announcements.length === 0 ? (
            <EmptyState
              title="All caught up!"
              message="No announcements right now. Check back soon for events and workshops."
            />
          ) : (
            announcements.map((ann) => (
              <Pressable
                key={ann.id}
                style={[styles.card, !ann.isRead && styles.unreadCard]}
                onPress={() => openAnnouncement(ann)}
              >
                <View style={styles.annHeader}>
                  <StatusChip
                    label={ann.type}
                    tone={ann.type === 'URGENT' ? 'pending' : 'neutral'}
                  />
                  <Text style={styles.caption}>
                    {new Date(ann.publishAt).toLocaleDateString()}
                  </Text>
                </View>
                <Text style={styles.cardTitle}>{ann.title}</Text>
                <Text style={styles.cardBody}>{ann.excerpt}</Text>
              </Pressable>
            ))
          )}
        </View>
      )}

      <Modal
        visible={!layout.canTwoPane && selectedAnn !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedAnn(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <StatusChip label={selectedAnn?.type ?? 'NEWS'} tone="neutral" />
            <Text style={styles.modalTitle}>{selectedAnn?.title}</Text>
            <Text style={styles.cardBody}>{selectedAnn?.body}</Text>
            <PillButton label="Close" onPress={() => setSelectedAnn(null)} />
          </View>
        </View>
      </Modal>
    </View>
  );

  return (
    <AdaptiveScreen refreshing={refreshing} onRefresh={onRefresh}>
      <TwoPane ratio="44-56" left={leftPane} right={rightPane} />
    </AdaptiveScreen>
  );
}

const styles = StyleSheet.create({
  companionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.lightGreenTint,
    borderRadius: radii.card,
    padding: spacing.lg,
  },
  freezeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.lightGreenTint,
    padding: spacing.md,
    borderRadius: radii.md,
  },
  freezeText: {
    flex: 1,
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.deepGreen,
  },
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
  segText: { fontFamily: fonts.button, fontSize: 14, color: colors.midGrey },
  segTextActive: { color: colors.white },
  annLabelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.pending,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.lg,
    gap: spacing.xs,
    ...shadows.card,
  },
  unreadCard: { borderLeftWidth: 4, borderLeftColor: colors.forestGreen },
  urgentCard: {
    backgroundColor: colors.pendingLight,
    borderRadius: radii.card,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  cardInfo: { flex: 1, gap: 2 },
  kicker: { fontFamily: fonts.button, fontSize: 12, color: colors.forestGreen },
  cardTitle: { ...typeScale.cardTitle, color: colors.charcoal },
  cardBody: { ...typeScale.body, color: colors.midGrey },
  caption: { ...typeScale.caption },
  puzzleCard: {
    backgroundColor: colors.lightGreenTint,
    borderRadius: radii.card,
    padding: spacing.lg,
    ...shadows.card,
  },
  puzzleTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  playLink: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.deepGreen,
    marginTop: spacing.xs,
  },
  miniBoard: {
    borderRadius: radii.sm,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.forestGreen,
  },
  miniRow: { flexDirection: 'row' },
  miniCell: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPiece: { fontSize: 12 },
  ecoBanner: {
    backgroundColor: colors.forestGreen,
    borderRadius: radii.cardLg,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  ecoTitle: { ...typeScale.cardTitle, color: colors.white },
  ecoSubtitle: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.lightGreenTint,
  },
  ecoCta: {
    backgroundColor: colors.white,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.pill,
  },
  ecoCtaText: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.deepGreen,
  },
  annHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.cardLg,
    borderTopRightRadius: radii.cardLg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  modalTitle: { ...typeScale.screenTitle, color: colors.deepGreen },
});
