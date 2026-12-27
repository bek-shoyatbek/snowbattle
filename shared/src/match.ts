/** How a match is scored and how long it lasts. */
export const MATCH = {
  seconds: 180,
  /** The result stays up this long before everyone is back in the lobby. */
  breakSeconds: 10,
  hitPoints: 10,
  /** On top of the points for the last hit. */
  knockOutPoints: 20,
} as const;
