import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRoute } from '@react-navigation/native';
import { Chess, type Square } from 'chess.js';
import * as Haptics from 'expo-haptics';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { apiRequest, ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AdaptiveScreen } from '../components/AdaptiveScreen';
import { PillButton } from '../components/PillButton';
import { EmptyState, ErrorState } from '../components/StateViews';
import { TwoPane } from '../components/TwoPane';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { useMotionBudget } from '../hooks/useMotionBudget';
import { colors, fonts, radii, spacing, typeScale } from '../theme';
import { SHAKE_DURATION_MS, SHAKE_OFFSET_PX } from '../utils/motionPresets';

interface PuzzleSummary {
  id: string;
  title: string;
  difficultyTier: number;
  xpValue: number;
  solved: boolean;
}

interface PuzzleDetail {
  id: string;
  title: string;
  difficultyTier: number;
  boardPosition: string;
  hintText: string;
  xpValue: number;
}

const PIECE_UNICODE: Record<string, string> = {
  wK: '♔',
  wQ: '♕',
  wR: '♖',
  wB: '♗',
  wN: '♘',
  wP: '♙',
  bK: '♚',
  bQ: '♛',
  bR: '♜',
  bB: '♝',
  bN: '♞',
  bP: '♟',
};

const PIECE_NAMES: Record<string, string> = {
  k: 'King',
  q: 'Queen',
  r: 'Rook',
  b: 'Bishop',
  n: 'Knight',
  p: 'Pawn',
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

export function PuzzleScreen() {
  const route = useRoute<any>();
  const initialId: string | undefined = route.params?.puzzleId;
  const { user, refreshProfile } = useAuth();
  const layout = useAdaptiveLayout();
  const { reduceMotion } = useMotionBudget();
  const shakeX = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const [list, setList] = useState<PuzzleSummary[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [puzzle, setPuzzle] = useState<PuzzleDetail | null>(null);
  const [fen, setFen] = useState<string>('');
  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [moves, setMoves] = useState<string[]>([]);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
  } | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{
    tone: 'success' | 'retry';
    text: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const loadList = async () => {
    setLoadError(false);
    setLoading(true);
    try {
      const res = await apiRequest<PuzzleSummary[]>('/puzzles');
      setList(res.data);
      if (initialId) {
        const found = res.data.findIndex((p) => p.id === initialId);
        if (found >= 0) setCurrentIdx(found);
      }
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialId]);

  useEffect(() => {
    const item = list[currentIdx];
    if (!item) return;
    let active = true;
    setFeedbackMsg(null);
    setSelectedSq(null);
    setMoves([]);
    setShowHint(false);
    setPendingPromotion(null);

    apiRequest<PuzzleDetail>(`/puzzles/${item.id}`)
      .then((res) => {
        if (!active) return;
        setPuzzle(res.data);
        setFen(res.data.boardPosition);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });

    return () => {
      active = false;
    };
  }, [list, currentIdx]);

  const game = useMemo(() => {
    try {
      return fen ? new Chess(fen) : new Chess();
    } catch {
      return new Chess();
    }
  }, [fen]);

  const board = useMemo(() => game.board(), [game]);
  const sideToMove = game.turn();

  const legalTargets = useMemo(() => {
    const set = new Set<Square>();
    if (!selectedSq) return set;
    const legal = game.moves({ square: selectedSq, verbose: true });
    for (const m of legal) {
      set.add(m.to);
    }
    return set;
  }, [game, selectedSq]);

  const commitMove = (
    from: Square,
    to: Square,
    promotion?: 'q' | 'r' | 'b' | 'n',
  ) => {
    try {
      const nextGame = new Chess(fen);
      const moveObj = nextGame.move({
        from,
        to,
        ...(promotion ? { promotion } : {}),
      });
      if (!moveObj) return;
      setFen(nextGame.fen());
      setSelectedSq(null);
      setPendingPromotion(null);
      setMoves((prev) => [...prev, moveObj.san]);
    } catch {
      // Ignore illegal move
    }
  };

  const handleSquareTap = (sq: Square) => {
    if (user?.hapticsEnabled && Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    setFeedbackMsg(null);

    const pieceAtSq = game.get(sq);

    if (!selectedSq) {
      if (pieceAtSq && pieceAtSq.color === sideToMove) {
        setSelectedSq(sq);
      }
      return;
    }

    if (selectedSq === sq) {
      setSelectedSq(null);
      return;
    }

    if (pieceAtSq && pieceAtSq.color === sideToMove) {
      setSelectedSq(sq);
      return;
    }

    // Strict legal move check powered by chess.js
    if (!legalTargets.has(sq)) {
      setSelectedSq(null);
      return;
    }

    const movingPiece = game.get(selectedSq);
    const targetRank = sq[1];
    if (
      movingPiece?.type === 'p' &&
      ((movingPiece.color === 'w' && targetRank === '8') ||
        (movingPiece.color === 'b' && targetRank === '1'))
    ) {
      setPendingPromotion({ from: selectedSq, to: sq });
      return;
    }

    commitMove(selectedSq, sq);
  };

  const handleReset = () => {
    if (!puzzle) return;
    setFen(puzzle.boardPosition);
    setSelectedSq(null);
    setPendingPromotion(null);
    setMoves([]);
    setFeedbackMsg(null);
  };

  const handleCheck = async () => {
    if (!puzzle || moves.length === 0) {
      setFeedbackMsg({
        tone: 'retry',
        text: 'Tap a piece and make a legal move first.',
      });
      return;
    }
    try {
      const res = await apiRequest<{
        correct: boolean;
        hintText?: string;
        xpAwarded: number;
      }>(`/puzzles/${puzzle.id}/attempt`, {
        method: 'POST',
        body: { moves },
      });

      if (res.data.correct) {
        if (user?.hapticsEnabled && Platform.OS !== 'web') {
          Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success,
          ).catch(() => {});
        }
        await refreshProfile();
        setFeedbackMsg({
          tone: 'success',
          text:
            res.data.xpAwarded > 0
              ? `Great move! +${res.data.xpAwarded} EP`
              : 'Correct!',
        });
        if (currentIdx + 1 < list.length) {
          setTimeout(() => {
            setCurrentIdx((i) => i + 1);
          }, 900);
        } else {
          setMoves([]);
        }
      } else {
        if (user?.hapticsEnabled && Platform.OS !== 'web') {
          Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Warning,
          ).catch(() => {});
        }
        if (!reduceMotion) {
          const stepMs = Math.round(SHAKE_DURATION_MS / 4);
          shakeX.value = withSequence(
            withTiming(-SHAKE_OFFSET_PX, { duration: stepMs }),
            withTiming(SHAKE_OFFSET_PX, { duration: stepMs }),
            withTiming(-SHAKE_OFFSET_PX, { duration: stepMs }),
            withTiming(0, { duration: stepMs }),
          );
        }
        setFen(puzzle.boardPosition);
        setSelectedSq(null);
        setMoves([]);
        setShowHint(true);
        setFeedbackMsg({
          tone: 'retry',
          text: 'Not quite — check the hint and try again!',
        });
      }
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Check failed.';
      setFeedbackMsg({ tone: 'retry', text: msg });
    }
  };

  if (loading) {
    return (
      <AdaptiveScreen scroll={false} contentStyle={styles.center}>
        <ActivityIndicator size="large" color={colors.forestGreen} />
      </AdaptiveScreen>
    );
  }

  if (loadError) {
    return (
      <AdaptiveScreen scroll={false} contentStyle={styles.center}>
        <ErrorState onRetry={loadList} />
      </AdaptiveScreen>
    );
  }

  if (!puzzle) {
    return (
      <AdaptiveScreen scroll={false} contentStyle={styles.center}>
        <EmptyState
          title="No puzzles yet"
          message="Check back soon for new chess tactics puzzles!"
        />
      </AdaptiveScreen>
    );
  }

  const paneAvailable = layout.canTwoPane
    ? (Math.min(layout.contentWidth, layout.maxContentWidth) -
        layout.screenMargin * 2 -
        spacing.xl) *
        0.56 -
      28
    : layout.contentWidth - layout.screenMargin * 2 - 28;
  const squareSize = Math.max(
    34,
    Math.min(54, Math.floor(paneAvailable / 8)),
  );
  const boardPx = squareSize * 8;

  const boardPane = (
    <View style={{ gap: spacing.md }}>
      <Animated.View style={[styles.boardWrap, shakeStyle]}>
        <View style={styles.boardWithRanks}>
          <View style={[styles.rankCol, { height: boardPx }]}>
            {RANKS.map((rk) => (
              <Text
                key={rk}
                style={[styles.coordLabel, { height: squareSize, lineHeight: squareSize }]}
              >
                {rk}
              </Text>
            ))}
          </View>

          <View>
            <View style={styles.board}>
              {board.map((row, r) => (
                <View key={r} style={styles.boardRow}>
                  {row.map((cell, c) => {
                    const sq = `${FILES[c]}${RANKS[r]}` as Square;
                    const isDark = (r + c) % 2 === 1;
                    const isSelected = selectedSq === sq;
                    const isCandidate = legalTargets.has(sq);
                    const pieceKey = cell
                      ? `${cell.color}${cell.type.toUpperCase()}`
                      : null;
                    const isWhite = cell?.color === 'w';
                    const a11yLabel = cell
                      ? `${sq}, ${cell.color === 'w' ? 'White' : 'Black'} ${PIECE_NAMES[cell.type] ?? ''}`
                      : `${sq}, empty`;

                    return (
                      <Pressable
                        key={sq}
                        onPress={() => handleSquareTap(sq)}
                        accessibilityRole="button"
                        accessibilityLabel={a11yLabel}
                        style={[
                          styles.square,
                          {
                            width: squareSize,
                            height: squareSize,
                            backgroundColor: isDark
                              ? colors.boardDark
                              : colors.boardLight,
                          },
                          isSelected && styles.squareSelected,
                          isCandidate && cell && styles.captureSquare,
                        ]}
                      >
                        {isCandidate && !cell && (
                          <View style={styles.legalDot} />
                        )}
                        {pieceKey && (
                          <Text
                            style={[
                              styles.piece,
                              {
                                fontSize: Math.round(squareSize * 0.65),
                                color: isWhite ? colors.white : colors.charcoal,
                              },
                              isWhite && styles.whitePieceShadow,
                              isSelected && !reduceMotion && styles.pieceLifted,
                            ]}
                          >
                            {PIECE_UNICODE[pieceKey] ?? cell?.type}
                          </Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>

            <View style={[styles.fileRow, { width: boardPx }]}>
              {FILES.map((f) => (
                <Text key={f} style={styles.coordLabel}>
                  {f}
                </Text>
              ))}
            </View>
          </View>
        </View>
      </Animated.View>

      <View style={styles.actions}>
        <PillButton
          label="↻ Reset Board"
          variant="secondary"
          onPress={handleReset}
        />
        <View style={{ flex: 1 }}>
          <PillButton label="Check Move" onPress={handleCheck} />
        </View>
      </View>
    </View>
  );

  const panelPane = (
    <View style={{ gap: spacing.md }}>
      <View style={styles.headerRow}>
        <Text style={styles.progress}>
          Puzzle {currentIdx + 1} of {list.length} · +{puzzle.xpValue} EP
        </Text>
        <Pressable
          onPress={() => setShowHint((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={showHint ? 'Hide Hint' : 'Show Hint'}
          style={styles.hintToggle}
        >
          <Text style={styles.hintToggleText}>
            {showHint ? 'Hide Hint' : 'Show Hint'}
          </Text>
        </Pressable>
      </View>

      <Text style={[styles.title, layout.typeScale.screenTitle]}>
        {puzzle.title}
      </Text>

      <Text style={styles.instruction}>
        {moves.length > 0
          ? `Moves: ${moves.join(', ')}`
          : `Side to move: ${sideToMove === 'w' ? 'White' : 'Black'}`}
      </Text>

      {feedbackMsg && (
        <View
          accessibilityRole="alert"
          style={[
            styles.feedbackBox,
            feedbackMsg.tone === 'success'
              ? styles.feedbackSuccess
              : styles.feedbackRetry,
          ]}
        >
          <Text
            style={[
              styles.feedbackText,
              {
                color:
                  feedbackMsg.tone === 'success'
                    ? colors.success
                    : colors.pending,
              },
            ]}
          >
            {feedbackMsg.text}
          </Text>
        </View>
      )}

      {showHint && (
        <View style={styles.hintBox}>
          <Text style={styles.hintText}>Hint: {puzzle.hintText}</Text>
        </View>
      )}
    </View>
  );

  return (
    <AdaptiveScreen>
      <TwoPane ratio="56-44" left={boardPane} right={panelPane} />

      <Modal
        visible={pendingPromotion !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingPromotion(null)}
      >
        <View style={styles.promoBackdrop}>
          <View style={styles.promoCard}>
            <Text style={styles.promoTitle}>Promote Pawn to:</Text>
            <View style={styles.promoRow}>
              {(
                [
                  { code: 'q', label: 'Queen ♕' },
                  { code: 'r', label: 'Rook ♖' },
                  { code: 'b', label: 'Bishop ♗' },
                  { code: 'n', label: 'Knight ♘' },
                ] as const
              ).map((p) => (
                <Pressable
                  key={p.code}
                  accessibilityRole="button"
                  onPress={() => {
                    if (pendingPromotion) {
                      commitMove(
                        pendingPromotion.from,
                        pendingPromotion.to,
                        p.code,
                      );
                    }
                  }}
                  style={styles.promoBtn}
                >
                  <Text style={styles.promoBtnText}>{p.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </Modal>
    </AdaptiveScreen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progress: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.forestGreen,
  },
  hintToggle: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  hintToggleText: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.deepGreen,
  },
  title: {
    ...typeScale.screenTitle,
    color: colors.deepGreen,
  },
  boardWrap: {
    alignSelf: 'center',
    alignItems: 'center',
  },
  boardWithRanks: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  rankCol: {
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  board: {
    borderWidth: 2,
    borderColor: colors.deepGreen,
    borderRadius: radii.sm,
    overflow: 'hidden',
  },
  boardRow: { flexDirection: 'row' },
  square: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareSelected: {
    borderWidth: 2.5,
    borderColor: colors.deepGreen,
    backgroundColor: colors.boardSelected,
  },
  captureSquare: {
    borderWidth: 2,
    borderColor: colors.forestGreen,
  },
  legalDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.legalDot,
  },
  piece: { fontSize: 26 },
  whitePieceShadow: {
    textShadowColor: colors.deepGreen,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  pieceLifted: {
    transform: [{ scale: 1.08 }, { translateY: -2 }],
  },
  feedbackBox: {
    borderRadius: radii.md,
    padding: spacing.md,
  },
  feedbackSuccess: {
    backgroundColor: colors.successLight,
  },
  feedbackRetry: {
    backgroundColor: colors.pendingLight,
  },
  feedbackText: {
    fontFamily: fonts.button,
    fontSize: 14,
  },
  fileRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 4,
  },
  coordLabel: {
    fontFamily: fonts.button,
    fontSize: 12,
    color: colors.midSlateGrey,
    textAlign: 'center',
    width: 16,
  },
  instruction: {
    ...typeScale.caption,
  },
  hintBox: {
    backgroundColor: colors.lightGreenTint,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  hintText: {
    fontFamily: fonts.button,
    fontSize: 13,
    color: colors.deepGreen,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xs,
  },
  promoBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  promoCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: spacing.xl,
    gap: spacing.md,
    width: '100%',
    maxWidth: 320,
  },
  promoTitle: {
    ...typeScale.cardTitle,
    color: colors.deepGreen,
    textAlign: 'center',
  },
  promoRow: {
    gap: spacing.sm,
  },
  promoBtn: {
    minHeight: 48,
    borderRadius: radii.md,
    backgroundColor: colors.lightGreenTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoBtnText: {
    fontFamily: fonts.button,
    fontSize: 15,
    color: colors.deepGreen,
  },
});
