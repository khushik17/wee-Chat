import { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Link } from 'react-router-dom';
import axios from 'axios';
import Landing from './assets/pages/Landing.jsx';
import Chat from './assets/pages/Chat.jsx';
import MemeFeed from './assets/pages/MemeFeed.jsx';
import Doomscroll from './assets/pages/Doomscroll.jsx';
import Profilepage from './assets/pages/Profile.jsx';
import Friends from './assets/pages/Friends.jsx';
import SignUpPage from './assets/pages/Signup.jsx';
import LoginPage from './assets/pages/Login.jsx';
import ClerkGate from './assets/components/ClerkGate.jsx';
import { Toaster } from './assets/components/ui.jsx';
import { useAuth, useUser } from '@clerk/clerk-react';
import API_URL from './config/api';

// Make sure every signed-in user exists in our database (search, chats and profile need it).
function useSyncUserToDB() {
  const { user, isSignedIn } = useUser();
  const { getToken } = useAuth();

  useEffect(() => {
    if (!isSignedIn || !user) return;
    const flag = `wee-synced:${user.id}`;
    if (sessionStorage.getItem(flag)) return;

    (async () => {
      try {
        const token = await getToken();
        await axios.post(
          `${API_URL}/api/users/create`,
          {
            username: user.username || user.firstName || user.primaryEmailAddress?.emailAddress?.split('@')[0],
            email: user.primaryEmailAddress?.emailAddress,
            profilePicture: user.hasImage ? user.imageUrl : undefined,
          },
          { headers: { Authorization: `Bearer ${token}` } }
        );
        sessionStorage.setItem(flag, '1');
      } catch (err) {
        console.error('User sync failed:', err?.response?.data || err.message);
      }
    })();
  }, [isSignedIn, user, getToken]);
}

function ProtectedRoute({ children }) {
  const { isSignedIn, isLoaded } = useUser();
  useSyncUserToDB();

  if (!isLoaded) return <ClerkGate />;
  if (!isSignedIn) return <Navigate to="/sign-in" replace />;

  return children;
}

function NotFound() {
  return (
    <div className="empty-page">
      <div>
        <h1 className="gradient-text">404</h1>
        <p className="muted">This page wandered off.</p>
        <Link to="/" className="btn btn-primary">Go home</Link>
      </div>
    </div>
  );
}

function App() {
  return (
    <Router>
      <Routes>
        <Route path='/' element={<Landing />} />
        <Route path='/landing' element={<Landing />} />

        {/* Clerk auth routes (wildcard for Clerk's sub-steps) */}
        <Route path="/sign-in/*" element={<LoginPage />} />
        <Route path="/sign-up/*" element={<SignUpPage />} />

        {/* App: /chat handles both people and the AI buddy (/chat/bot) */}
        <Route path='/chat' element={<ProtectedRoute><Chat /></ProtectedRoute>} />
        <Route path='/chat/bot' element={<ProtectedRoute><Chat /></ProtectedRoute>} />
        <Route path='/chat/users' element={<Navigate to="/chat" replace />} />
        <Route path='/memeFeed' element={<ProtectedRoute><MemeFeed /></ProtectedRoute>} />
        <Route path='/scroll' element={<ProtectedRoute><Doomscroll /></ProtectedRoute>} />
        <Route path='/friends' element={<ProtectedRoute><Friends /></ProtectedRoute>} />
        <Route path='/profile' element={<ProtectedRoute><Profilepage /></ProtectedRoute>} />
        <Route path='/u/:id' element={<ProtectedRoute><Profilepage /></ProtectedRoute>} />

        <Route path="*" element={<NotFound />} />
      </Routes>
      <Toaster />
    </Router>
  );
}

export default App;
