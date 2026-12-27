import { ROOM, findMap, type Room } from '@snowbattle/shared';
import { useRef, useState, type InputHTMLAttributes } from 'react';
import { isTouchDevice } from './game/touch';
import { openNewRoom, openRoom, room, roomLink, savedPassword } from './net/room';

/** Makes a room or, inside one, invites friends to it. */
export function RoomMenu({ online, full }: { online: number; full: boolean }) {
  if (room) return <Invite room={room} online={online} full={full} />;
  return <NewRoom />;
}

function NewRoom() {
  const [password, setPassword] = useState('');
  return (
    <div className="room-menu">
      <p>Or make a room for friends and pick its map</p>
      <div className="row">
        <PasswordField
          placeholder="Password (optional)"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>
      <div className="row">
        {ROOM.mapIds.map((id) => (
          <button type="button" key={id} onClick={() => openNewRoom(id, password.trim())}>
            {findMap(id)!.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Asks for the password of the room in the link. */
export function PasswordForm({ room, wrong }: { room: Room; wrong: boolean }) {
  const [password, setPassword] = useState('');
  return (
    <form
      className="room-menu"
      onSubmit={(event) => {
        event.preventDefault();
        if (password.trim()) openRoom(room, password.trim());
      }}
    >
      <p role="status">{wrong ? 'That password is wrong. Try again.' : 'This room has a password.'}</p>
      <div className="row">
        <PasswordField
          placeholder="Password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <button type="submit">Join</button>
      </div>
      <a href="/">Leave the room</a>
    </form>
  );
}

/** Shows what is typed, because it is a password to tell friends and not a personal one. */
function PasswordField(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      aria-label={props.placeholder}
      maxLength={ROOM.maxPasswordLength}
      autoCapitalize="none"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
    />
  );
}

function Invite({ room, online, full }: { room: Room; online: number; full: boolean }) {
  const link = roomLink(room);
  const password = savedPassword();
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  // Computers can share too, but people there expect to paste the link themselves.
  const canShare = isTouchDevice() && 'share' in navigator;

  const invite = async () => {
    try {
      if (canShare) {
        // Without a `text`, because on iPhones Copy would then take that and drop the link.
        await navigator.share({ title: 'Snowbattle', url: link });
      } else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      }
    } catch {
      // They closed the share sheet, or the browser refuses. The link can still be copied by hand.
      field.current?.select();
    }
  };

  return (
    <div className="room-menu">
      <p role="status">
        {full
          ? 'This room is full. You get in as soon as someone leaves.'
          : `Friends who open this link play here with you. Players: ${online}/${ROOM.maxPlayers}`}
      </p>
      <div className="row">
        <input
          ref={field}
          readOnly
          value={link}
          aria-label="Link to this room"
          onFocus={(event) => event.target.select()}
        />
        <button type="button" onClick={() => void invite()}>
          {canShare ? 'Share' : copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
      {password && (
        <p>
          They also need the password: <strong>{password}</strong>
        </p>
      )}
      <a href="/">Leave the room</a>
    </div>
  );
}
