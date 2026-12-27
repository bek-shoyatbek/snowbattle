import { SNOWBALL } from '@snowbattle/shared';
import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';
import { Invite, LogIn, NewRoom, PasswordForm, Players, PublicRooms, Spinner } from './RoomMenu';
import { MatchResult, Scoreboard } from './Scoreboard';
import { INITIAL_STATUS, startGame } from './game/game';
import { isTouchDevice } from './game/touch';
import { playerName, room } from './net/room';

/** What the keys do, on computers. */
const KEYS: { keys: string[]; icon: IconName; label: string }[] = [
  { keys: ['W', 'A', 'S', 'D'], icon: 'move', label: 'Move' },
  { keys: ['Space'], icon: 'jump', label: 'Jump' },
  { keys: ['R'], icon: 'reload', label: 'Make new snowballs' },
];

/** All playing happens in rooms. Without one in the address, the page is for finding or making one. */
export function App() {
  const container = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState(INITIAL_STATUS);
  const [loggingIn, setLoggingIn] = useState(!playerName);

  // The game draws and updates itself. React only shows the status on top.
  useEffect(
    () =>
      startGame(container.current!, (change) =>
        setStatus((previous) => ({ ...previous, ...change })),
      ),
    [],
  );

  const { connected, full, locked, online, latency, playing } = status;
  const { carried, reloading, hits, knockouts, backIn, match, playerId } = status;
  return (
    <>
      <div className="game" ref={container} />
      {room && (
        <div className="hud">
          {connected && <Players count={online} />}
          {connected && latency !== null && <span>{latency} ms</span>}
          {playing && !connected && (full ? <span role="status">Room full</span> : <Spinner />)}
        </div>
      )}
      {/* The game holds the mouse, so this shows the key. Phones have a real button in touch.ts. */}
      {playing && !isTouchDevice() && (
        <div className="exit">
          <kbd>Esc</kbd>
          <Icon name="leave" />
          Exit
        </div>
      )}
      {connected && (
        <div className="fight">
          <Meter
            icon="snowball"
            left={carried}
            of={SNOWBALL.carried}
            label={reloading ? 'Making snowballs' : 'Snowballs'}
            busy={reloading}
          />
          <Meter
            icon="heart"
            left={SNOWBALL.hitsToKnockOut - hits}
            of={SNOWBALL.hitsToKnockOut}
            label="Hearts"
          />
          <p className="with-icon" role="img" aria-label={`Knockouts: ${knockouts}`}>
            <Icon name="knockout" />
            {knockouts}
          </p>
        </div>
      )}
      {connected && !match.over && <Scoreboard match={match} playerId={playerId} />}
      {playing && connected && match.over && <MatchResult match={match} playerId={playerId} />}
      {/* The key makes the flash start again at every hit. */}
      {hits > 0 && <div className="flash" key={hits} />}
      {playing && !match.over && backIn > 0 && (
        <div className="overlay" role="status">
          <h1>Knocked out!</h1>
          <p>Back in {backIn}</p>
        </div>
      )}
      {playing && !match.over && backIn === 0 && <div className="crosshair" />}
      {loggingIn && (
        <div className="overlay blocking">
          <h1>Snowbattle</h1>
          <LogIn />
        </div>
      )}
      {!room && !loggingIn && (
        <div className="overlay blocking">
          <h1>Snowbattle</h1>
          <div className="room-menu">
            <button
              type="button"
              className="light"
              aria-label={`Change your name, ${playerName}`}
              onClick={() => setLoggingIn(true)}
            >
              {playerName}
              <Icon name="edit" />
            </button>
          </div>
          <PublicRooms rooms={status.rooms} />
          <NewRoom />
        </div>
      )}
      {room && locked && (
        <div className="overlay blocking">
          <h1>Snowbattle</h1>
          <PasswordForm room={room} wrong={locked === 'wrong'} />
        </div>
      )}
      {room && !playing && !locked && (
        <div className="overlay">
          <h1>Snowbattle</h1>
          {/* A tap or click anywhere starts the game. The button is for seeing that, and for keyboards. */}
          {connected ? (
            <button
              type="button"
              className="play"
              onClick={() => container.current!.querySelector('canvas')!.click()}
            >
              <Icon name="play" />
              Play
            </button>
          ) : (
            <Spinner />
          )}
          {isTouchDevice() ? (
            <span className="turn" role="img" aria-label="Turn your phone sideways">
              <Icon name="turn" />
            </span>
          ) : (
            <div className="keys">
              {KEYS.map(({ keys, icon, label }) => (
                <span key={label} className="with-icon" role="img" aria-label={`${keys.join(' ')}: ${label}`}>
                  {keys.map((key) => (
                    <kbd key={key}>{key}</kbd>
                  ))}
                  <Icon name={icon} />
                </span>
              ))}
              <span className="with-icon" role="img" aria-label="Left mouse button: Throw">
                <Icon name="mouse" />
                <Icon name="throw" />
              </span>
            </div>
          )}
          <Invite room={room} online={online} full={full} />
        </div>
      )}
    </>
  );
}

interface MeterProps {
  icon: IconName;
  left: number;
  of: number;
  label: string;
  busy?: boolean;
}

/** One icon for each thing the player can have, filled for those that are left. */
function Meter({ icon, left, of, label, busy }: MeterProps) {
  return (
    <p className={busy ? 'meter busy' : 'meter'} role="img" aria-label={`${label}: ${left} of ${of}`}>
      {Array.from({ length: of }, (_, index) => (
        <span key={index} className={index < left ? 'left' : undefined}>
          <Icon name={icon} />
        </span>
      ))}
    </p>
  );
}
