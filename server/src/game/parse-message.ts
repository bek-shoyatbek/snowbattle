import { MAX_STEPS_PER_MESSAGE, ROOM, cleanName, readCharacter, type ClientEvents, type InputStep } from '@snowbattle/shared';

/*
 * Clients can send anything, so each message body is checked here before the
 * game uses it. These functions return undefined when the body is not valid.
 */

export function parsePing(body: unknown): ClientEvents['ping'] | undefined {
  if (!isRecord(body) || !Number.isFinite(body.sentAt)) return undefined;
  return { sentAt: body.sentAt as number };
}

export function parseJoin(body: unknown): ClientEvents['join'] | undefined {
  if (!isRecord(body) || typeof body.password !== 'string') return undefined;
  const { password } = body;
  if (password.length === 0 || password.length > ROOM.maxPasswordLength) return undefined;
  return { password };
}

export function parseName(body: unknown): ClientEvents['name'] | undefined {
  // The client cleans names too, so a much longer one is not from there.
  if (!isRecord(body) || typeof body.name !== 'string' || body.name.length > 100) return undefined;
  const name = cleanName(body.name);
  return name ? { name } : undefined;
}

export function parseCharacter(body: unknown): ClientEvents['character'] | undefined {
  const character = isRecord(body) ? readCharacter(body.character) : undefined;
  return character && { character };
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
  return { seq: seq as number, forward, right, jump, yaw, pitch, throwing, reload };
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
