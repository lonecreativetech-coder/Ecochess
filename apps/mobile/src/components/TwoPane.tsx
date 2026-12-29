import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { spacing } from '../theme';

export type TwoPaneRatio = '44-56' | '50-50' | '56-44';

interface TwoPaneProps {
  left: React.ReactNode;
  right: React.ReactNode;
  ratio?: TwoPaneRatio;
  gap?: number;
  forceStack?: boolean;
  style?: ViewStyle;
}

const RATIO_FLEX: Record<TwoPaneRatio, [number, number]> = {
  '44-56': [44, 56],
  '50-50': [50, 50],
  '56-44': [56, 44],
};

/**
 * Side-by-side two-pane container when each pane is at least 320dp wide,
 * automatically stacking vertically on compact phones or narrower portrait tablets.
 */
export function TwoPane({
  left,
  right,
  ratio = '44-56',
  gap = spacing.xl,
  forceStack = false,
  style,
}: TwoPaneProps) {
  const layout = useAdaptiveLayout(gap);
  const sideBySide = !forceStack && layout.canTwoPane;
  const [leftFlex, rightFlex] = RATIO_FLEX[ratio];

  if (!sideBySide) {
    return <View style={[styles.stacked, { gap }, style]}>{left}{right}</View>;
  }

  return (
    <View style={[styles.row, { gap }, style]}>
      <View style={{ flexGrow: leftFlex, flexShrink: 1, flexBasis: 0, minWidth: 0 }}>
        {left}
      </View>
      <View style={{ flexGrow: rightFlex, flexShrink: 1, flexBasis: 0, minWidth: 0 }}>
        {right}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    width: '100%',
  },
  stacked: {
    flexDirection: 'column',
    width: '100%',
  },
});
