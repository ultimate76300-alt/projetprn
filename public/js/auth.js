(function () {
  const { api, pageUrl } = window.BH;

  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const loginError = document.getElementById('loginError');
  const registerError = document.getElementById('registerError');
  const title = document.getElementById('authTitle');
  const tabs = document.querySelectorAll('.tabs button');

  function showTab(name) {
    const isReg = name === 'register';
    loginForm.hidden = isReg;
    registerForm.hidden = !isReg;
    title.textContent = isReg ? 'Inscription' : 'Connexion';
    tabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    history.replaceState(null, '', `#${name}`);
  }

  tabs.forEach((t) => t.addEventListener('click', () => showTab(t.dataset.tab)));

  if (location.hash === '#register') showTab('register');
  else showTab('login');

  api('/me').then((data) => {
    if (data.user) window.location.href = pageUrl('');
  });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.classList.remove('show');
    const fd = new FormData(loginForm);
    try {
      await api('/login', {
        method: 'POST',
        body: JSON.stringify({
          login: fd.get('login'),
          password: fd.get('password'),
        }),
      });
      window.location.href = pageUrl('');
    } catch (err) {
      loginError.textContent = err.message;
      loginError.classList.add('show');
    }
  });

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    registerError.classList.remove('show');
    const fd = new FormData(registerForm);
    try {
      await api('/register', {
        method: 'POST',
        body: JSON.stringify({
          username: fd.get('username'),
          email: fd.get('email'),
          password: fd.get('password'),
        }),
      });
      window.location.href = pageUrl('');
    } catch (err) {
      if (err.data?.code === 'AGE_GATE_REQUIRED' || /âge|age/i.test(err.message || '')) {
        registerError.textContent = 'Vérifie ton âge (Yoti) avant de créer un compte (obligatoire en France).';
        try {
          window.BH?.startYotiAgeCheck?.();
        } catch {
          /* ignore */
        }
      } else {
        registerError.textContent = err.message;
      }
      registerError.classList.add('show');
    }
  });
})();
