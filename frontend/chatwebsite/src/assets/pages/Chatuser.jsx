import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useUser } from "@clerk/clerk-react";
import { Link } from "react-router-dom";
import { ArrowLeft, Send, Wand2, Flame, HeartHandshake } from "lucide-react";
import socket, { emitWithAck } from "../../socket";
import { useApi } from "../../lib/useApi";
import { sendMeme } from "../../lib/sendMeme";
import { toast, errorMessage } from "../../lib/toast";
import { formatTime } from "../../lib/format";
import { Avatar, EmptyState } from "../components/ui";
import GenieModal from "../components/GenieModal";
import HumorMatchModal from "../components/HumorMatchModal";

const dayLabel = (d) => {
  const date = new Date(d);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" });
};

// One-on-one conversation with a friend.
export default function ChatUser({ friend, online, initialStreak = 0, onBack, onActivity }) {
  const api = useApi();
  const { user } = useUser();
  const me = user?.id;

  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [streak, setStreak] = useState(initialStreak);
  const [match, setMatch] = useState(null);
  const [showMatch, setShowMatch] = useState(false);
  const [showGenie, setShowGenie] = useState(false);
  const [relation, setRelation] = useState(null); // null = checking; only "friends" can send
  const [relBusy, setRelBusy] = useState(false);

  const endRef = useRef(null);
  const inputRef = useRef(null);
  const typingTimer = useRef(null);
  const lastTypingSent = useRef(0);

  // History + streak
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .get("/getmessages", { params: { with: friend.userId } })
      .then((res) => {
        if (cancelled) return;
        setMessages(res.data.messages || []);
        if (typeof res.data.streak === "number") setStreak(res.data.streak);
      })
      .catch((err) => !cancelled && toast.error(errorMessage(err, "Couldn't load messages.")))
      .finally(() => !cancelled && setLoading(false));
    inputRef.current?.focus();
    return () => {
      cancelled = true;
    };
  }, [api, friend.userId]);

  // Friendship gate: messages and memes only flow between friends.
  useEffect(() => {
    let cancelled = false;
    setRelation(null);
    api
      .get(`/users/${friend.userId}`)
      .then((res) => !cancelled && setRelation(res.data?.relation || "none"))
      .catch(() => !cancelled && setRelation("friends")); // don't lock the UI on a network blip; the server still checks
    const onFriendEvent = (evt) => {
      if (evt?.user?.clerkId !== friend.userId) return;
      setRelation(evt.type === "accepted" ? "friends" : "incoming");
      if (evt.type === "accepted") toast.success(`${friend.username} accepted, you can chat now 🎉`);
    };
    socket.on("friend_event", onFriendEvent);
    return () => {
      cancelled = true;
      socket.off("friend_event", onFriendEvent);
    };
  }, [api, friend.userId, friend.username]);

  const relationAction = async (action) => {
    setRelBusy(true);
    try {
      const res = await api.post(`/friends/${action}`, { id: friend.userId });
      setRelation(res.data?.relation || "none");
      window.dispatchEvent(new Event("wee-friends-changed"));
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't update the request."));
    } finally {
      setRelBusy(false);
    }
  };

  // Humor match
  useEffect(() => {
    let cancelled = false;
    api
      .get("/humor-match", { params: { with: friend.userId } })
      .then((res) => !cancelled && setMatch(res.data))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [api, friend.userId]);

  // Live events for this conversation only
  useEffect(() => {
    const onMessage = (d) => {
      if (d?.senderId !== friend.userId) return;
      setTyping(false);
      setMessages((prev) => [...prev, { sender: d.senderId, text: d.content, type: "text", timeStamp: d.timeStamp }]);
    };
    const onMeme = (d) => {
      if (d?.senderId !== friend.userId) return;
      setMessages((prev) => [...prev, { sender: d.senderId, meme: d.meme, type: "meme", timeStamp: d.timeStamp }]);
    };
    const onTyping = (d) => {
      if (d?.senderId !== friend.userId) return;
      setTyping(true);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 3000);
    };
    socket.on("receive_message", onMessage);
    socket.on("receive_meme", onMeme);
    socket.on("typing", onTyping);
    return () => {
      clearTimeout(typingTimer.current);
      socket.off("receive_message", onMessage);
      socket.off("receive_meme", onMeme);
      socket.off("typing", onTyping);
    };
  }, [friend.userId]);

  useLayoutEffect(() => {
    endRef.current?.scrollIntoView({ behavior: loading ? "auto" : "smooth", block: "end" });
  }, [messages.length, typing, loading]);

  const autosize = () => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  };

  // Optimistic: show the message at once, then confirm with the server's ack. If it wasn't
  // stored (offline, error), remove it again and put the text back so nothing is silently lost.
  const sendText = async () => {
    const content = text.trim();
    if (!content || !me) return;
    const now = new Date();
    const localId = `local-${now.getTime()}`;
    setMessages((prev) => [...prev, { localId, sender: me, text: content, type: "text", timeStamp: now }]);
    setText("");
    requestAnimationFrame(autosize);
    try {
      await emitWithAck("send_message", { receiverId: friend.userId, message: content });
      onActivity?.(friend.userId, content, now);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.localId !== localId));
      setText((cur) => cur || content);
      requestAnimationFrame(autosize);
      toast.error(errorMessage(err, "Message not sent."));
    }
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendText();
    }
  };

  // "typing…" for the other person, throttled to one event every 1.5s. Sent from onChange (not
  // keydown) so it also works with mobile keyboards, paste and dictation.
  const signalTyping = () => {
    if (Date.now() - lastTypingSent.current > 1500) {
      lastTypingSent.current = Date.now();
      socket.emit("typing", { receiverId: friend.userId });
    }
  };

  const sendGenieMeme = async (meme) => {
    setShowGenie(false);
    try {
      await sendMeme(api, friend.userId, meme);
      const now = new Date();
      setMessages((prev) => [...prev, { sender: me, meme, type: "meme", timeStamp: now }]);
      onActivity?.(friend.userId, "📷 Sent a meme", now);
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't send the meme."));
    }
  };

  const status = typing ? "typing…" : online ? "Active now" : "Offline";

  return (
    <div className="convo">
      <header className="convo-header glass">
        <button className="icon-btn convo-back" onClick={onBack} aria-label="Back">
          <ArrowLeft size={20} />
        </button>
        <Link to={`/u/${friend.userId}`} className="convo-profile-link" title={`View ${friend.username}'s profile`}>
          <Avatar name={friend.username} src={friend.profilePicture} size={42} online={online} />
          <div className="convo-title">
            <strong>{friend.username}</strong>
            <span className={typing ? "is-typing" : online ? "is-online" : ""}>{status}</span>
          </div>
        </Link>
        <div className="convo-header-actions">
          <button
            type="button"
            className="badge badge-streak convo-streak"
            title="What's a streak?"
            onClick={() =>
              toast(
                streak > 0
                  ? `🔥 ${streak}-day streak: you and ${friend.username} have both sent something ${streak} day${streak === 1 ? "" : "s"} in a row. Both of you send a message or meme today to keep it alive!`
                  : `No streak yet. When you and ${friend.username} both send a message or meme on the same day, a 🔥 streak starts and grows every day you both keep it up.`,
                "info",
                { duration: 7000 }
              )
            }
          >
            <Flame size={13} /> {streak > 0 ? `${streak}-day streak` : "Start a streak"}
          </button>
          <button className="match-pill" onClick={() => setShowMatch(true)} title="Humor Match">
            <HeartHandshake size={15} />
            {match?.score != null ? `${match.score}% match` : "Humor Match"}
          </button>
        </div>
      </header>

      <div className="convo-messages scroll-y">
        {loading ? (
          <div className="convo-loading"><span className="spinner" /></div>
        ) : messages.length === 0 ? (
          <EmptyState emoji="👋" title={`Say hi to ${friend.username}`} text="Send a message, or tap the ✨ wand to send the perfect meme.">
            <button className="btn btn-secondary" onClick={() => setShowGenie(true)}><Wand2 size={16} /> Open Meme Genie</button>
          </EmptyState>
        ) : (
          messages.map((m, i) => {
            const mine = m.sender === me;
            const prev = messages[i - 1];
            const newDay = !prev || new Date(prev.timeStamp).toDateString() !== new Date(m.timeStamp).toDateString();
            const grouped = !newDay && prev && prev.sender === m.sender;
            return (
              <React.Fragment key={i}>
                {newDay && <div className="day-sep"><span>{dayLabel(m.timeStamp)}</span></div>}
                <div className={`msg-row ${mine ? "mine" : "theirs"} ${grouped ? "grouped" : ""}`}>
                  {m.type === "meme" && m.meme ? (
                    <div className="msg-meme">
                      <img src={m.meme.imageUrl || m.meme.imageurl} alt={m.meme.title || "Meme"} loading="lazy" />
                      {m.meme.title && <p>{m.meme.title}</p>}
                      <span className="msg-time">{formatTime(m.timeStamp)}</span>
                    </div>
                  ) : (
                    <div className="msg-bubble">
                      <span className="msg-text">{m.text}</span>
                      <span className="msg-time">{formatTime(m.timeStamp)}</span>
                    </div>
                  )}
                </div>
              </React.Fragment>
            );
          })
        )}

        {typing && (
          <div className="msg-row theirs">
            <div className="msg-bubble msg-typing"><span className="typing-dots"><span /><span /><span /></span></div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {relation && relation !== "friends" ? (
        <div className="composer composer-locked" role="note">
          <span className="composer-lock-text">
            🔒{" "}
            {relation === "requested"
              ? `Request sent. You can chat with ${friend.username} once they accept.`
              : relation === "incoming"
                ? `${friend.username} wants to be friends. Accept to start chatting.`
                : `Only friends can chat and share memes. Add ${friend.username} first.`}
          </span>
          {relation === "requested" ? (
            <button className="btn btn-secondary btn-sm" disabled={relBusy} onClick={() => relationAction("cancel")}>
              Cancel request
            </button>
          ) : relation === "incoming" ? (
            <button className="btn btn-primary btn-sm" disabled={relBusy} onClick={() => relationAction("accept")}>
              Accept
            </button>
          ) : (
            <button className="btn btn-primary btn-sm" disabled={relBusy} onClick={() => relationAction("request")}>
              Add friend
            </button>
          )}
        </div>
      ) : (
        <div className="composer">
          <button className="icon-btn composer-genie" onClick={() => setShowGenie(true)} title="Meme Genie: find a meme for the moment">
            <Wand2 size={20} />
          </button>
          <textarea
            ref={inputRef}
            className="input composer-input"
            rows={1}
            placeholder={`Message ${friend.username}…`}
            value={text}
            maxLength={1000}
            onChange={(e) => {
              setText(e.target.value);
              autosize();
              if (e.target.value.trim()) signalTyping();
            }}
            onKeyDown={onKeyDown}
          />
          <button className="btn btn-primary composer-send" onClick={sendText} disabled={!text.trim()} aria-label="Send">
            <Send size={18} />
          </button>
        </div>
      )}

      {showGenie && (
        <GenieModal
          onClose={() => setShowGenie(false)}
          onPick={sendGenieMeme}
          pickLabel={`Send`}
          subtitle={`Describe the moment and the genie finds a meme to send ${friend.username}.`}
        />
      )}
      {showMatch && (
        <HumorMatchModal
          friend={friend}
          match={match}
          me={{ name: user?.username || user?.fullName || "You", image: user?.imageUrl }}
          onClose={() => setShowMatch(false)}
        />
      )}
    </div>
  );
}
