(function () {
  const path = window.location.pathname;
  const baseMatch = path.match(/^(.*\/burnhubs)(?:\/|$)/);
  const BASE = baseMatch ? baseMatch[1] : '';

  function apiUrl(p) {
    return `${BASE}/api${p.startsWith('/') ? p : `/${p}`}`;
  }

  function pageUrl(p) {
    const clean = p.replace(/^\.\//, '').replace(/^\//, '');
    return `${BASE}/${clean}`;
  }

  async function api(path, options = {}) {
    const res = await fetch(apiUrl(path), {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'Erreur réseau');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function formatDuration(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const m = Math.floor(s / 60);
    const r = s % 60;
    if (m >= 60) {
      const h = Math.floor(m / 60);
      const mm = m % 60;
      return `${h}:${String(mm).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
    }
    return `${m}:${String(r).padStart(2, '0')}`;
  }

  function formatViews(n) {
    const v = Number(n) || 0;
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M vues`;
    if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K vues`;
    return `${v} vues`;
  }

  function mediaUrl(u) {
    if (!u) return '';
    if (u.startsWith('http')) {
      // Encode parentheses for CDN paths like (m=...)(mh=...)
      try {
        const url = new URL(u);
        url.pathname = url.pathname
          .split('/')
          .map((seg) => {
            if (!seg) return seg;
            try {
              return encodeURIComponent(decodeURIComponent(seg));
            } catch {
              return encodeURIComponent(seg);
            }
          })
          .join('/');
        return url.toString();
      } catch {
        return u.replace(/\(/g, '%28').replace(/\)/g, '%29');
      }
    }
    return `${BASE}${u.startsWith('/') ? u : `/${u}`}`;
  }

  function videoCard(v) {
    const thumb = v.thumb_url
      ? `<img src="${mediaUrl(v.thumb_url)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.classList.add('thumb-broken');this.removeAttribute('src')" />`
      : `<div class="thumb-fallback"></div>`;
    return `
      <a class="card" href="${pageUrl(`watch.html?v=${encodeURIComponent(v.slug || v.id)}`)}">
        <div class="thumb">
          ${thumb}
          <span class="duration">${formatDuration(v.duration_sec)}</span>
        </div>
        <div class="card-meta">
          <div class="card-title">${escapeHtml(v.title)}</div>
          <div class="card-sub">
            ${v.category ? `<span class="cat">${escapeHtml(v.category.name)}</span>` : ''}
            <span>${formatViews(v.views)}</span>
          </div>
        </div>
      </a>
    `;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function renderHeaderActions(el) {
    if (!el) return;
    let user = null;
    try {
      const data = await api('/me');
      user = data.user;
    } catch {
      user = null;
    }

    if (user) {
      const adminLink = user.role === 'admin' ? `<a class="btn btn-primary" href="${pageUrl('admin.html')}"><span>Admin Panel</span></a>` : '';
      el.innerHTML = `
        ${adminLink}
        <a class="btn btn-ghost" href="${pageUrl('profile.html')}"><span>Mon Profil</span></a>
        <button class="btn btn-ghost" type="button" id="logoutBtn"><span>Déconnexion</span></button>
      `;
      el.querySelector('#logoutBtn')?.addEventListener('click', async () => {
        await api('/logout', { method: 'POST', body: '{}' });
        window.location.href = pageUrl('auth.html');
      });
    } else {
      el.innerHTML = `
        <a class="btn btn-ghost" href="${pageUrl('auth.html')}"><span>Connexion</span></a>
        <a class="btn btn-primary" href="${pageUrl('auth.html')}#register"><span>Inscription</span></a>
      `;
    }
  }

  let geoPromise = null;
  let geoState = null;

  async function getGeo() {
    if (geoState) return geoState;
    if (!geoPromise) {
      geoPromise = api('/geo')
        .then((g) => {
          geoState = g || { country: null, isFrance: false, requireAgeGate: false };
          applyFranceContentRules(geoState);
          return geoState;
        })
        .catch(() => {
          geoState = { country: null, isFrance: false, requireAgeGate: false };
          return geoState;
        });
    }
    return geoPromise;
  }

  function applyFranceContentRules(geo) {
    if (!geo?.isFrance) {
      document.body.classList.remove('thumbs-blur-fr', 'has-age-banner');
      document.getElementById('ageBannerFr')?.remove();
      return;
    }
    document.body.classList.add('thumbs-blur-fr');
  }

  function renderAgeBanner(geo) {
    const existing = document.getElementById('ageBannerFr');
    if (!geo?.isFrance) {
      existing?.remove();
      document.body.classList.remove('has-age-banner');
      return;
    }
    document.body.classList.add('thumbs-blur-fr');
    if (existing) return;
    const bar = document.createElement('div');
    bar.id = 'ageBannerFr';
    bar.className = 'age-banner-fr';
    bar.innerHTML = `
      <strong>18+</strong>
      <span>Contenu réservé aux adultes — miniatures floutées (France)</span>
      <a href="${pageUrl('mentions-legales.html')}">Mentions légales</a>
    `;
    document.body.appendChild(bar);
    document.body.classList.add('has-age-banner');
  }

  async function renderSiteFooter(el) {
    let target = el || document.getElementById('siteFooter');
    if (!target) {
      target = document.createElement('footer');
      target.className = 'site-footer';
      target.id = 'siteFooter';
      document.body.appendChild(target);
    }

    const geo = await getGeo();
    renderAgeBanner(geo);

    const ageLine = geo.isFrance
      ? `<p class="footer-brand footer-18">Porn Obscur — contenu réservé aux adultes (18+)</p>`
      : '';

    target.innerHTML = `
      <div class="site-footer-inner">
        ${ageLine}
        <nav class="footer-links">
          <a href="${pageUrl('mentions-legales.html')}">Mentions légales</a>
          <a href="${pageUrl('cgu.html')}">CGU</a>
          <a href="${pageUrl('confidentialite.html')}">Confidentialité</a>
          <a href="${pageUrl('dmca.html')}">DMCA / Retrait</a>
          <a href="mailto:desyntoxs@gmail.com">Contact</a>
        </nav>
        <p class="footer-copy">© ${new Date().getFullYear()} DSY — pornobscur.com · pornobscur.fr</p>
      </div>
    `;
    target.dataset.isFrance = geo.isFrance ? '1' : '0';
    return geo;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => renderSiteFooter());
  } else {
    renderSiteFooter();
  }

  window.BH = {
    BASE,
    api,
    apiUrl,
    pageUrl,
    mediaUrl,
    formatDuration,
    formatViews,
    videoCard,
    escapeHtml,
    renderHeaderActions,
    renderSiteFooter,
    getGeo,
    get geo() {
      return geoState;
    },
  };

  // Appliquer le flou FR le plus tôt possible
  getGeo();
})();
