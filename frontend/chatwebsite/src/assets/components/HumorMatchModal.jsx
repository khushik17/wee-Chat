import React from "react";
import { HeartHandshake } from "lucide-react";
import { Modal, EmptyState, Avatar } from "./ui";

// Feature: Humor Match. Score ring + the memes you both liked.
export default function HumorMatchModal({ friend, match, me, onClose }) {
  const score = match?.score;
  const deg = Math.round(((score ?? 0) / 100) * 360);

  return (
    <Modal title="Humor Match" icon={<HeartHandshake size={18} style={{ color: "var(--pink)" }} />} onClose={onClose} width={520}>
      <div className="modal-body match-body">
        <div className="match-people">
          <Avatar name={me.name} src={me.image} size={52} />
          <div className="match-ring" style={{ "--deg": `${deg}deg` }}>
            <div className="match-ring-inner">
              {score == null ? <span className="match-lock">🔒</span> : <><strong>{score}</strong><span>%</span></>}
            </div>
          </div>
          <Avatar name={friend.username} src={friend.profilePicture} size={52} />
        </div>

        <p className="match-label">{match?.label || "Calculating…"}</p>
        <p className="muted match-sub">
          Based on the memes you've each liked: you {match?.myLikes ?? 0} · {friend.username} {match?.theirLikes ?? 0} ·{" "}
          {match?.sharedCount ?? 0} in common
        </p>

        {match?.shared?.length > 0 ? (
          <>
            <p className="share-section-label">You both laughed at</p>
            <div className="match-grid">
              {match.shared.map((m) => (
                <img key={m._id} src={m.imageUrl} alt={m.title} title={m.title} loading="lazy" />
              ))}
            </div>
          </>
        ) : (
          <EmptyState
            emoji="🤝"
            text={score == null ? "Both of you need to like at least 3 memes to unlock your match." : "No memes in common yet. Send each other some!"}
          />
        )}
      </div>
    </Modal>
  );
}
