import { ROOM, type BotLevel, type Mode, type Room } from '@snowbattle/shared';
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
  onBots(count: number, level: BotLevel): void;
  /** More buttons, next to the link. */
  children: ReactNode;
}

/** What is on screen before a match, around the players that `lineup.ts` draws. */
export function Lobby({ room, mode, lobby, playerId, onStart, onBots, children }: Props) {
  const { managerId, players, startsAt, botLevel } = lobby;
  const bots = players.filter(({ bot }) => bot).length;
  return (
    <div className="lobby">
      <Invite room={room} mode={mode} online={players.length - bots} full={false}>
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
            <div className="bots" role="group" aria-label="Bots">
              <button
                type="button"
                className="light"
                aria-label="Remove a bot"
                disabled={bots === 0}
                onClick={() => onBots(bots - 1, botLevel)}
              >
                <Icon name="minus" />
              </button>
              <span className="with-icon" role="status" aria-label={`Bots: ${bots}`}>
                <Icon name="bot" />
                {bots}
              </span>
              <button
                type="button"
                className="light"
                aria-label="Add a bot"
                disabled={players.length >= ROOM.maxPlayers}
                onClick={() => onBots(bots + 1, botLevel)}
              >
                <Icon name="plus" />
              </button>
              <button
                type="button"
                className="light"
                aria-label={`How good the bots are: ${botLevel}`}
                onClick={() => onBots(bots, nextLevel(botLevel))}
              >
                <Icon name={botLevel} />
              </button>
            </div>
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

/** After the last one comes the first again. */
const nextLevel = (level: BotLevel) =>
  ROOM.botLevels[(ROOM.botLevels.indexOf(level) + 1) % ROOM.botLevels.length]!;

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
