import React from "react";
import { Link } from "react-router-dom";
import { ClerkLoaded } from "@clerk/clerk-react";
import { MessageCircle, Laugh, Zap, Sparkles } from "lucide-react";
import ClerkGate from "./ClerkGate";
import "../styles/Auth.css";

const perks = [
  { icon: <Laugh size={18} />, title: "Endless memes", text: "A fresh feed every time you open the app." },
  { icon: <Zap size={18} />, title: "Real-time chat", text: "Typing indicators, online status, instant delivery." },
  { icon: <Sparkles size={18} />, title: "AI buddy", text: "Ask anything, get a quick, friendly answer." },
];

export default function AuthShell({ title, subtitle, children }) {
  return (
    <div className="auth-page">
      <div className="auth-aurora" aria-hidden="true" />

      <Link to="/" className="auth-brand">
        <span className="auth-brand-mark"><MessageCircle size={20} /></span>
        <span className="auth-brand-name">Wee-Chat</span>
      </Link>

      <div className="auth-layout">
        <aside className="auth-side">
          <h1 className="auth-title">{title}</h1>
          <p className="auth-subtitle">{subtitle}</p>
          <ul className="auth-perks">
            {perks.map(({ icon, title: perkTitle, text }) => (
              <li key={perkTitle}>
                <span className="auth-perk-icon">{icon}</span>
                <div>
                  <strong>{perkTitle}</strong>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </aside>

        <main className="auth-form">
          <ClerkGate label="Preparing sign-in…" />
          <ClerkLoaded>{children}</ClerkLoaded>
        </main>
      </div>
    </div>
  );
}
