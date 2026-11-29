(function () {
  const { api, videoCard, renderHeaderActions, escapeHtml } = window.BH;

  const state = {
    category: '',
    q: '',
    sort: 'popular',
    cursor: 0,
    loading: false,
    done: false,
    gen: 0,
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
    state.gen += 1;
    state.cursor = 0;
    state.done = false;
    state.loading = false;
    grid.innerHTML = '';
    updateTitle();
    loadMore(state.gen);
  }

  async function loadMore(gen) {
    if (gen == null) gen = state.gen;
    if (gen !== state.gen || state.loading || state.done) return;
    setLoading(true);
    const cursorAtStart = state.cursor;
    try {
      const params = new URLSearchParams({
        limit: '12',
        cursor: String(cursorAtStart),
        sort: state.sort,
      });
      if (state.category) params.set('category', state.category);
      if (state.q) params.set('q', state.q);

      const data = await api(`/videos?${params}`);
      if (gen !== state.gen) return;

      if (!data.items.length && cursorAtStart === 0) {
        grid.innerHTML = `<div class="empty">Aucune vidéo pour ce filtre.</div>`;
      } else {
        grid.insertAdjacentHTML('beforeend', data.items.map(videoCard).join(''));
      }

      if (data.hasMore && data.nextCursor != null) {
        state.cursor = data.nextCursor;
        sentinelText.textContent = 'Continue de scroller…';
      } else {
        state.done = true;
        sentinelText.textContent = data.items.length || cursorAtStart ? 'Fin du catalogue' : '';
      }
    } catch (err) {
      if (gen !== state.gen) return;
      sentinelText.textContent = err.message || 'Erreur de chargement';
    } finally {
      if (gen !== state.gen) return;
      setLoading(false);
      if (!state.done) {
        requestAnimationFrame(() => {
          if (gen !== state.gen) return;
          const rect = sentinel.getBoundingClientRect();
          if (rect.top < window.innerHeight + 600) loadMore(gen);
        });
      }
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
      if (entries.some((e) => e.isIntersecting)) loadMore(state.gen);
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
