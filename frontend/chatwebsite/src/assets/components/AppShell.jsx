import React, { useCallback, useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth, useClerk, useUser } from "@clerk/clerk-react";
import { Home, MessageCircle, Bot, User, Users, Sun, Moon, LogOut, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import socket, { connectSocket, disconnectSocket } from "../../socket";
import { getTheme, toggleTheme } from "../../lib/theme";
import { toast } from "../../lib/toast";
import { useApi } from "../../lib/useApi";
import { Avatar } from "./ui";
import "../../styles/shell.css";

const NAV = [
  { to: "/memeFeed", label: "Feed", icon: <Home size={20} /> },
  { to: "/chat", label: "Chats", icon: <MessageCircle size={20} />, end: true },
  { to: "/friends", label: "Friends", icon: <Users size={20} /> },
  { to: "/chat/bot", label: "AI Buddy", icon: <Bot size={20} />, desktopOnly: true }, // on mobile it's the first row in Chats
  { to: "/profile", label: "Profile", icon: <User size={20} /> },
];

function useThemeState() {
  const [theme, setThemeState] = useState(getTheme());
  useEffect(() => {
    const onChange = (e) => setThemeState(e.detail);
    window.addEventListener("wee-theme", onChange);
    return () => window.removeEventListener("wee-theme", onChange);
  }, []);
  return theme;
}

// Collapsible desktop sidebar. An explicit user choice is saved in localStorage;
// without one, the sidebar starts collapsed on medium screens (900–1199px).
const SIDEBAR_KEY = "wee-sidebar";
const MEDIUM_QUERY = "(min-width: 900px) and (max-width: 1199px)";

function readSavedSidebar() {
  try {
    const saved = localStorage.getItem(SIDEBAR_KEY);
    return saved === "collapsed" || saved === "expanded" ? saved : null;
  } catch {
    return null;
  }
}

function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    const saved = readSavedSidebar();
    if (saved) return saved === "collapsed";
    return typeof window !== "undefined" && !!window.matchMedia?.(MEDIUM_QUERY).matches;
  });

  // Follow the screen size until the user picks a state themselves.
  useEffect(() => {
    const mq = window.matchMedia?.(MEDIUM_QUERY);
    if (!mq) return;
    const onChange = (e) => {
      if (!readSavedSidebar()) setCollapsed(e.matches);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? "collapsed" : "expanded");
      } catch {
        /* storage unavailable: keep the in-memory state */
      }
      return next;
    });
  }, []);

  // Ctrl/Cmd + B toggles the sidebar (desktop only, not while typing).
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key?.toLowerCase() !== "b") return;
      const el = e.target;
      const tag = el?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable) return;
      if (window.innerWidth < 900) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  return [collapsed, toggle];
}

// Mobile top bar (< 900px) extras: `mobileActions` sit before the theme toggle, `mobileTrailing` after it.
export default function AppShell({ children, fill = false, mobileActions = null, mobileTrailing = null }) {
  const { user } = useUser();
  const { signOut } = useClerk();
  const location = useLocation();
  const navigate = useNavigate();
  const theme = useThemeState();
  const api = useApi();
  const [unread, setUnread] = useState(false);
  const [requests, setRequests] = useState(0);
  const [collapsed, toggleSidebar] = useSidebarCollapsed();

  const onChatPage = location.pathname.startsWith("/chat");

  // Connect the realtime socket with this user's Clerk token (the server puts us in our own room).
  const { getToken } = useAuth();
  useEffect(() => {
    if (!user?.id) return;
    connectSocket(getToken);
  }, [user?.id, getToken]);

  // Notify about incoming messages when the chat page isn't open.
  useEffect(() => {
    if (onChatPage) {
      setUnread(false);
      return;
    }
    const notify = (kind) => (data) => {
      setUnread(true);
      const who = data?.senderName || "A friend";
      toast.info(kind === "meme" ? `📩 ${who} sent you a meme` : `💬 ${who}: ${String(data?.content || "").slice(0, 60)}`);
    };
    const onMessage = notify("text");
    const onMeme = notify("meme");
    socket.on("receive_message", onMessage);
    socket.on("receive_meme", onMeme);
    return () => {
      socket.off("receive_message", onMessage);
      socket.off("receive_meme", onMeme);
    };
  }, [onChatPage]);

  // Pending friend requests badge, kept live through socket events.
  useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    const refresh = () =>
      api
        .get("/friends")
        .then((res) => alive && setRequests(res.data.incoming?.length || 0))
        .catch(() => {});
    refresh();
    const onFriend = (evt) => {
      const who = evt?.user?.username || "Someone";
      if (evt?.type === "request") toast.info(`👋 ${who} sent you a friend request`);
      if (evt?.type === "accepted") toast.success(`🎉 ${who} accepted your friend request`);
      refresh();
    };
    socket.on("friend_event", onFriend);
    window.addEventListener("wee-friends-changed", refresh);
    return () => {
      alive = false;
      socket.off("friend_event", onFriend);
      window.removeEventListener("wee-friends-changed", refresh);
    };
  }, [user?.id, api]);

  const badgeFor = (to) =>
    (to === "/chat" && unread && <span className="nav-dot" />) ||
    (to === "/friends" && requests > 0 && <span className="nav-count">{requests > 9 ? "9+" : requests}</span>) ||
    null;

  const handleSignOut = async () => {
    localStorage.removeItem("wee-active-chat");
    disconnectSocket();
    await signOut();
    navigate("/");
  };

  return (
    <div className={`app-shell ${fill ? "app-shell--fill" : ""} ${collapsed ? "is-collapsed" : ""}`}>
      <div className="app-aurora" aria-hidden="true" />

      <aside className="app-sidebar glass" aria-label="Main navigation">
        <div className="sidebar-head">
          <NavLink to="/memeFeed" className="sidebar-brand" aria-label="Wee-Chat home" data-label="Wee-Chat">
            <span className="brand-mark"><MessageCircle size={19} /></span>
            <span className="brand-script gradient-text sidebar-brand-name">Wee-Chat</span>
          </NavLink>
          <button
            type="button"
            className="icon-btn icon-btn-sm sidebar-toggle"
            onClick={toggleSidebar}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-keyshortcuts="Control+B Meta+B"
            aria-expanded={!collapsed}
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>

        <nav className="sidebar-nav">
          {NAV.map(({ to, label, icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              data-label={label}
              className={({ isActive }) => `sidebar-link ${isActive ? "is-active" : ""}`}
            >
              <span className="sidebar-link-icon">
                {icon}
                {badgeFor(to)}
              </span>
              <span className="sidebar-link-label">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-link"
            onClick={toggleTheme}
            data-label={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            <span className="sidebar-link-icon">{theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}</span>
            <span className="sidebar-link-label">{theme === "dark" ? "Light mode" : "Dark mode"}</span>
          </button>

          {user && (
            <div className="sidebar-user">
              <NavLink to="/profile" className="sidebar-user-link" aria-label="Your profile" data-label="Your profile">
                <Avatar name={user.username || user.fullName || "You"} src={user.imageUrl} size={36} />
                <div className="sidebar-user-info">
                  <strong>{user.fullName || user.username || "You"}</strong>
                  <span>@{user.username || user.primaryEmailAddress?.emailAddress?.split("@")[0]}</span>
                </div>
              </NavLink>
              <button
                type="button"
                className="icon-btn icon-btn-sm sidebar-signout"
                onClick={handleSignOut}
                aria-label="Sign out"
                title={collapsed ? undefined : "Sign out"}
                data-label="Sign out"
              >
                <LogOut size={17} />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile top bar (< 900px): brand, page actions and the theme toggle. Full-height pages (chat, reels) skip it. */}
      {!fill && (
        <header className="mobile-topbar glass">
          <NavLink to="/memeFeed" className="mobile-brand" aria-label="Wee-Chat home">
            <span className="brand-mark mobile-brand-mark"><MessageCircle size={16} /></span>
            <span className="brand-script gradient-text mobile-brand-name">Wee-Chat</span>
          </NavLink>
          <div className="mobile-topbar-actions">
            {mobileActions}
            <button
              type="button"
              className="mobile-top-btn"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Light mode" : "Dark mode"}
            >
              {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            {mobileTrailing}
          </div>
        </header>
      )}

      <main id="app-scroll" className={`app-main ${fill ? "app-main--fill" : ""}`}>
        {children}
      </main>

      <nav className="bottom-nav glass" aria-label="Main navigation">
        {NAV.filter((n) => !n.desktopOnly).map(({ to, label, icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `bottom-link ${isActive ? "is-active" : ""}`}>
            <span className="sidebar-link-icon bottom-link-icon">
              {icon}
              {badgeFor(to)}
            </span>
            <span className="bottom-link-label">{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
