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
  const title = document.getElementById('videoTitle');
  const stats = document.getElementById('videoStats');
  const desc = document.getElementById('videoDesc');
  const tags = document.getElementById('videoTags');
  const related = document.getElementById('relatedList');

  api(`/videos/${encodeURIComponent(id)}`)
    .then((data) => {
      const v = data.video;
      document.title = `${v.title} — BurnHubs`;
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
      player.src = mediaUrl(v.video_url);
      if (v.thumb_url) player.poster = mediaUrl(v.thumb_url);

      related.innerHTML = (data.related || [])
        .map(
          (r) => `
        <a class="card" href="${pageUrl(`watch.html?v=${encodeURIComponent(r.slug || r.id)}`)}">
          <div class="thumb">
            ${
              r.thumb_url
                ? `<img src="${mediaUrl(r.thumb_url)}" alt="" loading="lazy" />`
                : '<div style="width:100%;height:100%;background:#222"></div>'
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
