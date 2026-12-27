import { WS_PATH, roomQuery, type ClientMessage, type Room, type ServerMessage } from '@snowbattle/shared';

const RETRY_MS = 2000;

interface Handlers {
  onOpen(): void;
  onMessage(message: ServerMessage): void;
  onClose(): void;
}

export interface Connection {
  send(message: ClientMessage): void;
  close(): void;
}

/** Connects to a room, or without one to the list of public rooms, and reconnects whenever the connection drops. */
export function connect(room: Room | undefined, handlers: Handlers): Connection {
  // Online the game server has its own address. In development it shares the page's.
  const url = new URL(WS_PATH, import.meta.env.VITE_SERVER_URL ?? window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  if (room) url.search = roomQuery(room);

  let socket: WebSocket;
  let retry: number | undefined;
  let closed = false;

  const open = () => {
    socket = new WebSocket(url);
    socket.onopen = () => {
      if (closed) socket.close();
      else handlers.onOpen();
    };
    socket.onmessage = (event: MessageEvent<string>) => {
      if (!closed) handlers.onMessage(JSON.parse(event.data) as ServerMessage);
    };
    socket.onclose = () => {
      if (closed) return;
      handlers.onClose();
      retry = window.setTimeout(open, RETRY_MS);
    };
  };
  open();

  return {
    send(message) {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    },
    close() {
      closed = true;
      window.clearTimeout(retry);
      // A socket that is still connecting closes itself in onopen.
      if (socket.readyState === WebSocket.OPEN) socket.close();
    },
  };
}
