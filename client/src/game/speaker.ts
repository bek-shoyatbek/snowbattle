import type { Vec3 } from '@snowbattle/shared';
import * as THREE from 'three';

/**
 * The files are `public/sounds/<name>-<take>.mp3`, or `<name>.mp3` with one take.
 * Sounds with several takes play a random one, at a slightly different pitch.
 */
const SOUNDS = {
  'step-snow': { takes: 4, volume: 0.5 },
  'step-wood': { takes: 4, volume: 0.5 },
  jump: { takes: 1, volume: 0.35 },
  throw: { takes: 3, volume: 0.5 },
  splat: { takes: 3, volume: 0.8 },
  hit: { takes: 2, volume: 0.9 },
  fire: { takes: 1, volume: 0.7 },
  boom: { takes: 1, volume: 1 },
  reload: { takes: 1, volume: 0.4 },
  knockout: { takes: 1, volume: 1 },
  score: { takes: 1, volume: 0.45 },
  upgrade: { takes: 1, volume: 0.45 },
  respawn: { takes: 1, volume: 0.4 },
};
export type SoundName = keyof typeof SOUNDS;

const MASTER_VOLUME = 0.8;
/** Sounds are at full volume up to this many metres away. */
const NEAR_METRES = 3;

export interface PlayOptions {
  /** Where it comes from. Without this it is heard as the player's own. */
  at?: Vec3;
  volume?: number;
  /** Speed and pitch together. */
  rate?: number;
}

/** Plays a sound and returns a function that cuts it off. */
export type Play = (name: SoundName, options?: PlayOptions) => () => void;

export interface Speaker {
  play: Play;
  stop(): void;
}

/** Loads the sounds and plays them as heard from `camera`. */
export function createSpeaker(camera: THREE.Camera): Speaker {
  const listener = new THREE.AudioListener();
  const { context } = listener;
  camera.add(listener);
  listener.setMasterVolume(MASTER_VOLUME);
  // Keeps many sounds at once from distorting.
  listener.setFilter(new DynamicsCompressorNode(context, { threshold: -8, knee: 6, ratio: 12 }));

  const buffers = new Map<SoundName, AudioBuffer[]>();
  const load = async (name: SoundName) => {
    const { takes } = SOUNDS[name];
    const files = Array.from({ length: takes }, (_, i) => (takes > 1 ? `${name}-${i + 1}` : name));
    const loader = new THREE.AudioLoader();
    buffers.set(name, await Promise.all(files.map((file) => loader.loadAsync(`/sounds/${file}.mp3`))));
  };
  for (const name of Object.keys(SOUNDS) as SoundName[]) {
    load(name).catch((error: unknown) => console.warn(`No "${name}" sound:`, error));
  }

  // Browsers only allow sound after a tap, click or key press, and phones can
  // take it away again, such as for a call. So every one of them tries.
  const listeners = new AbortController();
  const { signal } = listeners;
  const resume = () => {
    if (context.state !== 'running') context.resume().catch(() => {});
  };
  for (const type of ['pointerup', 'touchend', 'click', 'keydown']) {
    document.addEventListener(type, resume, { capture: true, signal });
  }
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) context.suspend().catch(() => {});
      else resume();
    },
    { signal },
  );

  return {
    play(name, { at, volume = 1, rate = 1 } = {}) {
      const takes = buffers.get(name);
      // Sounds started while suspended would all be heard at once later.
      if (!takes || context.state !== 'running') return () => {};
      const vary = takes.length > 1 ? 0.94 + Math.random() * 0.12 : 1;
      const source = new AudioBufferSourceNode(context, {
        buffer: takes[Math.floor(Math.random() * takes.length)]!,
        playbackRate: rate * vary,
      });
      const gain = new GainNode(context, { gain: SOUNDS[name].volume * volume });
      source.connect(gain);
      if (at) {
        const panner = new PannerNode(context, {
          panningModel: 'HRTF',
          refDistance: NEAR_METRES,
          positionX: at.x,
          positionY: at.y,
          positionZ: at.z,
        });
        gain.connect(panner).connect(listener.getInput());
      } else {
        gain.connect(listener.getInput());
      }
      source.start();
      return () => source.stop();
    },
    stop() {
      listeners.abort();
      listener.removeFromParent();
      listener.setMasterVolume(0);
    },
  };
}
