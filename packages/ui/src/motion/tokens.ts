export const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const EASE_IN = [0.4, 0, 1, 1] as const;

export const PILL_TRANSITION = {
  type: "tween",
  duration: 0.22,
  ease: EASE_OUT,
} as const;

export const LIST_ITEM_TRANSITION = {
  duration: 0.22,
  ease: EASE_OUT,
} as const;

export const LIST_ITEM_EXIT_TRANSITION = {
  duration: 0.14,
  ease: EASE_IN,
} as const;

export const CHEVRON_TRANSITION = {
  type: "tween",
  duration: 0.18,
  ease: EASE_OUT,
} as const;
