/**
 * Shared v1.3 Section 6.2 physics presets for react-native-reanimated.
 * Transform and opacity only, targeting 60fps on low-end devices.
 */
export const PLAYFUL_SPRING = {
  damping: 11,
  stiffness: 180,
  mass: 0.8,
} as const;

export const PIECE_GLIDE_SPRING = {
  damping: 15,
  stiffness: 210,
  mass: 0.7,
} as const;

export const SHAKE_OFFSET_PX = 7;
export const SHAKE_DURATION_MS = 250;
export const STANDARD_TRANSITION_MS = 200;
export const RANK_RIPPLE_DURATION_MS = 800;
