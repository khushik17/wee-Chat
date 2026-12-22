import React from "react";
import { ClerkLoading, ClerkFailed } from "@clerk/clerk-react";
import { MessageCircle, RefreshCw, WifiOff } from "lucide-react";
import "../styles/AppStatus.css";

export function LoadingScreen({ label = "Loading Wee-Chat…" }) {
  return (
    <div className="app-status">
      <div className="app-status-card">
        <div className="app-status-logo spin-glow">
          <MessageCircle size={30} />
        </div>
        <p className="app-status-text">{label}</p>
      </div>
    </div>
  );
}

export function ClerkFailedScreen() {
  return (
    <div className="app-status">
      <div className="app-status-card">
        <div className="app-status-logo app-status-logo-error">
          <WifiOff size={30} />
        </div>
        <h2 className="app-status-title">Couldn't reach the sign-in service</h2>
        <p className="app-status-text">
          Your connection dropped or a browser extension (ad-blocker / privacy shield) blocked it.
          Check your internet, allow this site in the blocker, and try again.
        </p>
        <button className="app-status-btn" onClick={() => window.location.reload()}>
          <RefreshCw size={16} /> Try again
        </button>
      </div>
    </div>
  );
}

// Shown while Clerk is still loading or has failed to load, instead of a blank "Loading..." forever.
export default function ClerkGate({ label }) {
  return (
    <>
      <ClerkLoading>
        <LoadingScreen label={label} />
      </ClerkLoading>
      <ClerkFailed>
        <ClerkFailedScreen />
      </ClerkFailed>
    </>
  );
}
