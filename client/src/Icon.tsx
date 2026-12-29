/** Drawn on a 24 by 24 grid, with lines in the colour of the text around them. */
const ICONS = {
  play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>',
  players:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.3c2.2.8 3.5 2.7 3.5 5.7"/>',
  chat: '<path d="M4 4.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-8L7 21v-4.5H4A1.5 1.5 0 0 1 2.5 15V6A1.5 1.5 0 0 1 4 4.5zM7.5 9h9M7.5 12.5h5"/>',
  send: '<path d="M3 11.5L21 3l-6 18-4-7.5zM11 13.5L21 3"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  check: '<path d="M5 12.5l5 5L19.5 7"/>',
  share: '<path d="M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
  join: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l4 4-4 4M14 12H4"/>',
  leave: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M16 8l4 4-4 4M20 12H10"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c4 4 4 14 0 18M12 3c-4 4-4 14 0 18"/>',
  key: '<circle cx="8" cy="16" r="4"/><path d="M11 13l9-9M16 8l3 3"/>',
  edit: '<path d="M4 20l1-5L16 4l4 4L9 19zM13 7l4 4"/>',
  move: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  jump: '<path d="M12 17V4M6 10l6-6 6 6M5 21h14"/>',
  run: '<circle cx="15" cy="4.5" r="2"/><path d="M13 8.5L10.5 14l4 2.5-1 5M10.5 14l-2 3.5H4M6.5 12L9 8.5h4l2.5 3 3.5.5"/>',
  crouch: '<circle cx="9" cy="5.5" r="2.5"/><path d="M8.5 11v5.5h7V21M8.5 12.5l5 1M4 21h16"/>',
  reload: '<path d="M20 12a8 8 0 1 1-2.5-5.8L20 8M20 3v5h-5"/>',
  throw: '<circle cx="15" cy="9" r="5" fill="currentColor"/><path d="M3 21l6-6M3 14l3-3M10 21l3-3"/>',
  mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 3v7M6 10h12"/>',
  snowball: '<circle cx="12" cy="12" r="8"/>',
  rock: '<path d="M4 15l2.5-8L13 4l6 4 1.5 7-5 5H8z"/><path d="M6.5 7l5 4.5L19 8M11.5 11.5L10 20" fill="none"/>',
  fire: '<path d="M12.5 2.5c.5 4 5.5 6 5.5 11.5a6 6 0 0 1-12 0c0-2.5 1-4 2.5-5.5 0 2 .8 3 1.8 3.5.2-4 .7-7 2.2-9.5z"/>',
  bomb: '<circle cx="10.5" cy="14" r="7"/><path d="M15.5 9l2-2c1-1 2-1 3 0M20.5 3v1M22.5 5.5h-1" fill="none"/>',
  heart: '<path d="M12 20S4 15 4 9a4 4 0 0 1 8-1.5A4 4 0 0 1 20 9c0 6-8 11-8 11z"/>',
  knockout:
    '<path d="M12 3l2.7 5.9 6.3.7-4.7 4.3 1.3 6.3L12 17l-5.6 3.2 1.3-6.3L3 9.6l6.3-.7z" fill="currentColor"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 2.5h5"/>',
  hourglass: '<path d="M6 3h12M6 21h12M7 3c0 5 4 6 5 9 1-3 5-4 5-9M7 21c0-5 4-6 5-9 1 3 5 4 5 9"/>',
  bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 8V3.5M9 13v2M15 13v2M1.5 12.5v3M22.5 12.5v3"/>',
  // One to three bars, for how good the bots are.
  easy: '<g stroke-width="4.5"><path d="M5 19v-4"/><path d="M12 19v-9" opacity=".25"/><path d="M19 19v-14" opacity=".25"/></g>',
  normal: '<g stroke-width="4.5"><path d="M5 19v-4"/><path d="M12 19v-9"/><path d="M19 19v-14" opacity=".25"/></g>',
  hard: '<g stroke-width="4.5"><path d="M5 19v-4"/><path d="M12 19v-9"/><path d="M19 19v-14"/></g>',
  minus: '<path d="M4 12h16"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  delete: '<path d="M4 6.5h16M9.5 6V3.5h5V6M6 6.5L7 21h10l1-14.5M10 10.5v6.5M14 10.5v6.5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  turn: '<rect x="3" y="3" width="10" height="16" rx="2"/><path d="M16 6c3.5 1 5 4 4 8M17 12l3 3 2.5-3.5"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><g stroke-width="3"><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01"/></g>',
  coat: '<path d="M8 3L3 7l2 5 2-1v10h10V11l2 1 2-5-5-4c-1 2-7 2-8 0zM12 5v16"/>',
  scarf: '<path d="M4 6c5 3 11 3 16 0v4c-5 3-11 3-16 0zM13 12v9h4v-9.5"/>',
  face: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.5c2 2.5 5 2.5 7 0M9 9.5v.5M15 9.5v.5"/>',
  bobble: '<circle cx="12" cy="5" r="2.5"/><path d="M5 16c0-11 14-11 14 0"/><rect x="3" y="16" width="18" height="4" rx="2"/>',
  ears: '<circle cx="6.5" cy="7" r="3"/><circle cx="17.5" cy="7" r="3"/><path d="M4 19c0-15 16-15 16 0z"/>',
  flaps: '<path d="M5 12c0-11 14-11 14 0M8 12h8"/><rect x="3" y="12" width="5" height="8" rx="1.5"/><rect x="16" y="12" width="5" height="8" rx="1.5"/>',
  crown: '<path d="M4 18L3 7l5 4 4-6 4 6 5-4-1 11z"/>',
  forest: '<path d="M12 3l5 7h-3l5 7H5l5-7H7zM12 17v4"/>',
  house: '<path d="M3 12l9-8 9 8M6 10v10h12V10M10 20v-6h4v6"/>',
  castle: '<path d="M4 20V5h3.5v3H10V5h4v3h2.5V5H20v15zM10 20v-4a2 2 0 0 1 4 0v4"/>',
  village: '<path d="M2 13l6-6 6 6M4 11.5V20h8v-8.5M18 6l4 7h-8zM18 13v7"/>',
};

export type IconName = keyof typeof ICONS;

export const isIcon = (name: string): name is IconName => name in ICONS;

/** For the touch buttons, which are not made by React. */
export const iconSvg = (name: IconName) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

/** Hidden from screen readers, so give what it stands for a label. */
export function Icon({ name }: { name: IconName }) {
  return <span className="icon-box" dangerouslySetInnerHTML={{ __html: iconSvg(name) }} />;
}
