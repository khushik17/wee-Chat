import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useClerk, useUser } from "@clerk/clerk-react";
import {
  Heart, MessageCircle, Send, Bookmark, Pencil, Camera, LogOut, Settings, CalendarDays, UserPlus, UserCheck,
  Clock, Lock, Share2, HeartHandshake, ChevronRight, Inbox, MessagesSquare, Sparkles,
} from "lucide-react";
import AppShell from "../components/AppShell";
import { Avatar, Modal, EmptyState } from "../components/ui";
import MemeCard from "../components/Chatmeme";
import CommentModal from "../components/CommentModal";
import ShareModal from "../components/Sharemodel";
import HumorMatchModal from "../components/HumorMatchModal";
import { useApi } from "../../lib/useApi";
import { toast, errorMessage } from "../../lib/toast";
import { compactNumber } from "../../lib/format";
import "../../styles/profile.css";

const PAGE_SIZE = 12;
const BIO_MAX = 160;
const NAME_MAX = 30;

const TABS = [
  { id: "liked", label: "Liked", icon: <Heart size={15} />, statKey: "liked" },
  { id: "sent", label: "Sent", icon: <Send size={15} />, statKey: "shared" },
  { id: "saved", label: "Saved", icon: <Bookmark size={15} />, statKey: "saved", selfOnly: true },
];

const EMPTY_COPY = {
  liked: {
    self: { emoji: "💀", title: "No liked memes yet", text: "Double-tap memes in the feed and they'll show up here." },
    other: { emoji: "🫥", title: "No likes yet", text: "They haven't liked any memes yet." },
  },
  sent: {
    self: { emoji: "📨", title: "Nothing sent yet", text: "Send a meme to a friend and it'll be collected here." },
    other: { emoji: "📭", title: "Nothing sent yet", text: "They haven't sent any memes yet." },
  },
  saved: {
    self: { emoji: "🔖", title: "Your collection is empty", text: "Tap the bookmark on any meme to save it here." },
    other: { emoji: "🔖", title: "Private", text: "Saved memes are only visible to their owner." },
  },
};

const formatJoined = (date) =>
  date ? new Date(date).toLocaleDateString([], { month: "long", year: "numeric" }) : "";

/* ------------------------------------------------------------------ */
/* Edit profile                                                        */
/* ------------------------------------------------------------------ */

function EditProfileModal({ profile, fallbackImage, onClose, onSaved }) {
  const api = useApi();
  const [username, setUsername] = useState(profile.username || "");
  const [bio, setBio] = useState(profile.bio || "");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  const pick = (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) return toast.error("Please choose an image file.");
    if (f.size > 5 * 1024 * 1024) return toast.error("Image must be under 5 MB.");
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const save = async (e) => {
    e.preventDefault();
    if (!username.trim()) return toast.error("Username can't be empty.");
    setSaving(true);
    try {
      const form = new FormData();
      form.append("username", username.trim());
      form.append("bio", bio.trim()); // always sent: an empty bio clears it
      if (file) form.append("profilePicture", file);
      const res = await api.put("/update", form, { headers: { "Content-Type": "multipart/form-data" } });
      onSaved(res.data.user || { username: username.trim(), bio: bio.trim() });
      toast.success("Profile updated ✨");
      onClose();
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't update your profile."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Edit profile" icon={<Pencil size={17} className="faint" />} onClose={onClose} width={480}>
      <form className="modal-body pf-edit" onSubmit={save}>
        <div className="pf-edit-avatar-row">
          <button type="button" className="pf-edit-avatar" onClick={() => fileRef.current?.click()} aria-label="Change photo">
            <span className="pf-ring pf-ring--sm">
              <span className="pf-ring-inner">
                <Avatar name={username || "You"} src={preview || profile.profilePicture || fallbackImage} size={84} />
              </span>
            </span>
            <span className="pf-edit-avatar-badge"><Camera size={15} /></span>
          </button>
          <div className="pf-edit-avatar-copy">
            <strong>{username || "Your name"}</strong>
            <button type="button" className="pf-link-btn" onClick={() => fileRef.current?.click()}>
              {preview ? "Choose a different photo" : "Change profile photo"}
            </button>
            {preview && (
              <button
                type="button"
                className="pf-link-btn pf-link-btn--muted"
                onClick={() => {
                  setFile(null);
                  setPreview(null);
                }}
              >
                Undo
              </button>
            )}
          </div>
        </div>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pick} />

        <label className="pf-field">
          <span className="pf-field-label">
            Username <small className="faint">{username.length}/{NAME_MAX}</small>
          </span>
          <input className="input" value={username} maxLength={NAME_MAX} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label className="pf-field">
          <span className="pf-field-label">
            Bio{" "}
            <small className={bio.length >= BIO_MAX ? "pf-counter-max" : "faint"}>
              {bio.length}/{BIO_MAX}
            </small>
          </span>
          <textarea
            className="input"
            rows={3}
            maxLength={BIO_MAX}
            value={bio}
            placeholder="Tell people what makes you laugh…"
            onChange={(e) => setBio(e.target.value)}
          />
        </label>

        <div className="pf-edit-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={saving}>{saving ? "Saving…" : "Save changes"}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Laugh level details                                                 */
/* ------------------------------------------------------------------ */

function LevelModal({ level, isSelf, username, onClose }) {
  return (
    <Modal title="Laugh level" icon={<Sparkles size={17} style={{ color: "var(--amber)" }} />} onClose={onClose} width={420}>
      <div className="modal-body pf-level-modal">
        <LevelRing level={level} size={96} />
        <h3>{level.name}</h3>
        <p className="muted">{isSelf ? "You have" : `${username} has`} {compactNumber(level.points)} laugh points</p>
        <div className="pf-level-bar"><span style={{ width: `${Math.max(3, level.progress || 0)}%` }} /></div>
        <p className="faint pf-level-next">
          {level.next
            ? `${Math.max(0, level.next.min - level.points)} more to ${level.next.emoji} ${level.next.name}`
            : "Max level reached. Absolute legend."}
        </p>
        <div className="pf-level-rules">
          <span><Heart size={14} /> Like a meme <b>+1</b></span>
          <span><Send size={14} /> Send a meme <b>+2</b></span>
          <span><MessageCircle size={14} /> Comment <b>+3</b></span>
        </div>
      </div>
    </Modal>
  );
}

function LevelRing({ level, size = 64 }) {
  const progress = level?.next ? Math.min(100, Math.max(0, level.progress || 0)) : 100;
  return (
    <span className="pf-level-ring" style={{ "--p": `${progress * 3.6}deg`, "--s": `${size}px` }}>
      <span className="pf-level-ring-inner">{level?.emoji || "😐"}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Grid data                                                           */
/* ------------------------------------------------------------------ */

function useProfileGrid(api, ownerId, tab, enabled) {
  const [state, setState] = useState({ key: "", memes: [], hasMore: false, loading: false, locked: false, error: false });
  const tokenRef = useRef(0);
  const busyRef = useRef(false);
  const offsetRef = useRef(0);

  const fetchPage = useCallback(
    async (token) => {
      busyRef.current = true;
      setState((s) => ({ ...s, loading: true, error: false }));
      try {
        const res = await api.get(`/users/${ownerId}/memes`, {
          params: { tab, offset: offsetRef.current, limit: PAGE_SIZE },
        });
        if (token !== tokenRef.current) return;
        const incoming = res.data.memes || [];
        offsetRef.current += incoming.length;
        setState((s) => {
          const seen = new Set(s.memes.map((m) => m._id));
          return {
            ...s,
            memes: [...s.memes, ...incoming.filter((m) => !seen.has(m._id))],
            hasMore: !!res.data.hasMore && incoming.length > 0,
            loading: false,
            locked: false,
          };
        });
      } catch (err) {
        if (token !== tokenRef.current) return;
        const locked = err.response?.status === 403;
        setState((s) => ({ ...s, loading: false, hasMore: false, locked, error: !locked }));
        if (!locked) toast.error(errorMessage(err, "Couldn't load memes."));
      } finally {
        if (token === tokenRef.current) busyRef.current = false;
      }
    },
    [api, ownerId, tab]
  );

  useEffect(() => {
    tokenRef.current += 1;
    const token = tokenRef.current;
    busyRef.current = false;
    offsetRef.current = 0;
    setState({ key: `${ownerId}:${tab}:${enabled}`, memes: [], hasMore: false, loading: !!(enabled && ownerId), locked: false, error: false });
    if (enabled && ownerId) fetchPage(token);
  }, [fetchPage, enabled, ownerId, tab]);

  const loadMore = useCallback(() => {
    if (busyRef.current) return;
    fetchPage(tokenRef.current);
  }, [fetchPage]);

  const updateMeme = useCallback((id, patch) => {
    setState((s) => ({
      ...s,
      memes: s.memes.map((m) => (m._id === id ? { ...m, ...(typeof patch === "function" ? patch(m) : patch) } : m)),
    }));
  }, []);

  const removeMeme = useCallback((id) => {
    setState((s) => ({ ...s, memes: s.memes.filter((m) => m._id !== id) }));
    offsetRef.current = Math.max(0, offsetRef.current - 1);
  }, []);

  // Until the reset effect has run for a new owner/tab, don't flash the previous tab's memes or an empty state.
  const fresh = state.key === `${ownerId}:${tab}:${enabled}`;
  return fresh
    ? { ...state, loadMore, updateMeme, removeMeme }
    : { memes: [], hasMore: false, loading: !!(enabled && ownerId), locked: false, error: false, loadMore, updateMeme, removeMeme };
}

function GridTile({ meme, onOpen }) {
  const [loaded, setLoaded] = useState(false);
  const comments = meme.comments?.length || 0;
  return (
    <button className="pf-tile" onClick={() => onOpen(meme._id)} title={meme.title || "Meme"}>
      {!loaded && <span className="skeleton pf-tile-skeleton" />}
      <img
        src={meme.imageUrl}
        alt={meme.title || "Meme"}
        loading="lazy"
        draggable="false"
        className={loaded ? "is-loaded" : ""}
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
      />
      {meme.sentTimes > 1 && <span className="pf-tile-badge"><Send size={11} /> ×{meme.sentTimes}</span>}
      <span className="pf-tile-overlay">
        <span><Heart size={18} fill="currentColor" /> {compactNumber(meme.likes)}</span>
        <span><MessageCircle size={18} fill="currentColor" /> {compactNumber(comments)}</span>
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function Profilepage() {
  const api = useApi();
  const navigate = useNavigate();
  const { id: routeId } = useParams();
  const { user } = useUser();
  const { signOut, openUserProfile } = useClerk();

  // /profile and /u/<my own id> both resolve to "self" on the server (relation === "self").
  const apiId = !routeId || routeId === user?.id ? "me" : routeId;

  const [data, setData] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | notfound | error
  const [tab, setTab] = useState("liked");
  const [editing, setEditing] = useState(false);
  const [showLevel, setShowLevel] = useState(false);
  const [showMatch, setShowMatch] = useState(false);
  const [match, setMatch] = useState(null);
  const [busyRelation, setBusyRelation] = useState(false);
  const [viewerId, setViewerId] = useState(null);
  const [commentMeme, setCommentMeme] = useState(null);
  const [shareMeme, setShareMeme] = useState(null);
  const sentinelRef = useRef(null);
  const tabsRef = useRef(null);

  // Load the profile. A brand-new user may not be in the DB yet (synced in parallel), so retry a 404 on "me".
  useEffect(() => {
    let alive = true;
    let timer;
    setData(null);
    setStatus("loading");
    setTab("liked");
    setMatch(null);
    setViewerId(null);

    const load = async (attempt = 0) => {
      try {
        const res = await api.get(`/users/${apiId}`);
        if (!alive) return;
        setData(res.data);
        setStatus("ready");
      } catch (err) {
        if (!alive) return;
        const code = err.response?.status;
        if (code === 404 && apiId === "me" && attempt < 4) {
          timer = setTimeout(() => load(attempt + 1), 1000);
          return;
        }
        if (code === 404) return setStatus("notfound");
        setStatus("error");
        toast.error(errorMessage(err, "Couldn't load this profile."));
      }
    };
    load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [api, apiId]);

  // Silent refresh after a friendship change (stats, mutuals and visibility can all change).
  const refresh = useCallback(async () => {
    try {
      const res = await api.get(`/users/${apiId}`);
      setData(res.data);
    } catch {
      /* keep what we have */
    }
  }, [api, apiId]);

  const profile = data?.user;
  const isSelf = data?.relation === "self";
  const relation = data?.relation || "none";
  const stats = data?.stats || {};
  const level = data?.level;
  const mutual = data?.mutual || { count: 0, users: [] };
  const canSee = !!data?.canSeeActivity;
  const ownerId = profile?.clerkId || null;
  const avatarSrc = profile?.profilePicture || (isSelf ? user?.imageUrl : "");
  const displayName = isSelf ? user?.fullName || "" : "";
  const visibleTabs = TABS.filter((t) => !t.selfOnly || isSelf);

  const grid = useProfileGrid(api, ownerId, tab, canSee && status === "ready");
  const { loadMore, hasMore, loading: gridLoading } = grid;

  // Infinite scroll
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || gridLoading) return;
    const io = new IntersectionObserver((entries) => entries[0]?.isIntersecting && loadMore(), { rootMargin: "400px" });
    io.observe(node);
    return () => io.disconnect();
  }, [hasMore, gridLoading, loadMore]);

  const viewerMeme = viewerId ? grid.memes.find((m) => m._id === viewerId) : null;

  /* ---------- actions ---------- */

  const bumpStat = (key, delta) =>
    setData((d) => (d ? { ...d, stats: { ...d.stats, [key]: Math.max(0, (d.stats?.[key] || 0) + delta) } } : d));

  const handleLike = async (memeId) => {
    const meme = grid.memes.find((m) => m._id === memeId);
    if (!meme) return;
    const wasLiked = !!meme.liked;
    const delta = wasLiked ? -1 : 1;
    grid.updateMeme(memeId, (m) => ({ liked: !wasLiked, likes: Math.max(0, (m.likes || 0) + delta) }));
    if (isSelf) bumpStat("liked", delta);
    try {
      await api.post(wasLiked ? "/unlike" : "/like", { id: memeId });
    } catch (err) {
      grid.updateMeme(memeId, (m) => ({ liked: wasLiked, likes: Math.max(0, (m.likes || 0) - delta) }));
      if (isSelf) bumpStat("liked", -delta);
      toast.error(errorMessage(err, "Couldn't update like."));
    }
  };

  const handleSave = async (memeId) => {
    const meme = grid.memes.find((m) => m._id === memeId);
    if (!meme) return;
    const wasSaved = !!meme.saved;
    grid.updateMeme(memeId, { saved: !wasSaved });
    if (isSelf) bumpStat("saved", wasSaved ? -1 : 1);
    try {
      const res = await api.post(`/memes/${memeId}/save`);
      const nowSaved = !!res.data.saved;
      grid.updateMeme(memeId, { saved: nowSaved });
      toast.success(nowSaved ? "Saved to your collection 🔖" : "Removed from saved");
      if (isSelf && tab === "saved" && !nowSaved) {
        setViewerId(null);
        grid.removeMeme(memeId);
      }
    } catch (err) {
      grid.updateMeme(memeId, { saved: wasSaved });
      if (isSelf) bumpStat("saved", wasSaved ? 1 : -1);
      toast.error(errorMessage(err, "Couldn't save meme."));
    }
  };

  const copyProfileLink = async () => {
    if (!profile) return;
    const url = `${window.location.origin}/u/${profile.clerkId}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Profile link copied 🔗");
    } catch {
      toast.info(url, { duration: 6000 });
    }
  };

  const handleSignOut = async () => {
    localStorage.removeItem("wee-active-chat");
    await signOut();
    navigate("/");
  };

  const friendAction = async (action) => {
    if (!profile || busyRelation) return;
    if (action === "remove" && !window.confirm(`Remove ${profile.username} from your friends?`)) return;
    setBusyRelation(true);
    try {
      const res = await api.post(`/friends/${action}`, { id: profile.clerkId });
      const next = res.data?.relation;
      if (next) setData((d) => (d ? { ...d, relation: next, canSeeActivity: next === "friends" } : d));
      const messages = {
        request: "Friend request sent 👋",
        cancel: "Request cancelled",
        accept: `You and ${profile.username} are now friends 🎉`,
        decline: "Request declined",
        remove: `Removed ${profile.username} from friends`,
      };
      toast.success(messages[action]);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't update friendship."));
    } finally {
      setBusyRelation(false);
      window.dispatchEvent(new Event("wee-friends-changed"));
    }
  };

  const openMatch = () => {
    setShowMatch(true);
    if (match || !profile) return;
    api
      .get("/humor-match", { params: { with: profile.clerkId } })
      .then((res) => setMatch(res.data))
      .catch((err) => toast.error(errorMessage(err, "Couldn't calculate your humor match.")));
  };

  const openChat = () =>
    navigate("/chat", {
      state: { openUser: { clerkId: profile.clerkId, username: profile.username, profilePicture: profile.profilePicture } },
    });

  const jumpToTab = (id) => {
    setTab(id);
    tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /* ---------- render pieces ---------- */

  const relationButtons = () => {
    switch (relation) {
      case "friends":
        return (
          <button className="btn btn-secondary btn-sm" disabled={busyRelation} onClick={() => friendAction("remove")}>
            <UserCheck size={15} /> Friends ✓
          </button>
        );
      case "requested":
        return (
          <button className="btn btn-secondary btn-sm" disabled={busyRelation} onClick={() => friendAction("cancel")} title="Cancel request">
            <Clock size={15} /> Requested
          </button>
        );
      case "incoming":
        return (
          <>
            <button className="btn btn-primary btn-sm" disabled={busyRelation} onClick={() => friendAction("accept")}>
              <UserCheck size={15} /> Accept
            </button>
            <button className="btn btn-secondary btn-sm" disabled={busyRelation} onClick={() => friendAction("decline")}>
              Decline
            </button>
          </>
        );
      default:
        return (
          <button className="btn btn-primary btn-sm" disabled={busyRelation} onClick={() => friendAction("request")}>
            <UserPlus size={15} /> Add friend
          </button>
        );
    }
  };

  const renderActions = () =>
    isSelf ? (
      <>
        <button className="btn btn-secondary btn-sm" onClick={() => setEditing(true)}>
          <Pencil size={14} /> Edit profile
        </button>
        <button className="btn btn-secondary btn-sm" onClick={copyProfileLink}>
          <Share2 size={14} /> Share profile
        </button>
        <span className="pf-icon-actions">
          <button className="icon-btn icon-btn-sm" onClick={() => openUserProfile()} title="Account settings" aria-label="Account settings">
            <Settings size={18} />
          </button>
          <button className="icon-btn icon-btn-sm" onClick={handleSignOut} title="Sign out" aria-label="Sign out">
            <LogOut size={18} />
          </button>
        </span>
      </>
    ) : (
      <>
        {relationButtons()}
        <button className="btn btn-secondary btn-sm" onClick={openChat}>
          <MessageCircle size={14} /> Message
        </button>
        <button className="btn btn-secondary btn-sm pf-match-btn" onClick={openMatch}>
          <HeartHandshake size={14} /> Humor Match
        </button>
        <span className="pf-icon-actions">
          <button className="icon-btn icon-btn-sm" onClick={copyProfileLink} title="Copy profile link" aria-label="Copy profile link">
            <Share2 size={17} />
          </button>
        </span>
      </>
    );

  const statItems = [
    { key: "liked", label: "Liked", value: stats.liked, onClick: () => jumpToTab("liked") },
    { key: "sent", label: "Sent", value: stats.shared, onClick: () => jumpToTab("sent") },
    { key: "friends", label: "Friends", value: stats.friends, to: isSelf ? "/friends" : null },
  ];

  const renderStats = () => (
    <ul className="pf-stats">
      {statItems.map((s) => {
        const inner = (
          <>
            <strong>{compactNumber(s.value)}</strong>
            <span>{s.label}</span>
          </>
        );
        return (
          <li key={s.key}>
            {s.to ? (
              <Link to={s.to} className="pf-stat">{inner}</Link>
            ) : s.onClick && canSee ? (
              <button className="pf-stat" onClick={s.onClick}>{inner}</button>
            ) : (
              <div className="pf-stat pf-stat--static">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );

  const renderMutual = () => {
    if (isSelf || !mutual.count) return null;
    const [first] = mutual.users;
    const others = mutual.count - 1;
    return (
      <div className="pf-mutual">
        <span className="pf-mutual-stack">
          {mutual.users.slice(0, 3).map((u) => (
            <Link key={u.clerkId} to={`/u/${u.clerkId}`} title={u.username}>
              <Avatar name={u.username} src={u.profilePicture} size={22} />
            </Link>
          ))}
        </span>
        <span>
          Friends with{" "}
          {first ? <Link to={`/u/${first.clerkId}`} className="pf-mutual-name">{first.username}</Link> : "someone you know"}
          {others > 0 && (
            <>
              {" "}and <b>{others} {others === 1 ? "other" : "others"}</b>
            </>
          )}
        </span>
      </div>
    );
  };

  const highlights = () => {
    const items = [];
    if (level) {
      items.push({
        key: "level",
        label: level.name,
        node: <LevelRing level={level} size={62} />,
        onClick: () => setShowLevel(true),
      });
    }
    items.push({
      key: "comments",
      label: `${compactNumber(stats.commented)} comments`,
      node: <MessageCircle size={22} />,
      tone: "var(--blue)",
    });
    if (isSelf) {
      items.push({
        key: "received",
        label: `${compactNumber(stats.received)} received`,
        node: <Inbox size={22} />,
        tone: "var(--cyan)",
        onClick: () => navigate("/chat"),
      });
      items.push({
        key: "chats",
        label: `${compactNumber(stats.chats)} chats`,
        node: <MessagesSquare size={22} />,
        tone: "var(--green)",
        onClick: () => navigate("/chat"),
      });
    }
    return (
      <div className="pf-highlights" role="list">
        {items.map((h) => {
          const Tag = h.onClick ? "button" : "div";
          return (
            <Tag key={h.key} role="listitem" className="pf-highlight" onClick={h.onClick} style={h.tone ? { "--tone": h.tone } : undefined}>
              <span className={`pf-highlight-bubble ${h.key === "level" ? "pf-highlight-bubble--level" : ""}`}>{h.node}</span>
              <span className="pf-highlight-label">{h.label}</span>
            </Tag>
          );
        })}
      </div>
    );
  };

  const renderGrid = () => {
    if (!canSee) {
      return (
        <div className="pf-locked">
          <span className="pf-locked-icon"><Lock size={28} /></span>
          <h3>This account's memes are friends-only</h3>
          <p className="muted">Add {profile.username} as a friend to see their memes.</p>
          {relation === "none" && (
            <button className="btn btn-primary" disabled={busyRelation} onClick={() => friendAction("request")}>
              <UserPlus size={16} /> Add friend
            </button>
          )}
          {relation === "requested" && <span className="chip"><Clock size={14} /> Request sent</span>}
          {relation === "incoming" && (
            <button className="btn btn-primary" disabled={busyRelation} onClick={() => friendAction("accept")}>
              <UserCheck size={16} /> Accept request
            </button>
          )}
        </div>
      );
    }

    if (grid.locked) {
      return (
        <div className="pf-locked">
          <span className="pf-locked-icon"><Lock size={28} /></span>
          <p className="muted">These memes are private.</p>
        </div>
      );
    }

    if (!grid.loading && grid.memes.length === 0) {
      if (grid.error) {
        return (
          <EmptyState emoji="😵" title="Couldn't load memes" text="Something went wrong on our side.">
            <button className="btn btn-secondary" onClick={grid.loadMore}>Try again</button>
          </EmptyState>
        );
      }
      const copy = EMPTY_COPY[tab][isSelf ? "self" : "other"];
      return (
        <EmptyState emoji={copy.emoji} title={copy.title} text={copy.text}>
          {isSelf && (
            <button className="btn btn-primary" onClick={() => navigate("/memeFeed")}>Browse the feed</button>
          )}
        </EmptyState>
      );
    }

    return (
      <>
        <div className="pf-grid">
          {grid.memes.map((m) => (
            <GridTile key={m._id} meme={m} onOpen={setViewerId} />
          ))}
          {grid.loading &&
            Array.from({ length: grid.memes.length ? 3 : 9 }).map((_, i) => (
              <span key={`sk-${i}`} className="pf-tile pf-tile--ghost"><span className="skeleton pf-tile-skeleton" /></span>
            ))}
        </div>
        {grid.hasMore && (
          <div ref={sentinelRef} className="pf-more">
            <button className="btn btn-ghost btn-sm" disabled={grid.loading} onClick={grid.loadMore}>
              {grid.loading ? "Loading…" : "Load more"}
            </button>
          </div>
        )}
      </>
    );
  };

  /* ---------- page states ---------- */

  let body;
  if (status === "loading") {
    body = (
      <div className="pf-skeleton">
        <div className="pf-header">
          <span className="skeleton pf-skeleton-avatar" />
          <div className="pf-skeleton-lines">
            <span className="skeleton" style={{ width: "45%", height: 22 }} />
            <span className="skeleton" style={{ width: "70%", height: 18 }} />
            <span className="skeleton" style={{ width: "60%", height: 14 }} />
          </div>
        </div>
        <div className="pf-grid" style={{ marginTop: "2rem" }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <span key={i} className="pf-tile pf-tile--ghost"><span className="skeleton pf-tile-skeleton" /></span>
          ))}
        </div>
      </div>
    );
  } else if (status === "notfound") {
    body = (
      <div className="card pf-state">
        <EmptyState emoji="🫥" title="User not found" text="This profile doesn't exist or the link is broken.">
          <button className="btn btn-primary" onClick={() => navigate("/memeFeed")}>Back to the feed</button>
        </EmptyState>
      </div>
    );
  } else if (status === "error" || !profile) {
    body = (
      <div className="card pf-state">
        <EmptyState emoji="😵" title="Couldn't load this profile" text="Check your connection and try again.">
          <button className="btn btn-primary" onClick={() => window.location.reload()}>Retry</button>
        </EmptyState>
      </div>
    );
  } else {
    body = (
      <>
        <header className="pf-header">
          <div className="pf-avatar-col">
            <span className="pf-ring">
              <span className="pf-ring-inner">
                <Avatar name={profile.username} src={avatarSrc} size={120} className="pf-avatar" />
              </span>
            </span>
          </div>

          <div className="pf-info">
            <div className="pf-title-row">
              <h1 className="pf-username">{profile.username}</h1>
              <div className="pf-actions">{renderActions()}</div>
            </div>

            <div className="pf-stats-desktop">{renderStats()}</div>

            <div className="pf-bio-block">
              {displayName && <p className="pf-name">{displayName}</p>}
              {level && (
                <button className="pf-level-chip" onClick={() => setShowLevel(true)}>
                  <span>{level.emoji}</span> {level.name}
                </button>
              )}
              {profile.bio ? (
                <p className="pf-bio">{profile.bio}</p>
              ) : (
                isSelf && (
                  <button className="pf-bio pf-bio--empty" onClick={() => setEditing(true)}>
                    No bio yet. Tell people what makes you laugh…
                  </button>
                )
              )}
              {profile.createdAt && (
                <p className="pf-joined"><CalendarDays size={13} /> Joined {formatJoined(profile.createdAt)}</p>
              )}
              {renderMutual()}
              {isSelf && stats.requests > 0 && (
                <Link to="/friends" className="pf-requests-pill">
                  <UserPlus size={14} /> {stats.requests} friend {stats.requests === 1 ? "request" : "requests"}
                  <ChevronRight size={14} />
                </Link>
              )}
            </div>
          </div>

          {/* Mobile: stats sit next to the avatar and buttons go full width under the bio */}
          <div className="pf-stats-mobile">{renderStats()}</div>
          <div className="pf-actions-mobile">{renderActions()}</div>
        </header>

        {highlights()}

        <nav className="pf-tabs" ref={tabsRef} role="tablist">
          {visibleTabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              className={`pf-tab ${tab === t.id ? "is-active" : ""}`}
              onClick={() => setTab(t.id)}
            >
              {t.icon}
              <span>{t.label}</span>
              {canSee && <small>{compactNumber(stats[t.statKey])}</small>}
            </button>
          ))}
        </nav>

        <section className="pf-grid-wrap">{renderGrid()}</section>
      </>
    );
  }

  return (
    <AppShell>
      <div className="page pf-page">{body}</div>

      {viewerMeme && !commentMeme && !shareMeme && (
        <Modal
          title={tab === "sent" ? "Sent meme" : tab === "saved" ? "Saved meme" : "Liked meme"}
          icon={TABS.find((t) => t.id === tab)?.icon}
          onClose={() => setViewerId(null)}
          width={560}
          className="pf-viewer"
        >
          <div className="pf-viewer-body">
            <MemeCard
              meme={viewerMeme}
              onLike={handleLike}
              onSave={handleSave}
              onComment={(m) => setCommentMeme(m)}
              onShare={(m) => setShareMeme(m)}
            />
          </div>
        </Modal>
      )}

      {commentMeme && (
        <CommentModal
          meme={commentMeme}
          onClose={() => setCommentMeme(null)}
          onUpdated={(comments) => grid.updateMeme(commentMeme._id, { comments })}
        />
      )}
      {shareMeme && <ShareModal meme={shareMeme} onClose={() => setShareMeme(null)} />}

      {editing && profile && (
        <EditProfileModal
          profile={profile}
          fallbackImage={user?.imageUrl}
          onClose={() => setEditing(false)}
          onSaved={(u) => setData((d) => (d ? { ...d, user: { ...d.user, ...u } } : d))}
        />
      )}
      {showLevel && level && (
        <LevelModal level={level} isSelf={isSelf} username={profile?.username} onClose={() => setShowLevel(false)} />
      )}
      {showMatch && profile && !isSelf && (
        <HumorMatchModal
          friend={profile}
          match={match}
          me={{ name: user?.username || user?.fullName || "You", image: user?.imageUrl }}
          onClose={() => setShowMatch(false)}
        />
      )}
    </AppShell>
  );
}
