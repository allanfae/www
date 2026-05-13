const ITEMS = [
  {
    itemId: 6948,
    name: 'Hearthstone',
    desc: 'Pedra de Regresso.',
    quality: 'common',
    chance: 40,
    icon: 'https://wow.zamimg.com/images/wow/icons/large/inv_misc_rune_01.jpg'
  },
  {
    itemId: 4306,
    name: 'Silk Cloth',
    desc: 'Tecido incomum.',
    quality: 'uncommon',
    chance: 30,
    icon: 'https://wow.zamimg.com/images/wow/icons/large/inv_fabric_silk_03.jpg'
  },
  {
    itemId: 17063,
    name: 'Band of Accuria',
    desc: 'Anel raro.',
    quality: 'rare',
    chance: 18,
    icon: 'https://wow.zamimg.com/images/wow/icons/large/inv_jewelry_ring_15.jpg'
  },
  {
    itemId: 18832,
    name: 'Brutality Blade',
    desc: 'Espada épica.',
    quality: 'epic',
    chance: 9,
    icon: 'https://wow.zamimg.com/images/wow/icons/large/inv_sword_48.jpg'
  },
  {
    itemId: 19019,
    name: 'Thunderfury',
    desc: 'Espada lendária.',
    quality: 'legendary',
    chance: 3,
    icon: 'https://wow.zamimg.com/images/wow/icons/large/inv_sword_39.jpg'
  }
];

const TRACK_CARDS = 50;
const SPIN_DURATION = 5000;
const SPIN_COST = 10;

let spinning = false;

const spinBtn = document.getElementById('spin-btn');
const buyCoinsButton = document.getElementById('buy-coins-button');
const userCoins = document.getElementById('user-coins');
const authWarning = document.getElementById('roleta-auth-warning');
const roletaMessage = document.getElementById('roleta-message');

function postJson(url, payload) {
  return fetch(url, {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }).then(async (response) => {
    const data = await response.json().catch(() => ({ success: false, message: 'Resposta invalida do servidor.' }));
    if (!response.ok && !data.message) {
      data.message = 'Nao foi possivel concluir a operacao.';
    }
    return data;
  });
}

function updateBalance(balance) {
  if (userCoins) {
    userCoins.textContent = Number(balance || 0).toLocaleString('pt-BR');
  }
}

function showMessage(text, type = 'error') {
  if (!roletaMessage) return;
  roletaMessage.textContent = text;
  roletaMessage.className = `roleta-message ${type}`;
}

function clearMessage() {
  if (roletaMessage) {
    roletaMessage.textContent = '';
    roletaMessage.className = 'roleta-message';
  }
}

async function refreshSession() {
  try {
    const response = await fetch('/api/me', {
      credentials: 'include',
      cache: 'no-store'
    });
    const data = await response.json();

    if (data.authenticated && data.account) {
      if (authWarning) authWarning.hidden = true;
      if (spinBtn) spinBtn.disabled = false;
      if (buyCoinsButton) buyCoinsButton.disabled = false;
      updateBalance(data.account.credits || 0);
      return true;
    }
  } catch (err) {
    console.error('Erro ao verificar sessao:', err);
  }

  if (authWarning) authWarning.hidden = false;
  if (spinBtn) spinBtn.disabled = true;
  if (buyCoinsButton) buyCoinsButton.disabled = true;
  updateBalance(0);
  return false;
}

function buildCard(item) {
  const li = document.createElement('li');
  li.className = `track-card quality-${item.quality}`;
  li.innerHTML = `
    <img src="${item.icon}" alt="${item.name}">
    <span class="card-name">${item.name}</span>
  `;
  return li;
}

function renderItemsGrid() {
  const list = document.getElementById('items-list');
  if (!list) return;
  list.innerHTML = '';
  const total = ITEMS.reduce((sum, item) => sum + item.chance, 0);

  for (const item of ITEMS) {
    const percent = ((item.chance / total) * 100).toFixed(1);
    const li = document.createElement('li');
    li.className = `item-card quality-${item.quality}`;
    li.innerHTML = `
      <img src="${item.icon}" alt="${item.name}">
      <strong>${item.name}</strong>
      <span class="item-quality">${item.quality.toUpperCase()}</span>
      <span class="item-chance">${percent}%</span>
      <p>${item.desc}</p>
    `;
    list.appendChild(li);
  }
}

function weightedRandom(items) {
  const totalWeight = items.reduce((sum, item) => sum + item.chance, 0);
  let random = Math.random() * totalWeight;
  for (const item of items) {
    random -= item.chance;
    if (random <= 0) return item;
  }
  return items[0];
}

function buildTrack(winner) {
  const track = document.getElementById('roleta-track');
  if (!track) return { track: null, targetIndex: 0 };
  track.innerHTML = '';
  const targetIndex = Math.floor(TRACK_CARDS * 0.75);

  for (let i = 0; i < TRACK_CARDS; i++) {
    let item;
    if (i === targetIndex) {
      item = winner;
    } else if (i === targetIndex - 1 || i === targetIndex + 1) {
      item = weightedRandom(ITEMS);
    } else {
      item = ITEMS[Math.floor(Math.random() * ITEMS.length)];
    }
    track.appendChild(buildCard(item));
  }

  return { track, targetIndex };
}

function hideResult() {
  const result = document.getElementById('roleta-result');
  if (result) result.hidden = true;
}

function showResult(item) {
  const wrap = document.getElementById('roleta-result');
  if (!wrap) return;
  document.getElementById('result-icon').src = item.icon;
  document.getElementById('result-icon').alt = item.name;
  const qualityLabel = document.getElementById('result-quality');
  qualityLabel.textContent = item.quality.toUpperCase();
  qualityLabel.className = `result-quality quality-${item.quality}`;
  document.getElementById('result-name').textContent = item.name;
  document.getElementById('result-desc').textContent = item.desc;
  wrap.hidden = false;
}

async function buyCredits() {
  if (!buyCoinsButton) return;
  buyCoinsButton.disabled = true;
  buyCoinsButton.textContent = 'Aguarde...';
  clearMessage();

  const data = await postJson('/api/credits/purchase', {});
  if (data.success) {
    updateBalance(data.balance || 0);
    showMessage(data.message || 'Creditado com sucesso.', 'success');
  } else {
    showMessage(data.message || 'Erro ao comprar creditos.', 'error');
  }

  buyCoinsButton.disabled = false;
  buyCoinsButton.textContent = 'Adicionar 50 coins';
}

async function spin() {
  if (spinning || !spinBtn) return;
  spinning = true;
  spinBtn.disabled = true;
  clearMessage();
  hideResult();

  const response = await postJson('/api/roulette/spin', {});
  if (!response.success) {
    showMessage(response.message || 'Falha ao girar a roleta.', 'error');
    spinning = false;
    spinBtn.disabled = false;
    return;
  }

  if (response.balance !== undefined) {
    updateBalance(response.balance);
  }

  const winner = response.item;
  const { track, targetIndex } = buildTrack(winner);
  if (!track) {
    showMessage('Erro interno da roleta.', 'error');
    spinning = false;
    spinBtn.disabled = false;
    return;
  }

  const winnerElement = track.children[targetIndex];
  const container = track.parentElement;
  const winnerLeft = winnerElement.offsetLeft;
  const winnerWidth = winnerElement.offsetWidth;
  const containerCenter = container.offsetWidth / 2;
  const offset = winnerLeft - containerCenter + winnerWidth / 2;

  track.style.transition = 'none';
  track.style.transform = 'translateX(0px)';
  track.offsetHeight;

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      track.style.transition = `transform ${SPIN_DURATION}ms cubic-bezier(0.12, 0, 0.2, 1)`;
      track.style.transform = `translateX(-${offset}px)`;
    });
  });

  setTimeout(() => {
    showResult(winner);
    spinning = false;
    spinBtn.disabled = false;
  }, SPIN_DURATION + 200);
}

async function init() {
  renderItemsGrid();
  buildTrack();
  await refreshSession();

  if (spinBtn) {
    spinBtn.addEventListener('click', spin);
  }

  if (buyCoinsButton) {
    buyCoinsButton.addEventListener('click', buyCredits);
  }

  const closeBtn = document.getElementById('result-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', hideResult);
  }
}

document.addEventListener('DOMContentLoaded', init);