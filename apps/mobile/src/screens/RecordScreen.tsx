import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { apiRequest, ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { PillButton } from '../components/PillButton';
import { ScreenContainer } from '../components/ScreenContainer';
import { StatusChip } from '../components/StatusChip';
import { colors, fonts, radii, shadows, spacing, typeScale } from '../theme';

interface WasteLogItem {
  id: string;
  bagCount: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewNote: string | null;
  gpAwarded: number;
  epAwarded: number;
  createdAt: string;
}

export function RecordScreen() {
  const { config } = useAuth();
  const [bagCount, setBagCount] = useState(1);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [logs, setLogs] = useState<WasteLogItem[]>([]);
  const [resubmitTarget, setResubmitTarget] = useState<WasteLogItem | null>(
    null,
  );
  const [resubmitBags, setResubmitBags] = useState(1);
  const [resubmitPhotoUri, setResubmitPhotoUri] = useState<string | null>(null);
  const [submittedBanner, setSubmittedBanner] = useState(false);

  const loadMyLogs = useCallback(async () => {
    try {
      const res = await apiRequest<WasteLogItem[]>('/users/me/waste-logs');
      setLogs(res.data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadMyLogs();
  }, [loadMyLogs]);

  const pickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        'Permission needed',
        'Allow photo access to attach a picture of your collected sachets.',
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
    });

    if (!result.canceled && result.assets[0]) {
      setPhotoUri(result.assets[0].uri);
    }
  };

  const pickResubmitPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
    });
    if (!result.canceled && result.assets[0]) {
      setResubmitPhotoUri(result.assets[0].uri);
    }
  };

  const handleSubmit = async () => {
    if (!photoUri) {
      Alert.alert('Photo required', 'Please select or take a photo first.');
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('bagCount', String(bagCount));
      form.append('photo', {
        uri: photoUri,
        name: 'ecoscan.jpg',
        type: 'image/jpeg',
      } as unknown as Blob);

      await apiRequest('/waste-logs', {
        method: 'POST',
        body: form,
        isFormData: true,
      });

      setPhotoUri(null);
      setBagCount(1);
      setSubmittedBanner(true);
      await loadMyLogs();
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Submission failed.';
      Alert.alert('Error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResubmit = async () => {
    if (!resubmitTarget) return;
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('bagCount', String(resubmitBags));
      if (resubmitPhotoUri) {
        form.append('photo', {
          uri: resubmitPhotoUri,
          name: 'ecoscan-resubmit.jpg',
          type: 'image/jpeg',
        } as unknown as Blob);
      }
      await apiRequest(`/waste-logs/${resubmitTarget.id}/resubmit`, {
        method: 'PATCH',
        body: form,
        isFormData: true,
      });
      setResubmitTarget(null);
      setResubmitPhotoUri(null);
      await loadMyLogs();
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Resubmission failed.';
      Alert.alert('Error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const gpReward = config?.ecoscanGpPerLog ?? 20;
  const epBonus = config?.ecoscanEpBonus ?? 10;

  return (
    <ScreenContainer>
      <Text style={styles.title}>Record (EcoScan)</Text>

      {submittedBanner && (
        <View style={styles.confirmBanner}>
          <StatusChip label="Pending Review" tone="pending" />
          <Text style={styles.confirmText}>
            Sachet batch submitted! Your facilitator will review it soon.
          </Text>
        </View>
      )}

      <View style={styles.card}>
        <Pressable style={styles.photoBox} onPress={pickPhoto}>
          {photoUri ? (
            <Image source={{ uri: photoUri }} style={styles.preview} />
          ) : (
            <Text style={styles.photoPlaceholder}>
              Tap to capture or upload sachet photo
            </Text>
          )}
        </Pressable>

        <Text style={styles.helper}>
          Photograph the sachets only — please keep faces out of the picture. Photos are visible only to facilitators and admins.
        </Text>

        <Text style={styles.label}>Sachet bags collected</Text>
        <View style={styles.stepperRow}>
          <Pressable
            style={styles.stepBtn}
            onPress={() => setBagCount((c) => Math.max(1, c - 1))}
          >
            <Text style={styles.stepBtnText}>−</Text>
          </Pressable>
          <View style={styles.countBox}>
            <Text style={styles.countText}>{bagCount}</Text>
          </View>
          <Pressable
            style={[styles.stepBtn, styles.stepBtnPlus]}
            onPress={() => setBagCount((c) => c + 1)}
          >
            <Text style={[styles.stepBtnText, { color: colors.white }]}>+</Text>
          </Pressable>
        </View>

        <View style={styles.rewardBox}>
          <Text style={styles.rewardText}>
            On approval: +{gpReward} Green Points (GP) + {epBonus} Eco Points (EP) bonus
          </Text>
        </View>

        <PillButton
          label="Submit for Review"
          onPress={handleSubmit}
          loading={submitting}
        />
      </View>

      {logs.length > 0 && (
        <View style={styles.historySection}>
          <Text style={styles.historyTitle}>My Submissions</Text>
          {logs.map((item) => (
            <View key={item.id} style={styles.historyCard}>
              <View style={styles.historyTop}>
                <View>
                  <Text style={styles.historyBags}>{item.bagCount} bags</Text>
                  <Text style={styles.historyDate}>
                    {new Date(item.createdAt).toLocaleDateString()}
                  </Text>
                </View>
                <StatusChip
                  label={
                    item.status === 'APPROVED'
                      ? `Approved · +${item.gpAwarded} GP / +${item.epAwarded} EP`
                      : item.status === 'REJECTED'
                        ? 'Rejected'
                        : 'Pending'
                  }
                  tone={
                    item.status === 'APPROVED'
                      ? 'success'
                      : item.status === 'REJECTED'
                        ? 'error'
                        : 'pending'
                  }
                />
              </View>
              {item.status === 'REJECTED' && (
                <View style={styles.rejectBox}>
                  {item.reviewNote && (
                    <Text style={styles.rejectReason}>
                      Reason: {item.reviewNote}
                    </Text>
                  )}
                  <PillButton
                    label="Edit & Resubmit"
                    variant="secondary"
                    onPress={() => {
                      setResubmitBags(item.bagCount);
                      setResubmitPhotoUri(null);
                      setResubmitTarget(item);
                    }}
                  />
                </View>
              )}
            </View>
          ))}
        </View>
      )}

      <Modal
        visible={resubmitTarget !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setResubmitTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Edit &amp; Resubmit</Text>
            <Pressable style={styles.photoBox} onPress={pickResubmitPhoto}>
              {resubmitPhotoUri ? (
                <Image source={{ uri: resubmitPhotoUri }} style={styles.preview} />
              ) : (
                <Text style={styles.photoPlaceholder}>
                  Tap to replace photo (optional)
                </Text>
              )}
            </Pressable>
            <View style={styles.stepperRow}>
              <Pressable
                style={styles.stepBtn}
                onPress={() => setResubmitBags((c) => Math.max(1, c - 1))}
              >
                <Text style={styles.stepBtnText}>−</Text>
              </Pressable>
              <View style={styles.countBox}>
                <Text style={styles.countText}>{resubmitBags} bags</Text>
              </View>
              <Pressable
                style={[styles.stepBtn, styles.stepBtnPlus]}
                onPress={() => setResubmitBags((c) => c + 1)}
              >
                <Text style={[styles.stepBtnText, { color: colors.white }]}>
                  +
                </Text>
              </Pressable>
            </View>
            <PillButton
              label="Resubmit"
              loading={submitting}
              onPress={handleResubmit}
            />
            <PillButton
              label="Cancel"
              variant="ghost"
              onPress={() => setResubmitTarget(null)}
            />
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: {
    ...typeScale.screenTitle,
    color: colors.deepGreen,
  },
  confirmBanner: {
    backgroundColor: colors.pendingLight,
    borderRadius: radii.card,
    padding: spacing.md,
    gap: spacing.xs,
  },
  confirmText: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.charcoal,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.cardLg,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.card,
  },
  photoBox: {
    height: 170,
    borderRadius: radii.card,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.border,
    backgroundColor: colors.offWhite,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  preview: { width: '100%', height: '100%' },
  photoPlaceholder: {
    fontFamily: fonts.button,
    fontSize: 14,
    color: colors.midGrey,
  },
  helper: {
    ...typeScale.caption,
  },
  label: {
    fontFamily: fonts.button,
    fontSize: 14,
    color: colors.charcoal,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  countBox: {
    flex: 1,
    backgroundColor: colors.offWhite,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    alignItems: 'center',
  },
  countText: {
    fontFamily: fonts.celebration,
    fontSize: 22,
    color: colors.charcoal,
  },
  stepBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnPlus: { backgroundColor: colors.forestGreen },
  stepBtnText: {
    fontFamily: fonts.heading,
    fontSize: 22,
    color: colors.charcoal,
  },
  rewardBox: {
    backgroundColor: colors.lightGreenTint,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  rewardText: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.deepGreen,
  },
  historySection: { gap: spacing.sm },
  historyTitle: {
    ...typeScale.cardTitle,
    color: colors.charcoal,
  },
  historyCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.lg,
    gap: spacing.sm,
    ...shadows.card,
  },
  historyTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  historyBags: {
    fontFamily: fonts.button,
    fontSize: 15,
    color: colors.charcoal,
  },
  historyDate: { ...typeScale.caption },
  rejectBox: { gap: spacing.sm },
  rejectReason: {
    fontFamily: fonts.body,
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
  modalTitle: {
    ...typeScale.screenTitle,
    color: colors.deepGreen,
  },
});
