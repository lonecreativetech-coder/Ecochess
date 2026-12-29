import React, { useCallback, useEffect, useState } from 'react';
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { apiRequest, ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AdaptiveScreen } from '../components/AdaptiveScreen';
import { PillButton } from '../components/PillButton';
import { StatusChip } from '../components/StatusChip';
import { TwoPane } from '../components/TwoPane';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { colors, fonts, radii, shadows, spacing, typeScale } from '../theme';

interface LessonItem {
  id: string;
  title: string;
  track: 'CHESS_TACTICS' | 'ECO_LITERACY';
  order: number;
  xpValue: number;
  completed: boolean;
}

interface FormFieldSchema {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'checkbox';
  required?: boolean;
  options?: string[];
}

interface EventItem {
  id: string;
  title: string;
  description: string | null;
  type: 'TOURNAMENT' | 'CLEANUP' | 'WORKSHOP';
  date: string;
  registrationDeadline?: string | null;
  venue: string;
  maxCapacity: number | null;
  currentRegistrations: number;
  requiresCode: boolean;
  formSchema: FormFieldSchema[] | null;
  gpReward: number;
  epReward: number;
  registered: boolean;
  registrationStatus: string | null;
}

function formatAgeBand(band?: string | null): string {
  switch (band) {
    case '9_11':
      return '9–11';
    case '12_14':
      return '12–14';
    case '15_17':
      return '15–17';
    case '18_PLUS':
      return '18+';
    case 'UNDER_10':
      return 'Under 10';
    case '10_13':
      return '10–13';
    case '14_17':
      return '14–17';
    default:
      return band ?? 'Not set';
  }
}

export function ActivityScreen() {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const layout = useAdaptiveLayout();
  const [subTab, setSubTab] = useState<'learning' | 'events' | 'workshops'>(
    'learning',
  );
  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  // Registration modal state
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [eventCode, setEventCode] = useState('');
  const [contactPhone, setContactPhone] = useState(user?.phone ?? '');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [guardianAccepted, setGuardianAccepted] = useState(false);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmedEvent, setConfirmedEvent] = useState<EventItem | null>(null);
  const [cancelTarget, setCancelTarget] = useState<EventItem | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const closeRegistration = () => {
    setSelectedEvent(null);
    setEventCode('');
    setEmergencyName('');
    setEmergencyPhone('');
    setGuardianAccepted(false);
    setAnswers({});
    setFormError(null);
  };

  const load = useCallback(async () => {
    try {
      const [lRes, eRes] = await Promise.all([
        apiRequest<LessonItem[]>('/lessons'),
        apiRequest<EventItem[]>('/events'),
      ]);
      setLessons(lRes.data);
      setEvents(eRes.data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const handleRegister = async () => {
    if (!selectedEvent) return;
    if (selectedEvent.requiresCode && !eventCode.trim()) {
      setFormError('Ask your facilitator for the event code.');
      return;
    }
    if (!contactPhone.trim()) {
      setFormError('Enter your contact phone number.');
      return;
    }
    if (user?.ageBand !== '18_PLUS') {
      if (!emergencyName.trim() || !emergencyPhone.trim()) {
        setFormError('Enter an emergency contact name and phone number.');
        return;
      }
      if (!guardianAccepted) {
        setFormError('Confirm parent/guardian terms for in-person events.');
        return;
      }
    }

    const schema = Array.isArray(selectedEvent.formSchema)
      ? selectedEvent.formSchema
      : [];
    for (const field of schema) {
      if (field.required) {
        const val = answers[field.key];
        if (val === undefined || val === null || val === '' || val === false) {
          setFormError(`Please complete: ${field.label}`);
          return;
        }
      }
    }

    setFormError(null);
    setBusy(true);
    try {
      await apiRequest(`/events/${selectedEvent.id}/register`, {
        method: 'POST',
        body: {
          eventCode: eventCode.trim(),
          contactPhone: contactPhone.trim(),
          emergencyContactName: emergencyName.trim(),
          emergencyContactPhone: emergencyPhone.trim(),
          guardianTermsAccepted: guardianAccepted,
          answers,
        },
      });
      const registeredEv = selectedEvent;
      closeRegistration();
      setConfirmedEvent(registeredEv);
      await load();
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Registration failed.';
      setFormError(msg);
    } finally {
      setBusy(false);
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelError(null);
    setBusy(true);
    try {
      await apiRequest(`/events/${cancelTarget.id}/register`, {
        method: 'DELETE',
      });
      setCancelTarget(null);
      await load();
    } catch (err) {
      setCancelError(
        err instanceof ApiClientError
          ? err.message
          : 'Could not cancel registration.',
      );
    } finally {
      setBusy(false);
    }
  };

  const filteredEvents = events.filter((ev) =>
    subTab === 'workshops'
      ? ev.type === 'WORKSHOP'
      : ev.type !== 'WORKSHOP',
  );

  const renderRegistrationBody = () => (
    <>
      <Text style={styles.modalTitle}>{selectedEvent?.title}</Text>
      <Text style={styles.muted}>
        {selectedEvent
          ? `${new Date(selectedEvent.date).toDateString()} · ${selectedEvent.venue}`
          : ''}
      </Text>
      <Text style={styles.prefill}>
        Name: {user?.firstName} {user?.lastName} · Age band: {formatAgeBand(user?.ageBand)}
      </Text>

      {formError && (
        <View style={styles.errorBanner} accessibilityRole="alert">
          <Text style={styles.errorText}>{formError}</Text>
        </View>
      )}

      {selectedEvent?.requiresCode && (
        <TextInput
          style={styles.input}
          placeholder="Event code (from your facilitator)"
          autoCapitalize="characters"
          value={eventCode}
          onChangeText={setEventCode}
        />
      )}

      <TextInput
        style={styles.input}
        placeholder="Contact phone"
        value={contactPhone}
        onChangeText={setContactPhone}
      />

      {(Array.isArray(selectedEvent?.formSchema)
        ? selectedEvent.formSchema
        : []
      ).map((field) => (
        <View key={field.key} style={{ gap: 6 }}>
          <Text style={styles.prefill}>
            {field.label}
            {field.required ? ' *' : ''}
          </Text>
          {field.type === 'checkbox' ? (
            <Pressable
              style={styles.checkRow}
              onPress={() =>
                setAnswers((prev) => ({
                  ...prev,
                  [field.key]: !prev[field.key],
                }))
              }
            >
              <View
                style={[
                  styles.checkbox,
                  Boolean(answers[field.key]) && styles.checkboxChecked,
                ]}
              >
                {Boolean(answers[field.key]) && (
                  <Text style={styles.checkmark}>✓</Text>
                )}
              </View>
              <Text style={styles.checkLabel}>{field.label}</Text>
            </Pressable>
          ) : field.type === 'select' && Array.isArray(field.options) ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {field.options.map((opt) => (
                <Pressable
                  key={opt}
                  style={[
                    styles.segBtn,
                    {
                      flex: 0,
                      paddingHorizontal: 14,
                      borderWidth: 1,
                      borderColor: colors.border,
                    },
                    answers[field.key] === opt && styles.segBtnActive,
                  ]}
                  onPress={() =>
                    setAnswers((prev) => ({ ...prev, [field.key]: opt }))
                  }
                >
                  <Text
                    style={[
                      styles.segText,
                      answers[field.key] === opt && styles.segTextActive,
                    ]}
                  >
                    {opt}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <TextInput
              style={styles.input}
              placeholder={field.label}
              keyboardType={
                field.type === 'number' ? 'numeric' : 'default'
              }
              value={String(answers[field.key] ?? '')}
              onChangeText={(val) =>
                setAnswers((prev) => ({ ...prev, [field.key]: val }))
              }
            />
          )}
        </View>
      ))}

      {user?.ageBand !== '18_PLUS' && (
        <>
          <TextInput
            style={styles.input}
            placeholder="Emergency contact name"
            value={emergencyName}
            onChangeText={setEmergencyName}
          />
          <TextInput
            style={styles.input}
            placeholder="Emergency contact phone"
            value={emergencyPhone}
            onChangeText={setEmergencyPhone}
          />
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: guardianAccepted }}
            style={styles.checkRow}
            onPress={() => setGuardianAccepted((v) => !v)}
          >
            <View
              style={[
                styles.checkbox,
                guardianAccepted && styles.checkboxChecked,
              ]}
            >
              {guardianAccepted && (
                <Text style={styles.checkmark}>✓</Text>
              )}
            </View>
            <Text style={styles.checkLabel}>
              Parent/guardian approves my attendance
            </Text>
          </Pressable>
        </>
      )}

      <PillButton
        label="Register Now"
        loading={busy}
        onPress={handleRegister}
      />
      <PillButton
        label="Close"
        variant="ghost"
        onPress={closeRegistration}
      />
    </>
  );

  const eventsList = (
    <View style={styles.list}>
      {filteredEvents.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.muted}>No upcoming items here yet.</Text>
        </View>
      ) : (
        filteredEvents.map((ev) => {
          const spotsLeft =
            ev.maxCapacity !== null
              ? Math.max(0, ev.maxCapacity - ev.currentRegistrations)
              : null;
          const deadlinePassed =
            ev.registrationDeadline != null &&
            new Date(ev.registrationDeadline).getTime() < Date.now();
          return (
            <View key={ev.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <StatusChip label={ev.type} tone="neutral" />
                {ev.registrationStatus === 'ATTENDED' ? (
                  <StatusChip label="Attended" tone="success" />
                ) : ev.registered ? (
                  <StatusChip label="Registered" tone="success" />
                ) : deadlinePassed ? (
                  <StatusChip label="Closed" tone="neutral" />
                ) : spotsLeft !== null ? (
                  <Text style={styles.spotsText}>
                    {spotsLeft} spots left
                  </Text>
                ) : null}
              </View>
              <Text style={styles.cardTitle}>{ev.title}</Text>
              <Text style={styles.muted}>
                {new Date(ev.date).toDateString()} · {ev.venue}
              </Text>
              {ev.registered && ev.registrationStatus !== 'ATTENDED' ? (
                <PillButton
                  label="Cancel Registration"
                  variant="secondary"
                  onPress={() => {
                    setCancelError(null);
                    setCancelTarget(ev);
                  }}
                />
              ) : !ev.registered ? (
                <PillButton
                  label={
                    deadlinePassed
                      ? 'Registration Closed'
                      : spotsLeft === 0
                        ? 'Event Full'
                        : 'Details & Register'
                  }
                  disabled={deadlinePassed || spotsLeft === 0}
                  onPress={() => {
                    closeRegistration();
                    setContactPhone(user?.phone ?? '');
                    setSelectedEvent(ev);
                  }}
                />
              ) : null}
            </View>
          );
        })
      )}
    </View>
  );

  return (
    <AdaptiveScreen refreshing={refreshing} onRefresh={onRefresh}>
      <Text style={[styles.title, layout.typeScale.screenTitle]}>Activity</Text>

      {/* Sub-tabs: Learning | Events | Workshops */}
      <View style={styles.segmented}>
        {(['learning', 'events', 'workshops'] as const).map((tab) => (
          <Pressable
            key={tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: subTab === tab }}
            style={[styles.segBtn, subTab === tab && styles.segBtnActive]}
            onPress={() => {
              setSubTab(tab);
              closeRegistration();
            }}
          >
            <Text
              style={[styles.segText, subTab === tab && styles.segTextActive]}
            >
              {tab === 'learning'
                ? 'Learning'
                : tab === 'events'
                  ? 'Events'
                  : 'Workshops'}
            </Text>
          </Pressable>
        ))}
      </View>

      {subTab === 'learning' ? (
        <View style={styles.list}>
          <Pressable
            style={styles.puzzleBanner}
            onPress={() => navigation.navigate('Puzzle')}
          >
            <View>
              <Text style={styles.puzzleTitle}>Chess Practice Puzzles</Text>
              <Text style={styles.puzzleSub}>
                Interactive 8×8 solo tactics board →
              </Text>
            </View>
          </Pressable>

          {lessons.map((l) => (
            <Pressable
              key={l.id}
              style={styles.card}
              onPress={() =>
                navigation.navigate('Lesson', { lessonId: l.id })
              }
            >
              <View style={styles.rowBetween}>
                <View style={styles.flex}>
                  <Text style={styles.kicker}>
                    {l.track === 'CHESS_TACTICS'
                      ? 'Chess Tactics'
                      : 'Eco-Literacy'}{' '}
                    · +{l.xpValue} EP
                  </Text>
                  <Text style={styles.cardTitle}>{l.title}</Text>
                </View>
                <StatusChip
                  label={l.completed ? 'Done' : 'Start'}
                  tone={l.completed ? 'success' : 'neutral'}
                />
              </View>
            </Pressable>
          ))}
        </View>
      ) : layout.canTwoPane ? (
        <TwoPane
          ratio="44-56"
          left={eventsList}
          right={
            selectedEvent ? (
              <View style={styles.card}>{renderRegistrationBody()}</View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Event Details</Text>
                <Text style={styles.muted}>
                  Select an event or workshop on the left to view details or register.
                </Text>
              </View>
            )
          }
        />
      ) : (
        eventsList
      )}

      {/* Event Registration Modal (Compact phones only) */}
      <Modal
        visible={!layout.canTwoPane && selectedEvent !== null}
        transparent
        animationType="slide"
        onRequestClose={closeRegistration}
      >
        <View style={styles.modalBackdrop}>
          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalCard}
            keyboardShouldPersistTaps="handled"
          >
            {renderRegistrationBody()}
          </ScrollView>
        </View>
      </Modal>

      {/* Cancel Registration Confirm Modal (Web-safe replacement for Alert.alert) */}
      <Modal
        visible={cancelTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setCancelTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Cancel registration?</Text>
            <Text style={styles.confirmText}>
              Are you sure you want to cancel your spot for {cancelTarget?.title}?
            </Text>
            {cancelError && (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <Text style={styles.errorText}>{cancelError}</Text>
              </View>
            )}
            <PillButton
              label="Cancel Registration"
              variant="danger"
              loading={busy}
              onPress={confirmCancel}
            />
            <PillButton
              label="Keep Spot"
              variant="ghost"
              disabled={busy}
              onPress={() => setCancelTarget(null)}
            />
          </View>
        </View>
      </Modal>

      {/* Registration Confirmation Modal */}
      <Modal
        visible={confirmedEvent !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmedEvent(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <StatusChip label="Registered ✓" tone="success" />
            <Text style={styles.modalTitle}>{confirmedEvent?.title}</Text>
            <Text style={styles.confirmText}>
              You&apos;re registered. Your facilitator will mark you present when you arrive.
            </Text>
            <PillButton
              label="Add to Calendar"
              variant="secondary"
              onPress={() => {
                if (!confirmedEvent) return;
                const d = new Date(confirmedEvent.date);
                const fmt = (dt: Date) =>
                  dt.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
                const end = new Date(d.getTime() + 2 * 60 * 60 * 1000);
                const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(confirmedEvent.title)}&dates=${fmt(d)}/${fmt(end)}&location=${encodeURIComponent(confirmedEvent.venue)}`;
                Linking.openURL(url).catch(() => {});
              }}
            />
            <PillButton
              label="Done"
              onPress={() => setConfirmedEvent(null)}
            />
          </View>
        </View>
      </Modal>
    </AdaptiveScreen>
  );
}

const styles = StyleSheet.create({
  title: { ...typeScale.screenTitle, color: colors.deepGreen },
  confirmCard: {
    backgroundColor: colors.successLight,
    borderRadius: radii.card,
    padding: spacing.md,
    gap: spacing.xs,
  },
  confirmText: {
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
  segText: { fontFamily: fonts.button, fontSize: 13, color: colors.midGrey },
  segTextActive: { color: colors.white },
  list: { gap: spacing.md },
  puzzleBanner: {
    backgroundColor: colors.lightGreenTint,
    borderRadius: radii.card,
    padding: spacing.lg,
    ...shadows.card,
  },
  puzzleTitle: { ...typeScale.cardTitle, color: colors.deepGreen },
  puzzleSub: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.forestGreen,
    marginTop: 2,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.lg,
    gap: spacing.sm,
    ...shadows.card,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flex: { flex: 1 },
  kicker: {
    fontFamily: fonts.button,
    fontSize: 12,
    color: colors.forestGreen,
  },
  cardTitle: { ...typeScale.cardTitle, color: colors.charcoal },
  muted: { ...typeScale.body, color: colors.midGrey },
  spotsText: {
    fontFamily: fonts.button,
    fontSize: 12,
    color: colors.pending,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalScroll: {
    maxHeight: '85%',
  },
  modalCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.cardLg,
    borderTopRightRadius: radii.cardLg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  modalTitle: { ...typeScale.screenTitle, color: colors.deepGreen },
  prefill: { ...typeScale.caption },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
    fontFamily: fonts.body,
    fontSize: 15,
    backgroundColor: colors.offWhite,
    color: colors.charcoal,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.forestGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: colors.forestGreen },
  checkmark: { color: colors.white, fontWeight: '700' },
  checkLabel: { fontFamily: fonts.button, fontSize: 13, color: colors.charcoal },
  errorBanner: {
    backgroundColor: colors.dangerLight,
    borderColor: colors.error,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.sm,
  },
  errorText: {
    ...typeScale.caption,
    color: colors.error,
    fontFamily: fonts.bodyMedium,
  },
});
