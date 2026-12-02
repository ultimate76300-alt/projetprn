(function () {
  const {
    api,
    mediaUrl,
    pageUrl,
    formatDuration,
    formatViews,
    escapeHtml,
    renderHeaderActions,
  } = window.BH;

  renderHeaderActions(document.getElementById('headerActions'));

  const params = new URLSearchParams(location.search);
  const id = params.get('v') || params.get('id');
  if (!id) {
    location.href = pageUrl('');
    return;
  }

  const player = document.getElementById('player');
  const embedPlayer = document.getElementById('embedPlayer');
  const playerShell = document.querySelector('.player-shell');
  const title = document.getElementById('videoTitle');
  const stats = document.getElementById('videoStats');
  const desc = document.getElementById('videoDesc');
  const tags = document.getElementById('videoTags');
  const related = document.getElementById('relatedList');
  const favoriteBtn = document.getElementById('favoriteBtn');
  const favBtnText = document.getElementById('favBtnText');

  let currentVideoId = null;
  let isFavorited = false;

  async function toggleFavorite() {
    if (!currentVideoId) return;
    try {
      favoriteBtn.disabled = true;
      if (isFavorited) {
        await api(`/favorites/${currentVideoId}`, { method: 'DELETE' });
        isFavorited = false;
        favBtnText.textContent = '♥ Ajouter aux favoris';
      } else {
        await api(`/favorites/${currentVideoId}`, { method: 'POST', body: '{}' });
        isFavorited = true;
        favBtnText.textContent = '♥ Retirer des favoris';
      }
    } catch (err) {
      if (err.status === 401) {
        window.location.href = pageUrl('auth.html');
      }
    } finally {
      favoriteBtn.disabled = false;
    }
  }

  favoriteBtn?.addEventListener('click', toggleFavorite);

  function showEl(el) {
    if (!el) return;
    el.hidden = false;
    el.removeAttribute('hidden');
    el.style.display = '';
  }

  function hideEl(el) {
    if (!el) return;
    el.hidden = true;
    el.setAttribute('hidden', '');
  }

  function phWatchUrl(viewkey) {
    return `https://www.pornhub.com/view_video.php?viewkey=${encodeURIComponent(viewkey)}`;
  }

  function phEmbedUrl(viewkey, embedUrl) {
    if (embedUrl && /^https?:\/\//i.test(embedUrl)) return embedUrl;
    return `https://www.pornhub.com/embed/${encodeURIComponent(viewkey)}`;
  }


  api(`/videos/${encodeURIComponent(id)}`)
    .then(async (data) => {
      const v = data.video;
      currentVideoId = v.id;
      document.title = `${v.title} — Pornobscur`;
      title.textContent = v.title;
      desc.textContent = v.description || '';
      stats.innerHTML = `
        <span>${formatViews(v.views)}</span>
        <span>${formatDuration(v.duration_sec)}</span>
        ${v.category ? `<span>${escapeHtml(v.category.name)}</span>` : ''}
      `;
      tags.innerHTML = (v.tags || [])
        .map((t) => `<span class="tag">${escapeHtml(t)}</span>`)
        .join('');

      const viewkey = v.viewkey || v.slug;

      // Check si favori
      try {
        const favCheck = await api(`/favorites/check/${v.id}`);
        isFavorited = favCheck.favorited;
        favBtnText.textContent = isFavorited ? '♥ Retirer des favoris' : '♥ Ajouter aux favoris';
        showEl(favoriteBtn);
      } catch (err) {
        // User pas connecté, on cache le bouton
        hideEl(favoriteBtn);
      }

      if (v.embed_url || viewkey) {
        hideEl(player);
        player.removeAttribute('src');
        const src = phEmbedUrl(viewkey, v.embed_url);
        showEl(embedPlayer);
        embedPlayer.src = 'about:blank';
        requestAnimationFrame(() => {
          embedPlayer.src = src;
        });
        if (playerShell) playerShell.classList.add('is-embed');
      } else if (v.video_url) {
        hideEl(embedPlayer);
        embedPlayer.removeAttribute('src');
        showEl(player);
        player.src = mediaUrl(v.video_url);
        if (v.thumb_url) player.poster = mediaUrl(v.thumb_url);
      }

      related.innerHTML = (data.related || [])
        .map(
          (r) => `
        <a class="card" href="${pageUrl(`watch.html?v=${encodeURIComponent(r.slug || r.id)}`)}">
          <div class="thumb">
            ${
              r.thumb_url
                ? `<img src="${mediaUrl(r.thumb_url)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.classList.add('thumb-broken');this.removeAttribute('src')" />`
                : '<div class="thumb-fallback"></div>'
            }
            <span class="duration">${formatDuration(r.duration_sec)}</span>
          </div>
          <div class="card-meta">
            <div class="card-title">${escapeHtml(r.title)}</div>
            <div class="card-sub"><span>${formatViews(r.views)}</span></div>
          </div>
        </a>`
        )
        .join('');
    })
    .catch(() => {
      title.textContent = 'Vidéo introuvable';
      desc.textContent = 'Cette vidéo n’existe pas ou a été retirée.';
    });
})();
