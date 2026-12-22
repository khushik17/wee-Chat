import express from 'express';
import axios from 'axios';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import http from 'http';
import { Server } from 'socket.io';
import mongoose from 'mongoose';
import cors from 'cors';
import { clerkMiddleware, clerkClient, getAuth } from '@clerk/express';
import { verifyToken } from '@clerk/backend';
import { User, Meme, Share, Chat } from './db.js'; 
import rateLimit from 'express-rate-limit';
import chatWithClaude, { explainMeme, pickMemesForVibe, resetChatHistory } from './claude.js';
import { updateUserSchema, sendSchema } from './type.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());

// ✅ CORRECT - Direct URL add karo
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'https://wee-chat.vercel.app',
  process.env.FRONTEND_URL
].filter(origin => origin && origin !== 'undefined');

app.use(cors({ 
  origin: function(origin, callback) {
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true 
}));

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use(clerkMiddleware());

// ✅ MongoDB Connection (using MONGO_URL as per your .env)
mongoose.connect(process.env.MONGO_URL)
  .then(() => console.log("MongoDB connected ✅"))
  .catch(err => console.error("MongoDB connection error:", err));

// Absolute path + create it if missing: "uploads/" is gitignored, so on a fresh deploy (or when the
// server is started from another folder) the old relative path made every photo upload fail.
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname || '').toLowerCase().slice(0, 8))
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) =>
    file.mimetype?.startsWith('image/') ? cb(null, true) : cb(Object.assign(new Error('Only image files are allowed'), { code: 'NOT_IMAGE' })),
});

// Every signed-in request makes sure the user has a DB record (built from their Clerk account).
// Without this, a brand-new user's first page could load before the frontend's
// /api/users/create call finished, get "User not found" and stay stuck on a skeleton.
const knownUsers = new Set();

// Usernames are unique in the DB (unique index "username_1"). Google sign-ups get their first
// name as username, so two people called "Khushi" collide: the insert failed with a duplicate-key
// error that was swallowed, the user never got a record, and their profile (and adding them as a
// friend) showed "User not found". Now a taken name gets a short number appended instead.
const isDupKey = (err, field) => err?.code === 11000 && (!field || Object.keys(err.keyPattern || err.keyValue || {}).includes(field));
const cleanUsername = (name) => (typeof name === 'string' ? name.trim().replace(/\s+/g, '_').slice(0, 24) : '');

async function createUserRecord(clerkId, { username, email, profilePicture } = {}) {
  const base = cleanUsername(username) || cleanUsername(email?.split('@')[0]) || `user_${clerkId.slice(-6)}`;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const name = attempt === 0 ? base : `${base}_${Math.floor(1000 + Math.random() * 9000)}`;
    try {
      await User.updateOne(
        { clerkId },
        { $setOnInsert: { clerkId, username: name, email, ...(profilePicture && { profilePicture }) } },
        { upsert: true }
      );
      break;
    } catch (err) {
      if (isDupKey(err, 'username')) continue; // name taken by someone else: try another
      if (!isDupKey(err)) throw err; // a duplicate clerkId means it was created concurrently: fine
      break;
    }
  }
  const user = await User.findOne({ clerkId });
  if (!user) throw new Error(`Could not create a user record for ${clerkId}`);
  return user;
}

async function ensureUserRecord(clerkId) {
  if (await User.exists({ clerkId })) return;
  const cu = await clerkClient.users.getUser(clerkId);
  const email = cu.primaryEmailAddress?.emailAddress || cu.emailAddresses?.[0]?.emailAddress;
  await createUserRecord(clerkId, {
    username: cu.username || cu.firstName,
    email,
    profilePicture: cu.hasImage ? cu.imageUrl : undefined,
  });
}
app.use(async (req, _res, next) => {
  const clerkId = getAuth(req)?.userId;
  if (!clerkId || knownUsers.has(clerkId)) return next();
  try {
    await ensureUserRecord(clerkId);
    knownUsers.add(clerkId);
  } catch (err) {
    console.error('ensureUserRecord failed:', err?.message);
  }
  next();
});

// Messages and memes can only be sent between friends (request -> accepted -> chat).
const areFriends = async (a, b) => Boolean(await User.exists({ clerkId: a, friends: b }));
const NOT_FRIENDS_MSG = 'You can only message friends. Send a friend request first.';

// Signed-out API calls get a JSON 401 (Clerk's requireAuth() redirects instead, which an API
// client sees as a confusing 404 page).
const requireAuth = () => (req, res, next) =>
  getAuth(req)?.userId ? next() : res.status(401).json({ error: 'Please sign in again' });

// AI endpoints cost money per call: cap them per signed-in user.
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => getAuth(req).userId || req.ip,
  message: { error: 'Slow down a little: too many AI requests. Try again in a minute.' },
});

const validId = (id) => typeof id === 'string' && mongoose.isValidObjectId(id);
const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Small public view of a user, safe to show to anyone signed in.
const userCard = (u) => u && ({ clerkId: u.clerkId, username: u.username, profilePicture: u.profilePicture, bio: u.bio || '' });

// How the viewer `me` (a User doc) relates to `otherId`.
function relationTo(me, otherId) {
  if (!me) return 'none';
  if (me.clerkId === otherId) return 'self';
  if (me.friends?.includes(otherId)) return 'friends';
  if (me.outgoingRequests?.includes(otherId)) return 'requested';
  if (me.incomingRequests?.includes(otherId)) return 'incoming';
  return 'none';
}

// Day-streaks are counted in this time zone (one "day" = one calendar day there).
const STREAK_TZ = process.env.STREAK_TZ || 'Asia/Kolkata';
const dayKey = (date) => new Date(date).toLocaleDateString('en-CA', { timeZone: STREAK_TZ });
const DAY_MS = 24 * 60 * 60 * 1000;

// Feature: Meme Streaks. Consecutive days on which BOTH people sent at least one message
// (text or meme). The streak stays alive until the end of the day after the last shared day.
function computeStreak(messages, a, b) {
  const daysA = new Set();
  const daysB = new Set();
  for (const m of messages || []) {
    if (!m?.timeStamp) continue;
    if (m.sender === a) daysA.add(dayKey(m.timeStamp));
    else if (m.sender === b) daysB.add(dayKey(m.timeStamp));
  }
  const bothActive = (d) => daysA.has(d) && daysB.has(d);

  let cursor = Date.now();
  if (!bothActive(dayKey(cursor))) cursor -= DAY_MS; // today not done yet: count from yesterday
  let streak = 0;
  while (bothActive(dayKey(cursor))) {
    streak += 1;
    cursor -= DAY_MS;
  }
  return streak;
}

// Profile "laugh level": earned from activity (likes + comments + shares).
const LAUGH_LEVELS = [
  { min: 0, name: 'Lurker', emoji: '👀' },
  { min: 10, name: 'Chuckler', emoji: '🙂' },
  { min: 40, name: 'Giggler', emoji: '😄' },
  { min: 100, name: 'Meme Enthusiast', emoji: '😂' },
  { min: 250, name: 'Meme Lord', emoji: '👑' },
  { min: 600, name: 'Certified Legend', emoji: '🐐' },
];
function laughLevel(points) {
  let i = 0;
  while (i + 1 < LAUGH_LEVELS.length && points >= LAUGH_LEVELS[i + 1].min) i += 1;
  const current = LAUGH_LEVELS[i];
  const next = LAUGH_LEVELS[i + 1] || null;
  const progress = next ? Math.round(((points - current.min) / (next.min - current.min)) * 100) : 100;
  return { ...current, points, next: next && { name: next.name, emoji: next.emoji, min: next.min }, progress };
}

// -------------------- Routes --------------------

// Creates the signed-in user's DB record on first login. The Clerk ID comes from the
// verified session token, never from the request body (the old public version let anyone
// create records for any ID, and an empty body returned the first user in the DB).
app.post('/api/users/create', requireAuth(), async (req, res) => {
  try {
    const { userId: clerkId } = getAuth(req);
    const { username, email, profilePicture } = req.body || {};
    const existing = await User.findOne({ clerkId });
    if (existing) return res.status(200).json(existing);

    const user = await createUserRecord(clerkId, {
      username,
      email: typeof email === 'string' ? email : undefined,
      profilePicture: typeof profilePicture === 'string' ? profilePicture : undefined,
    });
    knownUsers.add(clerkId);
    console.log("✅ New user created");
    res.status(201).json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

app.get("/profile", requireAuth(), async (req, res) => {
  try {
    const { userId } = getAuth(req);
    const user = await User.findOne({ clerkId: userId });
    if (!user) return res.status(404).json({ error: "User not found" });

    const [liked, commented, shared, received, chats] = await Promise.all([
      Meme.countDocuments({ like: userId }),
      Meme.countDocuments({ 'comments.user': userId }),
      Share.countDocuments({ sender: userId }),
      Share.countDocuments({ receiver: userId }),
      Chat.countDocuments({ participants: userId }),
    ]);
    const stats = { liked, commented, shared, received, chats, saved: user.savedMemes?.length || 0, friends: user.friends?.length || 0 };

    res.json({
      user: {
        clerkId: user.clerkId,
        username: user.username,
        email: user.email,
        bio: user.bio,
        profilePicture: user.profilePicture,
        createdAt: user.createdAt,
      },
      stats,
      level: laughLevel(liked + commented * 3 + shared * 2),
    });
  } catch (err) {
    console.error("Error fetching profile:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get('/getmessages', requireAuth(), async (req, res) => {
  const { userId } = getAuth(req); 
  const receiverId = req.query.with;
  if (!receiverId) return res.status(400).json({ error: "Receiver ID required" });

  try {
    let chat = await Chat.findOne({ participants: { $all: [userId, receiverId] } })
      .populate('messages.sender', 'username clerkId')
      .populate('messages.meme');

    if (!chat) return res.json({ messages: [], streak: 0 });

    const simplifiedMessages = chat.messages.map(msg => ({
      sender: msg.sender.clerkId || msg.sender,
      username: msg.sender.username || "Unknown",
      text: msg.content,
      type: msg.type,
      meme: msg.meme || null,
      timeStamp: msg.timeStamp
    }));

    res.json({ messages: simplifiedMessages, streak: computeStreak(chat.messages, userId, receiverId) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal error" });
  }
});

// Turns multer failures (too big, etc.) into a readable JSON error instead of an HTML 500.
const profileUpload = (req, res, next) =>
  upload.single("profilePicture")(req, res, (err) => {
    if (!err) return next();
    const tooBig = err.code === 'LIMIT_FILE_SIZE';
    const msg = tooBig ? 'Image must be under 5 MB' : err.code === 'NOT_IMAGE' ? 'Only image files (JPG, PNG, GIF, WebP) are allowed' : 'Upload failed';
    res.status(tooBig ? 413 : 400).json({ error: msg });
  });

app.put('/update', requireAuth(), profileUpload, async (req, res) => {
  const { userId } = getAuth(req);
  const { bio, username } = req.body || {};

  // Bio may be cleared on purpose, so only ignore it when it wasn't sent at all.
  // (The old `if (bio)` check made it impossible to empty a bio once set.)
  const updateFields = {};
  if (typeof username === 'string') {
    const clean = username.trim().slice(0, 30);
    if (!clean) return res.status(400).json({ error: "Username can't be empty" });
    updateFields.username = clean;
  }
  if (typeof bio === 'string') updateFields.bio = bio.trim().slice(0, 160);
  if (req.file) {
    if (!req.file.mimetype?.startsWith('image/')) return res.status(400).json({ error: 'Profile picture must be an image' });
    updateFields.profilePicture = `/uploads/${req.file.filename}`;
  }

  try {
    const updatedUser = await User.findOneAndUpdate(
      { clerkId: userId },
      { $set: updateFields },
      { new: true }
    ).select('clerkId username bio profilePicture createdAt').lean();

    if (!updatedUser) return res.status(404).json({ error: "User not found" });
    res.json({ message: "Profile updated", user: updatedUser });
  } catch (err) {
    if (isDupKey(err, 'username')) return res.status(409).json({ error: 'That username is taken. Try another one.' });
    console.error("❌ Profile update failed:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get('/search', requireAuth(), async (req, res) => {
  try {
    const { userId } = getAuth(req);

    const searchUser = await User.findOne({ clerkId: userId }).select('username clerkId');
    if (!searchUser) return res.status(404).json({ error: "User not found" });

    res.json({
      message: "User found",
      user: {
        id: searchUser.clerkId,
        username: searchUser.username
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get('/chat-search', requireAuth(), async (req, res) => {
  const { userId } = getAuth(req);
  const query = req.query.q;
  if (!query) return res.status(400).json({ error: "Username required" });

  try {
    const searchUsers = await User.find({ username: { $regex: escapeRegex(String(query).slice(0, 40)), $options: 'i' }, clerkId: { $ne: userId } })
      .select('username clerkId profilePicture')
      .limit(20)
      .lean();
    const me = await User.findOne({ clerkId: userId }).select('friends incomingRequests outgoingRequests').lean();
    res.json({ users: searchUsers.map(u => ({ ...u, relation: relationTo(me, u.clerkId) })) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get('/recent-chats', requireAuth(), async (req, res) => {
  try {
    const { userId } = getAuth(req);

    // participants/sender are Clerk ID strings (not refs), so .populate() can't resolve them:
    // look the friends up by clerkId instead.
    const chats = await Chat.find({ participants: userId })
      .sort({ updatedAt: -1 })
      .select('participants messages updatedAt')
      .lean();

    const friendIds = [...new Set(chats.flatMap(c => c.participants).filter(id => id && id !== userId))];
    const friends = await User.find({ clerkId: { $in: friendIds } })
      .select('username profilePicture clerkId email')
      .lean();
    const friendsById = new Map(friends.map(f => [f.clerkId, f]));
    const me = await User.findOne({ clerkId: userId }).select('friends').lean();
    const myFriends = new Set(me?.friends || []);

    const seen = new Set();
    const recent = [];
    for (const chat of chats) {
      const friendId = chat.participants.find(p => p !== userId);
      const friend = friendsById.get(friendId);
      if (!friend || seen.has(friendId)) continue;
      seen.add(friendId);

      const last = chat.messages?.[chat.messages.length - 1];
      recent.push({
        streak: computeStreak(chat.messages, userId, friendId),
        isFriend: myFriends.has(friendId), // only friends can send new messages/memes
        lastAt: last?.timeStamp || chat.updatedAt,
        userId: friend.clerkId,
        clerkId: friend.clerkId,
        username: friend.username,
        profilePicture: friend.profilePicture,
        email: friend.email || '',
        // Only the last message is needed for the sidebar preview.
        messages: last ? [{
          _id: last._id,
          sender: last.sender,
          content: last.content || (last.type === 'meme' ? '📷 Sent a meme' : ''),
          timeStamp: last.timeStamp
        }] : []
      });
    }

    res.json({ recent });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.post("/chat/reset", requireAuth(), (req, res) => {
  resetChatHistory(getAuth(req).userId);
  res.json({ ok: true });
});

app.post("/chat", requireAuth(), aiLimiter, async (req, res) => {
  const { userId } = getAuth(req);
  const reply = await chatWithClaude(userId, req.body?.message);
  res.json({ reply });
});

async function fetchAndSaveMemes() {
  try {
    const { data } = await axios.get('https://meme-api.com/gimme/100');
    const incoming = data.memes || [data];

    for (const m of incoming) {
      if (m.nsfw) continue; // never import NSFW memes into the shared feed
      try {
        await Meme.updateOne(
          { imageUrl: m.url },
          {
            $setOnInsert: {
              title: m.title,
              imageUrl: m.url,
              spoiler: m.spoiler || false,
              nsfw: m.nsfw || false,
              like: [],
              comments: []
            }
          },
          { upsert: true }
        );
      } catch (e) {
        console.warn("Skipping meme:", m.url, e.message);
      }
    }
  } catch (err) {
    console.error('Error fetching memes:', err.message);
  }
}

// Older comments only stored the Clerk ID: fill in the author's username for display.
async function withCommentAuthors(memes) {
  const missing = new Set();
  for (const m of memes) for (const c of m.comments || []) if (!c.username && c.user) missing.add(c.user);
  if (missing.size === 0) return memes;

  const users = await User.find({ clerkId: { $in: [...missing] } }).select('clerkId username').lean();
  const names = new Map(users.map(u => [u.clerkId, u.username]));
  return memes.map(m => ({
    ...m,
    comments: (m.comments || []).map(c => (c.username ? c : { ...c, username: names.get(c.user) || 'User' }))
  }));
}

// Turns raw meme docs into what the client renders: counts, my like/save state, comment
// authors, and up to 3 friends who liked it ("Liked by …"). The raw like list is not sent.
async function shapeMemes(memes, userId, me) {
  const savedSet = new Set((me?.savedMemes || []).map(String));
  const friendSet = new Set(me?.friends || []);
  memes = await withCommentAuthors(memes);

  const likerIds = new Set();
  for (const m of memes) for (const uid of m.like || []) if (friendSet.has(String(uid))) likerIds.add(String(uid));
  const likers = likerIds.size
    ? await User.find({ clerkId: { $in: [...likerIds] } }).select('clerkId username profilePicture').lean()
    : [];
  const likerById = new Map(likers.map(u => [u.clerkId, { clerkId: u.clerkId, username: u.username, profilePicture: u.profilePicture }]));

  return memes.map(({ like, likeCount: _lc, commentCount: _cc, ...m }) => {
    const likeArray = Array.isArray(like) ? like.filter(Boolean).map(String) : [];
    const friendIds = likeArray.filter(id => likerById.has(id));
    return {
      ...m,
      likes: likeArray.length,
      liked: likeArray.includes(userId),
      saved: savedSet.has(String(m._id)),
      hasExplanation: Boolean(m.explanation),
      friendLikes: friendIds.slice(0, 3).map(id => likerById.get(id)),
      friendLikeCount: friendIds.length,
    };
  });
}

// Feed. ?tab=fresh (newest, paginated by lastId) | trending (most liked) | saved (your collection)
app.get('/memes', requireAuth(), async (req, res) => {
  const { userId } = getAuth(req);
  const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);
  const offset = Math.min(Math.max(parseInt(req.query.offset) || 0, 0), 5000);
  const tab = ['trending', 'saved'].includes(req.query.tab) ? req.query.tab : 'fresh';
  const lastId = req.query.lastId;

  if (lastId && !validId(lastId)) {
    return res.status(400).json({ error: 'Invalid lastId' });
  }

  try {
    const me = await User.findOne({ clerkId: userId }).select('savedMemes friends').lean();
    const savedIds = (me?.savedMemes || []).map(String);

    let memes;
    if (tab === 'trending') {
      memes = await Meme.aggregate([
        { $match: { nsfw: { $ne: true } } },
        { $addFields: {
          // Older imported memes stored like as a number (0), so guard every $size.
          likeCount: { $cond: [{ $isArray: '$like' }, { $size: '$like' }, 0] },
          commentCount: { $cond: [{ $isArray: '$comments' }, { $size: '$comments' }, 0] },
        } },
        { $sort: { likeCount: -1, commentCount: -1, _id: -1 } },
        { $skip: offset },
        { $limit: limit },
      ]);
    } else if (tab === 'saved') {
      const pageIds = savedIds.slice().reverse().slice(offset, offset + limit); // newest saved first
      const docs = await Meme.find({ _id: { $in: pageIds } }).lean();
      const byId = new Map(docs.map(d => [String(d._id), d]));
      memes = pageIds.map(id => byId.get(id)).filter(Boolean);
    } else {
      const query = { nsfw: { $ne: true }, ...(lastId && { _id: { $lt: new mongoose.Types.ObjectId(lastId) } }) };
      memes = await Meme.find(query).sort({ _id: -1 }).limit(limit).lean();
    }

    const response = await shapeMemes(memes, userId, me);

    res.json({ memes: response, tab });
  } catch (err) {
    console.error('❌ /memes failed:', err?.name, err?.message);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Feature: Saved collection (toggle).
app.post('/memes/:id/save', requireAuth(), async (req, res) => {
  const { userId } = getAuth(req);
  const { id } = req.params;
  if (!validId(id)) return res.status(400).json({ error: 'Invalid meme id' });

  try {
    if (!(await Meme.exists({ _id: id }))) return res.status(404).json({ error: 'Meme not found' });
    const me = await User.findOne({ clerkId: userId }).select('savedMemes');
    if (!me) return res.status(404).json({ error: 'User not found' });

    const isSaved = me.savedMemes.some(m => String(m) === id);
    await User.updateOne(
      { clerkId: userId },
      isSaved ? { $pull: { savedMemes: id } } : { $addToSet: { savedMemes: id } }
    );
    res.json({ saved: !isSaved });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save meme' });
  }
});

// Feature: Explain this meme (AI looks at the image; answer cached on the meme).
app.post('/memes/:id/explain', requireAuth(), aiLimiter, async (req, res) => {
  const { id } = req.params;
  if (!validId(id)) return res.status(400).json({ error: 'Invalid meme id' });

  try {
    const meme = await Meme.findById(id).select('imageUrl title explanation');
    if (!meme) return res.status(404).json({ error: 'Meme not found' });
    if (meme.explanation) return res.json({ explanation: meme.explanation, cached: true });

    const result = await explainMeme(meme.imageUrl, meme.title);
    if (result.error) return res.status(502).json({ error: result.error });

    meme.explanation = result.explanation;
    await meme.save();
    res.json({ explanation: result.explanation, cached: false });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to explain meme' });
  }
});

// Feature: Meme Genie. Describe a vibe, get the best-matching memes to send.
// body: { vibe, limit? }  limit 4 (chat picker) .. 12 (feed "Genie mode").
app.post('/memes/genie', requireAuth(), aiLimiter, async (req, res) => {
  const { userId } = getAuth(req);
  const vibe = typeof req.body?.vibe === 'string' ? req.body.vibe.trim().slice(0, 120) : '';
  const maxPicks = Math.min(Math.max(parseInt(req.body?.limit) || 4, 1), 12);
  if (!vibe) return res.status(400).json({ error: 'Tell the genie a vibe first' });

  try {
    const candidates = await Meme.find({ nsfw: { $ne: true }, title: { $nin: [null, ''] } })
      .sort({ _id: -1 })
      .limit(300)
      .select('title imageUrl aiCaption')
      .lean();
    if (candidates.length === 0) return res.json({ memes: [], line: 'The feed is empty right now.' });

    const result = await pickMemesForVibe(vibe, candidates, maxPicks);
    if (result.error) return res.status(502).json({ error: result.error });

    // Cache the image descriptions Claude wrote, so later searches can use them without images.
    if (result.captions.length) {
      await Meme.bulkWrite(result.captions.map(c => ({
        updateOne: { filter: { _id: candidates[c.index]._id }, update: { $set: { aiCaption: c.caption } } },
      })));
    }

    // Return full feed posts (likes, saved, comments…) plus the reason each one fits.
    const ids = result.picks.map(p => candidates[p.index]._id);
    const whyById = new Map(result.picks.map(p => [String(candidates[p.index]._id), p.why]));
    const [docs, me] = await Promise.all([
      Meme.find({ _id: { $in: ids } }).lean(),
      User.findOne({ clerkId: userId }).select('savedMemes friends').lean(),
    ]);
    const byId = new Map(docs.map(d => [String(d._id), d]));
    const ordered = ids.map(id => byId.get(String(id))).filter(Boolean);
    const shaped = (await shapeMemes(ordered, userId, me)).map(m => ({ ...m, genieWhy: whyById.get(String(m._id)) || '' }));
    res.json({ memes: shaped, line: result.line, vibe });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'The genie failed' });
  }
});

// Feature: Humor Match. How much of your taste overlaps with a friend's (from likes).
app.get('/humor-match', requireAuth(), async (req, res) => {
  const { userId } = getAuth(req);
  const other = req.query.with;
  if (!other || other === userId) return res.status(400).json({ error: 'Friend id required' });

  try {
    const [mine, theirs] = await Promise.all([
      Meme.find({ like: userId }).select('_id').lean(),
      Meme.find({ like: other }).select('_id').lean(),
    ]);
    const mineSet = new Set(mine.map(m => String(m._id)));
    const sharedIds = theirs.filter(m => mineSet.has(String(m._id))).map(m => m._id);
    const smaller = Math.min(mine.length, theirs.length);

    const base = { myLikes: mine.length, theirLikes: theirs.length, sharedCount: sharedIds.length };
    if (smaller < 3) {
      return res.json({ ...base, score: null, label: 'Like a few more memes to unlock your match', shared: [] });
    }

    // Share of the smaller like-list that overlaps; sqrt so a handful of common laughs still registers.
    const score = Math.min(99, Math.round(Math.sqrt(sharedIds.length / smaller) * 100));
    const label =
      score >= 80 ? 'Humor twins 👯' :
      score >= 55 ? 'Same wavelength 🌊' :
      score >= 30 ? 'Plenty of shared laughs 😄' :
      score > 0 ? 'A few inside jokes 🤭' : 'Opposites attract 🧲';

    const shared = await Meme.find({ _id: { $in: sharedIds.slice(-6) } }).select('title imageUrl').lean();
    res.json({ ...base, score, label, shared });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to compute humor match' });
  }
});

// -------------------- People, profiles & friends --------------------

const FRIEND_ACTIONS = ['request', 'accept', 'decline', 'cancel', 'remove'];
const emitFriendEvent = (to, payload) => {
  try { io.to(to).emit('friend_event', payload); } catch { /* socket server not ready */ }
};

async function makeFriends(a, b) {
  await Promise.all([
    User.updateOne({ clerkId: a }, { $addToSet: { friends: b }, $pull: { incomingRequests: b, outgoingRequests: b } }),
    User.updateOne({ clerkId: b }, { $addToSet: { friends: a }, $pull: { incomingRequests: a, outgoingRequests: a } }),
  ]);
}

// POST /friends/request|accept|decline|cancel|remove  { id }
app.post('/friends/:action', requireAuth(), async (req, res) => {
  const { userId } = getAuth(req);
  const { action } = req.params;
  const otherId = req.body?.id;
  if (!FRIEND_ACTIONS.includes(action)) return res.status(404).json({ error: 'Unknown action' });
  if (typeof otherId !== 'string' || !otherId || otherId === userId) return res.status(400).json({ error: 'Valid user id required' });

  try {
    const [me, other] = await Promise.all([
      User.findOne({ clerkId: userId }).lean(),
      User.findOne({ clerkId: otherId }).select('clerkId').lean(),
    ]);
    if (!me || !other) return res.status(404).json({ error: 'User not found' });
    const relation = relationTo(me, otherId);
    const card = userCard(me);

    if (action === 'request') {
      if (relation === 'friends' || relation === 'requested') return res.json({ relation });
      if (relation === 'incoming') { // they already asked: sending back = accepting
        await makeFriends(userId, otherId);
        emitFriendEvent(otherId, { type: 'accepted', user: card });
        return res.json({ relation: 'friends' });
      }
      await Promise.all([
        User.updateOne({ clerkId: userId }, { $addToSet: { outgoingRequests: otherId } }),
        User.updateOne({ clerkId: otherId }, { $addToSet: { incomingRequests: userId } }),
      ]);
      emitFriendEvent(otherId, { type: 'request', user: card });
      return res.json({ relation: 'requested' });
    }

    if (action === 'accept') {
      if (relation !== 'incoming') return res.status(409).json({ error: 'No pending request from this user', relation });
      await makeFriends(userId, otherId);
      emitFriendEvent(otherId, { type: 'accepted', user: card });
      return res.json({ relation: 'friends' });
    }

    if (action === 'decline' || action === 'cancel') {
      // decline: they asked me; cancel: I asked them
      const [asker, target] = action === 'decline' ? [otherId, userId] : [userId, otherId];
      await Promise.all([
        User.updateOne({ clerkId: asker }, { $pull: { outgoingRequests: target } }),
        User.updateOne({ clerkId: target }, { $pull: { incomingRequests: asker } }),
      ]);
      return res.json({ relation: 'none' });
    }

    // remove
    await Promise.all([
      User.updateOne({ clerkId: userId }, { $pull: { friends: otherId } }),
      User.updateOne({ clerkId: otherId }, { $pull: { friends: userId } }),
    ]);
    res.json({ relation: 'none' });
  } catch (err) {
    console.error('friends action failed:', err);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

// Friends, pending requests and "taste twins" suggestions (people who like the same memes as you).
app.get('/friends', requireAuth(), async (req, res) => {
  const { userId } = getAuth(req);
  try {
    const me = await User.findOne({ clerkId: userId }).lean();
    if (!me) return res.status(404).json({ error: 'User not found' });

    const friendsIds = me.friends || [];
    const incomingIds = me.incomingRequests || [];
    const outgoingIds = me.outgoingRequests || [];
    const exclude = new Set([userId, ...friendsIds, ...incomingIds, ...outgoingIds]);

    // Taste twins: who liked the most of the memes I liked.
    const myLikes = await Meme.find({ like: userId }).select('_id').sort({ _id: -1 }).limit(300).lean();
    const twins = myLikes.length
      ? await Meme.aggregate([
          { $match: { _id: { $in: myLikes.map(m => m._id) } } },
          { $unwind: '$like' },
          { $match: { like: { $type: 'string', $nin: [...exclude] } } }, // skip legacy numeric/ObjectId likes
          { $group: { _id: '$like', shared: { $sum: 1 } } },
          { $sort: { shared: -1 } },
          { $limit: 8 },
        ])
      : [];
    const sharedById = new Map(twins.map(t => [t._id, t.shared]));

    // Then people I've chatted with, then newest members, to fill the list.
    const chats = await Chat.find({ participants: userId }).select('participants').sort({ updatedAt: -1 }).limit(30).lean();
    const chattedIds = [...new Set(chats.flatMap(c => c.participants))].filter(id => !exclude.has(id) && !sharedById.has(id));

    let suggestionIds = [...sharedById.keys(), ...chattedIds].slice(0, 8);
    const lookupIds = [...new Set([...friendsIds, ...incomingIds, ...outgoingIds, ...suggestionIds])];
    const users = await User.find({ clerkId: { $in: lookupIds } }).select('clerkId username profilePicture bio').lean();
    const byId = new Map(users.map(u => [u.clerkId, u]));

    if (suggestionIds.length < 8) {
      const extra = await User.find({ clerkId: { $nin: [...exclude, ...suggestionIds] } })
        .select('clerkId username profilePicture bio').sort({ createdAt: -1 }).limit(8 - suggestionIds.length).lean();
      extra.forEach(u => byId.set(u.clerkId, u));
      suggestionIds = [...suggestionIds, ...extra.map(u => u.clerkId)];
    }

    const cards = (ids) => ids.map(id => userCard(byId.get(id))).filter(Boolean);
    res.json({
      friends: cards(friendsIds),
      incoming: cards(incomingIds),
      outgoing: cards(outgoingIds),
      suggestions: suggestionIds
        .filter(id => byId.has(id))
        .map(id => ({
          ...userCard(byId.get(id)),
          sharedLikes: sharedById.get(id) || 0,
          reason: sharedById.has(id) ? 'taste' : chattedIds.includes(id) ? 'chatted' : 'new',
        })),
    });
  } catch (err) {
    console.error('/friends failed:', err);
    res.status(500).json({ error: 'Failed to load friends' });
  }
});

// Find people by username, with your relation to each.
app.get('/people', requireAuth(), async (req, res) => {
  const { userId } = getAuth(req);
  const q = String(req.query.q || '').trim().slice(0, 40);
  if (!q) return res.json({ users: [] });
  try {
    const [me, users] = await Promise.all([
      User.findOne({ clerkId: userId }).lean(),
      User.find({ username: { $regex: escapeRegex(q), $options: 'i' }, clerkId: { $ne: userId } })
        .select('clerkId username profilePicture bio').limit(20).lean(),
    ]);
    res.json({ users: users.map(u => ({ ...userCard(u), relation: relationTo(me, u.clerkId) })) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Search failed' });
  }
});

// Anyone's profile (use "me" for your own). Activity grids are visible to friends only.
app.get('/users/:id', requireAuth(), async (req, res) => {
  const { userId } = getAuth(req);
  const id = req.params.id === 'me' ? userId : req.params.id;
  try {
    const [me, user] = await Promise.all([
      User.findOne({ clerkId: userId }).lean(),
      User.findOne({ clerkId: id }).lean(),
    ]);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const relation = relationTo(me, id);
    const isSelf = relation === 'self';
    const [liked, commented, shared, received, chats] = await Promise.all([
      Meme.countDocuments({ like: id }),
      Meme.countDocuments({ 'comments.user': id }),
      Share.countDocuments({ sender: id }),
      isSelf ? Share.countDocuments({ receiver: id }) : 0,
      isSelf ? Chat.countDocuments({ participants: id }) : 0,
    ]);

    const mutualIds = isSelf ? [] : (user.friends || []).filter(f => me?.friends?.includes(f));
    const mutual = mutualIds.length
      ? await User.find({ clerkId: { $in: mutualIds.slice(0, 3) } }).select('clerkId username profilePicture').lean()
      : [];

    res.json({
      user: {
        ...userCard(user),
        createdAt: user.createdAt,
        ...(isSelf && { email: user.email }),
      },
      relation,
      canSeeActivity: isSelf || relation === 'friends',
      stats: {
        liked,
        commented,
        shared,
        friends: user.friends?.length || 0,
        ...(isSelf && {
          received,
          chats,
          saved: user.savedMemes?.length || 0,
          requests: user.incomingRequests?.length || 0,
        }),
      },
      level: laughLevel(liked + commented * 3 + shared * 2),
      mutual: { count: mutualIds.length, users: mutual.map(userCard) },
    });
  } catch (err) {
    console.error('/users/:id failed:', err);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

// A profile's grid: ?tab=liked | sent | saved (saved is private to its owner).
app.get('/users/:id/memes', requireAuth(), async (req, res) => {
  const { userId } = getAuth(req);
  const id = req.params.id === 'me' ? userId : req.params.id;
  const tab = ['liked', 'sent', 'saved'].includes(req.query.tab) ? req.query.tab : 'liked';
  const limit = Math.min(Math.max(parseInt(req.query.limit) || 12, 1), 36);
  const offset = Math.min(Math.max(parseInt(req.query.offset) || 0, 0), 5000);

  try {
    const me = await User.findOne({ clerkId: userId }).select('clerkId savedMemes friends').lean();
    const relation = relationTo(me, id);
    if (relation !== 'self' && (tab === 'saved' || relation !== 'friends')) {
      return res.status(403).json({ error: 'Become friends to see their memes', locked: true });
    }

    let memes;
    if (tab === 'liked') {
      memes = await Meme.find({ like: id }).sort({ _id: -1 }).skip(offset).limit(limit).lean();
    } else if (tab === 'sent') {
      const groups = await Share.aggregate([
        { $match: { sender: id, meme: { $ne: null } } },
        { $group: { _id: '$meme', lastSent: { $max: '$sentAt' }, times: { $sum: 1 } } },
        { $sort: { lastSent: -1 } },
        { $skip: offset },
        { $limit: limit },
      ]);
      const docs = await Meme.find({ _id: { $in: groups.map(g => g._id) } }).lean();
      const byId = new Map(docs.map(d => [String(d._id), d]));
      memes = groups.map(g => byId.get(String(g._id)) && { ...byId.get(String(g._id)), sentTimes: g.times }).filter(Boolean);
    } else {
      const owner = await User.findOne({ clerkId: id }).select('savedMemes').lean();
      const pageIds = (owner?.savedMemes || []).map(String).reverse().slice(offset, offset + limit);
      const docs = await Meme.find({ _id: { $in: pageIds } }).lean();
      const byId = new Map(docs.map(d => [String(d._id), d]));
      memes = pageIds.map(mid => byId.get(mid)).filter(Boolean);
    }

    res.json({ memes: await shapeMemes(memes, userId, me), tab, hasMore: memes.length === limit });
  } catch (err) {
    console.error('/users/:id/memes failed:', err);
    res.status(500).json({ error: 'Failed to load memes' });
  }
});

// Hits an external API: signed-in users only, and at most once every 30s globally.
let lastMemeRefresh = 0;
app.get('/refreshMemes', requireAuth(), async (_req, res) => {
  if (Date.now() - lastMemeRefresh < 30_000) return res.json({ message: "Memes refreshed recently" });
  lastMemeRefresh = Date.now();
  try {
    await fetchAndSaveMemes();
    res.json({ message: "Memes refreshed" });
  } catch (err) {
    console.error('refreshMemes failed:', err?.message);
    res.status(502).json({ error: "Couldn't fetch new memes right now" });
  }
});

// Older imported memes have like: 0 (a number). Loading those through Mongoose turned the 0 into
// "0" inside the array (inflating counts), and $addToSet/$pull fail on numbers: normalize first.
async function normalizeLikes(id) {
  await Meme.updateOne({ _id: id, like: { $not: { $type: 'array' } } }, { $set: { like: [] } });
}

// Like/unlike are single atomic updates, so two people liking at once can't overwrite each other.
async function setLike(req, res, liked) {
  const { userId } = getAuth(req);
  const id = req.body?.id;
  if (!validId(id)) return res.status(400).json({ error: "Invalid meme id" });

  try {
    await normalizeLikes(id);
    const meme = await Meme.findByIdAndUpdate(
      id,
      liked ? { $addToSet: { like: userId } } : { $pull: { like: userId } },
      { new: true, lean: true, projection: { like: 1 } }
    );
    if (!meme) return res.status(404).json({ error: "Meme not found" });
    res.json({ likes: meme.like.length, liked });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: liked ? "Failed to like meme" : "Failed to unlike meme" });
  }
}

app.post('/like', requireAuth(), (req, res) => setLike(req, res, true));
app.post('/unlike', requireAuth(), (req, res) => setLike(req, res, false));

app.post('/comment', requireAuth(), async (req, res) => {
  const { userId } = getAuth(req);
  const { id, text } = req.body;

  if (!validId(id) || typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: "Meme ID and comment text required" });

  try {
    const author = await User.findOne({ clerkId: userId }).select('username').lean();
    const commentMeme = await Meme.findByIdAndUpdate(
      id,
      { $push: { comments: { user: userId, username: author?.username || 'User', text: text.trim().slice(0, 500) } } },
      { new: true, lean: true }
    );

    if (!commentMeme) return res.status(404).json({ error: "Meme not found" });

    const [meme] = await withCommentAuthors([commentMeme]);
    res.json({ message: "Comment added", meme });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.post('/send', requireAuth(), async (req, res) => {
  const { userId } = getAuth(req);

  const validation = sendSchema.safeParse(req.body);
  if (!validation.success) return res.status(400).json({ error: "Invalid input", details: validation.error.errors });

  const { receiverId, memeid } = validation.data;

  try {
    if (!(await areFriends(userId, receiverId))) return res.status(403).json({ error: NOT_FRIENDS_MSG });
    const newShare = await Share.create({ sender: userId, receiver: receiverId, meme: memeid });
    res.json({ message: "Meme sent successfully", share: newShare });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get('/getshared', requireAuth(), async (req, res) => {
  const { userId } = getAuth(req);

  try {
    const sharedMemes = await Share.find({ receiver: userId })
      .populate('meme')
      .populate('sender', 'username profilePicture');

    res.json({ shared: sharedMemes });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch shared memes' });
  }
});

// -------------------- Socket.IO --------------------
const server = http.createServer(app);

// ✅ FIXED: Dynamic Socket.io CORS
const io = new Server(server, { 
  cors: { 
    origin: allowedOrigins,
    methods: ['GET','POST'],
    credentials: true
  } 
});

// userId -> Set of socket ids (a user can have several tabs / sockets open)
const onlineUsers = new Map();
const emitOnlineUsers = () => io.emit("online_users", [...onlineUsers.keys()]);

// Every socket must present a valid Clerk session token. The user id comes from that token,
// never from the client: before, any client could "join" someone else's room (and read their
// messages) or send messages as anyone just by passing their id.
io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('unauthorized'));
    const payload = await verifyToken(token, {
      secretKey: process.env.CLERK_SECRET_KEY,
      authorizedParties: allowedOrigins,
    });
    socket.data.userId = payload.sub;
    next();
  } catch {
    next(new Error('unauthorized'));
  }
});

const MAX_MESSAGE = 2000;

// Atomic $push (no read-modify-save, so simultaneous messages can't overwrite each other).
async function appendToChat(a, b, message) {
  const res = await Chat.updateOne({ participants: { $all: [a, b] } }, { $push: { messages: message } });
  if (res.matchedCount === 0) await Chat.create({ participants: [a, b], messages: [message] });
}

io.on("connection", (socket) => {
  const userId = socket.data.userId;
  socket.join(userId); // room per user: messages reach all of their tabs
  if (!onlineUsers.has(userId)) onlineUsers.set(userId, new Set());
  onlineUsers.get(userId).add(socket.id);
  emitOnlineUsers();

  // Kept for older clients: joining is automatic now, so this only refreshes presence.
  socket.on("join", () => socket.emit("online_users", [...onlineUsers.keys()]));

  // A page that opens later missed earlier broadcasts: let it ask for the current list.
  socket.on("get_online_users", () => socket.emit("online_users", [...onlineUsers.keys()]));

  // Both send events answer with ack({ ok }) so the client knows the message was really stored.
  socket.on("send_message", async (data = {}, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      const receiverId = typeof data.receiverId === 'string' ? data.receiverId : '';
      const text = typeof data.message === 'string' ? data.message.trim().slice(0, MAX_MESSAGE) : '';
      if (!receiverId || receiverId === userId || !text) return reply({ ok: false, error: 'invalid' });
      if (!(await areFriends(userId, receiverId))) return reply({ ok: false, error: 'not_friends', message: NOT_FRIENDS_MSG });

      const messageObj = { sender: userId, content: text, type: "text", timeStamp: new Date() };
      await appendToChat(userId, receiverId, messageObj);
      reply({ ok: true });

      const sender = await User.findOne({ clerkId: userId }).select('username profilePicture').lean();
      io.to(receiverId).emit("receive_message", {
        ...messageObj,
        senderId: userId,
        senderName: sender?.username,
        senderPicture: sender?.profilePicture
      });
    } catch (err) {
      console.error(err);
      reply({ ok: false, error: 'server' });
    }
  });

  socket.on("send_meme", async (data = {}, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      const receiverId = typeof data.receiverId === 'string' ? data.receiverId : '';
      const memeId = String(data.meme?._id || data.meme || '');
      if (!receiverId || receiverId === userId || !validId(memeId)) return reply({ ok: false, error: 'invalid' });
      if (!(await areFriends(userId, receiverId))) return reply({ ok: false, error: 'not_friends', message: NOT_FRIENDS_MSG });

      const meme = await Meme.findById(memeId).select('title imageUrl').lean();
      if (!meme) return reply({ ok: false, error: 'not_found' });

      await appendToChat(userId, receiverId, { sender: userId, meme: meme._id, type: "meme", timeStamp: new Date() });
      reply({ ok: true });

      const sender = await User.findOne({ clerkId: userId }).select('username profilePicture').lean();
      io.to(receiverId).emit("receive_meme", {
        sender: userId,
        type: "meme",
        meme,
        timeStamp: new Date(),
        senderId: userId,
        senderName: sender?.username,
        senderPicture: sender?.profilePicture
      });
    } catch (err) {
      console.error(err);
      reply({ ok: false, error: 'server' });
    }
  });

  // Tell the receiver *who* is typing, so only that chat shows the indicator.
  socket.on("typing", ({ receiverId } = {}) => {
    if (typeof receiverId !== 'string' || !receiverId) return;
    io.to(receiverId).emit("typing", { senderId: userId });
  });

  socket.on("disconnect", () => {
    const sockets = onlineUsers.get(userId);
    if (!sockets) return;
    sockets.delete(socket.id);
    if (sockets.size === 0) onlineUsers.delete(userId);
    emitOnlineUsers();
  });
});

// ✅ FIXED: Dynamic PORT for deployment
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));