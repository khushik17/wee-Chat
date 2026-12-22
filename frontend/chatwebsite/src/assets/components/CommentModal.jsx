import React, { useEffect, useRef, useState } from "react";
import { useUser } from "@clerk/clerk-react";
import { MessageCircle, Send } from "lucide-react";
import { useApi } from "../../lib/useApi";
import { toast, errorMessage } from "../../lib/toast";
import { shortAgo } from "../../lib/format";
import { Avatar, Modal, EmptyState } from "./ui";

export default function CommentModal({ meme, onClose, onUpdated }) {
  const api = useApi();
  const { user } = useUser();
  const [comments, setComments] = useState(meme.comments || []);
  const [text, setText] = useState("");
  const [posting, setPosting] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => inputRef.current?.focus(), []);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [comments.length]);

  const post = async (e) => {
    e?.preventDefault();
    if (!text.trim() || posting) return;
    setPosting(true);
    try {
      const res = await api.post("/comment", { id: meme._id, text: text.trim() });
      const updated = res.data.meme?.comments || [];
      setComments(updated);
      onUpdated?.(updated);
      setText("");
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't post your comment."));
    } finally {
      setPosting(false);
    }
  };

  return (
    <Modal title="Comments" icon={<MessageCircle size={18} className="faint" />} onClose={onClose} width={880} className="comment-modal">
      <div className="comment-layout">
        <div className="comment-media">
          <img src={meme.imageUrl} alt={meme.title || "Meme"} />
        </div>

        <div className="comment-panel">
          {meme.title && <p className="comment-meme-title">{meme.title}</p>}

          <div className="comment-list scroll-y" ref={listRef}>
            {comments.length === 0 ? (
              <EmptyState emoji="💬" title="No comments yet" text="Be the first to drop a take." />
            ) : (
              comments.map((c, i) => {
                const mine = c.user === user?.id;
                return (
                  <div key={c._id || i} className="comment-item">
                    <Avatar name={c.username || "User"} size={32} />
                    <div className="comment-bubble">
                      <div className="comment-meta">
                        <strong>{mine ? "You" : c.username || "User"}</strong>
                        {c.createdAt && <span className="faint">{shortAgo(c.createdAt)}</span>}
                      </div>
                      <p>{c.text}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form className="comment-form" onSubmit={post}>
            <input
              ref={inputRef}
              className="input"
              placeholder="Add a comment…"
              value={text}
              maxLength={500}
              onChange={(e) => setText(e.target.value)}
              disabled={posting}
            />
            <button className="btn btn-primary" disabled={!text.trim() || posting}>
              {posting ? <span className="spinner" style={{ "--size": "16px" }} /> : <Send size={16} />}
            </button>
          </form>
        </div>
      </div>
    </Modal>
  );
}
