(function () {
  const root = document.getElementById('liveStrip');
  if (!root || !window.BH) return;

  const track = root.querySelector('.live-strip-track');
  const prevBtn = root.querySelector('[data-dir="-1"]');
  const nextBtn = root.querySelector('[data-dir="1"]');
  if (!track) return;

  function cardHtml(m) {
    const name = window.BH.escapeHtml(m.username || 'Live');
    const country = window.BH.escapeHtml((m.country || '').toUpperCase());
    const viewers = Number(m.viewers) || 0;
    const img = window.BH.escapeHtml(m.preview || '');
    const href = window.BH.escapeHtml(m.href || 'https://live.pornobscur.com');
    return `
      <a class="live-strip-card" href="${href}" target="_blank" rel="noopener noreferrer" data-live-link="1">
        <span class="live-strip-thumb">
          <img src="${img}" alt="${name}" loading="lazy" decoding="async" draggable="false" />
          <span class="live-strip-badge">LIVE</span>
          ${country ? `<span class="live-strip-country">${country}</span>` : ''}
        </span>
        <span class="live-strip-meta">
          <span class="live-strip-name">${name}</span>
          <span class="live-strip-viewers">${viewers.toLocaleString('fr-FR')} spect.</span>
        </span>
      </a>`;
  }

  function enableDragScroll(el) {
    let pointerId = null;
    let startX = 0;
    let startScroll = 0;
    let dragging = false;
    let suppressClick = false;

    el.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (e.target.closest('.live-strip-nav')) return;
        pointerId = e.pointerId;
        startX = e.clientX;
        startScroll = el.scrollLeft;
        dragging = false;
        suppressClick = false;
      },
      { passive: true }
    );

    el.addEventListener(
      'pointermove',
      (e) => {
        if (pointerId !== e.pointerId) return;
        const dx = e.clientX - startX;
        if (!dragging) {
          if (Math.abs(dx) < 10) return;
          dragging = true;
          suppressClick = true;
          el.classList.add('is-dragging');
          try {
            el.setPointerCapture(e.pointerId);
          } catch {}
        }
        el.scrollLeft = startScroll - dx;
      },
      { passive: true }
    );

    const end = (e) => {
      if (pointerId != null && e.pointerId !== pointerId) return;
      if (dragging) {
        try {
          el.releasePointerCapture(pointerId);
        } catch {}
      }
      pointerId = null;
      dragging = false;
      el.classList.remove('is-dragging');
      // keep suppressClick until the following click event
      setTimeout(() => {
        suppressClick = false;
      }, 0);
    };

    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);

    el.addEventListener(
      'click',
      (e) => {
        const link = e.target.closest('a.live-strip-card');
        if (!link) return;
        if (suppressClick || dragging) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        // Force navigation — some browsers swallow default after pointer capture
        e.preventDefault();
        window.open(link.href, '_blank', 'noopener,noreferrer');
      },
      true
    );
  }

  function scrollByPage(dir) {
    const amount = Math.max(track.clientWidth * 0.8, 220);
    track.scrollBy({ left: dir * amount, behavior: 'smooth' });
  }

  prevBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    scrollByPage(-1);
  });
  nextBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    scrollByPage(1);
  });
  enableDragScroll(track);

  async function load() {
    root.classList.add('is-loading');
    try {
      const data = await window.BH.api('/live-models?limit=36&country=fr&tag=girls');
      const models = data.models || [];
      if (!models.length) {
        root.hidden = true;
        return;
      }
      track.innerHTML = models.map(cardHtml).join('');
      root.hidden = false;
    } catch {
      root.hidden = true;
    } finally {
      root.classList.remove('is-loading');
    }
  }

  load();
})();
