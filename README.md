# 💬 Wee-Chat

A meme-first social app: scroll memes, react with friends, chat in real time, and let AI find the perfect meme for your mood. It knows when you've scrolled too long and tells you to go touch grass.

🌐 **Live:** [wee-chat.vercel.app](https://wee-chat.vercel.app)

---

## ✨ Features

### Memes
- 😂 **Meme feed.** Fresh, Trending and Saved tabs, with likes, comments, saves, double-tap to like, and "Liked by your friends".
- 🧞 **Meme Genie.** Describe a mood ("when my bf ignores me", "exam stress") and the AI looks at the actual meme images, keeps only the ones that fit, and says *why* each one matches. Results replace the feed in place, and you can edit, switch off or clear them. Image descriptions are cached, so repeat searches get faster.
- 🤔 **Explain this meme.** The AI breaks down a joke you don't get.
- ⚡ **Doomscroll mode.** Full-screen meme reels with swipe or keyboard navigation, double-tap and emoji reactions, combos, and auto-scroll (3.5 s per meme). Opened from the feed's toolbar.

### Healthy scrolling
- 📊 **Reality check.** After 2 minutes (or 25 memes) of scrolling, a sarcastic report shows how many memes you've seen and liked, how long you've been scrolling, and what you could have done instead. It repeats every 3 minutes and gets harsher each time. "Just 2 more minutes" makes you wait a few seconds first.
- 🌱 **Grass break.** A 30-second animated sunset meadow with a guided breathing circle.

### Friends & chat
- 👋 **Friend requests.** Search a username, send a request, and accept or decline. Popups and a badge update live.
- 🔒 **Friends-only messaging.** Texts and memes can only be sent once a request is accepted. The server enforces this too.
- ⚡ **Real-time chat (Socket.IO).** Delivery is confirmed by the server, and you see typing indicators, online presence, and new-message popups while you're on another page.
- 🔥 **Streaks.** The number of days in a row that both of you have sent something.
- 💞 **Humor Match.** How in sync your meme taste is with a friend's.
- 🤖 **Wee AI buddy.** Chat with Claude for captions, comebacks and answers.

### Profiles
- 👤 **Instagram-style profiles.** Avatar, bio, Laugh Level, and Liked / Sent / Saved meme grids. Activity is visible to friends only, and Saved is private.
- 🧑‍🤝‍🧑 **Taste twins.** Friend suggestions from people who like the same memes as you.

### Everywhere
- 📱 **Fully mobile responsive.** A bottom tab bar, a mobile top bar, and a slide-over "Your corner" panel. Chat on phones opens on the chats list first.
- 🌗 **Dark and light themes,** and a collapsible sidebar (Ctrl/Cmd + B).

---

## 🧰 Tech Stack

**Frontend:** React 19, Vite, React Router, Clerk, Socket.IO client, Axios, Framer Motion, Lucide icons

**Backend:** Node.js, Express 5, MongoDB (Mongoose), Socket.IO (Clerk-token authenticated), Clerk, Anthropic Claude API, Multer, Zod, express-rate-limit

---

## 🚀 Getting Started

### 1. Clone the repo

```bash
git clone https://github.com/khushik17/wee-Chat.git
cd wee-Chat
```

### 2. Backend

```bash
cd backend
npm install
```

Create `backend/.env` (never commit it):

```env
MONGO_URL=your_mongodb_connection_string
CLERK_SECRET_KEY=your_clerk_secret_key
ANTHROPIC_API_KEY=your_anthropic_api_key
FRONTEND_URL=http://localhost:5173
PORT=3000
# optional: time zone used to count streak days (default Asia/Kolkata)
STREAK_TZ=Asia/Kolkata
```

```bash
npm start
```

### 3. Frontend

```bash
cd frontend/chatwebsite
npm install
```

Create `frontend/chatwebsite/.env` (never commit it):

```env
VITE_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
VITE_API_URL=http://localhost:3000
```

```bash
npm run dev      # http://localhost:5173
npm run build    # production build
npm run lint
```

---

## 🗺️ Pages

| Route | Page |
|---|---|
| `/` | Landing |
| `/sign-in`, `/sign-up` | Auth (Clerk) |
| `/memeFeed` | Meme feed (Fresh / Trending / Saved, Meme Genie via `?genie=<vibe>`) |
| `/scroll` | Doomscroll reels (opened from the feed toolbar) |
| `/chat` | Chats (friends only) |
| `/chat/bot` | Wee AI buddy |
| `/friends` | Friends, requests and taste twins |
| `/profile` | Your profile |
| `/u/:id` | Someone else's profile |

## 🔌 Main API endpoints

All endpoints need a Clerk session token (`Authorization: Bearer <token>`); signed-out requests get `401`.

| Method | Endpoint | What it does |
|---|---|---|
| GET | `/memes?tab=fresh\|trending\|saved` | Feed pages |
| POST | `/like`, `/unlike`, `/comment`, `/memes/:id/save` | Meme actions |
| POST | `/memes/:id/explain` | AI explanation |
| POST | `/memes/genie` | AI mood → memes, with a reason for each pick |
| POST | `/friends/request\|accept\|decline\|cancel\|remove` | Friendships |
| GET | `/friends`, `/people?q=`, `/chat-search?q=` | Friends, requests, suggestions, search |
| GET | `/users/:id`, `/users/:id/memes?tab=liked\|sent\|saved` | Profiles |
| GET | `/getmessages?with=`, `/recent-chats` | Chat history |
| POST | `/chat`, `/chat/reset` | AI buddy |
| PUT | `/update` | Bio, username, profile picture |

Socket events: `send_message`, `send_meme` (both acknowledged, friends only), `typing`, `receive_message`, `receive_meme`, `friend_event`, `online_users`.

---

## 👩‍💻 Author

**Khushi Kabra**

- GitHub: [@khushik17](https://github.com/khushik17)
- LinkedIn: [Khushi Kabra](https://www.linkedin.com/in/khushi-kabra-368b8b2b3/)

---

Made with ❤️ by Khushi Kabra
