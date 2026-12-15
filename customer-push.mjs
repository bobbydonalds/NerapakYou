import { ECDH } from 'node:crypto';
import { generateVAPIDKeys, sendNotification } from 'web-push';

const pushLifetime = 3600;
const leaseTime = 60_000;

function isPushEndpoint(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || url.pathname === '/') return false;
    const host = url.hostname;
    return host === 'fcm.googleapis.com' || host === 'android.googleapis.com' ||
      host.endsWith('.push.services.mozilla.com') || host.endsWith('.push.apple.com') || host.endsWith('.notify.windows.com');
  } catch { return false; }
}

function subscriptionKeys(input) {
  const key = input?.keys?.p256dh;
  const auth = input?.keys?.auth;
  if (typeof key !== 'string' || typeof auth !== 'string' ||
      !/^[\w-]{87}=?$/.test(key) || !/^[\w-]{22}={0,2}$/.test(auth)) return null;
  try {
    const publicKey = Buffer.from(key, 'base64url');
    const secret = Buffer.from(auth, 'base64url');
    if (publicKey.length !== 65 || publicKey[0] !== 4 || secret.length !== 16) return null;
    ECDH.convertKey(publicKey, 'prime256v1');
    return { p256dh: publicKey.toString('base64url'), auth: secret.toString('base64url') };
  } catch { return null; }
}

export function createCustomerPush(db, fail, deliver = sendNotification) {
  db.exec(`CREATE TABLE IF NOT EXISTS web_push_keys (
    id INTEGER PRIMARY KEY CHECK(id = 1), public_key TEXT NOT NULL, private_key TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS web_push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL REFERENCES users(id), session_hash TEXT NOT NULL,
    endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS web_push_user ON web_push_subscriptions(user_id);
  CREATE INDEX IF NOT EXISTS web_push_session ON web_push_subscriptions(session_hash);
  CREATE TABLE IF NOT EXISTS web_push_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT, subscription_id INTEGER NOT NULL REFERENCES web_push_subscriptions(id) ON DELETE CASCADE,
    message_id INTEGER NOT NULL REFERENCES order_messages(id), expires_at INTEGER NOT NULL,
    next_attempt_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
    UNIQUE (subscription_id, message_id)
  );
  CREATE INDEX IF NOT EXISTS web_push_pending ON web_push_outbox(next_attempt_at);`);
  const keyQuery = db.prepare('SELECT public_key, private_key FROM web_push_keys WHERE id = 1');
  if (!keyQuery.get()) {
    const { publicKey, privateKey } = generateVAPIDKeys();
    db.prepare('INSERT OR IGNORE INTO web_push_keys VALUES (1, ?, ?)').run(publicKey, privateKey);
  }
  const { public_key: publicKey, private_key: privateKey } = keyQuery.get();
  const lanOrigin = process.env.NERAPAKYOU_LAN_HOST && `https://${process.env.NERAPAKYOU_LAN_HOST}:${process.env.NERAPAKYOU_LAN_PORT || 3443}`;
  const vapidDetails = { publicKey, privateKey, subject: process.env.WEB_PUSH_SUBJECT || lanOrigin || 'https://127.0.0.1' };
  let running = false;

  async function sendJob(job) {
    const entry = db.prepare(`SELECT s.endpoint, s.p256dh, s.auth, o.id AS orderId, m.text AS text, u.name AS driverName
      FROM web_push_outbox AS q
      JOIN web_push_subscriptions AS s ON s.id = q.subscription_id
      JOIN order_messages AS m ON m.id = q.message_id
      JOIN orders AS o ON o.id = m.order_id AND o.owner_id = s.user_id AND o.courier_id = m.courier_id
      LEFT JOIN users AS u ON u.id = m.courier_id
      WHERE q.id = ?`).get(job.id);
    try {
      if (entry) {
        const driverFirstName = typeof entry.driverName === 'string' ? entry.driverName.trim().split(/\s+/)[0] : '';
        const text = typeof entry.text === 'string' ? entry.text.slice(0, 240) : '';
        const payload = JSON.stringify({ orderId: entry.orderId, driverFirstName, text });
        const ttl = Math.max(1, Math.ceil((job.expires_at - Date.now()) / 1000));
        await deliver({ endpoint: entry.endpoint, keys: { p256dh: entry.p256dh, auth: entry.auth } }, payload,
          { vapidDetails, TTL: ttl, urgency: 'high', topic: entry.orderId, timeout: 10_000 });
      }
    } catch (error) {
      const status = error.statusCode;
      if (status === 404 || status === 410) {
        db.prepare('DELETE FROM web_push_subscriptions WHERE id = ?').run(job.subscription_id);
      } else if (!status || status === 429 || status >= 500) {
        const delay = Math.min(300_000, 5000 * 2 ** Math.min(job.attempts - 1, 6));
        db.prepare('UPDATE web_push_outbox SET next_attempt_at = ? WHERE id = ?').run(Date.now() + delay, job.id);
        return;
      }
    }
    db.prepare('DELETE FROM web_push_outbox WHERE id = ?').run(job.id);
  }

  async function drain() {
    if (running) return;
    running = true;
    try {
      const time = Date.now();
      db.prepare('DELETE FROM web_push_outbox WHERE expires_at <= ?').run(time);
      const jobs = db.prepare(`UPDATE web_push_outbox SET next_attempt_at = ?, attempts = attempts + 1
        WHERE id IN (SELECT id FROM web_push_outbox WHERE next_attempt_at <= ? ORDER BY next_attempt_at LIMIT 12)
        RETURNING id, subscription_id, expires_at, attempts`).all(time + leaseTime, time);
      await Promise.all(jobs.map(sendJob));
    } finally { running = false; }
  }

  return {
    publicKey,
    subscribe(userId, tokenHash, input) {
      const keys = subscriptionKeys(input);
      if (!isPushEndpoint(input.endpoint) || !keys) fail(400, 'Langganan Web Push tidak valid atau penyedia push belum didukung.');
      const result = db.prepare(`INSERT INTO web_push_subscriptions (user_id, session_hash, endpoint, p256dh, auth)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET
        session_hash = excluded.session_hash, p256dh = excluded.p256dh, auth = excluded.auth
        WHERE user_id = excluded.user_id`).run(userId, tokenHash, input.endpoint, keys.p256dh, keys.auth);
      if (!result.changes) fail(409, 'Langganan browser masih terkait dengan akun lain.');
    },
    unsubscribe(userId, endpoint) {
      if (typeof endpoint !== 'string' || endpoint.length > 2048) fail(400, 'Langganan Web Push tidak valid.');
      db.prepare('DELETE FROM web_push_subscriptions WHERE user_id = ? AND endpoint = ?').run(userId, endpoint);
    },
    dropSession(tokenHash) {
      db.prepare('DELETE FROM web_push_subscriptions WHERE session_hash = ?').run(tokenHash);
    },
    dropUserSubscriptions(userId) {
      db.prepare('DELETE FROM web_push_subscriptions WHERE user_id = ?').run(userId);
    },
    dropOtherUserSubscriptions(userId, sessionHash) {
      db.prepare('DELETE FROM web_push_subscriptions WHERE user_id = ? AND session_hash <> ?').run(userId, sessionHash);
    },
    enqueue(userId, messageId) {
      const time = Date.now();
      db.prepare(`INSERT INTO web_push_outbox (subscription_id, message_id, expires_at, next_attempt_at)
        SELECT id, ?, ?, ? FROM web_push_subscriptions WHERE user_id = ? ON CONFLICT DO NOTHING`)
        .run(messageId, time + pushLifetime * 1000, time, userId);
    },
    drain,
    start() {
      setInterval(() => { void drain().catch(() => console.error('Antrean Web Push gagal diproses.')); }, 2000).unref();
    }
  };
}
