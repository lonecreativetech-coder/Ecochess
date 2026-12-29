import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { colors, spacing } from '../theme';
import { OfflineBanner } from './OfflineBanner';

interface AdaptiveScreenProps {
  children: React.ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  keyboardAvoiding?: boolean;
  style?: ViewStyle;
  contentStyle?: ViewStyle;
}

/**
 * Shared v1.3 screen wrapper: applies safe areas, OfflineBanner, responsive
 * horizontal margins (20dp phone / 28dp tablet), and centered 1200dp max width.
 */
export function AdaptiveScreen({
  children,
  scroll = true,
  refreshing = false,
  onRefresh,
  keyboardAvoiding = false,
  style,
  contentStyle,
}: AdaptiveScreenProps) {
  const layout = useAdaptiveLayout();

  const innerStyle: ViewStyle = {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: layout.screenMargin,
    paddingVertical: layout.screenMargin,
    gap: spacing.lg,
  };

  const body = scroll ? (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[innerStyle, contentStyle]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.flex, innerStyle, contentStyle]}>{children}</View>
  );

  return (
    <SafeAreaView style={[styles.safe, style]} edges={['top', 'left', 'right']}>
      <OfflineBanner />
      {keyboardAvoiding ? (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {body}
        </KeyboardAvoidingView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.offWhite,
  },
  flex: {
    flex: 1,
  },
});
