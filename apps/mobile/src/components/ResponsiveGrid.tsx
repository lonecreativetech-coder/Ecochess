import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { spacing } from '../theme';

interface ResponsiveGridProps {
  children: React.ReactNode;
  minColumnWidth?: number;
  maxColumns?: number;
  gap?: number;
  style?: ViewStyle;
}

/**
 * Arranges child items into 1, 2, or 3 columns depending on available content width.
 */
export function ResponsiveGrid({
  children,
  minColumnWidth = 280,
  maxColumns = 3,
  gap = spacing.lg,
  style,
}: ResponsiveGridProps) {
  const layout = useAdaptiveLayout();
  const items = React.Children.toArray(children);

  const usable =
    Math.min(layout.contentWidth, layout.maxContentWidth) -
    layout.screenMargin * 2;
  const computedCols = Math.max(
    1,
    Math.min(maxColumns, Math.floor((usable + gap) / (minColumnWidth + gap))),
  );

  if (computedCols === 1) {
    return <View style={[styles.stack, { gap }, style]}>{items}</View>;
  }

  const rows: React.ReactNode[][] = [];
  for (let i = 0; i < items.length; i += computedCols) {
    rows.push(items.slice(i, i + computedCols));
  }

  return (
    <View style={[styles.stack, { gap }, style]}>
      {rows.map((row, rIdx) => (
        <View key={rIdx} style={[styles.row, { gap }]}>
          {row.map((child, cIdx) => (
            <View key={cIdx} style={styles.cell}>
              {child}
            </View>
          ))}
          {row.length < computedCols &&
            Array.from({ length: computedCols - row.length }).map((_, emptyIdx) => (
              <View key={`empty-${emptyIdx}`} style={styles.cell} />
            ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    width: '100%',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    width: '100%',
  },
  cell: {
    flex: 1,
    minWidth: 0,
  },
});
