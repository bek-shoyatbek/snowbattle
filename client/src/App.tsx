import { SNOWBALL, SNOWBALL_KINDS, levelFor } from '@snowbattle/shared';
import { useEffect, useRef, useState } from 'react';
import { CharacterPicker } from './CharacterPicker';
import { Chat } from './Chat';
import { Icon, type IconName } from './Icon';
import { Lobby } from './Lobby';
import { DeleteRoom, ExitButton, Invite, LogIn, NewRoom, PasswordForm, Players, PublicRooms, Spinner } from './RoomMenu';
import { MatchResult, Scoreboard } from './Scoreboard';
import { INITIAL_STATUS, startGame, type Game } from './game/game';
import { isTouchDevice } from './game/touch';
import { logIn, playerName, room, saveCharacter, savedCharacter } from './net/room';

/** What the keys do, on computers. */
const KEYS: { keys: string[]; icon: IconName; label: string }[] = [
  { keys: ['W', 'A', 'S', 'D'], icon: 'move', label: 'Move' },
  { keys: ['Shift'], icon: 'run', label: 'Run' },
  { keys: ['Space'], icon: 'jump', label: 'Jump' },
  { keys: ['C'], icon: 'crouch', label: 'Sit down' },
  { keys: ['R'], icon: 'reload', label: 'Make new snowballs' },
  { keys: ['Enter'], icon: 'chat', label: 'Chat' },
];

/** All playing happens in rooms. Without one in the address, the page is for finding or making one. */
export function App() {
  const container = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState(INITIAL_STATUS);
  const [dressing, setDressing] = useState(false);
  const game = useRef<Game>(undefined);

  // The game draws and updates itself. React only shows the status on top.
  useEffect(() => {
    game.current = startGame(container.current!, (change) => {
      setStatus((previous) => ({ ...previous, ...change }));
      // The match needs the mouse, so it starts without the character picker.
      if ('lobby' in change && !change.lobby) setDressing(false);
    });
    return game.current.stop;
  }, []);

  const { connected, full, locked, creator, closed, online, latency, playing } = status;
  const { carried, reloading, hits, upgradeHits, burning, knockouts, backIn, match, mode, playerId, lobby } = status;
  const inMatch = connected && !lobby;
  const players = connected ? (lobby?.players ?? match.scores) : [];
  const self = players.find(({ id }) => id === playerId);
  const characterButton = (
    <button type="button" className="light" aria-label="Change your character" onClick={() => setDressing(true)}>
      <Icon name="coat" />
      <Icon name="edit" />
    </button>
  );
  const roomButtons = (
    <>
      {characterButton}
      {creator && <DeleteRoom onDelete={() => game.current!.closeRoom()} />}
    </>
  );
  return (
    <>
      <div className="game" ref={container} />
      {/* Before the numbers, so that they stay easy to read on top of it. */}
      {inMatch && burning && <div className="flash burning" />}
      {room && (
        <div className="hud">
          {inMatch && <Players count={online} />}
          {inMatch && latency !== null && <span>{latency} ms</span>}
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
      {inMatch && (
        <div className="fight">
          <Meter
            icon={SNOWBALL_KINDS[mode === 'gun' ? levelFor(upgradeHits) : 0]!.id}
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
          {mode === 'gun' && <Upgrades hits={upgradeHits} />}
        </div>
      )}
      {inMatch && !match.over && <Scoreboard match={match} playerId={playerId} />}
      {playing && inMatch && match.over && <MatchResult match={match} playerId={playerId} />}
      {/* The key makes the flash start again at every hit. */}
      {inMatch && hits > 0 && <div className="flash" key={hits} />}
      {playing && !match.over && backIn > 0 && (
        <div className="overlay" role="status">
          <h1>Knocked out!</h1>
          <p>Back in {backIn}</p>
        </div>
      )}
      {playing && !match.over && backIn === 0 && <div className="crosshair" />}
      {!playerName && (
        <div className="overlay blocking">
          <h1>Snowbattle</h1>
          <LogIn />
        </div>
      )}
      {!room && playerName && (
        <div className="overlay blocking">
          <h1>Snowbattle</h1>
          <div className="room-menu">
            <button
              type="button"
              className="light"
              aria-label={`${playerName}, change your name and character`}
              onClick={() => setDressing(true)}
            >
              <Icon name="coat" />
              {playerName}
              <Icon name="edit" />
            </button>
          </div>
          <NewRoom />
          <PublicRooms rooms={status.rooms} />
        </div>
      )}
      {room && locked && (
        <div className="overlay blocking">
          <h1>Snowbattle</h1>
          <PasswordForm room={room} wrong={locked === 'wrong'} />
        </div>
      )}
      {room && lobby && (
        <Lobby
          room={room}
          mode={mode}
          lobby={lobby}
          playerId={playerId}
          onStart={(seconds) => game.current!.startMatch(seconds)}
          onBots={(count, level) => game.current!.setBots(count, level)}
        >
          {roomButtons}
        </Lobby>
      )}
      {closed && (
        <div className="overlay blocking" role="status">
          <h1>Snowbattle</h1>
          <p className="with-icon">
            <Icon name={closed === 'closed' ? 'delete' : 'leave'} />
            {closed === 'closed' ? 'Room closed' : 'You were removed'}
          </p>
          <div className="room-menu">
            <ExitButton />
          </div>
        </div>
      )}
      {room && !lobby && !playing && !locked && !closed && (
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
          <Invite room={room} mode={mode} online={online} full={full}>
            {roomButtons}
          </Invite>
        </div>
      )}
      {/* On top of the lobby and of who won. */}
      {room && connected && !dressing && (
        <Chat
          lines={status.chat}
          playerId={playerId}
          inLobby={lobby !== undefined}
          canWrite={lobby !== undefined || playing}
          onSay={(text) => game.current!.say(text)}
        />
      )}
      {dressing && (
        <div className="overlay blocking dressing">
          <CharacterPicker
            character={self?.character ?? savedCharacter()}
            takenCoats={players.filter((player) => player !== self && !player.bot).map(({ character }) => character.coat)}
            // A new name loads the page again, which would throw a player out of a match.
            name={room ? undefined : playerName}
            onDone={(character, name) => {
              saveCharacter(character);
              if (name && name !== playerName) logIn(name);
              game.current!.sendCharacter();
              setDressing(false);
            }}
          />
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
    <p className={`meter ${icon} ${busy ? 'busy' : ''}`} role="img" aria-label={`${label}: ${left} of ${of}`}>
      {Array.from({ length: of }, (_, index) => (
        <span key={index} className={index < left ? 'left' : undefined}>
          <Icon name={icon} />
        </span>
      ))}
    </p>
  );
}

/** Every kind of snowball in gun mode, with how close the player is to the next one. */
function Upgrades({ hits }: { hits: number }) {
  const level = levelFor(hits);
  const next = SNOWBALL_KINDS[level + 1];
  const { id, fromHits } = SNOWBALL_KINDS[level]!;
  const label = next ? `${id}, ${next.fromHits - hits} more hits for ${next.id}` : id;
  return (
    <p className="meter upgrades" role="img" aria-label={`Throwing: ${label}`}>
      {SNOWBALL_KINDS.map((kind, index) => (
        <span
          key={kind.id}
          className={`${kind.id} ${index <= level ? 'left' : ''} ${index === level ? 'current' : ''}`}
        >
          <Icon name={kind.id} />
          {kind === next && <i style={{ width: `${((hits - fromHits) / (next.fromHits - fromHits)) * 100}%` }} />}
        </span>
      ))}
    </p>
  );
}
