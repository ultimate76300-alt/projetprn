(function () {
  const { api, videoCard, renderHeaderActions, escapeHtml } = window.BH;

  const state = {
    category: '',
    q: '',
    sort: 'newest',
    cursor: 0,
    loading: false,
    done: false,
  };

  const grid = document.getElementById('videoGrid');
  const sentinel = document.getElementById('sentinel');
  const spinner = document.getElementById('spinner');
  const sentinelText = document.getElementById('sentinelText');
  const catList = document.getElementById('catList');
  const mobileCats = document.getElementById('mobileCats');
  const pageTitle = document.getElementById('pageTitle');
  const sortSelect = document.getElementById('sortSelect');
  const searchForm = document.getElementById('searchForm');
  const qInput = document.getElementById('q');

  renderHeaderActions(document.getElementById('headerActions'));

  function setLoading(on) {
    state.loading = on;
    spinner.hidden = !on;
    if (on) sentinelText.textContent = 'Chargement…';
  }

  function updateTitle() {
    if (state.q) {
      pageTitle.textContent = `Recherche: ${state.q}`;
    } else if (state.category) {
      const active = document.querySelector('.cat-list button.active, .mobile-cats button.active');
      pageTitle.textContent = active ? active.dataset.name || state.category : state.category;
    } else {
      pageTitle.textContent = 'Toutes les vidéos';
    }
  }

  function resetAndLoad() {
    state.cursor = 0;
    state.done = false;
    grid.innerHTML = '';
    updateTitle();
    loadMore();
  }

  async function loadMore() {
    if (state.loading || state.done) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        limit: '12',
        cursor: String(state.cursor),
        sort: state.sort,
      });
      if (state.category) params.set('category', state.category);
      if (state.q) params.set('q', state.q);

      const data = await api(`/videos?${params}`);
      if (!data.items.length && state.cursor === 0) {
        grid.innerHTML = `<div class="empty">Aucune vidéo pour ce filtre.</div>`;
      } else {
        const html = data.items.map(videoCard).join('');
        grid.insertAdjacentHTML('beforeend', html);
      }

      if (data.hasMore && data.nextCursor != null) {
        state.cursor = data.nextCursor;
        sentinelText.textContent = 'Continue de scroller…';
      } else {
        state.done = true;
        sentinelText.textContent = data.items.length || state.cursor ? 'Fin du catalogue' : '';
      }
    } catch (err) {
      sentinelText.textContent = err.message || 'Erreur de chargement';
    } finally {
      setLoading(false);
    }
  }

  function renderCategories(categories) {
    const allBtn = `
      <li><button type="button" data-slug="" data-name="Toutes les vidéos" class="${!state.category ? 'active' : ''}">
        <span>Toutes</span><span class="count">${categories.reduce((s, c) => s + (c.video_count || 0), 0)}</span>
      </button></li>`;
    catList.innerHTML =
      allBtn +
      categories
        .map(
          (c) => `
      <li><button type="button" data-slug="${escapeHtml(c.slug)}" data-name="${escapeHtml(c.name)}" class="${
            state.category === c.slug ? 'active' : ''
          }">
        <span>${escapeHtml(c.name)}</span><span class="count">${c.video_count || 0}</span>
      </button></li>`
        )
        .join('');

    mobileCats.innerHTML =
      `<button type="button" data-slug="" data-name="Toutes" class="${!state.category ? 'active' : ''}">Toutes</button>` +
      categories
        .map(
          (c) =>
            `<button type="button" data-slug="${escapeHtml(c.slug)}" data-name="${escapeHtml(c.name)}" class="${
              state.category === c.slug ? 'active' : ''
            }">${escapeHtml(c.name)}</button>`
        )
        .join('');

    function onCatClick(btn) {
      state.category = btn.dataset.slug || '';
      document.querySelectorAll('.cat-list button, .mobile-cats button').forEach((b) => {
        b.classList.toggle('active', (b.dataset.slug || '') === state.category);
      });
      resetAndLoad();
    }

    catList.querySelectorAll('button').forEach((btn) => btn.addEventListener('click', () => onCatClick(btn)));
    mobileCats.querySelectorAll('button').forEach((btn) => btn.addEventListener('click', () => onCatClick(btn)));
  }

  sortSelect.addEventListener('change', () => {
    state.sort = sortSelect.value;
    resetAndLoad();
  });

  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    state.q = qInput.value.trim();
    resetAndLoad();
  });

  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) loadMore();
    },
    { rootMargin: '600px 0px' }
  );
  observer.observe(sentinel);

  api('/categories')
    .then((data) => renderCategories(data.categories || []))
    .catch(() => {
      catList.innerHTML = '<li style="color:var(--muted);padding:8px">Catégories indisponibles</li>';
    })
    .finally(() => resetAndLoad());
})();
