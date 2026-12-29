import { CHAT, ChatLimit, LOOKS, cleanChat } from '@snowbattle/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Icon } from './Icon';
import type { ChatLine } from './game/game';

/** How long a line stays on screen during a match. */
const SHOWN_MS = 8000;
/** Y is what Counter-Strike uses. */
const OPEN_KEYS = ['Enter', 'KeyY'];

const limit = new ChatLimit();

interface Props {
  lines: ChatLine[];
  playerId: string;
  inLobby: boolean;
  /** False while the menu is open during a match. */
  canWrite: boolean;
  onSay(text: string): void;
}

/** What players say, and the field to join in. The game goes on behind it. */
export function Chat({ lines, playerId, inLobby, canWrite, onSay }: Props) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  /** True after too many messages, until the player types on. */
  const [tooFast, setTooFast] = useState(false);
  // A match that starts or ends needs the keys and the screen. What was typed stays for later.
  const scene = canWrite ? (inLobby ? 'lobby' : 'match') : 'menu';
  const [lastScene, setLastScene] = useState(scene);
  if (scene !== lastScene) {
    setLastScene(scene);
    setOpen(false);
  }
  const form = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const now = useNow(lines);

  const write = useCallback(() => {
    // At once, because phones only show their keyboard for a focus during the tap.
    flushSync(() => setOpen(true));
    field.current?.focus();
  }, []);

  useEffect(() => {
    if (!canWrite) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!OPEN_KEYS.includes(event.code) || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      // Enter also presses the button that was used last.
      if (target.closest(event.code === 'Enter' ? 'a, button, input, select, dialog' : 'input, select, dialog')) return;
      // Or the key would go on into the field.
      event.preventDefault();
      write();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [canWrite, write]);

  // On phones, tapping the game puts the keyboard away.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = ({ pointerType, target }: PointerEvent) => {
      if (pointerType !== 'mouse' && !form.current?.contains(target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const send = () => {
    const message = cleanChat(text);
    if (message && !limit.allow(performance.now())) {
      setTooFast(true);
      return;
    }
    if (message) onSay(message);
    setText('');
    // While waiting there is time to say more.
    if (!inLobby || !message) setOpen(false);
  };

  return (
    <div className={`chat ${inLobby ? 'waiting-room' : ''} ${open ? 'open' : ''}`}>
      <ul className="lines" role="log" aria-label="Chat">
        {lines.map(({ number, at, playerId: from, name, coat, text: said }) => (
          <li
            key={number}
            className={`${from === playerId ? 'you' : ''} ${open || inLobby || now < at + SHOWN_MS ? '' : 'old'}`}
          >
            <span className="coat" style={{ background: LOOKS.coat[coat] }} />
            <b>{name}</b> {said}
          </li>
        ))}
      </ul>
      {open ? (
        <form
          ref={form}
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <input
            ref={field}
            value={text}
            aria-label="Message"
            maxLength={CHAT.maxLength}
            autoComplete="off"
            enterKeyHint="send"
            onChange={(event) => {
              setText(event.target.value);
              setTooFast(false);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setOpen(false);
              // The key that opened the chat may still be down.
              if (event.repeat && !text) event.preventDefault();
            }}
          />
          <button type="submit" aria-label={tooFast ? 'Too fast, wait a moment' : 'Send'}>
            <Icon name={tooFast ? 'hourglass' : 'send'} />
          </button>
        </form>
      ) : (
        canWrite && (
          <button type="button" className="write" aria-label="Chat" title="Chat" onClick={write}>
            <Icon name="chat" />
          </button>
        )
      )}
    </div>
  );
}

/** The time, updated only when the next line gets too old. */
function useNow(lines: ChatLine[]): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const next = lines.find(({ at }) => now < at + SHOWN_MS);
    if (!next) return;
    const timer = window.setTimeout(() => setNow(performance.now()), next.at + SHOWN_MS - performance.now() + 20);
    return () => window.clearTimeout(timer);
  }, [lines, now]);
  return now;
}
