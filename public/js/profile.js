(function () {
  const { api, videoCard, renderHeaderActions } = window.BH;

  const state = {
    cursor: 0,
    loading: false,
    done: false,
    gen: 0,
  };

  const grid = document.getElementById('favoritesGrid');
  const sentinel = document.getElementById('sentinel');
  const spinner = document.getElementById('spinner');
  const sentinelText = document.getElementById('sentinelText');
  const profileUsername = document.getElementById('profileUsername');
  const profileEmail = document.getElementById('profileEmail');
  const searchForm = document.getElementById('searchForm');

  renderHeaderActions(document.getElementById('headerActions'));

  searchForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = new FormData(e.target).get('q');
    if (q) window.location.href = `./?q=${encodeURIComponent(q)}`;
  });

  function setLoading(on) {
    state.loading = on;
    spinner.hidden = !on;
    if (on) sentinelText.textContent = 'Chargement…';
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
      });

      const data = await api(`/favorites?${params}`);
      if (gen !== state.gen) return;

      if (!data.items.length && cursorAtStart === 0) {
        grid.innerHTML = `<div class="empty">Aucun favori pour le moment.<br><a href="./">Découvre des vidéos</a></div>`;
      } else {
        grid.insertAdjacentHTML('beforeend', data.items.map(videoCard).join(''));
      }

      if (data.hasMore && data.nextCursor != null) {
        state.cursor = data.nextCursor;
        sentinelText.textContent = 'Continue de scroller…';
      } else {
        state.done = true;
        sentinelText.textContent = data.items.length || cursorAtStart ? 'Fin de tes favoris' : '';
      }
    } catch (err) {
      if (gen !== state.gen) return;
      if (err.status === 401) {
        window.location.href = './auth.html';
        return;
      }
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

  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) loadMore(state.gen);
    },
    { rootMargin: '600px 0px' }
  );
  observer.observe(sentinel);

  api('/me')
    .then((data) => {
      if (!data.user) {
        window.location.href = './auth.html';
        return;
      }
      profileUsername.textContent = `Profil de ${data.user.username}`;
      profileEmail.textContent = data.user.email;
    })
    .catch(() => {
      window.location.href = './auth.html';
    })
    .finally(() => loadMore(state.gen));
})();
