import React, { useEffect, useState } from "react";
import { X, CheckCircle2, AlertCircle, Info } from "lucide-react";
import { getInitials } from "../../lib/format";
import { resolveImageUrl } from "../../config/api";

const AVATAR_GRADIENTS = [
  "linear-gradient(135deg, #3b82f6, #8b5cf6)",
  "linear-gradient(135deg, #ec4899, #8b5cf6)",
  "linear-gradient(135deg, #06b6d4, #3b82f6)",
  "linear-gradient(135deg, #f97316, #ec4899)",
  "linear-gradient(135deg, #10b981, #06b6d4)",
  "linear-gradient(135deg, #8b5cf6, #22d3ee)",
];

const gradientFor = (seed = "") => {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_GRADIENTS[h % AVATAR_GRADIENTS.length];
};

export function Avatar({ name, src, size = 40, online = false, className = "" }) {
  const [broken, setBroken] = useState(false);
  const url = src ? resolveImageUrl(src) : "";
  useEffect(() => setBroken(false), [url]);

  return (
    <span
      className={`avatar ${url && !broken ? "has-img" : ""} ${className}`}
      style={{ "--size": `${size}px`, "--avatar-bg": gradientFor(name || "") }}
      aria-label={name}
    >
      {url && !broken ? (
        <img src={url} alt="" onError={() => setBroken(true)} draggable="false" />
      ) : (
        getInitials(name)
      )}
      {online && <span className="presence" />}
    </span>
  );
}

export function Modal({ title, icon, onClose, children, width, className = "" }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${className}`} style={width ? { width: `min(100%, ${width}px)` } : undefined} role="dialog" aria-modal="true">
        {title !== undefined && (
          <div className="modal-header">
            {icon}
            <h2>{title}</h2>
            <button className="icon-btn icon-btn-sm" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function EmptyState({ emoji, title, text, children }) {
  return (
    <div className="empty-state">
      {emoji && <div className="empty-emoji">{emoji}</div>}
      {title && <h3>{title}</h3>}
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}

const TOAST_ICONS = { success: CheckCircle2, error: AlertCircle, info: Info };

export function Toaster() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    const onToast = (e) => {
      const t = e.detail;
      setToasts((prev) => [...prev.slice(-3), t]);
      setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== t.id)), t.duration);
    };
    window.addEventListener("wee-toast", onToast);
    return () => window.removeEventListener("wee-toast", onToast);
  }, []);

  return (
    <div className="toaster" aria-live="polite">
      {toasts.map((t) => {
        const ToastIcon = TOAST_ICONS[t.type] || Info;
        return (
          <div key={t.id} className={`toast toast-${t.type}`}>
            <ToastIcon size={18} />
            <span>{t.message}</span>
          </div>
        );
      })}
    </div>
  );
}
