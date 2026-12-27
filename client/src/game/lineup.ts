import { box, type GameMap, type ServerEvents } from '@snowbattle/shared';
import * as THREE from 'three';
import { iconSvg } from '../Icon';
import { createFigure, type Figure } from './figure';
import { stageOf } from './maps';
import { boxes, snowMaterial } from './maps/kit';
import { dispose } from './scene';

export const FIELD_OF_VIEW = 50;
/** Metres from one player to the next. */
const SPACING = 0.95;
/** Screens held upright show only this many next to each other. The others stand on steps behind them. */
const UPRIGHT_COLUMNS = 3;
const STEP = { depth: 1, height: 1.05 };
/** The camera never comes closer than for this many players. */
const MIN_COLUMNS = 3;
/** How far the middle of the view is below the camera, which gives the start button some snow to be on. */
export const LOOK_DOWN = 0.15;
/** Metres visible from top to bottom. A player is 1.8 m, and the rest is room for the buttons. */
const VIEW_HEIGHT = 3.9;

interface Member extends Figure {
  /** The character it is drawn with. */
  look: string;
  tag: HTMLElement;
}

/** The players in the room, standing next to each other in front of the map while they wait. */
export class Lineup {
  readonly group = new THREE.Group();
  private readonly camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW);
  private readonly tags = document.createElement('ul');
  private readonly members = new Map<string, Member>();
  /** What the rows at the back stand on. */
  private steps?: THREE.Mesh;
  /** Set when everyone has to be placed again. */
  private moved = true;

  constructor(
    map: GameMap,
    container: HTMLElement,
    private readonly playerId: string,
  ) {
    const { x, y, z, yaw } = stageOf(map);
    this.group.position.set(x, y, z);
    this.group.rotation.y = yaw;
    this.group.add(this.camera);
    this.tags.className = 'name-tags';
    this.tags.setAttribute('aria-label', 'Players');
    container.append(this.tags);
  }

  show({ players, managerId }: ServerEvents['lobby']): void {
    const present = new Set(players.map(({ id }) => id));
    for (const [id, { body, tag }] of this.members) {
      if (present.has(id)) continue;
      dispose(body);
      tag.remove();
      this.members.delete(id);
    }
    for (const { id, bot, character, name } of players) {
      let member = this.members.get(id);
      const look = JSON.stringify(character);
      if (member?.look !== look) {
        if (member) dispose(member.body);
        member = { ...createFigure(character), look, tag: member?.tag ?? document.createElement('li') };
        this.members.set(id, member);
        this.group.add(member.body);
        this.tags.append(member.tag);
      }
      const { tag } = member;
      tag.className = id === this.playerId ? 'you' : '';
      tag.innerHTML = bot
        ? `<span role="img" aria-label="Bot">${iconSvg('bot')}</span>`
        : id === managerId
          ? `<span class="manager" role="img" aria-label="Manager">${iconSvg('crown')}</span>`
          : '';
      const text = document.createElement('span');
      text.className = 'name';
      text.textContent = name;
      tag.append(text);
    }
    this.moved = true;
  }

  hide(): void {
    for (const { body, tag } of this.members.values()) {
      dispose(body);
      tag.remove();
    }
    this.members.clear();
  }

  stop(): void {
    this.hide();
    if (this.steps) dispose(this.steps);
    this.tags.remove();
    this.group.removeFromParent();
  }

  /** Call this every frame, for a screen this many times wider than high. Returns what to look through. */
  update(now: number, aspect: number): THREE.PerspectiveCamera {
    if (this.moved || aspect !== this.camera.aspect) this.place(aspect);
    let i = 0;
    // Everyone looks around a little, each in their own time.
    for (const { body, pose } of this.members.values()) {
      pose(0.12 * Math.sin(now / 900 + i * 2), 0);
      body.rotation.y = 0.12 * Math.sin(now / 1300 + i++ * 1.7);
    }
    return this.camera;
  }

  private place(aspect: number): void {
    this.moved = false;
    const { spots, columns, rows, view, distance, height } = arrange(this.members.size, aspect);
    if (this.steps) dispose(this.steps);
    this.steps = undefined;
    if (rows > 1) {
      const step = (_: unknown, i: number) => box(0, 0, (i + 1) * STEP.depth, columns * SPACING, (i + 1) * STEP.height, STEP.depth);
      this.steps = boxes(Array.from({ length: rows - 1 }, step), snowMaterial());
      this.group.add(this.steps);
    }
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    // Figures look along -z, so that is where the camera is.
    this.camera.position.set(0, height, -distance);
    this.group.updateMatrixWorld();
    this.camera.lookAt(this.group.localToWorld(new THREE.Vector3(0, height - LOOK_DOWN, 0)));
    this.camera.updateMatrixWorld();

    [...this.members.values()].forEach(({ body, tag }, i) => {
      const [x, y, z] = spots[i]!;
      body.position.set(x, y, z);
      const top = this.group.localToWorld(new THREE.Vector3(x, y + 1.85, z)).project(this.camera);
      // Long names end where the next one starts.
      tag.style.maxWidth = `${(SPACING / (view * aspect)) * 100}%`;
      tag.style.left = `${(top.x + 1) * 50}%`;
      tag.style.top = `${(1 - top.y) * 50}%`;
    });
  }
}

/** Where this many players stand, and the camera that sees all of them. `view` is how many metres it sees from top to bottom. */
export function arrange(count: number, aspect: number) {
  const upright = aspect < 1;
  const columns = upright ? Math.min(count, UPRIGHT_COLUMNS) : count;
  const rows = Math.ceil(count / columns) || 1;
  const spots = Array.from({ length: count }, (_, i): [x: number, y: number, z: number] => {
    const row = Math.floor(i / columns);
    const inRow = Math.min(columns, count - row * columns);
    // Mirrored, because the camera looks the other way, so the first one stands on the left.
    const x = ((inRow - 1) / 2 - (i % columns)) * SPACING;
    return [x, row * STEP.height, row * STEP.depth];
  });
  const width = Math.max(columns, MIN_COLUMNS) * SPACING + 0.3;
  const stepped = (rows - 1) * STEP.height;
  const view = Math.max(VIEW_HEIGHT + stepped, width / aspect);
  const distance = view / 2 / Math.tan(THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2));
  return { spots, columns, rows, view, distance, height: 1.2 + stepped / 2 };
}
