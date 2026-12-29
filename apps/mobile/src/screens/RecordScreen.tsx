import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { apiRequest, ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AdaptiveScreen } from '../components/AdaptiveScreen';
import { PillButton } from '../components/PillButton';
import { StatusChip } from '../components/StatusChip';
import { TwoPane } from '../components/TwoPane';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { useMotionBudget } from '../hooks/useMotionBudget';
import { colors, fonts, radii, shadows, spacing, typeScale } from '../theme';
import { PLAYFUL_SPRING, STANDARD_TRANSITION_MS } from '../utils/motionPresets';

interface WasteLogItem {
  id: string;
  bagCount: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewNote: string | null;
  resubmissionCount?: number;
  gpAwarded: number;
  epAwarded: number;
  createdAt: string;
}

interface PickedPhoto {
  uri: string;
  mimeType: 'image/jpeg' | 'image/png';
  fileName: string;
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_RESUBMISSIONS = 3;

function parsePickedAsset(
  asset: ImagePicker.ImagePickerAsset,
): { ok: true; photo: PickedPhoto } | { ok: false; error: string } {
  if (typeof asset.fileSize === 'number' && asset.fileSize > MAX_PHOTO_BYTES) {
    return { ok: false, error: 'Photo must be 5 MB or smaller.' };
  }

  const rawMime = (asset.mimeType ?? '').toLowerCase();
  const uriLower = asset.uri.toLowerCase();
  const isPng =
    rawMime === 'image/png' ||
    (!rawMime && uriLower.endsWith('.png'));
  const isJpeg =
    rawMime === 'image/jpeg' ||
    rawMime === 'image/jpg' ||
    (!rawMime && (uriLower.endsWith('.jpg') || uriLower.endsWith('.jpeg')));

  if (rawMime && !isPng && !isJpeg) {
    return { ok: false, error: 'Photo must be a JPEG or PNG image.' };
  }

  const mimeType: 'image/jpeg' | 'image/png' = isPng
    ? 'image/png'
    : 'image/jpeg';
  const ext = isPng ? 'png' : 'jpg';
  return {
    ok: true,
    photo: {
      uri: asset.uri,
      mimeType,
      fileName: `ecoscan.${ext}`,
    },
  };
}

async function appendPhotoToForm(
  form: FormData,
  photo: PickedPhoto,
): Promise<void> {
  if (Platform.OS === 'web') {
    const resp = await fetch(photo.uri);
    const blob = await resp.blob();
    if (blob.size > MAX_PHOTO_BYTES) {
      throw new ApiClientError(
        'PHOTO_TOO_LARGE',
        'Photo must be 5 MB or smaller.',
        400,
      );
    }
    form.append('photo', blob, photo.fileName);
    return;
  }

  form.append('photo', {
    uri: photo.uri,
    name: photo.fileName,
    type: photo.mimeType,
  } as unknown as Blob);
}

export function RecordScreen() {
  const { config, refreshProfile } = useAuth();
  const [bagCount, setBagCount] = useState(1);
  const [pickedPhoto, setPickedPhoto] = useState<PickedPhoto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [logs, setLogs] = useState<WasteLogItem[]>([]);
  const [resubmitTarget, setResubmitTarget] = useState<WasteLogItem | null>(
    null,
  );
  const [resubmitBags, setResubmitBags] = useState(1);
  const [resubmitPhoto, setResubmitPhoto] = useState<PickedPhoto | null>(null);
  const [resubmitError, setResubmitError] = useState<string | null>(null);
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

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadMyLogs(), refreshProfile().catch(() => null)]);
    setRefreshing(false);
  };

  const launchPicker = async (
    source: 'camera' | 'library',
    onSelect: (p: PickedPhoto) => void,
    onError: (msg: string | null) => void,
  ) => {
    onError(null);
    const perm =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!perm.granted) {
      onError(
        source === 'camera'
          ? 'Allow camera access to take a sachet photo.'
          : 'Allow photo library access to choose a sachet photo.',
      );
      return;
    }

    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: 0.7,
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.7,
          });

    if (result.canceled || !result.assets[0]) return;
    const parsed = parsePickedAsset(result.assets[0]);
    if (!parsed.ok) {
      onError(parsed.error);
      return;
    }
    onSelect(parsed.photo);
  };

  const handleSubmit = async () => {
    setFormError(null);
    if (!pickedPhoto) {
      setFormError('Take or choose a sachet photo before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('bagCount', String(bagCount));
      await appendPhotoToForm(form, pickedPhoto);

      await apiRequest('/waste-logs', {
        method: 'POST',
        body: form,
        isFormData: true,
      });

      setPickedPhoto(null);
      setBagCount(1);
      setSubmittedBanner(true);
      await loadMyLogs();
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Submission failed.';
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResubmit = async () => {
    if (!resubmitTarget) return;
    setResubmitError(null);
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('bagCount', String(resubmitBags));
      if (resubmitPhoto) {
        await appendPhotoToForm(form, resubmitPhoto);
      }
      await apiRequest(`/waste-logs/${resubmitTarget.id}/resubmit`, {
        method: 'PATCH',
        body: form,
        isFormData: true,
      });
      setResubmitTarget(null);
      setResubmitPhoto(null);
      await loadMyLogs();
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Resubmission failed.';
      setResubmitError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const gpReward = config?.ecoscanGpPerLog ?? 20;
  const epBonus = config?.ecoscanEpBonus ?? 10;
  const maxSachets = config?.ecoscanMaxSachetsPerLog ?? 100;
  const layout = useAdaptiveLayout();
  const { reduceMotion } = useMotionBudget();
  const dropY = useSharedValue(0);
  const dropOpacity = useSharedValue(1);

  useEffect(() => {
    if (!submittedBanner) return;
    if (reduceMotion) {
      dropY.value = 0;
      dropOpacity.value = 1;
      return;
    }
    dropY.value = -14;
    dropOpacity.value = 0;
    dropY.value = withSpring(0, PLAYFUL_SPRING);
    dropOpacity.value = withTiming(1, { duration: STANDARD_TRANSITION_MS });
  }, [submittedBanner, reduceMotion, dropY, dropOpacity]);

  const sachetDropStyle = useAnimatedStyle(() => ({
    opacity: dropOpacity.value,
    transform: [{ translateY: dropY.value }],
  }));

  const submitPane = (
    <View style={{ gap: spacing.lg }}>
      <Text style={[styles.title, layout.typeScale.screenTitle]}>
        Record (EcoScan)
      </Text>

      {submittedBanner && (
        <Animated.View style={[styles.confirmBanner, sachetDropStyle]}>
          <StatusChip label="Pending Review" tone="pending" />
          <Text style={styles.confirmText}>
            Sachet batch submitted! Your facilitator will review it soon.
          </Text>
        </Animated.View>
      )}

      <View style={styles.card}>
        <Pressable
          style={styles.photoBox}
          accessibilityRole="button"
          accessibilityLabel="Choose sachet photo"
          onPress={() =>
            launchPicker('library', setPickedPhoto, setFormError)
          }
        >
          {pickedPhoto ? (
            <Image source={{ uri: pickedPhoto.uri }} style={styles.preview} />
          ) : (
            <Text style={styles.photoPlaceholder}>
              Tap to capture or upload sachet photo
            </Text>
          )}
        </Pressable>

        <View style={styles.pickerRow}>
          <View style={{ flex: 1 }}>
            <PillButton
              label="Take Photo"
              variant="secondary"
              onPress={() =>
                launchPicker('camera', setPickedPhoto, setFormError)
              }
            />
          </View>
          <View style={{ flex: 1 }}>
            <PillButton
              label="Choose Photo"
              variant="secondary"
              onPress={() =>
                launchPicker('library', setPickedPhoto, setFormError)
              }
            />
          </View>
        </View>

        <Text style={styles.helper}>
          Photograph the sachets only — please keep faces out of the picture. Photos are visible only to facilitators and admins (JPEG/PNG, max 5 MB).
        </Text>

        <Text style={styles.label}>Sachet bags collected (max {maxSachets})</Text>
        <View style={styles.stepperRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Decrease bag count"
            style={[styles.stepBtn, { minWidth: layout.minTarget, minHeight: layout.minTarget }]}
            onPress={() => setBagCount((c) => Math.max(1, c - 1))}
          >
            <Text style={styles.stepBtnText}>−</Text>
          </Pressable>
          <View style={styles.countBox}>
            <Text style={styles.countText}>{bagCount}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Increase bag count"
            style={[styles.stepBtn, styles.stepBtnPlus, { minWidth: layout.minTarget, minHeight: layout.minTarget }]}
            onPress={() => setBagCount((c) => Math.min(maxSachets, c + 1))}
          >
            <Text style={[styles.stepBtnText, { color: colors.white }]}>+</Text>
          </Pressable>
        </View>

        <View style={styles.quickAddRow}>
          {[5, 10, 25].map((delta) => (
            <Pressable
              key={delta}
              accessibilityRole="button"
              accessibilityLabel={`Add ${delta} bags`}
              style={[styles.quickChip, { minHeight: layout.minTarget }]}
              onPress={() => setBagCount((c) => Math.min(maxSachets, c + delta))}
            >
              <Text style={styles.quickChipText}>+{delta}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.rewardBox}>
          <Text style={styles.rewardText}>
            On approval: +{gpReward} Green Points (GP) + {epBonus} Eco Points (EP) bonus
          </Text>
        </View>

        {formError && (
          <View style={styles.errorBanner} accessibilityRole="alert">
            <Text style={styles.errorText}>{formError}</Text>
          </View>
        )}

        <PillButton
          label="Submit for Review"
          onPress={handleSubmit}
          loading={submitting}
        />
      </View>
    </View>
  );

  const historyPane = (
    <View style={styles.historySection}>
      <Text style={styles.historyTitle}>My Submissions</Text>
      {logs.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.helper}>
            No EcoScan submissions yet. Snap a sachet photo and submit your first batch!
          </Text>
        </View>
      ) : (
        logs.map((item) => {
          const usedRetries = item.resubmissionCount ?? 0;
          const canRetry = usedRetries < MAX_RESUBMISSIONS;
          return (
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
                  <Text style={styles.historyDate}>
                    Resubmissions remaining: {Math.max(0, MAX_RESUBMISSIONS - usedRetries)} of {MAX_RESUBMISSIONS}
                  </Text>
                  <PillButton
                    label={canRetry ? 'Edit & Resubmit' : 'Resubmission Limit Reached'}
                    variant="secondary"
                    disabled={!canRetry}
                    onPress={() => {
                      setResubmitBags(Math.min(maxSachets, item.bagCount));
                      setResubmitPhoto(null);
                      setResubmitError(null);
                      setResubmitTarget(item);
                    }}
                  />
                </View>
              )}
            </View>
          );
        })
      )}
    </View>
  );

  return (
    <AdaptiveScreen refreshing={refreshing} onRefresh={onRefresh}>
      <TwoPane ratio="50-50" left={submitPane} right={historyPane} />

      <Modal
        visible={resubmitTarget !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setResubmitTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Edit &amp; Resubmit</Text>
            <Pressable
              style={styles.photoBox}
              accessibilityRole="button"
              accessibilityLabel="Replace sachet photo"
              onPress={() =>
                launchPicker('library', setResubmitPhoto, setResubmitError)
              }
            >
              {resubmitPhoto ? (
                <Image
                  source={{ uri: resubmitPhoto.uri }}
                  style={styles.preview}
                />
              ) : (
                <Text style={styles.photoPlaceholder}>
                  Tap to replace photo (optional)
                </Text>
              )}
            </Pressable>
            <View style={styles.pickerRow}>
              <View style={{ flex: 1 }}>
                <PillButton
                  label="Take Photo"
                  variant="secondary"
                  onPress={() =>
                    launchPicker('camera', setResubmitPhoto, setResubmitError)
                  }
                />
              </View>
              <View style={{ flex: 1 }}>
                <PillButton
                  label="Choose Photo"
                  variant="secondary"
                  onPress={() =>
                    launchPicker('library', setResubmitPhoto, setResubmitError)
                  }
                />
              </View>
            </View>
            <View style={styles.stepperRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Decrease bag count"
                style={[styles.stepBtn, { minWidth: layout.minTarget, minHeight: layout.minTarget }]}
                onPress={() => setResubmitBags((c) => Math.max(1, c - 1))}
              >
                <Text style={styles.stepBtnText}>−</Text>
              </Pressable>
              <View style={styles.countBox}>
                <Text style={styles.countText}>{resubmitBags} bags</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Increase bag count"
                style={[styles.stepBtn, styles.stepBtnPlus, { minWidth: layout.minTarget, minHeight: layout.minTarget }]}
                onPress={() =>
                  setResubmitBags((c) => Math.min(maxSachets, c + 1))
                }
              >
                <Text style={[styles.stepBtnText, { color: colors.white }]}>
                  +
                </Text>
              </Pressable>
            </View>
            {resubmitError && (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <Text style={styles.errorText}>{resubmitError}</Text>
              </View>
            )}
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
    </AdaptiveScreen>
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
    color: colors.midSlateGrey,
  },
  pickerRow: {
    flexDirection: 'row',
    gap: spacing.sm,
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
  quickAddRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickChip: {
    flex: 1,
    borderRadius: radii.pill,
    backgroundColor: colors.lightGreenTint,
    borderWidth: 1,
    borderColor: colors.forestGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChipText: {
    fontFamily: fonts.button,
    fontSize: 14,
    color: colors.deepGreen,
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
  errorBanner: {
    backgroundColor: colors.dangerLight,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  errorText: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.error,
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
