(function () {
  const { api, renderHeaderActions, escapeHtml } = window.BH;

  renderHeaderActions(document.getElementById('headerActions'));

  const searchForm = document.getElementById('searchForm');
  searchForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = new FormData(e.target).get('q');
    if (q) window.location.href = `./?q=${encodeURIComponent(q)}`;
  });

  // Check admin
  api('/me')
    .then((data) => {
      if (!data.user || data.user.role !== 'admin') {
        window.location.href = './';
      }
    })
    .catch(() => {
      window.location.href = './auth.html';
    });

  // Tabs
  const tabs = {
    dashboard: document.getElementById('tabDashboard'),
    users: document.getElementById('tabUsers'),
    traffic: document.getElementById('tabTraffic'),
  };

  const navBtns = document.querySelectorAll('.admin-nav-btn');
  navBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      navBtns.forEach((b) => b.classList.toggle('active', b === btn));
      Object.entries(tabs).forEach(([key, el]) => {
        el.hidden = key !== tab;
      });
      if (tab === 'dashboard') loadDashboard();
      if (tab === 'users') loadUsers();
      if (tab === 'traffic') initTraffic();
    });
  });

  // Dashboard
  async function loadDashboard() {
    try {
      const stats = await api('/admin/stats');
      document.getElementById('statUsers').textContent = stats.users.toLocaleString();
      document.getElementById('statVideos').textContent = stats.videos.toLocaleString();
      document.getElementById('statFavorites').textContent = stats.favorites.toLocaleString();
      document.getElementById('statCategories').textContent = stats.categories;
    } catch (err) {
      console.error(err);
    }
  }

  // Users
  const usersState = { cursor: 0, loading: false, done: false, gen: 0 };
  const usersTableBody = document.getElementById('usersTableBody');
  const usersSentinel = document.getElementById('usersSentinel');
  const usersSpinner = document.getElementById('usersSpinner');
  const usersSentinelText = document.getElementById('usersSentinelText');

  async function loadUsers(gen) {
    if (gen == null) gen = ++usersState.gen;
    if (gen !== usersState.gen || usersState.loading || usersState.done) return;
    usersState.loading = true;
    usersSpinner.hidden = false;
    try {
      const params = new URLSearchParams({ limit: '50', cursor: String(usersState.cursor) });
      const data = await api(`/admin/users?${params}`);
      if (gen !== usersState.gen) return;

      data.items.forEach((u) => {
        const row = document.createElement('tr');
        row.innerHTML = `
          <td>${u.id}</td>
          <td><strong>${escapeHtml(u.username)}</strong></td>
          <td>${escapeHtml(u.email)}</td>
          <td><span class="badge badge-${u.role}">${u.role}</span></td>
          <td>${u.favorites_count || 0}</td>
          <td>${new Date(u.created_at).toLocaleDateString()}</td>
          <td>${u.banned ? '<span class="badge badge-banned">Banni</span>' : '<span class="badge badge-active">Actif</span>'}</td>
          <td class="user-actions" data-user-id="${u.id}" data-banned="${u.banned}" data-role="${u.role}"></td>
        `;
        usersTableBody.appendChild(row);
      });

      renderUserActions();

      if (data.hasMore && data.nextCursor != null) {
        usersState.cursor = data.nextCursor;
        usersSentinelText.textContent = 'Scroll pour plus…';
      } else {
        usersState.done = true;
        usersSentinelText.textContent = 'Tous les utilisateurs chargés';
      }
    } catch (err) {
      console.error(err);
      usersSentinelText.textContent = 'Erreur de chargement';
    } finally {
      usersState.loading = false;
      usersSpinner.hidden = true;
    }
  }

  function renderUserActions() {
    document.querySelectorAll('.user-actions').forEach((cell) => {
      if (cell.dataset.rendered) return;
      cell.dataset.rendered = '1';
      const userId = cell.dataset.userId;
      const banned = cell.dataset.banned === '1';
      const role = cell.dataset.role;

      if (role === 'admin') {
        cell.innerHTML = '<span style="color:var(--muted);font-size:12px">Admin</span>';
        return;
      }

      const banBtn = document.createElement('button');
      banBtn.className = 'btn btn-sm ' + (banned ? 'btn-ghost' : 'btn-danger');
      banBtn.textContent = banned ? 'Débannir' : 'Bannir';
      banBtn.addEventListener('click', () => toggleBan(userId, banned, cell));

      const delBtn = document.createElement('button');
      delBtn.className = 'btn btn-sm btn-danger';
      delBtn.textContent = 'Supprimer';
      delBtn.style.marginLeft = '6px';
      delBtn.addEventListener('click', () => deleteUser(userId, cell.closest('tr')));

      cell.appendChild(banBtn);
      cell.appendChild(delBtn);
    });
  }

  async function toggleBan(userId, currentlyBanned, cell) {
    try {
      const endpoint = currentlyBanned ? `/admin/users/${userId}/unban` : `/admin/users/${userId}/ban`;
      await api(endpoint, { method: 'POST', body: '{}' });
      location.reload();
    } catch (err) {
      alert(err.message || 'Erreur');
    }
  }

  async function deleteUser(userId, row) {
    if (!confirm('Supprimer cet utilisateur ?')) return;
    try {
      await api(`/admin/users/${userId}`, { method: 'DELETE' });
      row.remove();
    } catch (err) {
      alert(err.message || 'Erreur');
    }
  }

  const usersObserver = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) loadUsers();
    },
    { rootMargin: '300px' }
  );
  usersObserver.observe(usersSentinel);

  // Traffic
  let trafficInterval;
  function initTraffic() {
    if (trafficInterval) return;
    const canvas = document.getElementById('trafficChart');
    const ctx = canvas.getContext('2d');
    const data = Array(30).fill(0);
    const trafficNow = document.getElementById('trafficNow');

    function draw() {
      const newVal = Math.floor(Math.random() * 50) + 10;
      data.push(newVal);
      if (data.length > 30) data.shift();
      trafficNow.textContent = newVal;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#007bff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const step = canvas.width / (data.length - 1);
      data.forEach((v, i) => {
        const x = i * step;
        const y = canvas.height - (v / 60) * canvas.height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    draw();
    trafficInterval = setInterval(draw, 2000);
  }

  loadDashboard();
})();
