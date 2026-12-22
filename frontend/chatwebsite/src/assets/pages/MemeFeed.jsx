import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import InfiniteScroll from "react-infinite-scroll-component";
import { motion as Motion, AnimatePresence } from "framer-motion";
import {
  Flame,
  Sparkles,
  Bookmark,
  RefreshCw,
  Wand2,
  Bot,
  UserPlus,
  Check,
  HeartHandshake,
  ChevronRight,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  X,
  Zap,
  User,
} from "lucide-react";
import AppShell from "../components/AppShell";
import MemeCard from "../components/Chatmeme";
import ShareModal from "../components/Sharemodel";
import CommentModal from "../components/CommentModal";
import ScrollReport from "../components/ScrollReport";
import { markLiked } from "../../lib/scrollSession";
import { Avatar, EmptyState } from "../components/ui";
import { useApi } from "../../lib/useApi";
import { toast, errorMessage } from "../../lib/toast";
import { compactNumber } from "../../lib/format";
import socket from "../../socket";
import "../../styles/feed.css";

const TABS = [
  { id: "fresh", label: "Fresh", icon: <Sparkles size={15} /> },
  { id: "trending", label: "Trending", icon: <Flame size={15} /> },
  { id: "saved", label: "Saved", icon: <Bookmark size={15} /> },
];
const PAGE = 9;

// Meme Genie (inline "Genie mode"): same presets as the chat page's GenieModal.
const GENIE_VIBES = [
  "Monday mood",
  "Exam stress",
  "Friday night plans",
  "When the code finally works",
  "Gym motivation",
  "Group project partners",
];
const GENIE_MAX = 120;
const GENIE_LIMIT = 12;
const GENIE_EMPTY = { vibe: "", memes: null, line: "", loading: false, error: "" };

const RAIL_KEY = "wee-feed-rail";

const cleanVibe = (v) => String(v || "").trim().slice(0, GENIE_MAX);
const scrollFeedTop = (smooth = true) =>
  document.getElementById("app-scroll")?.scrollTo({ top: 0, behavior: smooth ? "smooth" : "auto" });

// Below this width the right rail doesn't fit next to the feed: it becomes a slide-over drawer.
const RAIL_COMPACT_QUERY = "(max-width: 1199px)";

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const onChange = (e) => setMatches(e.matches);
    setMatches(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

function readRailOpen() {
  try {
    return localStorage.getItem(RAIL_KEY) !== "closed";
  } catch {
    return true;
  }
}

function PostSkeleton() {
  return (
    <div className="fd-post fd-post-skeleton" aria-hidden="true">
      <div className="fd-post-head">
        <div className="skeleton" style={{ width: 34, height: 34, borderRadius: "50%" }} />
        <div className="skeleton" style={{ height: 12, width: 140 }} />
      </div>
      <div className="skeleton" style={{ height: 380, borderRadius: 0 }} />
      <div className="fd-post-body">
        <div className="skeleton" style={{ height: 14, width: "35%" }} />
        <div className="skeleton" style={{ height: 13, width: "80%", marginTop: 12 }} />
        <div className="skeleton" style={{ height: 13, width: "55%", marginTop: 8 }} />
      </div>
    </div>
  );
}

// Friends as "stories": online first; tap opens a DM.
function StoriesRow({ friends, online, loading, onOpen }) {
  const sorted = useMemo(
    () => [...friends].sort((a, b) => Number(online.has(b.clerkId)) - Number(online.has(a.clerkId))),
    [friends, online]
  );

  return (
    <section className="fd-stories" aria-label="Friends">
      <Link to="/chat/bot" className="fd-story" title="Chat with Wee AI">
        <span className="fd-story-ring fd-story-ring-ai">
          <span className="fd-story-ai">
            <Bot size={26} />
          </span>
        </span>
        <span className="fd-story-name">Wee AI</span>
      </Link>

      {loading ? (
        [0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="fd-story" aria-hidden="true">
            <span className="skeleton fd-story-skel" />
            <span className="skeleton" style={{ height: 9, width: 44, marginTop: 4 }} />
          </div>
        ))
      ) : sorted.length === 0 ? (
        <Link to="/friends" className="fd-story" title="Find friends">
          <span className="fd-story-ring fd-story-ring-add">
            <span className="fd-story-ai fd-story-add">
              <UserPlus size={24} />
            </span>
          </span>
          <span className="fd-story-name">Find friends</span>
        </Link>
      ) : (
        sorted.map((f) => {
          const isOnline = online.has(f.clerkId);
          return (
            <button
              key={f.clerkId}
              type="button"
              className="fd-story"
              onClick={() => onOpen(f)}
              title={`Message ${f.username}${isOnline ? " (online)" : ""}`}
            >
              <span className={`fd-story-ring ${isOnline ? "is-online" : ""}`}>
                <Avatar name={f.username} src={f.profilePicture} size={58} online={isOnline} />
              </span>
              <span className="fd-story-name">{f.username}</span>
            </button>
          );
        })
      )}
    </section>
  );
}

// Inline Genie panel that slides open under the toolbar.
function GeniePanel({ open, draft, onDraft, onSubmit, onClose, busy }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <Motion.div
          id="fd-genie-panel"
          className="fd-genie-panel-wrap"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <section className="fd-genie-panel" aria-label="Meme Genie">
            <div className="fd-genie-panel-head">
              <span className="fd-genie-badge-orb" aria-hidden="true">
                <Wand2 size={16} />
              </span>
              <div className="fd-genie-panel-title">
                <strong>Meme Genie</strong>
                <small>Describe a mood, a moment or a reaction. The Genie turns your feed into matching memes.</small>
              </div>
              <button type="button" className="icon-btn icon-btn-sm fd-genie-close" onClick={onClose} aria-label="Close Meme Genie">
                <X size={16} />
              </button>
            </div>

            <form
              className="fd-genie-form"
              onSubmit={(e) => {
                e.preventDefault();
                onSubmit(draft);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") onClose();
              }}
            >
              <div className="fd-genie-input">
                <input
                  className="input"
                  placeholder='e.g. "when the group chat goes silent"'
                  value={draft}
                  maxLength={GENIE_MAX}
                  onChange={(e) => onDraft(e.target.value)}
                  aria-label="Describe a vibe"
                  autoFocus
                />
                {draft.length > GENIE_MAX - 30 && (
                  <span className="fd-genie-count" aria-live="polite">
                    {draft.length}/{GENIE_MAX}
                  </span>
                )}
              </div>
              <button type="submit" className="btn btn-primary fd-genie-find" disabled={!draft.trim() || busy}>
                <Sparkles size={16} /> <span>Find</span>
              </button>
            </form>

            <div className="fd-genie-presets" aria-label="Vibe ideas">
              {GENIE_VIBES.map((v) => (
                <button key={v} type="button" className="chip" onClick={() => onSubmit(v)} disabled={busy}>
                  {v}
                </button>
              ))}
            </div>
          </section>
        </Motion.div>
      )}
    </AnimatePresence>
  );
}

// Highlighted strip above the genie results: vibe, AI line, edit / on-off / clear.
function GenieBanner({ genie, on, onEdit, onToggle, onClear }) {
  const count = genie.memes?.length || 0;
  return (
    <Motion.section
      className={`fd-genie-banner ${on ? "is-on" : "is-off"}`}
      aria-label="Genie mode"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
    >
      <span className="fd-genie-banner-icon" aria-hidden="true">
        <Wand2 size={19} />
      </span>
      <div className="fd-genie-banner-text">
        <div className="fd-genie-banner-title">
          <span className="fd-genie-banner-vibe" title={genie.vibe}>
            ✨ Genie: “{genie.vibe}”
          </span>
          {on && <span className="badge badge-ai">AI</span>}
        </div>
        {on ? (
          genie.loading ? (
            <p className="fd-genie-banner-line">Looking at the memes for your vibe… (the AI checks each image, ~30s)</p>
          ) : genie.error ? (
            <p className="fd-genie-banner-line">The Genie hit a snag.</p>
          ) : (
            <>
              {genie.line && <p className="fd-genie-banner-line">🧞 {genie.line}</p>}
              <small className="fd-genie-banner-meta">
                {count === 0
                  ? "No meme truly fit this vibe, so nothing random is shown. Try wording it differently."
                  : `${count} ${count === 1 ? "meme" : "memes"} hand-checked for this vibe. Each card says why it fits.`}
              </small>
            </>
          )
        ) : (
          <p className="fd-genie-banner-line">Genie mode is off. Showing your regular feed.</p>
        )}
      </div>
      <div className="fd-genie-controls">
        <button type="button" className="fd-genie-ctl" onClick={onEdit} title="Edit the vibe">
          <Pencil size={14} /> <span>Edit</span>
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Genie mode"
          className={`fd-switch ${on ? "is-on" : ""}`}
          onClick={onToggle}
          title={on ? "Turn Genie mode off" : "Turn Genie mode on"}
        >
          <span className="fd-switch-track" aria-hidden="true">
            <span className="fd-switch-knob" />
          </span>
          <span className="fd-switch-text" aria-hidden="true">{on ? "On" : "Off"}</span>
        </button>
        <button
          type="button"
          className="fd-genie-ctl fd-genie-ctl-clear"
          onClick={onClear}
          title="Clear Genie results"
          aria-label="Clear Genie results"
        >
          <X size={15} />
        </button>
      </div>
    </Motion.section>
  );
}

const REASON_TEXT = {
  chatted: "You've chatted before",
  new: "New to Wee-Chat",
};

// On wide screens the rail sits next to the feed; below 1200px it is a drawer (`compact`).
function RightRail({ open, compact, onClose, me, suggestions, loading, requested, onAdd, onGenie }) {
  const user = me?.user;
  const level = me?.level;
  const stats = me?.stats || {};

  return (
    <aside
      id="fd-rail"
      className={`fd-rail ${compact ? "is-drawer" : ""} ${compact && open ? "is-open" : ""}`}
      aria-label="Your corner"
      aria-hidden={!open}
      inert={!open}
      role={compact ? "dialog" : undefined}
      aria-modal={compact ? true : undefined}
    >
      {compact && (
        <div className="fd-rail-drawer-head">
          <strong>Your corner</strong>
          <button type="button" className="icon-btn icon-btn-sm" onClick={onClose} aria-label="Close your corner">
            <X size={18} />
          </button>
        </div>
      )}
      <div className="fd-rail-scroll">
        {/* Mini profile */}
        {user ? (
          <Link to="/profile" className="fd-rail-card fd-me" title="Open your profile">
            <div className="fd-me-top">
              <Avatar name={user.username} src={user.profilePicture} size={52} />
              <div className="fd-me-info">
                <strong>{user.username}</strong>
                {level && (
                  <span className="fd-level-chip">
                    {level.emoji} {level.name}
                  </span>
                )}
              </div>
              <ChevronRight size={18} className="fd-me-chevron" />
            </div>
            {level && (
              <div className="fd-level">
                <div className="fd-level-bar">
                  <span style={{ width: `${Math.min(100, Math.max(0, level.progress || 0))}%` }} />
                </div>
                <span className="fd-level-text">
                  {level.next
                    ? `${level.points} pts · ${Math.max(0, level.next.min - level.points)} to ${level.next.emoji} ${level.next.name}`
                    : `${level.points} pts · max level`}
                </span>
              </div>
            )}
            <div className="fd-me-stats">
              <span><strong>{compactNumber(stats.liked)}</strong> liked</span>
              <span><strong>{compactNumber(stats.shared)}</strong> shared</span>
              <span><strong>{compactNumber(stats.friends)}</strong> friends</span>
            </div>
          </Link>
        ) : (
          <div className="fd-rail-card fd-me" aria-hidden="true">
            <div className="fd-me-top">
              <div className="skeleton" style={{ width: 52, height: 52, borderRadius: "50%" }} />
              <div className="fd-me-info">
                <div className="skeleton" style={{ height: 13, width: 110 }} />
                <div className="skeleton" style={{ height: 11, width: 70, marginTop: 8 }} />
              </div>
            </div>
          </div>
        )}

        {/* Suggestions */}
        <section className="fd-rail-section">
          <div className="fd-rail-head">
            <h3>Taste twins for you</h3>
            <Link to="/friends" className="fd-rail-link">See all</Link>
          </div>
          {loading ? (
            [0, 1, 2].map((i) => (
              <div key={i} className="fd-suggest" aria-hidden="true">
                <div className="skeleton" style={{ width: 38, height: 38, borderRadius: "50%" }} />
                <div className="fd-suggest-info">
                  <div className="skeleton" style={{ height: 11, width: 90 }} />
                  <div className="skeleton" style={{ height: 10, width: 120, marginTop: 6 }} />
                </div>
              </div>
            ))
          ) : suggestions.length === 0 ? (
            <p className="fd-rail-empty">Like a few memes and we'll find people who laugh at the same stuff.</p>
          ) : (
            suggestions.slice(0, 5).map((s) => {
              const rel = requested[s.clerkId];
              return (
                <div key={s.clerkId} className="fd-suggest">
                  <Link to={`/u/${s.clerkId}`} className="fd-suggest-person" title={`View ${s.username}'s profile`}>
                    <Avatar name={s.username} src={s.profilePicture} size={38} />
                    <span className="fd-suggest-info">
                      <strong>{s.username}</strong>
                      <span>
                        {s.reason === "taste"
                          ? `${s.sharedLikes || 0} meme${s.sharedLikes === 1 ? "" : "s"} in common`
                          : REASON_TEXT[s.reason] || "Suggested for you"}
                      </span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    className={`fd-add-btn ${rel ? "is-done" : ""}`}
                    onClick={() => onAdd(s.clerkId)}
                    disabled={Boolean(rel)}
                    aria-label={rel ? `Request sent to ${s.username}` : `Add ${s.username} as a friend`}
                  >
                    {rel === "pending" ? (
                      <span className="spinner" style={{ "--size": "14px" }} />
                    ) : rel === "friends" ? (
                      <><Check size={14} /> Friends</>
                    ) : rel ? (
                      <><Check size={14} /> Requested</>
                    ) : (
                      <><UserPlus size={14} /> Add</>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </section>

        {/* Feature tips */}
        <section className="fd-rail-card fd-tips">
          <h3>Things to try</h3>
          <Link to="/scroll" className="fd-tip">
            <span className="fd-tip-icon fd-tip-blue"><Zap size={16} /></span>
            <span><strong>Doomscroll mode</strong><small>Full-screen reels with reactions & combos.</small></span>
          </Link>
          <button type="button" className="fd-tip" onClick={onGenie}>
            <span className="fd-tip-icon fd-tip-violet"><Wand2 size={16} /></span>
            <span><strong>Meme Genie</strong><small>Describe a vibe and turn your feed into it.</small></span>
          </button>
          <div className="fd-tip">
            <span className="fd-tip-icon fd-tip-cyan"><Sparkles size={16} /></span>
            <span><strong>Explain</strong><small>Don't get a joke? AI breaks it down.</small></span>
          </div>
          <Link to="/friends" className="fd-tip">
            <span className="fd-tip-icon fd-tip-pink"><HeartHandshake size={16} /></span>
            <span><strong>Humor Match</strong><small>See how in sync your humor is with friends.</small></span>
          </Link>
          <Link to="/chat" className="fd-tip">
            <span className="fd-tip-icon fd-tip-amber"><Flame size={16} /></span>
            <span><strong>Streaks</strong><small>Swap memes daily to keep the fire going.</small></span>
          </Link>
        </section>

        <footer className="fd-rail-footer">
          <span>© {new Date().getFullYear()} Wee-Chat</span>
          <span>·</span>
          <span>Made for meme lords</span>
        </footer>
      </div>
    </aside>
  );
}

export default function MemeFeed() {
  const api = useApi();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get("tab")) ? params.get("tab") : "fresh";
  // Genie mode is on whenever the URL carries ?genie=<vibe>.
  const genieVibe = cleanVibe(params.get("genie"));
  const genieOn = Boolean(genieVibe);

  const [memes, setMemes] = useState([]);
  const [hasMore, setHasMore] = useState(true);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [commentMeme, setCommentMeme] = useState(null);
  const [shareMeme, setShareMeme] = useState(null);

  const [genie, setGenie] = useState(GENIE_EMPTY);
  const [panelOpen, setPanelOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [railOpen, setRailOpen] = useState(readRailOpen);
  const railCompact = useMediaQuery(RAIL_COMPACT_QUERY);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawer = railCompact && drawerOpen;

  const [social, setSocial] = useState({ loading: true, friends: [], suggestions: [] });
  const [me, setMe] = useState(null);
  const [online, setOnline] = useState(() => new Set());
  const [requested, setRequested] = useState({});

  const seen = useRef(new Set());
  const requestId = useRef(0);
  const genieRequestId = useRef(0);
  const genieAsked = useRef(""); // vibe of the last genie search started (avoids duplicate calls)
  const memesRef = useRef(memes);
  memesRef.current = memes;
  const genieMemesRef = useRef(genie.memes);
  genieMemesRef.current = genie.memes;

  // Persist the right-rail open/closed preference.
  useEffect(() => {
    try {
      localStorage.setItem(RAIL_KEY, railOpen ? "open" : "closed");
    } catch {
      /* storage unavailable: the preference just won't persist */
    }
  }, [railOpen]);

  // The drawer closes on Escape (and whenever the screen grows wide enough for the inline rail).
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e) => e.key === "Escape" && setDrawerOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  const toggleRail = () => (railCompact ? setDrawerOpen((o) => !o) : setRailOpen((o) => !o));
  const railShown = railCompact ? drawer : railOpen;

  // Friends, suggestions and the mini profile (best effort: the feed works without them).
  useEffect(() => {
    let alive = true;
    api
      .get("/friends")
      .then((res) => {
        if (!alive) return;
        setSocial({ loading: false, friends: res.data.friends || [], suggestions: res.data.suggestions || [] });
      })
      .catch(() => alive && setSocial((s) => ({ ...s, loading: false })));
    api
      .get("/users/me")
      .then((res) => alive && setMe(res.data))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [api]);

  // Online presence for the stories row.
  useEffect(() => {
    const onOnline = (ids) => setOnline(new Set(Array.isArray(ids) ? ids : []));
    socket.on("online_users", onOnline);
    socket.emit("get_online_users");
    return () => socket.off("online_users", onOnline);
  }, []);

  // Merges URL params (null/"" deletes a key), keeping everything else.
  const updateParams = useCallback(
    (patch, replace = false) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
          return next;
        },
        { replace }
      ),
    [setParams]
  );

  // Loads the next page (or the first page when reset). Stale responses (tab switched) are dropped.
  const load = useCallback(
    async (reset = false) => {
      const id = ++requestId.current;
      const current = reset ? [] : memesRef.current;
      const query = { tab, limit: PAGE };
      if (tab === "fresh") {
        if (current.length) query.lastId = current[current.length - 1]._id;
      } else {
        query.offset = current.length;
      }

      try {
        const res = await api.get("/memes", { params: query });
        if (id !== requestId.current) return;
        if (reset) seen.current = new Set();
        const page = res.data.memes || [];
        const fresh = page.filter((m) => !seen.current.has(m._id));
        fresh.forEach((m) => seen.current.add(m._id));
        setMemes(reset ? fresh : (prev) => [...prev, ...fresh]);
        setHasMore(page.length === PAGE);
      } catch (err) {
        if (id !== requestId.current) return;
        toast.error(errorMessage(err, "Couldn't load memes."));
        setHasMore(false);
      } finally {
        if (id === requestId.current) setInitialLoading(false);
      }
    },
    [api, tab]
  );

  useEffect(() => {
    setInitialLoading(true);
    setMemes([]);
    setHasMore(true);
    scrollFeedTop(false);
    load(true);
  }, [load]);

  // Asks the Genie for memes matching a vibe. Results are full feed posts (same shape as GET /memes).
  const runGenie = useCallback(
    async (vibe) => {
      const id = ++genieRequestId.current;
      genieAsked.current = vibe;
      setGenie({ ...GENIE_EMPTY, vibe, loading: true });
      try {
        const res = await api.post("/memes/genie", { vibe, limit: GENIE_LIMIT });
        if (id !== genieRequestId.current) return;
        setGenie({
          vibe,
          memes: Array.isArray(res.data?.memes) ? res.data.memes : [],
          line: res.data?.line || "",
          loading: false,
          error: "",
        });
      } catch (err) {
        if (id !== genieRequestId.current) return;
        setGenie({
          ...GENIE_EMPTY,
          vibe,
          error: errorMessage(err, "The Genie couldn't help this time. Try again in a moment."),
        });
      }
    },
    [api]
  );

  // ?genie=<vibe> in the URL (first load, refresh, back/forward) runs the search once per vibe.
  useEffect(() => {
    if (genieVibe && genieVibe !== genieAsked.current) runGenie(genieVibe);
  }, [genieVibe, runGenie]);

  const searchGenie = (value) => {
    const vibe = cleanVibe(value);
    if (!vibe || (genieOn && genie.loading)) return;
    setDraft(vibe);
    setPanelOpen(false);
    runGenie(vibe);
    updateParams({ genie: vibe });
    scrollFeedTop();
  };

  const openGeniePanel = () => {
    setDraft(genie.vibe || genieVibe || "");
    setPanelOpen(true);
    scrollFeedTop();
  };

  const toggleGeniePanel = () => (panelOpen ? setPanelOpen(false) : openGeniePanel());

  // On/off keeps the last results; turning it back on shows them again without a new call.
  const toggleGenieMode = () => {
    if (genieOn) updateParams({ genie: null }, true);
    else if (genie.vibe) updateParams({ genie: genie.vibe }, true);
    scrollFeedTop(false);
  };

  const clearGenie = () => {
    genieRequestId.current++;
    genieAsked.current = "";
    setGenie(GENIE_EMPTY);
    setPanelOpen(false);
    setDraft("");
    if (genieOn) updateParams({ genie: null }, true);
  };

  const refresh = async () => {
    if (genieOn) {
      if (!genie.loading) runGenie(genieVibe);
      return;
    }
    if (refreshing) return;
    setRefreshing(true);
    try {
      if (tab === "fresh") await api.get("/refreshMemes");
      await load(true);
      scrollFeedTop();
      toast.success(tab === "fresh" ? "Fresh memes loaded ✨" : "Feed refreshed");
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't refresh the feed."));
    } finally {
      setRefreshing(false);
    }
  };

  // Optimistic updates apply to both the tab feed and the genie results.
  const updateMeme = useCallback((id, patch) => {
    const apply = (list) =>
      list.map((m) => (m._id === id ? { ...m, ...(typeof patch === "function" ? patch(m) : patch) } : m));
    setMemes(apply);
    setGenie((g) => (g.memes ? { ...g, memes: apply(g.memes) } : g));
  }, []);

  const findMeme = (id) =>
    memesRef.current.find((m) => m._id === id) || genieMemesRef.current?.find((m) => m._id === id);

  const handleLike = async (id) => {
    const meme = findMeme(id);
    if (!meme) return;
    const wasLiked = meme.liked;
    updateMeme(id, (m) => ({ liked: !wasLiked, likes: Math.max(0, (m.likes || 0) + (wasLiked ? -1 : 1)) }));
    try {
      await api.post(wasLiked ? "/unlike" : "/like", { id });
      if (!wasLiked) markLiked();
    } catch (err) {
      updateMeme(id, (m) => ({ liked: wasLiked, likes: Math.max(0, (m.likes || 0) + (wasLiked ? 1 : -1)) }));
      toast.error(errorMessage(err, "Couldn't update like."));
    }
  };

  const handleSave = async (id) => {
    const meme = findMeme(id);
    if (!meme) return;
    const wasSaved = meme.saved;
    updateMeme(id, { saved: !wasSaved });
    try {
      const res = await api.post(`/memes/${id}/save`);
      toast.success(res.data.saved ? "Saved to your collection 🔖" : "Removed from saved");
      if (tab === "saved" && !res.data.saved) setMemes((prev) => prev.filter((m) => m._id !== id));
    } catch (err) {
      updateMeme(id, { saved: wasSaved });
      toast.error(errorMessage(err, "Couldn't save meme."));
    }
  };

  const addFriend = async (id) => {
    if (requested[id]) return;
    setRequested((r) => ({ ...r, [id]: "pending" }));
    try {
      const res = await api.post("/friends/request", { id });
      const relation = res.data?.relation === "friends" ? "friends" : "requested";
      setRequested((r) => ({ ...r, [id]: relation }));
      toast.success(relation === "friends" ? "You're friends now 🎉" : "Friend request sent 👋");
    } catch (err) {
      setRequested((r) => {
        const next = { ...r };
        delete next[id];
        return next;
      });
      toast.error(errorMessage(err, "Couldn't send the request."));
    }
  };

  const openDm = (f) =>
    navigate("/chat", { state: { openUser: { clerkId: f.clerkId, username: f.username, profilePicture: f.profilePicture } } });

  // Picking a tab always shows that tab's feed: Genie mode turns off (its results are kept).
  const setTab = (id) => updateParams({ tab: id === "fresh" ? null : id, genie: null });

  // What the genie view shows right now (the URL can be one render ahead of the request).
  const genieView = genieOn
    ? genie.vibe === genieVibe
      ? genie
      : { ...GENIE_EMPTY, vibe: genieVibe, loading: true }
    : null;
  const genieBusy = Boolean(genieView?.loading);
  const bannerGenie = genieView || (genie.vibe && !genie.loading ? genie : null);

  const renderPosts = (list, withRank) => (
    <div className="fd-posts">
      {list.map((meme, i) => (
        <MemeCard
          key={meme._id}
          meme={meme}
          rank={withRank ? i + 1 : undefined}
          onLike={handleLike}
          onSave={handleSave}
          onComment={setCommentMeme}
          onShare={setShareMeme}
        />
      ))}
    </div>
  );

  const renderGenie = () => {
    if (genieView.loading) {
      return (
        <>
          <div className="fd-genie-thinking" role="status" aria-live="polite">
            <span className="fd-genie-orb" aria-hidden="true">
              <Wand2 size={20} />
            </span>
            <div className="fd-genie-thinking-text">
              <strong>Genie is picking…</strong>
              <span>Digging through the feed for “{genieView.vibe}”</span>
            </div>
            <span className="typing-dots" aria-hidden="true"><span /><span /><span /></span>
          </div>
          <div className="fd-posts">
            <PostSkeleton />
            <PostSkeleton />
          </div>
        </>
      );
    }

    if (genieView.error) {
      return (
        <div className="fd-genie-error" role="alert">
          <span className="fd-genie-error-emoji" aria-hidden="true">🧞</span>
          <strong>The Genie couldn't grant that one</strong>
          <p>{genieView.error}</p>
          <div className="fd-genie-error-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => runGenie(genieView.vibe)}>
              <RefreshCw size={14} /> Try again
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={openGeniePanel}>
              <Pencil size={14} /> Change vibe
            </button>
          </div>
        </div>
      );
    }

    if (!genieView.memes?.length) {
      return (
        <div className="fd-empty">
          <EmptyState emoji="🫙" title="Nothing fits that vibe yet" text="Try describing it differently, or pick another vibe below.">
            <div className="fd-genie-presets fd-genie-presets-center">
              {GENIE_VIBES.filter((v) => v.toLowerCase() !== genieView.vibe.toLowerCase())
                .slice(0, 4)
                .map((v) => (
                  <button key={v} type="button" className="chip" onClick={() => searchGenie(v)}>
                    {v}
                  </button>
                ))}
            </div>
            <button type="button" className="btn btn-primary" onClick={openGeniePanel}>
              <Wand2 size={16} /> Try another vibe
            </button>
          </EmptyState>
        </div>
      );
    }

    return (
      <>
        {renderPosts(genieView.memes, false)}
        <div className="feed-end">
          <span className="fd-end-check"><Wand2 size={18} /></span>
          <strong>That's the Genie's pick</strong>
          <span>Want something else? Change the vibe or go back to your feed.</span>
          <div className="fd-genie-end-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={openGeniePanel}>
              <Pencil size={14} /> New vibe
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={toggleGenieMode}>
              Back to feed
            </button>
          </div>
        </div>
      </>
    );
  };

  // Phone top bar: the toolbar's Doomscroll / Genie / corner buttons move up there.
  const mobileActions = (
    <>
      <Link to="/scroll" className="mobile-top-btn fd-top-doom" title="Doomscroll" aria-label="Doomscroll: full-screen meme reels">
        <Zap size={20} />
      </Link>
      <button
        type="button"
        className={`mobile-top-btn fd-top-genie ${genieOn ? "is-active" : ""} ${panelOpen ? "is-open" : ""}`}
        onClick={toggleGeniePanel}
        title="Meme Genie"
        aria-label={panelOpen ? "Close Meme Genie" : "Open Meme Genie"}
        aria-expanded={panelOpen}
        aria-controls="fd-genie-panel"
      >
        <Wand2 size={20} />
      </button>
    </>
  );
  const mobileTrailing = (
    <button
      type="button"
      className={`mobile-top-btn fd-top-corner ${drawer ? "is-open" : ""}`}
      onClick={toggleRail}
      title="Your corner"
      aria-label="Your corner: profile, taste twins and tips"
      aria-expanded={drawer}
      aria-controls="fd-rail"
    >
      {me?.user ? <Avatar name={me.user.username} src={me.user.profilePicture} size={30} /> : <User size={20} />}
    </button>
  );

  return (
    <AppShell mobileActions={mobileActions} mobileTrailing={mobileTrailing}>
      <div className="fd-page">
        <div className={`fd-layout ${railCompact || railOpen ? "" : "is-rail-closed"}`}>
          <div className="fd-main">
            <StoriesRow friends={social.friends} online={online} loading={social.loading} onOpen={openDm} />

            <div className="fd-toolbar">
              <div className={`fd-tabs ${genieOn ? "is-muted" : ""}`} role="tablist" aria-label="Feed">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={!genieOn && tab === t.id}
                    className={`fd-tab ${tab === t.id ? "is-active" : ""}`}
                    onClick={() => setTab(t.id)}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
              <div className="fd-toolbar-actions">
                <Link to="/scroll" className="fd-doom-btn" title="Full-screen meme reels" aria-label="Doomscroll: full-screen meme reels">
                  <Zap size={16} />
                  <span>Doomscroll</span>
                </Link>
                <button
                  type="button"
                  className={`fd-genie-btn ${genieOn ? "is-active" : ""} ${panelOpen ? "is-open" : ""}`}
                  onClick={toggleGeniePanel}
                  title="Meme Genie: turn your feed into any vibe"
                  aria-label={panelOpen ? "Close Meme Genie" : "Open Meme Genie"}
                  aria-expanded={panelOpen}
                  aria-controls="fd-genie-panel"
                >
                  <Wand2 size={16} />
                  <span>Genie</span>
                </button>
                <button
                  type="button"
                  className="icon-btn fd-refresh"
                  onClick={refresh}
                  title={genieOn ? "Ask the Genie again" : "Refresh feed"}
                  aria-label={genieOn ? "Ask the Genie again" : "Refresh feed"}
                  disabled={genieOn ? genieBusy : refreshing}
                >
                  <RefreshCw size={18} className={refreshing || genieBusy ? "spin" : ""} />
                </button>
                <button
                  type="button"
                  className="icon-btn fd-rail-toggle"
                  onClick={toggleRail}
                  title={railShown ? "Hide sidebar" : "Show sidebar"}
                  aria-label={railShown ? "Hide sidebar" : "Show sidebar"}
                  aria-pressed={railShown}
                  aria-controls="fd-rail"
                >
                  {railShown ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
                </button>
              </div>
            </div>

            <GeniePanel
              open={panelOpen}
              draft={draft}
              onDraft={setDraft}
              onSubmit={searchGenie}
              onClose={() => setPanelOpen(false)}
              busy={genieBusy}
            />

            {bannerGenie && (
              <GenieBanner
                genie={bannerGenie}
                on={genieOn}
                onEdit={openGeniePanel}
                onToggle={toggleGenieMode}
                onClear={clearGenie}
              />
            )}

            {genieOn ? (
              renderGenie()
            ) : initialLoading ? (
              <div className="fd-posts">
                <PostSkeleton />
                <PostSkeleton />
              </div>
            ) : memes.length === 0 ? (
              <div className="fd-empty">
                {tab === "saved" ? (
                  <EmptyState emoji="🔖" title="Nothing saved yet" text="Tap the bookmark on any meme to keep it here for later." />
                ) : (
                  <EmptyState emoji="🫠" title="No memes here yet" text="Hit refresh to pull in a fresh batch.">
                    <button className="btn btn-primary" onClick={refresh} disabled={refreshing}>
                      <RefreshCw size={16} className={refreshing ? "spin" : ""} /> Load memes
                    </button>
                  </EmptyState>
                )}
              </div>
            ) : (
              <InfiniteScroll
                dataLength={memes.length}
                next={() => load(false)}
                hasMore={hasMore}
                scrollableTarget="app-scroll"
                loader={<div className="feed-loader"><span className="spinner" /></div>}
                endMessage={
                  <div className="feed-end">
                    <span className="fd-end-check"><Check size={18} /></span>
                    <strong>You're all caught up</strong>
                    <span>
                      {tab === "fresh" ? "Hit refresh for a new batch of memes." : "That's everything for now."}
                    </span>
                  </div>
                }
                style={{ overflow: "visible" }}
              >
                {renderPosts(memes, tab === "trending")}
              </InfiniteScroll>
            )}
          </div>

          {drawer && <div className="fd-rail-backdrop" onClick={() => setDrawerOpen(false)} aria-hidden="true" />}
          <RightRail
            open={railShown}
            compact={railCompact}
            onClose={() => setDrawerOpen(false)}
            me={me}
            suggestions={social.suggestions}
            loading={social.loading}
            requested={requested}
            onAdd={addFriend}
            onGenie={() => {
              setDrawerOpen(false);
              openGeniePanel();
            }}
          />
        </div>
      </div>

      {commentMeme && (
        <CommentModal
          meme={commentMeme}
          onClose={() => setCommentMeme(null)}
          onUpdated={(comments) => updateMeme(commentMeme._id, { comments })}
        />
      )}
      {shareMeme && <ShareModal meme={shareMeme} onClose={() => setShareMeme(null)} />}
      <ScrollReport paused={Boolean(commentMeme || shareMeme)} />
    </AppShell>
  );
}
