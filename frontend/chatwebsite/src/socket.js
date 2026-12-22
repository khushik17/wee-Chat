import { io } from "socket.io-client";

const SOCKET_URL = import.meta.env.VITE_API_URL?.replace(/\/$/, "") || "http://localhost:3000";

// The server verifies a Clerk session token on every (re)connect and takes the user id from it.
// AppShell registers Clerk's getToken here and then connects.
let getToken = null;

const socket = io(SOCKET_URL, {
  autoConnect: false,
  transports: ["websocket", "polling"],
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 8000,
  auth: (cb) => {
    Promise.resolve(getToken ? getToken() : null)
      .then((token) => cb({ token }))
      .catch(() => cb({ token: null }));
  },
});

// Emits and waits for the server's ack. Rejects if not delivered within `ms` (e.g. offline).
export function emitWithAck(event, payload, ms = 8000) {
  return new Promise((resolve, reject) => {
    socket.timeout(ms).emit(event, payload, (err, res) => {
      if (err) return reject(new Error("You're offline. Message not sent."));
      if (!res?.ok) return reject(Object.assign(new Error(res?.message || "Message couldn't be sent."), { code: res?.error }));
      resolve(res);
    });
  });
}

export function connectSocket(tokenGetter) {
  getToken = tokenGetter;
  if (!socket.connected) socket.connect();
}

export function disconnectSocket() {
  getToken = null;
  socket.disconnect();
}

// Auth rejections aren't retried by socket.io itself: retry with backoff (1.5s → 30s max),
// e.g. when the Clerk token wasn't ready yet right after sign-in.
let authRetries = 0;
socket.on("connect", () => {
  authRetries = 0;
});
socket.on("connect_error", (error) => {
  if (error.message === "unauthorized" && getToken) {
    const delay = Math.min(1500 * 2 ** authRetries, 30000);
    authRetries += 1;
    setTimeout(() => getToken && !socket.connected && socket.connect(), delay);
  } else {
    console.warn("Socket connection error:", error.message);
  }
});

export default socket;
