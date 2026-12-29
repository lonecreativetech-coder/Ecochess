import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { apiRequest, ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AdaptiveScreen } from '../components/AdaptiveScreen';
import { BeaverAvatar } from '../components/BeaverAvatar';
import { PillButton } from '../components/PillButton';
import { colors, fonts, radii, shadows, spacing, typeScale } from '../theme';

export function LoginScreen() {
  const { completeOtpLogin } = useAuth();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [countdown, setCountdown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  const handleRequestOtp = async (overridePhone?: string) => {
    const targetPhone = (overridePhone ?? phone).trim();
    if (!targetPhone) {
      setErrorMsg('Enter your phone number to continue.');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      await apiRequest('/auth/otp/request', {
        method: 'POST',
        body: { phone: targetPhone },
      });
      setStep('otp');
      setCountdown(60);
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Could not send OTP.';
      setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (code.trim().length !== 6) {
      setErrorMsg('Enter the 6-digit code.');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await apiRequest<{
        accessToken: string;
        refreshToken: string;
      }>('/auth/otp/verify', {
        method: 'POST',
        body: { phone: phone.trim(), code: code.trim() },
      });
      await completeOtpLogin(res.data.accessToken, res.data.refreshToken);
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Verification failed.';
      setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdaptiveScreen scroll={false} contentStyle={styles.center}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.wrap}
      >
        <View style={styles.card}>
          <View style={styles.brandRow}>
            <BeaverAvatar avatarId="beaver_1" size={52} />
            <View>
              <Text style={styles.brand}>EcoChess</Text>
              <Text style={styles.stepTag}>Step 1 of 11</Text>
            </View>
          </View>
          <Text style={styles.subtitle}>
            Enter your phone number to sign in or create your account.
          </Text>

          {errorMsg && (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          {step === 'phone' ? (
            <>
              <Text style={styles.label}>Phone Number</Text>
              <TextInput
                style={styles.input}
                placeholder="080 123 4567"
                placeholderTextColor={colors.midGrey}
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
                editable={!busy}
              />
              <PillButton
                label="Send OTP Code"
                onPress={() => handleRequestOtp()}
                loading={busy}
              />
              {__DEV__ && (
                <PillButton
                  label="Try Demo Student (08000000001)"
                  variant="secondary"
                  disabled={busy}
                  onPress={() => {
                    setPhone('08000000001');
                    handleRequestOtp('08000000001');
                  }}
                />
              )}
            </>
          ) : (
            <>
              <Text style={styles.label}>
                Enter the 6-digit code sent to {phone}
              </Text>
              <TextInput
                style={[styles.input, styles.codeInput]}
                placeholder="000000"
                placeholderTextColor={colors.midGrey}
                keyboardType="number-pad"
                maxLength={6}
                value={code}
                onChangeText={setCode}
                editable={!busy}
              />
              <PillButton
                label="Verify & Continue"
                onPress={handleVerifyOtp}
                loading={busy}
              />
              <View style={styles.linksRow}>
                <Pressable
                  disabled={countdown > 0 || busy}
                  onPress={() => handleRequestOtp()}
                  style={styles.linkBtn}
                >
                  <Text
                    style={[
                      styles.linkText,
                      countdown > 0 && { color: colors.midGrey },
                    ]}
                  >
                    {countdown > 0 ? `Resend in ${countdown}s` : 'Resend code'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setCode('');
                    setStep('phone');
                  }}
                  style={styles.linkBtn}
                >
                  <Text style={styles.linkText}>Change phone</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </AdaptiveScreen>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
  },
  wrap: {
    width: '100%',
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.cardLg,
    padding: spacing.xl,
    gap: spacing.md,
    ...shadows.card,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  brand: {
    ...typeScale.celebration,
    color: colors.deepGreen,
  },
  stepTag: {
    ...typeScale.caption,
  },
  subtitle: {
    ...typeScale.body,
    color: colors.midGrey,
    marginBottom: spacing.xs,
  },
  label: {
    fontFamily: fonts.button,
    fontSize: 14,
    color: colors.charcoal,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.lg - 2,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.charcoal,
    backgroundColor: colors.offWhite,
  },
  codeInput: {
    textAlign: 'center',
    letterSpacing: 8,
    fontSize: 22,
    fontFamily: fonts.heading,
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
  linksRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  linkBtn: {
    minHeight: 44,
    justifyContent: 'center',
  },
  linkText: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.forestGreen,
  },
});
