import React, { useState } from "react";
import { Wand2, Sparkles } from "lucide-react";
import { useApi } from "../../lib/useApi";
import { errorMessage } from "../../lib/toast";
import { Modal, EmptyState } from "./ui";

const VIBES = ["Monday mood", "Exam stress", "Friday night plans", "When the code finally works", "Gym motivation", "Group project partners"];

// Feature: Meme Genie. Describe a vibe and the AI picks matching memes from the feed.
export default function GenieModal({ onClose, onPick, pickLabel = "Send", subtitle }) {
  const api = useApi();
  const [vibe, setVibe] = useState("");
  const [state, setState] = useState({ loading: false, memes: null, line: "", error: "" });

  const ask = async (value) => {
    const v = (value ?? vibe).trim();
    if (!v || state.loading) return;
    setVibe(v);
    setState({ loading: true, memes: null, line: "", error: "" });
    try {
      const res = await api.post("/memes/genie", { vibe: v });
      setState({ loading: false, memes: res.data.memes || [], line: res.data.line || "", error: "" });
    } catch (err) {
      setState({ loading: false, memes: null, line: "", error: errorMessage(err, "The genie couldn't help this time.") });
    }
  };

  return (
    <Modal title="Meme Genie" icon={<Wand2 size={18} style={{ color: "var(--violet)" }} />} onClose={onClose} width={640}>
      <div className="modal-body genie-body">
        <p className="muted genie-intro">
          {subtitle || "Describe a mood, a moment or a reaction. The genie digs through the feed for the perfect meme."}
        </p>

        <form
          className="genie-form"
          onSubmit={(e) => {
            e.preventDefault();
            ask();
          }}
        >
          <input
            className="input"
            placeholder='e.g. "when the group chat goes silent"'
            value={vibe}
            maxLength={120}
            onChange={(e) => setVibe(e.target.value)}
            autoFocus
          />
          <button className="btn btn-primary" disabled={!vibe.trim() || state.loading}>
            <Sparkles size={16} /> Find
          </button>
        </form>

        <div className="genie-vibes">
          {VIBES.map((v) => (
            <button key={v} className="chip" onClick={() => ask(v)} disabled={state.loading}>
              {v}
            </button>
          ))}
        </div>

        {state.loading && (
          <div className="genie-loading">
            <div className="genie-orb"><Wand2 size={22} /></div>
            <p className="muted">Summoning memes for “{vibe}”…</p>
          </div>
        )}

        {state.error && <p className="genie-error">{state.error}</p>}

        {state.memes && (
          <>
            {state.line && <p className="genie-line">🧞 {state.line}</p>}
            {state.memes.length === 0 ? (
              <EmptyState emoji="🫙" title="Nothing fits that vibe yet" text="Try describing it differently, or refresh the feed for new memes." />
            ) : (
              <div className="genie-grid">
                {state.memes.map((m) => (
                  <div key={m._id} className="genie-item">
                    <img src={m.imageUrl} alt={m.title} loading="lazy" />
                    <div className="genie-item-footer">
                      <span title={m.title}>{m.title}</span>
                      <button className="btn btn-primary btn-sm" onClick={() => onPick(m)}>
                        {pickLabel}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
