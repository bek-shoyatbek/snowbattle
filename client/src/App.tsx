import { SNOWBALL } from '@snowbattle/shared';
import { useEffect, useRef, useState } from 'react';
import { Invite, NewRoom, PasswordForm } from './RoomMenu';
import { MatchResult, Scoreboard } from './Scoreboard';
import { INITIAL_STATUS, startGame } from './game/game';
import { isTouchDevice } from './game/touch';
import { room } from './net/room';

/** All playing happens in rooms. Without one in the address, the page is for making one. */
export function App() {
  const container = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState(INITIAL_STATUS);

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
          <p role="status">
            {connected && `${online} in this room`}
            {!connected && !locked && (full ? 'This room is full. Waiting for a place…' : 'Connecting to the server…')}
            {connected && latency !== null && `, ${latency} ms`}
          </p>
        </div>
      )}
      {connected && (
        <div className="fight">
          <p>{reloading ? 'Making snowballs…' : `Snowballs ${carried}/${SNOWBALL.carried}`}</p>
          <p>
            Hits taken {hits}/{SNOWBALL.hitsToKnockOut}
          </p>
          <p>Knockouts {knockouts}</p>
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
      {!room && (
        <div className="overlay blocking">
          <h1>Snowbattle</h1>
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
          {isTouchDevice() ? (
            <>
              <p>Tap to play</p>
              <p className="keys">Left thumb to move, right thumb to look</p>
              <p className="keys">Hold Throw and drag to aim while throwing</p>
              <p className="keys turn">Turn your phone sideways to see more</p>
            </>
          ) : (
            <>
              <p>Click to play</p>
              <p className="keys">WASD to move, Space to jump, mouse to look, Esc to stop</p>
              <p className="keys">Left click to throw, R to make new snowballs</p>
            </>
          )}
          <Invite room={room} online={online} full={full} />
        </div>
      )}
    </>
  );
}
