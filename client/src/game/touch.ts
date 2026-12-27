import { iconSvg, type IconName } from '../Icon';

/** Thumb travel in CSS pixels: below the first nothing happens, at the second the stick is at its edge. */
const STICK_DEAD_ZONE = 10;
const STICK_RADIUS = 50;
const STICK_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];

/** Each button stands in for a key or mouse button of the desktop controls. */
const BUTTONS = [
  { icon: 'reload', label: 'Make new snowballs', key: 'KeyR' },
  { icon: 'jump', label: 'Jump', key: 'Space' },
  { icon: 'throw', label: 'Throw', key: 'MouseLeft' },
] as const;

export const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches;

interface Handlers {
  press(key: string): void;
  release(key: string): void;
  /** A drag, in CSS pixels. */
  look(x: number, y: number): void;
  /** The exit button. */
  stop(): void;
}

interface Finger {
  x: number;
  y: number;
  use: 'stick' | 'look';
  key?: string;
}

export interface TouchLayer {
  show(shown: boolean): void;
  remove(): void;
}

/**
 * The on-screen stick and buttons. A thumb on the left half moves. Anywhere else
 * it looks around, also while it holds a button, so a player can aim and throw
 * with one thumb.
 */
export function addTouchLayer(parent: HTMLElement, { press, release, look, stop }: Handlers): TouchLayer {
  const layer = document.createElement('div');
  layer.className = 'touch';
  layer.hidden = true;
  const stick = document.createElement('div');
  stick.className = 'stick';
  const knob = document.createElement('div');
  knob.className = 'knob';
  stick.append(knob);
  layer.append(
    stick,
    ...BUTTONS.map(({ icon, label, key }) => {
      const button = iconButton(icon, label);
      button.dataset.key = key;
      return button;
    }),
  );
  const exit = iconButton('leave', 'Exit');
  exit.append('Exit');
  layer.append(exit);
  parent.append(layer);

  const fingers = new Map<number, Finger>();

  const steer = (x: number, y: number) => {
    const keys = stickKeys(x, y);
    for (const key of STICK_KEYS) {
      if (keys.includes(key)) press(key);
      else release(key);
    }
    const share = Math.min(1, STICK_RADIUS / Math.hypot(x, y));
    knob.style.translate = x || y ? `${x * share}px ${y * share}px` : '';
  };

  const lift = (id: number) => {
    const finger = fingers.get(id);
    if (!finger) return;
    fingers.delete(id);
    if (finger.key) release(finger.key);
    if (finger.use === 'stick') {
      steer(0, 0);
      stick.style.left = stick.style.top = '';
    }
  };

  // Stops the magnifier, zooming and the mouse events that browsers make up for touches.
  layer.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });
  layer.addEventListener('contextmenu', (event) => event.preventDefault());
  layer.addEventListener('pointerdown', (event) => {
    if (event.target === exit) return;
    const { pointerId, clientX: x, clientY: y } = event;
    const key = (event.target as HTMLElement).dataset.key;
    const steering = [...fingers.values()].some(({ use }) => use === 'stick');
    if (!key && !steering && x < layer.clientWidth / 2) {
      fingers.set(pointerId, { x, y, use: 'stick' });
      stick.style.left = `${x}px`;
      stick.style.top = `${y}px`;
      return;
    }
    fingers.set(pointerId, { x, y, use: 'look', key });
    if (key) press(key);
  });
  layer.addEventListener('pointermove', ({ pointerId, clientX: x, clientY: y }) => {
    const finger = fingers.get(pointerId);
    if (!finger) return;
    if (finger.use === 'stick') {
      steer(x - finger.x, y - finger.y);
      return;
    }
    look(x - finger.x, y - finger.y);
    finger.x = x;
    finger.y = y;
  });
  layer.addEventListener('pointerup', ({ pointerId, target }) => {
    lift(pointerId);
    // Not when the finger lands, or lifting it would count as the tap that starts the game.
    if (target === exit) stop();
  });
  layer.addEventListener('pointercancel', ({ pointerId }) => lift(pointerId));

  return {
    show(shown) {
      for (const id of [...fingers.keys()]) lift(id);
      layer.hidden = !shown;
    },
    remove: () => layer.remove(),
  };
}

function iconButton(icon: IconName, label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `touch-${icon}`;
  button.innerHTML = iconSvg(icon);
  button.setAttribute('aria-label', label);
  return button;
}

/**
 * The movement keys for a thumb this far from where it landed.
 * shortcut: eight directions at full speed, like a keyboard. For a true analogue
 * stick the server has to accept values between -1 and 1 in parse-message.ts.
 */
export function stickKeys(x: number, y: number): string[] {
  const distance = Math.hypot(x, y);
  if (distance < STICK_DEAD_ZONE) return [];
  const keys: string[] = [];
  if (y / distance <= -0.5) keys.push('KeyW');
  if (x / distance <= -0.5) keys.push('KeyA');
  if (y / distance >= 0.5) keys.push('KeyS');
  if (x / distance >= 0.5) keys.push('KeyD');
  return keys;
}
