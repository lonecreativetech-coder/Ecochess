import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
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
import { AVATAR_IDS, BeaverAvatar } from '../components/BeaverAvatar';
import { PillButton } from '../components/PillButton';
import { PrivacyNoticeModal } from '../components/PrivacyNoticeModal';
import { RankBadge } from '../components/RankBadge';
import { ScreenContainer } from '../components/ScreenContainer';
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
    try {
      await apiRequest('/users/me', { method: 'PATCH', body: patch });
      await refreshProfile();
    } catch {
      // ignore
    }
  };

  const requestDeleteOtp = async () => {
    setBusy(true);
    try {
      await apiRequest('/auth/otp/request', {
        method: 'POST',
        body: { phone: user.phone },
      });
      setDeleteOtpSent(true);
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof ApiClientError ? err.message : 'Could not send OTP.',
      );
    } finally {
      setBusy(false);
    }
  };

  const confirmDeletion = async () => {
    if (deleteCode.trim().length !== 6) {
      Alert.alert('Code required', 'Enter the 6-digit OTP code.');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/users/me', {
        method: 'DELETE',
        body: { code: deleteCode.trim() },
      });
      setShowDelete(false);
      await signOut();
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof ApiClientError ? err.message : 'Deletion failed.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenContainer>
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
          {AVATAR_IDS.map((id) => (
            <Pressable
              key={id}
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

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Settings</Text>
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
        onRequestClose={() => setShowDelete(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Delete Account?</Text>
            <Text style={styles.settingLabel}>
              Your account will enter a 30-day grace period before personal data is permanently anonymized.
            </Text>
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
              onPress={() => setShowDelete(false)}
            />
          </View>
        </View>
      </Modal>
    </ScreenContainer>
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
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
  },
  settingLabel: { ...typeScale.body, color: colors.charcoal },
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
});
