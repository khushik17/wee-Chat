import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Users,
  UserPlus,
  UserCheck,
  UserMinus,
  Inbox,
  Compass,
  Search,
  X,
  MessageCircle,
  MoreHorizontal,
  Check,
  Clock,
  Sparkles,
  MessagesSquare,
  RefreshCw,
  Laugh,
  User,
} from "lucide-react";
import AppShell from "../components/AppShell";
import { Avatar, EmptyState, Modal } from "../components/ui";
import { useApi } from "../../lib/useApi";
import { toast, errorMessage } from "../../lib/toast";
import socket from "../../socket";
import "../../styles/friends.css";

const TABS = [
  { id: "friends", label: "Friends", icon: <Users size={15} /> },
  { id: "requests", label: "Requests", icon: <Inbox size={15} /> },
  { id: "discover", label: "Discover", icon: <Compass size={15} /> },
];

const EMPTY_LISTS = { friends: [], incoming: [], outgoing: [], suggestions: [] };
const MATCH_BATCH = 24;

const RELATION_AFTER = {
  request: "requested",
  accept: "friends",
  decline: "none",
  cancel: "none",
  remove: "none",
};

const SUCCESS = {
  request: (name) => `Friend request sent to ${name} 👋`,
  accept: (name) => `You and ${name} are now friends 🎉`,
  decline: () => "Request declined",
  cancel: () => "Request cancelled",
  remove: (name) => `Removed ${name} from your friends`,
};

const FAILURE = {
  request: "Couldn't send the friend request.",
  accept: "Couldn't accept the request.",
  decline: "Couldn't decline the request.",
  cancel: "Couldn't cancel the request.",
  remove: "Couldn't remove this friend.",
};

const nameOf = (p) => p?.username || "Someone";
const profileLink = (p) => `/u/${p.clerkId}`;
const toCard = (p) => ({ clerkId: p.clerkId, username: p.username, profilePicture: p.profilePicture, bio: p.bio });
const without = (list, id) => list.filter((p) => p.clerkId !== id);
const prepend = (list, p) => [toCard(p), ...without(list, p.clerkId)];

// Pure, optimistic update of the four lists after an action on `person`.
function applyAction(lists, action, person) {
  const id = person.clerkId;
  switch (action) {
    case "request":
      return { ...lists, outgoing: prepend(lists.outgoing, person) };
    case "accept":
      return {
        ...lists,
        incoming: without(lists.incoming, id),
        outgoing: without(lists.outgoing, id),
        friends: prepend(lists.friends, person),
      };
    case "decline":
      return { ...lists, incoming: without(lists.incoming, id) };
    case "cancel":
      return { ...lists, outgoing: without(lists.outgoing, id) };
    case "remove":
      return { ...lists, friends: without(lists.friends, id) };
    default:
      return lists;
  }
}

/* ---------------------------------------------------------------- pieces */

function ReasonBadge({ suggestion }) {
  if (suggestion.reason === "taste") {
    const n = suggestion.sharedLikes || 0;
    return (
      <span className="fr-reason fr-reason--taste">
        <Sparkles size={13} />
        Taste twin · {n} {n === 1 ? "meme" : "memes"} you both liked
      </span>
    );
  }
  if (suggestion.reason === "chatted") {
    return (
      <span className="fr-reason fr-reason--chatted">
        <MessagesSquare size={13} />
        You've chatted
      </span>
    );
  }
  return (
    <span className="fr-reason fr-reason--new">
      <Sparkles size={13} />
      New on Wee-Chat
    </span>
  );
}

// The right button(s) for a person given how they relate to you.
function RelationActions({ person, relation, busy, onAct, onMessage, block = false }) {
  const cls = block ? " fr-btn-block" : "";
  if (relation === "friends") {
    return (
      <div className={`fr-actions${cls}`}>
        <button className={`btn btn-secondary btn-sm fr-friends-btn${cls}`} onClick={() => onMessage(person)} title="Send a message">
          <Check size={15} /> Friends
          <MessageCircle size={14} className="fr-friends-msg" />
        </button>
      </div>
    );
  }
  if (relation === "requested") {
    return (
      <div className={`fr-actions${cls}`}>
        <button
          className={`btn btn-secondary btn-sm fr-requested-btn${cls}`}
          disabled={busy}
          onClick={() => onAct("cancel", person)}
          title="Click to cancel the request"
        >
          <Clock size={15} />
          <span className="fr-requested-label">Requested</span>
          <span className="fr-requested-hover">Cancel</span>
        </button>
      </div>
    );
  }
  if (relation === "incoming") {
    return (
      <div className={`fr-actions${cls}`}>
        <button className={`btn btn-primary btn-sm${cls}`} disabled={busy} onClick={() => onAct("accept", person)}>
          <UserCheck size={15} /> Accept
        </button>
        <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onAct("decline", person)} aria-label="Decline">
          <X size={15} />
        </button>
      </div>
    );
  }
  return (
    <div className={`fr-actions${cls}`}>
      <button className={`btn btn-primary btn-sm${cls}`} disabled={busy} onClick={() => onAct("request", person)}>
        <UserPlus size={15} /> Add friend
      </button>
    </div>
  );
}

function PersonRow({ person, children, meta }) {
  return (
    <div className="fr-row">
      <Link to={profileLink(person)} className="fr-row-avatar" aria-label={`View ${nameOf(person)}'s profile`}>
        <Avatar name={nameOf(person)} src={person.profilePicture} size={48} />
      </Link>
      <div className="fr-row-info">
        <Link to={profileLink(person)} className="fr-name">
          {nameOf(person)}
        </Link>
        <span className="fr-row-bio">{person.bio || "No bio yet"}</span>
        {meta}
      </div>
      <div className="fr-row-actions">{children}</div>
    </div>
  );
}

function RowSkeletons({ count = 4 }) {
  return (
    <div className="fr-list">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="fr-row">
          <div className="skeleton fr-sk-circle" style={{ "--s": "48px" }} />
          <div className="fr-row-info">
            <div className="skeleton" style={{ height: 13, width: "45%" }} />
            <div className="skeleton" style={{ height: 11, width: "70%", marginTop: 8 }} />
          </div>
          <div className="skeleton" style={{ height: 32, width: 96, borderRadius: 999 }} />
        </div>
      ))}
    </div>
  );
}

function CardSkeletons({ count = 6 }) {
  return (
    <div className="fr-grid">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="fr-card fr-card--skeleton">
          <div className="fr-card-cover" />
          <div className="skeleton fr-sk-circle fr-card-avatar" style={{ "--s": "76px" }} />
          <div className="skeleton" style={{ height: 14, width: "55%", margin: "0.4rem auto 0" }} />
          <div className="skeleton" style={{ height: 11, width: "75%", margin: "0.6rem auto 0" }} />
          <div className="skeleton" style={{ height: 34, width: "100%", marginTop: "1rem", borderRadius: 999 }} />
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- page */

export default function Friends() {
  const api = useApi();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get("tab")) ? params.get("tab") : "friends";
  const setTab = (id) => setParams(id === "friends" ? {} : { tab: id }, { replace: true });

  const [lists, setLists] = useState(EMPTY_LISTS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [online, setOnline] = useState(() => new Set());
  const [busy, setBusy] = useState(() => new Set());
  const [menuFor, setMenuFor] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(null);
  const [matches, setMatches] = useState({});

  const [query, setQuery] = useState("");
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);

  const listsRef = useRef(lists);
  listsRef.current = lists;
  const resultsRef = useRef(results);
  resultsRef.current = results;
  const searchReq = useRef(0);
  const matchRequested = useRef(new Set());

  /* ---------- data ---------- */

  const loadLists = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await api.get("/friends");
        const d = res.data || {};
        setLists({
          friends: d.friends || [],
          incoming: d.incoming || [],
          outgoing: d.outgoing || [],
          suggestions: d.suggestions || [],
        });
        setLoadError(false);
      } catch (err) {
        if (!silent) {
          setLoadError(true);
          toast.error(errorMessage(err, "Couldn't load your friends."));
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [api]
  );

  useEffect(() => {
    loadLists();
  }, [loadLists]);

  // Presence + live friend events.
  useEffect(() => {
    const onOnline = (ids) => setOnline(new Set((ids || []).map(String)));
    const onFriendEvent = (evt) => {
      const who = evt?.user;
      if (who?.clerkId) {
        const relation = evt.type === "accepted" ? "friends" : "incoming";
        setResults((r) => r && r.map((u) => (u.clerkId === who.clerkId ? { ...u, relation } : u)));
      }
      loadLists(true);
    };
    socket.on("online_users", onOnline);
    socket.on("friend_event", onFriendEvent);
    socket.emit("get_online_users");
    return () => {
      socket.off("online_users", onOnline);
      socket.off("friend_event", onFriendEvent);
    };
  }, [loadLists]);

  // Debounced people search.
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      searchReq.current++;
      setResults(null);
      setSearching(false);
      return undefined;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const id = ++searchReq.current;
      try {
        const res = await api.get("/people", { params: { q } });
        if (id === searchReq.current) setResults(res.data?.users || []);
      } catch (err) {
        if (id === searchReq.current) {
          setResults([]);
          toast.error(errorMessage(err, "Search failed."));
        }
      } finally {
        if (id === searchReq.current) setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, api]);

  // Lazily fetch humor-match scores for friends (optional endpoint, failures are ignored).
  useEffect(() => {
    if (tab !== "friends") return;
    const todo = lists.friends.filter((f) => !matchRequested.current.has(f.clerkId)).slice(0, MATCH_BATCH);
    todo.forEach((f) => {
      matchRequested.current.add(f.clerkId);
      api
        .get("/humor-match", { params: { with: f.clerkId } })
        .then((res) => setMatches((m) => ({ ...m, [f.clerkId]: res.data })))
        .catch(() => {
          /* optional feature */
        });
    });
  }, [tab, lists.friends, api]);

  // Close the ⋯ menu on outside click / Escape.
  useEffect(() => {
    if (!menuFor) return undefined;
    const onDown = (e) => {
      if (!e.target.closest?.(".fr-menu-wrap")) setMenuFor(null);
    };
    const onKey = (e) => e.key === "Escape" && setMenuFor(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuFor]);

  /* ---------- actions ---------- */

  const setBusyFor = (id, on) =>
    setBusy((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const patchResult = (id, relation) =>
    setResults((r) => r && r.map((u) => (u.clerkId === id ? { ...u, relation } : u)));

  const act = async (action, person) => {
    const id = person?.clerkId;
    if (!id || busy.has(id)) return;
    const prevLists = listsRef.current;
    const prevRelation = resultsRef.current?.find((u) => u.clerkId === id)?.relation;

    setBusyFor(id, true);
    setLists((l) => applyAction(l, action, person));
    patchResult(id, RELATION_AFTER[action]);

    try {
      const res = await api.post(`/friends/${action}`, { id });
      const relation = res.data?.relation;
      if (relation && relation !== RELATION_AFTER[action]) {
        // Server knew better (e.g. they had already requested you, so it's an instant match).
        patchResult(id, relation);
        loadLists(true);
      }
      if (action === "request" && relation === "friends") toast.success(SUCCESS.accept(nameOf(person)));
      else toast.success(SUCCESS[action](nameOf(person)));
    } catch (err) {
      setLists(prevLists);
      if (prevRelation) patchResult(id, prevRelation);
      toast.error(errorMessage(err, FAILURE[action]));
      loadLists(true);
    } finally {
      setBusyFor(id, false);
      // Let the sidebar's friend-request badge (AppShell) refresh right away.
      window.dispatchEvent(new Event("wee-friends-changed"));
    }
  };

  const openChat = (p) =>
    navigate("/chat", { state: { openUser: { clerkId: p.clerkId, username: p.username, profilePicture: p.profilePicture } } });

  /* ---------- derived ---------- */

  const sortedFriends = useMemo(
    () =>
      [...lists.friends].sort((a, b) => {
        const oa = online.has(String(a.clerkId)) ? 0 : 1;
        const ob = online.has(String(b.clerkId)) ? 0 : 1;
        return oa - ob || nameOf(a).localeCompare(nameOf(b));
      }),
    [lists.friends, online]
  );
  const onlineFriends = sortedFriends.filter((f) => online.has(String(f.clerkId)));

  const relationOf = (id) => {
    if (lists.friends.some((p) => p.clerkId === id)) return "friends";
    if (lists.outgoing.some((p) => p.clerkId === id)) return "requested";
    if (lists.incoming.some((p) => p.clerkId === id)) return "incoming";
    return "none";
  };

  const counts = {
    friends: lists.friends.length,
    requests: lists.incoming.length + lists.outgoing.length,
    discover: lists.suggestions.length,
  };

  /* ---------- renderers ---------- */

  const renderSearch = () => (
    <section className="fr-panel fr-results" aria-live="polite">
      <div className="fr-section-head">
        <h2 className="fr-section-title">
          <Search size={16} /> Results for “{query.trim()}”
        </h2>
        {searching && <span className="spinner" style={{ "--size": "18px" }} />}
      </div>
      {results === null ? (
        <RowSkeletons count={3} />
      ) : results.length === 0 ? (
        searching ? (
          <RowSkeletons count={3} />
        ) : (
          <EmptyState emoji="🔍" title="No one found" text="Try a different username, or check the Discover tab for people you might vibe with." />
        )
      ) : (
        <div className="fr-list">
          {results.map((u) => (
            <PersonRow key={u.clerkId} person={u}>
              <RelationActions
                person={u}
                relation={u.relation || "none"}
                busy={busy.has(u.clerkId)}
                onAct={act}
                onMessage={openChat}
              />
            </PersonRow>
          ))}
        </div>
      )}
    </section>
  );

  const renderFriends = () => {
    if (loading) return <CardSkeletons />;
    if (!lists.friends.length) {
      return (
        <div className="fr-panel">
          <EmptyState emoji="🫂" title="No friends yet" text="Discover people who laugh at the same memes as you.">
            <button className="btn btn-primary" onClick={() => setTab("discover")}>
              <Compass size={16} /> Discover people
            </button>
          </EmptyState>
        </div>
      );
    }
    return (
      <>
        {lists.incoming.length > 0 && (
          <button className="fr-banner" onClick={() => setTab("requests")}>
            <span className="fr-banner-avatars">
              {lists.incoming.slice(0, 3).map((p) => (
                <Avatar key={p.clerkId} name={nameOf(p)} src={p.profilePicture} size={28} />
              ))}
            </span>
            <span className="fr-banner-text">
              <strong>
                {lists.incoming.length} friend {lists.incoming.length === 1 ? "request" : "requests"}
              </strong>{" "}
              waiting for you
            </span>
            <span className="fr-banner-cta">Review</span>
          </button>
        )}

        {onlineFriends.length > 0 && (
          <section className="fr-stories-wrap">
            <h2 className="fr-section-title">
              <span className="fr-live-dot" /> Online now · {onlineFriends.length}
            </h2>
            <div className="fr-stories">
              {onlineFriends.map((f) => (
                <button key={f.clerkId} className="fr-story" onClick={() => openChat(f)} title={`Message ${nameOf(f)}`}>
                  <span className="fr-story-ring">
                    <span className="fr-story-inner">
                      <Avatar name={nameOf(f)} src={f.profilePicture} size={58} online />
                    </span>
                  </span>
                  <span className="fr-story-name">{nameOf(f)}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="fr-grid">
          {sortedFriends.map((f) => {
            const isOnline = online.has(String(f.clerkId));
            const match = matches[f.clerkId];
            return (
              <article key={f.clerkId} className={`fr-card ${isOnline ? "is-online" : ""}`}>
                <div className="fr-card-cover" />
                <div className="fr-menu-wrap">
                  <button
                    className="icon-btn icon-btn-sm fr-menu-btn"
                    aria-label="More options"
                    aria-expanded={menuFor === f.clerkId}
                    onClick={() => setMenuFor((m) => (m === f.clerkId ? null : f.clerkId))}
                  >
                    <MoreHorizontal size={18} />
                  </button>
                  {menuFor === f.clerkId && (
                    <div className="fr-menu" role="menu">
                      <Link to={profileLink(f)} className="fr-menu-item" role="menuitem">
                        <User size={15} /> View profile
                      </Link>
                      <button
                        className="fr-menu-item fr-menu-item--danger"
                        role="menuitem"
                        onClick={() => {
                          setMenuFor(null);
                          setConfirmRemove(f);
                        }}
                      >
                        <UserMinus size={15} /> Remove friend
                      </button>
                    </div>
                  )}
                </div>

                <Link to={profileLink(f)} className="fr-card-avatar" aria-label={`View ${nameOf(f)}'s profile`}>
                  <Avatar name={nameOf(f)} src={f.profilePicture} size={76} online={isOnline} />
                </Link>
                <Link to={profileLink(f)} className="fr-name fr-card-name">
                  {nameOf(f)}
                </Link>
                <span className={`fr-status ${isOnline ? "is-online" : ""}`}>{isOnline ? "Online" : "Offline"}</span>
                <p className="fr-card-bio">{f.bio || "No bio yet"}</p>
                {match && match.score != null && (
                  <span className="fr-match" title={match.label || "Humor match"}>
                    <Laugh size={13} /> {Math.round(match.score)}% humor match
                  </span>
                )}
                <div className="fr-card-actions">
                  <button className="btn btn-primary btn-sm" onClick={() => openChat(f)}>
                    <MessageCircle size={15} /> Message
                  </button>
                  <Link to={profileLink(f)} className="btn btn-secondary btn-sm">
                    Profile
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </>
    );
  };

  const renderRequests = () => {
    if (loading) {
      return (
        <div className="fr-panel">
          <RowSkeletons count={3} />
        </div>
      );
    }
    if (!lists.incoming.length && !lists.outgoing.length) {
      return (
        <div className="fr-panel">
          <EmptyState emoji="📭" title="No pending requests" text="When someone wants to be your friend, it'll show up here.">
            <button className="btn btn-secondary" onClick={() => setTab("discover")}>
              <Compass size={16} /> Find people
            </button>
          </EmptyState>
        </div>
      );
    }
    return (
      <div className="fr-stack">
        <section className="fr-panel">
          <div className="fr-section-head">
            <h2 className="fr-section-title">
              <Inbox size={16} /> Incoming <span className="fr-count">{lists.incoming.length}</span>
            </h2>
          </div>
          {lists.incoming.length ? (
            <div className="fr-list">
              {lists.incoming.map((p) => (
                <PersonRow key={p.clerkId} person={p}>
                  <div className="fr-actions">
                    <button className="btn btn-primary btn-sm" disabled={busy.has(p.clerkId)} onClick={() => act("accept", p)}>
                      <Check size={15} /> Accept
                    </button>
                    <button className="btn btn-secondary btn-sm" disabled={busy.has(p.clerkId)} onClick={() => act("decline", p)}>
                      Decline
                    </button>
                  </div>
                </PersonRow>
              ))}
            </div>
          ) : (
            <p className="fr-muted-line">No one is waiting on you. 🎈</p>
          )}
        </section>

        <section className="fr-panel">
          <div className="fr-section-head">
            <h2 className="fr-section-title">
              <Clock size={16} /> Sent <span className="fr-count">{lists.outgoing.length}</span>
            </h2>
          </div>
          {lists.outgoing.length ? (
            <div className="fr-list">
              {lists.outgoing.map((p) => (
                <PersonRow key={p.clerkId} person={p} meta={<span className="fr-pending">Pending</span>}>
                  <button className="btn btn-ghost btn-sm" disabled={busy.has(p.clerkId)} onClick={() => act("cancel", p)}>
                    <X size={15} /> Cancel
                  </button>
                </PersonRow>
              ))}
            </div>
          ) : (
            <p className="fr-muted-line">You haven't sent any requests.</p>
          )}
        </section>
      </div>
    );
  };

  const renderDiscover = () => {
    if (loading) return <CardSkeletons count={6} />;
    if (!lists.suggestions.length) {
      return (
        <div className="fr-panel">
          <EmptyState
            emoji="🧭"
            title="No suggestions right now"
            text="Like a few more memes and we'll find your taste twins. You can also search by username above."
          >
            <button className="btn btn-secondary" onClick={() => loadLists()}>
              <RefreshCw size={16} /> Refresh
            </button>
          </EmptyState>
        </div>
      );
    }
    return (
      <div className="fr-grid">
        {lists.suggestions.map((s) => (
          <article key={s.clerkId} className={`fr-card fr-sugg ${s.reason === "taste" ? "fr-sugg--taste" : ""}`}>
            <div className="fr-card-cover" />
            <Link to={profileLink(s)} className="fr-card-avatar" aria-label={`View ${nameOf(s)}'s profile`}>
              <Avatar name={nameOf(s)} src={s.profilePicture} size={76} online={online.has(String(s.clerkId))} />
            </Link>
            <Link to={profileLink(s)} className="fr-name fr-card-name">
              {nameOf(s)}
            </Link>
            <ReasonBadge suggestion={s} />
            <p className="fr-card-bio">{s.bio || "No bio yet"}</p>
            <div className="fr-card-actions">
              <RelationActions
                person={s}
                relation={relationOf(s.clerkId)}
                busy={busy.has(s.clerkId)}
                onAct={act}
                onMessage={openChat}
                block
              />
            </div>
          </article>
        ))}
      </div>
    );
  };

  const searchActive = query.trim().length > 0;

  return (
    <AppShell>
      <div className="page fr-page">
        <header className="fr-hero">
          <div className="fr-hero-text">
            <h1 className="page-title">
              <span className="gradient-text">Friends</span>
            </h1>
            <p className="page-subtitle">Your people, your meme crew. See who's online and find your taste twins.</p>
            {!loading && (
              <div className="fr-stats">
                <span className="fr-stat">
                  <Users size={14} /> {lists.friends.length} {lists.friends.length === 1 ? "friend" : "friends"}
                </span>
                <span className="fr-stat fr-stat--online">
                  <span className="fr-live-dot" /> {onlineFriends.length} online
                </span>
                {lists.incoming.length > 0 && (
                  <button className="fr-stat fr-stat--alert" onClick={() => setTab("requests")}>
                    <Inbox size={14} /> {lists.incoming.length} new
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="input-with-icon fr-search">
            <Search size={17} />
            <input
              className="input"
              type="search"
              placeholder="Find people by username"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Find people by username"
            />
            {query && (
              <button className="icon-btn icon-btn-sm fr-search-clear" onClick={() => setQuery("")} aria-label="Clear search">
                <X size={16} />
              </button>
            )}
          </div>
        </header>

        {searchActive ? (
          renderSearch()
        ) : (
          <>
            <div className="fr-tabs-bar">
              <div className="tabs fr-tabs" role="tablist">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    role="tab"
                    aria-selected={tab === t.id}
                    className={`tab ${tab === t.id ? "is-active" : ""}`}
                    onClick={() => setTab(t.id)}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                    {t.id === "requests" && lists.incoming.length > 0 ? (
                      <span className="fr-tab-badge">{lists.incoming.length}</span>
                    ) : (
                      t.id !== "discover" && !loading && <span className="fr-tab-count">{counts[t.id]}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {loadError && !loading ? (
              <div className="fr-panel">
                <EmptyState emoji="😵" title="Couldn't load your friends" text="Check your connection and try again.">
                  <button className="btn btn-primary" onClick={() => loadLists()}>
                    <RefreshCw size={16} /> Retry
                  </button>
                </EmptyState>
              </div>
            ) : (
              <div className="fr-tab-body" key={tab}>
                {tab === "friends" && renderFriends()}
                {tab === "requests" && renderRequests()}
                {tab === "discover" && renderDiscover()}
              </div>
            )}
          </>
        )}
      </div>

      {confirmRemove && (
        <Modal title="Remove friend?" icon={<UserMinus size={19} />} onClose={() => setConfirmRemove(null)} width={420}>
          <div className="modal-body fr-confirm">
            <div className="fr-confirm-person">
              <Avatar name={nameOf(confirmRemove)} src={confirmRemove.profilePicture} size={52} />
              <p>
                Remove <strong>{nameOf(confirmRemove)}</strong> from your friends? You can always send a new request later.
              </p>
            </div>
            <div className="fr-confirm-actions">
              <button className="btn btn-secondary" onClick={() => setConfirmRemove(null)}>
                Keep
              </button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  const p = confirmRemove;
                  setConfirmRemove(null);
                  act("remove", p);
                }}
              >
                <UserMinus size={16} /> Remove
              </button>
            </div>
          </div>
        </Modal>
      )}
    </AppShell>
  );
}
