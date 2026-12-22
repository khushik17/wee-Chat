import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion as Motion, AnimatePresence } from "framer-motion";
import { Heart, MessageCircle, Send, Bookmark, Sparkles, ChevronUp, MoreHorizontal, Link2, ExternalLink, Flame } from "lucide-react";
import { useApi } from "../../lib/useApi";
import { toast, errorMessage } from "../../lib/toast";
import { compactNumber, shortAgo } from "../../lib/format";
import { Avatar } from "./ui";

const OBJECT_ID = /^[a-f0-9]{24}$/i;

// Mongo ObjectIds start with a seconds timestamp; use it as the "posted" time.
const postedAt = (id) => (typeof id === "string" && OBJECT_ID.test(id) ? parseInt(id.slice(0, 8), 16) * 1000 : null);

// One meme in the feed, Instagram-post style: double-tap to like, comment, share, save, "Explain" (AI)
// and "Liked by {friend}" social proof.
export default function MemeCard({ meme, rank, onLike, onSave, onComment, onShare }) {
  const api = useApi();
  const [burst, setBurst] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [explain, setExplain] = useState({ open: false, loading: false, text: meme.explanation || "", error: "" });
  const burstTimer = useRef(null);
  const menuRef = useRef(null);

  const likes = meme.likes ?? 0;
  const comments = meme.comments || [];
  const friendLikes = meme.friendLikes || [];
  const ts = postedAt(meme._id);

  useEffect(() => () => clearTimeout(burstTimer.current), []);

  // Close the ⋯ menu on outside click / Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const showBurst = () => {
    setBurst(true);
    clearTimeout(burstTimer.current);
    burstTimer.current = setTimeout(() => setBurst(false), 750);
  };

  const like = () => {
    if (!meme.liked) showBurst();
    onLike?.(meme._id);
  };

  const handleDoubleTap = () => {
    if (!meme.liked) like();
    else showBurst();
  };

  const toggleExplain = async () => {
    if (explain.open) return setExplain((s) => ({ ...s, open: false }));
    if (explain.text) return setExplain((s) => ({ ...s, open: true, error: "" }));

    setExplain({ open: true, loading: true, text: "", error: "" });
    try {
      const res = await api.post(`/memes/${meme._id}/explain`);
      setExplain({ open: true, loading: false, text: res.data.explanation, error: "" });
    } catch (err) {
      setExplain({ open: true, loading: false, text: "", error: errorMessage(err, "Couldn't explain this one.") });
    }
  };

  const copyLink = async () => {
    setMenuOpen(false);
    try {
      await navigator.clipboard.writeText(meme.imageUrl);
      toast.success("Link copied 🔗");
    } catch {
      toast.error("Couldn't copy the link.");
    }
  };

  const othersCount = Math.max(likes, meme.friendLikeCount || 0) - 1;

  return (
    <article className="fd-post" data-meme-id={meme._id}>
      <header className="fd-post-head">
        <span className="fd-post-mark" aria-hidden="true">W</span>
        <div className="fd-post-who">
          <strong>Wee-Chat memes</strong>
          {rank ? (
            <span className="fd-rank">
              <Flame size={11} /> Trending #{rank}
            </span>
          ) : ts ? (
            <time className="fd-post-time" dateTime={new Date(ts).toISOString()} title={new Date(ts).toLocaleString()}>
              · {shortAgo(ts)}
            </time>
          ) : null}
        </div>
        <div className="fd-menu-wrap" ref={menuRef}>
          <button
            type="button"
            className="fd-icon"
            onClick={() => setMenuOpen((o) => !o)}
            title="More options"
            aria-label="More options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            <MoreHorizontal size={20} />
          </button>
          <AnimatePresence>
            {menuOpen && (
              <Motion.div
                className="fd-menu"
                role="menu"
                initial={{ opacity: 0, y: -6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.97 }}
                transition={{ duration: 0.14 }}
              >
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onShare?.(meme); }}>
                  <Send size={15} /> Send to a friend
                </button>
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onSave?.(meme._id); }}>
                  <Bookmark size={15} /> {meme.saved ? "Remove from saved" : "Save"}
                </button>
                <button type="button" role="menuitem" onClick={copyLink}>
                  <Link2 size={15} /> Copy link
                </button>
                <a role="menuitem" href={meme.imageUrl} target="_blank" rel="noreferrer" onClick={() => setMenuOpen(false)}>
                  <ExternalLink size={15} /> Open image
                </a>
              </Motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>

      {meme.genieWhy && (
        <p className="fd-genie-why">
          <span aria-hidden="true">🧞</span> {meme.genieWhy}
        </p>
      )}

      <div className="fd-post-media" onDoubleClick={handleDoubleTap}>
        {!loaded && <div className="skeleton fd-media-skeleton" />}
        <img
          src={meme.imageUrl}
          alt={meme.title || "Meme"}
          loading="lazy"
          draggable="false"
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(true)}
          className={loaded ? "is-loaded" : ""}
        />
        <AnimatePresence>
          {burst && (
            <Motion.div
              className="heart-burst"
              initial={{ opacity: 0, scale: 0.4 }}
              animate={{ opacity: 1, scale: 1.15 }}
              exit={{ opacity: 0, scale: 1.4 }}
              transition={{ duration: 0.35 }}
            >
              <Heart size={96} fill="currentColor" />
            </Motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="fd-post-body">
        <div className="fd-actions">
          <button
            type="button"
            className={`fd-act ${meme.liked ? "is-liked" : ""}`}
            onClick={like}
            title={meme.liked ? "Unlike" : "Like"}
            aria-label={meme.liked ? "Unlike" : "Like"}
            aria-pressed={Boolean(meme.liked)}
          >
            <Heart size={24} fill={meme.liked ? "currentColor" : "none"} />
          </button>
          <button type="button" className="fd-act" onClick={() => onComment?.(meme)} title="Comment" aria-label="Comment">
            <MessageCircle size={24} />
          </button>
          <button type="button" className="fd-act" onClick={() => onShare?.(meme)} title="Send to a friend" aria-label="Send to a friend">
            <Send size={22} />
          </button>
          <button
            type="button"
            className={`fd-explain-btn ${explain.open ? "is-open" : ""}`}
            onClick={toggleExplain}
            title="Explain this meme (AI)"
            aria-expanded={explain.open}
          >
            {explain.open ? <ChevronUp size={15} /> : <Sparkles size={15} />}
            <span>Explain</span>
          </button>
          <button
            type="button"
            className={`fd-act fd-act-save ${meme.saved ? "is-saved" : ""}`}
            onClick={() => onSave?.(meme._id)}
            title={meme.saved ? "Remove from saved" : "Save"}
            aria-label={meme.saved ? "Remove from saved" : "Save"}
            aria-pressed={Boolean(meme.saved)}
          >
            <Bookmark size={23} fill={meme.saved ? "currentColor" : "none"} />
          </button>
        </div>

        <AnimatePresence initial={false}>
          {explain.open && (
            <Motion.div
              className="meme-explain"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <div className="meme-explain-inner">
                <span className="badge badge-ai"><Sparkles size={11} /> AI explains</span>
                {explain.loading ? (
                  <div className="meme-explain-loading">
                    <span className="typing-dots"><span /><span /><span /></span>
                    <span className="faint">Looking at the meme…</span>
                  </div>
                ) : explain.error ? (
                  <p className="meme-explain-error">{explain.error}</p>
                ) : (
                  <p>{explain.text}</p>
                )}
              </div>
            </Motion.div>
          )}
        </AnimatePresence>

        <p className="fd-likes">
          {likes > 0 ? `${likes.toLocaleString()} ${likes === 1 ? "like" : "likes"}` : "Be the first to like this"}
        </p>

        {friendLikes.length > 0 && (
          <div className="fd-liked-by">
            <span className="fd-stack" aria-hidden="true">
              {friendLikes.slice(0, 3).map((f) => (
                <Avatar key={f.clerkId} name={f.username} src={f.profilePicture} size={20} className="fd-stack-av" />
              ))}
            </span>
            <span>
              Liked by <Link to={`/u/${friendLikes[0].clerkId}`}>{friendLikes[0].username}</Link>
              {othersCount > 0 && (
                <>
                  {" "}and <strong>{compactNumber(othersCount)} {othersCount === 1 ? "other" : "others"}</strong>
                </>
              )}
            </span>
          </div>
        )}

        {meme.title && (
          <p className="fd-caption">
            <strong>weechat</strong> {meme.title}
          </p>
        )}

        {comments.length > 2 && (
          <button type="button" className="fd-view-comments" onClick={() => onComment?.(meme)}>
            View all {comments.length} comments
          </button>
        )}

        {comments.length > 0 ? (
          <div className="fd-comments">
            {comments.slice(-2).map((c, i) => (
              <p key={c._id || i}>
                <strong>{c.username || "User"}</strong> {c.text}
              </p>
            ))}
          </div>
        ) : (
          <button type="button" className="fd-view-comments" onClick={() => onComment?.(meme)}>
            Add a comment…
          </button>
        )}
      </div>
    </article>
  );
}
