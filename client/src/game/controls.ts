import type { InputStep } from '@snowbattle/shared';
import { addTouchLayer } from './touch';

const RADIANS_PER_PIXEL = 0.0022;
/** Higher than for the mouse, because a thumb has little room to move. */
const RADIANS_PER_TOUCH_PIXEL = 0.006;
const MAX_PITCH = Math.PI / 2 - 0.01;
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'Space']);
/** How the left mouse button is listed among the held keys. */
const THROW = 'MouseLeft';

export interface Controls {
  yaw: number;
  pitch: number;
  /** Set by a click, so that a quick one still counts. Clear it once a step has used it. */
  clicked: boolean;
  /** What is held down right now. */
  read(): Omit<InputStep, 'seq'>;
  stop(): void;
}

/**
 * Keyboard and mouse, or touch. Clicking `element` captures the mouse, and tapping
 * it shows the touch controls. The game only listens after one of these, and
 * `onPlaying` is told when that changes.
 */
export function startControls(
  element: HTMLElement,
  onPlaying: (playing: boolean) => void,
): Controls {
  const listeners = new AbortController();
  const { signal } = listeners;
  const held = new Set<string>();
  let touching = false;
  const isCaptured = () => document.pointerLockElement === element;
  const isPlaying = () => touching || isCaptured();

  const controls: Controls = {
    yaw: 0,
    pitch: 0,
    clicked: false,
    read() {
      const axis = (plus: string, minus: string) => Number(held.has(plus)) - Number(held.has(minus));
      return {
        forward: axis('KeyW', 'KeyS'),
        right: axis('KeyD', 'KeyA'),
        jump: held.has('Space'),
        yaw: controls.yaw,
        pitch: controls.pitch,
        throwing: controls.clicked || held.has(THROW),
        reload: held.has('KeyR'),
      };
    },
    stop() {
      listeners.abort();
      touchLayer.remove();
      if (isCaptured()) document.exitPointerLock();
    },
  };

  const press = (key: string) => {
    if (key === THROW) controls.clicked = true;
    held.add(key);
  };
  const look = (x: number, y: number) => {
    controls.yaw = wrapAngle(controls.yaw - x);
    controls.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, controls.pitch - y));
  };
  const touchLayer = addTouchLayer(element.parentElement!, {
    press,
    release: (key) => held.delete(key),
    look: (x, y) => look(x * RADIANS_PER_TOUCH_PIXEL, y * RADIANS_PER_TOUCH_PIXEL),
    stop: () => {
      setTouching(false);
      if (document.fullscreenElement) void document.exitFullscreen();
    },
  });
  const setTouching = (value: boolean) => {
    touching = value;
    touchLayer.show(value);
    held.clear();
    onPlaying(isPlaying());
  };

  element.addEventListener(
    'pointerup',
    (event) => {
      if (event.pointerType === 'mouse' || isPlaying()) return;
      setTouching(true);
      void fillScreen();
    },
    { signal },
  );
  document.addEventListener(
    'fullscreenchange',
    () => {
      // Leaving full screen, such as with Android's back gesture, is the way to stop.
      if (touching && !document.fullscreenElement) setTouching(false);
    },
    { signal },
  );

  element.addEventListener(
    'click',
    () => {
      // The browser refuses for a moment after Esc. The next click works.
      if (!isPlaying()) Promise.resolve(element.requestPointerLock()).catch(() => {});
    },
    { signal },
  );
  document.addEventListener(
    'pointerlockchange',
    () => {
      held.clear();
      onPlaying(isPlaying());
    },
    { signal },
  );
  document.addEventListener(
    'mousemove',
    (event) => {
      if (!isCaptured()) return;
      look(event.movementX * RADIANS_PER_PIXEL, event.movementY * RADIANS_PER_PIXEL);
    },
    { signal },
  );
  document.addEventListener(
    'mousedown',
    (event) => {
      if (isCaptured() && event.button === 0) press(THROW);
    },
    { signal },
  );
  document.addEventListener(
    'mouseup',
    (event) => {
      if (event.button === 0) held.delete(THROW);
    },
    { signal },
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (!isPlaying() || !GAME_KEYS.has(event.code)) return;
      event.preventDefault();
      held.add(event.code);
    },
    { signal },
  );
  document.addEventListener('keyup', (event) => held.delete(event.code), { signal });
  window.addEventListener('blur', () => held.clear(), { signal });

  return controls;
}

/** iPhones may not allow this for a page. The game then plays inside the browser. */
async function fillScreen(): Promise<void> {
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation.lock('landscape');
  } catch {
    // The game works at any size, so there is nothing to do.
  }
}

/** Brings an angle back between -PI and PI. */
export function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
