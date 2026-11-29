const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { db } = require('../db');
const { PH_DB_PATH, ROOT } = require('../paths');

const LIMIT = Number(process.env.PH_DB_LIMIT || 0); // 0 = all
const RESET = String(process.env.PH_DB_RESET || '1') === '1';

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
  { slug: 'blowjob', name: 'Blowjob', sort_order: 13 },
  { slug: 'creampie', name: 'Creampie', sort_order: 14 },
  { slug: 'big-tits', name: 'Big Tits', sort_order: 15 },
];

// Map common PH category labels → our slugs
const CAT_ALIASES = {
  amateur: 'amateur',
  hardcore: 'hardcore',
  lesbian: 'lesbian',
  milf: 'milf',
  pov: 'pov',
  anal: 'anal',
  asian: 'asian',
  blonde: 'blonde',
  brunette: 'brunette',
  cosplay: 'cosplay',
  ebony: 'ebony',
  threesome: 'threesome',
  blowjob: 'blowjob',
  'big tits': 'big-tits',
  'big-tits': 'big-tits',
  creampie: 'creampie',
  'solo female': 'amateur',
  'solo-female': 'amateur',
  teen: 'amateur', // PH official category = 18+
  '18-25': 'amateur',
};

function slugifyCat(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 48);
}

function extractViewkey(iframe) {
  const m = String(iframe || '').match(/\/embed\/([a-z0-9]+)/i);
  return m ? m[1] : '';
}

function pickCategory(catField, catBySlug, ensureCat) {
  const parts = String(catField || '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const p of parts) {
    const key = p.toLowerCase();
    const alias = CAT_ALIASES[key] || CAT_ALIASES[slugifyCat(p)];
    if (alias && catBySlug[alias]) return catBySlug[alias].id;
  }
  // create from first PH category if useful
  if (parts[0]) {
    const slug = slugifyCat(parts[0]);
    if (!slug) return null;
    if (!catBySlug[slug]) {
      const row = ensureCat(slug, parts[0]);
      catBySlug[slug] = row;
    }
    return catBySlug[slug].id;
  }
  return catBySlug.amateur ? catBySlug.amateur.id : null;
}

async function importPhDb(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Fichier introuvable: ${filePath}`);
  }

  const st = fs.statSync(filePath);
  console.log(`PH DB: ${filePath}`);
  console.log(`Taille: ${(st.size / 1e9).toFixed(2)} Go | limite: ${LIMIT || 'aucune (tout)'}`);

  if (RESET) {
    console.log('Reset catalogue videos…');
    db.exec('DELETE FROM videos');
  }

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

  let nextSort = 100;
  function ensureCat(slug, name) {
    insertCat.run({ slug, name, sort_order: nextSort++ });
    const row = db.prepare('SELECT * FROM categories WHERE slug = ?').get(slug);
    return row;
  }

  const insertVideo = db.prepare(
    `INSERT INTO videos (
       title, slug, description, filename, thumb, duration_sec, views,
       category_id, tags, source, viewkey, embed_src, stars
     ) VALUES (
       @title, @slug, @description, @filename, @thumb, @duration_sec, @views,
       @category_id, @tags, @source, @viewkey, @embed_src, @stars
     )
     ON CONFLICT(slug) DO UPDATE SET
       title = excluded.title,
       thumb = excluded.thumb,
       duration_sec = excluded.duration_sec,
       views = excluded.views,
       category_id = excluded.category_id,
       tags = excluded.tags,
       embed_src = excluded.embed_src,
       stars = excluded.stars,
       source = excluded.source,
       viewkey = excluded.viewkey`
  );

  const rl = readline.createInterface({
    input: fs.createReadStream(filePath, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });

  let imported = 0;
  let skipped = 0;
  let lineNo = 0;
  const t0 = Date.now();
  const BATCH = 5000;

  db.exec('BEGIN');
  try {
    for await (const line of rl) {
      lineNo += 1;
      if (!line || line.length < 20) {
        skipped += 1;
        continue;
      }

      const fields = line.split('|');
      if (fields.length < 9) {
        skipped += 1;
        continue;
      }

      const viewkey = extractViewkey(fields[0]);
      if (!viewkey) {
        skipped += 1;
        continue;
      }

      const title = (fields[3] || '').trim() || `Video ${viewkey}`;
      const tags = (fields[4] || '').replace(/;/g, ', ');
      const stars = (fields[6] || '').replace(/;/g, ', ');
      const duration_sec = parseInt(fields[7], 10) || 0;
      const views = parseInt(fields[8], 10) || 0;
      const thumb = (fields[11] || fields[1] || '').trim();
      const embedMatch = String(fields[0]).match(/src="([^"]+)"/i);
      const embed_src = embedMatch
        ? embedMatch[1]
        : `https://www.pornhub.com/embed/${viewkey}`;

      const category_id = pickCategory(fields[5], catBySlug, ensureCat);

      insertVideo.run({
        title: title.slice(0, 300),
        slug: viewkey,
        description: stars ? `Featuring: ${stars}` : '',
        filename: '',
        thumb,
        duration_sec,
        views,
        category_id,
        tags: tags.slice(0, 500),
        source: 'phdb',
        viewkey,
        embed_src,
        stars: stars.slice(0, 300),
      });

      imported += 1;

      if (imported % BATCH === 0) {
        db.exec('COMMIT');
        db.exec('BEGIN');
        const elapsed = (Date.now() - t0) / 1000;
        const rate = Math.round(imported / Math.max(elapsed, 0.1));
        console.log(`… ${imported.toLocaleString()} importées (${rate}/s, ligne ${lineNo.toLocaleString()})`);
      }

      if (LIMIT > 0 && imported >= LIMIT) break;
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  } finally {
    rl.close();
  }

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  const total = db.prepare('SELECT COUNT(*) AS n FROM videos').get().n;
  console.log('Seed PH complete.', {
    imported,
    skipped,
    total,
    seconds: elapsed,
    file: filePath,
    projectIgnored: ROOT,
  });
}

async function main() {
  const ph = PH_DB_PATH;
  if (!fs.existsSync(ph)) {
    console.error('ERREUR: pornhub.com-db.csv introuvable.');
    console.error('Attendu:', ph);
    console.error('Définis PH_DB_PATH si besoin.');
    process.exit(1);
  }
  await importPhDb(ph);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
