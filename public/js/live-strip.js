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
      <a class="live-strip-card" href="${href}" target="_blank" rel="noopener noreferrer">
        <span class="live-strip-thumb">
          <img src="${img}" alt="${name}" loading="lazy" decoding="async" />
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
    let down = false;
    let startX = 0;
    let startScroll = 0;
    let moved = false;

    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      down = true;
      moved = false;
      startX = e.clientX;
      startScroll = el.scrollLeft;
      el.setPointerCapture(e.pointerId);
      el.classList.add('is-dragging');
    });
    el.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 4) moved = true;
      el.scrollLeft = startScroll - dx;
    });
    const end = () => {
      down = false;
      el.classList.remove('is-dragging');
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('click', (e) => {
      if (moved) {
        e.preventDefault();
        e.stopPropagation();
        moved = false;
      }
    }, true);
  }

  function scrollByPage(dir) {
    const amount = Math.max(track.clientWidth * 0.8, 220);
    track.scrollBy({ left: dir * amount, behavior: 'smooth' });
  }

  prevBtn?.addEventListener('click', () => scrollByPage(-1));
  nextBtn?.addEventListener('click', () => scrollByPage(1));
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
