const path = require('path');
const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const morgan = require('morgan');
const { db } = require('./db');
const { authLog, accessLog } = require('./logger');
const { VIDEOS_DIR, THUMBS_DIR, PUBLIC_DIR } = require('./paths');

const PORT = Number(process.env.PORT || 3015);
const HOST = process.env.HOST || '127.0.0.1';
const SESSION_SECRET = process.env.SESSION_SECRET || 'burnhubs-local-dev-secret';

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
app.use('/css', express.static(path.join(PUBLIC_DIR, 'css'), { maxAge: 0, etag: false }));
app.use('/js', express.static(path.join(PUBLIC_DIR, 'js'), { maxAge: 0, etag: false }));
app.use('/videos', express.static(VIDEOS_DIR, { maxAge: '1d', acceptRanges: true }));
app.use('/thumbs', express.static(THUMBS_DIR, { maxAge: '7d' }));

function clientIp(req) {
  // Prefer nginx X-Real-IP (actual TCP peer), then X-Forwarded-For, then Express
  const realIp = req.headers['x-real-ip'] && String(req.headers['x-real-ip']).trim();
  if (realIp) return realIp;

  const xf = req.headers['x-forwarded-for'] && String(req.headers['x-forwarded-for']);
  if (xf) {
    const parts = xf.split(',').map((p) => p.trim()).filter(Boolean);
    // With trust proxy, last public hop is often the real client when proxies append
    // but nginx $proxy_add_x_forwarded_for puts client first — take first non-private
    for (const p of parts) {
      if (!isPrivateIp(p)) return p;
    }
    if (parts.length) return parts[0];
  }

  return req.ip || req.socket.remoteAddress || '';
}

const geoCache = new Map();
const GEO_TTL_MS = 1000 * 60 * 60;

function normalizeIp(ip) {
  if (!ip) return '';
  let v = String(ip).trim();
  if (v.startsWith('::ffff:')) v = v.slice(7);
  return v;
}

function isPrivateIp(ip) {
  const v = normalizeIp(ip);
  if (!v || v === '::1' || v === '127.0.0.1') return true;
  if (v.startsWith('10.') || v.startsWith('192.168.') || v.startsWith('169.254.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(v)) return true;
  return false;
}

async function lookupGeo(ip) {
  const clean = normalizeIp(ip);
  if (!clean || isPrivateIp(clean)) {
    return { country: null, isFrance: false, requireAgeGate: false, source: 'private' };
  }
  const cached = geoCache.get(clean);
  if (cached && Date.now() - cached.at < GEO_TTL_MS) return cached.data;

  let country = null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(`http://ip-api.com/json/${encodeURIComponent(clean)}?fields=status,countryCode`, {
      signal: ctrl.signal,
    });
    clearTimeout(t);
    const data = await res.json();
    if (data && data.status === 'success') country = data.countryCode || null;
  } catch {
    country = null;
  }

  const isFrance = country === 'FR';
  const out = {
    country,
    isFrance,
    // Prêt pour la vérif d'âge FR (API à brancher plus tard)
    requireAgeGate: isFrance,
    source: 'ip-api',
  };
  geoCache.set(clean, { at: Date.now(), data: out });
  return out;
}

function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Non connecté' });
  }
  const user = db.prepare('SELECT banned FROM users WHERE id = ?').get(req.session.userId);
  if (user && user.banned) {
    req.session.destroy(() => {});
    return res.status(403).json({ error: 'Compte banni' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Non connecté' });
  }
  const user = db.prepare('SELECT role, banned FROM users WHERE id = ?').get(req.session.userId);
  if (!user || user.banned) {
    return res.status(403).json({ error: 'Accès refusé' });
  }
  if (user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin requis' });
  }
  next();
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    role: row.role || 'user',
    created_at: row.created_at,
  };
}

function mediaUrl(prefix, rel) {
  if (!rel) return null;
  const raw = String(rel).trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  const encoded = raw
    .split(/[/\\]+/)
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/');
  return `${prefix}/${encoded}`;
}

function mapVideo(row) {
  const viewkey = row.viewkey || '';
  const embed =
    row.embed_src ||
    (viewkey ? `https://www.pornhub.com/embed/${viewkey}` : null);
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description || '',
    duration_sec: row.duration_sec || 0,
    views: row.views || 0,
    tags: row.tags
      ? String(row.tags)
          .split(/[,;]/)
          .map((t) => t.trim())
          .filter(Boolean)
      : [],
    stars: row.stars
      ? String(row.stars)
          .split(/[,;]/)
          .map((t) => t.trim())
          .filter(Boolean)
      : [],
    category: row.category_name
      ? { id: row.category_id, slug: row.category_slug, name: row.category_name }
      : null,
    thumb_url: mediaUrl('/thumbs', row.thumb),
    video_url: row.filename ? mediaUrl('/videos', row.filename) : null,
    embed_url: embed,
    source: row.source || 'local',
    viewkey: viewkey || null,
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

app.get('/api/geo', async (req, res) => {
  try {
    const ip = clientIp(req);
    const geo = await lookupGeo(ip);
    res.json({ ...geo, ip: normalizeIp(ip) });
  } catch {
    res.json({ country: null, isFrance: false, requireAgeGate: false, source: 'error', ip: null });
  }
});

app.get('/api/me', (req, res) => {
  if (!req.session.userId) return res.json({ user: null });
  const row = db.prepare('SELECT id, username, email, role, banned, created_at FROM users WHERE id = ?').get(req.session.userId);
  if (row && row.banned) {
    req.session.destroy(() => {});
    return res.json({ user: null });
  }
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
       WHERE v.id != ? AND (v.category_id = ? OR ? IS NULL)
       ORDER BY v.views DESC, v.id DESC
       LIMIT 8`
    )
    .all(row.id, row.category_id, row.category_id);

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

app.get(['/profile', '/profile.html'], (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'profile.html'));
});

app.get(['/admin', '/admin.html'], (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'admin.html'));
});

app.get(['/mentions-legales', '/mentions-legales.html', '/mentions'], (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'mentions-legales.html'));
});

app.get(['/cgu', '/cgu.html'], (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'cgu.html'));
});

app.get(['/confidentialite', '/confidentialite.html', '/privacy'], (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'confidentialite.html'));
});

app.get(['/dmca', '/dmca.html', '/retrait'], (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'dmca.html'));
});

// Admin API
app.get('/api/admin/stats', requireAdmin, (_req, res) => {
  const stats = {
    users: db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
    videos: db.prepare('SELECT COUNT(*) AS n FROM videos').get().n,
    favorites: db.prepare('SELECT COUNT(*) AS n FROM favorites').get().n,
    categories: db.prepare('SELECT COUNT(*) AS n FROM categories').get().n,
  };
  res.json(stats);
});

app.get('/api/admin/users', requireAdmin, (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
  const cursor = Math.max(parseInt(req.query.cursor, 10) || 0, 0);
  
  const rows = db
    .prepare(
      `SELECT id, username, email, role, banned, created_at, last_login_at,
       (SELECT COUNT(*) FROM favorites WHERE user_id = users.id) AS favorites_count
       FROM users
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(limit + 1, cursor);
  
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit);
  const nextCursor = hasMore ? cursor + limit : null;
  
  res.json({ items, nextCursor, hasMore });
});

app.post('/api/admin/users/:userId/ban', requireAdmin, (req, res) => {
  const userId = parseInt(req.params.userId, 10);
  if (!userId || userId === req.session.userId) {
    return res.status(400).json({ error: 'Action invalide' });
  }
  
  db.prepare('UPDATE users SET banned = 1 WHERE id = ?').run(userId);
  res.json({ ok: true, banned: true });
});

app.post('/api/admin/users/:userId/unban', requireAdmin, (req, res) => {
  const userId = parseInt(req.params.userId, 10);
  if (!userId) return res.status(400).json({ error: 'ID requis' });
  
  db.prepare('UPDATE users SET banned = 0 WHERE id = ?').run(userId);
  res.json({ ok: true, banned: false });
});

app.delete('/api/admin/users/:userId', requireAdmin, (req, res) => {
  const userId = parseInt(req.params.userId, 10);
  if (!userId || userId === req.session.userId) {
    return res.status(400).json({ error: 'Action invalide' });
  }
  
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  res.json({ ok: true });
});

app.post('/api/favorites/:videoId', requireAuth, (req, res) => {
  const userId = req.session.userId;
  const videoId = parseInt(req.params.videoId, 10);
  
  if (!videoId) return res.status(400).json({ error: 'ID vidéo requis' });
  
  const video = db.prepare('SELECT id FROM videos WHERE id = ?').get(videoId);
  if (!video) return res.status(404).json({ error: 'Vidéo introuvable' });
  
  try {
    db.prepare('INSERT INTO favorites (user_id, video_id) VALUES (?, ?)').run(userId, videoId);
    res.json({ ok: true, favorited: true });
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.json({ ok: true, favorited: true });
    }
    throw err;
  }
});

app.delete('/api/favorites/:videoId', requireAuth, (req, res) => {
  const userId = req.session.userId;
  const videoId = parseInt(req.params.videoId, 10);
  
  if (!videoId) return res.status(400).json({ error: 'ID vidéo requis' });
  
  db.prepare('DELETE FROM favorites WHERE user_id = ? AND video_id = ?').run(userId, videoId);
  res.json({ ok: true, favorited: false });
});

app.get('/api/favorites', requireAuth, (req, res) => {
  const userId = req.session.userId;
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 24, 1), 48);
  const cursor = Math.max(parseInt(req.query.cursor, 10) || 0, 0);
  
  const rows = db
    .prepare(
      `SELECT v.*, c.name AS category_name, c.slug AS category_slug, f.created_at AS favorited_at
       FROM favorites f
       INNER JOIN videos v ON v.id = f.video_id
       LEFT JOIN categories c ON c.id = v.category_id
       WHERE f.user_id = ?
       ORDER BY f.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(userId, limit + 1, cursor);
  
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).map(mapVideo);
  const nextCursor = hasMore ? cursor + limit : null;
  
  res.json({ items, nextCursor, hasMore });
});

app.get('/api/favorites/check/:videoId', requireAuth, (req, res) => {
  const userId = req.session.userId;
  const videoId = parseInt(req.params.videoId, 10);
  
  if (!videoId) return res.status(400).json({ error: 'ID vidéo requis' });
  
  const fav = db.prepare('SELECT id FROM favorites WHERE user_id = ? AND video_id = ?').get(userId, videoId);
  res.json({ favorited: !!fav });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Erreur serveur' });
});

app.listen(PORT, HOST, () => {
  console.log(`BurnHubs → http://${HOST}:${PORT}/`);
  console.log(`Vidéos   → ${VIDEOS_DIR}`);
  authLog('server_start', { host: HOST, port: PORT, videos: VIDEOS_DIR });
});
