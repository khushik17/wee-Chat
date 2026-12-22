import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Eye, Heart, Clock, Percent, MessageCircle, Sprout, Hourglass, X } from "lucide-react";
import {
  acknowledgeNudge,
  getStats,
  heartbeat,
  markSeen,
  subscribe,
} from "../../lib/scrollSession";
import { toast } from "../../lib/toast";
import "../../styles/nudge.css";

const formatDuration = (ms) => {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const totalMin = Math.floor(totalSec / 60);
  if (totalMin < 60) return totalSec % 60 && totalMin < 10 ? `${totalMin}m ${totalSec % 60}s` : `${totalMin} min`;
  return `${Math.floor(totalMin / 60)}h ${totalMin % 60}m`;
};

// Reality-check roasts, harsher with every report in the same session.
const ROASTS = [
  [
    (s) => `${s.seen} memes in ${formatDuration(s.activeMs)}. Quick: name 3 of them. Exactly. Your brain didn't keep a single one.`,
    (s) => `${formatDuration(s.activeMs)} gone. You've been laughing at strangers' lives while yours is on pause.`,
    (s) => `${s.seen} hits of cheap dopamine, 0 things done. The memes are winning. You aren't.`,
  ],
  [
    () => `Report #2. You were warned. You chose memes. Your to-do list is now choosing violence.`,
    (s) => `${s.seen} memes. That's ${s.seen} people who made something today. You made… a scrolling habit.`,
    (s) => `Your future self is watching this and cringing. ${formatDuration(s.activeMs)} you will never get back.`,
  ],
  [
    () => `Still here? An app is literally begging you to leave it. Let that sink in.`,
    (s) => `${formatDuration(s.activeMs)} of scrolling. Your screen-time report is going to need therapy.`,
    (s) => `${s.seen} memes. The algorithm thanks you for your service. Your real life does not.`,
  ],
];

const pickRoast = (stats) => {
  const tier = ROASTS[Math.min(stats.nudges, ROASTS.length - 1)];
  return tier[Math.floor(Math.random() * tier.length)](stats);
};

// "In this time you could have…" (rough, but real-world numbers)
const realityCheck = (ms) => {
  const min = Math.max(1, Math.round(ms / 60000));
  return [
    `🚶 walked ~${(min * 100).toLocaleString()} steps`,
    `📖 read ~${min} page${min === 1 ? "" : "s"} of a book`,
    min >= 5 ? `📞 called someone who misses you` : `💧 drunk a glass of water`,
    min >= 10 ? `🧹 cleaned your room (it needs it)` : `🧘 stretched that neck you've been bending`,
  ];
};

const SNOOZE_LINES = [
  "Sure. \"Two minutes.\" We've heard that one before. 🙄",
  "We'll be back. We always come back. 👀",
  "Fine. But the grass misses you. 🌱",
];

// Deterministic pseudo-random numbers so the scene is stable across re-renders.
const seeded = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

// One tapered, slightly curved blade of grass (SVG path), rooted at (x, base).
const bladePath = (x, base, h, w, lean) =>
  `M${x - w / 2},${base} Q${x - w / 4 + lean * 0.35},${base - h * 0.55} ${x + lean},${base - h} ` +
  `Q${x + w / 4 + lean * 0.35},${base - h * 0.55} ${x + w / 2},${base} Z`;

function buildMeadow() {
  const rnd = seeded(42);
  const layer = (count, base, minH, maxH, minW, maxW, sway) =>
    Array.from({ length: count }, (_, i) => {
      const x = (i / count) * 1040 - 20 + rnd() * 14;
      const h = minH + rnd() * (maxH - minH);
      return {
        d: bladePath(x, base, h, minW + rnd() * (maxW - minW), (rnd() - 0.5) * h * 0.5),
        dur: 2.6 + rnd() * 1.8,
        delay: -(x / 1000) * 2.4 - rnd() * 0.4, // wind ripples across the field left to right
        sway: sway * (0.7 + rnd() * 0.6),
        shade: Math.floor(rnd() * 3),
      };
    });
  const flowers = Array.from({ length: 9 }, () => ({
    x: 40 + rnd() * 920,
    h: 55 + rnd() * 45,
    color: ["#f472b6", "#facc15", "#ffffff", "#c084fc", "#fb923c"][Math.floor(rnd() * 5)],
    dur: 3 + rnd() * 1.5,
    delay: -rnd() * 3,
  }));
  const motes = Array.from({ length: 22 }, () => ({
    left: rnd() * 100,
    bottom: 8 + rnd() * 45,
    size: 3 + rnd() * 4,
    dur: 5 + rnd() * 6,
    delay: -rnd() * 8,
  }));
  return {
    back: layer(150, 300, 60, 120, 7, 12, 5),
    mid: layer(130, 300, 80, 160, 9, 15, 7),
    front: layer(90, 300, 110, 210, 12, 20, 9),
    flowers,
    motes,
  };
}

function GrassBreak({ onDone }) {
  const TOTAL = 30;
  const [left, setLeft] = useState(TOTAL);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const meadow = useMemo(buildMeadow, []);
  const done = left <= 0;
  const breathingIn = Math.floor((TOTAL - left) / 4) % 2 === 0; // 4s in, 4s out (matches the CSS)

  const blades = (list, cls) =>
    list.map((b, i) => (
      <path
        key={i}
        d={b.d}
        className={`sr-blade ${cls} shade-${b.shade}`}
        style={{ "--dur": `${b.dur}s`, "--delay": `${b.delay}s`, "--sway": `${b.sway}deg` }}
      />
    ));

  return createPortal(
    <div className={`sr-grass ${done ? "is-done" : ""}`} role="dialog" aria-modal="true" aria-label="Grass break">
      {/* sky */}
      <div className="sr-sun" aria-hidden="true" />
      <div className="sr-cloud c1" aria-hidden="true" />
      <div className="sr-cloud c2" aria-hidden="true" />
      <div className="sr-cloud c3" aria-hidden="true" />
      <svg className="sr-birds" viewBox="0 0 120 40" aria-hidden="true">
        <path d="M5 20 q6 -8 12 0 q6 -8 12 0" />
        <path d="M45 10 q5 -6 10 0 q5 -6 10 0" />
        <path d="M80 26 q4 -5 8 0 q4 -5 8 0" />
      </svg>

      {/* hills + meadow */}
      <svg className="sr-meadow" viewBox="0 0 1000 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <defs>
          <linearGradient id="srHillFar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3b6e4f" />
            <stop offset="1" stopColor="#24503a" />
          </linearGradient>
          <linearGradient id="srHillNear" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3f8f45" />
            <stop offset="1" stopColor="#1d5a2a" />
          </linearGradient>
          <linearGradient id="srBladeA" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#1b5e20" />
            <stop offset="1" stopColor="#7bd66f" />
          </linearGradient>
          <linearGradient id="srBladeB" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#14532d" />
            <stop offset="1" stopColor="#4ade80" />
          </linearGradient>
          <linearGradient id="srBladeC" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#245c1f" />
            <stop offset="1" stopColor="#a3e635" />
          </linearGradient>
        </defs>
        <path d="M0 170 Q150 110 320 150 T640 130 T1000 150 V300 H0 Z" fill="url(#srHillFar)" />
        <path d="M0 210 Q200 160 420 200 T820 185 T1000 200 V300 H0 Z" fill="url(#srHillNear)" />
        <g className="sr-layer back">{blades(meadow.back, "back")}</g>
        <g className="sr-layer mid">{blades(meadow.mid, "mid")}</g>
        {meadow.flowers.map((f, i) => (
          <g
            key={i}
            className="sr-flower"
            style={{ "--dur": `${f.dur}s`, "--delay": `${f.delay}s`, transformOrigin: `${f.x}px 300px` }}
          >
            <path d={`M${f.x},300 Q${f.x + 6},${300 - f.h / 2} ${f.x},${300 - f.h}`} stroke="#2f7d32" strokeWidth="3" fill="none" />
            {[0, 72, 144, 216, 288].map((a) => (
              <ellipse
                key={a}
                cx={f.x}
                cy={300 - f.h - 6}
                rx="4"
                ry="7"
                fill={f.color}
                transform={`rotate(${a} ${f.x} ${300 - f.h})`}
              />
            ))}
            <circle cx={f.x} cy={300 - f.h} r="3.5" fill="#fbbf24" />
          </g>
        ))}
        <g className="sr-layer front">{blades(meadow.front, "front")}</g>
      </svg>

      {/* floating pollen / fireflies */}
      {meadow.motes.map((m, i) => (
        <span
          key={i}
          className="sr-mote"
          aria-hidden="true"
          style={{ left: `${m.left}%`, bottom: `${m.bottom}%`, width: m.size, height: m.size, animationDuration: `${m.dur}s`, animationDelay: `${m.delay}s` }}
        />
      ))}
      <span className="sr-butterfly" aria-hidden="true">🦋</span>

      {/* the actual break */}
      <div className="sr-grass-panel">
        {!done ? (
          <>
            <div className={`sr-breath ${breathingIn ? "is-in" : "is-out"}`} aria-hidden="true">
              <span>{left}</span>
            </div>
            <h2 aria-live="polite">{breathingIn ? "Breathe in…" : "…and breathe out"}</h2>
            <p>Look away from the screen. Unclench your jaw. Drop your shoulders.</p>
            <button className="btn btn-ghost btn-sm" onClick={() => onDone(false)}>
              I can't, there are memes 😩
            </button>
          </>
        ) : (
          <>
            <div className="sr-done-badge" aria-hidden="true">🌱</div>
            <h2>Grass: touched ✅</h2>
            <p>Proud of you. Your eyes, neck and brain say thanks.</p>
            <button className="btn btn-primary" onClick={() => onDone(true)}>
              <MessageCircle size={16} /> Go talk to a real human
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => onDone(false)}>
              Back to the feed
            </button>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}

/**
 * Screen-time report. Counts memes as they scroll into view (elements with data-meme-id
 * inside `rootSelector`) and, after 2 min / 25 memes, shows a sarcastic reality check with ways out.
 * Call `markLiked()` from lib/scrollSession whenever the user likes a meme.
 */
export default function ScrollReport({ rootSelector = "#app-scroll", paused = false, onOpenChange }) {
  const navigate = useNavigate();
  const [stats, setStats] = useState(getStats);
  const [open, setOpen] = useState(false);
  const [grass, setGrass] = useState(false);
  const [roast, setRoast] = useState("");
  const [snoozeWait, setSnoozeWait] = useState(0);
  const seenObserver = useRef(null);

  useEffect(() => subscribe(setStats), []);

  // Count a meme as "seen" once 60% of it has been on screen.
  useEffect(() => {
    const root = document.querySelector(rootSelector);
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && markSeen(e.target.dataset.memeId)),
      { root, threshold: 0.6 }
    );
    seenObserver.current = io;
    const observeAll = () => root.querySelectorAll("[data-meme-id]").forEach((el) => io.observe(el));
    observeAll();
    const mo = new MutationObserver(observeAll);
    mo.observe(root, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, [rootSelector]);

  // Time on the page counts even if the scroll root isn't found (e.g. Doomscroll reports seen memes itself).
  useEffect(() => {
    const beat = setInterval(() => document.visibilityState === "visible" && heartbeat(), 15000);
    return () => clearInterval(beat);
  }, []);

  // Lets the host page pause things (e.g. auto-scroll) while the report or grass break is up.
  useEffect(() => {
    onOpenChange?.(open || grass);
  }, [open, grass, onOpenChange]);

  useEffect(() => {
    if (stats.due && !open && !grass && !paused) {
      setRoast(pickRoast(stats));
      setSnoozeWait(3 + Math.min(stats.nudges, 3) * 2); // the "more scrolling" button makes you wait
      setOpen(true);
    }
  }, [stats, open, grass, paused]);

  useEffect(() => {
    if (!open || snoozeWait <= 0) return;
    const t = setTimeout(() => setSnoozeWait((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [open, snoozeWait]);

  const close = (snoozeMs) => {
    acknowledgeNudge(snoozeMs);
    setOpen(false);
  };

  if (grass) {
    return (
      <GrassBreak
        onDone={(toChat) => {
          setGrass(false);
          if (toChat) navigate("/chat");
        }}
      />
    );
  }
  if (!open) return null;

  const tiles = [
    { label: "Memes seen", value: stats.seen, icon: <Eye size={17} /> },
    { label: "Liked", value: stats.liked, icon: <Heart size={17} /> },
    { label: "Time scrolling", value: formatDuration(stats.activeMs), icon: <Clock size={17} /> },
    { label: "Laugh rate", value: `${stats.laughRate}%`, icon: <Percent size={17} /> },
  ];

  return createPortal(
    <div className="sr-backdrop" role="dialog" aria-modal="true" aria-labelledby="sr-title">
      <div className="sr-card">
        <button className="icon-btn icon-btn-sm sr-close" onClick={() => close()} disabled={snoozeWait > 0} aria-label="Close report">
          <X size={18} />
        </button>
        <div className="sr-emoji" aria-hidden="true">{["📊", "🫠", "🧟"][Math.min(stats.nudges, 2)]}</div>
        <p className="sr-kicker">Reality check{stats.nudges ? ` #${stats.nudges + 1}` : ""}</p>
        <h2 id="sr-title">{roast}</h2>

        <div className="sr-reality">
          <strong>Reality check: in {formatDuration(stats.activeMs)} you could have…</strong>
          <ul>
            {realityCheck(stats.activeMs).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>

        <div className="sr-stats">
          {tiles.map((t) => (
            <div key={t.label} className="sr-stat">
              <span className="sr-stat-icon">{t.icon}</span>
              <strong>{t.value}</strong>
              <span>{t.label}</span>
            </div>
          ))}
        </div>

        <div className="sr-actions">
          <button
            className="btn btn-primary btn-block"
            onClick={() => {
              close();
              setGrass(true);
            }}
          >
            <Sprout size={16} /> Take a 30s grass break
          </button>
          <button
            className="btn btn-secondary btn-block"
            onClick={() => {
              close();
              navigate("/chat");
            }}
          >
            <MessageCircle size={16} /> Send a meme to a friend instead
          </button>
          <button
            className="btn btn-ghost btn-block"
            disabled={snoozeWait > 0}
            onClick={() => {
              close(2 * 60 * 1000);
              toast.info(SNOOZE_LINES[Math.floor(Math.random() * SNOOZE_LINES.length)]);
            }}
          >
            <Hourglass size={16} />{" "}
            {snoozeWait > 0 ? `Think about it… ${snoozeWait}` : "Just 2 more minutes"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

