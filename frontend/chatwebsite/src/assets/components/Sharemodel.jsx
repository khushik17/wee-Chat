import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Search, Send, Check, UserPlus } from "lucide-react";
import { useApi } from "../../lib/useApi";
import { sendMeme } from "../../lib/sendMeme";
import { toast, errorMessage } from "../../lib/toast";
import { Avatar, Modal, EmptyState } from "./ui";

// Send a meme to a friend (friends only): recent chats first, then the rest; search filters the list.
export default function ShareModal({ meme, onClose }) {
  const api = useApi();
  const [friends, setFriends] = useState(null); // null = loading
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState({}); // clerkId -> "sending" | "sent"

  // Memes can only be sent to friends: recent chats with friends first, then everyone else you're friends with.
  useEffect(() => {
    let alive = true;
    Promise.all([api.get("/friends"), api.get("/recent-chats").catch(() => ({ data: { recent: [] } }))])
      .then(([f, r]) => {
        if (!alive) return;
        const list = f.data.friends || [];
        const byId = new Map(list.map((p) => [p.clerkId, p]));
        const recentFriends = (r.data.recent || []).filter((c) => byId.has(c.userId)).map((c) => ({ ...byId.get(c.userId), streak: c.streak }));
        const recentIds = new Set(recentFriends.map((p) => p.clerkId));
        setFriends([...recentFriends, ...list.filter((p) => !recentIds.has(p.clerkId))]);
      })
      .catch(() => alive && setFriends([]));
    return () => {
      alive = false;
    };
  }, [api]);

  const q = query.trim().toLowerCase();
  const people = (friends || []).filter((p) => !q || String(p.username || "").toLowerCase().includes(q));
  const searching = friends === null;

  const send = async (person) => {
    const id = person.clerkId || person.userId;
    if (!id || status[id]) return;
    setStatus((s) => ({ ...s, [id]: "sending" }));
    try {
      await sendMeme(api, id, meme);
      setStatus((s) => ({ ...s, [id]: "sent" }));
      toast.success(`Sent to ${person.username} 🚀`);
    } catch (err) {
      setStatus((s) => ({ ...s, [id]: undefined }));
      toast.error(errorMessage(err, "Couldn't send the meme."));
    }
  };

  return (
    <Modal title="Send meme" icon={<Send size={18} className="faint" />} onClose={onClose} width={480}>
      <div className="modal-body share-body">
        <div className="share-preview">
          <img src={meme.imageUrl} alt="" />
          <p>{meme.title}</p>
        </div>

        <div className="input-with-icon">
          <Search size={17} />
          <input
            className="input"
            placeholder="Search friends by username…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </div>

        <p className="share-section-label">{query.trim() ? "Results" : "Your friends"}</p>

        <div className="share-list">
          {searching && <div className="share-loading"><span className="spinner" /></div>}
          {!searching && people.length === 0 && (
            query.trim() ? (
              <EmptyState emoji="🔍" title="No friend with that name" text="You can only send memes to friends. Add them first from the Friends page." />
            ) : (
              <EmptyState emoji="👋" title="No friends yet" text="Memes can only be sent to friends. Send a request and once they accept, share away!">
                <Link to="/friends" className="btn btn-primary btn-sm" onClick={onClose}>
                  <UserPlus size={15} /> Find friends
                </Link>
              </EmptyState>
            )
          )}
          {!searching &&
            people.map((p) => {
              const id = p.clerkId || p.userId;
              const st = status[id];
              return (
                <div key={id} className="share-person">
                  <Avatar name={p.username} src={p.profilePicture} size={40} />
                  <div className="share-person-info">
                    <strong>{p.username}</strong>
                    {p.streak > 0 && <span className="badge badge-streak">🔥 {p.streak}</span>}
                  </div>
                  <button
                    className={`btn btn-sm ${st === "sent" ? "btn-secondary" : "btn-primary"}`}
                    onClick={() => send(p)}
                    disabled={!!st}
                  >
                    {st === "sent" ? <><Check size={15} /> Sent</> : st === "sending" ? "Sending…" : "Send"}
                  </button>
                </div>
              );
            })}
        </div>
      </div>
    </Modal>
  );
}
