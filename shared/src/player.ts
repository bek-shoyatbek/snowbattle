/** Sizes and speeds every map has to fit. Units are metres and seconds. */
export const PLAYER = {
  /** The body is an upright box, `width` wide and deep. */
  width: 0.7,
  height: 1.8,
  eyeHeight: 1.62,
  runSpeed: 5.5,
  /** Reaches about 1.1 m, so a player can jump onto a 1 m crate. */
  jumpSpeed: 6.4,
  /** Ledges up to this high are walked up without jumping. Stairs rely on it. */
  stepHeight: 0.4,
} as const;
