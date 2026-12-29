import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { PillButton } from '../components/PillButton';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { colors, fonts, radii, spacing, typeScale } from '../theme';

type FrameKind =
  | 'sachet'
  | 'pawn'
  | 'rook'
  | 'knight'
  | 'bishop'
  | 'queen'
  | 'king';

const FRAMES: Array<{ kind: FrameKind; label: string; shortLabel: string }> = [
  { kind: 'sachet', label: 'Pure-water sachet (LDPE 4)', shortLabel: 'Sachet' },
  { kind: 'pawn', label: 'Pawn', shortLabel: 'Pawn' },
  { kind: 'rook', label: 'Rook', shortLabel: 'Rook' },
  { kind: 'knight', label: 'Knight', shortLabel: 'Knight' },
  { kind: 'bishop', label: 'Bishop', shortLabel: 'Bishop' },
  { kind: 'queen', label: 'Queen', shortLabel: 'Queen' },
  { kind: 'king', label: 'King', shortLabel: 'King' },
];

function PieceVector({
  kind,
  size = 110,
  dimmed = false,
}: {
  kind: FrameKind;
  size?: number;
  dimmed?: boolean;
}) {
  const fill = dimmed ? '#D7E6EE' : '#CFE8F5';
  const stroke = dimmed ? '#9CB6C4' : colors.deepGreen;
  const opacity = dimmed ? 0.55 : 1;

  if (kind === 'sachet') {
    return (
      <Svg width={size} height={size} viewBox="0 0 100 100" opacity={opacity}>
        <Rect
          x="22"
          y="16"
          width="56"
          height="70"
          rx="6"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.5"
        />
        <Line x1="22" y1="24" x2="78" y2="24" stroke={stroke} strokeWidth="2" />
        <Line x1="22" y1="78" x2="78" y2="78" stroke={stroke} strokeWidth="2" />
        <Path d="M32 36 L48 50 L36 64" stroke={stroke} strokeWidth="1.8" fill="none" />
        <Path d="M64 34 L52 48 L66 66" stroke={stroke} strokeWidth="1.8" fill="none" />
      </Svg>
    );
  }

  const paths: Record<Exclude<FrameKind, 'sachet'>, string> = {
    pawn: 'M38 84 L62 84 L58 76 L42 76 Z M44 76 L47 48 L53 48 L56 76 Z',
    rook: 'M34 84 L66 84 L62 76 L38 76 Z M40 76 L40 34 L36 34 L36 22 L43 22 L43 28 L47 28 L47 22 L53 22 L53 28 L57 28 L57 22 L64 22 L64 34 L60 34 L60 76 Z',
    knight: 'M34 84 L66 84 L62 76 L38 76 Z M40 76 L42 52 L34 46 L42 26 L54 22 L62 34 L58 76 Z',
    bishop: 'M34 84 L66 84 L62 76 L38 76 Z M42 76 L44 42 Q50 24 56 42 L58 76 Z',
    queen: 'M32 84 L68 84 L64 76 L36 76 Z M38 76 L32 32 L43 44 L50 24 L57 44 L68 32 L62 76 Z',
    king: 'M32 84 L68 84 L64 76 L36 76 Z M38 76 L36 36 L64 36 L62 76 Z M48 16 L52 16 L52 36 L48 36 Z M41 22 L59 22 L59 26 L41 26 Z',
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" opacity={opacity}>
      <Path
        d={paths[kind]}
        fill={fill}
        stroke={stroke}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {kind === 'pawn' && (
        <Circle cx="50" cy="36" r="11" fill={fill} stroke={stroke} strokeWidth="2.5" />
      )}
      {kind === 'bishop' && (
        <Circle cx="50" cy="22" r="4" fill={fill} stroke={stroke} strokeWidth="2" />
      )}
      {/* Crease lines */}
      <Path d="M44 56 L53 62 L46 70" stroke={stroke} strokeWidth="1.5" fill="none" />
      <Line x1="24" y1="84" x2="76" y2="84" stroke={stroke} strokeWidth="2" />
    </Svg>
  );
}

export function SachetStoryboard({ onDone }: { onDone: () => void }) {
  const [frameIndex, setFrameIndex] = useState(0);
  const [playgroundReady, setPlaygroundReady] = useState(false);
  const current = FRAMES[frameIndex];
  const isFinal = frameIndex === FRAMES.length - 1;

  useEffect(() => {
    if (isFinal) {
      setPlaygroundReady(true);
      return;
    }
    if (playgroundReady) return;
    const timer = setTimeout(() => {
      setFrameIndex((i) => Math.min(FRAMES.length - 1, i + 1));
    }, 800);
    return () => clearTimeout(timer);
  }, [frameIndex, isFinal, playgroundReady]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topRow}>
        <Pressable
          onPress={onDone}
          style={styles.skipBtn}
          accessibilityRole="button"
        >
          <Text style={styles.skipText}>Skip</Text>
        </Pressable>
      </View>

      <Pressable
        style={styles.stage}
        onPress={() => {
          if (!isFinal) setFrameIndex((i) => Math.min(FRAMES.length - 1, i + 1));
        }}
      >
        {isFinal ? (
          <View style={styles.finalGroup}>
            <View style={styles.backRow}>
              <PieceVector kind="pawn" size={56} dimmed />
              <PieceVector kind="rook" size={56} dimmed />
              <PieceVector kind="knight" size={56} dimmed />
              <PieceVector kind="bishop" size={56} dimmed />
              <PieceVector kind="queen" size={56} dimmed />
            </View>
            <PieceVector kind="king" size={140} />
          </View>
        ) : (
          <PieceVector kind={current.kind} size={140} />
        )}

        <Text style={styles.pieceLabel}>{current.label}</Text>

        <View style={styles.dots}>
          {FRAMES.slice(1).map((f, idx) => {
            const active = frameIndex === idx + 1;
            const isKingDot = f.kind === 'king';
            return (
              <View
                key={f.kind}
                style={[
                  styles.dot,
                  isKingDot && styles.kingDot,
                  active && styles.dotActive,
                ]}
              />
            );
          })}
        </View>
      </Pressable>

      <View style={styles.footer}>
        {playgroundReady ? (
          <>
            <Text style={styles.tagline}>
              Learn chess. Log sachets. Climb the Beaver&apos;s Journey.
            </Text>
            <View style={styles.playgroundRow}>
              {FRAMES.map((f, idx) => (
                <Pressable
                  key={f.kind}
                  onPress={() => setFrameIndex(idx)}
                  style={[
                    styles.playgroundPill,
                    frameIndex === idx && styles.playgroundPillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.playgroundText,
                      frameIndex === idx && styles.playgroundTextActive,
                    ]}
                  >
                    {f.shortLabel}
                  </Text>
                </Pressable>
              ))}
            </View>
            <PillButton label="Start Playing" onPress={onDone} />
          </>
        ) : (
          <Text style={styles.tapHint}>Tap anywhere to advance</Text>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.offWhite,
    padding: spacing.screenMargin,
    justifyContent: 'space-between',
  },
  topRow: {
    alignItems: 'flex-end',
  },
  skipBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  skipText: {
    fontFamily: fonts.button,
    fontSize: 14,
    color: colors.midGrey,
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
  },
  finalGroup: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.xs,
    marginBottom: -spacing.lg,
  },
  pieceLabel: {
    ...typeScale.cardTitle,
    color: colors.deepGreen,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.border,
  },
  kingDot: {
    width: 12,
    height: 12,
  },
  dotActive: {
    backgroundColor: colors.forestGreen,
  },
  footer: {
    gap: spacing.lg,
    paddingBottom: spacing.lg,
  },
  tagline: {
    ...typeScale.screenTitle,
    color: colors.charcoal,
    textAlign: 'center',
  },
  tapHint: {
    ...typeScale.caption,
    textAlign: 'center',
  },
  playgroundRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  playgroundPill: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playgroundPillActive: {
    backgroundColor: colors.lightGreenTint,
    borderColor: colors.forestGreen,
  },
  playgroundText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.midSlateGrey,
  },
  playgroundTextActive: {
    fontFamily: fonts.button,
    color: colors.deepGreen,
  },
});
