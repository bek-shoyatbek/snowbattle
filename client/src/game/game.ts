import {
  PLAYER,
  ROOM,
  SNOWBALL,
  findMap,
  type GameMap,
  type InputStep,
  type Mode,
  type PublicRoom,
  type ServerEvents,
  type ServerMessage,
} from '@snowbattle/shared';
import * as THREE from 'three';
import { connect } from '../net/connection';
import { forgetPassword, playerName, room, savedCharacter, savedPassword } from '../net/room';
import { BattleSounds } from './battle-sounds';
import { startControls } from './controls';
import { LocalPlayer } from './local-player';
import { buildMap } from './maps';
import { OtherPlayers } from './other-players';
import { createWinter, dispose } from './scene';
import { Snowballs } from './snowballs';
import { createSpeaker } from './speaker';
import { isTouchDevice } from './touch';

const PING_EVERY_MS = 2000;
/** Longest time one frame may cover, so returning to the tab does not lurch. */
const MAX_FRAME_SECONDS = 0.1;
const FIELD_OF_VIEW = 75;
/** Narrow screens see at least this far to the sides. */
const MIN_SIDE_VIEW = 55;
/** Phones that draw fewer frames a second than this get a lower resolution. */
const SMOOTH_FPS = 45;

export interface GameStatus {
  connected: boolean;
  /** True while the room has no place left. The game keeps trying to get in. */
  full: boolean;
  /** Set while the room waits for its password, or for a right one. */
  locked?: 'asked' | 'wrong';
  online: number;
  /** Round trip time in milliseconds, or null before the first answer. */
  latency: number | null;
  /** True while the mouse is captured or the touch controls are shown. */
  playing: boolean;
  /** Snowballs left to throw. */
  carried: number;
  reloading: boolean;
  hits: number;
  /** Hits that count towards better snowballs in gun mode. */
  upgradeHits: number;
  burning: boolean;
  knockouts: number;
  /** Whole seconds until a knocked out player comes back, or 0. */
  backIn: number;
  playerId: string;
  /** Until the server says which one it is, the one in the link. */
  mode: Mode;
  match: ServerEvents['match'];
  /** For the main page, once the server has sent them. */
  rooms?: PublicRoom[];
}

export const INITIAL_STATUS: GameStatus = {
  connected: false,
  full: false,
  online: 0,
  latency: null,
  playing: false,
  carried: SNOWBALL.carried,
  reloading: false,
  hits: 0,
  upgradeHits: 0,
  burning: false,
  knockouts: 0,
  backIn: 0,
  playerId: '',
  mode: room?.mode ?? 'simple',
  match: { secondsLeft: 0, over: false, scores: [] },
};

export interface Game {
  /** Tells the room that the saved character changed. */
  sendCharacter(): void;
  /** Stops the game and cleans up. */
  stop(): void;
}

/** What exists while connected to a running game. */
interface Session {
  map: GameMap;
  scenery: THREE.Object3D;
  others: OtherPlayers;
  snowballs: Snowballs;
  sounds: BattleSounds;
  /** Set by the first snapshot. */
  player?: LocalPlayer;
  /** True while this player is knocked out. */
  out: boolean;
}

/**
 * Runs the game inside `container`, or only shows a map when the page has no room. `onStatus` gets each part of the status that
 * changes.
 */
export function startGame(
  container: HTMLElement,
  onStatus: (change: Partial<GameStatus>) => void,
): Game {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  const phone = isTouchDevice();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  container.append(renderer.domElement);

  const winter = createWinter(phone ? 1024 : 2048);
  const keepSmooth = phone ? lowerResolutionWhenSlow(renderer) : undefined;
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.05, 200);
  camera.rotation.order = 'YXZ';
  const speaker = createSpeaker(camera);
  const controls = startControls(renderer.domElement, (playing) => onStatus({ playing }));
  const resizeObserver = fitToContainer(container, renderer, camera);

  let session: Session | undefined;
  /** Steps the server has not been told about yet. */
  let unsent: InputStep[] = [];
  /** The fight as last told to `onStatus`, which only wants changes. */
  let shownFight = '';

  const endSession = () => {
    if (!session) return;
    dispose(session.scenery);
    dispose(session.others.group);
    dispose(session.snowballs.group);
    session = undefined;
    unsent = [];
  };

  const showFight = (snapshot: ServerEvents['snapshot']) => {
    const { carried, reloading, hits, upgradeHits, burning, knockouts, backIn } = snapshot;
    const fight = { carried, reloading, hits, upgradeHits, burning, knockouts, backIn: Math.ceil(backIn) };
    const key = JSON.stringify(fight);
    if (key === shownFight) return;
    shownFight = key;
    onStatus(fight);
  };

  const receive = (message: ServerMessage) => {
    switch (message.event) {
      case 'welcome': {
        endSession();
        const map = findMap(message.data.mapId);
        if (!map) throw new Error(`The server is playing an unknown map: ${message.data.mapId}`);
        session = {
          map,
          scenery: buildMap(map),
          others: new OtherPlayers(),
          snowballs: new Snowballs(map),
          sounds: new BattleSounds(map, speaker.play),
          out: false,
        };
        connection.send({ event: 'name', data: { name: playerName } });
        sendCharacter();
        onStatus({ connected: true, full: false, playerId: message.data.playerId, mode: message.data.mode });
        controls.yaw = message.data.yaw;
        controls.pitch = 0;
        winter.cover(map);
        winter.scene.add(session.scenery, session.others.group, session.snowballs.group);
        break;
      }
      case 'locked': {
        const password = savedPassword();
        if (message.data.wrong) {
          forgetPassword();
          onStatus({ locked: 'wrong' });
        } else if (password) {
          connection.send({ event: 'join', data: { password } });
        } else {
          onStatus({ locked: 'asked' });
        }
        break;
      }
      case 'rooms':
        onStatus({ rooms: message.data.rooms });
        break;
      case 'full':
        onStatus({ full: true });
        break;
      case 'online':
        onStatus({ online: message.data.count });
        break;
      case 'match':
        session?.others.dress(message.data);
        onStatus({ match: message.data });
        break;
      case 'pong':
        onStatus({ latency: Math.round(performance.now() - message.data.sentAt) });
        break;
      case 'snapshot':
        if (!session) break;
        if (session.player) session.player.correct(message.data);
        else session.player = new LocalPlayer(session.map, message.data);
        session.others.receive(message.data, performance.now());
        session.snowballs.receive(message.data);
        session.sounds.receive(message.data);
        if (session.out && message.data.backIn === 0) {
          controls.yaw = message.data.yaw;
          controls.pitch = 0;
          controls.clicked = false;
        }
        session.out = message.data.backIn > 0;
        showFight(message.data);
        break;
    }
  };

  /** Only in a room. The main page doesn't show the answer, and each ping would wake the lobby. */
  const ping = () => room && connection.send({ event: 'ping', data: { sentAt: performance.now() } });
  const sendCharacter = () =>
    room && connection.send({ event: 'character', data: { character: savedCharacter() } });
  const connection = connect(room, {
    onOpen: ping,
    onMessage: receive,
    onClose() {
      endSession();
      onStatus({ connected: false, online: 0, latency: null, rooms: undefined });
    },
  });
  const pingTimer = window.setInterval(ping, PING_EVERY_MS);

  if (!room) {
    const map = findMap(ROOM.mapIds[0])!;
    const { position, yaw } = map.spawns[0]!;
    winter.cover(map);
    winter.scene.add(buildMap(map));
    camera.position.set(position.x, position.y + PLAYER.eyeHeight, position.z);
    controls.yaw = yaw;
  }

  let previous: number | undefined;
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const seconds = Math.min((now - (previous ?? now)) / 1000, MAX_FRAME_SECONDS);
    previous = now;

    if (session?.player) {
      // A knocked out player can look around but not act.
      const steps = session.out ? [] : session.player.advance(seconds, controls.read());
      if (steps.length > 0) controls.clicked = false;
      unsent.push(...steps);
      // Two steps per message keeps the traffic down and adds little delay.
      if (unsent.length >= 2) {
        connection.send({ event: 'input', data: { steps: unsent } });
        unsent = [];
      }
      const { x, y, z } = session.player.viewPosition;
      camera.position.set(x, y + PLAYER.eyeHeight, z);
      session.sounds.moveSelf(session.player.position);
      session.others.update(now, camera.position);
      session.snowballs.update(session.others.serverTime(now), seconds);
    }
    camera.rotation.set(controls.pitch, controls.yaw, 0);
    winter.update(seconds, camera.position);
    keepSmooth?.(seconds);
    renderer.render(winter.scene, camera);
  });

  const stop = () => {
    renderer.setAnimationLoop(null);
    window.clearInterval(pingTimer);
    connection.close();
    controls.stop();
    speaker.stop();
    resizeObserver.disconnect();
    endSession();
    dispose(winter.scene);
    renderer.dispose();
    renderer.domElement.remove();
  };
  return { sendCharacter, stop };
}

/** Returns a function to call every frame. It never goes below one pixel per CSS pixel. */
function lowerResolutionWhenSlow(renderer: THREE.WebGLRenderer): (seconds: number) => void {
  let frames = 0;
  let time = 0;
  return (seconds) => {
    frames++;
    time += seconds;
    if (time < 2) return;
    const slow = frames / time < SMOOTH_FPS;
    frames = time = 0;
    const ratio = renderer.getPixelRatio();
    if (slow && ratio > 1) renderer.setPixelRatio(Math.max(1, ratio - 0.25));
  };
}

function fitToContainer(
  container: HTMLElement,
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
): ResizeObserver {
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = container;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    const side = Math.tan(THREE.MathUtils.degToRad(MIN_SIDE_VIEW / 2));
    const needed = 2 * THREE.MathUtils.radToDeg(Math.atan(side / camera.aspect));
    camera.fov = Math.max(FIELD_OF_VIEW, needed);
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  return observer;
}
