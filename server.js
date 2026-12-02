const fs = require('fs');
const path = require('path');
const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const morgan = require('morgan');

// Load .env without extra dependency
(function loadEnvFile() {
  try {
    const envPath = path.join(__dirname, '.env');
    if (!fs.existsSync(envPath)) return;
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      if (!line || line.trim().startsWith('#')) continue;
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!m) continue;
      if (process.env[m[1]] != null && process.env[m[1]] !== '') continue;
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      process.env[m[1]] = v;
    }
  } catch {
    /* ignore */
  }
})();

const { db } = require('./db');
const { authLog, accessLog } = require('./logger');
const { VIDEOS_DIR, THUMBS_DIR, PUBLIC_DIR } = require('./paths');
const yoti = require('./yoti');

const PORT = Number(process.env.PORT || 3015);
const HOST = process.env.HOST || '127.0.0.1';
const SESSION_SECRET = process.env.SESSION_SECRET || 'burnhubs-local-dev-secret';
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');

function publicBaseUrl(req) {
  if (PUBLIC_BASE_URL) return PUBLIC_BASE_URL;
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').toString().split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host || `${HOST}:${PORT}`;
  return `${proto}://${host}`;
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
      secure: process.env.COOKIE_SECURE === '1' || process.env.NODE_ENV === 'production' && String(process.env.PUBLIC_BASE_URL || '').startsWith('https://'),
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
    // Gate FR désactivée pour l'instant (Yoti retiré — autre solution plus tard)
    requireAgeGate: false,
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

function cleanRawTitle(raw) {
  let s = String(raw || '').trim();
  if (!s) return 'Vidéo adulte HD';
  // Remove emojis and decorative symbols
  s = s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ');
  // Remove common studio/promo prefixes
  s = s.replace(
    /^(?:brazzers|bangbros|reality\s*kings|naughty\s*america|mofos|digital\s*playground|twistys|blacked|tushy|vixen|deeper|teamskeet|mylf|sislovesme|pervmom|familystrokes|stepsiblingscaught|bffs|nurumassage|hotwife\s*xxx|cum4k|fake\s*hostel|fake\s*taxi|public\s*agent|propertysex|pure\s*taboo|girlsway|moms\s*teach\s*sex|stepmomsteachsex)\s*[-:|–—]\s*/i,
    ''
  );
  // Remove episode codes and noisy promo tags
  s = s.replace(/\bS\d+\s*[:.]?\s*E\d+\b/gi, ' ');
  s = s.replace(/\b(?:season\s*\d+|ep\.?\s*\d+|full\s*scene+s?|free\s*video|official|exclusive|4k\s*uhd|1080p|60fps)\b/gi, ' ');
  // Collapse stretched letters (e.g. SCENEEE -> SCENE) and repeated punctuation
  s = s.replace(/([a-zA-Z])\1{2,}/g, '$1$1');
  s = s.replace(/[!?]{2,}/g, '');
  s = s.replace(/\s*[-–—|:]+\s*$/g, '');
  s = s.replace(/^\s*[-–—|:]+\s*/g, '');
  s = s.replace(/\s{2,}/g, ' ').trim();
  if (!s) return 'Vidéo adulte HD';

  // Normalize shouting ALL CAPS
  const letters = s.replace(/[^a-zA-ZÀ-ÿ]/g, '');
  const upper = s.replace(/[^A-ZÀ-Ý]/g, '');
  if (letters.length > 6 && upper.length / letters.length > 0.65) {
    s = s.toLowerCase();
  }
  s = s.charAt(0).toUpperCase() + s.slice(1);
  return s.slice(0, 110).trim();
}

const CAT_FR_LABELS = {
  amateur: 'Amateur',
  hardcore: 'Hardcore',
  lesbian: 'Lesbienne',
  milf: 'MILF',
  pov: 'POV',
  anal: 'Anal',
  asian: 'Asiatique',
  blonde: 'Blonde',
  brunette: 'Brune',
  cosplay: 'Cosplay',
  ebony: 'Ébène',
  threesome: 'Plan à 3',
  blowjob: 'Fellation',
  creampie: 'Creampie',
  'big-tits': 'Gros seins',
  french: 'Française',
  latina: 'Latina',
  mature: 'Mature',
  massage: 'Massage',
  public: 'Public',
  fetish: 'Fétiche',
  'big-ass': 'Gros cul',
};

function buildSeoTitle(row) {
  const base = cleanRawTitle(row.title);
  const catSlug = String(row.category_slug || '').toLowerCase();
  const catLabel = CAT_FR_LABELS[catSlug] || row.category_name || 'Adulte';
  const mins = Math.max(1, Math.round((Number(row.duration_sec) || 0) / 60));
  const variant = Math.abs(Number(row.id) || 0) % 5;

  const suffixes = [
    `— Vidéo ${catLabel} HD (${mins} min)`,
    `| Scène ${catLabel} gratuite`,
    `— Streaming ${catLabel} (${mins} min)`,
    `| Vidéo ${catLabel} intégrale`,
    `— Clip ${catLabel} HD`,
  ];
  const suffix = suffixes[variant];
  if (base.length + suffix.length + 1 > 135) {
    return `${base.slice(0, 130 - suffix.length).trim()} ${suffix}`;
  }
  return `${base} ${suffix}`;
}

function buildSeoDescription(row, seoTitle) {
  const catSlug = String(row.category_slug || '').toLowerCase();
  const catLabel = CAT_FR_LABELS[catSlug] || row.category_name || 'Adulte';
  const mins = Math.max(1, Math.round((Number(row.duration_sec) || 0) / 60));
  const stars = row.stars
    ? String(row.stars)
        .split(/[,;]/)
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 3)
    : [];
  const tags = row.tags
    ? String(row.tags)
        .split(/[,;]/)
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 4)
    : [];

  let desc = `Regardez « ${seoTitle} » gratuitement en streaming HD (${mins} min) dans la catégorie ${catLabel} sur Pornobscur.`;
  if (stars.length) desc += ` Avec ${stars.join(', ')}.`;
  if (tags.length) desc += ` Mots-clés : ${tags.join(', ')}.`;
  return desc;
}

function mapVideo(row) {
  const viewkey = row.viewkey || '';
  const embed =
    row.embed_src ||
    (viewkey ? `https://www.pornhub.com/embed/${viewkey}` : null);
  const seoTitle = buildSeoTitle(row);
  const seoDesc = buildSeoDescription(row, seoTitle);
  return {
    id: row.id,
    title: seoTitle,
    slug: row.slug,
    description: seoDesc,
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

// Catalogue public : toutes les vidéos Pornhub gratuites (hors abonnement Premium / Exclusive).
const PUBLIC_VIDEO_SQL = `
  v.source = 'phdb'
  AND (v.embed_src IS NULL OR v.embed_src NOT LIKE '%pornhubpremium%')
  AND (c.slug IS NULL OR c.slug NOT IN ('exclusive', 'premium'))
  AND COALESCE(v.tags, '') NOT LIKE '%premium%'
  AND COALESCE(v.title, '') NOT LIKE '%pornhub premium%'
`;

function isPublicCatalogVideo(row) {
  if (!row || row.source !== 'phdb') return false;
  if (/pornhubpremium/i.test(row.embed_src || '')) return false;
  if (row.category_slug === 'exclusive' || row.category_slug === 'premium') return false;
  if (/premium/i.test(row.tags || '')) return false;
  if (/pornhub\s*premium/i.test(row.title || '')) return false;
  return true;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'burnhubs' });
});

app.get('/api/geo', async (req, res) => {
  try {
    const ip = clientIp(req);
    const geo = await lookupGeo(ip);
    const ageVerified = Boolean(req.session.ageVerified);
    res.json({
      ...geo,
      ip: normalizeIp(ip),
      ageVerified,
      requireAgeGate: false,
      yotiConfigured: false,
    });
  } catch {
    res.json({
      country: null,
      isFrance: false,
      requireAgeGate: false,
      ageVerified: false,
      yotiConfigured: false,
      source: 'error',
      ip: null,
    });
  }
});

app.post('/api/age/yoti/start', async (req, res) => {
  try {
    const geo = await lookupGeo(clientIp(req));
    if (!geo.isFrance) {
      return res.status(400).json({ error: 'Vérification d’âge réservée aux visiteurs en France' });
    }
    if (req.session.ageVerified) {
      return res.json({ alreadyVerified: true });
    }
    if (!yoti.isConfigured()) {
      return res.status(503).json({
        error: 'Yoti non configuré. Ajoute YOTI_SDK_ID et YOTI_API_KEY dans .env',
        code: 'YOTI_NOT_CONFIGURED',
      });
    }

    const base = publicBaseUrl(req);
    const created = await yoti.createOver18Session({
      callbackUrl: `${base}/age/callback`,
      cancelUrl: `${base}/?age=cancel`,
      notificationUrl: `${base}/api/age/yoti/webhook`,
      referenceId: `po_${req.sessionID || 'anon'}_${Date.now()}`,
    });

    req.session.yotiSessionId = created.sessionId;
    res.json({
      sessionId: created.sessionId,
      launchUrl: created.launchUrl,
      expiresAt: created.expiresAt,
    });
  } catch (err) {
    console.error('[yoti:start]', err.data || err.message);
    res.status(err.status || 500).json({ error: err.message || 'Erreur Yoti' });
  }
});

app.get('/age/callback', async (req, res) => {
  const sessionId = String(req.query.sessionId || req.query.session_id || req.session.yotiSessionId || '').trim();
  if (!sessionId) {
    return res.redirect('/?age=missing');
  }

  try {
    const result = await yoti.getSessionResult(sessionId);
    const passed = yoti.isAgePassed(result);
    if (passed) {
      req.session.ageVerified = true;
      req.session.ageVerifiedAt = new Date().toISOString();
      req.session.ageMethod = result.method || 'YOTI';
      req.session.yotiEvidenceId = result.evidence_id || null;
      return res.redirect('/?age=ok');
    }
    req.session.ageVerified = false;
    return res.redirect(`/?age=fail&status=${encodeURIComponent(result.status || 'FAIL')}`);
  } catch (err) {
    console.error('[yoti:callback]', err.data || err.message);
    return res.redirect('/?age=error');
  }
});

app.post('/api/age/yoti/webhook', async (req, res) => {
  // Yoti may POST notifications; acknowledge quickly
  try {
    const sessionId = req.body?.id || req.body?.session_id || req.body?.sessionId;
    if (sessionId && req.session && req.session.yotiSessionId === sessionId) {
      const result = await yoti.getSessionResult(sessionId);
      if (yoti.isAgePassed(result)) {
        req.session.ageVerified = true;
      }
    }
  } catch (err) {
    console.error('[yoti:webhook]', err.message);
  }
  res.status(200).json({ ok: true });
});

app.get('/api/age/status', (req, res) => {
  res.json({
    ageVerified: Boolean(req.session.ageVerified),
    yotiConfigured: yoti.isConfigured(),
    method: req.session.ageMethod || null,
  });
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

app.post('/api/register', async (req, res) => {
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

let categoriesCache = { at: 0, data: null };
const CATEGORIES_CACHE_MS = 1000 * 60 * 10;

app.get('/api/categories', (_req, res) => {
  if (categoriesCache.data && Date.now() - categoriesCache.at < CATEGORIES_CACHE_MS) {
    res.set('Cache-Control', 'public, max-age=300');
    return res.json({ categories: categoriesCache.data });
  }
  const rows = db
    .prepare(
      `SELECT c.*, COUNT(v.id) AS video_count
       FROM categories c
       INNER JOIN videos v ON v.category_id = c.id
       WHERE ${PUBLIC_VIDEO_SQL}
       GROUP BY c.id
       HAVING video_count > 0
       ORDER BY c.sort_order ASC, c.name ASC`
    )
    .all();
  categoriesCache = { at: Date.now(), data: rows };
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ categories: rows });
});

const STRIPCASH_USER_ID =
  process.env.STRIPCASH_USER_ID ||
  '430ad24974b45f03fb7b09fb862a39e8c322146d411ae5b59d33a9d3185bffea';

app.get('/api/live-models', async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 36, 1), 60);
  const tag = String(req.query.tag || 'girls').trim() || 'girls';
  const country = String(req.query.country || 'fr').trim().toLowerCase();
  const qs = new URLSearchParams({
    userId: STRIPCASH_USER_ID,
    tag,
    limit: String(limit),
    language: 'fr',
  });
  if (country) qs.set('modelsCountry', country);

  async function fetchModels(params) {
    const url = `https://go.whitetrafsa.com/api/models?${params.toString()}`;
    const upstream = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'PornObscurLiveStrip/1.0' },
    });
    if (!upstream.ok) throw new Error(`upstream ${upstream.status}`);
    return upstream.json();
  }

  try {
    let data = await fetchModels(qs);
    if ((!data.models || !data.models.length) && country) {
      const fallback = new URLSearchParams(qs);
      fallback.delete('modelsCountry');
      data = await fetchModels(fallback);
    }
    const models = (data.models || []).map((m) => ({
      id: m.id,
      username: m.username,
      country: m.modelsCountry || '',
      viewers: m.viewersCount || 0,
      preview:
        m.popularSnapshotUrl ||
        m.snapshotUrl ||
        m.widgetPreviewUrl ||
        m.previewUrlThumbBig ||
        m.previewUrl ||
        '',
      href: `https://go.whitetrafsa.com/?userId=${encodeURIComponent(STRIPCASH_USER_ID)}&path=${encodeURIComponent(
        `/${m.username || ''}`
      )}&sound=off&tag=${encodeURIComponent(tag)}&landing=HomeLiveStrip`,
    }));
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ models, total: data.total || models.length });
  } catch (err) {
    res.status(502).json({ error: 'live_models_unavailable', detail: String(err.message || err) });
  }
});

app.get('/api/videos', (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 24, 1), 48);
  const cursor = Math.max(parseInt(req.query.cursor, 10) || 0, 0);
  const category = String(req.query.category || '').trim();
  const q = String(req.query.q || '').trim();
  const sort = String(req.query.sort || 'newest');
  const tag = String(req.query.tag || '').trim();

  const where = [PUBLIC_VIDEO_SQL];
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

  if (!row || !isPublicCatalogVideo(row)) return res.status(404).json({ error: 'Vidéo introuvable' });

  db.prepare('UPDATE videos SET views = views + 1 WHERE id = ?').run(row.id);
  row.views += 1;

  const related = db
    .prepare(
      `${VIDEO_SELECT}
       WHERE v.id != ? AND ${PUBLIC_VIDEO_SQL} AND (v.category_id = ? OR ? IS NULL)
       ORDER BY v.views DESC, v.id DESC
       LIMIT 8`
    )
    .all(row.id, row.category_id, row.category_id);

  res.json({ video: mapVideo(row), related: related.map(mapVideo) });
});

app.get(['/', '/index.html'], (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatIsoDuration(sec) {
  const s = Math.max(1, Number(sec) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `PT${h ? `${h}H` : ''}${m ? `${m}M` : ''}${r}S`;
}

app.get('/robots.txt', (req, res) => {
  const base = publicBaseUrl(req);
  res.type('text/plain').send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /profile',
      'Disallow: /auth',
      'Disallow: /api/',
      `Sitemap: ${base}/sitemap.xml`,
    ].join('\n') + '\n'
  );
});

let sitemapCache = { at: 0, xml: null };
const SITEMAP_CACHE_MS = 1000 * 60 * 60;

app.get('/sitemap.xml', (req, res) => {
  const base = publicBaseUrl(req);
  if (sitemapCache.xml && Date.now() - sitemapCache.at < SITEMAP_CACHE_MS) {
    res.type('application/xml').send(sitemapCache.xml);
    return;
  }
  const rows = db
    .prepare(
      `SELECT v.slug, v.created_at
       FROM videos v
       LEFT JOIN categories c ON c.id = v.category_id
       WHERE ${PUBLIC_VIDEO_SQL}
       ORDER BY v.views DESC, v.id DESC
       LIMIT 2000`
    )
    .all();

  const urls = [
    `<url><loc>${escapeHtmlAttr(base)}/</loc><changefreq>hourly</changefreq><priority>1.0</priority></url>`,
    ...rows.map(
      (r) =>
        `<url><loc>${escapeHtmlAttr(base)}/watch?v=${encodeURIComponent(r.slug)}</loc><changefreq>weekly</changefreq><priority>0.7</priority></url>`
    ),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`;
  sitemapCache = { at: Date.now(), xml };
  res.set('Cache-Control', 'public, max-age=3600');
  res.type('application/xml').send(xml);
});

app.get(['/watch', '/watch.html'], (req, res) => {
  const watchPath = path.join(PUBLIC_DIR, 'watch.html');
  const key = String(req.query.v || req.query.id || '').trim();
  if (!key) return res.sendFile(watchPath);

  const row = /^\d+$/.test(key)
    ? db.prepare(`${VIDEO_SELECT} WHERE v.id = ?`).get(Number(key))
    : db.prepare(`${VIDEO_SELECT} WHERE v.slug = ?`).get(key);

  if (!row || !isPublicCatalogVideo(row)) {
    return res.status(404).sendFile(watchPath);
  }

  const video = mapVideo(row);
  const base = publicBaseUrl(req);
  const canonical = `${base}/watch?v=${encodeURIComponent(video.slug)}`;
  const thumb = video.thumb_url && /^https?:\/\//i.test(video.thumb_url)
    ? video.thumb_url
    : `${base}/assets/logo-full.png`;

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: video.title,
    description: video.description,
    thumbnailUrl: [thumb],
    uploadDate: video.created_at || new Date().toISOString(),
    duration: formatIsoDuration(video.duration_sec),
    embedUrl: video.embed_url || undefined,
    contentUrl: canonical,
  }).replace(/</g, '\\u003c');

  const seoHead = [
    `<title>${escapeHtmlAttr(video.title)} — Pornobscur</title>`,
    `<meta name="description" content="${escapeHtmlAttr(video.description)}" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonical)}" />`,
    `<meta property="og:type" content="video.other" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(video.title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(video.description)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonical)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(thumb)}" />`,
    `<script type="application/ld+json">${jsonLd}</script>`,
  ].join('\n  ');

  try {
    let html = fs.readFileSync(watchPath, 'utf8');
    html = html.replace(/<title>[\s\S]*?<\/title>/i, seoHead);
    res.type('text/html').send(html);
  } catch {
    res.sendFile(watchPath);
  }
});

app.get(['/roomvip', '/roomvip.html'], (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'roomvip.html'));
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
  console.log(`Pornobscur → http://${HOST}:${PORT}/`);
  console.log(`Vidéos   → ${VIDEOS_DIR}`);
  authLog('server_start', { host: HOST, port: PORT, videos: VIDEOS_DIR });
});
