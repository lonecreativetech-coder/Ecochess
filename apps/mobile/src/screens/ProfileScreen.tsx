import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { apiRequest, ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AdaptiveScreen } from '../components/AdaptiveScreen';
import { AVATAR_IDS, BeaverAvatar } from '../components/BeaverAvatar';
import { PillButton } from '../components/PillButton';
import { PrivacyNoticeModal } from '../components/PrivacyNoticeModal';
import { RankBadge } from '../components/RankBadge';
import { TwoPane } from '../components/TwoPane';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { useMotionBudget } from '../hooks/useMotionBudget';
import { colors, fonts, radii, shadows, spacing, typeScale } from '../theme';

interface BadgeItem {
  id: string;
  name: string;
  description: string;
  earned: boolean;
}

interface GpTx {
  id: string;
  amount: number;
  description: string;
  createdAt: string;
}

export function ProfileScreen() {
  const { user, consent, refreshProfile, signOut } = useAuth();
  const navigation = useNavigation<any>();
  const layout = useAdaptiveLayout();
  const { funLevel } = useMotionBudget();
  const [badges, setBadges] = useState<BadgeItem[]>([]);
  const [gpHistory, setGpHistory] = useState<GpTx[]>([]);
  const [impact, setImpact] = useState({
    lessons: 0,
    sachets: 0,
    events: 0,
  });
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [deleteOtpSent, setDeleteOtpSent] = useState(false);
  const [deleteCode, setDeleteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [savingSetting, setSavingSetting] = useState(false);
  const [settingError, setSettingError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const closeDeleteModal = () => {
    setShowDelete(false);
    setDeleteOtpSent(false);
    setDeleteCode('');
    setDeleteError(null);
  };

  const load = useCallback(async () => {
    try {
      const [bRes, gRes, progRes, logsRes, evRes] = await Promise.all([
        apiRequest<BadgeItem[]>('/badges'),
        apiRequest<GpTx[]>('/users/me/gp-history'),
        apiRequest<{ lessonsCompleted: number }>('/users/me/progress').catch(
          () => null,
        ),
        apiRequest<Array<{ bagCount: number }>>(
          '/users/me/waste-logs?status=approved',
        ).catch(() => null),
        apiRequest<Array<{ registrationStatus: string | null }>>('/events').catch(
          () => null,
        ),
      ]);
      setBadges(bRes.data);
      setGpHistory(gRes.data);
      const totalBags = (logsRes?.data ?? []).reduce(
        (s, l) => s + l.bagCount,
        0,
      );
      const attended = (evRes?.data ?? []).filter(
        (e) => e.registrationStatus === 'ATTENDED',
      ).length;
      setImpact({
        lessons: progRes?.data?.lessonsCompleted ?? 0,
        sachets: totalBags * 50,
        events: attended,
      });
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!user) return null;

  const updateSetting = async (patch: Record<string, unknown>) => {
    setSettingError(null);
    setSavingSetting(true);
    try {
      await apiRequest('/users/me', { method: 'PATCH', body: patch });
      await refreshProfile();
    } catch (err) {
      setSettingError(
        err instanceof ApiClientError
          ? err.message
          : 'Could not save setting. Please try again.',
      );
    } finally {
      setSavingSetting(false);
    }
  };

  const requestDeleteOtp = async () => {
    setDeleteError(null);
    setBusy(true);
    try {
      await apiRequest('/auth/otp/request', {
        method: 'POST',
        body: { phone: user.phone, purpose: 'DELETE_ACCOUNT' },
      });
      setDeleteOtpSent(true);
    } catch (err) {
      setDeleteError(
        err instanceof ApiClientError ? err.message : 'Could not send OTP.',
      );
    } finally {
      setBusy(false);
    }
  };

  const confirmDeletion = async () => {
    if (deleteCode.trim().length !== 6) {
      setDeleteError('Enter the 6-digit OTP code.');
      return;
    }
    setDeleteError(null);
    setBusy(true);
    try {
      await apiRequest('/users/me', {
        method: 'DELETE',
        body: { code: deleteCode.trim() },
      });
      closeDeleteModal();
      await signOut();
    } catch (err) {
      setDeleteError(
        err instanceof ApiClientError ? err.message : 'Deletion failed.',
      );
    } finally {
      setBusy(false);
    }
  };

  const leftPane = (
    <View style={{ gap: spacing.lg }}>
      <View style={styles.headerCard}>
        <BeaverAvatar avatarId={user.avatarId} size={72} />
        <Text style={styles.username}>@{user.username ?? 'student'}</Text>
        <Text style={styles.privateName}>
          {user.firstName} {user.lastName} (private)
        </Text>
        <RankBadge
          tier={user.rank.tier}
          name={user.rank.name}
          onPress={() => navigation.navigate('BeaversJourney')}
        />
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statVal}>{user.epLifetime.toLocaleString()}</Text>
            <Text style={styles.statLbl}>Eco Points (EP)</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statVal}>{user.gpBalance.toLocaleString()}</Text>
            <Text style={styles.statLbl}>Green Points (GP)</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statVal}>🔥 {user.streakCount}</Text>
            <Text style={styles.statLbl}>Streak</Text>
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>My Impact</Text>
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statVal}>{impact.lessons}</Text>
            <Text style={styles.statLbl}>Lessons</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statVal}>~{impact.sachets}</Text>
            <Text style={styles.statLbl}>Sachets</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statVal}>{impact.events}</Text>
            <Text style={styles.statLbl}>Events</Text>
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Eco-Beaver Avatar</Text>
        <View style={styles.avatarRow}>
          {AVATAR_IDS.map((id, idx) => (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ selected: user.avatarId === id }}
              accessibilityLabel={`Eco-Beaver avatar ${idx + 1}`}
              onPress={() => updateSetting({ avatarId: id })}
              style={[
                styles.avatarPick,
                user.avatarId === id && styles.avatarPickActive,
              ]}
            >
              <BeaverAvatar avatarId={id} size={44} />
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Badges</Text>
        <View style={styles.badgeGrid}>
          {badges.map((b) => (
            <View
              key={b.id}
              style={[styles.badgeItem, !b.earned && styles.badgeLocked]}
            >
              <Text style={styles.badgeName}>{b.name}</Text>
              <Text style={styles.badgeDesc}>{b.description}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );

  const rightPane = (
    <View style={{ gap: spacing.lg }}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Settings</Text>
        {settingError && (
          <View style={styles.errorBanner} accessibilityRole="alert">
            <Text style={styles.errorText}>{settingError}</Text>
          </View>
        )}
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Fun level</Text>
          <View style={styles.funToggleRow}>
            {(['playful', 'calm'] as const).map((lvl) => (
              <Pressable
                key={lvl}
                accessibilityRole="radio"
                accessibilityState={{ selected: funLevel === lvl }}
                accessibilityLabel={`Fun level: ${lvl === 'playful' ? 'Playful' : 'Calm'}`}
                disabled={savingSetting}
                onPress={() => updateSetting({ funLevel: lvl })}
                style={[
                  styles.funChip,
                  funLevel === lvl && styles.funChipActive,
                  savingSetting && { opacity: 0.6 },
                ]}
              >
                <Text
                  style={[
                    styles.funChipText,
                    funLevel === lvl && styles.funChipTextActive,
                  ]}
                >
                  {lvl === 'playful' ? 'Playful' : 'Calm'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Auto-protect my streak</Text>
          <Switch
            value={user.autoProtectStreak}
            onValueChange={(v) => updateSetting({ autoProtectStreak: v })}
            trackColor={{ true: colors.forestGreen }}
          />
        </View>
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Tactile haptics</Text>
          <Switch
            value={user.hapticsEnabled}
            onValueChange={(v) => updateSetting({ hapticsEnabled: v })}
            trackColor={{ true: colors.forestGreen }}
          />
        </View>
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Reduce motion</Text>
          <Switch
            value={user.reduceMotion === true}
            onValueChange={(v) => updateSetting({ reduceMotion: v })}
            trackColor={{ true: colors.forestGreen }}
          />
        </View>
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Sound effects</Text>
          <Switch
            value={user.soundEnabled}
            onValueChange={(v) => updateSetting({ soundEnabled: v })}
            trackColor={{ true: colors.forestGreen }}
          />
        </View>
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Daily reminder</Text>
          <View style={styles.funToggleRow}>
            {(['18:00', '19:00', '20:00', 'off'] as const).map((time) => {
              const value = time === 'off' ? null : time;
              const active = (user.reminderTime ?? null) === value;
              return (
                <Pressable
                  key={time}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Daily reminder ${time === 'off' ? 'off' : `at ${time}`}`}
                  disabled={savingSetting}
                  onPress={() => updateSetting({ reminderTime: value })}
                  style={[
                    styles.funChip,
                    active && styles.funChipActive,
                    savingSetting && { opacity: 0.6 },
                  ]}
                >
                  <Text
                    style={[
                      styles.funChipText,
                      active && styles.funChipTextActive,
                    ]}
                  >
                    {time === 'off' ? 'Off' : time}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {gpHistory.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>GP History</Text>
          {gpHistory.slice(0, 6).map((tx) => (
            <View key={tx.id} style={styles.txRow}>
              <Text style={styles.txDesc}>{tx.description}</Text>
              <Text
                style={[
                  styles.txAmt,
                  { color: tx.amount >= 0 ? colors.success : colors.error },
                ]}
              >
                {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} GP
              </Text>
            </View>
          ))}
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Privacy &amp; Help</Text>
        <Text style={styles.caption}>
          Privacy notice v{consent?.noticeVersion ?? '1.0'} · Accepted
        </Text>
        <Pressable style={styles.linkRow} onPress={() => setShowPrivacy(true)}>
          <Text style={styles.linkText}>Read Privacy Notice →</Text>
        </Pressable>
        <Pressable style={styles.linkRow} onPress={() => setShowHelp(true)}>
          <Text style={styles.linkText}>Help &amp; About EcoChess →</Text>
        </Pressable>
        <Pressable style={styles.linkRow} onPress={() => setShowDelete(true)}>
          <Text style={[styles.linkText, { color: colors.error }]}>
            Request Account &amp; Data Deletion
          </Text>
        </Pressable>
      </View>

      <PillButton label="Sign Out" variant="danger" onPress={signOut} />
      <Pressable
        onPress={signOut}
        style={[styles.notYouBtn, { minHeight: layout.minTarget }]}
      >
        <Text style={styles.linkText}>Not {user.firstName ?? 'you'}? Switch account</Text>
      </Pressable>
    </View>
  );

  return (
    <AdaptiveScreen>
      <TwoPane ratio="50-50" left={leftPane} right={rightPane} />

      <PrivacyNoticeModal
        visible={showPrivacy}
        noticeVersion={consent?.noticeVersion ?? '1.0'}
        onClose={() => setShowPrivacy(false)}
      />

      {/* Help & About Modal */}
      <Modal
        visible={showHelp}
        transparent
        animationType="slide"
        onRequestClose={() => setShowHelp(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>About EcoChess</Text>
            <Text style={styles.settingLabel}>
              • Eco Points (EP): Earned from lessons, puzzles, and EcoScan bonuses. EP moves you up the Beaver&apos;s Journey and leaderboards.{'\n'}
              • Green Points (GP): Earned from verified EcoScan logs and events. Used automatically for Streak Freezes.
            </Text>
            <PillButton label="Got it" onPress={() => setShowHelp(false)} />
          </View>
        </View>
      </Modal>

      {/* Account Deletion Modal */}
      <Modal
        visible={showDelete}
        transparent
        animationType="slide"
        onRequestClose={closeDeleteModal}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Delete Account?</Text>
            <Text style={styles.settingLabel}>
              Your account will enter a 30-day grace period before personal data is permanently anonymized.
            </Text>
            {deleteError && (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <Text style={styles.errorText}>{deleteError}</Text>
              </View>
            )}
            {!deleteOtpSent ? (
              <PillButton
                label="Send Confirmation OTP"
                variant="danger"
                loading={busy}
                onPress={requestDeleteOtp}
              />
            ) : (
              <>
                <TextInput
                  style={styles.input}
                  placeholder="Enter 6-digit OTP"
                  keyboardType="number-pad"
                  maxLength={6}
                  value={deleteCode}
                  onChangeText={setDeleteCode}
                />
                <PillButton
                  label="Confirm Account Deletion"
                  variant="danger"
                  loading={busy}
                  onPress={confirmDeletion}
                />
              </>
            )}
            <PillButton
              label="Cancel"
              variant="ghost"
              disabled={busy}
              onPress={closeDeleteModal}
            />
          </View>
        </View>
      </Modal>
    </AdaptiveScreen>
  );
}

const styles = StyleSheet.create({
  headerCard: {
    backgroundColor: colors.white,
    borderRadius: radii.cardLg,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.xs,
    ...shadows.card,
  },
  username: { ...typeScale.screenTitle, color: colors.deepGreen },
  privateName: { ...typeScale.caption, marginBottom: spacing.xs },
  statsRow: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'space-around',
    marginTop: spacing.md,
  },
  stat: { alignItems: 'center' },
  statVal: { fontFamily: fonts.celebration, fontSize: 22, color: colors.charcoal },
  statLbl: { ...typeScale.caption },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.lg,
    gap: spacing.sm,
    ...shadows.card,
  },
  sectionTitle: { ...typeScale.cardTitle, color: colors.charcoal },
  avatarRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  avatarPick: {
    padding: 2,
    borderRadius: radii.pill,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  avatarPickActive: { borderColor: colors.forestGreen },
  badgeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  badgeItem: {
    width: '48%',
    backgroundColor: colors.lightGreenTint,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  badgeLocked: { backgroundColor: colors.offWhite, opacity: 0.6 },
  badgeName: { fontFamily: fonts.button, fontSize: 13, color: colors.deepGreen },
  badgeDesc: { ...typeScale.caption, marginTop: 2 },
  settingRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
  },
  settingLabel: { ...typeScale.body, color: colors.charcoal, flexShrink: 1 },
  funToggleRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  funChip: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.offWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  funChipActive: {
    backgroundColor: colors.lightGreenTint,
    borderColor: colors.forestGreen,
  },
  funChipText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.midSlateGrey,
  },
  funChipTextActive: {
    fontFamily: fonts.button,
    color: colors.deepGreen,
  },
  notYouBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  txRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  txDesc: { ...typeScale.body, color: colors.charcoal, flex: 1 },
  txAmt: { fontFamily: fonts.button, fontSize: 13 },
  caption: { ...typeScale.caption },
  linkRow: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontFamily: fonts.button, fontSize: 14, color: colors.forestGreen },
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
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
    fontFamily: fonts.body,
    fontSize: 16,
    backgroundColor: colors.offWhite,
    textAlign: 'center',
    letterSpacing: 6,
  },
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
