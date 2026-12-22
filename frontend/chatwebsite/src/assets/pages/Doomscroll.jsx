import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Heart,
  MessageCircle,
  Send,
  Bookmark,
  Sparkles,
  ChevronUp,
  ChevronDown,
  X,
  Flame,
  Zap,
  Eye,
  Timer,
  RotateCcw,
} from "lucide-react";
import AppShell from "../components/AppShell";
import CommentModal from "../components/CommentModal";
import ShareModal from "../components/Sharemodel";
import { Avatar } from "../components/ui";
import { useApi } from "../../lib/useApi";
import { toast, errorMessage } from "../../lib/toast";
import { compactNumber } from "../../lib/format";
import { markSeen, markLiked } from "../../lib/scrollSession";
import ScrollReport from "../components/ScrollReport";
import "../../styles/doomscroll.css";

// ---------------------------------------------------------------------------
// Doomscroll: full-screen, Reels-style vertical meme scroller.
// ---------------------------------------------------------------------------

const PAGE = 10;
const BREAK_EVERY = 40; // a "touch grass" card after every 40 memes
const WINDOW = 2; // render images only for slides within ±2 of the active one
const AUTO_MS = 3500; // auto-scroll: time on each meme
const HINT_KEY = "wee-doomscroll-hint";
const DOUBLE_TAP_MS = 300;

const MODES = [
  { id: "fresh", label: "Fresh", icon: <Zap size={13} /> },
  { id: "trending", label: "Trending", icon: <Flame size={13} /> },
];

const REACTIONS = [
  { emoji: "😂", label: "Crying laughing", likes: true },
  { emoji: "💀", label: "Dead", likes: true },
  { emoji: "🔥", label: "Fire", likes: true },
  { emoji: "😭", label: "Sobbing", likes: false },
  { emoji: "🤯", label: "Mind blown", likes: false },
];

const BREAK_LINES = [
  "Hydrate? Stretch? Text a friend a meme?",
  "Your thumb deserves a little vacation. Maybe your eyes too.",
  "Look at something 20 feet away for 20 seconds. We'll wait. 👀",
  "Plot twist: the best meme today might be a real conversation.",
];

const BREAK_TASKS = [
  { id: "water", label: "Sip some water", emoji: "💧" },
  { id: "stretch", label: "Stretch it out", emoji: "🙆" },
  { id: "friend", label: "Send a meme to a friend", emoji: "💌" },
];

const prefersReducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const readHintSeen = () => {
  try {
    return localStorage.getItem(HINT_KEY) === "1";
  } catch {
    return true;
  }
};

const fmtClock = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

// Keeps keyboard focus on the scroller when buttons are clicked with a mouse,
// so the shortcuts keep working (keyboard users still Tab to buttons normally).
const keepFocus = (e) => e.preventDefault();

const isTypingTarget = (el) => {
  const tag = el?.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || !!el?.isContentEditable;
};

// Counts session time (only while the tab is visible) and renders mm:ss.
// Its own component, so the per-second tick doesn't re-render the slides.
function SessionClock({ secondsRef }) {
  const [sec, setSec] = useState(secondsRef.current);
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) secondsRef.current += 1;
      setSec(secondsRef.current);
    }, 1000);
    return () => clearInterval(t);
  }, [secondsRef]);
  return <span className="ds-hud-num">{fmtClock(sec)}</span>;
}

// ---------------------------------------------------------------------------
// One meme slide (only rendered with real content near the active slide).
// ---------------------------------------------------------------------------
function MemeSlide({
  meme,
  rank,
  isActive,
  autoOn,
  autoPaused,
  myReaction,
  explain,
  sheetOpen,
  onLike,
  onDoubleTap,
  onComment,
  onShare,
  onSave,
  onExplain,
  onCloseSheet,
  onReact,
}) {
  const [loaded, setLoaded] = useState(false);
  const lastTap = useRef(0);
  const likes = meme.likes ?? 0;
  const comments = meme.comments || [];
  const friendLikes = meme.friendLikes || [];
  const othersCount = Math.max(likes, meme.friendLikeCount || 0) - 1;

  const handleTap = (e) => {
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      lastTap.current = 0;
      onDoubleTap(meme._id, e.clientX, e.clientY);
    } else {
      lastTap.current = now;
    }
  };

  const rail = [
    {
      id: "like",
      label: meme.liked ? "Unlike" : "Like",
      icon: <Heart size={26} fill={meme.liked ? "currentColor" : "none"} />,
      count: compactNumber(likes),
      active: !!meme.liked,
      pressed: !!meme.liked,
      onClick: () => onLike(meme._id),
    },
    {
      id: "comment",
      label: `Comments (${comments.length})`,
      icon: <MessageCircle size={25} />,
      count: compactNumber(comments.length),
      onClick: () => onComment(meme),
    },
    {
      id: "send",
      label: "Send to a friend",
      icon: <Send size={23} />,
      count: "Send",
      onClick: () => onShare(meme),
    },
    {
      id: "save",
      label: meme.saved ? "Remove from saved" : "Save",
      icon: <Bookmark size={24} fill={meme.saved ? "currentColor" : "none"} />,
      count: meme.saved ? "Saved" : "Save",
      active: !!meme.saved,
      pressed: !!meme.saved,
      onClick: () => onSave(meme._id),
    },
    {
      id: "explain",
      label: sheetOpen ? "Hide AI explanation" : "Explain this meme (AI)",
      icon: <Sparkles size={23} />,
      count: "Explain",
      active: sheetOpen,
      expanded: sheetOpen,
      onClick: () => onExplain(meme._id),
    },
  ];

  return (
    <div className="ds-stage">
      <div
        className="ds-card"
      >
        <div className="ds-media" onClick={handleTap}>
          <img className="ds-media-bg" src={meme.imageUrl} alt="" aria-hidden="true" draggable="false" />
          {!loaded && <div className="skeleton ds-media-skel" />}
          <img
            className={`ds-media-img ${loaded ? "is-loaded" : ""}`}
            src={meme.imageUrl}
            alt={meme.title || "Meme"}
            draggable="false"
            loading="eager"
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={() => setLoaded(true)}
          />
        </div>

        <div className="ds-scrim" aria-hidden="true" />

        <div className="ds-info">
          <div className="ds-author">
            <span className="ds-author-mark" aria-hidden="true">W</span>
            <strong>Wee-Chat memes</strong>
            {rank ? (
              <span className="ds-rank">
                <Flame size={11} /> #{rank}
              </span>
            ) : null}
          </div>
          {meme.title && <p className="ds-caption">{meme.title}</p>}
          {friendLikes.length > 0 && (
            <div className="ds-liked-by">
              <span className="ds-stack" aria-hidden="true">
                {friendLikes.slice(0, 3).map((f) => (
                  <Avatar key={f.clerkId} name={f.username} src={f.profilePicture} size={20} className="ds-stack-av" />
                ))}
              </span>
              <span>
                Liked by{" "}
                <Link to={`/u/${friendLikes[0].clerkId}`} onMouseDown={keepFocus}>
                  {friendLikes[0].username}
                </Link>
                {othersCount > 0 && (
                  <>
                    {" "}and <strong>{compactNumber(othersCount)} {othersCount === 1 ? "other" : "others"}</strong>
                  </>
                )}
              </span>
            </div>
          )}
          <div className="ds-reactions" role="group" aria-label="Quick reactions">
            {REACTIONS.map((r) => (
              <button
                key={r.emoji}
                type="button"
                className={`ds-react ${myReaction === r.emoji ? "is-picked" : ""}`}
                onMouseDown={keepFocus}
                onClick={(e) => onReact(meme._id, r, e.currentTarget)}
                aria-label={`React ${r.label}`}
                title={r.label}
              >
                <span aria-hidden="true">{r.emoji}</span>
              </button>
            ))}
          </div>
        </div>

        {isActive && autoOn && (
          <div className="ds-progress" aria-hidden="true">
            <span className={`ds-progress-fill ${autoPaused ? "is-paused" : ""}`} />
          </div>
        )}

        {sheetOpen && (
          <div className="ds-sheet" role="dialog" aria-label="AI explanation">
            <div className="ds-sheet-grip" aria-hidden="true" />
            <div className="ds-sheet-head">
              <span className="badge badge-ai">
                <Sparkles size={11} /> AI explains
              </span>
              <button
                type="button"
                className="ds-sheet-close"
                onMouseDown={keepFocus}
                onClick={onCloseSheet}
                aria-label="Close explanation"
              >
                <X size={16} />
              </button>
            </div>
            <div className="ds-sheet-body">
              {explain?.loading ? (
                <div className="ds-sheet-loading">
                  <span className="typing-dots">
                    <span />
                    <span />
                    <span />
                  </span>
                  <span>Reading the vibes…</span>
                </div>
              ) : explain?.error ? (
                <div className="ds-sheet-error">
                  <p>{explain.error}</p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onMouseDown={keepFocus}
                    onClick={() => onExplain(meme._id, { retry: true })}
                    aria-label="Try explaining again"
                  >
                    <RotateCcw size={14} /> Try again
                  </button>
                </div>
              ) : (
                <p>{explain?.text}</p>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="ds-rail" role="toolbar" aria-label="Meme actions" aria-orientation="vertical">
        {rail.map((b) => (
          <button
            key={b.id}
            type="button"
            className={`ds-rail-btn ds-rail-${b.id} ${b.active ? "is-active" : ""}`}
            onMouseDown={keepFocus}
            onClick={b.onClick}
            aria-label={b.label}
            title={b.label}
            aria-pressed={b.pressed}
            aria-expanded={b.expanded}
          >
            <span className="ds-rail-icon">{b.icon}</span>
            <span className="ds-rail-count">{b.count}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// "Touch grass" wellbeing card.
// ---------------------------------------------------------------------------
function BreakSlide({ n, seenCount, secondsRef, laughs, likesSession, onKeep, onBreak }) {
  const [done, setDone] = useState({});
  const secs = secondsRef.current;
  const mins = Math.max(1, Math.round(secs / 60));
  const seen = Math.max(seenCount, n);
  const line = BREAK_LINES[(n / BREAK_EVERY - 1) % BREAK_LINES.length];
  const allDone = BREAK_TASKS.every((t) => done[t.id]);

  return (
    <div className="ds-stage">
      <div className="ds-card ds-break">
        <div className="ds-break-glow" aria-hidden="true" />
        <div className="ds-break-inner">
          <div className="ds-break-sprout" aria-hidden="true">🌱</div>
          <span className="ds-break-kicker">Touch grass check-in</span>
          <h2>
            You&apos;ve scrolled {seen} memes in {mins} minute{mins === 1 ? "" : "s"}.
          </h2>
          <p className="ds-break-line">{line}</p>

          <div className="ds-break-stats">
            <span>
              <Eye size={14} /> {seen} seen
            </span>
            <span>
              <Timer size={14} /> {fmtClock(secs)}
            </span>
            <span>😂 {laughs}</span>
            <span>❤️ {likesSession}</span>
          </div>

          <ul className="ds-break-tasks">
            {BREAK_TASKS.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className={`ds-break-task ${done[t.id] ? "is-done" : ""}`}
                  onMouseDown={keepFocus}
                  onClick={() => setDone((d) => ({ ...d, [t.id]: !d[t.id] }))}
                  aria-pressed={!!done[t.id]}
                  aria-label={t.label}
                >
                  <span className="ds-break-check" aria-hidden="true">{done[t.id] ? "✓" : t.emoji}</span>
                  {t.label}
                </button>
              </li>
            ))}
          </ul>
          {allDone && <p className="ds-break-proud">Look at you, a functioning human. Proud of you 🫶</p>}

          <div className="ds-break-actions">
            <button type="button" className="btn btn-primary" onMouseDown={keepFocus} onClick={onKeep} aria-label="Keep scrolling">
              Keep scrolling <ChevronDown size={16} />
            </button>
            <button type="button" className="btn ds-btn-glass" onMouseDown={keepFocus} onClick={onBreak} aria-label="Take a break">
              🌿 Take a break
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function StateSlide({ emoji, title, text, children }) {
  return (
    <div className="ds-stage">
      <div className="ds-card ds-state">
        <div className="ds-state-inner">
          <div className="ds-state-emoji" aria-hidden="true">{emoji}</div>
          <h2>{title}</h2>
          {text && <p>{text}</p>}
          {children && <div className="ds-state-actions">{children}</div>}
        </div>
      </div>
    </div>
  );
}

function SkeletonSlide() {
  return (
    <div className="ds-stage" aria-busy="true" aria-label="Loading memes">
      <div className="ds-card ds-skel-card">
        <div className="skeleton ds-skel-media" />
        <div className="ds-skel-info">
          <div className="skeleton ds-skel-line" style={{ width: "40%" }} />
          <div className="skeleton ds-skel-line" style={{ width: "75%" }} />
        </div>
      </div>
      <div className="ds-rail" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="skeleton ds-skel-dot" />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function Doomscroll() {
  const api = useApi();
  const navigate = useNavigate();

  const [mode, setMode] = useState("fresh");
  const [memes, setMemes] = useState([]);
  const [hasMore, setHasMore] = useState(true);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [active, setActive] = useState(0);

  const [autoOn, setAutoOn] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [tabHidden, setTabHidden] = useState(() => typeof document !== "undefined" && document.hidden);

  const [commentFor, setCommentFor] = useState(null);
  const [shareFor, setShareFor] = useState(null);
  const [sheetFor, setSheetFor] = useState(null); // meme id with the Explain sheet open
  const [explains, setExplains] = useState({}); // id -> { loading, text, error }

  const [seenCount, setSeenCount] = useState(0);
  const [reactionCounts, setReactionCounts] = useState({});
  const [myReactions, setMyReactions] = useState({}); // id -> emoji
  const [likesSession, setLikesSession] = useState(0);
  const [streak, setStreak] = useState(0);
  const [fx, setFx] = useState([]);
  const [showHint, setShowHint] = useState(() => !readHintSeen());

  const scrollerRef = useRef(null);
  const memesRef = useRef(memes);
  memesRef.current = memes;
  const activeRef = useRef(0);
  activeRef.current = active;

  const reqId = useRef(0);
  const loadingRef = useRef(false);
  const servedRef = useRef(0);
  const idsRef = useRef(new Set());
  const pendingLike = useRef(new Set());
  const pendingSave = useRef(new Set());
  const seenRef = useRef(new Set());
  const engagedRef = useRef(new Set());
  const lastEngagedRef = useRef(-1);
  const prevActiveRef = useRef(0);
  const secondsRef = useRef(0);
  const navTarget = useRef(null);
  const navTimer = useRef(null);
  const fxId = useRef(0);
  const fxTimers = useRef(new Set());
  const explainsRef = useRef(explains);
  explainsRef.current = explains;
  const sheetForRef = useRef(sheetFor);
  sheetForRef.current = sheetFor;

  // ---- slides (memes + break cards + tail state) ----
  const slides = useMemo(() => {
    const out = [];
    memes.forEach((m, i) => {
      out.push({ kind: "meme", key: m._id, meme: m, mi: i });
      if ((i + 1) % BREAK_EVERY === 0) out.push({ kind: "break", key: `break-${i + 1}`, n: i + 1 });
    });
    if (memes.length) {
      if (error) out.push({ kind: "error", key: "tail-error" });
      else if (hasMore) out.push({ kind: "loading", key: "tail-loading" });
      else out.push({ kind: "end", key: "tail-end" });
    }
    return out;
  }, [memes, hasMore, error]);
  const slidesRef = useRef(slides);
  slidesRef.current = slides;

  const activeSlide = slides[active];
  const activeMeme = activeSlide?.kind === "meme" ? activeSlide.meme : null;
  const modalOpen = !!commentFor || !!shareFor;
  const sheetOpen = !!sheetFor && activeMeme?._id === sheetFor;
  const autoPaused = modalOpen || sheetOpen || tabHidden || reportOpen;
  const laughs = reactionCounts["😂"] || 0;

  // ---- loading ----
  const load = useCallback(
    async (reset = false) => {
      if (!reset && loadingRef.current) return;
      const id = reset ? ++reqId.current : reqId.current;
      loadingRef.current = true;
      if (!reset) setLoadingMore(true);
      const current = reset ? [] : memesRef.current;
      const params = { tab: mode, limit: PAGE };
      if (mode === "fresh") {
        if (current.length) params.lastId = current[current.length - 1]._id;
      } else {
        params.offset = reset ? 0 : servedRef.current;
      }

      try {
        const res = await api.get("/memes", { params });
        if (id !== reqId.current) return;
        const page = Array.isArray(res.data?.memes) ? res.data.memes : [];
        if (reset) {
          idsRef.current = new Set();
          servedRef.current = 0;
        }
        servedRef.current += page.length;
        const fresh = page.filter((m) => m?._id && !idsRef.current.has(m._id));
        fresh.forEach((m) => idsRef.current.add(m._id));
        setMemes((prev) => (reset ? fresh : [...prev, ...fresh]));
        // A full page made only of duplicates would loop forever: treat it as the end.
        setHasMore(page.length >= PAGE && fresh.length > 0);
        setError("");
      } catch (err) {
        if (id !== reqId.current) return;
        setError(errorMessage(err, "Couldn't load memes."));
      } finally {
        if (id === reqId.current) {
          loadingRef.current = false;
          setLoadingMore(false);
          setInitialLoading(false);
        }
      }
    },
    [api, mode]
  );

  // (Re)load whenever the mode changes.
  useEffect(() => {
    setInitialLoading(true);
    setMemes([]);
    setHasMore(true);
    setError("");
    setActive(0);
    setSheetFor(null);
    prevActiveRef.current = 0;
    lastEngagedRef.current = -1;
    setStreak(0);
    scrollerRef.current?.scrollTo({ top: 0 });
    load(true);
  }, [load]);

  // Infinite loading: fetch the next page when 3 slides from the end.
  useEffect(() => {
    if (initialLoading || loadingMore || !hasMore || error || !memes.length) return;
    if (active >= slides.length - 4) load(false);
  }, [active, slides.length, hasMore, error, loadingMore, initialLoading, memes.length, load]);

  const retry = () => {
    setError("");
    if (!memesRef.current.length) {
      setInitialLoading(true);
      load(true);
    } else {
      load(false);
    }
  };

  // ---- active slide detection ----
  useEffect(() => {
    const root = scrollerRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idx = Number(entry.target.dataset.index);
            if (Number.isNaN(idx)) return;
            if (navTarget.current === idx) navTarget.current = null;
            setActive(idx);
          }
        });
      },
      { root, threshold: [0.6] }
    );
    root.querySelectorAll("[data-index]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [slides.length, initialLoading]);

  // Count memes seen (locally for the HUD, and in the shared session tracker).
  const activeKey = activeSlide?.key;
  useEffect(() => {
    const s = slidesRef.current[activeRef.current];
    if (s?.kind !== "meme") return;
    markSeen(s.meme._id);
    if (seenRef.current.has(s.meme._id)) return;
    seenRef.current.add(s.meme._id);
    setSeenCount(seenRef.current.size);
  }, [activeKey]);

  // The streak resets when a meme slide is left without a reaction; the sheet closes on slide change.
  useEffect(() => {
    const prev = prevActiveRef.current;
    prevActiveRef.current = active;
    if (prev === active) return;
    const left = slidesRef.current[prev];
    if (left?.kind === "meme" && !engagedRef.current.has(left.meme._id)) {
      lastEngagedRef.current = -1;
      setStreak(0);
    }
    setSheetFor(null);
  }, [active]);

  // Preload just beyond the render window so upcoming slides appear instantly.
  useEffect(() => {
    for (let i = active + 1; i <= active + WINDOW + 1; i++) {
      const s = slidesRef.current[i];
      if (s?.kind === "meme" && s.meme.imageUrl) {
        const img = new Image();
        img.decoding = "async";
        img.src = s.meme.imageUrl;
      }
    }
  }, [active, slides.length]);

  // ---- navigation ----
  const goTo = useCallback((index) => {
    const root = scrollerRef.current;
    const list = slidesRef.current;
    if (!root || !list.length) return;
    const i = Math.max(0, Math.min(list.length - 1, index));
    const el = root.querySelector(`[data-index="${i}"]`);
    if (!el) return;
    navTarget.current = i;
    clearTimeout(navTimer.current);
    navTimer.current = setTimeout(() => {
      navTarget.current = null;
    }, 900);
    root.scrollTo({ top: el.offsetTop, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, []);

  const step = useCallback(
    (dir) => {
      const base = navTarget.current ?? activeRef.current;
      goTo(base + dir);
    },
    [goTo]
  );

  // Focus the scroller on mount, and again after a modal closes, so the keyboard works.
  useEffect(() => {
    if (!modalOpen) scrollerRef.current?.focus({ preventScroll: true });
  }, [modalOpen]);

  // Tab visibility pauses auto-scroll.
  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // ---- fx (heart bursts + emoji floats) ----
  const spawnFx = useCallback((items, lifetime) => {
    if (prefersReducedMotion() || !items.length) return;
    const withIds = items.map((it) => ({ ...it, id: ++fxId.current }));
    const ids = new Set(withIds.map((it) => it.id));
    setFx((prev) => [...prev.slice(-60), ...withIds]);
    const t = setTimeout(() => {
      fxTimers.current.delete(t);
      setFx((prev) => prev.filter((p) => !ids.has(p.id)));
    }, lifetime);
    fxTimers.current.add(t);
  }, []);

  useEffect(() => {
    const timers = fxTimers.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
      clearTimeout(navTimer.current);
    };
  }, []);

  const heartBurst = useCallback(
    (x, y) => {
      const items = [{ kind: "heart", x, y }];
      for (let i = 0; i < 7; i++) {
        const angle = (Math.PI * 2 * i) / 7 + Math.random() * 0.5;
        const dist = 70 + Math.random() * 50;
        items.push({
          kind: "mini",
          x,
          y,
          dx: Math.cos(angle) * dist,
          dy: Math.sin(angle) * dist,
          delay: Math.random() * 80,
          size: 14 + Math.random() * 12,
        });
      }
      spawnFx(items, 1100);
    },
    [spawnFx]
  );

  const emojiBurst = useCallback(
    (emoji, el) => {
      const r = el?.getBoundingClientRect?.();
      if (!r) return;
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const items = [];
      for (let i = 0; i < 9; i++) {
        items.push({
          kind: "emoji",
          emoji,
          x,
          y,
          dx: (Math.random() - 0.5) * 160,
          dy: -(180 + Math.random() * 180),
          rot: (Math.random() - 0.5) * 70,
          delay: i * 55 + Math.random() * 60,
          size: 22 + Math.random() * 18,
        });
      }
      spawnFx(items, 2200);
    },
    [spawnFx]
  );

  // ---- engagement / streak ----
  const engage = useCallback((id) => {
    if (engagedRef.current.has(id)) return;
    engagedRef.current.add(id);
    const mi = memesRef.current.findIndex((m) => m._id === id);
    const continues = mi > 0 && lastEngagedRef.current === mi - 1;
    lastEngagedRef.current = mi;
    setStreak((s) => (continues ? s + 1 : 1));
  }, []);

  const updateMeme = useCallback(
    (id, patch) =>
      setMemes((prev) =>
        prev.map((m) => (m._id === id ? { ...m, ...(typeof patch === "function" ? patch(m) : patch) } : m))
      ),
    []
  );

  const toggleLike = useCallback(
    async (id, { onlyLike = false } = {}) => {
      const meme = memesRef.current.find((m) => m._id === id);
      if (!meme || pendingLike.current.has(id)) return;
      const wasLiked = !!meme.liked;
      if (onlyLike && wasLiked) return;
      pendingLike.current.add(id);
      updateMeme(id, (m) => ({ liked: !wasLiked, likes: Math.max(0, (m.likes || 0) + (wasLiked ? -1 : 1)) }));
      if (!wasLiked) {
        engage(id);
        setLikesSession((n) => n + 1);
        markLiked();
      }
      try {
        const res = await api.post(wasLiked ? "/unlike" : "/like", { id });
        if (typeof res.data?.likes === "number") {
          updateMeme(id, {
            likes: res.data.likes,
            liked: typeof res.data.liked === "boolean" ? res.data.liked : !wasLiked,
          });
        }
      } catch (err) {
        updateMeme(id, (m) => ({ liked: wasLiked, likes: Math.max(0, (m.likes || 0) + (wasLiked ? 1 : -1)) }));
        if (!wasLiked) setLikesSession((n) => Math.max(0, n - 1));
        toast.error(errorMessage(err, "Couldn't update like."));
      } finally {
        pendingLike.current.delete(id);
      }
    },
    [api, engage, updateMeme]
  );

  const toggleSave = useCallback(
    async (id) => {
      const meme = memesRef.current.find((m) => m._id === id);
      if (!meme || pendingSave.current.has(id)) return;
      const wasSaved = !!meme.saved;
      pendingSave.current.add(id);
      updateMeme(id, { saved: !wasSaved });
      try {
        const res = await api.post(`/memes/${id}/save`);
        const saved = typeof res.data?.saved === "boolean" ? res.data.saved : !wasSaved;
        updateMeme(id, { saved });
        toast.success(saved ? "Saved to your collection 🔖" : "Removed from saved");
      } catch (err) {
        updateMeme(id, { saved: wasSaved });
        toast.error(errorMessage(err, "Couldn't save meme."));
      } finally {
        pendingSave.current.delete(id);
      }
    },
    [api, updateMeme]
  );

  const doubleTap = useCallback(
    (id, x, y) => {
      heartBurst(x, y);
      toggleLike(id, { onlyLike: true });
    },
    [heartBurst, toggleLike]
  );

  const react = useCallback(
    (id, reaction, el) => {
      emojiBurst(reaction.emoji, el);
      setReactionCounts((c) => ({ ...c, [reaction.emoji]: (c[reaction.emoji] || 0) + 1 }));
      setMyReactions((r) => ({ ...r, [id]: reaction.emoji }));
      engage(id);
      if (reaction.likes) toggleLike(id, { onlyLike: true });
    },
    [emojiBurst, engage, toggleLike]
  );

  const explain = useCallback(
    async (id, { retry: isRetry = false } = {}) => {
      if (!isRetry && sheetForRef.current === id) {
        setSheetFor(null);
        return;
      }
      setSheetFor(id);
      const cached = explainsRef.current[id];
      if (!isRetry && (cached?.loading || cached?.text)) return;
      const meme = memesRef.current.find((m) => m._id === id);
      if (!isRetry && meme?.explanation) {
        setExplains((e) => ({ ...e, [id]: { loading: false, text: meme.explanation, error: "" } }));
        return;
      }
      setExplains((e) => ({ ...e, [id]: { loading: true, text: "", error: "" } }));
      try {
        const res = await api.post(`/memes/${id}/explain`);
        const text = res.data?.explanation || "No explanation this time. It speaks for itself.";
        setExplains((e) => ({ ...e, [id]: { loading: false, text, error: "" } }));
        updateMeme(id, { explanation: text, hasExplanation: true });
      } catch (err) {
        const fallback =
          err?.response?.status === 429 ? "The AI needs a breather. Try again in a moment." : "Couldn't explain this one.";
        setExplains((e) => ({ ...e, [id]: { loading: false, text: "", error: errorMessage(err, fallback) } }));
      }
    },
    [api, updateMeme]
  );

  const closeSheet = useCallback(() => setSheetFor(null), []);
  const exit = useCallback(() => navigate("/memeFeed"), [navigate]);

  // ---- auto-scroll (pauses keep the remaining time) ----
  const autoRemaining = useRef(AUTO_MS);
  const autoEligible = autoOn && activeSlide?.kind === "meme";
  useEffect(() => {
    autoRemaining.current = AUTO_MS;
  }, [active, autoOn]);
  useEffect(() => {
    if (!autoEligible || autoPaused) return;
    const started = performance.now();
    const t = setTimeout(() => {
      autoRemaining.current = AUTO_MS;
      step(1);
    }, autoRemaining.current);
    return () => {
      clearTimeout(t);
      autoRemaining.current = Math.max(0, autoRemaining.current - (performance.now() - started));
    };
  }, [autoEligible, autoPaused, active, step]);

  // ---- first-visit hint ----
  const dismissHint = useCallback(() => {
    setShowHint(false);
    try {
      localStorage.setItem(HINT_KEY, "1");
    } catch {
      /* storage unavailable */
    }
  }, []);

  useEffect(() => {
    if (!showHint) return;
    const opts = { passive: true };
    const events = ["keydown", "wheel", "pointerdown", "touchstart"];
    events.forEach((ev) => window.addEventListener(ev, dismissHint, opts));
    return () => events.forEach((ev) => window.removeEventListener(ev, dismissHint, opts));
  }, [showHint, dismissHint]);

  useEffect(() => {
    if (active > 0 && showHint) dismissHint();
  }, [active, showHint, dismissHint]);

  // ---- keyboard (handler kept in a ref so the window listener is attached once) ----
  const keyHandler = useRef(null);
  useEffect(() => {
    keyHandler.current = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target) || modalOpen) return;
      const tag = e.target?.tagName;
      const onControl = tag === "BUTTON" || tag === "A";
      const key = e.key;
      const lower = key.length === 1 ? key.toLowerCase() : key;

      if (key === "Escape") {
        if (sheetFor) {
          e.preventDefault();
          setSheetFor(null);
        }
        return;
      }
      if ((key === " " || key === "Enter") && onControl) return; // let focused buttons activate natively

      const id = activeMeme?._id;
      switch (lower) {
        case "ArrowDown":
        case "PageDown":
        case "j":
          e.preventDefault();
          step(1);
          break;
        case "ArrowUp":
        case "PageUp":
        case "k":
          e.preventDefault();
          step(-1);
          break;
        case "Home":
          e.preventDefault();
          goTo(0);
          break;
        case "End":
          e.preventDefault();
          goTo(slidesRef.current.length - 1);
          break;
        case " ":
          e.preventDefault();
          setAutoOn((v) => !v);
          break;
        case "l":
          if (!id) return;
          e.preventDefault();
          toggleLike(id);
          break;
        case "s":
          if (!id) return;
          e.preventDefault();
          toggleSave(id);
          break;
        case "e":
          if (!id) return;
          e.preventDefault();
          explain(id);
          break;
        case "c":
          if (!activeMeme) return;
          e.preventDefault();
          setCommentFor(activeMeme);
          break;
        default:
      }
    };
  });

  useEffect(() => {
    const onKey = (e) => keyHandler.current?.(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---- wheel / trackpad: one slide per gesture (ignores trackpad inertia) ----
  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) return;
    let locked = false;
    let lockStart = 0;
    let lastWheel = 0;
    let unlockTimer = null;
    const tryUnlock = () => {
      const now = performance.now();
      if (now - lockStart >= 420 && now - lastWheel >= 140) locked = false;
      else unlockTimer = setTimeout(tryUnlock, 60);
    };
    const onWheel = (e) => {
      if (e.ctrlKey) return; // pinch-zoom
      if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      // Let scrollable children (e.g. the explanation sheet) scroll themselves.
      const inner = e.target?.closest?.(".ds-sheet-body");
      if (inner && inner.scrollHeight > inner.clientHeight) return;
      e.preventDefault();
      lastWheel = performance.now();
      if (locked || Math.abs(e.deltaY) < 6) return;
      locked = true;
      lockStart = lastWheel;
      clearTimeout(unlockTimer);
      unlockTimer = setTimeout(tryUnlock, 420);
      step(e.deltaY > 0 ? 1 : -1);
    };
    root.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      root.removeEventListener("wheel", onWheel);
      clearTimeout(unlockTimer);
    };
  }, [step]);

  // ---- render ----
  const closeComment = useCallback(() => setCommentFor(null), []);
  const closeShare = useCallback(() => setShareFor(null), []);
  const commentId = commentFor?._id;
  const onCommentsUpdated = useCallback(
    (comments) => {
      if (commentId) updateMeme(commentId, { comments });
    },
    [commentId, updateMeme]
  );

  const comboScale = Math.min(1 + (streak - 3) * 0.08, 1.6);
  const atStart = active <= 0;
  const atEnd = active >= slides.length - 1;

  const renderSlide = (s, i) => {
    if (Math.abs(i - active) > WINDOW) return null; // virtualized placeholder
    if (s.kind === "meme") {
      return (
        <MemeSlide
          meme={s.meme}
          rank={mode === "trending" ? s.mi + 1 : undefined}
          isActive={i === active}
          autoOn={autoOn}
          autoPaused={autoPaused}
          myReaction={myReactions[s.meme._id]}
          explain={explains[s.meme._id]}
          sheetOpen={i === active && sheetOpen}
          onLike={toggleLike}
          onDoubleTap={doubleTap}
          onComment={setCommentFor}
          onShare={setShareFor}
          onSave={toggleSave}
          onExplain={explain}
          onCloseSheet={closeSheet}
          onReact={react}
        />
      );
    }
    if (s.kind === "break") {
      return (
        <BreakSlide
          n={s.n}
          seenCount={seenCount}
          secondsRef={secondsRef}
          laughs={laughs}
          likesSession={likesSession}
          onKeep={() => goTo(i + 1)}
          onBreak={exit}
        />
      );
    }
    if (s.kind === "loading") {
      return (
        <StateSlide
          emoji={<span className="spinner" style={{ "--size": "34px" }} />}
          title="Loading more memes…"
          text="Fresh chaos incoming."
        />
      );
    }
    if (s.kind === "error") {
      return (
        <StateSlide emoji="😵‍💫" title="The meme pipe clogged" text={error}>
          <button type="button" className="btn btn-primary" onMouseDown={keepFocus} onClick={retry} aria-label="Retry loading memes">
            <RotateCcw size={15} /> Retry
          </button>
        </StateSlide>
      );
    }
    return (
      <StateSlide emoji="🏁" title="You reached the end of the internet" text="(Well, of our memes.) That's every one we've got for now.">
        {mode === "fresh" ? (
          <button type="button" className="btn btn-primary" onMouseDown={keepFocus} onClick={() => setMode("trending")} aria-label="Switch to trending">
            <Flame size={15} /> Try Trending
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onMouseDown={keepFocus} onClick={() => setMode("fresh")} aria-label="Switch to fresh">
            <Zap size={15} /> Try Fresh
          </button>
        )}
        <button type="button" className="btn ds-btn-glass" onMouseDown={keepFocus} onClick={exit} aria-label="Back to the feed">
          Back to feed
        </button>
      </StateSlide>
    );
  };

  let body;
  if (initialLoading && !memes.length) {
    body = (
      <section className="ds-slide">
        <SkeletonSlide />
      </section>
    );
  } else if (!memes.length && error) {
    body = (
      <section className="ds-slide">
        <StateSlide emoji="😵‍💫" title="Couldn't load memes" text={error}>
          <button type="button" className="btn btn-primary" onMouseDown={keepFocus} onClick={retry} aria-label="Retry loading memes">
            <RotateCcw size={15} /> Retry
          </button>
        </StateSlide>
      </section>
    );
  } else if (!memes.length) {
    body = (
      <section className="ds-slide">
        <StateSlide emoji="🫠" title="No memes here yet" text="Come back in a bit, or try the other tab.">
          <button
            type="button"
            className="btn btn-primary"
            onMouseDown={keepFocus}
            onClick={() => setMode(mode === "fresh" ? "trending" : "fresh")}
            aria-label={mode === "fresh" ? "Switch to trending" : "Switch to fresh"}
          >
            {mode === "fresh" ? "Try Trending" : "Try Fresh"}
          </button>
        </StateSlide>
      </section>
    );
  } else {
    body = slides.map((s, i) => (
      <section
        key={s.key}
        className={`ds-slide ${i === active ? "is-active" : ""}`}
        data-index={i}
        aria-label={s.kind === "meme" ? `Meme ${s.mi + 1}` : undefined}
      >
        {renderSlide(s, i)}
      </section>
    ));
  }

  return (
    <AppShell fill>
      <div className="ds-page">
        {activeMeme && (
          <div className="ds-ambient" aria-hidden="true">
            <img key={activeMeme._id} src={activeMeme.imageUrl} alt="" draggable="false" />
          </div>
        )}

        <header className="ds-hud" aria-label="Doomscroll controls">
          <button type="button" className="ds-hud-x" onMouseDown={keepFocus} onClick={exit} aria-label="Exit doomscroll" title="Exit">
            <X size={17} />
          </button>

          <div className="ds-modes" role="tablist" aria-label="Meme source">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={mode === m.id}
                aria-label={`${m.label} memes`}
                className={`ds-mode ${mode === m.id ? "is-active" : ""}`}
                onMouseDown={keepFocus}
                onClick={() => mode !== m.id && setMode(m.id)}
              >
                {m.icon}
                {m.label}
              </button>
            ))}
          </div>

          <div className="ds-hud-stats" aria-label="Session stats">
            <span title="Memes scrolled this session">
              <Eye size={13} /> <span className="ds-hud-num">{seenCount}</span>
            </span>
            <span title="Time spent">
              <Timer size={13} /> <SessionClock secondsRef={secondsRef} />
            </span>
            <span title="😂 reactions">
              😂 <span className="ds-hud-num">{laughs}</span>
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={autoOn}
            aria-label="Auto-scroll"
            title="Auto-scroll (Space)"
            className={`ds-auto ${autoOn ? "is-on" : ""} ${autoOn && autoPaused ? "is-paused" : ""}`}
            onMouseDown={keepFocus}
            onClick={() => setAutoOn((v) => !v)}
          >
            <span className="ds-auto-label">Auto</span>
            <span className="ds-auto-track" aria-hidden="true">
              <span className="ds-auto-thumb" />
            </span>
          </button>
        </header>

        {streak >= 3 && (
          <div className="ds-combo" style={{ "--ds-combo-scale": comboScale }} role="status" aria-live="polite">
            <span key={streak} className="ds-combo-pill">
              🔥 {streak}x combo!
              <small className="ds-combo-hint">you reacted to {streak} memes in a row</small>
            </span>
          </div>
        )}

        <div
          ref={scrollerRef}
          className="ds-scroller"
          tabIndex={0}
          role="region"
          aria-label="Meme scroller. Arrow keys or J and K to move, L like, S save, E explain, C comments, Space auto-scroll."
        >
          {body}
        </div>

        <div className="ds-arrows">
          <button
            type="button"
            className="ds-arrow"
            onMouseDown={keepFocus}
            onClick={() => step(-1)}
            disabled={atStart}
            aria-label="Previous meme"
            title="Previous (↑ / K)"
          >
            <ChevronUp size={22} />
          </button>
          <button
            type="button"
            className="ds-arrow"
            onMouseDown={keepFocus}
            onClick={() => step(1)}
            disabled={atEnd}
            aria-label="Next meme"
            title="Next (↓ / J)"
          >
            <ChevronDown size={22} />
          </button>
        </div>

        {showHint && !initialLoading && memes.length > 0 && (
          <div className="ds-hint" aria-live="polite">
            <div className="ds-hint-card">
              <div className="ds-hint-swipe" aria-hidden="true">
                <span>👆</span>
              </div>
              <p className="ds-hint-keys">
                Swipe or use <kbd>↑</kbd> <kbd>↓</kbd> · Double-tap to like · Press <kbd>Space</kbd> for auto-scroll
              </p>
              <p className="ds-hint-touch">
                Swipe up for the next meme · Double-tap to like · Flip <b>Auto</b> to auto-scroll
              </p>
              <span className="ds-hint-tap">Tap anywhere to start</span>
            </div>
          </div>
        )}

        <div className="ds-fx" aria-hidden="true">
          {fx.map((p) =>
            p.kind === "heart" ? (
              <span key={p.id} className="ds-fx-heart" style={{ left: p.x, top: p.y }}>
                <Heart size={110} fill="currentColor" strokeWidth={1.2} />
              </span>
            ) : p.kind === "mini" ? (
              <span
                key={p.id}
                className="ds-fx-mini"
                style={{ left: p.x, top: p.y, "--dx": `${p.dx}px`, "--dy": `${p.dy}px`, animationDelay: `${p.delay}ms` }}
              >
                <Heart size={p.size} fill="currentColor" strokeWidth={0} />
              </span>
            ) : (
              <span
                key={p.id}
                className="ds-fx-emoji"
                style={{
                  left: p.x,
                  top: p.y,
                  fontSize: `${p.size}px`,
                  "--dx": `${p.dx}px`,
                  "--dy": `${p.dy}px`,
                  "--rot": `${p.rot}deg`,
                  animationDelay: `${p.delay}ms`,
                }}
              >
                {p.emoji}
              </span>
            )
          )}
        </div>

        {commentFor && <CommentModal meme={commentFor} onClose={closeComment} onUpdated={onCommentsUpdated} />}
        {shareFor && <ShareModal meme={shareFor} onClose={closeShare} />}
        <ScrollReport rootSelector=".ds-scroller" paused={modalOpen || sheetOpen} onOpenChange={setReportOpen} />
      </div>
    </AppShell>
  );
}
