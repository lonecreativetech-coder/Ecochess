import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing, typeScale } from '../theme';
import { PillButton } from './PillButton';

export function PrivacyNoticeModal({
  visible,
  noticeVersion = '1.0',
  onClose,
}: {
  visible: boolean;
  noticeVersion?: string;
  onClose: () => void;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>
            EcoChess Privacy Notice (v{noticeVersion})
          </Text>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
            <Text style={styles.heading}>1. What we collect</Text>
            <Text style={styles.text}>
              • Your phone number (for OTP sign-in only).{'\n'}
              • Your first and last name (private — used only by facilitators and admins for rosters, event attendance, and certificates).{'\n'}
              • Your public @username and illustrated Eco-Beaver avatar.{'\n'}
              • Your age band, school/cohort, learning progress, and EcoScan sachet photos.
            </Text>

            <Text style={styles.heading}>2. Who sees what</Text>
            <Text style={styles.text}>
              • Other students see only your @username, avatar, and Eco Points (EP).{'\n'}
              • EcoScan photos are seen only by your school&apos;s facilitators and EcoChess admins — never by other students.
            </Text>

            <Text style={styles.heading}>3. What we never collect</Text>
            <Text style={styles.text}>
              We never ask for your email, home address, exact GPS location, or health information.
            </Text>

            <Text style={styles.heading}>4. Deleting your data</Text>
            <Text style={styles.text}>
              You can request account and data deletion any time from Profile → Privacy &amp; Account. Accounts enter a 30-day grace period before personal data is permanently anonymized.
            </Text>
          </ScrollView>
          <PillButton label="Close" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '82%',
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.cardLg,
    borderTopRightRadius: radii.cardLg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  title: {
    ...typeScale.screenTitle,
    color: colors.deepGreen,
  },
  scroll: {
    maxHeight: 360,
  },
  body: {
    gap: spacing.sm,
  },
  heading: {
    ...typeScale.cardTitle,
    color: colors.charcoal,
    marginTop: spacing.xs,
  },
  text: {
    ...typeScale.body,
    color: colors.midGrey,
  },
});
