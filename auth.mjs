import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { passwordPolicy } from './public/portals.js';

const derive = promisify(scrypt);
const sessionAge = 8 * 60 * 60;
const photoLimit = 2 * 1024 * 1024;
const hashToken = token => createHash('sha256').update(token).digest('hex');
const publicUser = ({ id, name, email, role, phone, online, username, restaurantId }) => ({
  id, name, email, role, phone, online: Boolean(online),
  ...(username ? { username } : {}),
  ...(restaurantId ? { restaurantId } : {})
});
const courierFields = 'id, name, email, role, phone, online, plate_number AS plateNumber, motorcycle_type AS motorcycleType, photo IS NOT NULL AS hasPhoto';
const publicCourier = row => ({
  ...publicUser(row), plateNumber: row.plateNumber, motorcycleType: row.motorcycleType, hasPhoto: Boolean(row.hasPhoto)
});

export function createAuth(db, fail) {
  db.exec(`CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, role TEXT NOT NULL,
    password_hash TEXT NOT NULL, online INTEGER NOT NULL DEFAULT 0, phone TEXT
  );
  CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);`);
  db.exec('BEGIN IMMEDIATE');
  try {
    const columns = new Set(db.prepare('PRAGMA table_info(users)').all().map(column => column.name));
    for (const [column, type] of [['phone', 'TEXT'], ['plate_number', 'TEXT'], ['motorcycle_type', 'TEXT'], ['photo_type', 'TEXT'], ['photo', 'BLOB'], ['username', 'TEXT'], ['restaurant_id', 'TEXT']]) {
      if (!columns.has(column)) db.exec(`ALTER TABLE users ADD COLUMN ${column} ${type}`);
    }
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_username ON users(username) WHERE username IS NOT NULL; COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  const byEmail = db.prepare('SELECT id, name, email, role, password_hash, online, phone, username, restaurant_id AS restaurantId FROM users WHERE email = ?');
  const byUsername = db.prepare('SELECT id, name, email, role, password_hash, online, phone, username, restaurant_id AS restaurantId FROM users WHERE username = ?');
  const attempts = new Map();
  const captchas = new Map();
  const captchaChars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function issueCaptcha() {
    const now = Date.now();
    for (const [id, entry] of captchas) if (entry.expiresAt <= now) captchas.delete(id);
    if (captchas.size >= 500) captchas.delete(captchas.keys().next().value);
    let code = '';
    for (let i = 0; i < 5; i++) code += captchaChars[randomInt(captchaChars.length)];
    const id = randomUUID();
    captchas.set(id, { code, expiresAt: now + 5 * 60_000 });
    const palette = ['#4f2fa3', '#31235b', '#6d3fd8', '#1f5e52', '#7c2d12'];
    const letters = [...code].map((ch, i) => {
      const x = 22 + i * 29 + randomInt(-2, 3);
      const y = 33 + randomInt(-4, 5);
      const rot = randomInt(-16, 17);
      const color = palette[randomInt(palette.length)];
      return `<text x="${x}" y="${y}" fill="${color}" font-family="ui-monospace,Consolas,monospace" font-size="24" font-weight="800" transform="rotate(${rot} ${x} ${y})">${ch}</text>`;
    }).join('');
    const line1 = `M8 ${randomInt(12, 36)} Q 85 ${randomInt(4, 44)} 162 ${randomInt(12, 36)}`;
    const line2 = `M10 ${randomInt(10, 38)} Q 90 ${randomInt(4, 44)} 160 ${randomInt(10, 38)}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 170 48" width="170" height="48" role="img" aria-label="Kode verifikasi captcha">
      <rect width="170" height="48" rx="9" fill="#f5f1ff"/>
      <path d="${line1}" stroke="#c9b8f5" stroke-width="2" fill="none"/>
      <path d="${line2}" stroke="#b9a4ef" stroke-width="1.5" fill="none"/>
      ${letters}
    </svg>`;
    return { id, svg };
  }

  function verifyCaptcha(id, answer) {
    const entry = typeof id === 'string' ? captchas.get(id) : null;
    if (typeof id === 'string') captchas.delete(id);
    const cleaned = typeof answer === 'string' ? answer.trim().toUpperCase() : '';
    if (!entry || entry.expiresAt <= Date.now() || !cleaned || cleaned !== entry.code) {
      fail(400, 'Kode captcha salah atau kedaluwarsa. Coba lagi.');
    }
  }

  function limit(req, endpoint, identity = req.socket.remoteAddress) {
    const time = Date.now();
    for (const [key, attempt] of attempts) if (attempt.until <= time) attempts.delete(key);
    const key = `${endpoint}:${identity}`;
    const attempt = attempts.get(key) ?? { count: 0, until: time + 60_000 };
    if (attempt.count >= (endpoint === 'login' ? 25 : 8)) fail(429, 'Terlalu banyak percobaan. Tunggu satu menit.');
    attempt.count++;
    attempts.set(key, attempt);
  }
  function usernameOf(value) {
    const username = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
      fail(400, 'Username harus berisi 3–40 karakter (huruf, angka, titik, _, atau -).');
    }
    return username;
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
  function newPasswordOf(value) {
    const { minLength, maxLength } = passwordPolicy;
    if (typeof value !== 'string' || value.length < minLength || value.length > maxLength) {
      fail(400, `Kata sandi harus berisi ${minLength}–${maxLength} karakter.`);
    }
    return value;
  }
  async function encodePassword(password) {
    const salt = randomBytes(16).toString('hex');
    const hash = await derive(password, salt, 64);
    return `${salt}:${hash.toString('hex')}`;
  }
  async function passwordMatches(password, encoded) {
    const [salt, expected] = encoded?.split(':') ?? ['0'.repeat(32), '0'.repeat(128)];
    const hash = await derive(password, salt, 64);
    return timingSafeEqual(hash, Buffer.from(expected, 'hex'));
  }
  function courierDetails(input) {
    const plateNumber = typeof input.plateNumber === 'string' ? input.plateNumber.trim().replace(/\s+/g, ' ').toUpperCase() : '';
    if (!/^[A-Z0-9 -]{2,20}$/.test(plateNumber) || !/\d/.test(plateNumber)) fail(400, 'Masukkan nomor plat yang valid, misalnya KB 1234 AB.');
    const motorcycleType = typeof input.motorcycleType === 'string' ? input.motorcycleType.trim() : '';
    if (!motorcycleType || motorcycleType.length > 80) fail(400, 'Jenis motor harus berisi 1–80 karakter.');
    return { plateNumber, motorcycleType };
  }
  function courierPhoto(value) {
    if (value === undefined || value === null) return { bytes: null, type: null };
    if (typeof value !== 'string' || !value) fail(400, 'Foto tidak valid.');
    if (value.length > Math.ceil(photoLimit / 3) * 4) fail(413, 'Ukuran foto maksimal 2 MB.');
    const bytes = Buffer.from(value, 'base64');
    if (bytes.toString('base64') !== value) fail(400, 'Foto tidak valid.');
    if (bytes.length > photoLimit) fail(413, 'Ukuran foto maksimal 2 MB.');
    if (bytes.length >= 33 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) && bytes.toString('ascii', 12, 16) === 'IHDR') {
      return { bytes, type: 'image/png' };
    }
    if (bytes.length >= 12 && bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) && bytes.subarray(-2).equals(Buffer.from('ffd9', 'hex'))) {
      return { bytes, type: 'image/jpeg' };
    }
    if (bytes.length >= 20 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' && bytes.readUInt32LE(4) + 8 === bytes.length) {
      return { bytes, type: 'image/webp' };
    }
    fail(400, 'Gunakan foto JPG, PNG, atau WebP.');
  }
  async function add(input, role) {
    const email = emailOf(input.email);
    const name = nameOf(input.name);
    const password = newPasswordOf(input.password);
    const phone = role === 'admin' ? null : mobileOf(input.phone);
    if (byEmail.get(email)) fail(409, 'Alamat email sudah terdaftar.');
    const details = role === 'kurir' ? courierDetails(input) : { plateNumber: null, motorcycleType: null };
    const photo = courierPhoto(role === 'kurir' ? input.photo : undefined);
    const passwordHash = await encodePassword(password);
    const user = { id: randomUUID(), name, email, role, online: 0, phone, ...details, hasPhoto: Boolean(photo.bytes) };
    const inserted = db.prepare(`INSERT INTO users (id, name, email, role, password_hash, phone, plate_number, motorcycle_type, photo_type, photo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING`)
      .run(user.id, name, email, role, passwordHash, phone, details.plateNumber, details.motorcycleType, photo.type, photo.bytes);
    if (!inserted.changes) fail(409, 'Alamat email sudah terdaftar.');
    return role === 'kurir' ? publicCourier(user) : publicUser(user);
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
    const user = db.prepare(`SELECT users.id, name, email, role, phone, online, username, restaurant_id AS restaurantId FROM sessions
      JOIN users ON users.id = sessions.user_id WHERE token_hash = ? AND expires > ? AND role = ?`)
      .get(tokenHash, Date.now(), portal.role);
    return user ? { user: publicUser(user), tokenHash } : null;
  }
  return {
    add,
    listCouriers() {
      return db.prepare(`SELECT ${courierFields} FROM users WHERE role = 'kurir' ORDER BY name, email`).all().map(publicCourier);
    },
    trackingDriver(id) {
      const driver = db.prepare(`SELECT name, phone, plate_number AS plateNumber, motorcycle_type AS motorcycleType,
        photo IS NOT NULL AS hasPhoto FROM users WHERE id = ? AND role = 'kurir'`).get(id);
      return driver ? { ...driver, hasPhoto: Boolean(driver.hasPhoto) } : null;
    },
    getCourierPhoto(id) {
      const image = db.prepare("SELECT photo_type AS type, photo AS bytes FROM users WHERE id = ? AND role = 'kurir'").get(id);
      if (!image?.bytes) fail(404, 'Foto driver tidak ditemukan.');
      return image;
    },
    async updateCourier(id, input) {
      const phone = mobileOf(input.phone);
      const { plateNumber, motorcycleType } = courierDetails(input);
      const photo = courierPhoto(input.photo);
      const changePhoto = Number(Object.hasOwn(input, 'photo'));
      const hasPassword = typeof input.password === 'string' && input.password.length > 0;
      const passwordHash = hasPassword ? await encodePassword(newPasswordOf(input.password)) : null;
      const courier = db.prepare(`UPDATE users SET phone = ?, plate_number = ?, motorcycle_type = ?,
        photo_type = CASE WHEN ? THEN ? ELSE photo_type END, photo = CASE WHEN ? THEN ? ELSE photo END,
        password_hash = COALESCE(?, password_hash)
        WHERE id = ? AND role = 'kurir' RETURNING ${courierFields}`)
        .get(phone, plateNumber, motorcycleType, changePhoto, photo.type, changePhoto, photo.bytes, passwordHash, id);
      if (!courier) fail(404, 'Akun driver tidak ditemukan.');
      if (passwordHash) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      return publicCourier(courier);
    },
    listCustomers() {
      return db.prepare("SELECT id, name, email, phone FROM users WHERE role = 'pemesan' ORDER BY name, email").all();
    },
    async resetCustomerPassword(id, password) {
      const passwordHash = await encodePassword(newPasswordOf(password));
      const updated = db.prepare("UPDATE users SET password_hash = ? WHERE id = ? AND role = 'pemesan'").run(passwordHash, id);
      if (!updated.changes) fail(404, 'Akun pemesan tidak ditemukan.');
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    },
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
      if (!courier) fail(404, 'Akun driver tidak ditemukan.');
      return publicUser(courier);
    },
    async prepareRestoCredentials(input, requirePassword = true) {
      const username = usernameOf(input.username);
      const hasPassword = typeof input.password === 'string' && input.password.length > 0;
      if (requirePassword && !hasPassword) newPasswordOf('');
      const passwordHash = hasPassword ? await encodePassword(newPasswordOf(input.password)) : null;
      if (byUsername.get(username)) fail(409, 'Username resto sudah digunakan.');
      return { username, passwordHash };
    },
    insertRestoAccount({ username, passwordHash }, name, restaurantId) {
      const email = `${username}@resto.nerapakyou.local`;
      if (byEmail.get(email) || byUsername.get(username)) fail(409, 'Username resto sudah digunakan.');
      const id = randomUUID();
      db.prepare(`INSERT INTO users (id, name, email, role, password_hash, username, restaurant_id)
        VALUES (?, ?, ?, 'resto', ?, ?, ?)`).run(id, name, email, passwordHash, username, restaurantId);
      return username;
    },
    async preparePasswordHash(password) {
      return encodePassword(newPasswordOf(password));
    },
    updateRestoAccount(restaurantId, name, passwordHash = null) {
      db.prepare(`UPDATE users SET name = ? WHERE restaurant_id = ? AND role = 'resto'`).run(name, restaurantId);
      if (passwordHash) {
        db.prepare(`UPDATE users SET password_hash = ? WHERE restaurant_id = ? AND role = 'resto'`).run(passwordHash, restaurantId);
        db.prepare(`DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE restaurant_id = ? AND role = 'resto')`).run(restaurantId);
      }
    },
    deleteRestoAccount(restaurantId) {
      db.prepare(`DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE restaurant_id = ? AND role = 'resto')`).run(restaurantId);
      db.prepare(`DELETE FROM users WHERE restaurant_id = ? AND role = 'resto'`).run(restaurantId);
    },
    register(req, res, portal, input) {
      limit(req, 'register');
      if (Object.hasOwn(input, 'confirmPassword') && input.confirmPassword !== input.password) {
        fail(400, 'Ulangi masukkan kata sandi.');
      }
      return add(input, 'pemesan').then(user => start(req, res, portal, user));
    },
    issueCaptcha,
    async login(req, res, portal, input) {
      limit(req, 'login');
      if (portal.role === 'admin') verifyCaptcha(input.captchaId, input.captchaAnswer);
      const password = input.password;
      if (typeof password !== 'string' || password.length > passwordPolicy.existingMaxLength) fail(400, 'Kata sandi tidak valid.');
      if (portal.role === 'resto') {
        const username = usernameOf(input.username);
        const user = byUsername.get(username);
        const matches = await passwordMatches(password, user?.password_hash);
        const latest = byUsername.get(username);
        if (!matches || latest?.role !== 'resto' || latest.id !== user?.id || latest.password_hash !== user.password_hash) {
          fail(401, 'Username atau kata sandi salah untuk portal ini.');
        }
        return start(req, res, portal, latest);
      }
      const email = emailOf(input.email);
      const user = byEmail.get(email);
      const matches = await passwordMatches(password, user?.password_hash);
      const latest = byEmail.get(email);
      if (!matches || latest?.role !== portal.role || latest.id !== user?.id || latest.password_hash !== user.password_hash) {
        fail(401, 'Email atau kata sandi salah untuk portal ini.');
      }
      return start(req, res, portal, latest);
    },
    async changePassword(req, res, portal, session, input, revokeSubscriptions) {
      const { user, tokenHash } = session;
      verifyCaptcha(input.captchaId, input.captchaAnswer);
      const { currentPassword, confirmPassword } = input;
      if (typeof currentPassword !== 'string' || !currentPassword || currentPassword.length > passwordPolicy.existingMaxLength) {
        fail(400, 'Masukkan kata sandi saat ini.');
      }
      const password = newPasswordOf(input.newPassword);
      if (password !== confirmPassword) fail(400, 'Konfirmasi kata sandi baru tidak cocok.');
      limit(req, 'change-password', user.id);
      const account = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id);
      if (!account || !(await passwordMatches(currentPassword, account.password_hash))) fail(400, 'Kata sandi saat ini salah.');
      const replacement = await encodePassword(password);

      db.exec('BEGIN IMMEDIATE');
      try {
        if (current(req, portal)?.tokenHash !== tokenHash) fail(401, 'Silakan masuk untuk melanjutkan.');
        const updated = db.prepare('UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?')
          .run(replacement, user.id, account.password_hash);
        if (!updated.changes) fail(409, 'Kata sandi sudah berubah. Silakan masuk kembali.');
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(user.id, tokenHash);
        revokeSubscriptions();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    clear,
    current
  };
}
