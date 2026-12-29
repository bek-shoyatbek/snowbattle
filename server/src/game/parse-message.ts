import {
  MAX_KEY_LENGTH,
  MAX_START_SECONDS,
  MAX_STEPS_PER_MESSAGE,
  ROOM,
  cleanChat,
  cleanName,
  readCharacter,
  type ClientEvents,
  type InputStep,
} from '@snowbattle/shared';

/*
 * Clients can send anything, so each message body is checked here before the
 * game uses it. These functions return undefined when the body is not valid.
 */

export function parseJoin(body: unknown): ClientEvents['join'] | undefined {
  if (!isRecord(body) || typeof body.password !== 'string') return undefined;
  const { password } = body;
  if (password.length === 0 || password.length > ROOM.maxPasswordLength) return undefined;
  return { password };
}

export function parseName(body: unknown): ClientEvents['name'] | undefined {
  // The client cleans names too, so a much longer one is not from there.
  if (!isRecord(body) || typeof body.name !== 'string' || body.name.length > 100) return undefined;
  const { key } = body;
  if (typeof key !== 'string' || key.length === 0 || key.length > MAX_KEY_LENGTH) return undefined;
  const name = cleanName(body.name);
  return name ? { name, key } : undefined;
}

export function parseStart(body: unknown): ClientEvents['start'] | undefined {
  if (!isRecord(body)) return undefined;
  const { seconds } = body;
  if (seconds === null) return { seconds };
  if (typeof seconds !== 'number' || !Number.isInteger(seconds)) return undefined;
  return seconds >= 0 && seconds <= MAX_START_SECONDS ? { seconds } : undefined;
}

/** Pages opened before there were levels don't send one, and must still be able to change the number. */
export function parseBots(body: unknown): Partial<ClientEvents['bots']> | undefined {
  if (!isRecord(body)) return undefined;
  const { count, level } = body;
  if (typeof count !== 'number' || !Number.isInteger(count)) return undefined;
  if (count < 0 || count > ROOM.maxBots) return undefined;
  if (level === undefined) return { count };
  const known = ROOM.botLevels.find((one) => one === level);
  return known && { count, level: known };
}

export function parseCharacter(body: unknown): ClientEvents['character'] | undefined {
  const character = isRecord(body) ? readCharacter(body.character) : undefined;
  return character && { character };
}

export function parseChat(body: unknown): ClientEvents['chat'] | undefined {
  // Characters can take more than one place in a string, but not this many.
  if (!isRecord(body) || typeof body.text !== 'string' || body.text.length > 1000) return undefined;
  const text = cleanChat(body.text);
  return text ? { text } : undefined;
}

export function parseInput(body: unknown): ClientEvents['input'] | undefined {
  if (!isRecord(body) || !Array.isArray(body.steps)) return undefined;
  if (body.steps.length > MAX_STEPS_PER_MESSAGE) return undefined;
  const steps = body.steps.map(parseStep);
  return steps.every((step) => step !== undefined) ? { steps } : undefined;
}

function parseStep(value: unknown): InputStep | undefined {
  if (!isRecord(value)) return undefined;
  const { seq, forward, right, jump, yaw, pitch, throwing, reload } = value;
  if (!Number.isSafeInteger(seq) || typeof jump !== 'boolean') return undefined;
  if (typeof throwing !== 'boolean' || typeof reload !== 'boolean') return undefined;
  if (!isDirection(forward) || !isDirection(right)) return undefined;
  if (!isAngle(yaw) || !isAngle(pitch)) return undefined;
  // Pages opened before these existed don't send them, and must still be able to play.
  const crouch = value.crouch === true;
  const sprint = value.sprint === true;
  return { seq: seq as number, forward, right, jump, crouch, sprint, yaw, pitch, throwing, reload };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isDirection(value: unknown): value is -1 | 0 | 1 {
  return value === -1 || value === 0 || value === 1;
}

function isAngle(value: unknown): value is number {
  return typeof value === 'number' && Math.abs(value) <= Math.PI;
}
