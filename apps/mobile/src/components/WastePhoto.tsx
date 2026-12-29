import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { API_BASE_URL, getApiAccessToken } from '../api/client';
import { PillButton } from './PillButton';
import { colors, fonts, radii, spacing } from '../theme';

interface WastePhotoProps {
  logId: string;
  height?: number;
}

/**
 * Loads an authenticated EcoScan waste-log photo via GET /v1/waste-logs/:id/photo
 * and opens a full-screen zoom modal when tapped.
 */
export function WastePhoto({ logId, height = 220 }: WastePhotoProps) {
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    const token = getApiAccessToken();
    const url = `${API_BASE_URL}/waste-logs/${logId}/photo`;

    setLoading(true);
    setFailed(false);

    if (Platform.OS !== 'web') {
      setImageUri(url);
      setLoading(false);
      return;
    }

    fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load image');
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setImageUri(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [logId]);

  const token = getApiAccessToken();
  const source =
    Platform.OS === 'web'
      ? imageUri
        ? { uri: imageUri }
        : undefined
      : imageUri
        ? {
            uri: imageUri,
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          }
        : undefined;

  return (
    <>
      <Pressable
        onPress={() => source && !failed && setZoomed(true)}
        accessibilityRole="button"
        accessibilityLabel="Inspect waste log photo"
        style={[styles.box, { height }]}
      >
        {loading ? (
          <ActivityIndicator color={colors.forestGreen} />
        ) : failed || !source ? (
          <Text style={styles.fallback}>Photo unavailable</Text>
        ) : (
          <>
            <Image
              source={source}
              style={styles.img}
              resizeMode="cover"
              onError={() => setFailed(true)}
            />
            <View style={styles.zoomBadge}>
              <Text style={styles.zoomText}>Tap to zoom</Text>
            </View>
          </>
        )}
      </Pressable>

      <Modal
        visible={zoomed}
        transparent
        animationType="fade"
        onRequestClose={() => setZoomed(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {source && (
              <Image
                source={source}
                style={styles.zoomedImg}
                resizeMode="contain"
              />
            )}
            <PillButton label="Close Photo" onPress={() => setZoomed(false)} />
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    borderRadius: radii.card,
    backgroundColor: colors.offWhite,
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  img: {
    width: '100%',
    height: '100%',
  },
  fallback: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.midSlateGrey,
  },
  zoomBadge: {
    position: 'absolute',
    right: spacing.sm,
    bottom: spacing.sm,
    backgroundColor: 'rgba(15, 76, 42, 0.85)',
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  zoomText: {
    fontFamily: fonts.button,
    fontSize: 11,
    color: colors.white,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    backgroundColor: colors.white,
    borderRadius: radii.cardLg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  zoomedImg: {
    width: '100%',
    height: 420,
  },
});
