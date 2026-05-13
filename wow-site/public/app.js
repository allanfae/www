const tabs = document.querySelectorAll('.tab');
const panels = document.querySelectorAll('.form-panel');
const sessionBox = document.querySelector('#session-box');
const sessionUser = document.querySelector('#session-user');
const logoutButton = document.querySelector('#logout-button');

function setMessage(form, type, text) {
  const output = form.querySelector('.form-message');
  output.className = `form-message ${type}`;
  output.textContent = text;
}

function clearMessage(form) {
  const output = form.querySelector('.form-message');
  output.className = 'form-message';
  output.textContent = '';
}

function formPayload(form) {
  return Object.fromEntries(new FormData(form).entries());
}

async function postJson(url, payload) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({
    success: false,
    message: 'Resposta invalida do servidor.'
  }));

  if (!response.ok && !data.message) {
    data.message = 'Nao foi possivel concluir a operacao.';
  }

  return data;
}

function activateTab(name) {
  tabs.forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.tab === name);
  });

  panels.forEach((panel) => {
    panel.classList.toggle('active', panel.id === `tab-${name}`);
  });
}

async function refreshSession() {
  try {
    const response = await fetch('/api/me');
    const data = await response.json();
    const active = Boolean(data.authenticated && data.account);

    sessionBox.hidden = !active;
    sessionUser.textContent = active ? data.account.username : '';
  } catch {
    sessionBox.hidden = true;
    sessionUser.textContent = '';
  }
}

async function loadConfig() {
  try {
    const response = await fetch('/api/config');
    const config = await response.json();

    document.querySelectorAll('[data-server-name]').forEach((node) => {
      node.textContent = config.serverName;
    });

  } catch {}
}

async function loadStatus() {
  const statusLabel = document.querySelector('#status-label');
  const realmName = document.querySelector('#realm-name');
  const totalAccounts = document.querySelector('#total-accounts');

  try {
    const response = await fetch('/api/status');
    const data = await response.json();
    const realm = data.realms && data.realms[0];

    statusLabel.textContent = data.online ? 'Online' : 'Offline';
    statusLabel.style.color = data.online ? 'var(--fel)' : '#ff8e7d';
    realmName.textContent = realm ? realm.name : 'Indisponivel';
    totalAccounts.textContent = Number(data.total_accounts || 0).toLocaleString('pt-BR');
  } catch {
    statusLabel.textContent = 'Offline';
    statusLabel.style.color = '#ff8e7d';
    realmName.textContent = 'Indisponivel';
    totalAccounts.textContent = '0';
  }
}

tabs.forEach((tab) => {
  tab.addEventListener('click', () => activateTab(tab.dataset.tab));
});

document.querySelectorAll('form[data-form]').forEach((form) => {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearMessage(form);

    const submit = form.querySelector('button[type="submit"]');
    const originalText = submit.textContent;
    const action = form.dataset.form;
    const endpoint = {
      register: '/api/register',
      login: '/api/login',
      recovery: '/api/password-recovery'
    }[action];

    submit.disabled = true;
    submit.textContent = 'Aguarde...';

    try {
      const data = await postJson(endpoint, formPayload(form));
      setMessage(form, data.success ? 'success' : 'error', data.message);

      if (data.success) {
        if (action === 'login') await refreshSession();
        if (action !== 'login') form.reset();
        if (action === 'register') await loadStatus();
      }
    } catch {
      setMessage(form, 'error', 'Erro de conexao com o servidor.');
    } finally {
      submit.disabled = false;
      submit.textContent = originalText;
    }
  });
});

logoutButton.addEventListener('click', async () => {
  await postJson('/api/logout', {});
  await refreshSession();
});

loadConfig();
loadStatus();
refreshSession();
setInterval(loadStatus, 30_000);
