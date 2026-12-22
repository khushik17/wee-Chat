// Tracks this browsing session's meme consumption (feed + doomscroll share it) so we can
// roast the user into a break. Stored in sessionStorage: a new tab or browser = new session.
const KEY = "wee-scroll-session-v2"; // v2: new (shorter) thresholds, old sessions start fresh
// The feed/Doomscroll send a heartbeat every 15s while open, so a longer gap means the user was
// on another page (chats, profile…) or away: that time isn't counted as scrolling.
const IDLE_GAP_MS = 30 * 1000;

// First reality check after 2 min of scrolling (or 25 memes), then again every +3 min (or +30 memes).
export const FIRST_NUDGE = { ms: 2 * 60 * 1000, seen: 25 };
export const NEXT_NUDGE = { ms: 3 * 60 * 1000, seen: 30 };

const listeners = new Set();

function fresh() {
  return { seen: [], liked: 0, activeMs: 0, lastTick: Date.now(), nudges: 0, nextAt: { ...FIRST_NUDGE } };
}

function load() {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY));
    if (s && Array.isArray(s.seen)) return s;
  } catch {
    /* corrupted: start over */
  }
  return fresh();
}

let state = load();

function save() {
  try {
    // Only keep the last 2000 ids: enough to dedupe, small enough for storage.
    if (state.seen.length > 2000) state.seen = state.seen.slice(-2000);
    sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full/blocked: tracking still works in memory */
  }
  listeners.forEach((fn) => fn(getStats()));
}

// Count elapsed time since the last activity, ignoring long gaps (tab closed, user away).
function tick() {
  const now = Date.now();
  const gap = now - (state.lastTick || now);
  if (gap > 0 && gap < IDLE_GAP_MS) state.activeMs += gap;
  state.lastTick = now;
}

export function markSeen(id) {
  if (!id) return;
  tick();
  const key = String(id);
  if (state.seen.includes(key)) return save();
  state.seen.push(key);
  save();
}

export function markLiked() {
  tick();
  state.liked += 1;
  save();
}

export function heartbeat() {
  tick();
  save();
}

export function getStats() {
  const seen = state.seen.length;
  const minutes = state.activeMs / 60000;
  return {
    seen,
    liked: state.liked,
    activeMs: state.activeMs,
    minutes,
    laughRate: seen ? Math.round((state.liked / seen) * 100) : 0,
    nudges: state.nudges,
    due: state.activeMs >= state.nextAt.ms || seen >= state.nextAt.seen,
  };
}

// Called when a report is shown (or snoozed): push the next threshold forward.
export function acknowledgeNudge(snoozeMs = NEXT_NUDGE.ms) {
  state.nudges += 1;
  state.nextAt = { ms: state.activeMs + snoozeMs, seen: state.seen.length + NEXT_NUDGE.seen };
  save();
}

export function resetSession() {
  state = fresh();
  save();
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
