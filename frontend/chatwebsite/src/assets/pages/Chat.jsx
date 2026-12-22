import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Search, Bot, MessageCircle, Wand2, Sparkles, Flame, UserPlus, UserCheck, Clock } from "lucide-react";
import AppShell from "../components/AppShell";
import ChatUser from "./Chatuser";
import Chatbot from "./Chatbot";
import { Avatar, EmptyState } from "../components/ui";
import socket from "../../socket";
import { useApi } from "../../lib/useApi";
import { shortAgo } from "../../lib/format";
import { toast, errorMessage } from "../../lib/toast";
import "../../styles/chat.css";

const ACTIVE_KEY = "wee-active-chat";

function loadActive() {
  try {
    return JSON.parse(localStorage.getItem(ACTIVE_KEY)) || null;
  } catch {
    return null;
  }
}

export default function ChatPage() {
  const api = useApi();
  const location = useLocation();
  const navigate = useNavigate();
  const isBotRoute = location.pathname === "/chat/bot";

  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [online, setOnline] = useState([]);
  const [active, setActive] = useState(() => {
    const incoming = location.state?.openUser;
    if (incoming?.clerkId) {
      return { type: "user", user: { userId: incoming.clerkId, username: incoming.username, profilePicture: incoming.profilePicture } };
    }
    if (isBotRoute) return { type: "ai" };
    // On phones the open conversation covers the whole screen, so tapping "Chats" must land on the
    // list of friends' chats, not on whatever was open last (often the AI chat). Desktop shows both.
    return window.matchMedia("(min-width: 900px)").matches ? loadActive() : null;
  });

  // "Message" buttons elsewhere (profile, friends, stories) navigate here with state.openUser.
  useEffect(() => {
    const incoming = location.state?.openUser;
    if (!incoming?.clerkId) return;
    setActive({ type: "user", user: { userId: incoming.clerkId, username: incoming.username, profilePicture: incoming.profilePicture } });
    navigate(location.pathname, { replace: true, state: null }); // don't reopen on refresh/back
  }, [location.state, location.pathname, navigate]);

  // Sidebar "AI Buddy" link → open the AI conversation.
  useEffect(() => {
    if (isBotRoute) setActive({ type: "ai" });
  }, [isBotRoute]);

  useEffect(() => {
    if (active) localStorage.setItem(ACTIVE_KEY, JSON.stringify(active));
    else localStorage.removeItem(ACTIVE_KEY);
  }, [active]);

  const fetchRecent = useCallback(async () => {
    try {
      const res = await api.get("/recent-chats");
      setRecent(res.data.recent || []);
    } catch (err) {
      console.error("Failed to fetch recent chats", err);
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    fetchRecent();
  }, [fetchRecent]);

  // Online presence
  useEffect(() => {
    const onOnline = (ids) => setOnline(Array.isArray(ids) ? ids : []);
    socket.on("online_users", onOnline);
    socket.emit("get_online_users");
    return () => socket.off("online_users", onOnline);
  }, []);

  // Keep the list live: bump the conversation to the top with the new preview.
  const bump = useCallback(
    (friendId, preview, at = new Date()) => {
      setRecent((prev) => {
        const idx = prev.findIndex((c) => c.userId === friendId);
        if (idx === -1) {
          fetchRecent();
          return prev;
        }
        const item = { ...prev[idx], messages: [{ content: preview, timeStamp: at }], lastAt: at };
        return [item, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
      });
    },
    [fetchRecent]
  );

  useEffect(() => {
    const onMessage = (d) => d?.senderId && bump(d.senderId, d.content, d.timeStamp);
    const onMeme = (d) => d?.senderId && bump(d.senderId, "📷 Sent a meme", d.timeStamp);
    socket.on("receive_message", onMessage);
    socket.on("receive_meme", onMeme);
    return () => {
      socket.off("receive_message", onMessage);
      socket.off("receive_meme", onMeme);
    };
  }, [bump]);

  // User search
  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/chat-search", { params: { q: query.trim() } });
        setResults(res.data.users || []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [query, api]);

  const openUser = (u) => {
    const friend = { userId: u.clerkId || u.userId, username: u.username, profilePicture: u.profilePicture };
    setActive({ type: "user", user: friend });
    setQuery("");
    if (isBotRoute) navigate("/chat", { replace: true });
  };

  // Chatting needs a friendship: search results show Add / Requested / Accept until then.
  const friendAction = async (u, action) => {
    try {
      const res = await api.post(`/friends/${action}`, { id: u.clerkId });
      const relation = res.data?.relation || (action === "request" ? "requested" : "none");
      setResults((list) => list.map((x) => (x.clerkId === u.clerkId ? { ...x, relation } : x)));
      toast.success(
        relation === "friends" ? `You and ${u.username} are friends now 🎉 Say hi!` : action === "request" ? `Friend request sent to ${u.username} 👋` : "Request cancelled"
      );
      window.dispatchEvent(new Event("wee-friends-changed"));
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't update the request."));
    }
  };

  const openAI = () => {
    setActive({ type: "ai" });
    if (!isBotRoute) navigate("/chat/bot", { replace: true });
  };

  const closeActive = () => {
    setActive(null);
    if (isBotRoute) navigate("/chat", { replace: true });
  };

  const activeFriendId = active?.type === "user" ? active.user.userId : null;
  const activeRecent = useMemo(() => recent.find((c) => c.userId === activeFriendId), [recent, activeFriendId]);
  const onlineSet = useMemo(() => new Set(online), [online]);

  return (
    <AppShell fill>
      <div className={`chat-layout ${active ? "has-active" : ""}`}>
        {/* ---------- Conversation list ---------- */}
        <aside className="chat-list-pane">
          <div className="chat-list-header">
            <h1 className="page-title">Chats</h1>
            <div className="input-with-icon">
              <Search size={17} />
              <input
                className="input"
                placeholder="Search people by username…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>

          <div className="chat-list scroll-y">
            {query.trim() ? (
              <>
                <p className="chat-list-label">Search results</p>
                {searching ? (
                  <div className="chat-list-loading"><span className="spinner" /></div>
                ) : results.length === 0 ? (
                  <EmptyState emoji="🔍" title="No one found" text="Usernames are case-insensitive. Try part of the name." />
                ) : (
                  results.map((u) =>
                    u.relation === "friends" ? (
                      <button key={u.clerkId} className="chat-row" onClick={() => openUser(u)}>
                        <Avatar name={u.username} src={u.profilePicture} size={46} online={onlineSet.has(u.clerkId)} />
                        <div className="chat-row-main">
                          <div className="chat-row-top"><strong>{u.username}</strong></div>
                          <span className="chat-row-preview">Friends · tap to chat</span>
                        </div>
                      </button>
                    ) : (
                      <div key={u.clerkId} className="chat-row chat-row-locked">
                        <Link to={`/u/${u.clerkId}`} className="chat-row-link" aria-label={`View ${u.username}'s profile`}>
                          <Avatar name={u.username} src={u.profilePicture} size={46} />
                        </Link>
                        <div className="chat-row-main">
                          <div className="chat-row-top"><strong>{u.username}</strong></div>
                          <span className="chat-row-preview">
                            {u.relation === "requested"
                              ? "Request sent · chat unlocks when they accept"
                              : u.relation === "incoming"
                                ? "Wants to be friends"
                                : "Add as a friend to chat & share memes"}
                          </span>
                        </div>
                        {u.relation === "requested" ? (
                          <button className="btn btn-secondary btn-sm" onClick={() => friendAction(u, "cancel")} title="Cancel request">
                            <Clock size={14} /> Requested
                          </button>
                        ) : u.relation === "incoming" ? (
                          <button className="btn btn-primary btn-sm" onClick={() => friendAction(u, "accept")}>
                            <UserCheck size={14} /> Accept
                          </button>
                        ) : (
                          <button className="btn btn-primary btn-sm" onClick={() => friendAction(u, "request")}>
                            <UserPlus size={14} /> Add
                          </button>
                        )}
                      </div>
                    )
                  )
                )}
              </>
            ) : (
              <>
                <button className={`chat-row chat-row-ai ${active?.type === "ai" ? "is-active" : ""}`} onClick={openAI}>
                  <span className="avatar ai-avatar" style={{ "--size": "46px" }}><Bot size={22} /></span>
                  <div className="chat-row-main">
                    <div className="chat-row-top">
                      <strong>Wee AI</strong>
                      <span className="badge badge-ai"><Sparkles size={10} /> AI</span>
                    </div>
                    <span className="chat-row-preview">Captions, comebacks, answers. Ask anything</span>
                  </div>
                </button>

                <p className="chat-list-label">Recent</p>

                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="chat-row chat-row-skeleton">
                      <div className="skeleton" style={{ width: 46, height: 46, borderRadius: "50%" }} />
                      <div className="chat-row-main">
                        <div className="skeleton" style={{ height: 12, width: "50%" }} />
                        <div className="skeleton" style={{ height: 10, width: "80%", marginTop: 8 }} />
                      </div>
                    </div>
                  ))
                ) : recent.length === 0 ? (
                  <EmptyState emoji="👋" title="No chats yet" text="Search a username above, or share a meme from the feed to start one." />
                ) : (
                  recent.map((c) => {
                    const last = c.messages?.[c.messages.length - 1];
                    return (
                      <button
                        key={c.userId}
                        className={`chat-row ${activeFriendId === c.userId ? "is-active" : ""}`}
                        onClick={() => openUser(c)}
                      >
                        <Avatar name={c.username} src={c.profilePicture} size={46} online={onlineSet.has(c.userId)} />
                        <div className="chat-row-main">
                          <div className="chat-row-top">
                            <strong>{c.username}</strong>
                            {c.streak > 0 && (
                              <span className="badge badge-streak" title={`${c.streak}-day streak: you have both messaged ${c.streak} days in a row`}>
                                <Flame size={11} /> {c.streak}d
                              </span>
                            )}
                            <span className="chat-row-time">{shortAgo(last?.timeStamp || c.lastAt)}</span>
                          </div>
                          <span className="chat-row-preview">{last?.content || "Say hi 👋"}</span>
                        </div>
                      </button>
                    );
                  })
                )}
              </>
            )}
          </div>
        </aside>

        {/* ---------- Active conversation ---------- */}
        <section className="chat-main-pane">
          {active?.type === "ai" ? (
            <Chatbot onBack={closeActive} />
          ) : active?.type === "user" ? (
            <ChatUser
              key={active.user.userId}
              friend={active.user}
              online={onlineSet.has(active.user.userId)}
              initialStreak={activeRecent?.streak || 0}
              onBack={closeActive}
              onActivity={bump}
            />
          ) : (
            <div className="chat-welcome">
              <div className="chat-welcome-orb"><MessageCircle size={30} /></div>
              <h2>Pick a conversation</h2>
              <p className="muted">Chat with friends in real time, keep your 🔥 streaks alive, or ask Wee AI anything.</p>
              <div className="chat-welcome-tips">
                <div><Wand2 size={16} /> Use <strong>Meme Genie</strong> in any chat to find the perfect reply meme</div>
                <div><Flame size={16} /> Message each other daily to build a <strong>streak</strong></div>
                <div><Sparkles size={16} /> Check your <strong>Humor Match</strong> with every friend</div>
              </div>
              <button className="btn btn-primary" onClick={openAI}><Bot size={16} /> Talk to Wee AI</button>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
