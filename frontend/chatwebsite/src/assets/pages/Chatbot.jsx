import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useUser } from "@clerk/clerk-react";
import { ArrowLeft, Bot, Send, Trash2, Sparkles, Copy } from "lucide-react";
import { useApi } from "../../lib/useApi";
import { toast } from "../../lib/toast";
import { formatTime } from "../../lib/format";

const SUGGESTIONS = [
  "Write a funny caption for a cat photo",
  "Give me a comeback for 'you're always late'",
  "Explain the 'Distracted Boyfriend' meme",
  "Roast my Monday in one line",
];

// Minimal formatting for AI replies: paragraphs, bullet lines, **bold** and `code`.
function renderInline(text) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    return part;
  });
}

function RichText({ text }) {
  const lines = String(text).split("\n");
  return lines.map((line, i) => {
    const bullet = line.match(/^\s*([-*•]|\d+\.)\s+(.*)/);
    if (bullet) {
      return (
        <div key={i} className="ai-bullet">
          <span>{/\d/.test(bullet[1]) ? bullet[1] : "•"}</span>
          <span>{renderInline(bullet[2])}</span>
        </div>
      );
    }
    if (!line.trim()) return <div key={i} className="ai-gap" />;
    return <p key={i}>{renderInline(line.replace(/^#+\s*/, ""))}</p>;
  });
}

export default function Chatbot({ onBack }) {
  const api = useApi();
  const { user } = useUser();
  const storageKey = `wee-ai-${user?.id || "anon"}`;

  const [history, setHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey)) || [];
    } catch {
      return [];
    }
  });
  const [text, setText] = useState("");
  const [thinking, setThinking] = useState(false);
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(history.slice(-60)));
  }, [history, storageKey]);

  useLayoutEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [history.length, thinking]);

  useEffect(() => inputRef.current?.focus(), []);

  const ask = async (value) => {
    const content = (value ?? text).trim();
    if (!content || thinking) return;
    setHistory((h) => [...h, { role: "user", content, at: Date.now() }]);
    setText("");
    setThinking(true);
    try {
      const res = await api.post("/chat", { message: content });
      setHistory((h) => [...h, { role: "ai", content: res.data.reply || "Hmm, I have nothing for that.", at: Date.now() }]);
    } catch (err) {
      const msg = err?.response?.data?.error || (err?.response ? `Server error (${err.response.status})` : "Network error. Check your connection.");
      setHistory((h) => [...h, { role: "ai", content: msg, at: Date.now(), error: true }]);
    } finally {
      setThinking(false);
      inputRef.current?.focus();
    }
  };

  const clear = async () => {
    if (!window.confirm("Clear this conversation? Wee will forget it too.")) return;
    setHistory([]);
    try {
      await api.post("/chat/reset");
    } catch {
      /* local history is cleared either way */
    }
  };

  const copy = async (content) => {
    try {
      await navigator.clipboard.writeText(content);
      toast.success("Copied to clipboard");
    } catch {
      toast.error("Couldn't copy");
    }
  };

  return (
    <div className="convo">
      <header className="convo-header glass">
        <button className="icon-btn convo-back" onClick={onBack} aria-label="Back">
          <ArrowLeft size={20} />
        </button>
        <span className="avatar ai-avatar" style={{ "--size": "42px" }}><Bot size={20} /></span>
        <div className="convo-title">
          <strong>Wee AI <span className="badge badge-ai"><Sparkles size={10} /> AI</span></strong>
          <span className={thinking ? "is-typing" : "is-online"}>{thinking ? "thinking…" : "Always here"}</span>
        </div>
        <div className="convo-header-actions">
          {history.length > 0 && (
            <button className="icon-btn" onClick={clear} title="Clear conversation" aria-label="Clear conversation">
              <Trash2 size={18} />
            </button>
          )}
        </div>
      </header>

      <div className="convo-messages scroll-y">
        {history.length === 0 ? (
          <div className="ai-welcome">
            <div className="chat-welcome-orb"><Bot size={30} /></div>
            <h2>Hey{user?.firstName ? ` ${user.firstName}` : ""}, I'm Wee 👋</h2>
            <p className="muted">Your AI buddy for captions, comebacks, meme lore and everything in between.</p>
            <div className="ai-suggestions">
              {SUGGESTIONS.map((s) => (
                <button key={s} className="ai-suggestion" onClick={() => ask(s)}>
                  <Sparkles size={14} /> {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          history.map((m, i) => (
            <div key={i} className={`msg-row ${m.role === "user" ? "mine" : "theirs"}`}>
              {m.role === "user" ? (
                <div className="msg-bubble">
                  <span className="msg-text">{m.content}</span>
                  <span className="msg-time">{formatTime(m.at)}</span>
                </div>
              ) : (
                <div className={`msg-bubble ai-bubble ${m.error ? "is-error" : ""}`}>
                  <div className="ai-text"><RichText text={m.content} /></div>
                  <div className="ai-bubble-footer">
                    <span className="msg-time">{formatTime(m.at)}</span>
                    {!m.error && (
                      <button className="ai-copy" onClick={() => copy(m.content)} aria-label="Copy reply">
                        <Copy size={13} />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))
        )}

        {thinking && (
          <div className="msg-row theirs">
            <div className="msg-bubble msg-typing"><span className="typing-dots"><span /><span /><span /></span></div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          ask();
        }}
      >
        <textarea
          ref={inputRef}
          className="input composer-input"
          rows={1}
          placeholder="Ask Wee anything…"
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              ask();
            }
          }}
        />
        <button className="btn btn-primary composer-send" disabled={!text.trim() || thinking} aria-label="Send">
          <Send size={18} />
        </button>
      </form>
    </div>
  );
}
