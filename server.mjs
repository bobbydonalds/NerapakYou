import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createAuth } from './auth.mjs';
import { createCustomerPush } from './customer-push.mjs';
import { createCoupons } from './coupons.mjs';
import { createFood } from './food.mjs';
import { createLiveRideRoutes } from './live-ride-route.mjs';
import { passwordPolicy, portals } from './public/portals.js';

const dataDir = new URL('./data/', import.meta.url);
mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(process.env.NERAPAKYOU_DB || fileURLToPath(new URL('app.sqlite', dataDir)));
const key = process.env.GEOAPIFY_API_KEY;
const quotes = new Map();
const chatRetention = 3 * 24 * 60 * 60 * 1000;
const rideLocationLifetime = 30_000;
const rideLocationStatuses = new Set(['assigned', 'delivering']);
const places = [
  { name: 'Taman Alun Kapuas', address: 'Putussibau Kota, Kapuas Hulu', lat: 0.8586, lon: 112.9254 },
  { name: 'RSUD dr. Achmad Diponegoro', address: 'Putussibau Kota, Kapuas Hulu', lat: 0.8505, lon: 112.9288 },
  { name: 'Pasar Pagi Putussibau', address: 'Putussibau Kota, Kapuas Hulu', lat: 0.8568, lon: 112.9235 },
  { name: 'Masjid Agung Darunnajah', address: 'Putussibau Kota, Kapuas Hulu', lat: 0.8548, lon: 112.9261 },
  { name: 'Bandara Pangsuma', address: 'Putussibau Utara, Kapuas Hulu', lat: 0.8358, lon: 112.9369 },
  { name: 'Terminal Kedamin', address: 'Putussibau Selatan, Kapuas Hulu', lat: 0.8406, lon: 112.9282 }
];
db.exec(`CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY, base INTEGER, per_km INTEGER, minimum INTEGER, online INTEGER);
INSERT OR IGNORE INTO settings (id, base, per_km, minimum, online) VALUES (1, 5000, 2000, 10000, 1);
CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, status TEXT NOT NULL, data TEXT NOT NULL);
PRAGMA busy_timeout = 5000;`);
const auth = createAuth(db, fail);
db.exec('BEGIN IMMEDIATE');
try {
  const settingCols = db.prepare('PRAGMA table_info(settings)').all().map(column => column.name);
  if (!settingCols.includes('cash_enabled')) db.exec('ALTER TABLE settings ADD COLUMN cash_enabled INTEGER NOT NULL DEFAULT 1');
  if (!settingCols.includes('qris_enabled')) db.exec('ALTER TABLE settings ADD COLUMN qris_enabled INTEGER NOT NULL DEFAULT 1');
  const columns = db.prepare('PRAGMA table_info(orders)').all().map(column => column.name);
  if (!columns.includes('owner_id')) db.exec('ALTER TABLE orders ADD COLUMN owner_id TEXT REFERENCES users(id)');
  if (!columns.includes('courier_id')) db.exec('ALTER TABLE orders ADD COLUMN courier_id TEXT REFERENCES users(id)');
  if (!columns.includes('chat_expires_at')) {
    db.exec('ALTER TABLE orders ADD COLUMN chat_expires_at INTEGER');
    db.prepare(`UPDATE orders SET chat_expires_at = CAST(ROUND(unixepoch(json_extract(data, '$.events[#-1].at'), 'subsec') * 1000) AS INTEGER) + ?
      WHERE status = 'finished'`).run(chatRetention);
  }
  db.exec(`CREATE INDEX IF NOT EXISTS orders_owner ON orders(owner_id);
    CREATE INDEX IF NOT EXISTS orders_courier ON orders(courier_id);
    CREATE INDEX IF NOT EXISTS orders_chat_expiry ON orders(chat_expires_at) WHERE chat_expires_at IS NOT NULL;
    CREATE TABLE IF NOT EXISTS order_messages (
      id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id),
      courier_id TEXT NOT NULL REFERENCES users(id), sender_id TEXT NOT NULL REFERENCES users(id),
      client_id TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL,
      UNIQUE (order_id, courier_id, sender_id, client_id)
    );
    CREATE INDEX IF NOT EXISTS order_messages_thread ON order_messages(order_id, courier_id, id);
    CREATE INDEX IF NOT EXISTS order_messages_courier ON order_messages(courier_id, id);
    CREATE TABLE IF NOT EXISTS order_chat_retention (id INTEGER PRIMARY KEY CHECK(id = 1), last_deleted_message_id INTEGER NOT NULL);
    INSERT OR IGNORE INTO order_chat_retention VALUES (1, 0);
    CREATE TABLE IF NOT EXISTS order_chat_reads (
      order_id TEXT NOT NULL REFERENCES orders(id), courier_id TEXT NOT NULL REFERENCES users(id),
      reader_id TEXT NOT NULL REFERENCES users(id), last_read_id INTEGER NOT NULL REFERENCES order_messages(id),
      PRIMARY KEY (order_id, courier_id, reader_id)
    );
    CREATE TABLE IF NOT EXISTS ride_locations (
      order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
      share_id TEXT NOT NULL, lat REAL, lon REAL, accuracy REAL, observed_at INTEGER
    );
    CREATE TRIGGER IF NOT EXISTS clear_ride_location
    AFTER UPDATE OF status, courier_id ON orders
    WHEN NEW.courier_id IS NOT OLD.courier_id OR NEW.status NOT IN ('assigned', 'delivering')
    BEGIN DELETE FROM ride_locations WHERE order_id = OLD.id; END;
    DELETE FROM ride_locations WHERE NOT EXISTS (SELECT 1 FROM sqlite_master WHERE name = 'clear_ride_pickup_location')
      AND order_id IN (SELECT id FROM orders WHERE status = 'delivering' AND json_extract(data, '$.service') = 'ride');
    CREATE TRIGGER IF NOT EXISTS clear_ride_pickup_location
    AFTER UPDATE OF status ON orders
    WHEN OLD.status = 'assigned' AND NEW.status = 'delivering' AND json_extract(NEW.data, '$.service') = 'ride'
    BEGIN DELETE FROM ride_locations WHERE order_id = OLD.id; END;
    UPDATE orders SET data = json_set(data, '$.rideAssignment', lower(hex(randomblob(16))))
    WHERE owner_id IS NOT NULL AND courier_id IS NOT NULL AND status IN ('assigned', 'delivering', 'issue')
      AND json_extract(data, '$.rideAssignment') IS NULL;
    COMMIT`);
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
}
const customerPush = createCustomerPush(db, fail);
const coupons = createCoupons(db, fail, { field });
const food = createFood(db, fail, { field, coordinates, auth });
const getSettings = () => db.prepare('SELECT base, per_km, minimum FROM settings WHERE id = 1').get();
const getPaymentMethods = () => {
  const row = db.prepare('SELECT cash_enabled, qris_enabled FROM settings WHERE id = 1').get();
  return { cash: Boolean(row?.cash_enabled ?? 1), qris: Boolean(row?.qris_enabled ?? 1) };
};
const now = () => new Date().toISOString();
function readOrder(row) {
  const { pin, pinAttempts, ...order } = JSON.parse(row.data);
  return { ...order, id: row.id, status: row.status };
}
const save = (order, previous, courierId, chatExpiresAt) => db.prepare(`UPDATE orders SET status = ?, data = ?, courier_id = ?, chat_expires_at = ?
  WHERE id = ? AND status = ?`).run(order.status, JSON.stringify(order), courierId, chatExpiresAt, order.id, previous).changes;

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
function send(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
function sendPhoto(res, { bytes, type }) {
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': bytes.byteLength, 'Cache-Control': 'no-store' });
  res.end(bytes);
}
async function body(req, limit = 32_768) {
  if (req.headers['content-type'] !== 'application/json') fail(415, 'Format permintaan tidak didukung.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) fail(413, 'Permintaan terlalu besar.');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks));
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error();
    return value;
  } catch { fail(400, 'Data permintaan tidak valid.'); }
}
function field(value, label, max, required = true) {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  if ((required && !cleaned) || cleaned.length > max) fail(400, `${label} tidak valid.`);
  return cleaned;
}
function coordinates(value) {
  if (!value || !Number.isFinite(value.lat) || Math.abs(value.lat) > 85 || !Number.isFinite(value.lon) || Math.abs(value.lon) > 180) {
    fail(400, 'Koordinat lokasi tidak valid.');
  }
  return { lat: value.lat, lon: value.lon };
}
function point(value) {
  return { ...coordinates(value), name: field(value.name, 'Nama lokasi', 200), address: field(value.address, 'Alamat', 250, false) };
}
function distance(a, b) {
  const radians = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * radians / 2) ** 2 + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin((b.lon - a.lon) * radians / 2) ** 2;
  return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
async function geo(path, params) {
  const url = new URL(`https://api.geoapify.com/v1/${path}`);
  url.search = new URLSearchParams({ ...params, apiKey: key });
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (response.ok) return await response.json();
  } catch { /* Keep upstream errors and URLs out of user responses. */ }
  fail(503, 'Layanan peta sedang tidak tersedia. Coba lagi.');
}
async function routeBetween(a, b) {
  const direct = distance(a, b);
  if (!key) return { meters: Math.round(direct), geometry: [[[a.lon, a.lat], [b.lon, b.lat]]], mode: 'demo' };
  const result = await geo('routing', { waypoints: `${a.lat},${a.lon}|${b.lat},${b.lon}`, mode: 'motorcycle', type: 'short', units: 'metric' });
  const route = result.features?.[0];
  const meters = route?.properties?.distance;
  if (!(meters > 0) || !['LineString', 'MultiLineString'].includes(route.geometry?.type)) fail(422, 'Rute jalan tidak ditemukan. Coba titik lain.');
  return { meters: Math.round(meters), geometry: route.geometry.type === 'LineString' ? [route.geometry.coordinates] : route.geometry.coordinates, mode: 'road' };
}
const liveRideRoutes = createLiveRideRoutes(routeBetween, distance);
async function estimate(a, b) {
  if (distance(a, b) < 20) fail(400, 'Titik jemput dan tujuan harus berjarak minimal 20 meter.');
  return routeBetween(a, b);
}
function contact(value, label) {
  const name = field(value?.name, `Nama ${label}`, 100);
  const phone = field(value?.phone, `Telepon ${label}`, 28);
  if (!/^\+?[\d ()-]+$/.test(phone) || phone.replace(/\D/g, '').length < 7) fail(400, `Telepon ${label} tidak valid.`);
  return { name, phone };
}
function visible(order, role, ownerId, chatExpiresAt = null) {
  const { rideAssignment, ...data } = order;
  data.chatAvailable = Boolean(ownerId && order.courier && role !== 'admin' && (chatExpiresAt === null || chatExpiresAt > Date.now()));
  if (role === 'kurir' && rideAssignment && (order.status === 'assigned' || order.service !== 'ride' && order.status === 'delivering')) {
    data.rideAssignment = rideAssignment;
  }
  if (role === 'kurir' && order.status === 'waiting') {
    const { id, status, total, meters, mode, createdAt } = data;
    const service = order.service === 'ride' ? { service: 'ride', item: 'NerapakRide' }
      : order.service === 'food' ? { service: 'food', item: 'NerapakFood' }
      : { item: 'Pengiriman barang' };
    return { id, status, total, meters, mode, createdAt, ...service, events: [] };
  }
  return data;
}

function activeRideLocation(order) {
  if (!rideLocationStatuses.has(order.status)) return null;
  const time = Date.now();
  const location = db.prepare(`SELECT lat, lon, accuracy, observed_at AS observedAt FROM ride_locations
    WHERE order_id = ? AND observed_at > ?`).get(order.id, time - rideLocationLifetime);
  if (!location) return null;
  const destination = order.status === 'assigned' ? order.from : order.to;
  return { ...location, expiresInMs: location.observedAt + rideLocationLifetime - time,
    distanceMeters: Math.round(distance(location, destination)) };
}

function updateOrderLocation(id, serviceType, user, input) {
  const { action, assignment, shareId } = input;
  if (!['start', 'update', 'stop'].includes(action) || typeof shareId !== 'string' || !/^[a-f0-9-]{36}$/.test(shareId)) {
    fail(400, 'Sesi berbagi lokasi tidak valid.');
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    const customer = user.role === 'pemesan';
    const row = customer
      ? db.prepare('SELECT * FROM orders WHERE id = ? AND owner_id = ?').get(id, user.id)
      : db.prepare('SELECT * FROM orders WHERE id = ? AND courier_id = ? AND owner_id IS NOT NULL').get(id, user.id);
    const order = row && readOrder(row);
    const orderService = order?.service || 'delivery';
    if (!order || orderService !== serviceType) fail(404, 'Pesanan tidak ditemukan.');
    const ride = serviceType === 'ride';
    const allowed = customer ? ride && order.status === 'delivering' && row.courier_id
      : rideLocationStatuses.has(order.status) && (!ride || order.status === 'assigned') && order.rideAssignment && assignment === order.rideAssignment;
    if (!allowed) {
      fail(409, 'Berbagi lokasi untuk penugasan ini sudah berakhir.');
    }
    if (action === 'stop') {
      db.prepare('DELETE FROM ride_locations WHERE order_id = ? AND share_id = ?').run(id, shareId);
    } else {
      const { lat, lon } = coordinates(input);
      const { accuracy, ageMs } = input;
      if (!Number.isFinite(accuracy) || accuracy < 0 || !Number.isSafeInteger(ageMs) || ageMs < 0 || ageMs > 20_000) {
        fail(400, 'Posisi GPS tidak valid atau sudah terlalu lama.');
      }
      const observedAt = Date.now() - ageMs;
      if (action === 'start') {
        db.prepare(`INSERT INTO ride_locations VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(order_id) DO UPDATE SET share_id = excluded.share_id, lat = excluded.lat,
            lon = excluded.lon, accuracy = excluded.accuracy, observed_at = excluded.observed_at`).run(id, shareId, lat, lon, accuracy, observedAt);
      } else {
        const current = db.prepare('SELECT share_id, observed_at FROM ride_locations WHERE order_id = ?').get(id);
        if (current?.share_id !== shareId) fail(409, 'Sesi berbagi lokasi sudah berakhir.');
        if (current.observed_at === null || observedAt >= current.observed_at) {
          db.prepare('UPDATE ride_locations SET lat = ?, lon = ?, accuracy = ?, observed_at = ? WHERE order_id = ?')
            .run(lat, lon, accuracy, observedAt, id);
        }
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const messagingStatuses = new Set(['assigned', 'delivering', 'issue', 'returning']);
const chatMessage = row => ({ id: row.id, senderId: row.sender_id, text: row.text, createdAt: row.created_at });
const expiredChatOrders = 'SELECT id FROM orders WHERE chat_expires_at <= ?';

function purgeExpiredChats(time) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const { lastId } = db.prepare(`SELECT MAX(id) AS lastId FROM order_messages WHERE order_id IN (${expiredChatOrders})`).get(time);
    if (lastId !== null) {
      // Preserve increasing message IDs even when the newest messages are deleted.
      db.prepare('UPDATE order_chat_retention SET last_deleted_message_id = MAX(last_deleted_message_id, ?) WHERE id = 1').run(lastId);
      db.prepare(`DELETE FROM web_push_outbox WHERE message_id IN (SELECT id FROM order_messages WHERE order_id IN (${expiredChatOrders}))`).run(time);
      db.prepare(`DELETE FROM order_chat_reads WHERE order_id IN (${expiredChatOrders})`).run(time);
      db.prepare(`DELETE FROM order_messages WHERE order_id IN (${expiredChatOrders})`).run(time);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function orderChat(orderId, user, input, markRead = false) {
  if (!['pemesan', 'kurir'].includes(user.role)) fail(404, 'Percakapan tidak ditemukan.');
  db.exec(input ? 'BEGIN IMMEDIATE' : 'BEGIN');
  try {
    const row = db.prepare(`SELECT id, owner_id, courier_id, status, chat_expires_at FROM orders WHERE id = ?
      AND (chat_expires_at IS NULL OR chat_expires_at > ?)`).get(orderId, Date.now());
    if (!row || (user.role === 'pemesan' ? row.owner_id : row.courier_id) !== user.id) fail(404, 'Percakapan tidak ditemukan.');
    if (!row.owner_id || !row.courier_id) fail(409, 'Chat tersedia setelah pesanan diambil driver.');
    const canSend = messagingStatuses.has(row.status);
    let result;
    if (markRead) {
      if (input.courierId !== row.courier_id) fail(409, 'Driver pesanan berubah. Buka ulang chat.');
      const id = input.lastReadId;
      if (!Number.isSafeInteger(id) || !db.prepare('SELECT 1 FROM order_messages WHERE id = ? AND order_id = ? AND courier_id = ?')
        .get(id, row.id, row.courier_id)) fail(400, 'Pesan tidak ditemukan dalam percakapan ini.');
      result = db.prepare(`INSERT INTO order_chat_reads VALUES (?, ?, ?, ?)
        ON CONFLICT(order_id, courier_id, reader_id) DO UPDATE SET last_read_id = MAX(last_read_id, excluded.last_read_id)
        RETURNING last_read_id AS lastReadId`).get(row.id, row.courier_id, user.id, id);
    } else if (input) {
      if (input.courierId !== row.courier_id) fail(409, 'Driver pesanan berubah. Buka ulang chat.');
      const clientId = field(input.clientId, 'ID pesan', 80);
      const message = field(input.text, 'Pesan', 500);
      const existing = db.prepare(`SELECT * FROM order_messages WHERE order_id = ? AND courier_id = ? AND sender_id = ? AND client_id = ?`)
        .get(row.id, row.courier_id, user.id, clientId);
      if (!existing && !canSend) fail(409, 'Pesanan sudah berakhir. Riwayat chat masih dapat dibaca.');
      const sent = existing ?? db.prepare(`INSERT INTO order_messages (id, order_id, courier_id, sender_id, client_id, text, created_at)
        VALUES ((SELECT MAX(last_deleted_message_id, COALESCE((SELECT MAX(id) FROM order_messages), 0)) + 1
          FROM order_chat_retention WHERE id = 1), ?, ?, ?, ?, ?, ?) RETURNING *`).get(row.id, row.courier_id, user.id, clientId, message, now());
      if (!existing && user.role === 'kurir') customerPush.enqueue(row.owner_id, sent.id);
      result = chatMessage(sent);
    } else {
      const messages = db.prepare('SELECT * FROM order_messages WHERE order_id = ? AND courier_id = ? ORDER BY id')
        .all(row.id, row.courier_id).map(chatMessage);
      result = { courierId: row.courier_id, canSend, messages };
      if (row.chat_expires_at !== null) result.chatExpiresAt = row.chat_expires_at;
    }
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function chatInbox(user) {
  if (!['pemesan', 'kurir'].includes(user.role)) fail(404, 'Percakapan tidak ditemukan.');
  const customer = user.role === 'pemesan';
  const time = Date.now();
  const threads = db.prepare(`SELECT o.id AS orderId, o.courier_id AS courierId, peer.name AS peerName, o.status,
    ${customer ? 'peer.plate_number' : 'NULL'} AS plateNumber, COALESCE(json_extract(o.data, '$.service'), 'delivery') AS service,
    json_extract(o.data, '$.item') AS item, m.text AS lastText, m.sender_id AS lastSenderId,
    COALESCE(m.created_at, json_extract(o.data, '$.createdAt')) AS updatedAt,
    (SELECT COUNT(*) FROM order_messages AS unread
      WHERE unread.order_id = o.id AND unread.courier_id = o.courier_id
        AND unread.id > COALESCE(r.last_read_id, 0) AND unread.sender_id <> ?) AS unread
    FROM orders AS o JOIN users AS peer ON peer.id = ${customer ? 'o.courier_id' : 'o.owner_id'}
    LEFT JOIN order_messages AS m ON m.id = (
      SELECT id FROM order_messages WHERE order_id = o.id AND courier_id = o.courier_id ORDER BY id DESC LIMIT 1
    )
    LEFT JOIN order_chat_reads AS r ON r.order_id = o.id AND r.courier_id = o.courier_id AND r.reader_id = ?
    WHERE o.${customer ? 'owner_id' : 'courier_id'} = ? AND o.owner_id IS NOT NULL AND o.courier_id IS NOT NULL
      AND (o.chat_expires_at IS NULL OR o.chat_expires_at > ?)
    ORDER BY updatedAt DESC, o.rowid DESC`).all(user.id, user.id, user.id, time);
  const incoming = db.prepare(`SELECT COALESCE(MAX(m.id), 0) AS incomingCursor,
    COALESCE(MAX(CASE WHEN o.courier_id = m.courier_id THEN m.id END), 0) AS latestIncomingId
    FROM order_messages AS m JOIN orders AS o ON o.id = m.order_id
    WHERE m.sender_id <> ? AND ${customer ? 'o.owner_id' : 'm.courier_id'} = ?
      AND (o.chat_expires_at IS NULL OR o.chat_expires_at > ?)`).get(user.id, user.id, time);
  return { threads, unread: threads.reduce((total, thread) => total + thread.unread, 0), ...incoming };
}
function transition(order, user, input, row) {
  const { role } = user;
  const { action } = input;
  const previous = order.status;
  const ride = order.service === 'ride';
  const isFood = order.service === 'food';
  const mustReturn = !ride && !isFood && ['delivering', 'issue'].includes(previous);
  const rules = {
    accept: ['kurir', 'waiting', 'assigned', 'Driver menerima pesanan'],
    assign: ['admin', 'waiting', 'assigned', 'Admin menugaskan driver'],
    release: ['admin', 'assigned', 'waiting', 'Pesanan dikembalikan ke antrean'],
    pickup: ['kurir', 'assigned', 'delivering', ride ? 'Penumpang dijemput dan perjalanan dimulai' : isFood ? 'Pesanan makanan diambil dari resto' : 'Barang dijemput dan tunai diterima'],
    complete: ['kurir', 'delivering', 'finished', ride ? 'Perjalanan selesai dan tunai diterima' : isFood ? 'Makanan diserahkan dan tunai diterima' : 'Barang diserahkan'],
    issue: ['kurir', 'delivering', 'issue', 'Driver melaporkan kendala'],
    retry: ['admin', 'issue', 'delivering', ride ? 'Admin melanjutkan perjalanan' : 'Admin meminta percobaan ulang'],
    return: ['admin', 'issue', 'returning', 'Admin meminta pengembalian barang'],
    returned: ['kurir', 'returning', order.cancelledByCourier ? 'cancelled' : 'returned', 'Barang dikembalikan ke pengirim'],
    cancel: ['pemesan', 'waiting', 'cancelled', 'Pemesan membatalkan pesanan'],
    courierCancel: ['kurir', ['assigned', 'delivering', 'issue'], mustReturn ? 'returning' : 'cancelled',
      mustReturn ? 'Driver membatalkan pengiriman dan akan mengembalikan barang ke pengirim' : 'Driver membatalkan pesanan'],
    adminCancel: ['admin', (ride || isFood) ? ['waiting', 'assigned', 'issue'] : 'waiting', 'Admin membatalkan pesanan']
  };
  const rule = Object.hasOwn(rules, action) && rules[action];
  if (!rule || role !== rule[0]) fail(403, 'Tindakan tidak tersedia untuk peran ini.');
  if (action === 'complete' && previous === 'finished') return;
  if ((ride || isFood) && ['return', 'returned'].includes(action)) fail(409, `Pengembalian barang tidak berlaku untuk ${ride ? 'NerapakRide' : 'NerapakFood'}.`);
  const allowedStatuses = Array.isArray(rule[1]) ? rule[1] : [rule[1]];
  if (!allowedStatuses.includes(previous)) {
    if (action === 'cancel' && messagingStatuses.has(previous)) fail(409, 'Pesanan sudah diterima. Minta pembatalan lewat chat.');
    fail(409, 'Status pesanan sudah berubah. Muat ulang daftar.');
  }
  let courierId = row.courier_id;
  if (['assign', 'accept'].includes(action)) {
    const id = action === 'accept' ? user.id : field(input.courierId, 'Driver', 36);
    const courier = db.prepare("SELECT id, name, online FROM users WHERE id = ? AND role = 'kurir'").get(id);
    if (!courier?.online) fail(409, 'Pilih driver yang sedang online.');
    courierId = courier.id;
    order.courier = courier.name;
    if (row.owner_id) order.rideAssignment = randomBytes(16).toString('hex');
  }
  if (action === 'release') {
    courierId = null;
    order.courier = null;
    delete order.rideAssignment;
  }
  if (action === 'pickup' && ride && input.boarded !== true) fail(400, 'Konfirmasi bahwa penumpang sudah naik.');
  if (action === 'pickup' && isFood && input.pickedUp !== true) fail(400, 'Konfirmasi bahwa pesanan makanan sudah diambil dari resto.');
  if (action === 'pickup' && !ride && !isFood) {
    if (order.paymentCode !== 'qris' && input.cash !== true) fail(400, 'Konfirmasi penerimaan uang tunai terlebih dahulu.');
    order.paidAt = now();
  }
  if (action === 'complete' && (ride || isFood)) order.paidAt ??= now();
  let reason = '';
  if (action === 'issue') {
    reason = field(input.reason, 'Alasan kendala', 300);
    order.issue = reason;
  }
  if (action === 'courierCancel') {
    reason = field(input.reason, 'Alasan pembatalan', 300, false);
    order.cancelledByCourier = true;
    if (reason) order.cancelReason = reason;
  }
  order.status = rule[2];
  const changedAt = Date.now();
  order.events.push({ text: reason ? `${rule[3]} — ${reason}` : rule[3], at: new Date(changedAt).toISOString() });
  if (!save(order, previous, courierId, order.status === 'finished' ? changedAt + chatRetention : null)) {
    fail(409, 'Status pesanan sudah berubah. Muat ulang daftar.');
  }
  if (previous !== order.status) liveRideRoutes.clear(order.id);
}

async function api(req, res, url, path, portal) {
  const method = req.method;
  if (method === 'POST' && ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) fail(403, 'Asal permintaan tidak diizinkan.');
  if (method === 'GET' && path === '/api/config') return send(res, { routing: Boolean(key), tileKey: process.env.GEOAPIFY_TILE_KEY || '', places, paymentMethods: getPaymentMethods() });
  if (method === 'GET' && path === '/api/captcha') return send(res, auth.issueCaptcha());
  if (method === 'POST' && ['/api/register', '/api/login'].includes(path)) {
    const registering = path === '/api/register';
    if (registering && portal.role !== 'pemesan') fail(404, 'Halaman atau tindakan tidak ditemukan.');
    const input = await body(req);
    const previous = portal.role === 'pemesan' ? auth.current(req, portal) : null;
    const user = registering ? await auth.register(req, res, portal, input) : await auth.login(req, res, portal, input);
    if (previous && previous.user.id !== user.id) customerPush.dropSession(previous.tokenHash);
    return send(res, user, registering ? 201 : 200);
  }
  if (method === 'POST' && path === '/api/logout') {
    await body(req);
    const session = portal.role === 'pemesan' ? auth.current(req, portal) : null;
    if (session) customerPush.dropSession(session.tokenHash);
    auth.clear(req, res, portal);
    return send(res, {});
  }
  const session = auth.current(req, portal);
  if (method === 'GET' && path === '/api/me') return send(res, session?.user ?? null);
  if (!session) fail(401, 'Silakan masuk untuk melanjutkan.');
  const { user, tokenHash } = session;
  const { role } = user;
  if (method === 'POST' && path === '/api/password') {
    await auth.changePassword(req, res, portal, session, await body(req), () => {
      if (role === 'pemesan') customerPush.dropOtherUserSubscriptions(user.id, tokenHash);
    });
    return send(res, {});
  }
  if (role === 'pemesan') {
    if (method === 'GET' && path === '/api/push') {
      return send(res, { publicKey: customerPush.publicKey });
    }
    if (method === 'POST' && path === '/api/push/subscribe') {
      const input = await body(req);
      if (auth.current(req, portal)?.tokenHash !== tokenHash) fail(401, 'Silakan masuk untuk melanjutkan.');
      customerPush.subscribe(user.id, tokenHash, input);
      return send(res, {});
    }
    if (method === 'POST' && path === '/api/push/unsubscribe') {
      const { endpoint } = await body(req);
      customerPush.unsubscribe(user.id, endpoint);
      return send(res, {});
    }
  }
  if (method === 'GET' && path === '/api/chats') return send(res, chatInbox(user));
  if (method === 'GET' && path === '/api/rides/location-session' && ['pemesan', 'kurir'].includes(role)) {
    const row = role === 'pemesan'
      ? db.prepare(`SELECT * FROM orders WHERE owner_id = ? AND courier_id IS NOT NULL AND status = 'delivering'
          AND json_extract(data, '$.service') = 'ride' ORDER BY rowid DESC LIMIT 1`).get(user.id)
      : db.prepare(`SELECT * FROM orders WHERE courier_id = ? AND owner_id IS NOT NULL AND status = 'assigned'
          AND json_extract(data, '$.service') = 'ride' ORDER BY rowid DESC LIMIT 1`).get(user.id);
    if (!row) return send(res, null);
    const { id, status, service, rideAssignment } = readOrder(row);
    return send(res, { id, status, service, ...(role === 'kurir' ? { rideAssignment } : {}) });
  }
  if (method === 'GET' && path === '/api/deliveries/location-session' && role === 'kurir') {
    const orders = db.prepare(`SELECT id, status, COALESCE(json_extract(data, '$.service'), 'delivery') AS service, json_extract(data, '$.rideAssignment') AS rideAssignment
      FROM orders WHERE courier_id = ? AND owner_id IS NOT NULL AND status IN ('assigned', 'delivering')
      AND COALESCE(json_extract(data, '$.service'), 'delivery') IN ('delivery', 'food') ORDER BY rowid DESC`).all(user.id);
    return send(res, orders);
  }
  const trackingPath = /^\/api\/(rides|deliveries|foods)\/(NY-[A-F0-9]{8})(\/photo)?$/.exec(path);
  if (method === 'GET' && trackingPath && (role === 'pemesan' || role === 'kurir' && !trackingPath[3])) {
    const [, service, id, photo] = trackingPath;
    const expectedService = { rides: 'ride', deliveries: 'delivery', foods: 'food' }[service];
    const row = role === 'pemesan'
      ? db.prepare('SELECT * FROM orders WHERE id = ? AND owner_id = ?').get(id, user.id)
      : db.prepare('SELECT * FROM orders WHERE id = ? AND courier_id = ? AND owner_id IS NOT NULL').get(id, user.id);
    const order = row && readOrder(row);
    if (!order || (order.service || 'delivery') !== expectedService) fail(404, 'Pesanan tidak ditemukan.');
    const activeDriver = messagingStatuses.has(order.status) ? row.courier_id : null;
    if (photo) {
      if (!activeDriver) fail(404, 'Foto pengemudi tidak tersedia.');
      return sendPhoto(res, auth.getCourierPhoto(activeDriver));
    }
    const location = activeRideLocation(order);
    const passengerPhase = service === 'rides' && order.status === 'delivering';
    const driverLocation = passengerPhase ? null : location;
    const passengerLocation = passengerPhase ? location : null;
    const liveRoute = liveRideRoutes.get(id, order.status, location, order.status === 'assigned' ? order.from : order.to);
    if (role === 'kurir') return send(res, { status: order.status, driverLocation, passengerLocation, liveRoute });
    return send(res, { ...visible(order, role, row.owner_id, row.chat_expires_at), driver: activeDriver ? auth.trackingDriver(activeDriver) : null,
      driverLocation, liveRoute, ...(service === 'rides' ? { passengerLocation } : {}) });
  }
  const orderLocation = /^\/api\/(rides|deliveries|foods)\/(NY-[A-F0-9]{8})\/location$/.exec(path);
  if (method === 'POST' && orderLocation && (role === 'kurir' || role === 'pemesan' && orderLocation[1] === 'rides')) {
    const input = await body(req);
    if (auth.current(req, portal)?.tokenHash !== tokenHash) fail(401, 'Silakan masuk untuk melanjutkan.');
    const serviceType = { rides: 'ride', deliveries: 'delivery', foods: 'food' }[orderLocation[1]];
    updateOrderLocation(orderLocation[2], serviceType, user, input);
    return send(res, {});
  }
  if (method === 'POST' && path === '/api/profile' && role === 'pemesan') {
    return send(res, auth.updateCustomerProfile(user.id, await body(req)));
  }
  if (method === 'GET' && path === '/api/orders/active' && role === 'pemesan') {
    const orders = db.prepare(`SELECT id, status, COALESCE(json_extract(data, '$.service'), 'delivery') AS service FROM orders
      WHERE owner_id = ? AND status IN ('waiting', 'assigned', 'delivering', 'issue', 'returning')
      ORDER BY rowid DESC`).all(user.id);
    return send(res, orders);
  }
  if (method === 'GET' && path === '/api/state') {
    if (role === 'resto') {
      const restaurant = food.getRestaurant(user.restaurantId);
      const rows = db.prepare(`SELECT * FROM orders WHERE json_extract(data, '$.service') = 'food'
        AND json_extract(data, '$.restaurant.id') = ? ORDER BY rowid DESC`).all(user.restaurantId);
      const orders = rows.map(row => {
        const { rideAssignment, from, to, recipient, ...order } = readOrder(row);
        return { ...order, destinationName: to?.name || null, recipientName: recipient?.name || null, chatAvailable: false };
      });
      return send(res, { settings: { open: restaurant.open }, restaurant, couriers: [], orders });
    }
    const rows = role === 'admin' ? db.prepare('SELECT * FROM orders ORDER BY rowid DESC').all()
      : role === 'pemesan' ? db.prepare('SELECT * FROM orders WHERE owner_id = ? ORDER BY rowid DESC').all(user.id)
      : db.prepare("SELECT * FROM orders WHERE courier_id = ? OR (status = 'waiting' AND owner_id IS NOT NULL) ORDER BY rowid DESC").all(user.id);
    const settings = role === 'admin' ? getSettings() : role === 'kurir' ? { online: user.online } : {};
    const couriers = role === 'admin' ? auth.listCouriers() : [];
    return send(res, { settings, couriers, orders: rows.map(row => visible(readOrder(row), role, row.owner_id, row.chat_expires_at)) });
  }
  if (role === 'admin') {
    const courierBodyLimit = 3 * 1024 * 1024;
    if (method === 'POST' && path === '/api/couriers') return send(res, await auth.add(await body(req, courierBodyLimit), 'kurir'), 201);
    const courier = /^\/api\/couriers\/([a-f0-9-]{36})$/.exec(path);
    if (method === 'POST' && courier) return send(res, await auth.updateCourier(courier[1], await body(req, courierBodyLimit)));
    const courierPhoto = /^\/api\/couriers\/([a-f0-9-]{36})\/photo$/.exec(path);
    if (method === 'GET' && courierPhoto) return sendPhoto(res, auth.getCourierPhoto(courierPhoto[1]));
    if (method === 'GET' && path === '/api/customers') return send(res, auth.listCustomers());
    const customerPassword = /^\/api\/customers\/([a-f0-9-]{36})\/password$/.exec(path);
    if (method === 'POST' && customerPassword) {
      await auth.resetCustomerPassword(customerPassword[1], (await body(req)).password);
      customerPush.dropUserSubscriptions(customerPassword[1]);
      return send(res, {});
    }
  }
  const courierPhone = /^\/api\/couriers\/([a-f0-9-]{36})\/phone$/.exec(path);
  if (method === 'POST' && courierPhone && role === 'admin') {
    const { phone } = await body(req);
    return send(res, auth.updateCourierPhone(courierPhone[1], phone));
  }
  if (['pemesan', 'admin', 'resto'].includes(role)) {
    if (method === 'GET' && path === '/api/food/catalog' && role !== 'resto') return send(res, food.catalog(url.searchParams.get('q') || ''));
    const restoDetail = /^\/api\/food\/restaurants\/(RS-[A-F0-9]{8})$/.exec(path);
    if (method === 'GET' && restoDetail) {
      if (role === 'resto' && restoDetail[1] !== user.restaurantId) fail(404, 'Resto tidak ditemukan.');
      return send(res, food.getRestaurant(restoDetail[1]));
    }
    const bannerImage = /^\/api\/food\/banners\/(BN-[A-F0-9]{8})\/image$/.exec(path);
    if (method === 'GET' && bannerImage && role !== 'resto') return sendPhoto(res, food.getBannerImage(bannerImage[1]));
    const restoImage = /^\/api\/food\/restaurants\/(RS-[A-F0-9]{8})\/image$/.exec(path);
    if (method === 'GET' && restoImage) return sendPhoto(res, food.getRestaurantImage(restoImage[1]));
    const menuImage = /^\/api\/food\/menus\/(MN-[A-F0-9]{8})\/image$/.exec(path);
    if (method === 'GET' && menuImage) return sendPhoto(res, food.getMenuImage(menuImage[1]));
  }
  const mediaBodyLimit = 3 * 1024 * 1024;
  if (role === 'admin') {
    if (method === 'GET' && path === '/api/food/banners') return send(res, food.listBanners(false));
    if (method === 'POST' && path === '/api/food/banners') return send(res, food.addBanner(await body(req, mediaBodyLimit)), 201);
    const bannerPath = /^\/api\/food\/banners\/(BN-[A-F0-9]{8})$/.exec(path);
    if (method === 'POST' && bannerPath) return send(res, food.updateBanner(bannerPath[1], await body(req, mediaBodyLimit)));
    const bannerDelete = /^\/api\/food\/banners\/(BN-[A-F0-9]{8})\/delete$/.exec(path);
    if (method === 'POST' && bannerDelete) { await body(req); food.deleteBanner(bannerDelete[1]); return send(res, {}); }
    if (method === 'GET' && path === '/api/food/restaurants') return send(res, food.listRestaurants(true));
    if (method === 'POST' && path === '/api/food/restaurants') return send(res, await food.addRestaurant(await body(req, mediaBodyLimit)), 201);
    const restoPath = /^\/api\/food\/restaurants\/(RS-[A-F0-9]{8})$/.exec(path);
    if (method === 'POST' && restoPath) return send(res, await food.updateRestaurant(restoPath[1], await body(req, mediaBodyLimit)));
    const restoDelete = /^\/api\/food\/restaurants\/(RS-[A-F0-9]{8})\/delete$/.exec(path);
    if (method === 'POST' && restoDelete) { await body(req); food.deleteRestaurant(restoDelete[1]); return send(res, {}); }
    if (method === 'GET' && path === '/api/coupons') return send(res, coupons.list());
    if (method === 'POST' && path === '/api/coupons') return send(res, coupons.add(await body(req)), 201);
    const couponPath = /^\/api\/coupons\/(CP-[A-F0-9]{8})$/.exec(path);
    if (method === 'POST' && couponPath) return send(res, coupons.update(couponPath[1], await body(req)));
    const couponDelete = /^\/api\/coupons\/(CP-[A-F0-9]{8})\/delete$/.exec(path);
    if (method === 'POST' && couponDelete) { await body(req); coupons.remove(couponDelete[1]); return send(res, {}); }
    if (method === 'GET' && path === '/api/payment-methods') return send(res, getPaymentMethods());
    if (method === 'POST' && path === '/api/payment-methods') {
      const { cash, qris } = await body(req);
      if (typeof cash !== 'boolean' || typeof qris !== 'boolean') fail(400, 'Pengaturan metode pembayaran tidak valid.');
      if (!cash && !qris) fail(400, 'Minimal satu metode pembayaran harus aktif.');
      db.prepare('UPDATE settings SET cash_enabled = ?, qris_enabled = ? WHERE id = 1').run(Number(cash), Number(qris));
      return send(res, getPaymentMethods());
    }
  }
  if (role === 'resto') {
    if (method === 'GET' && path === '/api/food/my-restaurant') return send(res, food.getRestaurant(user.restaurantId));
    if (method === 'POST' && path === '/api/food/my-restaurant') {
      const { password: _ignored, contractDuration: _cd, contractCustomDate: _ccd, ...restoInput } = await body(req, mediaBodyLimit);
      return send(res, await food.updateRestaurant(user.restaurantId, restoInput));
    }
    if (method === 'POST' && path === '/api/food/my-restaurant/open') {
      return send(res, food.setRestaurantOpen(user.restaurantId, (await body(req)).open));
    }
    if (method === 'POST' && path === '/api/food/menus') return send(res, food.addMenu(user.restaurantId, await body(req, mediaBodyLimit)), 201);
    const menuPath = /^\/api\/food\/menus\/(MN-[A-F0-9]{8})$/.exec(path);
    if (method === 'POST' && menuPath) return send(res, food.updateMenu(menuPath[1], await body(req, mediaBodyLimit), user.restaurantId));
    const menuDelete = /^\/api\/food\/menus\/(MN-[A-F0-9]{8})\/delete$/.exec(path);
    if (method === 'POST' && menuDelete) { await body(req); food.deleteMenu(menuDelete[1], user.restaurantId); return send(res, {}); }
  }
  if (method === 'GET' && path === '/api/search' && ['pemesan', 'admin', 'resto'].includes(role)) {
    const q = field(url.searchParams.get('q'), 'Pencarian', 160);
    if (q.length < 3) return send(res, []);
    if (!key) return send(res, places.filter(place => `${place.name} ${place.address}`.toLowerCase().includes(q.toLowerCase())));
    const result = await geo('geocode/autocomplete', { text: q, filter: 'countrycode:id', lang: 'id', limit: '6' });
    return send(res, (result.features ?? []).map(({ properties: p }) => ({ name: p.address_line1 || p.formatted, address: p.address_line2 || '', lat: p.lat, lon: p.lon })));
  }
  if (method === 'POST' && path === '/api/reverse-geocode' && ['pemesan', 'admin', 'resto'].includes(role)) {
    const { lat, lon } = coordinates(await body(req));
    if (!key) return send(res, null);
    const result = await geo('geocode/reverse', { lat, lon, lang: 'id', limit: 1 });
    const place = result.features?.[0]?.properties;
    const street = [place?.street, place?.housenumber].filter(Boolean).join(' ');
    const name = (place?.street ? street : place?.address_line1 || place?.formatted)?.trim().slice(0, 200);
    if (!name) return send(res, null);
    const address = (place.formatted || [name, place.address_line2].filter(Boolean).join(', ')).trim().slice(0, 250);
    return send(res, { lat, lon, name, address, hasStreet: Boolean(place.street || place.result_type === 'street') });
  }
  if (method === 'POST' && path === '/api/quote' && role === 'pemesan') {
    const input = await body(req);
    const { service = 'delivery' } = input;
    if (!['delivery', 'ride', 'food'].includes(service)) fail(400, 'Layanan tidak tersedia.');
    const from = point(input.from);
    const to = point(input.to);
    const route = await estimate(from, to);
    const tariff = getSettings();
    const fare = Math.max(tariff.minimum, tariff.base + route.meters * tariff.per_km / 1000);
    const total = Math.ceil(fare / 500) * 500;
    for (const [id, quote] of quotes) if (quote.expires <= Date.now()) quotes.delete(id);
    const quote = { id: randomUUID(), service, from, to, ...route, total, expires: Date.now() + 10 * 60_000 };
    quotes.set(quote.id, { ...quote, tokenHash });
    return send(res, quote);
  }
  if (method === 'POST' && path === '/api/coupons/check' && role === 'pemesan') {
    const input = await body(req);
    const quote = quotes.get(input.quoteId);
    if (!quote || quote.tokenHash !== tokenHash || quote.expires <= Date.now()) {
      fail(409, 'Estimasi kedaluwarsa. Hitung tarif kembali.');
    }
    let subtotal = 0;
    if (quote.service === 'food') {
      const prepared = food.prepareOrder(input.restaurantId, input.items);
      subtotal = prepared.subtotal;
    }
    return send(res, coupons.preview(input.code, { service: quote.service, serviceFee: quote.total, subtotal }));
  }
  if (method === 'POST' && path === '/api/orders' && role === 'pemesan') {
    const input = await body(req);
    const { service = 'delivery' } = input;
    const quote = quotes.get(input.quoteId);
    if (!quote || quote.tokenHash !== tokenHash || quote.expires <= Date.now()) fail(409, 'Estimasi kedaluwarsa. Hitung tarif kembali.');
    if (service !== quote.service) fail(409, 'Estimasi tidak sesuai layanan. Hitung tarif kembali.');
    let details;
    let total = quote.total;
    if (service === 'ride') {
      details = { service, item: 'NerapakRide', passenger: contact(input.passenger, 'penumpang') };
    } else if (service === 'food') {
      const prepared = food.prepareOrder(input.restaurantId, input.items);
      if (Math.abs(quote.from.lat - prepared.restaurant.lat) > 1e-6 || Math.abs(quote.from.lon - prepared.restaurant.lon) > 1e-6) {
        fail(409, 'Lokasi resto berubah. Hitung ongkir kembali.');
      }
      const deliveryFee = quote.total;
      total = deliveryFee + prepared.subtotal;
      details = {
        service: 'food',
        item: prepared.item,
        restaurant: prepared.restaurant,
        items: prepared.items,
        foodSubtotal: prepared.subtotal,
        deliveryFee,
        recipient: contact(input.recipient, 'penerima')
      };
    } else {
      details = { item: field(input.item, 'Jenis barang', 80), sender: contact(input.sender, 'pengirim'), recipient: contact(input.recipient, 'penerima') };
    }
    const paymentCode = input.paymentMethod ?? 'cash';
    if (!['cash', 'qris'].includes(paymentCode)) fail(400, 'Metode pembayaran tidak valid.');
    if (!getPaymentMethods()[paymentCode]) fail(409, 'Metode pembayaran sedang tidak tersedia. Pilih metode lain.');
    const paymentMethod = paymentCode === 'qris' ? 'QRIS' : 'Tunai';
    const id = `NY-${randomUUID().split('-')[0].toUpperCase()}`;
    const order = {
      id, status: 'waiting', from: quote.from, to: quote.to, meters: quote.meters, geometry: quote.geometry,
      mode: quote.mode, total, paymentCode, paymentMethod, ...details,
      pickupNote: field(input.pickupNote, 'Catatan alamat jemput', 250, false),
      destinationNote: field(input.destinationNote, 'Catatan alamat tujuan', 250, false),
      note: field(input.note, 'Catatan', 300, false),
      createdAt: now(), events: [{ text: 'Pesanan dibuat', at: now() }]
    };
    const couponCode = typeof input.couponCode === 'string' ? input.couponCode.trim() : '';
    db.exec('BEGIN IMMEDIATE');
    try {
      if (couponCode) {
        const applied = coupons.redeem(couponCode, {
          service,
          serviceFee: quote.total,
          subtotal: service === 'food' ? details.foodSubtotal : 0
        });
        order.originalTotal = applied.originalTotal;
        order.total = applied.finalTotal;
        order.coupon = {
          id: applied.id,
          code: applied.code,
          scope: applied.scope,
          discountType: applied.discountType,
          discountValue: applied.discountValue,
          discountAmount: applied.discountAmount
        };
      }
      db.prepare('INSERT INTO orders (id, status, data, owner_id) VALUES (?, ?, ?, ?)').run(id, order.status, JSON.stringify(order), user.id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    quotes.delete(quote.id);
    return send(res, visible(order, role, user.id), 201);
  }
  const chatId = /^\/api\/orders\/(NY-[A-F0-9]{8})\/messages$/.exec(path);
  if (chatId && method === 'GET') return send(res, orderChat(chatId[1], user));
  if (chatId && method === 'POST') return send(res, orderChat(chatId[1], user, await body(req)), 201);
  const chatReadId = /^\/api\/orders\/(NY-[A-F0-9]{8})\/messages\/read$/.exec(path);
  if (chatReadId && method === 'POST') return send(res, orderChat(chatReadId[1], user, await body(req), true));
  const actionId = /^\/api\/orders\/(NY-[A-F0-9]{8})$/.exec(path);
  if (method === 'POST' && actionId) {
    const input = await body(req);
    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(actionId[1]);
    const queued = row?.status === 'waiting' && row.owner_id && input.action === 'accept';
    if (!row || (role === 'pemesan' && row.owner_id !== user.id) ||
        (role === 'kurir' && row.courier_id !== user.id && !queued)) fail(404, 'Pesanan tidak ditemukan.');
    const order = readOrder(row);
    transition(order, user, input, row);
    return send(res, visible(order, role, row.owner_id, row.chat_expires_at));
  }
  if (method === 'POST' && path === '/api/online' && role === 'kurir') {
    const { online } = await body(req);
    if (typeof online !== 'boolean') fail(400, 'Status driver tidak valid.');
    db.prepare('UPDATE users SET online = ? WHERE id = ?').run(Number(online), user.id);
    return send(res, { online });
  }
  if (method === 'POST' && path === '/api/tariff' && role === 'admin') {
    const { base, per_km, minimum } = await body(req);
    if (![base, per_km, minimum].every(n => Number.isInteger(n) && n >= 0 && n <= 1_000_000) || per_km === 0) fail(400, 'Masukkan tarif yang valid.');
    db.prepare('UPDATE settings SET base = ?, per_km = ?, minimum = ? WHERE id = 1').run(base, per_km, minimum);
    return send(res, getSettings());
  }
  fail(404, 'Halaman atau tindakan tidak ditemukan.');
}

const assets = { '/app.js': ['app.js', 'text/javascript'], '/food.js': ['food.js', 'text/javascript'], '/coupons.js': ['coupons.js', 'text/javascript'], '/portals.js': ['portals.js', 'text/javascript'], '/map.js': ['map.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'], '/delivery-hero.png': ['delivery-hero.png', 'image/png'],
  '/customer-push.js': ['customer-push.js', 'text/javascript'], '/sw.js': ['sw.js', 'text/javascript'],
  '/ride-location.js': ['ride-location.js', 'text/javascript'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/app-icon-192.png': ['app-icon-192.png', 'image/png'], '/app-icon-512.png': ['app-icon-512.png', 'image/png'] };
const port = Number(process.env.PORT || 3000);

async function handleRequest(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' https://tile.openstreetmap.org https://maps.geoapify.com; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'");
  try {
    const url = new URL(req.url, 'http://localhost');
    const route = /^(\/[^/]+)?(\/api\/.*)$/.exec(url.pathname);
    if (route && Object.hasOwn(portals, route[1] || '/')) return await api(req, res, url, route[2], portals[route[1] || '/']);
    const pagePath = url.pathname.replace(/\/$/, '') || '/';
    const asset = Object.hasOwn(portals, pagePath) ? ['index.html', 'text/html'] : Object.hasOwn(assets, url.pathname) && assets[url.pathname];
    if (!asset || req.method !== 'GET') fail(404, 'Halaman tidak ditemukan.');
    const [file, type] = asset;
    const content = readFileSync(new URL(`./public/${file}`, import.meta.url));
    res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache' });
    res.end(pagePath === '/' ? content.toString('utf8').replace(
      'initial-scale=1', 'initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover'
    ) : content);
  } catch (error) {
    if (!error.status) console.error(error);
    if (!res.headersSent) send(res, { error: error.status ? error.message : 'Terjadi kesalahan pada server.' }, error.status || 500);
  }
}

function localHttps() {
  const host = process.env.NERAPAKYOU_LAN_HOST;
  if (!host) return;
  const lanPort = Number(process.env.NERAPAKYOU_LAN_PORT || 3443);
  const adapter = Object.values(networkInterfaces()).flat().find(info => info?.address === host && !info.internal);
  if (!adapter || !isIPv4(host) || !/^(?:10\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.)/.test(host) ||
      !Number.isInteger(lanPort) || lanPort < 1024 || lanPort > 65535) {
    throw new Error('Atur IP lokal dan port HTTPS yang valid dengan setup-lan-https.ps1.');
  }
  const ipv4Number = ip => ip.split('.').reduce((number, part) => (number << 8) + Number(part), 0);
  const mask = ipv4Number(adapter.netmask);
  const network = ipv4Number(host) & mask;
  const sslDir = new URL(`./data/lan-https/${host}/`, import.meta.url);
  const tls = {
    key: readFileSync(new URL('server-key.pem', sslDir)),
    cert: readFileSync(new URL('server.pem', sslDir)),
    minVersion: 'TLSv1.2'
  };
  const authority = `${host}:${lanPort}`;
  createHttpsServer(tls, (req, res) => {
    const peer = req.socket.remoteAddress;
    if (req.headers.host !== authority || !isIPv4(peer) || (ipv4Number(peer) & mask) !== network) {
      return send(res, { error: 'Akses hanya tersedia dari jaringan lokal.' }, 403);
    }
    void handleRequest(req, res);
  }).listen(lanPort, host, () => console.log(`NerapakYou melalui Wi-Fi/LAN di https://${authority}/`));
}

if (process.argv[2] === 'create-admin') {
  const [, , , email, name] = process.argv;
  const password = randomBytes(passwordPolicy.maxLength).toString('base64url').slice(0, passwordPolicy.maxLength);
  try {
    const admin = await auth.add({ email, name, password }, 'admin');
    console.log(`Email admin: ${admin.email}\nKata sandi: ${password}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
} else {
  purgeExpiredChats(Date.now());
  localHttps();
  createServer(handleRequest).listen(port, '127.0.0.1', function () {
    customerPush.start();
    const clearStaleLocations = db.prepare(`UPDATE ride_locations SET lat = NULL, lon = NULL, accuracy = NULL, observed_at = NULL
      WHERE observed_at <= ?`);
    clearStaleLocations.run(Date.now() - rideLocationLifetime);
    setInterval(() => {
      const time = Date.now();
      clearStaleLocations.run(time - rideLocationLifetime);
      liveRideRoutes.sweep(time);
      try { purgeExpiredChats(time); } catch { console.error('Pembersihan chat kedaluwarsa gagal.'); }
    }, rideLocationLifetime).unref();
    console.log(`NerapakYou tersedia di http://127.0.0.1:${this.address().port}`);
  });
}
