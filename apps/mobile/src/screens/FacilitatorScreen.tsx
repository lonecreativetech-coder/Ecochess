import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { apiRequest, ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AdaptiveScreen } from '../components/AdaptiveScreen';
import { PillButton } from '../components/PillButton';
import { StatusChip } from '../components/StatusChip';
import { TwoPane } from '../components/TwoPane';
import { WastePhoto } from '../components/WastePhoto';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { colors, fonts, radii, shadows, spacing, typeScale } from '../theme';

const REJECT_REASONS = [
  { code: 'PHOTO_UNCLEAR', label: 'Photo unclear' },
  { code: 'COUNT_MISMATCH', label: "Count doesn't match" },
  { code: 'NOT_SACHETS', label: 'Not sachets' },
  { code: 'OTHER', label: 'Other' },
] as const;

interface PendingLog {
  id: string;
  bagCount: number;
  photoRef: string;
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

interface UpcomingEventSummary {
  id: string;
  title: string;
  type: string;
  date: string;
  venue: string;
}

interface EventAttendee {
  id: string;
  userId: string;
  status: 'REGISTERED' | 'ATTENDED';
  user: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    username: string | null;
  };
}

interface JoinCodeItem {
  id: string;
  code: string;
  type: 'SINGLE_USE' | 'MULTI_USE';
  currentUses: number;
  maxUses: number | null;
  expiresAt: string;
}

interface PreviewLesson {
  id: string;
  title: string;
  track: string;
  xpValue: number;
}

interface PreviewPuzzle {
  id: string;
  title: string;
  difficultyTier: number;
  xpValue: number;
}

export function FacilitatorScreen() {
  const { signOut } = useAuth();
  const layout = useAdaptiveLayout();
  const [tab, setTab] = useState<'queue' | 'roster' | 'events' | 'preview'>('queue');
  const [queue, setQueue] = useState<PendingLog[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rejectCode, setRejectCode] = useState<string>('PHOTO_UNCLEAR');
  const [rejectNote, setRejectNote] = useState('');
  const [compactRejectTarget, setCompactRejectTarget] =
    useState<PendingLog | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [cohorts, setCohorts] = useState<Array<{ id: string; name: string }>>(
    [],
  );
  const [stats, setStats] = useState({
    studentCount: 0,
    pendingWasteLogs: 0,
    upcomingEventCount: 0,
  });
  const [upcomingEvents, setUpcomingEvents] = useState<UpcomingEventSummary[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [attendees, setAttendees] = useState<EventAttendee[]>([]);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);
  const [joinCodes, setJoinCodes] = useState<JoinCodeItem[]>([]);
  const [cohortProgress, setCohortProgress] = useState<{
    lessonsCompleted?: number;
    puzzlesSolved?: number;
    totalBagsApproved?: number;
  } | null>(null);
  const [previewLessons, setPreviewLessons] = useState<PreviewLesson[]>([]);
  const [previewPuzzles, setPreviewPuzzles] = useState<PreviewPuzzle[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [sectionError, setSectionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSectionError(null);
      const [dashRes, qRes] = await Promise.all([
        apiRequest<{
          cohorts: Array<{ id: string; name: string }>;
          studentCount?: number;
          pendingWasteLogs?: number;
          upcomingEvents?: UpcomingEventSummary[];
        }>('/facilitator/dashboard'),
        apiRequest<PendingLog[]>('/waste-logs?status=pending'),
      ]);
      const cohortList = dashRes.data.cohorts ?? [];
      setCohorts(cohortList);
      setQueue(qRes.data);
      const events = dashRes.data.upcomingEvents ?? [];
      setUpcomingEvents(events);
      setStats({
        studentCount: dashRes.data.studentCount ?? 0,
        pendingWasteLogs: dashRes.data.pendingWasteLogs ?? qRes.data.length,
        upcomingEventCount: events.length,
      });

      const primaryCohort = cohortList[0];
      if (primaryCohort) {
        const [rRes, cRes, pRes] = await Promise.all([
          apiRequest<RosterStudent[]>(
            `/facilitator/cohorts/${primaryCohort.id}/roster`,
          ),
          apiRequest<JoinCodeItem[]>('/facilitator/join-codes').catch(() => null),
          apiRequest<{
            lessonsCompleted?: number;
            puzzlesSolved?: number;
            totalBagsApproved?: number;
          }>(`/facilitator/cohorts/${primaryCohort.id}/progress`).catch(
            () => null,
          ),
        ]);
        setRoster(rRes.data);
        if (cRes) setJoinCodes(cRes.data);
        if (pRes) setCohortProgress(pRes.data);
      }
    } catch (err) {
      setSectionError(
        err instanceof ApiClientError
          ? err.message
          : 'Could not load facilitator dashboard.',
      );
    }
  }, []);

  const loadEventAttendees = useCallback(async (eventId: string) => {
    setAttendanceError(null);
    setSelectedEventId(eventId);
    try {
      const res = await apiRequest<{ attendees: EventAttendee[] }>(
        `/facilitator/events/${eventId}/attendees`,
      );
      setAttendees(res.data.attendees ?? []);
    } catch (err) {
      setAttendees([]);
      setAttendanceError(
        err instanceof ApiClientError
          ? err.message
          : 'Could not load attendees.',
      );
    }
  }, []);

  const toggleAttendance = async (
    eventId: string,
    userId: string,
    nextStatus: 'REGISTERED' | 'ATTENDED',
  ) => {
    setAttendanceError(null);
    setBusyId(userId);
    try {
      await apiRequest(`/facilitator/events/${eventId}/attendance`, {
        method: 'POST',
        body: { records: [{ userId, status: nextStatus }] },
      });
      await loadEventAttendees(eventId);
    } catch (err) {
      setAttendanceError(
        err instanceof ApiClientError
          ? err.message
          : 'Could not update attendance.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateJoinCode = async () => {
    const cohortId = cohorts[0]?.id;
    if (!cohortId || busyId) return;
    setSectionError(null);
    setBusyId('create-code');
    try {
      await apiRequest('/facilitator/join-codes', {
        method: 'POST',
        body: { cohortId, type: 'MULTI_USE', expiresInDays: 30 },
      });
      const res = await apiRequest<JoinCodeItem[]>('/facilitator/join-codes');
      setJoinCodes(res.data);
    } catch (err) {
      setSectionError(
        err instanceof ApiClientError
          ? err.message
          : 'Could not create join code.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeJoinCode = async (id: string) => {
    if (busyId) return;
    setSectionError(null);
    setBusyId(id);
    try {
      await apiRequest(`/facilitator/join-codes/${id}`, { method: 'DELETE' });
      setJoinCodes((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      setSectionError(
        err instanceof ApiClientError
          ? err.message
          : 'Could not revoke join code.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const loadPreviews = useCallback(async () => {
    try {
      const [lRes, pRes] = await Promise.all([
        apiRequest<PreviewLesson[]>('/facilitator/preview/lessons'),
        apiRequest<PreviewPuzzle[]>('/facilitator/preview/puzzles'),
      ]);
      setPreviewLessons(lRes.data ?? []);
      setPreviewPuzzles(pRes.data ?? []);
    } catch (err) {
      setSectionError(
        err instanceof ApiClientError
          ? err.message
          : 'Could not load student preview.',
      );
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (tab === 'preview' && previewLessons.length === 0) {
      loadPreviews();
    }
  }, [tab, previewLessons.length, loadPreviews]);

  const handleReview = async (
    id: string,
    decision: 'approved' | 'rejected',
  ) => {
    if (busyId) return;
    setReviewError(null);
    if (
      decision === 'rejected' &&
      rejectCode === 'OTHER' &&
      rejectNote.trim().length === 0
    ) {
      setReviewError('Please add a brief note when selecting "Other".');
      return;
    }

    setBusyId(id);
    try {
      await apiRequest(`/waste-logs/${id}`, {
        method: 'PATCH',
        body: {
          decision,
          reasonCode: decision === 'rejected' ? rejectCode : undefined,
          note:
            decision === 'rejected' && rejectNote.trim().length > 0
              ? rejectNote.trim()
              : undefined,
        },
      });
      setRejectNote('');
      setCompactRejectTarget(null);
      await load();
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Could not update waste log.';
      setReviewError(msg);
    } finally {
      setBusyId(null);
    }
  };

  const selectedLog = queue.find((q) => q.id === selectedId) ?? queue[0] ?? null;

  const renderRejectControls = () => (
    <>
      <Text style={styles.caption}>Reject reason (if rejecting)</Text>
      <View style={styles.reasonRow}>
        {REJECT_REASONS.map((r) => (
          <Pressable
            key={r.code}
            accessibilityRole="radio"
            accessibilityState={{ selected: rejectCode === r.code }}
            onPress={() => {
              setRejectCode(r.code);
              setReviewError(null);
            }}
            style={[
              styles.reasonChip,
              rejectCode === r.code && styles.reasonChipActive,
            ]}
          >
            <Text
              style={[
                styles.reasonChipText,
                rejectCode === r.code && styles.reasonChipTextActive,
              ]}
            >
              {r.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <TextInput
        style={styles.noteInput}
        placeholder={
          rejectCode === 'OTHER'
            ? 'Explain the rejection reason (required)...'
            : 'Optional note for student...'
        }
        value={rejectNote}
        onChangeText={setRejectNote}
      />

      {reviewError && (
        <Text style={styles.errorText} accessibilityRole="alert">
          {reviewError}
        </Text>
      )}
    </>
  );

  return (
    <AdaptiveScreen
      keyboardAvoiding
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
    >
      <View style={styles.topRow}>
        <Text style={[styles.title, layout.typeScale.screenTitle]}>
          Facilitator Dashboard
        </Text>
        <Pressable
          onPress={signOut}
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          style={styles.signOutBtn}
        >
          <Text style={styles.signOut}>Sign out</Text>
        </Pressable>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statVal}>{stats.studentCount}</Text>
          <Text style={styles.caption}>Students</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statVal}>{stats.pendingWasteLogs}</Text>
          <Text style={styles.caption}>Pending Logs</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statVal}>{stats.upcomingEventCount}</Text>
          <Text style={styles.caption}>Upcoming Events</Text>
        </View>
      </View>

      {sectionError && (
        <Text style={styles.errorText} accessibilityRole="alert">
          {sectionError}
        </Text>
      )}

      <View style={styles.segmented}>
        {(['queue', 'roster', 'events', 'preview'] as const).map((t) => (
          <Pressable
            key={t}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
            style={[styles.segBtn, tab === t && styles.segBtnActive]}
            onPress={() => setTab(t)}
          >
            <Text style={[styles.segText, tab === t && styles.segTextActive]}>
              {t === 'queue'
                ? `Review (${queue.length})`
                : t === 'roster'
                  ? 'Cohort'
                  : t === 'events'
                    ? 'Events'
                    : 'Preview'}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'preview' && (
        <View style={styles.list}>
          <View style={styles.previewBanner}>
            <StatusChip label="Preview Mode — progress is not saved" tone="pending" />
            <Text style={styles.muted}>
              Read-only view of active student lessons and chess puzzles.
            </Text>
          </View>
          <Text style={styles.caption}>Lessons ({previewLessons.length})</Text>
          {previewLessons.map((l) => (
            <View key={l.id} style={styles.card}>
              <Text style={styles.cardTitle}>{l.title}</Text>
              <Text style={styles.muted}>
                {l.track} · +{l.xpValue} EP
              </Text>
            </View>
          ))}
          <Text style={styles.caption}>Puzzles ({previewPuzzles.length})</Text>
          {previewPuzzles.map((p) => (
            <View key={p.id} style={styles.card}>
              <Text style={styles.cardTitle}>{p.title}</Text>
              <Text style={styles.muted}>
                Tier {p.difficultyTier} · +{p.xpValue} EP
              </Text>
            </View>
          ))}
        </View>
      )}

      {tab === 'events' && (
        <View style={styles.list}>
          {attendanceError && (
            <Text style={styles.errorText} accessibilityRole="alert">
              {attendanceError}
            </Text>
          )}
          {upcomingEvents.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.muted}>No upcoming events scheduled.</Text>
            </View>
          ) : (
            upcomingEvents.map((ev) => {
              const expanded = selectedEventId === ev.id;
              return (
                <View key={ev.id} style={styles.card}>
                  <Text style={styles.cardTitle}>{ev.title}</Text>
                  <Text style={styles.muted}>
                    {ev.type} · {new Date(ev.date).toDateString()} · {ev.venue}
                  </Text>
                  <PillButton
                    label={expanded ? 'Hide Attendees' : 'Manage Attendance'}
                    variant={expanded ? 'secondary' : 'primary'}
                    onPress={() =>
                      expanded
                        ? setSelectedEventId(null)
                        : loadEventAttendees(ev.id)
                    }
                  />
                  {expanded && (
                    <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
                      {attendees.length === 0 ? (
                        <Text style={styles.caption}>
                          No registered students from your cohort yet.
                        </Text>
                      ) : (
                        attendees.map((a) => {
                          const attended = a.status === 'ATTENDED';
                          return (
                            <View key={a.id} style={styles.attendeeRow}>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.cardTitle}>
                                  {a.user.firstName ?? 'Student'} (@{a.user.username ?? 'user'})
                                </Text>
                                <Text style={styles.caption}>{a.status}</Text>
                              </View>
                              <PillButton
                                label={attended ? 'Attended ✓' : 'Mark Present'}
                                variant={attended ? 'secondary' : 'primary'}
                                loading={busyId === a.userId}
                                disabled={busyId !== null}
                                onPress={() =>
                                  toggleAttendance(
                                    ev.id,
                                    a.userId,
                                    attended ? 'REGISTERED' : 'ATTENDED',
                                  )
                                }
                              />
                            </View>
                          );
                        })
                      )}
                    </View>
                  )}
                </View>
              );
            })
          )}
        </View>
      )}

      {tab === 'queue' && (
        queue.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.muted}>No pending EcoScan submissions.</Text>
          </View>
        ) : (
          <TwoPane
            ratio="44-56"
            left={
              <View style={styles.list}>
                {queue.map((item) => {
                  const active = selectedLog?.id === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => {
                        setSelectedId(item.id);
                        setReviewError(null);
                      }}
                      style={[styles.card, active && styles.cardSelected]}
                    >
                      <Text style={styles.cardTitle}>
                        {item.user.firstName ?? 'Student'} (@{item.user.username ?? 'user'})
                      </Text>
                      <Text style={styles.muted}>{item.bagCount} sachet bags</Text>
                      {!layout.canTwoPane && (
                        <>
                          <WastePhoto logId={item.id} height={180} />
                          <View style={styles.actionRow}>
                            <View style={{ flex: 1 }}>
                              <PillButton
                                label="✓ Approve"
                                loading={busyId === item.id}
                                disabled={busyId !== null}
                                onPress={() => handleReview(item.id, 'approved')}
                              />
                            </View>
                            <View style={{ flex: 1 }}>
                              <PillButton
                                label="✗ Reject"
                                variant="danger"
                                disabled={busyId !== null}
                                onPress={() => {
                                  setRejectCode('PHOTO_UNCLEAR');
                                  setRejectNote('');
                                  setReviewError(null);
                                  setCompactRejectTarget(item);
                                }}
                              />
                            </View>
                          </View>
                        </>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            }
            right={
              layout.canTwoPane && selectedLog ? (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>
                    Review: {selectedLog.user.firstName ?? 'Student'} (@{selectedLog.user.username ?? 'user'})
                  </Text>
                  <Text style={styles.muted}>{selectedLog.bagCount} sachet bags</Text>

                  <WastePhoto logId={selectedLog.id} height={240} />

                  {renderRejectControls()}

                  <View style={styles.actionRow}>
                    <View style={{ flex: 1 }}>
                      <PillButton
                        label="✓ Approve"
                        loading={busyId === selectedLog.id}
                        disabled={busyId !== null}
                        onPress={() => handleReview(selectedLog.id, 'approved')}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PillButton
                        label="✗ Reject"
                        variant="danger"
                        loading={busyId === selectedLog.id}
                        disabled={busyId !== null}
                        onPress={() => handleReview(selectedLog.id, 'rejected')}
                      />
                    </View>
                  </View>
                </View>
              ) : null
            }
          />
        )
      )}

      {tab === 'roster' && (
        <View style={styles.list}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {cohorts[0]?.name ?? 'Assigned Cohort'} — Progress
            </Text>
            <Text style={styles.muted}>
              Lessons done: {cohortProgress?.lessonsCompleted ?? 0} · Puzzles solved:{' '}
              {cohortProgress?.puzzlesSolved ?? 0} · Approved bags:{' '}
              {cohortProgress?.totalBagsApproved ?? 0}
            </Text>
          </View>

          <View style={styles.card}>
            <View style={styles.topRow}>
              <Text style={styles.cardTitle}>Join Codes</Text>
              <PillButton
                label="Generate Code"
                loading={busyId === 'create-code'}
                disabled={busyId !== null || !cohorts[0]}
                onPress={handleCreateJoinCode}
              />
            </View>
            {joinCodes.length === 0 ? (
              <Text style={styles.caption}>No active join codes yet.</Text>
            ) : (
              joinCodes.map((c) => (
                <View key={c.id} style={styles.attendeeRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{c.code}</Text>
                    <Text style={styles.caption}>
                      {c.type} · Uses: {c.currentUses ?? 0}
                      {c.maxUses !== null ? `/${c.maxUses}` : ''} · Exp:{' '}
                      {new Date(c.expiresAt).toLocaleDateString()}
                    </Text>
                  </View>
                  <PillButton
                    label="Revoke"
                    variant="danger"
                    loading={busyId === c.id}
                    disabled={busyId !== null}
                    onPress={() => handleRevokeJoinCode(c.id)}
                  />
                </View>
              ))
            )}
          </View>

          <Text style={styles.caption}>
            Students ({roster.length})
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

      <Modal
        visible={compactRejectTarget !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setCompactRejectTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.cardTitle}>
              Reject {compactRejectTarget?.user.firstName ?? 'Student'}&apos;s Log
            </Text>
            {renderRejectControls()}
            <View style={styles.actionRow}>
              <View style={{ flex: 1 }}>
                <PillButton
                  label="Cancel"
                  variant="ghost"
                  disabled={busyId !== null}
                  onPress={() => setCompactRejectTarget(null)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <PillButton
                  label="Confirm Reject"
                  variant="danger"
                  loading={busyId === compactRejectTarget?.id}
                  disabled={busyId !== null}
                  onPress={() =>
                    compactRejectTarget &&
                    handleReview(compactRejectTarget.id, 'rejected')
                  }
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </AdaptiveScreen>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: { ...typeScale.screenTitle, color: colors.deepGreen },
  signOutBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  signOut: { fontFamily: fonts.button, fontSize: 13, color: colors.error },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  statCard: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.md,
    alignItems: 'center',
    ...shadows.card,
  },
  statVal: {
    ...typeScale.screenTitle,
    color: colors.deepGreen,
  },
  attendeeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    paddingTop: spacing.sm,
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
    minHeight: 44,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: { backgroundColor: colors.forestGreen },
  segText: { fontFamily: fonts.button, fontSize: 12, color: colors.midSlateGrey },
  segTextActive: { color: colors.white },
  previewBanner: {
    backgroundColor: colors.pendingLight,
    borderRadius: radii.card,
    padding: spacing.md,
    gap: spacing.xs,
  },
  list: { gap: spacing.sm },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.lg,
    gap: spacing.sm,
    ...shadows.card,
  },
  cardTitle: { ...typeScale.cardTitle, color: colors.charcoal },
  muted: { ...typeScale.body, color: colors.midSlateGrey },
  caption: { ...typeScale.caption },
  actionRow: { flexDirection: 'row', gap: spacing.sm },
  cardSelected: {
    borderWidth: 2,
    borderColor: colors.forestGreen,
  },
  reasonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  reasonChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.offWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reasonChipActive: {
    backgroundColor: colors.dangerLight,
    borderColor: colors.error,
  },
  reasonChipText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.midSlateGrey,
  },
  reasonChipTextActive: {
    fontFamily: fonts.button,
    color: colors.error,
  },
  noteInput: {
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: radii.md,
    padding: spacing.md,
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.charcoal,
  },
  errorText: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.error,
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
});
