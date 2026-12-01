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

  const LIVE_URL = 'https://live.pornobscur.com';

  function enhanceSiteHeader() {
    const header = document.querySelector('.site-header');
    if (!header || header.dataset.enhanced === '1') return;
    header.dataset.enhanced = '1';

    const brand = header.querySelector('.brand');
    const search = header.querySelector('.search-wrap');
    const actions = header.querySelector('.header-actions') || header.querySelector('#headerActions');
    if (!brand) return;

    const left = document.createElement('div');
    left.className = 'header-left';

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'nav-toggle';
    toggle.id = 'navToggle';
    toggle.setAttribute('aria-label', 'Ouvrir ou fermer les catégories');
    toggle.innerHTML = '☰';

    const nav = document.createElement('nav');
    nav.className = 'header-nav';
    nav.innerHTML = `
      <a class="nav-live" href="${LIVE_URL}" target="_blank" rel="noopener noreferrer">
        <span class="live-dot" aria-hidden="true"></span>
        <span>LIVE</span>
      </a>
      <a class="nav-videos" href="${pageUrl('')}">Vidéos</a>
    `;

    left.appendChild(toggle);
    left.appendChild(brand);
    left.appendChild(nav);

    header.innerHTML = '';
    header.appendChild(left);
    if (search) header.appendChild(search);
    if (actions) header.appendChild(actions);

    setupSidebarToggle(toggle);
  }

  function setupSidebarToggle(toggle) {
    const layout = document.querySelector('.layout');
    const sidebar = document.querySelector('.sidebar');
    if (!toggle || !layout || !sidebar) {
      toggle?.setAttribute('hidden', '');
      return;
    }

    let backdrop = layout.querySelector('.sidebar-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.className = 'sidebar-backdrop';
      backdrop.addEventListener('click', () => setSidebarCollapsed(true));
      layout.appendChild(backdrop);
    }

    const storageKey = 'bh_sidebar_collapsed';
    const prefersNarrow = () => window.matchMedia('(max-width: 960px)').matches;

    function setSidebarCollapsed(collapsed) {
      layout.classList.toggle('sidebar-collapsed', collapsed);
      toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      try {
        if (!prefersNarrow()) localStorage.setItem(storageKey, collapsed ? '1' : '0');
      } catch {}
    }

    let initial = prefersNarrow();
    try {
      if (!prefersNarrow()) initial = localStorage.getItem(storageKey) === '1';
    } catch {}
    setSidebarCollapsed(initial);

    toggle.addEventListener('click', () => {
      setSidebarCollapsed(!layout.classList.contains('sidebar-collapsed'));
    });

    window.addEventListener('resize', () => {
      if (prefersNarrow()) setSidebarCollapsed(true);
    });
  }

  async function renderHeaderActions(el) {
    enhanceSiteHeader();
    el = el || document.getElementById('headerActions') || document.querySelector('.header-actions');
    if (!el) return;
    let user = null;
    try {
      const data = await api('/me');
      user = data.user;
    } catch {
      user = null;
    }

    const liveBtn = `<a class="btn btn-live-cta" href="${LIVE_URL}" target="_blank" rel="noopener noreferrer"><span>Live Cams</span></a>`;

    if (user) {
      const adminLink = user.role === 'admin' ? `<a class="btn btn-ghost" href="${pageUrl('admin.html')}"><span>Admin</span></a>` : '';
      el.innerHTML = `
        ${liveBtn}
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
        ${liveBtn}
        <a class="btn btn-light" href="${pageUrl('auth.html')}#register"><span>Créer un compte</span></a>
        <a class="btn btn-ghost" href="${pageUrl('auth.html')}"><span>Connexion</span></a>
      `;
    }
  }

  let geoPromise = null;
  let geoState = null;

  async function getGeo(force = false) {
    if (!force && geoState) return geoState;
    if (force) {
      geoState = null;
      geoPromise = null;
    }
    if (!geoPromise) {
      geoPromise = api('/geo')
        .then((g) => {
          geoState = g || { country: null, isFrance: false, requireAgeGate: false, ageVerified: false };
          applyFranceContentRules(geoState);
          return geoState;
        })
        .catch(() => {
          geoState = { country: null, isFrance: false, requireAgeGate: false, ageVerified: false };
          applyFranceContentRules(geoState);
          return geoState;
        });
    }
    return geoPromise;
  }

  function clearAgeUi() {
    document.body.classList.remove('thumbs-blur-fr', 'has-age-banner', 'has-age-modal');
    document.getElementById('ageBannerFr')?.remove();
    document.getElementById('ageGateModal')?.remove();
  }

  function applyFranceContentRules(geo) {
    if (!geo?.isFrance || geo.ageVerified || !geo.requireAgeGate) {
      clearAgeUi();
      if (geo?.isFrance && geo.ageVerified) {
        document.body.classList.add('age-verified-fr');
      } else {
        document.body.classList.remove('age-verified-fr');
      }
      return;
    }
    document.body.classList.remove('age-verified-fr');
    document.body.classList.add('thumbs-blur-fr');
    renderAgeBanner(geo);
    renderAgeGateModal(geo);
  }

  async function startYotiAgeCheck() {
    const btn = document.querySelector('#ageGateStartBtn, #ageBannerVerifyBtn');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Redirection Yoti…';
    }
    try {
      const data = await api('/age/yoti/start', { method: 'POST', body: '{}' });
      if (data.alreadyVerified) {
        await getGeo(true);
        location.href = pageUrl('') + '?age=ok';
        return;
      }
      if (!data.launchUrl) throw new Error('URL Yoti manquante');
      window.location.href = data.launchUrl;
    } catch (err) {
      alert(err.message || 'Impossible de lancer Yoti');
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Vérifier mon âge (Yoti)';
      }
    }
  }

  function renderAgeBanner(geo) {
    let bar = document.getElementById('ageBannerFr');
    if (!geo?.requireAgeGate) {
      bar?.remove();
      document.body.classList.remove('has-age-banner');
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'ageBannerFr';
      bar.className = 'age-banner-fr';
      document.body.appendChild(bar);
    }
    bar.innerHTML = `
      <strong>18+</strong>
      <span>France — vérification d’âge requise (miniatures floutées)</span>
      <button type="button" class="btn btn-primary" id="ageBannerVerifyBtn">Vérifier mon âge (Yoti)</button>
      <a href="${pageUrl('mentions-legales.html')}">Mentions légales</a>
    `;
    document.body.classList.add('has-age-banner');
    bar.querySelector('#ageBannerVerifyBtn')?.addEventListener('click', startYotiAgeCheck);
  }

  function renderAgeGateModal(geo) {
    if (!geo?.requireAgeGate) {
      document.getElementById('ageGateModal')?.remove();
      document.body.classList.remove('has-age-modal');
      return;
    }
    if (sessionStorage.getItem('po_age_modal_dismissed') === '1') return;
    if (document.getElementById('ageGateModal')) return;

    const modal = document.createElement('div');
    modal.id = 'ageGateModal';
    modal.className = 'age-gate-modal';
    modal.innerHTML = `
      <div class="age-gate-card" role="dialog" aria-modal="true" aria-labelledby="ageGateTitle">
        <h2 id="ageGateTitle">Accès réservé aux adultes</h2>
        <p>Vous semblez naviguer depuis la <strong>France</strong>. La loi impose une vérification d’âge avant l’accès aux contenus adultes.</p>
        <p class="age-gate-note">Les miniatures restent floutées jusqu’à validation via <strong>Yoti</strong>.</p>
        <div class="age-gate-actions">
          <button type="button" class="btn btn-primary" id="ageGateStartBtn">Vérifier mon âge (Yoti)</button>
          <button type="button" class="btn btn-ghost" id="ageGateLaterBtn">Continuer flouté</button>
        </div>
        ${geo.yotiConfigured ? '' : '<p class="age-gate-warn">Yoti n’est pas encore configuré côté serveur (clés manquantes).</p>'}
      </div>
    `;
    document.body.appendChild(modal);
    document.body.classList.add('has-age-modal');
    modal.querySelector('#ageGateStartBtn')?.addEventListener('click', startYotiAgeCheck);
    modal.querySelector('#ageGateLaterBtn')?.addEventListener('click', () => {
      sessionStorage.setItem('po_age_modal_dismissed', '1');
      modal.remove();
      document.body.classList.remove('has-age-modal');
    });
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

    const ageLine = geo.isFrance
      ? (geo.ageVerified
        ? `<p class="footer-brand footer-18">Âge vérifié — contenu adulte (18+)</p>`
        : `<p class="footer-brand footer-18">Porn Obscur — contenu réservé aux adultes (18+)</p>`)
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

  // Retour Yoti (?age=ok|fail|...)
  const ageParam = new URLSearchParams(location.search).get('age');
  if (ageParam) {
    getGeo(true).then(() => {
      if (ageParam === 'ok') sessionStorage.removeItem('po_age_modal_dismissed');
      const url = new URL(location.href);
      url.searchParams.delete('age');
      url.searchParams.delete('status');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    });
  }

  function bootUi() {
    enhanceSiteHeader();
    renderSiteFooter();
    const actions = document.getElementById('headerActions');
    if (actions && !actions.dataset.bound) {
      actions.dataset.bound = '1';
      renderHeaderActions(actions);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootUi);
  } else {
    bootUi();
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
    startYotiAgeCheck,
    get geo() {
      return geoState;
    },
  };

  getGeo();
})();
