import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { generateRequestDetails } from 'web-push';
import { createCustomerPush } from '../customer-push.mjs';

test('Web Push queues private order alerts and retries or removes device subscriptions', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY);
    INSERT INTO users VALUES ('customer'), ('other'), ('courier');
    CREATE TABLE orders (id TEXT PRIMARY KEY, owner_id TEXT, courier_id TEXT);
    INSERT INTO orders VALUES ('NY-ABCDEF12', 'customer', 'courier');
    CREATE TABLE order_messages (id INTEGER PRIMARY KEY, order_id TEXT, courier_id TEXT);
    INSERT INTO order_messages VALUES (1, 'NY-ABCDEF12', 'courier'), (2, 'NY-ABCDEF12', 'courier'),
      (3, 'NY-ABCDEF12', 'courier'), (4, 'NY-ABCDEF12', 'courier'), (5, 'NY-ABCDEF12', 'courier');`);
  const curve = createECDH('prime256v1');
  const keys = { p256dh: curve.generateKeys().toString('base64url'), auth: randomBytes(16).toString('base64url') };
  const endpoint = 'https://fcm.googleapis.com/fcm/send/test-endpoint';
  const output = [];
  let status;
  const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
  const push = createCustomerPush(db, fail, async (subscription, data, options) => {
    const request = generateRequestDetails(subscription, data, options);
    assert.equal(request.headers['Content-Encoding'], 'aes128gcm');
    assert.ok(request.headers.Authorization.startsWith('vapid '));
    output.push({ endpoint: subscription.endpoint, data: JSON.parse(data) });
    if (status) throw Object.assign(new Error('Simulasi penyedia push'), { statusCode: status });
  });
  assert.equal(createCustomerPush(db, fail).publicKey, push.publicKey);
  assert.throws(() => push.subscribe('customer', 'session-a', { endpoint: 'https://example.com/private', keys }), { code: 400 });
  assert.throws(() => push.subscribe('customer', 'session-a', { endpoint, keys: { ...keys, auth: 'bad' } }), { code: 400 });
  push.subscribe('customer', 'session-a', { endpoint, keys });
  assert.throws(() => push.subscribe('other', 'session-b', { endpoint, keys }), { code: 409 });
  push.unsubscribe('other', endpoint);
  push.enqueue('customer', 1);
  push.enqueue('customer', 1);
  push.enqueue('other', 1);
  await push.drain();
  assert.deepEqual(output, [{ endpoint, data: { orderId: 'NY-ABCDEF12' } }]);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM web_push_outbox').get().total, 0);
  push.enqueue('customer', 2);
  status = 503;
  await push.drain();
  assert.equal(db.prepare('SELECT attempts FROM web_push_outbox').get().attempts, 1);
  db.exec('UPDATE web_push_outbox SET next_attempt_at = 0');
  status = 410;
  await push.drain();
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM web_push_subscriptions').get().total, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM web_push_outbox').get().total, 0);
  status = undefined;
  push.subscribe('customer', 'session-a', { endpoint, keys });
  push.enqueue('customer', 3);
  push.dropSession('session-a');
  await push.drain();
  assert.equal(output.length, 3);
  push.subscribe('customer', 'session-b', { endpoint, keys });
  push.enqueue('customer', 4);
  db.exec("UPDATE orders SET courier_id = 'other'");
  await push.drain();
  assert.equal(output.length, 3);
  push.enqueue('customer', 5);
  db.exec('UPDATE web_push_outbox SET expires_at = 0');
  await push.drain();
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM web_push_outbox').get().total, 0);
});

test('service worker shows an alert without an open tab and notification click opens customer chat', async () => {
  const handlers = new Map();
  const shown = [];
  const opened = [];
  const scope = {
    addEventListener: (name, callback) => handlers.set(name, callback),
    location: { origin: 'https://example.test' },
    registration: { showNotification: async (title, options) => shown.push({ title, options }) },
    clients: {
      matchAll: async () => [{ url: 'https://example.test/driver' }],
      openWindow: async url => opened.push(url)
    }
  };
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self: scope, URL });
  let done;
  const waitUntil = promise => { done = promise; };
  handlers.get('push')({ data: { json: () => ({ orderId: 'NY-ABCDEF12' }) }, waitUntil });
  await done;
  assert.equal(shown[0].title, 'Pesan baru di NerapakYou');
  assert.notEqual(shown[0].options.silent, true);
  handlers.get('notificationclick')({ notification: { close() {}, data: shown[0].options.data }, waitUntil });
  await done;
  assert.deepEqual(opened, ['https://example.test/#chat/NY-ABCDEF12']);
});
