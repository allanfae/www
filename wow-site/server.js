const crypto = require('crypto');
const express = require('express');
const mysql = require('mysql2/promise');
const session = require('express-session');
const path = require('path');
const http = require('http');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

function loadEnv() {
  try {
    const envPath = path.join(__dirname, '.env');
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      const [key, ...rest] = trimmed.split('=');
      if (key && rest.length && !process.env[key.trim()]) {
        process.env[key.trim()] = rest.join('=').trim();
      }
    }
  } catch {}
}

loadEnv();

const dbConfig = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'mangos',
  password: process.env.DB_PASS || 'mangos',
  database: process.env.DB_NAME || 'tbcrealmd'
};

// =======================
// SOAP CONFIG (substituiu RA)
// =======================
const SOAP_CONFIG = {
  host: process.env.SOAP_HOST || '127.0.0.1',
  port: Number(process.env.SOAP_PORT || 7878),
  user: process.env.SOAP_USER || 'ADMINISTRATOR',
  pass: process.env.SOAP_PASS || 'ADMINISTRATOR'
};

const REALMLIST = process.env.REALMLIST || '127.0.0.1';
const SERVER_NAME = process.env.SERVER_NAME || 'Azeroth TBC';
const RATE_LIMIT_WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000);
const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_MAX || 8);

const attempts = new Map();

function rateLimit(ip, bucket = 'global') {
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const entry = attempts.get(key);

  if (!entry || now > entry.resetAt) {
    attempts.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }

  if (entry.count >= RATE_LIMIT_MAX) return true;
  entry.count += 1;
  return false;
}

function clientIp(req) {
  return (req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').toString();
}

function normalizeUsername(username) {
  return String(username || '').trim().toUpperCase();
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function validateUsername(username) {
  if (username.length < 3 || username.length > 16)
    return 'Nome da conta deve ter entre 3 e 16 caracteres.';
  if (!/^[A-Z0-9_]+$/.test(username))
    return 'Nome da conta pode ter apenas letras, numeros e _.';
  return null;
}

function validatePassword(password) {
  if (password.length < 6 || password.length > 16)
    return 'Senha deve ter entre 6 e 16 caracteres.';
  return null;
}

function validateEmail(email) {
  if (!email) return 'Email registrado e obrigatorio.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return 'Informe um email valido.';
  return null;
}

function shaPassHash(username, password) {
  return crypto
    .createHash('sha1')
    .update(`${normalizeUsername(username)}:${String(password).toUpperCase()}`)
    .digest('hex')
    .toUpperCase();
}

function safeAccount(account) {
  return {
    id: account.id,
    username: account.username,
    email: account.email || ''
  };
}

async function getConnection() {
  return mysql.createConnection(dbConfig);
}

// =======================
// SOAP
// =======================
function sendSOAPCommand(command) {
  return new Promise((resolve, reject) => {
    const xml =
`<?xml version="1.0" encoding="UTF-8"?>
<SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/">
  <SOAP-ENV:Body>
    <ns1:executeCommand xmlns:ns1="urn:MaNGOS">
      <command>${command}</command>
    </ns1:executeCommand>
  </SOAP-ENV:Body>
</SOAP-ENV:Envelope>`;

    const options = {
      hostname: SOAP_CONFIG.host,
      port: SOAP_CONFIG.port,
      path: '/',
      method: 'POST',
      auth: `${SOAP_CONFIG.user}:${SOAP_CONFIG.pass}`,
      headers: {
        'Content-Type': 'text/xml',
        'Content-Length': Buffer.byteLength(xml)
      }
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(data));
    });

    req.on('error', err => reject(err));
    req.write(xml);
    req.end();
  });
}

function cleanSOAP(xml) {
  if (!xml) return '';
  return xml.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

async function createAccountSOAP(username, password) {
  const response = await sendSOAPCommand(`account create ${username} ${password} 1`);
  const clean = cleanSOAP(response).toLowerCase();
  console.log('[SOAP register]', clean);
  return !clean.includes('error');
}

async function updateAccountPassword(username, password) {
  const conn = await getConnection();
  try {
    const hash = shaPassHash(username, password);
    const [result] = await conn.execute(
      'UPDATE account SET sha_pass_hash = ? WHERE username = ?',
      [hash, normalizeUsername(username)]
    );
    return result.affectedRows > 0;
  } finally {
    await conn.end();
  }
}

// =======================
// EXPRESS
// =======================
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: process.env.SESSION_SECRET || 'troque-este-segredo-wow-tbc',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 24 * 60 * 60 * 1000
  }
}));

app.get('/api/config', (req, res) => {
  res.json({
    serverName: SERVER_NAME,
    expansion: 'The Burning Crusade 2.4.3',
    realmlist: REALMLIST
  });
});

// =======================
// REGISTER
// =======================
app.post('/api/register', async (req, res) => {
  const ip = clientIp(req);
  if (rateLimit(ip, 'register')) {
    return res.status(429).json({ success: false, message: 'Muitas tentativas. Aguarde 1 minuto.' });
  }

  const username = normalizeUsername(req.body.username);
  const password = String(req.body.password || '').trim();
  const email = normalizeEmail(req.body.email);

  const usernameError = validateUsername(username);
  const passwordError = validatePassword(password);
  const emailError = validateEmail(email);

  if (usernameError || passwordError || emailError) {
    return res.json({ success: false, message: usernameError || passwordError || emailError });
  }

  let conn;
  try {
    conn = await getConnection();
    const [existing] = await conn.execute('SELECT id FROM account WHERE username = ?', [username]);

    if (existing.length > 0) {
      return res.json({ success: false, message: 'Este nome de conta ja esta em uso.' });
    }

    // Cria via SOAP
    const created = await createAccountSOAP(username, password);
    if (!created) {
      return res.json({ success: false, message: 'Nao foi possivel criar a conta via SOAP. Verifique o servidor.' });
    }

    // Atualiza email e expansion após criação
    await conn.execute(
      'UPDATE account SET expansion = 1, email = ? WHERE username = ?',
      [email || '', username]
    );

    return res.json({ success: true, message: 'Conta criada. Voce ja pode entrar no jogo.' });
  } catch (err) {
    console.error('Register error:', err.message);
    return res.status(500).json({ success: false, message: 'Erro interno ao criar conta.' });
  } finally {
    if (conn) await conn.end();
  }
});

// =======================
// LOGIN
// =======================
app.post('/api/login', async (req, res) => {
  const ip = clientIp(req);
  if (rateLimit(ip, 'login')) {
    return res.status(429).json({ success: false, message: 'Muitas tentativas. Aguarde 1 minuto.' });
  }

  const username = normalizeUsername(req.body.username);
  const password = String(req.body.password || '');

  const usernameError = validateUsername(username);
  if (usernameError || !password) {
    return res.json({ success: false, message: usernameError || 'Informe sua senha.' });
  }

  let conn;
  try {
    conn = await getConnection();
    const [accounts] = await conn.execute(
      'SELECT id, username, email, sha_pass_hash FROM account WHERE username = ? LIMIT 1',
      [username]
    );

    const account = accounts[0];
    if (!account || account.sha_pass_hash !== shaPassHash(username, password)) {
      return res.status(401).json({ success: false, message: 'Conta ou senha invalida.' });
    }

    req.session.account = safeAccount(account);
    return res.json({ success: true, message: 'Login efetuado.', account: req.session.account });
  } catch (err) {
    console.error('Login error:', err.message);
    return res.status(500).json({ success: false, message: 'Erro interno ao fazer login.' });
  } finally {
    if (conn) await conn.end();
  }
});

// =======================
// LOGOUT / ME
// =======================
app.post('/api/logout', (req, res) => {
  req.session.destroy(() => {
    res.json({ success: true, message: 'Sessao encerrada.' });
  });
});

app.get('/api/me', (req, res) => {
  res.json({ authenticated: Boolean(req.session.account), account: req.session.account || null });
});

// =======================
// PASSWORD RECOVERY
// =======================
app.post('/api/password-recovery', async (req, res) => {
  const ip = clientIp(req);
  if (rateLimit(ip, 'recovery')) {
    return res.status(429).json({ success: false, message: 'Muitas tentativas. Aguarde 1 minuto.' });
  }

  const username = normalizeUsername(req.body.username);
  const email = normalizeEmail(req.body.email);
  const password = String(req.body.password || '').trim();
  const confirmPassword = String(req.body.confirmPassword || '').trim();

  const usernameError = validateUsername(username);
  const emailError = validateEmail(email);
  const passwordError = validatePassword(password);

  if (usernameError || emailError || passwordError) {
    return res.json({ success: false, message: usernameError || emailError || passwordError });
  }

  if (password !== confirmPassword) {
    return res.json({ success: false, message: 'As senhas nao conferem.' });
  }

  let conn;
  try {
    conn = await getConnection();
    const [accounts] = await conn.execute(
      'SELECT id FROM account WHERE username = ? AND LOWER(email) = ? LIMIT 1',
      [username, email]
    );

    if (!accounts.length) {
      return res.status(404).json({ success: false, message: 'Conta e email registrado nao conferem.' });
    }

    await conn.end();
    conn = null;

    const updated = await updateAccountPassword(username, password);
    if (!updated) {
      return res.status(500).json({ success: false, message: 'Nao foi possivel alterar a senha.' });
    }

    return res.json({ success: true, message: 'Senha alterada. Use a nova senha para entrar.' });
  } catch (err) {
    console.error('Recovery error:', err.message);
    return res.status(500).json({ success: false, message: 'Erro interno ao recuperar senha.' });
  } finally {
    if (conn) await conn.end();
  }
});

// =======================
// STATUS
// =======================
app.get('/api/status', async (req, res) => {
  let conn;
  try {
    conn = await getConnection();
    const [realms] = await conn.execute('SELECT id, name, address, port FROM realmlist');
    const [accounts] = await conn.execute('SELECT COUNT(*) as total FROM account');

    res.json({
      online: true,
      realms,
      total_accounts: accounts[0].total
    });
  } catch {
    res.json({ online: false, realms: [], total_accounts: 0 });
  } finally {
    if (conn) await conn.end();
  }
});

// =======================
// TEST SOAP
// =======================
app.get('/api/test-soap', async (req, res) => {
  try {
    const result = await sendSOAPCommand('server info');
    res.json({ raw: result, parsed: cleanSOAP(result) });
  } catch (e) {
    res.json({ error: e.message });
  }
});

// =======================
// START
// =======================
app.listen(PORT, () => {
  console.log(`\nWoW TBC Site rodando em http://localhost:${PORT}\n`);
  console.log(`DB: ${dbConfig.host}:${dbConfig.port}/${dbConfig.database}`);
  console.log(`SOAP: ${SOAP_CONFIG.host}:${SOAP_CONFIG.port}`);
});