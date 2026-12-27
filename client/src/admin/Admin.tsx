import { ADMIN_PATH, type AdminOverview, type AdminRoom } from '@snowbattle/shared';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../Icon';
import { MapName, ModeIcon, Players, Spinner } from '../RoomMenu';
import { Analytics } from './Analytics';

const REFRESH_MS = 30_000;
/** Only for this tab. The browser's password manager can remember it for longer. */
const KEY = 'admin-key';

/** The page at `/admin`. The server checks the key at every request, so this page itself is no secret. */
export function Admin() {
  const [key, setKey] = useState(() => sessionStorage.getItem(KEY) ?? '');
  const [overview, setOverview] = useState<AdminOverview & { at: number }>();
  const [problem, setProblem] = useState('');

  const ask = useCallback(
    async (path = '', method = 'GET') => {
      try {
        const response = await fetch(ADMIN_PATH + path, { method, headers: { Authorization: `Bearer ${key}` } });
        if (response.status === 401) {
          sessionStorage.removeItem(KEY);
          setKey('');
          setOverview(undefined);
        }
        if (!response.ok) throw new Error(await response.text());
        setProblem('');
        return response;
      } catch (error) {
        setProblem(error instanceof Error ? error.message : String(error));
        return undefined;
      }
    },
    [key],
  );

  const refresh = useCallback(async () => {
    const response = await ask();
    if (response) setOverview({ ...((await response.json()) as AdminOverview), at: Date.now() });
  }, [ask]);

  useEffect(() => {
    if (!key) return;
    const first = window.setTimeout(() => void refresh());
    // Every refresh counts towards the daily limit, so a tab in the background doesn't.
    const timer = window.setInterval(() => document.hidden || void refresh(), REFRESH_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [key, refresh]);

  const remove = async (question: string, path: string) => {
    if (!window.confirm(question)) return;
    if (await ask(path, 'DELETE')) await refresh();
  };

  return (
    <main>
      <header>
        <h1>Snowbattle admin</h1>
        {overview && (
          <>
            <button type="button" aria-label="Refresh" onClick={() => void refresh()}>
              <Icon name="reload" />
            </button>
            <button
              type="button"
              aria-label="Log out"
              onClick={() => {
                sessionStorage.removeItem(KEY);
                window.location.reload();
              }}
            >
              <Icon name="leave" />
            </button>
          </>
        )}
      </header>
      <p className="problem" role="alert">
        {problem}
      </p>
      {!key && (
        <KeyForm
          onKey={(typed) => {
            sessionStorage.setItem(KEY, typed);
            setKey(typed);
          }}
        />
      )}
      {key && !overview && !problem && <Spinner />}
      {overview && (
        <>
          <Rooms rooms={overview.rooms} onRemove={(question, path) => void remove(question, path)} />
          <Analytics days={overview.days} now={overview.at} />
        </>
      )}
    </main>
  );
}

function KeyForm({ onKey }: { onKey(key: string): void }) {
  const [typed, setTyped] = useState('');
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (typed.trim()) onKey(typed.trim());
      }}
    >
      <input
        type="password"
        autoFocus
        autoComplete="current-password"
        placeholder="Admin key"
        aria-label="Admin key"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      <button type="submit">
        <Icon name="key" />
        Open
      </button>
    </form>
  );
}

interface RoomsProps {
  rooms: AdminRoom[];
  onRemove(question: string, path: string): void;
}

function Rooms({ rooms, onRemove }: RoomsProps) {
  const online = rooms.reduce((sum, { players }) => sum + players.length, 0);
  return (
    <section>
      <h2>
        Open rooms: {rooms.length}, players: {online}
      </h2>
      {rooms.length === 0 && <p className="card">No rooms are open</p>}
      <ul className="rooms">
        {rooms.map((room) => (
          <li key={room.code} className="card">
            <div className="facts">
              <strong>
                <MapName id={room.mapId} />
              </strong>
              <ModeIcon mode={room.mode} />
              <span className="with-icon">
                <Icon name={room.isPublic ? 'globe' : room.locked ? 'key' : 'lock'} />
                {room.isPublic ? 'Public' : room.locked ? 'Password' : 'Private'}
              </span>
              <span className="with-icon">
                <Icon name={room.playing ? 'play' : 'hourglass'} />
                {room.playing ? 'Playing' : 'Lobby'}
              </span>
              <Players count={room.players.length} />
              {room.bots > 0 && (
                <span className="with-icon" role="img" aria-label={`${room.bots} bots`}>
                  <Icon name="bot" />
                  {room.bots}
                </span>
              )}
              <button
                type="button"
                className="danger"
                onClick={() => onRemove('Close this room for everyone in it?', `/rooms/${room.code}`)}
              >
                <Icon name="close" />
                Close room
              </button>
            </div>
            <ul className="people">
              {room.players.map(({ id, name }) => (
                <li key={id}>
                  {name}
                  <button
                    type="button"
                    aria-label={`Remove ${name}`}
                    title={`Remove ${name}`}
                    onClick={() => onRemove(`Remove ${name} from this room?`, `/rooms/${room.code}/players/${id}`)}
                  >
                    <Icon name="close" />
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
