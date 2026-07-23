require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const db = require('./db');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || 'binayak2026';
const PORT = process.env.PORT || 4000;
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
const CATEGORIES = ['beginner', 'intermediate', 'advanced'];
const LEVELS_PER_CATEGORY = 15;
const WPM_PASS_THRESHOLD = 15;

// ─────────────────────────────────────────────────────────────────
// DATA — loaded once into memory, saved back to disk after every write
// ─────────────────────────────────────────────────────────────────
let DATA = db.load();
function persist() { db.save(DATA); }
function nowIso() { return new Date().toISOString(); }
function nextId(seqKey) {
  const id = DATA._seq[seqKey] || 1;
  DATA._seq[seqKey] = id + 1;
  return id;
}

// Seed level_config (all enabled by default) if empty
if (DATA.levelConfig.length === 0) {
  for (const cat of CATEGORIES) {
    for (let i = 1; i <= LEVELS_PER_CATEGORY; i++) {
      DATA.levelConfig.push({ category: cat, sublevel: i, enabled: true });
    }
  }
  persist();
}

// Seed events if empty
if (DATA.events.length === 0) {
  DATA.events.push({ key: 'independence', name: 'Independence Day Competition', enabled: false });
  DATA.events.push({ key: 'republic', name: 'Republic Day Competition', enabled: false });
  persist();
}

// ─────────────────────────────────────────────────────────────────
// DATA HELPERS
// ─────────────────────────────────────────────────────────────────
function findUserByEmail(email) { return DATA.users.find(u => u.email === email); }
function findUserById(id) { return DATA.users.find(u => u.id === id); }

function createUser({ name, email, passwordHash }) {
  const user = { id: nextId('users'), name, email, passwordHash, createdAt: nowIso() };
  DATA.users.push(user);
  for (const cat of CATEGORIES) {
    DATA.progress.push({ userId: user.id, category: cat, unlockedLevel: 1, bestWpm: 0, bestAcc: 0, updatedAt: nowIso() });
  }
  persist();
  return user;
}

function getProgressMap(userId) {
  const map = {};
  for (const cat of CATEGORIES) map[cat] = { unlockedLevel: 1, bestWpm: 0, bestAcc: 0 };
  for (const row of DATA.progress) {
    if (row.userId === userId) map[row.category] = { unlockedLevel: row.unlockedLevel, bestWpm: row.bestWpm, bestAcc: row.bestAcc };
  }
  return map;
}

function upsertProgress(userId, category, unlockedLevel, bestWpm, bestAcc) {
  let row = DATA.progress.find(p => p.userId === userId && p.category === category);
  if (row) {
    row.unlockedLevel = unlockedLevel;
    row.bestWpm = bestWpm;
    row.bestAcc = bestAcc;
    row.updatedAt = nowIso();
  } else {
    DATA.progress.push({ userId, category, unlockedLevel, bestWpm, bestAcc, updatedAt: nowIso() });
  }
  persist();
}

// ─────────────────────────────────────────────────────────────────
// APP SETUP
// ─────────────────────────────────────────────────────────────────
const app = express();
app.use(cors({ origin: CORS_ORIGIN === '*' ? true : CORS_ORIGIN.split(',') }));
app.use(express.json());

function sign(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '30d' });
}

function auth(requiredRole) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Missing token' });
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      if (requiredRole && decoded.role !== requiredRole) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      req.user = decoded;
      next();
    } catch (e) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
  };
}

// Optional auth: attaches req.user if a valid token is present, but never rejects
function optionalAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (token) {
    try {
      req.user = jwt.verify(token, JWT_SECRET);
    } catch (e) {
      /* ignore invalid token, treat as guest */
    }
  }
  next();
}

// ─────────────────────────────────────────────────────────────────
// AUTH ROUTES
// ─────────────────────────────────────────────────────────────────
app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: 'name, email, and password are required' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });

  const cleanEmail = email.toLowerCase().trim();
  if (findUserByEmail(cleanEmail)) return res.status(409).json({ error: 'An account with that email already exists' });

  const passwordHash = bcrypt.hashSync(password, 10);
  const user = createUser({ name: name.trim(), email: cleanEmail, passwordHash });

  const token = sign({ sub: user.id, role: 'student', name: user.name });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email }, progress: getProgressMap(user.id) });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'email and password are required' });
  const user = findUserByEmail(email.toLowerCase().trim());
  if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  const token = sign({ sub: user.id, role: 'student', name: user.name });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email }, progress: getProgressMap(user.id) });
});

app.post('/api/admin/login', (req, res) => {
  const { passcode } = req.body || {};
  if (passcode !== ADMIN_PASSCODE) return res.status(401).json({ error: 'Incorrect passcode' });
  const token = sign({ role: 'admin' });
  res.json({ token });
});

app.get('/api/me', auth('student'), (req, res) => {
  const user = findUserById(req.user.sub);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ user: { id: user.id, name: user.name, email: user.email }, progress: getProgressMap(user.id) });
});

// ─────────────────────────────────────────────────────────────────
// LEVELS
// ─────────────────────────────────────────────────────────────────
app.get('/api/levels', optionalAuth, (req, res) => {
  const categories = {};
  for (const cat of CATEGORIES) categories[cat] = [];
  for (const row of DATA.levelConfig) categories[row.category].push({ sublevel: row.sublevel, enabled: !!row.enabled });

  let progress = null;
  if (req.user && req.user.role === 'student') progress = getProgressMap(req.user.sub);

  res.json({ categories, progress, wpmThreshold: WPM_PASS_THRESHOLD });
});

app.post('/api/progress', auth('student'), (req, res) => {
  const { category, sublevel, wpm, accuracy } = req.body || {};
  if (!CATEGORIES.includes(category)) return res.status(400).json({ error: 'Invalid category' });
  const lvl = parseInt(sublevel, 10);
  if (!Number.isInteger(lvl) || lvl < 1 || lvl > LEVELS_PER_CATEGORY) return res.status(400).json({ error: 'Invalid sublevel' });
  const wpmNum = Math.max(0, Math.round(Number(wpm) || 0));
  const accNum = Math.max(0, Math.min(100, Math.round(Number(accuracy) || 0)));

  const current = DATA.progress.find(p => p.userId === req.user.sub && p.category === category)
    || { unlockedLevel: 1, bestWpm: 0, bestAcc: 0 };

  const bestWpm = Math.max(current.bestWpm, wpmNum);
  const bestAcc = Math.max(current.bestAcc, accNum);

  let unlocked = current.unlockedLevel;
  // Only progress sequentially: passing the level you're currently allowed to attempt unlocks the next one.
  if (lvl <= unlocked && wpmNum >= WPM_PASS_THRESHOLD) {
    unlocked = Math.max(unlocked, Math.min(LEVELS_PER_CATEGORY, lvl + 1));
  }

  upsertProgress(req.user.sub, category, unlocked, bestWpm, bestAcc);

  res.json({
    category,
    unlockedLevel: unlocked,
    bestWpm,
    bestAcc,
    passed: wpmNum >= WPM_PASS_THRESHOLD,
    progress: getProgressMap(req.user.sub),
  });
});

app.get('/api/admin/levels', auth('admin'), (req, res) => {
  res.json({ levels: DATA.levelConfig });
});

app.post('/api/admin/levels/:category/:sublevel/toggle', auth('admin'), (req, res) => {
  const { category, sublevel } = req.params;
  const { enabled } = req.body || {};
  if (!CATEGORIES.includes(category)) return res.status(400).json({ error: 'Invalid category' });
  const lvl = parseInt(sublevel, 10);
  if (!Number.isInteger(lvl) || lvl < 1 || lvl > LEVELS_PER_CATEGORY) return res.status(400).json({ error: 'Invalid sublevel' });

  const row = DATA.levelConfig.find(l => l.category === category && l.sublevel === lvl);
  if (row) { row.enabled = !!enabled; persist(); }
  res.json({ ok: true });
});

// ─────────────────────────────────────────────────────────────────
// EVENTS (competitions) — students only per product spec; admin manages
// ─────────────────────────────────────────────────────────────────
app.get('/api/events', (req, res) => {
  res.json({ events: DATA.events });
});

app.post('/api/admin/events/:key/toggle', auth('admin'), (req, res) => {
  const { key } = req.params;
  const { enabled } = req.body || {};
  const row = DATA.events.find(e => e.key === key);
  if (!row) return res.status(404).json({ error: 'Unknown event' });
  row.enabled = !!enabled;
  persist();
  res.json({ ok: true });
});

// ─────────────────────────────────────────────────────────────────
// NOTICES (admin-authored scrolling marquee for guests & students)
// ─────────────────────────────────────────────────────────────────
app.get('/api/notices', (req, res) => {
  const notices = DATA.notices
    .filter(n => n.active)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ notices });
});

app.get('/api/admin/notices', auth('admin'), (req, res) => {
  const notices = [...DATA.notices].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ notices });
});

app.post('/api/admin/notices', auth('admin'), (req, res) => {
  const { text } = req.body || {};
  if (!text || !text.trim()) return res.status(400).json({ error: 'Notice text is required' });
  const notice = { id: nextId('notices'), text: text.trim(), active: true, createdAt: nowIso() };
  DATA.notices.push(notice);
  persist();
  res.json({ id: notice.id });
});

app.patch('/api/admin/notices/:id', auth('admin'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const { active } = req.body || {};
  const row = DATA.notices.find(n => n.id === id);
  if (row) { row.active = !!active; persist(); }
  res.json({ ok: true });
});

app.delete('/api/admin/notices/:id', auth('admin'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  DATA.notices = DATA.notices.filter(n => n.id !== id);
  persist();
  res.json({ ok: true });
});

// ─────────────────────────────────────────────────────────────────
// Serve the frontend (single-file app) if present in /public
// ─────────────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/health', (req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`SBCLC Typing backend listening on port ${PORT}`);
});
