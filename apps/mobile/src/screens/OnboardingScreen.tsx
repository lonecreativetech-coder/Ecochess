import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { apiRequest, ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AdaptiveScreen } from '../components/AdaptiveScreen';
import { AVATAR_IDS, BeaverAvatar } from '../components/BeaverAvatar';
import { PillButton } from '../components/PillButton';
import { PrivacyNoticeModal } from '../components/PrivacyNoticeModal';
import { ProgressBar } from '../components/ProgressBar';
import { TwoPane } from '../components/TwoPane';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { colors, fonts, radii, shadows, spacing, typeScale } from '../theme';

const DRAFT_KEY = 'ecochess_onboarding_draft';

const AGE_BANDS = [
  { key: '9_11', label: '9–11' },
  { key: '12_14', label: '12–14' },
  { key: '15_17', label: '15–17' },
  { key: '18_PLUS', label: '18+' },
];

const CHESS_LEVELS = [
  { key: 'never_played', label: 'Never played' },
  { key: 'know_moves', label: 'I know the moves' },
  { key: 'play_sometimes', label: 'I play sometimes' },
  { key: 'tournaments', label: 'I play in tournaments' },
];

const FIRST_GOALS = [
  { key: 'learn_chess', label: 'Learn chess' },
  { key: 'help_environment', label: 'Help the environment' },
  { key: 'join_events', label: 'Join events' },
];

const REMINDER_TIMES = ['18:00', '19:00', '20:00', 'none'];
const ADJECTIVES = ['Swift', 'Clever', 'Green', 'Bright', 'Brave', 'Solar'];
const NOUNS = ['Beaver', 'Knight', 'Rook', 'Sprout', 'River', 'Sapling'];

function randomUsername(): string {
  const a = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const n = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const num = Math.floor(10 + Math.random() * 89);
  return `${a}${n}${num}`;
}

async function saveDraft(data: Record<string, unknown>): Promise<void> {
  const raw = JSON.stringify(data);
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.setItem(DRAFT_KEY, raw);
    return;
  }
  await SecureStore.setItemAsync(DRAFT_KEY, raw).catch(() => {});
}

async function loadDraft(): Promise<Record<string, unknown> | null> {
  try {
    const raw =
      Platform.OS === 'web'
        ? typeof localStorage !== 'undefined'
          ? localStorage.getItem(DRAFT_KEY)
          : null
        : await SecureStore.getItemAsync(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function clearDraft(): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(DRAFT_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(DRAFT_KEY).catch(() => {});
}

interface SchoolOption {
  id: string;
  name: string;
  cohorts: Array<{ id: string; name: string }>;
}

export function OnboardingScreen({
  onStartStarterPuzzle,
}: {
  onStartStarterPuzzle?: () => void;
}) {
  const { user, config, consent, refreshProfile } = useAuth();
  const layout = useAdaptiveLayout();
  const isReconsentOnly = Boolean(
    user?.firstName &&
      user?.username &&
      user?.cohortId &&
      (!consent?.accepted || consent?.needsReconsent),
  );
  const [step, setStep] = useState(isReconsentOnly ? 5 : 2);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [firstName, setFirstName] = useState(user?.firstName ?? '');
  const [lastName, setLastName] = useState(user?.lastName ?? '');
  const [username, setUsername] = useState(user?.username ?? randomUsername());
  const [usernameStatus, setUsernameStatus] = useState<{
    checked: boolean;
    available: boolean;
    reason?: string;
  }>({ checked: false, available: false });
  const [ageBand, setAgeBand] = useState(user?.ageBand ?? '12_14');
  const [agreed, setAgreed] = useState(
    Boolean(consent?.accepted && !consent?.needsReconsent),
  );
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  const [joinCode, setJoinCode] = useState('');
  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [selectedCohortId, setSelectedCohortId] = useState<string | null>(
    user?.cohortId ?? null,
  );

  const [avatarId, setAvatarId] = useState(user?.avatarId ?? 'beaver_1');
  const [chessLevel, setChessLevel] = useState(
    user?.chessLevel ?? 'never_played',
  );
  const [firstGoal, setFirstGoal] = useState(user?.firstGoal ?? 'learn_chess');
  const [reminderTime, setReminderTime] = useState(
    user?.reminderTime ?? '19:00',
  );

  // Restore mid-flow progress if app closed
  useEffect(() => {
    loadDraft().then((draft) => {
      if (!draft) return;
      if (typeof draft.step === 'number' && draft.step >= 2 && draft.step <= 11) {
        setStep(draft.step);
      }
      if (typeof draft.firstName === 'string' && !user?.firstName) {
        setFirstName(draft.firstName);
      }
      if (typeof draft.lastName === 'string' && !user?.lastName) {
        setLastName(draft.lastName);
      }
      if (typeof draft.username === 'string' && !user?.username) {
        setUsername(draft.username);
      }
      if (typeof draft.ageBand === 'string') setAgeBand(draft.ageBand);
      if (typeof draft.avatarId === 'string') setAvatarId(draft.avatarId);
    });
  }, [user?.firstName, user?.lastName, user?.username]);

  // Persist draft on change
  useEffect(() => {
    saveDraft({ step, firstName, lastName, username, ageBand, avatarId });
  }, [step, firstName, lastName, username, ageBand, avatarId]);

  useEffect(() => {
    if (step === 6 && schools.length === 0) {
      apiRequest<SchoolOption[]>('/schools')
        .then((res) => setSchools(res.data))
        .catch(() => {});
    }
  }, [step, schools.length]);

  useEffect(() => {
    if (step !== 3) return;
    const trimmed = username.trim().replace(/^@/, '');
    if (trimmed.length < 3) {
      setUsernameStatus({
        checked: true,
        available: false,
        reason: 'At least 3 characters required.',
      });
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<{ available: boolean; reason?: string }>(
          `/auth/username/check?username=${encodeURIComponent(trimmed)}`,
        );
        setUsernameStatus({
          checked: true,
          available: res.data.available,
          reason: res.data.reason,
        });
      } catch {
        // ignore
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [step, username]);

  const saveAndNext = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      if (step === 2) {
        if (!firstName.trim() || !lastName.trim()) {
          setErrorMsg('Enter both your first and last name.');
          return;
        }
        await apiRequest('/users/me', {
          method: 'PATCH',
          body: { firstName: firstName.trim(), lastName: lastName.trim() },
        });
        setStep(3);
      } else if (step === 3) {
        if (!usernameStatus.available) {
          setErrorMsg(usernameStatus.reason ?? 'Pick an available username.');
          return;
        }
        await apiRequest('/users/me', {
          method: 'PATCH',
          body: { username: username.trim() },
        });
        setStep(4);
      } else if (step === 4) {
        await apiRequest('/users/me', {
          method: 'PATCH',
          body: { ageBand },
        });
        setStep(5);
      } else if (step === 5) {
        if (!agreed) {
          setErrorMsg('Tick "I have read and agree" to continue.');
          return;
        }
        await apiRequest('/users/me/consent', {
          method: 'POST',
          body: {
            consentType: 'DATA_PROCESSING',
            noticeVersion: config?.noticeVersion ?? '1.0',
            ageBand,
          },
        });
        if (isReconsentOnly) {
          await clearDraft();
          await refreshProfile();
          return;
        }
        setStep(user?.cohortId ? 7 : 6);
      } else if (step === 6) {
        if (!user?.cohortId) {
          if (joinCode.trim()) {
            await apiRequest('/auth/join-code', {
              method: 'POST',
              body: { code: joinCode.trim() },
            });
          } else if (selectedCohortId) {
            await apiRequest('/auth/select-cohort', {
              method: 'POST',
              body: { cohortId: selectedCohortId },
            });
          } else {
            setErrorMsg(
              'Enter your facilitator join code or pick a school cohort below.',
            );
            return;
          }
        }
        setStep(7);
      } else if (step === 7) {
        await apiRequest('/users/me', {
          method: 'PATCH',
          body: { avatarId },
        });
        setStep(8);
      } else if (step === 8) {
        await apiRequest('/users/me', {
          method: 'PATCH',
          body: { chessLevel },
        });
        setStep(9);
      } else if (step === 9) {
        await apiRequest('/users/me', {
          method: 'PATCH',
          body: { firstGoal },
        });
        setStep(10);
      } else if (step === 10) {
        await apiRequest('/users/me', {
          method: 'PATCH',
          body: { reminderTime: reminderTime === 'none' ? null : reminderTime },
        });
        setStep(11);
      } else if (step === 11) {
        await clearDraft();
        await refreshProfile();
      }
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Something went wrong.';
      setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const guideBlock = (
    <View style={layout.canTwoPane ? styles.guideCard : styles.compactHeader}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => setStep((s) => Math.max(2, s - 1))}
          disabled={step <= 2}
          style={[
            styles.backBtn,
            { minHeight: layout.minTarget },
            step <= 2 && { opacity: 0.3 },
          ]}
        >
          <Text style={styles.backText}>← Back</Text>
        </Pressable>
        <Text style={styles.stepText}>Step {step} of 11</Text>
      </View>

      <ProgressBar progress={step / 11} />

      {errorMsg && (
        <View
          style={{
            backgroundColor: colors.dangerLight,
            borderColor: colors.error,
            borderWidth: 1,
            borderRadius: radii.md,
            padding: spacing.sm,
            marginTop: spacing.xs,
          }}
          accessibilityRole="alert"
        >
          <Text
            style={{
              ...typeScale.caption,
              color: colors.error,
              fontFamily: fonts.bodyMedium,
            }}
          >
            {errorMsg}
          </Text>
        </View>
      )}

      {layout.canTwoPane && (
        <View style={styles.guideBeaver}>
          <BeaverAvatar avatarId={avatarId} size={84} />
          <Text style={styles.guideTitle}>Eco-Beaver Guide</Text>
          <Text style={styles.helper}>
            One quick question at a time. You can skip optional steps and finish them later in Profile.
          </Text>
        </View>
      )}
    </View>
  );

  const questionBlock = (
    <View style={{ gap: spacing.lg }}>
      <View style={styles.card}>
        {step === 2 && (
          <>
            <Text style={styles.title}>What&apos;s your name?</Text>
            <Text style={styles.helper}>
              Private — seen only by you, your facilitators, and admins.
            </Text>
            <TextInput
              style={styles.input}
              placeholder="First name"
              value={firstName}
              onChangeText={setFirstName}
            />
            <TextInput
              style={styles.input}
              placeholder="Last name"
              value={lastName}
              onChangeText={setLastName}
            />
          </>
        )}

        {step === 3 && (
          <>
            <Text style={styles.title}>Pick your @username</Text>
            <Text style={styles.helper}>
              This is the only name other students see. Don&apos;t use your real name or phone number.
            </Text>
            <View style={styles.usernameRow}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="SwiftBeaver42"
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
              />
              <Pressable
                style={styles.shuffleBtn}
                onPress={() => setUsername(randomUsername())}
              >
                <Text style={styles.shuffleText}>Shuffle</Text>
              </Pressable>
            </View>
            {usernameStatus.checked && (
              <Text
                style={[
                  styles.availability,
                  {
                    color: usernameStatus.available
                      ? colors.success
                      : colors.error,
                  },
                ]}
              >
                {usernameStatus.available
                  ? `@${username.trim().replace(/^@/, '')} is available!`
                  : usernameStatus.reason}
              </Text>
            )}
          </>
        )}

        {step === 4 && (
          <>
            <Text style={styles.title}>How old are you?</Text>
            <View style={styles.optionGrid}>
              {AGE_BANDS.map((b) => (
                <Pressable
                  key={b.key}
                  style={[
                    styles.choicePill,
                    ageBand === b.key && styles.choicePillActive,
                  ]}
                  onPress={() => setAgeBand(b.key)}
                >
                  <Text
                    style={[
                      styles.choiceText,
                      ageBand === b.key && styles.choiceTextActive,
                    ]}
                  >
                    {b.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        {step === 5 && (
          <>
            <Text style={styles.title}>Privacy &amp; Data Consent</Text>
            <Text style={styles.body}>
              • Facilitators and admins see your name for attendance and certificates.{'\n'}
              • Other students see only your @username and beaver avatar.{'\n'}
              • EcoScan photos are seen only by facilitators and admins.{'\n'}
              • We never collect your home address, GPS location, or email.
            </Text>
            <Pressable
              onPress={() => setShowPrivacyModal(true)}
              style={styles.linkBtn}
            >
              <Text style={styles.linkText}>Read full privacy notice →</Text>
            </Pressable>
            {ageBand !== '18_PLUS' && (
              <Text style={styles.guardianNote}>
                Please read this with a parent, guardian, or teacher.
              </Text>
            )}
            <Pressable
              style={styles.checkRow}
              onPress={() => setAgreed((v) => !v)}
            >
              <View style={[styles.checkbox, agreed && styles.checkboxChecked]}>
                {agreed && <Text style={styles.checkmark}>✓</Text>}
              </View>
              <Text style={styles.checkLabel}>I have read and agree</Text>
            </Pressable>
          </>
        )}

        {step === 6 && (
          <>
            <Text style={styles.title}>Join your school</Text>
            <Text style={styles.helper}>
              Enter the join code from your facilitator (e.g. FEST-2026), or pick a school below.
            </Text>
            <TextInput
              style={styles.input}
              placeholder="FEST-2026"
              autoCapitalize="characters"
              value={joinCode}
              onChangeText={setJoinCode}
            />
            {schools.map((s) => (
              <View key={s.id} style={styles.schoolGroup}>
                <Text style={styles.schoolLabel}>{s.name}</Text>
                <View style={styles.optionGrid}>
                  {s.cohorts.map((c) => (
                    <Pressable
                      key={c.id}
                      style={[
                        styles.choicePill,
                        selectedCohortId === c.id && styles.choicePillActive,
                      ]}
                      onPress={() => {
                        setJoinCode('');
                        setSelectedCohortId(c.id);
                      }}
                    >
                      <Text
                        style={[
                          styles.choiceText,
                          selectedCohortId === c.id && styles.choiceTextActive,
                        ]}
                      >
                        {c.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
          </>
        )}

        {step === 7 && (
          <>
            <Text style={styles.title}>Pick your Eco-Beaver</Text>
            <View style={styles.avatarGrid}>
              {AVATAR_IDS.map((id) => (
                <Pressable
                  key={id}
                  onPress={() => setAvatarId(id)}
                  style={[
                    styles.avatarOption,
                    avatarId === id && styles.avatarSelected,
                  ]}
                >
                  <BeaverAvatar avatarId={id} size={64} />
                </Pressable>
              ))}
            </View>
          </>
        )}

        {step === 8 && (
          <>
            <Text style={styles.optionalTag}>Optional</Text>
            <Text style={styles.title}>Chess experience</Text>
            {CHESS_LEVELS.map((l) => (
              <Pressable
                key={l.key}
                style={[
                  styles.listChoice,
                  chessLevel === l.key && styles.choicePillActive,
                ]}
                onPress={() => setChessLevel(l.key)}
              >
                <Text
                  style={[
                    styles.choiceText,
                    chessLevel === l.key && styles.choiceTextActive,
                  ]}
                >
                  {l.label}
                </Text>
              </Pressable>
            ))}
          </>
        )}

        {step === 9 && (
          <>
            <Text style={styles.optionalTag}>Optional</Text>
            <Text style={styles.title}>What&apos;s your first goal?</Text>
            {FIRST_GOALS.map((g) => (
              <Pressable
                key={g.key}
                style={[
                  styles.listChoice,
                  firstGoal === g.key && styles.choicePillActive,
                ]}
                onPress={() => setFirstGoal(g.key)}
              >
                <Text
                  style={[
                    styles.choiceText,
                    firstGoal === g.key && styles.choiceTextActive,
                  ]}
                >
                  {g.label}
                </Text>
              </Pressable>
            ))}
          </>
        )}

        {step === 10 && (
          <>
            <Text style={styles.optionalTag}>Optional</Text>
            <Text style={styles.title}>Daily practice reminder</Text>
            <View style={styles.optionGrid}>
              {REMINDER_TIMES.map((t) => (
                <Pressable
                  key={t}
                  style={[
                    styles.choicePill,
                    reminderTime === t && styles.choicePillActive,
                  ]}
                  onPress={() => setReminderTime(t)}
                >
                  <Text
                    style={[
                      styles.choiceText,
                      reminderTime === t && styles.choiceTextActive,
                    ]}
                  >
                    {t === 'none' ? 'No reminders' : t}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        {step === 11 && (
          <View style={styles.finishBox}>
            <BeaverAvatar avatarId={avatarId} size={88} />
            <Text style={styles.celebrationTitle}>You&apos;re in!</Text>
            <Text style={styles.body}>
              Your Eco-Beaver finished building the dam! Jump straight in and earn your first Eco Points (EP).
            </Text>
          </View>
        )}
      </View>

      <PillButton
        label={step === 11 ? 'Play Starter Puzzle (+25 EP)' : 'Continue'}
        onPress={async () => {
          if (step === 11) {
            onStartStarterPuzzle?.();
          }
          await saveAndNext();
        }}
        loading={busy}
      />
      {step === 11 && (
        <PillButton
          label="Go to Home"
          variant="ghost"
          onPress={saveAndNext}
        />
      )}
      {step >= 8 && step <= 10 && (
        <PillButton
          label="Skip for now"
          variant="ghost"
          onPress={() => setStep((s) => Math.min(11, s + 1))}
        />
      )}

      <PrivacyNoticeModal
        visible={showPrivacyModal}
        noticeVersion={config?.noticeVersion ?? '1.0'}
        onClose={() => setShowPrivacyModal(false)}
      />
    </View>
  );

  return (
    <AdaptiveScreen keyboardAvoiding>
      <TwoPane ratio="44-56" left={guideBlock} right={questionBlock} />
    </AdaptiveScreen>
  );
}

const styles = StyleSheet.create({
  compactHeader: {
    gap: spacing.md,
  },
  guideCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.xl,
    gap: spacing.lg,
    ...shadows.card,
  },
  guideBeaver: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.md,
  },
  guideTitle: {
    ...typeScale.cardTitle,
    color: colors.deepGreen,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: { minHeight: 44, justifyContent: 'center' },
  backText: { fontFamily: fonts.button, fontSize: 14, color: colors.forestGreen },
  stepText: { ...typeScale.caption },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.cardLg,
    padding: spacing.xl,
    gap: spacing.md,
    ...shadows.card,
  },
  title: { ...typeScale.screenTitle, color: colors.deepGreen },
  helper: { ...typeScale.body, color: colors.midGrey },
  body: { ...typeScale.body, color: colors.charcoal },
  optionalTag: { fontFamily: fonts.button, fontSize: 12, color: colors.forestGreen },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.lg - 2,
    fontFamily: fonts.body,
    fontSize: 15,
    backgroundColor: colors.offWhite,
    color: colors.charcoal,
  },
  usernameRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  shuffleBtn: {
    backgroundColor: colors.lightGreenTint,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    minHeight: 48,
    justifyContent: 'center',
  },
  shuffleText: { fontFamily: fonts.button, fontSize: 13, color: colors.deepGreen },
  availability: { fontFamily: fonts.button, fontSize: 13 },
  optionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choicePill: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.offWhite,
    minHeight: 44,
    justifyContent: 'center',
  },
  listChoice: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.offWhite,
    minHeight: 44,
    justifyContent: 'center',
  },
  choicePillActive: {
    backgroundColor: colors.forestGreen,
    borderColor: colors.forestGreen,
  },
  choiceText: { fontFamily: fonts.button, fontSize: 14, color: colors.charcoal },
  choiceTextActive: { color: colors.white },
  linkBtn: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontFamily: fonts.button, fontSize: 13, color: colors.forestGreen },
  guardianNote: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.deepGreen,
    backgroundColor: colors.lightGreenTint,
    padding: spacing.md,
    borderRadius: radii.md,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.forestGreen,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  checkboxChecked: { backgroundColor: colors.forestGreen },
  checkmark: { color: colors.white, fontFamily: fonts.button, fontSize: 14 },
  checkLabel: { fontFamily: fonts.button, fontSize: 14, color: colors.charcoal },
  schoolGroup: { gap: spacing.xs },
  schoolLabel: { fontFamily: fonts.button, fontSize: 13, color: colors.charcoal },
  avatarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    justifyContent: 'center',
  },
  avatarOption: {
    padding: spacing.xs,
    borderRadius: radii.pill,
    borderWidth: 3,
    borderColor: 'transparent',
  },
  avatarSelected: { borderColor: colors.forestGreen },
  finishBox: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg },
  celebrationTitle: { ...typeScale.celebration, color: colors.deepGreen },
});
