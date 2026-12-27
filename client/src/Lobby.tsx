import { ROOM, type Mode, type Room } from '@snowbattle/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { Invite } from './RoomMenu';
import type { LobbyStatus } from './game/game';

interface Props {
  room: Room;
  mode: Mode;
  lobby: LobbyStatus;
  playerId: string;
  onStart(seconds: number | null): void;
  /** More buttons, next to the link. */
  children: ReactNode;
}

/** What is on screen before a match, around the players that `lineup.ts` draws. */
export function Lobby({ room, mode, lobby, playerId, onStart, children }: Props) {
  const { managerId, players, startsAt } = lobby;
  return (
    <div className="lobby">
      <Invite room={room} mode={mode} online={players.length} full={false}>
        {children}
      </Invite>
      <div className="start">
        {startsAt !== undefined && <Countdown to={startsAt} />}
        {playerId === managerId ? (
          <div className="room-menu row">
            <button type="button" className="play" onClick={() => onStart(0)}>
              <Icon name="play" />
              Start
            </button>
            {startsAt === undefined ? (
              ROOM.timers.map((seconds) => (
                <button
                  type="button"
                  className="light"
                  key={seconds}
                  aria-label={`Start in ${seconds} seconds`}
                  onClick={() => onStart(seconds)}
                >
                  <Icon name="timer" />
                  {seconds}
                </button>
              ))
            ) : (
              <button type="button" className="light" aria-label="Stop the timer" onClick={() => onStart(null)}>
                <Icon name="close" />
              </button>
            )}
          </div>
        ) : (
          startsAt === undefined && (
            <span className="waiting" role="img" aria-label="Waiting for the manager to start">
              <Icon name="crown" />
              <Icon name="hourglass" />
            </span>
          )
        )}
      </div>
    </div>
  );
}

const secondsUntil = (time: number) => Math.max(0, Math.ceil((time - performance.now()) / 1000));

/** Counts the seconds by itself, so the server only has to send the time once. */
function Countdown({ to }: { to: number }) {
  const [left, setLeft] = useState(() => secondsUntil(to));
  useEffect(() => {
    const tick = () => setLeft(secondsUntil(to));
    tick();
    const timer = window.setInterval(tick, 200);
    return () => window.clearInterval(timer);
  }, [to]);
  return (
    <p className="countdown" role="timer" aria-label={`Starts in ${left}`}>
      {left}
    </p>
  );
}
