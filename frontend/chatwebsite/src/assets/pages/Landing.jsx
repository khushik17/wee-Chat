import React, { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useUser } from "@clerk/clerk-react";
import {
  MessageCircle,
  Heart,
  Send,
  Sparkles,
  WandSparkles,
  Flame,
  HeartHandshake,
  Users,
  Zap,
  Bot,
  CircleUser,
  Trophy,
  TrendingUp,
  Moon,
  Sun,
  UserPlus,
  ArrowRight,
  Linkedin,
  Github,
  Check,
} from "lucide-react";
import "../styles/WeeChatLanding.css";

/* ---------- Data ---------- */

const genieVibes = ["monday mood", "roast my friend", "wholesome", "exam szn"];

const genieMemes = [
  { emoji: "🔥", caption: "you call that a fit?", tone: "a" },
  { emoji: "🤡", caption: "your 3am takes", tone: "b" },
  { emoji: "💀", caption: "said it with confidence", tone: "c" },
];

const sharedFaves = [
  { emoji: "🐸", tone: "a" },
  { emoji: "😹", tone: "b" },
  { emoji: "🦆", tone: "c" },
];

const streakDays = ["M", "T", "W", "T", "F", "S", "S"];

const smallFeatures = [
  {
    icon: <Users size={22} />,
    title: "Taste Twins",
    text: "Friend suggestions for people who liked the same memes you did.",
    tone: "violet",
    extra: (
      <div className="mini-twins">
        <span className="mini-avatar mini-avatar-a">R</span>
        <span className="mini-twins-link">9 same likes</span>
        <span className="mini-avatar mini-avatar-b">S</span>
      </div>
    ),
  },
  {
    icon: <Heart size={22} />,
    title: "Liked by friends",
    text: "Every meme in the feed shows which of your friends already laughed at it.",
    tone: "pink",
    extra: (
      <div className="mini-liked">
        <span className="mini-stack">
          <span className="mini-avatar mini-avatar-a">A</span>
          <span className="mini-avatar mini-avatar-b">R</span>
          <span className="mini-avatar mini-avatar-c">K</span>
        </span>
        <span>Liked by <b>Aanya</b> &amp; 4 friends</span>
      </div>
    ),
  },
  {
    icon: <Zap size={22} />,
    title: "Real-time chat",
    text: "Messages land instantly, with online presence and typing indicators for every friend.",
    tone: "cyan",
  },
  {
    icon: <Send size={22} />,
    title: "Send memes in one tap",
    text: "Found a gem? Drop it straight into a friend's chat without leaving the feed.",
    tone: "blue",
  },
  {
    icon: <Bot size={22} />,
    title: "Wee AI buddy",
    text: "Your sidekick for captions, comebacks and friendly roasts, right inside the app.",
    tone: "cyan",
  },
  {
    icon: <CircleUser size={22} />,
    title: "Insta-style profiles",
    text: "A profile with your bio, friends and Liked, Sent and Saved meme grids.",
    tone: "violet",
    extra: (
      <div className="mini-grid">
        <span className="mini-thumb tone-a">😂</span>
        <span className="mini-thumb tone-b">🐶</span>
        <span className="mini-thumb tone-c">🙃</span>
      </div>
    ),
  },
  {
    icon: <Trophy size={22} />,
    title: "Laugh Level",
    text: "Like, comment and send to climb from Lurker all the way to Certified Legend.",
    tone: "pink",
  },
  {
    icon: <TrendingUp size={22} />,
    title: "Fresh, Trending & Saved",
    text: "Switch feed tabs for the newest drops, what's blowing up, or your saved stash.",
    tone: "blue",
    extra: (
      <div className="mini-tabs">
        <span className="mini-tab is-active">Fresh</span>
        <span className="mini-tab">Trending</span>
        <span className="mini-tab">Saved</span>
      </div>
    ),
  },
  {
    icon: <Moon size={22} />,
    title: "Light & dark mode",
    text: "Scroll at 2am or at noon. The whole app follows the theme you pick.",
    tone: "violet",
    extra: (
      <div className="mini-theme">
        <Sun size={14} />
        <span className="mini-toggle"><span /></span>
        <Moon size={14} />
      </div>
    ),
  },
];

const levels = [
  { emoji: "👀", name: "Lurker" },
  { emoji: "🙂", name: "Chuckler" },
  { emoji: "😆", name: "Giggler" },
  { emoji: "😂", name: "Meme Enthusiast" },
  { emoji: "👑", name: "Meme Lord" },
  { emoji: "🐐", name: "Certified Legend" },
];

const levelActions = [
  { emoji: "❤️", label: "Like memes" },
  { emoji: "💬", label: "Comment" },
  { emoji: "📤", label: "Send to friends" },
];

const steps = [
  {
    icon: <UserPlus className="step-icon" />,
    title: "Create your account",
    text: "Sign up with email or a social login in a few seconds.",
  },
  {
    icon: <Sparkles className="step-icon" />,
    title: "Scroll & get the joke",
    text: "Browse Fresh and Trending. If a meme flies over your head, tap Explain.",
  },
  {
    icon: <Flame className="step-icon" />,
    title: "Add friends & keep streaks",
    text: "Find your Taste Twins, send memes in one tap and keep your 🔥 alive.",
  },
];

/* ---------- Hooks ---------- */

// Adds .is-visible to every .reveal element as it scrolls into view.
function useReveal(containerRef) {
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const items = root.querySelectorAll(".reveal");

    if (!("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }
    );

    items.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [containerRef]);
}

/* ---------- Hero mock ---------- */

function AppPreview() {
  return (
    <div className="preview" aria-hidden="true">
      <div className="preview-glow" />

      <div className="preview-phone">
        <div className="preview-topbar">
          <span className="preview-dot" />
          <span className="preview-topbar-title">Meme Feed</span>
          <Sparkles size={14} />
        </div>

        <div className="preview-tabs">
          <span className="preview-tab is-active">Fresh</span>
          <span className="preview-tab">Trending</span>
          <span className="preview-tab">Saved</span>
        </div>

        <div className="preview-meme">
          <div className="preview-meme-art">
            <span className="preview-meme-emoji">😹</span>
            <span className="preview-meme-caption">when the code works on the first try</span>
            <span className="preview-explain-pill"><Sparkles size={12} /> Explain</span>
          </div>
          <div className="preview-meme-actions">
            <Heart size={18} className="preview-heart" fill="currentColor" />
            <MessageCircle size={18} />
            <Send size={18} />
            <span className="preview-likes">1,284 likes</span>
          </div>
          <div className="preview-liked-by">
            <span className="mini-stack">
              <span className="mini-avatar mini-avatar-a">A</span>
              <span className="mini-avatar mini-avatar-b">R</span>
            </span>
            Liked by <b>Aanya</b> &amp; 3 friends
          </div>
        </div>

        <div className="preview-meme preview-meme-small">
          <div className="preview-meme-art preview-meme-art-alt">
            <span className="preview-meme-emoji">🐸</span>
            <span className="preview-meme-caption">me explaining memes to my mom</span>
          </div>
        </div>
      </div>

      <div className="float-card float-explain">
        <div className="float-avatar float-avatar-ai"><Sparkles size={15} /></div>
        <div>
          <p className="float-name">✨ AI explains</p>
          <p className="float-msg">“First-try code is a dev myth, so it working feels suspicious.”</p>
        </div>
      </div>

      <div className="float-card float-chip float-streak">
        <span className="float-chip-emoji">🔥</span>
        <span><b>12-day</b> streak</span>
      </div>

      <div className="float-card float-typing">
        <span className="typing-dot" />
        <span className="typing-dot" />
        <span className="typing-dot" />
      </div>

      <div className="float-card float-chip float-match">
        <span className="float-ring"><span>87</span></span>
        <div>
          <p className="float-name">Humor Match 87%</p>
          <p className="float-msg">Humor twins 👯</p>
        </div>
      </div>
    </div>
  );
}

/* ---------- Bento mockups ---------- */

function ExplainMock() {
  return (
    <div className="mock mock-explain" aria-hidden="true">
      <div className="mock-meme">
        <span className="mock-meme-emoji">🐶</span>
        <span className="mock-meme-caption">this is fine</span>
        <span className="preview-explain-pill"><Sparkles size={12} /> Explain</span>
      </div>
      <div className="mock-bubble">
        <p className="mock-bubble-head"><Sparkles size={13} /> Wee AI · explains</p>
        <p>
          A dog calmly sips coffee while the room burns. It's how we act when
          everything is falling apart and we pretend it's okay.
        </p>
        <div className="mock-tags">
          <span>📚 KC Green comic, 2013</span>
          <span>🫠 Vibe: denial</span>
        </div>
      </div>
    </div>
  );
}

function GenieMock() {
  return (
    <div className="mock mock-genie" aria-hidden="true">
      <div className="mock-chips">
        {genieVibes.map((vibe, i) => (
          <span key={vibe} className={`mock-chip${i === 1 ? " is-active" : ""}`}>{vibe}</span>
        ))}
      </div>
      <div className="mock-genie-arrow">
        <WandSparkles size={16} /> Genie picked 3 replies
      </div>
      <div className="mock-thumbs">
        {genieMemes.map(({ emoji, caption, tone }) => (
          <div key={caption} className={`mock-thumb tone-${tone}`}>
            <span className="mock-thumb-emoji">{emoji}</span>
            <span className="mock-thumb-caption">{caption}</span>
            <span className="mock-thumb-send"><Send size={11} /> Send</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function MatchMock() {
  return (
    <div className="mock mock-match" aria-hidden="true">
      <div className="match-ring" style={{ "--pct": 87 }}>
        <div className="match-ring-inner">
          <strong>87%</strong>
          <span>match</span>
        </div>
      </div>
      <div className="match-meta">
        <div className="match-pair">
          <span className="mini-avatar mini-avatar-a">Y</span>
          <span className="mini-avatar mini-avatar-b">A</span>
        </div>
        <p className="match-label">Humor twins 👯</p>
        <div className="match-faves">
          {sharedFaves.map(({ emoji, tone }) => (
            <span key={emoji} className={`mini-thumb tone-${tone}`}>{emoji}</span>
          ))}
          <span className="match-faves-more">+9 shared</span>
        </div>
      </div>
    </div>
  );
}

function StreakMock() {
  return (
    <div className="mock mock-streak" aria-hidden="true">
      <div className="streak-counter">
        <span className="streak-flame">🔥</span>
        <span className="streak-number">12</span>
        <span className="streak-caption">days with Aanya</span>
      </div>
      <div className="streak-days">
        {streakDays.map((d, i) => (
          <span key={i} className={`streak-day${i < 6 ? " is-lit" : ""}`}>{d}</span>
        ))}
      </div>
      <div className="streak-chats">
        <div className="streak-chat">
          <span className="mini-avatar mini-avatar-a">A</span>
          <span className="streak-chat-name">Aanya</span>
          <span className="streak-chat-count">🔥 12</span>
        </div>
        <div className="streak-chat">
          <span className="mini-avatar mini-avatar-c">R</span>
          <span className="streak-chat-name">Rohan</span>
          <span className="streak-chat-count">🔥 4</span>
        </div>
      </div>
    </div>
  );
}

const bigFeatures = [
  {
    id: "explain",
    icon: <Sparkles size={22} />,
    title: "Explain This Meme",
    text: "One tap and the AI (Claude) looks at the meme and breaks down the joke, the reference and the context. No more nodding along.",
    tone: "blue",
    mock: <ExplainMock />,
  },
  {
    id: "streak",
    icon: <Flame size={22} />,
    title: "Meme Streaks",
    text: "Message each other on back-to-back days to build a streak. Your 🔥 shows right on your chats.",
    tone: "pink",
    mock: <StreakMock />,
  },
  {
    id: "match",
    icon: <HeartHandshake size={22} />,
    title: "Humor Match",
    text: "See how much your sense of humor overlaps with each friend, based on memes you both liked.",
    tone: "violet",
    mock: <MatchMock />,
  },
  {
    id: "genie",
    icon: <WandSparkles size={22} />,
    title: "Meme Genie",
    text: "Describe a vibe and the AI picks the perfect reply memes from the feed, ready to send in chat.",
    tone: "cyan",
    mock: <GenieMock />,
  },
];

/* ---------- Page ---------- */

export default function Landing() {
  const navigate = useNavigate();
  const { isSignedIn } = useUser();
  const pageRef = useRef(null);
  useReveal(pageRef);

  const goPrimary = () => navigate(isSignedIn ? "/memeFeed" : "/sign-up");
  const scrollTo = (id) => (e) => {
    e.preventDefault();
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(id)?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  };

  return (
    <div className="weechat-landing" ref={pageRef}>
      <div className="aurora-background" aria-hidden="true">
        <div className="aurora-layer aurora-layer-1" />
        <div className="aurora-layer aurora-layer-2" />
        <div className="grid-overlay" />
      </div>

      {/* Navbar */}
      <nav className="navbar">
        <div className="navbar-content">
          <a href="#top" className="navbar-logo" onClick={scrollTo("top")}>
            <span className="logo-mark"><MessageCircle size={20} /></span>
            <span className="logo-text">Wee-Chat</span>
          </a>

          <div className="navbar-links">
            <a href="#features" onClick={scrollTo("features")}>Features</a>
            <a href="#levels" onClick={scrollTo("levels")}>Laugh Level</a>
            <a href="#how" onClick={scrollTo("how")}>How it works</a>
          </div>

          <div className="navbar-buttons">
            {isSignedIn ? (
              <button onClick={() => navigate("/memeFeed")} className="btn-nav btn-nav-primary">
                Open app <ArrowRight size={16} />
              </button>
            ) : (
              <>
                <button onClick={() => navigate("/sign-in")} className="btn-nav btn-nav-secondary">
                  Log in
                </button>
                <button onClick={() => navigate("/sign-up")} className="btn-nav btn-nav-primary">
                  Sign up
                </button>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="hero-section" id="top">
        <div className="hero-grid">
          <div className="hero-copy">
            <span className="hero-badge animate-in">
              <Sparkles size={14} /> New: AI that explains any meme
            </span>
            <h1 className="hero-title animate-in delay-1">
              Get every joke.
              <span className="hero-title-brand">Share every laugh.</span>
            </h1>
            <p className="hero-subtitle animate-in delay-2">
              The meme app with a brain and a squad. AI explains the joke and finds the
              perfect reply meme, Humor Match shows who laughs like you, and streaks keep
              your chats on fire.
            </p>
            <div className="hero-actions animate-in delay-3">
              <button onClick={goPrimary} className="btn-hero">
                {isSignedIn ? "Go to my feed" : "Get started, it's free"} <ArrowRight size={18} />
              </button>
              {!isSignedIn && (
                <button onClick={() => navigate("/sign-in")} className="btn-ghost">
                  I already have an account
                </button>
              )}
            </div>
            <ul className="hero-points animate-in delay-3">
              <li><Check size={15} /> Free to use</li>
              <li><Check size={15} /> AI powered by Claude</li>
              <li><Check size={15} /> Real-time chat</li>
            </ul>
          </div>

          <div className="hero-visual animate-in delay-2">
            <AppPreview />
          </div>
        </div>
      </section>

      {/* Features (bento) */}
      <section className="features-section" id="features">
        <div className="section-inner">
          <p className="section-kicker reveal">Only on Wee-Chat</p>
          <h2 className="section-title reveal">Memes got smarter. Friendships got funnier.</h2>

          <div className="bento-grid">
            {bigFeatures.map(({ id, icon, title, text, tone, mock }, i) => (
              <article
                key={id}
                className={`bento-tile bento-big bento-${id} tone-${tone} reveal`}
                style={{ transitionDelay: `${i * 80}ms` }}
              >
                <div className="bento-copy">
                  <div className="bento-head">
                    <div className="feature-icon-wrapper">{icon}</div>
                    <span className="bento-badge"><Sparkles size={12} /> Only here</span>
                  </div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
                {mock}
              </article>
            ))}

            {smallFeatures.map(({ icon, title, text, tone, extra }, i) => (
              <article
                key={title}
                className={`bento-tile bento-small tone-${tone} reveal`}
                style={{ transitionDelay: `${(i % 3) * 80}ms` }}
              >
                <div className="feature-icon-wrapper feature-icon-wrapper-sm">{icon}</div>
                <h3>{title}</h3>
                <p>{text}</p>
                {extra}
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Laugh Level */}
      <section className="levels-section" id="levels">
        <div className="section-inner">
          <p className="section-kicker reveal">Laugh Level</p>
          <h2 className="section-title reveal">Level up just by laughing</h2>
          <p className="section-sub reveal">
            Every like, comment and meme you send earns points. Climb the ladder and show
            it off on your profile.
          </p>

          <ol className="levels-track reveal">
            {levels.map(({ emoji, name }, i) => (
              <li key={name} className="level-step" style={{ "--i": i }}>
                <span className="level-emoji">{emoji}</span>
                <span className="level-num">Lv {i + 1}</span>
                <span className="level-name">{name}</span>
              </li>
            ))}
          </ol>

          <div className="levels-actions reveal">
            {levelActions.map(({ emoji, label }) => (
              <span key={label} className="levels-action">
                <span aria-hidden="true">{emoji}</span> {label}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="steps-section" id="how">
        <div className="section-inner">
          <p className="section-kicker reveal">How it works</p>
          <h2 className="section-title reveal">From sign-up to first laugh in a minute</h2>
          <ol className="steps-grid">
            {steps.map(({ icon, title, text }, i) => (
              <li key={title} className="step-card reveal" style={{ transitionDelay: `${i * 100}ms` }}>
                <span className="step-number">{i + 1}</span>
                {icon}
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* CTA */}
      <section className="cta-section">
        <div className="cta-card reveal">
          <h2 className="cta-title">Ready to join the fun?</h2>
          <p className="cta-text">
            Your friends, your memes and an AI that actually gets the joke are one click away.
          </p>
          <div className="cta-buttons">
            <button onClick={goPrimary} className="btn-cta btn-cta-primary">
              {isSignedIn ? "Open Wee-Chat" : "Create free account"}
            </button>
            {!isSignedIn && (
              <button onClick={() => navigate("/sign-in")} className="btn-cta btn-cta-secondary">
                Log in
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="footer">
        <div className="footer-content">
          <div className="footer-brand">
            <span className="logo-mark logo-mark-sm"><MessageCircle size={16} /></span>
            <span className="logo-text logo-text-sm">Wee-Chat</span>
          </div>
          <p className="footer-text">Built with ❤ by Khushi Kabra</p>
          <div className="footer-links">
            <a
              href="https://www.linkedin.com/in/khushi-kabra-368b8b2b3/"
              target="_blank"
              rel="noopener noreferrer"
              className="footer-link"
              aria-label="LinkedIn"
            >
              <Linkedin className="footer-icon" />
            </a>
            <a
              href="https://github.com/khushik17"
              target="_blank"
              rel="noopener noreferrer"
              className="footer-link"
              aria-label="GitHub"
            >
              <Github className="footer-icon" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
