import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { apiRequest, ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AdaptiveScreen } from '../components/AdaptiveScreen';
import { BeaverAvatar } from '../components/BeaverAvatar';
import { PillButton } from '../components/PillButton';
import { ProgressBar } from '../components/ProgressBar';
import { useMotionBudget } from '../hooks/useMotionBudget';
import { colors, fonts, radii, shadows, spacing, typeScale } from '../theme';

interface LessonCard {
  type: 'text' | 'multiple_choice';
  body?: string;
  question?: string;
  options?: string[];
  answer?: string;
}

interface LessonDetail {
  id: string;
  title: string;
  track: 'CHESS_TACTICS' | 'ECO_LITERACY';
  xpValue: number;
  completed: boolean;
  contentPayload: { cards?: LessonCard[] };
}

function LessonVectorDiagram({ track }: { track: 'CHESS_TACTICS' | 'ECO_LITERACY' }) {
  if (track === 'CHESS_TACTICS') {
    return (
      <Svg width="140" height="100" viewBox="0 0 140 100" style={{ alignSelf: 'center', marginBottom: 16 }}>
        <Rect x="20" y="10" width="25" height="25" fill={colors.boardLight} />
        <Rect x="45" y="10" width="25" height="25" fill={colors.boardDark} />
        <Rect x="70" y="10" width="25" height="25" fill={colors.boardLight} />
        <Rect x="95" y="10" width="25" height="25" fill={colors.boardDark} />
        <Rect x="20" y="35" width="25" height="25" fill={colors.boardDark} />
        <Rect x="45" y="35" width="25" height="25" fill={colors.boardLight} />
        <Rect x="70" y="35" width="25" height="25" fill={colors.boardDark} />
        <Rect x="95" y="35" width="25" height="25" fill={colors.boardLight} />
        <Rect x="20" y="60" width="25" height="25" fill={colors.boardLight} />
        <Rect x="45" y="60" width="25" height="25" fill={colors.boardDark} />
        <Rect x="70" y="60" width="25" height="25" fill={colors.boardLight} />
        <Rect x="95" y="60" width="25" height="25" fill={colors.boardDark} />
        <Line x1="57" y1="72" x2="32" y2="22" stroke={colors.forestGreen} strokeWidth="2.5" strokeDasharray="4,3" />
        <Line x1="57" y1="72" x2="82" y2="22" stroke={colors.forestGreen} strokeWidth="2.5" strokeDasharray="4,3" />
        <Circle cx="57" cy="72" r="8" fill={colors.forestGreen} />
        <Circle cx="32" cy="22" r="7" fill={colors.charcoal} />
        <Circle cx="82" cy="22" r="7" fill={colors.charcoal} />
      </Svg>
    );
  }
  return (
    <Svg width="160" height="100" viewBox="0 0 160 100" style={{ alignSelf: 'center', marginBottom: 16 }}>
      <Rect x="16" y="20" width="40" height="56" rx="6" fill="#CFE8F5" stroke={colors.deepGreen} strokeWidth="2" />
      <Path d="M24 36 L38 48 L26 60" stroke={colors.deepGreen} strokeWidth="1.5" fill="none" />
      <Path d="M68 48 L92 48 M86 42 L92 48 L86 54" stroke={colors.forestGreen} strokeWidth="3" fill="none" strokeLinecap="round" />
      <Path d="M108 76 L136 76 L132 68 L112 68 Z M116 68 L118 42 L126 42 L128 68 Z" fill={colors.forestGreen} />
      <Circle cx="122" cy="34" r="9" fill={colors.forestGreen} />
    </Svg>
  );
}

export function LessonScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { user, refreshProfile } = useAuth();
  const { reduceMotion, maxConfetti } = useMotionBudget();
  const lessonId: string = route.params?.lessonId;

  const [lesson, setLesson] = useState<LessonDetail | null>(null);
  const [index, setIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [answeredCorrectly, setAnsweredCorrectly] = useState<Record<number, boolean>>({});
  const [completing, setCompleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<{
    epAwarded: number;
    streakCount: number;
    rankedUp: boolean;
    rankName: string;
  } | null>(null);

  const shakeX = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  useEffect(() => {
    (async () => {
      try {
        const res = await apiRequest<LessonDetail>(`/lessons/${lessonId}`);
        setLesson(res.data);
      } catch {
        setErrorMsg('Could not load lesson. Please go back and try again.');
      }
    })();
  }, [lessonId, navigation]);

  if (!lesson) {
    return (
      <AdaptiveScreen scroll={false} contentStyle={styles.center}>
        {errorMsg ? (
          <View style={{ gap: spacing.md, alignItems: 'center' }}>
            <Text style={styles.retryHint}>{errorMsg}</Text>
            <PillButton label="Go Back" variant="secondary" onPress={() => navigation.goBack()} />
          </View>
        ) : (
          <ActivityIndicator size="large" color={colors.forestGreen} />
        )}
      </AdaptiveScreen>
    );
  }

  if (celebration) {
    return (
      <AdaptiveScreen scroll={false} contentStyle={styles.celebrationWrap}>
        {maxConfetti > 0 && (
          <View style={styles.confettiRow}>
            {Array.from({ length: Math.min(maxConfetti, 12) }).map((_, i) => (
              <View
                key={i}
                style={[
                  styles.confettiDot,
                  {
                    backgroundColor:
                      i % 3 === 0
                        ? colors.forestGreen
                        : i % 3 === 1
                          ? colors.tierDamBuilder
                          : colors.tierSprout,
                  },
                ]}
              />
            ))}
          </View>
        )}
        <BeaverAvatar avatarId={user?.avatarId} size={96} />
        <Text style={styles.celebrationTitle}>
          {celebration.rankedUp
            ? `Rank Up: ${celebration.rankName}!`
            : 'Lesson Complete!'}
        </Text>
        <Text style={styles.epCount}>+{celebration.epAwarded} EP</Text>
        <Text style={styles.streakLine}>
          Streak: 🔥 {celebration.streakCount} days
        </Text>
        <PillButton
          label="Continue"
          onPress={() => navigation.goBack()}
          style={{ width: '100%' }}
        />
      </AdaptiveScreen>
    );
  }

  const cards = lesson.contentPayload?.cards ?? [
    { type: 'text' as const, body: lesson.title },
  ];
  const current = cards[index];
  const isLast = index === cards.length - 1;
  const requiresCorrectQuiz =
    current.type === 'multiple_choice' && !answeredCorrectly[index];

  const handleSelectOption = (opt: string) => {
    setSelectedOption(opt);
    const isCorrect = opt === current.answer;
    if (isCorrect) {
      setAnsweredCorrectly((prev) => ({ ...prev, [index]: true }));
      if (user?.hapticsEnabled && Platform.OS !== 'web') {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        ).catch(() => {});
      }
    } else if (!reduceMotion) {
      shakeX.value = withSequence(
        withTiming(-8, { duration: 60 }),
        withTiming(8, { duration: 60 }),
        withTiming(-6, { duration: 60 }),
        withTiming(0, { duration: 60 }),
      );
    }
  };

  const handleComplete = async () => {
    setCompleting(true);
    try {
      const res = await apiRequest<{
        alreadyCompleted: boolean;
        xpAwarded: number;
        progress: {
          streakCount: number;
          rankedUp: boolean;
          rank: { name: string };
        };
      }>(`/lessons/${lesson.id}/complete`, { method: 'POST' });
      await refreshProfile();
      if (user?.hapticsEnabled && Platform.OS !== 'web') {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        ).catch(() => {});
      }
      setCelebration({
        epAwarded: res.data.xpAwarded,
        streakCount: res.data.progress.streakCount,
        rankedUp: res.data.progress.rankedUp,
        rankName: res.data.progress.rank.name,
      });
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Could not complete.';
      setErrorMsg(msg);
    } finally {
      setCompleting(false);
    }
  };

  return (
    <AdaptiveScreen scroll contentStyle={styles.container}>
      <View style={styles.top}>
        <Text style={styles.progress}>
          Card {index + 1} of {cards.length}
        </Text>
        <ProgressBar
          progress={(index + 1) / cards.length}
          reduceMotion={reduceMotion}
        />
        <View style={styles.damRow}>
          {cards.map((_, idx) => (
            <View
              key={idx}
              style={[
                styles.damStick,
                idx <= index && styles.damStickPlaced,
              ]}
            />
          ))}
        </View>
        <Text style={styles.title}>{lesson.title}</Text>
      </View>

      <Animated.View style={[styles.card, shakeStyle]}>
        {current.type === 'multiple_choice' ? (
          <>
            <Text style={styles.cardBody}>{current.question}</Text>
            <View style={styles.options}>
              {(current.options ?? []).map((opt) => {
                const chosen = selectedOption === opt;
                const correct = chosen && opt === current.answer;
                return (
                  <Pressable
                    key={opt}
                    style={[
                      styles.optionBtn,
                      chosen && {
                        borderColor: correct ? colors.success : colors.error,
                        backgroundColor: correct
                          ? colors.successLight
                          : colors.dangerLight,
                      },
                    ]}
                    onPress={() => handleSelectOption(opt)}
                  >
                    <Text style={styles.optionText}>{opt}</Text>
                  </Pressable>
                );
              })}
            </View>
            {selectedOption && selectedOption !== current.answer && (
              <Text style={styles.retryHint}>
                Not quite — try another answer!
              </Text>
            )}
            {answeredCorrectly[index] && (
              <Text style={styles.correctHint}>
                Correct! You can continue to the next card.
              </Text>
            )}
          </>
        ) : (
          <>
            <LessonVectorDiagram track={lesson.track} />
            <Text style={styles.cardBody}>{current.body}</Text>
          </>
        )}
      </Animated.View>

      {errorMsg && (
        <Text style={[styles.retryHint, { textAlign: 'center' }]}>{errorMsg}</Text>
      )}

      <View style={styles.navRow}>
        <PillButton
          label="← Back"
          variant="secondary"
          disabled={index === 0}
          onPress={() => {
            setSelectedOption(null);
            setErrorMsg(null);
            setIndex((i) => Math.max(0, i - 1));
          }}
        />
        <View style={{ flex: 1 }}>
          {isLast ? (
            <PillButton
              label="Complete Lesson ✓"
              loading={completing}
              disabled={requiresCorrectQuiz}
              onPress={handleComplete}
            />
          ) : (
            <PillButton
              label="Next →"
              disabled={requiresCorrectQuiz}
              onPress={() => {
                setSelectedOption(null);
                setErrorMsg(null);
                setIndex((i) => i + 1);
              }}
            />
          )}
        </View>
      </View>
    </AdaptiveScreen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  celebrationWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
  },
  celebrationTitle: {
    ...typeScale.celebration,
    color: colors.deepGreen,
    textAlign: 'center',
  },
  epCount: {
    fontFamily: fonts.celebration,
    fontSize: 36,
    color: colors.forestGreen,
  },
  streakLine: {
    ...typeScale.cardTitle,
    color: colors.charcoal,
  },
  container: {
    flex: 1,
    justifyContent: 'space-between',
  },
  top: { gap: spacing.sm },
  progress: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.forestGreen,
  },
  title: {
    ...typeScale.screenTitle,
    color: colors.deepGreen,
  },
  card: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: radii.cardLg,
    padding: spacing.xl,
    justifyContent: 'center',
    ...shadows.card,
  },
  cardBody: {
    fontFamily: fonts.cardTitle,
    fontSize: 18,
    lineHeight: 26,
    color: colors.charcoal,
  },
  options: { marginTop: spacing.lg, gap: spacing.sm },
  optionBtn: {
    minHeight: 48,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.offWhite,
    justifyContent: 'center',
  },
  optionText: {
    fontFamily: fonts.button,
    fontSize: 15,
    color: colors.charcoal,
  },
  retryHint: {
    marginTop: spacing.md,
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.error,
  },
  correctHint: {
    marginTop: spacing.md,
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.success,
  },
  navRow: { flexDirection: 'row', gap: spacing.md },
  damRow: {
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
  },
  damStick: {
    flex: 1,
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.hairline,
  },
  damStickPlaced: {
    backgroundColor: colors.tierDamBuilder,
  },
  confettiRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  confettiDot: {
    width: 10,
    height: 10,
    borderRadius: radii.pill,
  },
});
