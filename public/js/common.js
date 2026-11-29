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
    if (u.startsWith('http')) return u;
    return `${BASE}${u.startsWith('/') ? u : `/${u}`}`;
  }

  function videoCard(v) {
    const thumb = v.thumb_url
      ? `<img src="${mediaUrl(v.thumb_url)}" alt="" loading="lazy" />`
      : `<div style="width:100%;height:100%;background:#222"></div>`;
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
      el.innerHTML = `
        <div class="user-chip">Salut, <strong>${escapeHtml(user.username)}</strong></div>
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
  };
})();
