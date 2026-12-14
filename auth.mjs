import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const sessionAge = 8 * 60 * 60;
const hashToken = token => createHash('sha256').update(token).digest('hex');
const publicUser = ({ id, name, email, role, phone, online }) => ({ id, name, email, role, phone, online: Boolean(online) });

export function createAuth(db, fail) {
  db.exec(`CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, role TEXT NOT NULL,
    password_hash TEXT NOT NULL, online INTEGER NOT NULL DEFAULT 0, phone TEXT
  );
  CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);`);
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!db.prepare('PRAGMA table_info(users)').all().some(column => column.name === 'phone')) {
      db.exec('ALTER TABLE users ADD COLUMN phone TEXT');
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  const byEmail = db.prepare('SELECT * FROM users WHERE email = ?');
  const attempts = new Map();

  function limit(req, endpoint) {
    const time = Date.now();
    for (const [key, attempt] of attempts) if (attempt.until <= time) attempts.delete(key);
    const key = `${endpoint}:${req.socket.remoteAddress}`;
    const attempt = attempts.get(key) ?? { count: 0, until: time + 60_000 };
    if (attempt.count >= (endpoint === 'login' ? 15 : 8)) fail(429, 'Terlalu banyak percobaan. Tunggu satu menit.');
    attempt.count++;
    attempts.set(key, attempt);
  }
  function emailOf(value) {
    const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Alamat email tidak valid.');
    return email;
  }
  function mobileOf(value) {
    const phone = typeof value === 'string' && value.length <= 28 ? value.replace(/[\s-]/g, '') : '';
    const digits = /^(?:0|\+?62)(8\d{8,11})$/.exec(phone)?.[1];
    if (!digits) fail(400, 'Masukkan nomor ponsel Indonesia yang valid, misalnya 081234567890 atau +6281234567890.');
    return '+62' + digits;
  }
  function nameOf(value) {
    const name = typeof value === 'string' ? value.trim() : '';
    if (!name || name.length > 100) fail(400, 'Nama harus berisi 1–100 karakter.');
    return name;
  }
  async function add(input, role) {
    const email = emailOf(input.email);
    const name = nameOf(input.name);
    const { password } = input;
    const phone = role === 'admin' ? null : mobileOf(input.phone);
    if (typeof password !== 'string' || password.length < 10 || password.length > 128) fail(400, 'Kata sandi harus berisi 10–128 karakter.');
    if (byEmail.get(email)) fail(409, 'Alamat email sudah terdaftar.');
    const salt = randomBytes(16).toString('hex');
    const hash = await derive(password, salt, 64);
    const user = { id: randomUUID(), name, email, role, online: 0, phone };
    const inserted = db.prepare('INSERT INTO users (id, name, email, role, password_hash, phone) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING')
      .run(user.id, name, email, role, `${salt}:${hash.toString('hex')}`, phone);
    if (!inserted.changes) fail(409, 'Alamat email sudah terdaftar.');
    return publicUser(user);
  }
  function requestToken(req, portal) {
    const prefix = `nerapak_session_${portal.role}=`;
    const cookie = (req.headers.cookie || '').split(';').map(value => value.trim()).find(value => value.startsWith(prefix));
    const token = cookie?.slice(prefix.length);
    return token && /^[a-f0-9]{64}$/.test(token) ? hashToken(token) : null;
  }
  function setCookie(req, res, portal, token, age) {
    const secure = req.socket.encrypted || process.env.NERAPAKYOU_SECURE_COOKIE === '1' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `nerapak_session_${portal.role}=${token}; HttpOnly; SameSite=Strict; Path=${portal.path}; Max-Age=${age}${secure}`);
  }
  function clear(req, res, portal) {
    const session = current(req, portal);
    if (session) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(session.tokenHash);
    setCookie(req, res, portal, '', 0);
  }
  function start(req, res, portal, user) {
    clear(req, res, portal);
    const token = randomBytes(32).toString('hex');
    const time = Date.now();
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(time);
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(hashToken(token), user.id, time + sessionAge * 1000);
    setCookie(req, res, portal, token, sessionAge);
    return publicUser(user);
  }
  function current(req, portal) {
    const tokenHash = requestToken(req, portal);
    if (!tokenHash) return null;
    const user = db.prepare(`SELECT users.id, name, email, role, phone, online FROM sessions
      JOIN users ON users.id = sessions.user_id WHERE token_hash = ? AND expires > ? AND role = ?`)
      .get(tokenHash, Date.now(), portal.role);
    return user ? { user: publicUser(user), tokenHash } : null;
  }
  return {
    add,
    updateCustomerProfile(id, input) {
      const name = nameOf(input.name);
      const email = emailOf(input.email);
      const phone = mobileOf(input.phone);
      const user = db.prepare(`UPDATE OR IGNORE users SET name = ?, email = ?, phone = ? WHERE id = ? AND role = 'pemesan'
        RETURNING id, name, email, role, phone, online`).get(name, email, phone, id);
      if (!user) fail(409, 'Alamat email sudah terdaftar.');
      return publicUser(user);
    },
    updateCourierPhone(id, value) {
      const phone = mobileOf(value);
      const courier = db.prepare(`UPDATE users SET phone = ? WHERE id = ? AND role = 'kurir'
        RETURNING id, name, email, role, phone, online`).get(phone, id);
      if (!courier) fail(404, 'Akun kurir tidak ditemukan.');
      return publicUser(courier);
    },
    register(req, res, portal, input) {
      limit(req, 'register');
      return add(input, 'pemesan').then(user => start(req, res, portal, user));
    },
    async login(req, res, portal, input) {
      limit(req, 'login');
      const email = emailOf(input.email);
      const password = input.password;
      if (typeof password !== 'string' || password.length > 128) fail(400, 'Kata sandi tidak valid.');
      const user = byEmail.get(email);
      const [salt, expected] = user?.password_hash.split(':') ?? ['0'.repeat(32), '0'.repeat(128)];
      const hash = await derive(password, salt, 64);
      if (!timingSafeEqual(hash, Buffer.from(expected, 'hex')) || user?.role !== portal.role) fail(401, 'Email atau kata sandi salah untuk portal ini.');
      return start(req, res, portal, user);
    },
    clear,
    current
  };
}
