import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRoute } from '@react-navigation/native';
import { apiRequest, ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { PillButton } from '../components/PillButton';
import { ScreenContainer } from '../components/ScreenContainer';
import { EmptyState } from '../components/StateViews';
import { colors, fonts, radii, spacing, typeScale } from '../theme';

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
  K: '♔',
  Q: '♕',
  R: '♖',
  B: '♗',
  N: '♘',
  P: '♙',
  k: '♚',
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function parseFenBoard(fen: string): Array<Array<string | null>> {
  const placement = fen.split(' ')[0] ?? '';
  return placement.split('/').map((rankStr) => {
    const row: Array<string | null> = [];
    for (const ch of rankStr) {
      const n = Number(ch);
      if (Number.isInteger(n) && n > 0) {
        for (let i = 0; i < n; i++) row.push(null);
      } else {
        row.push(ch);
      }
    }
    while (row.length < 8) row.push(null);
    return row.slice(0, 8);
  });
}

function squareName(r: number, c: number): string {
  return `${FILES[c]}${8 - r}`;
}

function isWhitePiece(p: string | null): boolean {
  return p !== null && p === p.toUpperCase();
}

function getCandidateSquares(
  board: Array<Array<string | null>>,
  r: number,
  c: number,
): Set<string> {
  const result = new Set<string>();
  const piece = board[r]?.[c];
  if (!piece) return result;
  const kind = piece.toUpperCase();

  const addIfOpenOrCapture = (nr: number, nc: number): boolean => {
    if (nr < 0 || nr > 7 || nc < 0 || nc > 7) return false;
    const target = board[nr][nc];
    if (isWhitePiece(target)) return false;
    result.add(`${nr},${nc}`);
    return target === null;
  };

  const slide = (dirs: Array<[number, number]>) => {
    for (const [dr, dc] of dirs) {
      for (let step = 1; step < 8; step++) {
        if (!addIfOpenOrCapture(r + dr * step, c + dc * step)) break;
      }
    }
  };

  if (kind === 'N') {
    for (const [dr, dc] of [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ]) {
      addIfOpenOrCapture(r + dr, c + dc);
    }
  } else if (kind === 'R') {
    slide([[-1, 0], [1, 0], [0, -1], [0, 1]]);
  } else if (kind === 'B') {
    slide([[-1, -1], [-1, 1], [1, -1], [1, 1]]);
  } else if (kind === 'Q') {
    slide([
      [-1, 0], [1, 0], [0, -1], [0, 1],
      [-1, -1], [-1, 1], [1, -1], [1, 1],
    ]);
  } else if (kind === 'K') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr !== 0 || dc !== 0) addIfOpenOrCapture(r + dr, c + dc);
      }
    }
  } else if (kind === 'P') {
    if (r > 0 && !board[r - 1][c]) {
      result.add(`${r - 1},${c}`);
      if (r === 6 && !board[r - 2][c]) result.add(`${r - 2},${c}`);
    }
    for (const dc of [-1, 1]) {
      const target = board[r - 1]?.[c + dc];
      if (target && !isWhitePiece(target)) result.add(`${r - 1},${c + dc}`);
    }
  }

  return result;
}

export function PuzzleScreen() {
  const route = useRoute<any>();
  const initialId: string | undefined = route.params?.puzzleId;
  const { refreshProfile } = useAuth();

  const [list, setList] = useState<PuzzleSummary[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [puzzle, setPuzzle] = useState<PuzzleDetail | null>(null);
  const [board, setBoard] = useState<Array<Array<string | null>>>([]);
  const [selected, setSelected] = useState<{ r: number; c: number } | null>(
    null,
  );
  const [moves, setMoves] = useState<string[]>([]);
  const [showHint, setShowHint] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiRequest<PuzzleSummary[]>('/puzzles');
        setList(res.data);
        if (initialId) {
          const found = res.data.findIndex((p) => p.id === initialId);
          if (found >= 0) setCurrentIdx(found);
        }
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    })();
  }, [initialId]);

  useEffect(() => {
    const item = list[currentIdx];
    if (!item) return;
    (async () => {
      const res = await apiRequest<PuzzleDetail>(`/puzzles/${item.id}`);
      setPuzzle(res.data);
      setBoard(parseFenBoard(res.data.boardPosition));
      setSelected(null);
      setMoves([]);
      setShowHint(false);
    })();
  }, [list, currentIdx]);

  const legalDots = selected
    ? getCandidateSquares(board, selected.r, selected.c)
    : new Set<string>();

  const handleSquareTap = (r: number, c: number) => {
    if (!selected) {
      if (isWhitePiece(board[r]?.[c])) {
        setSelected({ r, c });
      }
      return;
    }

    if (selected.r === r && selected.c === c) {
      setSelected(null);
      return;
    }

    if (isWhitePiece(board[r]?.[c])) {
      setSelected({ r, c });
      return;
    }

    const piece = board[selected.r]?.[selected.c];
    if (!piece) {
      setSelected(null);
      return;
    }

    const prefix = piece.toUpperCase() === 'P' ? '' : piece.toUpperCase();
    const moveStr = `${prefix}${squareName(selected.r, selected.c)}-${squareName(r, c)}`;

    const nextBoard = board.map((row) => [...row]);
    nextBoard[r][c] = piece;
    nextBoard[selected.r][selected.c] = null;

    setBoard(nextBoard);
    setSelected(null);
    setMoves((prev) => [...prev, moveStr]);
  };

  const handleReset = () => {
    if (!puzzle) return;
    setBoard(parseFenBoard(puzzle.boardPosition));
    setSelected(null);
    setMoves([]);
  };

  const handleCheck = async () => {
    if (!puzzle || moves.length === 0) {
      Alert.alert('Make a move', 'Tap a white piece, then tap its target square.');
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
        await refreshProfile();
        Alert.alert(
          'Solved!',
          res.data.xpAwarded > 0
            ? `Great move! +${res.data.xpAwarded} EP`
            : 'Correct!',
        );
        if (currentIdx + 1 < list.length) {
          setCurrentIdx((i) => i + 1);
        }
      } else {
        setShowHint(true);
        handleReset();
      }
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Check failed.';
      Alert.alert('Error', msg);
    }
  };

  if (loading) {
    return (
      <ScreenContainer scroll={false} contentStyle={styles.center}>
        <ActivityIndicator size="large" color={colors.forestGreen} />
      </ScreenContainer>
    );
  }

  if (!puzzle) {
    return (
      <ScreenContainer scroll={false} contentStyle={styles.center}>
        <EmptyState
          title="No puzzles yet"
          message="Check back soon for new chess tactics puzzles!"
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <View style={styles.headerRow}>
        <Text style={styles.progress}>
          Puzzle {currentIdx + 1} of {list.length} · +{puzzle.xpValue} EP
        </Text>
        <Pressable
          onPress={() => setShowHint((v) => !v)}
          style={styles.hintToggle}
        >
          <Text style={styles.hintToggleText}>
            {showHint ? 'Hide Hint' : 'Show Hint'}
          </Text>
        </Pressable>
      </View>

      <Text style={styles.title}>{puzzle.title}</Text>

      <View style={styles.boardWrap}>
        <View style={styles.board}>
          {board.map((row, r) => (
            <View key={r} style={styles.boardRow}>
              {row.map((piece, c) => {
                const isDark = (r + c) % 2 === 1;
                const isSelected = selected?.r === r && selected?.c === c;
                const isCandidate = legalDots.has(`${r},${c}`);
                const isWhite = isWhitePiece(piece);
                return (
                  <Pressable
                    key={c}
                    onPress={() => handleSquareTap(r, c)}
                    style={[
                      styles.square,
                      { backgroundColor: isDark ? colors.boardDark : colors.boardLight },
                      isSelected && styles.squareSelected,
                    ]}
                  >
                    {isCandidate && !piece && <View style={styles.legalDot} />}
                    {piece && (
                      <Text
                        style={[
                          styles.piece,
                          { color: isWhite ? colors.white : colors.charcoal },
                          isWhite && styles.whitePieceShadow,
                        ]}
                      >
                        {PIECE_UNICODE[piece] ?? piece}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        <View style={styles.fileRow}>
          {FILES.map((f) => (
            <Text key={f} style={styles.fileLabel}>
              {f}
            </Text>
          ))}
        </View>
      </View>

      <Text style={styles.instruction}>
        {moves.length > 0
          ? `Moves: ${moves.join(', ')}`
          : 'Tap a White piece to see legal moves'}
      </Text>

      {showHint && (
        <View style={styles.hintBox}>
          <Text style={styles.hintText}>Hint: {puzzle.hintText}</Text>
        </View>
      )}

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
    </ScreenContainer>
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
    gap: spacing.xs,
  },
  board: {
    borderWidth: 2,
    borderColor: colors.deepGreen,
    borderRadius: radii.sm,
    overflow: 'hidden',
  },
  boardRow: { flexDirection: 'row' },
  square: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareSelected: {
    borderWidth: 2.5,
    borderColor: colors.deepGreen,
    backgroundColor: colors.boardSelected,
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
  fileRow: {
    flexDirection: 'row',
    width: 320,
    justifyContent: 'space-around',
  },
  fileLabel: {
    fontFamily: fonts.button,
    fontSize: 11,
    color: colors.midGrey,
  },
  instruction: {
    ...typeScale.caption,
    textAlign: 'center',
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
});
