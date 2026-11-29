const path = require('path');
const fs = require('fs');
const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const morgan = require('morgan');
const { db } = require('./db');
const { authLog, accessLog, LOG_DIR } = require('./logger');

const PORT = Number(process.env.PORT || 3015);
const SESSION_SECRET = process.env.SESSION_SECRET || 'burnhubs-change-me-in-prod';
const VIDEOS_DIR = path.join(__dirname, 'videos');
const THUMBS_DIR = path.join(__dirname, 'thumbs');
const PUBLIC_DIR = path.join(__dirname, 'public');

for (const dir of [VIDEOS_DIR, THUMBS_DIR, LOG_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

const app = express();
app.set('trust proxy', 1);

app.use(
  morgan('combined', {
    stream: {
      write: (msg) => accessLog(msg.trim()),
    },
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(
  session({
    name: 'bh.sid',
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 24 * 14,
      secure: false,
    },
  })
);

app.use('/assets', express.static(path.join(PUBLIC_DIR, 'assets'), { maxAge: '7d' }));
app.use('/css', express.static(path.join(PUBLIC_DIR, 'css'), { maxAge: '1h' }));
app.use('/js', express.static(path.join(PUBLIC_DIR, 'js'), { maxAge: '1h' }));
app.use('/videos', express.static(VIDEOS_DIR, { maxAge: '1d', acceptRanges: true }));
app.use('/thumbs', express.static(THUMBS_DIR, { maxAge: '7d' }));

function clientIp(req) {
  return (
    (req.headers['x-forwarded-for'] && String(req.headers['x-forwarded-for']).split(',')[0].trim()) ||
    req.ip ||
    req.socket.remoteAddress ||
    ''
  );
}

function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Non connecté' });
  }
  next();
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    created_at: row.created_at,
  };
}

function mapVideo(row) {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description || '',
    duration_sec: row.duration_sec || 0,
    views: row.views || 0,
    tags: row.tags ? String(row.tags).split(',').map((t) => t.trim()).filter(Boolean) : [],
    category: row.category_name
      ? { id: row.category_id, slug: row.category_slug, name: row.category_name }
      : null,
    thumb_url: row.thumb ? `/thumbs/${row.thumb}` : null,
    video_url: `/videos/${row.filename}`,
    created_at: row.created_at,
  };
}

const VIDEO_SELECT = `
  SELECT v.*, c.name AS category_name, c.slug AS category_slug
  FROM videos v
  LEFT JOIN categories c ON c.id = v.category_id
`;

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'burnhubs' });
});

app.get('/api/me', (req, res) => {
  if (!req.session.userId) return res.json({ user: null });
  const row = db.prepare('SELECT id, username, email, created_at FROM users WHERE id = ?').get(req.session.userId);
  res.json({ user: publicUser(row) });
});

app.post('/api/register', (req, res) => {
  const username = String(req.body.username || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const ip = clientIp(req);

  if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
    authLog('register_fail', { reason: 'bad_username', ip, username });
    return res.status(400).json({ error: 'Pseudo: 3-24 caractères (lettres, chiffres, _)' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    authLog('register_fail', { reason: 'bad_email', ip, username });
    return res.status(400).json({ error: 'Email invalide' });
  }
  if (password.length < 6) {
    authLog('register_fail', { reason: 'weak_password', ip, username });
    return res.status(400).json({ error: 'Mot de passe: minimum 6 caractères' });
  }

  const exists = db
    .prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE')
    .get(username, email);
  if (exists) {
    authLog('register_fail', { reason: 'exists', ip, username, email });
    return res.status(409).json({ error: 'Pseudo ou email déjà utilisé' });
  }

  const password_hash = bcrypt.hashSync(password, 10);
  const info = db
    .prepare('INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)')
    .run(username, email, password_hash);

  req.session.userId = info.lastInsertRowid;
  req.session.username = username;
  authLog('register_ok', { userId: info.lastInsertRowid, username, email, ip });
  res.status(201).json({
    user: { id: info.lastInsertRowid, username, email, created_at: new Date().toISOString() },
  });
});

app.post('/api/login', (req, res) => {
  const login = String(req.body.login || req.body.username || '').trim();
  const password = String(req.body.password || '');
  const ip = clientIp(req);

  if (!login || !password) {
    authLog('login_fail', { reason: 'missing_fields', ip });
    return res.status(400).json({ error: 'Identifiants requis' });
  }

  const row = db
    .prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE')
    .get(login, login.toLowerCase());

  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    authLog('login_fail', { reason: 'invalid', ip, login });
    return res.status(401).json({ error: 'Identifiants incorrects' });
  }

  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(row.id);
  req.session.userId = row.id;
  req.session.username = row.username;
  authLog('login_ok', { userId: row.id, username: row.username, ip });
  res.json({ user: publicUser(row) });
});

app.post('/api/logout', (req, res) => {
  const username = req.session.username;
  const userId = req.session.userId;
  const ip = clientIp(req);
  req.session.destroy(() => {
    authLog('logout', { userId, username, ip });
    res.clearCookie('bh.sid');
    res.json({ ok: true });
  });
});

app.get('/api/categories', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT c.*, COUNT(v.id) AS video_count
       FROM categories c
       LEFT JOIN videos v ON v.category_id = c.id
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.name ASC`
    )
    .all();
  res.json({ categories: rows });
});

app.get('/api/videos', (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 24, 1), 48);
  const cursor = Math.max(parseInt(req.query.cursor, 10) || 0, 0);
  const category = String(req.query.category || '').trim();
  const q = String(req.query.q || '').trim();
  const sort = String(req.query.sort || 'newest');
  const tag = String(req.query.tag || '').trim();

  const where = [];
  const params = [];

  if (category) {
    where.push('c.slug = ?');
    params.push(category);
  }
  if (q) {
    where.push('(v.title LIKE ? OR v.tags LIKE ? OR v.description LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (tag) {
    where.push('v.tags LIKE ?');
    params.push(`%${tag}%`);
  }

  let orderBy = 'v.created_at DESC, v.id DESC';
  if (sort === 'popular') orderBy = 'v.views DESC, v.id DESC';
  if (sort === 'longest') orderBy = 'v.duration_sec DESC, v.id DESC';

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `${VIDEO_SELECT}
       ${whereSql}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit + 1, cursor);

  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).map(mapVideo);
  const nextCursor = hasMore ? cursor + limit : null;

  res.json({
    items,
    nextCursor,
    hasMore,
  });
});

app.get('/api/videos/:idOrSlug', (req, res) => {
  const key = req.params.idOrSlug;
  const row = /^\d+$/.test(key)
    ? db.prepare(`${VIDEO_SELECT} WHERE v.id = ?`).get(Number(key))
    : db.prepare(`${VIDEO_SELECT} WHERE v.slug = ?`).get(key);

  if (!row) return res.status(404).json({ error: 'Vidéo introuvable' });

  db.prepare('UPDATE videos SET views = views + 1 WHERE id = ?').run(row.id);
  row.views += 1;

  const related = db
    .prepare(
      `${VIDEO_SELECT}
       WHERE v.id != ? AND (v.category_id = ? OR v.category_id IS NOT NULL)
       ORDER BY RANDOM()
       LIMIT 8`
    )
    .all(row.id, row.category_id);

  res.json({ video: mapVideo(row), related: related.map(mapVideo) });
});

app.get(['/', '/index.html'], (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.get(['/watch', '/watch.html'], (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'watch.html'));
});

app.get(['/auth', '/auth.html', '/login', '/login.html', '/register'], (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'auth.html'));
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Erreur serveur' });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`BurnHubs listening on 127.0.0.1:${PORT}`);
  authLog('server_start', { port: PORT });
});
