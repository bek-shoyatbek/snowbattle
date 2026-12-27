export const MAX_NAME_LENGTH = 16;

/**
 * Makes a typed name fit to show to others: one short line without invisible
 * characters, some of which can turn the text around them backwards. It is empty
 * when nothing is left.
 */
export function cleanName(text: string): string {
  const oneLine = text.replace(/[\p{C}\s]+/gu, ' ').trim();
  // By characters, because cutting a string by length can split an emoji in two.
  return [...oneLine].slice(0, MAX_NAME_LENGTH).join('').trim();
}
