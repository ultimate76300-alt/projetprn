const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { db } = require('../db');
const { VIDEOS_DIR, THUMBS_DIR } = require('../paths');

const VIDEOS = VIDEOS_DIR;
const THUMBS = THUMBS_DIR;
const SKIP_DEMO = String(process.env.SKIP_DEMO || '') === '1';

const CATEGORIES = [
  { slug: 'amateur', name: 'Amateur', sort_order: 1 },
  { slug: 'hardcore', name: 'Hardcore', sort_order: 2 },
  { slug: 'lesbian', name: 'Lesbian', sort_order: 3 },
  { slug: 'milf', name: 'MILF', sort_order: 4 },
  { slug: 'pov', name: 'POV', sort_order: 5 },
  { slug: 'anal', name: 'Anal', sort_order: 6 },
  { slug: 'asian', name: 'Asian', sort_order: 7 },
  { slug: 'blonde', name: 'Blonde', sort_order: 8 },
  { slug: 'brunette', name: 'Brunette', sort_order: 9 },
  { slug: 'cosplay', name: 'Cosplay', sort_order: 10 },
  { slug: 'ebony', name: 'Ebony', sort_order: 11 },
  { slug: 'threesome', name: 'Threesome', sort_order: 12 },
];

const DEMO_VIDEOS = [
  { title: 'Midnight Heat — Studio Cut', category: 'hardcore', tags: 'hd,studio,night', color: '0x1a1a2e', accent: '0x007bff' },
  { title: 'Apartment Amateur Night', category: 'amateur', tags: 'amateur,real,hd', color: '0x2d132c', accent: '0xff4d6d' },
  { title: 'Soft Lights Lesbian Session', category: 'lesbian', tags: 'lesbian,soft,hd', color: '0x1b4332', accent: '0x95d5b2' },
  { title: 'Office MILF After Hours', category: 'milf', tags: 'milf,office', color: '0x3d0c11', accent: '0xf4a261' },
  { title: 'POV Bedroom Cam', category: 'pov', tags: 'pov,cam', color: '0x0d1b2a', accent: '0x00b4d8' },
  { title: 'Backdoor Blue Room', category: 'anal', tags: 'anal,hd', color: '0x240046', accent: '0x7b2cbf' },
  { title: 'Tokyo Neon Nights', category: 'asian', tags: 'asian,neon', color: '0x10002b', accent: '0xff006e' },
  { title: 'Golden Hour Blonde', category: 'blonde', tags: 'blonde,outdoor', color: '0x3a2e00', accent: '0xffd60a' },
  { title: 'Brunette Lounge Take', category: 'brunette', tags: 'brunette,lounge', color: '0x1c1917', accent: '0xa8dadc' },
  { title: 'Fox Cosplay Set', category: 'cosplay', tags: 'cosplay,fantasy', color: '0x1a0f0a', accent: '0xe85d04' },
  { title: 'Ebony Glow Session', category: 'ebony', tags: 'ebony,glow', color: '0x0b090a', accent: '0xf72585' },
  { title: 'Triple Play Cut', category: 'threesome', tags: 'threesome,hd', color: '0x14213d', accent: '0xfca311' },
  { title: 'Weekend Amateur Raw', category: 'amateur', tags: 'amateur,raw', color: '0x22223b', accent: '0x4cc9f0' },
  { title: 'Hardcore Peak Edit', category: 'hardcore', tags: 'hardcore,edit', color: '0x1d0202', accent: '0xe63946' },
  { title: 'Lesbian Rain Window', category: 'lesbian', tags: 'lesbian,mood', color: '0x001219', accent: '0x00f5d4' },
  { title: 'MILF Kitchen Flirt', category: 'milf', tags: 'milf,home', color: '0x2b2d42', accent: '0xef233c' },
  { title: 'POV Shower Cam', category: 'pov', tags: 'pov,shower', color: '0x0a9396', accent: '0xee9b00' },
  { title: 'Anal Studio Blue', category: 'anal', tags: 'anal,studio', color: '0x03045e', accent: '0x48cae4' },
  { title: 'Asian Hotel Room', category: 'asian', tags: 'asian,hotel', color: '0x1b263b', accent: '0xe0aaff' },
  { title: 'Blonde Poolside Cut', category: 'blonde', tags: 'blonde,pool', color: '0x0077b6', accent: '0xffdd00' },
  { title: 'Brunette Night Drive', category: 'brunette', tags: 'brunette,night', color: '0x212529', accent: '0x748cab' },
  { title: 'Nurse Cosplay Take', category: 'cosplay', tags: 'cosplay,role', color: '0x2d6a4f', accent: '0xffffff' },
  { title: 'Ebony Mirror Set', category: 'ebony', tags: 'ebony,mirror', color: '0x111111', accent: '0xffba08' },
  { title: 'Threesome Couch Edit', category: 'threesome', tags: 'threesome,couch', color: '0x4a1942', accent: '0xff85a1' },
];

function slugify(title, idx) {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') +
    '-' +
    (idx + 1)
  );
}

function hasFfmpeg() {
  try {
    execSync('ffmpeg -version', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function ensureDemoMp4(filename, color, accent, label) {
  const out = path.join(VIDEOS, filename);
  if (fs.existsSync(out) && fs.statSync(out).size > 1000) return;
  if (!hasFfmpeg()) {
    console.warn('ffmpeg absent — skip demo', filename);
    return;
  }
  const safe = String(label).replace(/'/g, "\\'");
  const cmd = [
    'ffmpeg -y -hide_banner -loglevel error',
    `-f lavfi -i color=c=${color}:s=1280x720:d=8`,
    `-f lavfi -i sine=frequency=220:duration=8`,
    `-vf "drawbox=x=40:y=40:w=400:h=90:color=${accent}@0.85:t=fill,drawtext=text='${safe}':fontcolor=white:fontsize=36:x=60:y=65"`,
    '-c:v libx264 -pix_fmt yuv420p -c:a aac -shortest',
    `"${out}"`,
  ].join(' ');
  execSync(cmd, { stdio: 'inherit' });
}

function ensureThumb(videoFile, thumbFile) {
  const src = path.join(VIDEOS, videoFile);
  const out = path.join(THUMBS, thumbFile);
  if (!fs.existsSync(src)) return;
  if (fs.existsSync(out) && fs.statSync(out).size > 500) return;
  if (!hasFfmpeg()) return;
  try {
    execSync(
      `ffmpeg -y -hide_banner -loglevel error -ss 1 -i "${src}" -frames:v 1 -q:v 3 "${out}"`,
      { stdio: 'inherit' }
    );
  } catch {
    // ignore
  }
}

function listVideoFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    let st;
    try {
      st = fs.statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) continue;
    if (/\.(mp4|webm|mkv|mov)$/i.test(name)) out.push(name);
  }
  return out;
}

console.log('Videos dir:', VIDEOS);
console.log('Seeding categories…');
const insertCat = db.prepare(
  `INSERT INTO categories (slug, name, sort_order)
   VALUES (@slug, @name, @sort_order)
   ON CONFLICT(slug) DO UPDATE SET name = excluded.name, sort_order = excluded.sort_order`
);
for (const c of CATEGORIES) insertCat.run(c);

const catBySlug = Object.fromEntries(
  db.prepare('SELECT * FROM categories').all().map((c) => [c.slug, c])
);

const existingFiles = new Set(listVideoFiles(VIDEOS));
const userVideosPresent = [...existingFiles].some((f) => !/-(\d+)\.mp4$/i.test(f) || !f.includes('edit'));
const shouldDemo = !SKIP_DEMO && existingFiles.size === 0;

const insertVideo = db.prepare(
  `INSERT INTO videos (title, slug, description, filename, thumb, duration_sec, views, category_id, tags, source)
   VALUES (@title, @slug, @description, @filename, @thumb, @duration_sec, @views, @category_id, @tags, @source)
   ON CONFLICT(slug) DO UPDATE SET
     title = excluded.title,
     description = excluded.description,
     filename = excluded.filename,
     thumb = excluded.thumb,
     duration_sec = excluded.duration_sec,
     category_id = excluded.category_id,
     tags = excluded.tags,
     source = excluded.source`
);

if (shouldDemo) {
  console.log('No videos found — generating demo placeholders…');
  DEMO_VIDEOS.forEach((demo, idx) => {
    const slug = slugify(demo.title, idx);
    const filename = `${slug}.mp4`;
    const thumb = `${slug}.jpg`;
    ensureDemoMp4(filename, demo.color, demo.accent, 'BURN HUBS');
    ensureThumb(filename, thumb);
    if (!fs.existsSync(path.join(VIDEOS, filename))) return;
    const cat = catBySlug[demo.category];
    insertVideo.run({
      title: demo.title,
      slug,
      description: 'Clip démo BurnHubs',
      filename,
      thumb: fs.existsSync(path.join(THUMBS, thumb)) ? thumb : '',
      duration_sec: 8,
      views: Math.floor(Math.random() * 50000) + 100,
      category_id: cat ? cat.id : null,
      tags: demo.tags,
      source: 'demo',
    });
  });
} else {
  console.log('Using existing videos in', VIDEOS, `(skip demo=${SKIP_DEMO || userVideosPresent})`);
}

const existingDb = new Set(db.prepare('SELECT filename FROM videos').all().map((r) => r.filename));
const files = listVideoFiles(VIDEOS);
let imported = 0;
files.forEach((file, idx) => {
  if (existingDb.has(file)) return;
  const base = path.parse(file).name;
  const slug = slugify(base, idx + Date.now() % 1000);
  const thumb = `${slug}.jpg`;
  ensureThumb(file, thumb);
  insertVideo.run({
    title: base.replace(/[-_]+/g, ' '),
    slug,
    description: 'Importé depuis le dossier vidéos local',
    filename: file,
    thumb: fs.existsSync(path.join(THUMBS, thumb)) ? thumb : '',
    duration_sec: 0,
    views: 0,
    category_id: catBySlug.amateur ? catBySlug.amateur.id : null,
    tags: 'import',
    source: 'local',
  });
  imported += 1;
  console.log('Imported', file);
});

console.log('Seed complete.', {
  videos: db.prepare('SELECT COUNT(*) AS n FROM videos').get().n,
  imported,
  dir: VIDEOS,
});
