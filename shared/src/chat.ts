export const CHAT = {
  maxLength: 100,
  /** Nobody can send more than this many messages in `burstMs`. */
  burst: 5,
  burstMs: 10_000,
} as const;

/**
 * Makes a typed message fit to show to others: one line without invisible characters, some of
 * which can turn the text around them backwards. It is empty when nothing is left. The two
 * joiners stay, because many emojis and some languages are written with them.
 */
export function cleanChat(text: string): string {
  const oneLine = text.replace(/(?:[^\P{C}\u200C\u200D]|\s)+/gu, ' ').trim();
  // By characters, because cutting a string by length can split an emoji in two.
  const short = [...oneLine].slice(0, CHAT.maxLength).join('').trim();
  return /[^\s\u200C\u200D]/u.test(short) ? short : '';
}

/** Stops one player from flooding the chat. Both sides use it: the server decides, and the client keeps the text. */
export class ChatLimit {
  private sent: number[] = [];

  constructor(private readonly perMs: number = CHAT.burstMs) {}

  /** Whether another message may be sent now. If so, it counts. */
  allow(now: number): boolean {
    this.sent = this.sent.filter((time) => now - time < this.perMs);
    if (this.sent.length >= CHAT.burst) return false;
    this.sent.push(now);
    return true;
  }
}
