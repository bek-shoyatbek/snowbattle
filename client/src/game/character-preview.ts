import type { Character } from '@snowbattle/shared';
import * as THREE from 'three';
import { createFigure } from './figure';
import { dispose } from './scene';

const TURNS_PER_SECOND = 0.12;
/** Three quarters from the front, so the face and the snowball both show. */
const FIRST_YAW = Math.PI * 0.85;

export interface CharacterPreview {
  show(character: Character): void;
  stop(): void;
}

/** Draws one turning character inside `container`, apart from the game. */
export function startPreview(container: HTMLElement): CharacterPreview {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xfff1dd, 2.5);
  sun.position.set(2, 3, 4);
  scene.add(sun, new THREE.HemisphereLight(0xdff1ff, 0xa9c0cf, 2));
  const camera = new THREE.PerspectiveCamera(24, container.clientWidth / container.clientHeight, 0.1, 10);
  camera.position.set(0, 1.3, 4.8);
  camera.lookAt(0, 0.9, 0);

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const started = performance.now();
  let body: THREE.Object3D | undefined;
  renderer.setAnimationLoop(() => {
    const seconds = still ? 0 : (performance.now() - started) / 1000;
    if (body) body.rotation.y = FIRST_YAW + seconds * TURNS_PER_SECOND * Math.PI * 2;
    renderer.render(scene, camera);
  });

  return {
    show(character) {
      if (body) dispose(body);
      body = createFigure(character).body;
      scene.add(body);
    },
    stop() {
      renderer.setAnimationLoop(null);
      dispose(scene);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
