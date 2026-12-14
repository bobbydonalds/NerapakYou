import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createECDH, randomBytes, scryptSync } from 'node:crypto';
import { mkdtempSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('session, order ownership and assignment enforce role access', { timeout: 20_000 }, async t => {
  const temp = mkdtempSync(join(tmpdir(), 'nerapak-test-'));
  const file = join(temp, 'app.sqlite');
  const fixture = new DatabaseSync(file);
  fixture.exec('CREATE TABLE orders (id TEXT PRIMARY KEY, status TEXT NOT NULL, data TEXT NOT NULL)');
  fixture.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL, password_hash TEXT NOT NULL, online INTEGER NOT NULL DEFAULT 0)`);
  const legacyPassword = 'test-legacy-password';
  const legacySalt = 'legacy-test-salt';
  fixture.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?)').run('legacy', 'Akun lama', 'legacy@test.example',
    'pemesan', legacySalt + ':' + scryptSync(legacyPassword, legacySalt, 64).toString('hex'), 0);
  const legacyCourierId = '00000000-0000-4000-8000-000000000001';
  fixture.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?)').run(legacyCourierId, 'Kurir lama', 'legacy-courier@test.example',
    'kurir', legacySalt + ':' + scryptSync(legacyPassword, legacySalt, 64).toString('hex'), 0);
  fixture.prepare('INSERT INTO orders VALUES (?, ?, ?)').run('NY-FFFFFFFF', 'waiting', JSON.stringify({ item: 'Legacy', pin: '1111' }));
  fixture.close();
  const env = { ...process.env, PORT: '0', NERAPAKYOU_DB: file, GEOAPIFY_API_KEY: '', NERAPAKYOU_SECURE_COOKIE: '' };
  const seed = spawnSync(process.execPath, ['server.mjs', 'create-admin', 'admin@test.example', 'Ayu'], { env, encoding: 'utf8' });
  assert.equal(seed.status, 0, seed.stderr);
  const adminPassword = seed.stdout.match(/Kata sandi: (\S+)/)?.[1];
  assert.ok(adminPassword);
  const server = spawn(process.execPath, ['server.mjs'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
    unlinkSync(file);
    rmdirSync(temp);
  });
  const [startup] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(5000) });
  const origin = String(startup).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(origin && !origin.endsWith(':0'));

  const cookies = {};
  const prefixes = { admin: '/admin', courier: '/driver', other: '/driver' };
  async function call(client, path, input, status = 200, headers = {}, prefix = prefixes[client] || '') {
    const response = await fetch(origin + prefix + '/api/' + path, {
      method: input ? 'POST' : 'GET',
      headers: { ...(input ? { 'Content-Type': 'application/json' } : {}), ...(cookies[client] ? { Cookie: cookies[client] } : {}), ...headers },
      body: input ? JSON.stringify(input) : undefined
    });
    const result = await response.json();
    assert.equal(response.status, status, path);
    const cookie = response.headers.get('set-cookie');
    if (cookie) {
      assert.match(cookie, /HttpOnly; SameSite=Strict/);
      assert.ok(cookie.includes(`Path=${prefix || '/'};`));
      cookies[client] = cookie.split(';')[0];
    }
    return result;
  }
  const password = 'test-account-password';
  const account = (client, role) => ({ name: client, email: client + '@test.example', password, role, phone: '0812-3456-7890' });
  for (const path of ['/', '/admin', '/driver']) {
    const page = await fetch(origin + path);
    assert.equal(page.status, 200, path);
    assert.match(await page.text(), /NerapakYou/);
  }
  assert.equal(await call('guest', 'me'), null);
  assert.equal(await call('guest', 'me', null, 200, {}, '/admin'), null);
  assert.equal(await call('guest', 'me', null, 200, {}, '/driver'), null);
  await call('guest', 'register', account('fake'), 404, {}, '/admin');
  await call('guest', 'register', account('fake'), 404, {}, '/driver');
  await call('guest', 'state', null, 401);
  await call('guest', 'session', { role: 'admin' }, 401);
  assert.equal((await call('legacy', 'login', { email: 'legacy@test.example', password: legacyPassword })).phone, null);
  await call('one', 'register', { ...account('one'), phone: '' }, 400);
  await call('one', 'register', { ...account('one'), phone: '12345' }, 400);
  const registered = await call('one', 'register', account('one', 'admin'), 201);
  assert.equal(registered.role, 'pemesan');
  assert.equal(registered.phone, '+6281234567890');
  assert.equal((await call('one', 'me')).phone, registered.phone);
  await call('one', 'login', account('one'), 401, {}, '/admin');
  await call('one', 'login', account('one'), 401, {}, '/driver');
  assert.equal((await call('two', 'register', { ...account('two'), phone: '+6282234567890' }, 201)).phone, '+6282234567890');
  const profileInput = { name: 'Pemesan Baru', email: 'baru@test.example', phone: '082345678901' };
  await call('guest', 'profile', profileInput, 401);
  const legacyUpdated = await call('legacy', 'profile', profileInput);
  assert.equal(legacyUpdated.phone, '+6282345678901');
  assert.equal(legacyUpdated.email, profileInput.email);
  await call('legacy', 'login', { email: 'legacy@test.example', password: legacyPassword }, 401);
  assert.equal((await call('legacy', 'login', { email: profileInput.email, password: legacyPassword })).name, profileInput.name);
  await call('one', 'profile', { ...profileInput, email: 'two@test.example' }, 409);
  await call('one', 'profile', { ...profileInput, phone: '12345' }, 400);
  const second = await call('two', 'me');
  const first = await call('one', 'profile', { ...profileInput, email: 'one@test.example', id: second.id, role: 'admin' });
  assert.equal(first.id, registered.id);
  assert.equal(first.role, 'pemesan');
  assert.equal((await call('one', 'me')).phone, first.phone);
  assert.deepEqual(await call('two', 'me'), second);
  await call('one', 'couriers', account('fake'), 404);
  await call('one', 'tariff', { base: 0, per_km: 1, minimum: 0 }, 404);
  await call('admin', 'login', { email: 'admin@test.example', password }, 401);
  await call('admin', 'login', { email: 'ADMIN@test.example', password: adminPassword });
  await call('admin', 'profile', profileInput, 404);
  await call('admin', 'login', { email: 'admin@test.example', password: adminPassword }, 401, {}, '');
  await call('admin', 'state', null, 401, { Cookie: cookies.admin.replace('nerapak_session_admin', 'nerapak_session_pemesan') }, '');
  assert.deepEqual((await call('admin', 'state')).orders.map(o => o.id), ['NY-FFFFFFFF']);
  await call('admin', 'couriers', { ...account('courier'), phone: undefined }, 400);
  await call('admin', 'couriers', { ...account('courier'), phone: '12345' }, 400);
  for (const id of ['courier', 'other']) {
    const { id: courierId, role, phone } = await call('admin', 'couriers', account(id, 'admin'), 201);
    assert.equal(role, 'kurir');
    assert.equal(phone, '+6281234567890');
    const who = await call(id, 'login', account(id));
    assert.equal(who.id, courierId);
    assert.equal(who.phone, phone);
    await call(id, 'online', { online: true });
  }
  const legacyPhonePath = `couriers/${legacyCourierId}/phone`;
  const before = (await call('admin', 'state')).couriers.find(courier => courier.id === legacyCourierId);
  assert.equal(before.phone, null);
  await call('one', legacyPhonePath, { phone: '081234567890' }, 404);
  await call('courier', legacyPhonePath, { phone: '081234567890' }, 404);
  await call('admin', `couriers/${registered.id}/phone`, { phone: '081234567890' }, 404);
  assert.equal((await call('admin', legacyPhonePath, { phone: '081234567890' })).phone, '+6281234567890');
  await call('admin', legacyPhonePath, { phone: '12345' }, 400);
  const edited = await call('admin', legacyPhonePath, { phone: '+6282234567890' });
  assert.equal(edited.phone, '+6282234567890');
  assert.equal(edited.email, before.email);
  assert.equal((await call('admin', 'state')).couriers.find(courier => courier.id === legacyCourierId).phone, edited.phone);
  assert.deepEqual((await call('one', 'state')).couriers, []);
  await call('courier', 'login', account('courier'), 401, {}, '/admin');
  const mixedCookie = `${cookies.one}; ${cookies.admin}; ${cookies.courier}`;
  for (const [prefix, role] of [['', 'pemesan'], ['/admin', 'admin'], ['/driver', 'kurir']]) {
    assert.equal((await call('guest', 'me', null, 200, { Cookie: mixedCookie }, prefix)).role, role);
  }
  const { places } = await call('guest', 'config');
  await call('guest', 'reverse-geocode', { lat: places[0].lat, lon: places[0].lon }, 401);
  await call('courier', 'reverse-geocode', { lat: places[0].lat, lon: places[0].lon }, 404);
  await call('one', 'reverse-geocode', { lat: 91, lon: places[0].lon }, 400);
  assert.equal(await call('one', 'reverse-geocode', { lat: places[0].lat, lon: places[0].lon }), null);
  const quote = await call('one', 'quote', { from: places[0], to: places[1] });
  const input = {
    quoteId: quote.id, sender: { name: 'Pengirim', phone: '081234567890' }, recipient: { name: 'Penerima', phone: '082345678901' },
    item: 'Dokumen privat', note: 'Catatan privat', pickupNote: 'No. 12, pagar biru', destinationNote: 'Samping apotek'
  };
  await call('two', 'orders', input, 409);
  await call('one', 'orders', { ...input, pickupNote: 'a'.repeat(251) }, 400);
  await call('one', 'orders', { ...input, destinationNote: 'a'.repeat(251) }, 400);
  const created = await call('one', 'orders', input, 201);
  assert.equal(created.pickupNote, input.pickupNote);
  assert.equal(created.destinationNote, input.destinationNote);
  const route = 'orders/' + created.id;
  const messages = route + '/messages';
  await call('one', 'orders', input, 409);
  assert.deepEqual((await call('two', 'state')).orders, []);
  await call('two', route, { action: 'cancel' }, 404);
  const waiting = (await call('courier', 'state')).orders;
  assert.deepEqual(waiting.map(o => o.id), [created.id]);
  for (const member of ['sender', 'recipient', 'from', 'to', 'note', 'pickupNote', 'destinationNote', 'pin']) assert.equal(waiting[0][member], undefined);
  await call('other', route, { action: 'pickup', cash: true }, 404);
  const courierId = (await call('courier', 'me')).id;
  const text = { courierId, clientId: 'customer-1', text: 'Paket di pagar biru.' };
  await call('one', messages, null, 409);
  await call('courier', messages, text, 404);
  const assigned = await call('admin', route, { action: 'assign', courierId });
  assert.equal(assigned.courier, 'courier');
  assert.deepEqual(await call('one', messages), { courierId, canSend: true, messages: [] });
  await call('two', messages, null, 404);
  await call('other', messages, null, 404);
  await call('admin', messages, null, 404);
  await call('one', messages, { ...text, text: 'a'.repeat(501) }, 400);
  const sent = await call('one', messages, { ...text, senderId: courierId }, 201);
  assert.equal(sent.senderId, registered.id);
  assert.deepEqual(await call('one', messages, text, 201), sent);
  assert.equal((await call('one', 'chats')).latestIncomingId, 0);
  assert.equal((await call('courier', 'chats')).latestIncomingId, sent.id);
  const answer = await call('courier', messages, { courierId, clientId: 'courier-1', text: 'Siap, saya menuju lokasi.' }, 201);
  assert.equal(answer.senderId, courierId);
  assert.deepEqual((await call('courier', messages)).messages, [sent, answer]);
  const read = messages + '/read';
  const courierInbox = await call('courier', 'chats');
  assert.equal(courierInbox.unread, 1);
  assert.equal(courierInbox.threads[0].orderId, created.id);
  assert.equal(courierInbox.threads[0].lastText, answer.text);
  assert.equal(courierInbox.latestIncomingId, sent.id);
  assert.equal((await call('one', 'chats')).latestIncomingId, answer.id);
  assert.equal((await call('one', 'chats')).unread, 1);
  assert.deepEqual(await call('other', 'chats'), { threads: [], unread: 0, incomingCursor: 0, latestIncomingId: 0 });
  await call('admin', 'chats', null, 404);
  await call('two', read, { courierId, lastReadId: answer.id }, 404);
  await call('one', read, { courierId, lastReadId: answer.id + 100 }, 400);
  assert.equal((await call('one', read, { courierId, lastReadId: answer.id })).lastReadId, answer.id);
  assert.equal((await call('one', read, { courierId, lastReadId: sent.id })).lastReadId, answer.id);
  const readInbox = await call('one', 'chats');
  assert.equal(readInbox.unread, 0);
  assert.equal(readInbox.latestIncomingId, answer.id);
  assert.equal((await call('courier', 'chats')).unread, 1);
  await call('courier', read, { courierId, lastReadId: sent.id });
  assert.equal((await call('courier', 'chats')).unread, 0);
  await call('admin', route, { action: 'release' });
  await call('courier', messages, null, 404);
  const releasedInbox = await call('courier', 'chats');
  assert.equal(releasedInbox.latestIncomingId, 0);
  assert.equal(releasedInbox.incomingCursor, sent.id);
  const replacementId = (await call('other', 'me')).id;
  await call('admin', route, { action: 'assign', courierId: replacementId });
  assert.deepEqual(await call('other', messages), { courierId: replacementId, canSend: true, messages: [] });
  assert.equal((await call('other', 'chats')).unread, 0);
  await call('one', read, { courierId, lastReadId: answer.id }, 409);
  await call('one', messages, text, 409);
  await call('admin', route, { action: 'release' });
  assert.equal((await call('courier', route, { action: 'accept' })).chatAvailable, true);
  assert.deepEqual((await call('one', messages)).messages, [sent, answer]);
  const courierOrder = (await call('courier', 'state')).orders[0];
  assert.equal(courierOrder.sender.name, 'Pengirim');
  assert.equal(courierOrder.pickupNote, input.pickupNote);
  assert.equal(courierOrder.destinationNote, input.destinationNote);
  assert.deepEqual((await call('other', 'state')).orders, []);
  await call('other', route, { action: 'accept' }, 404);
  await call('courier', route, { action: 'pickup' }, 400);
  const picked = await call('courier', route, { action: 'pickup', cash: true });
  assert.ok(picked.paidAt);
  assert.equal(picked.pin, undefined);
  const owned = (await call('one', 'state')).orders[0];
  assert.equal(owned.pickupNote, input.pickupNote);
  assert.equal(owned.destinationNote, input.destinationNote);
  assert.match(owned.pin, /^\d{4}$/);
  assert.ok((await call('admin', 'state')).orders.every(order => !order.pin));
  await call('courier', route, { action: 'complete', pin: '0000' }, 400);
  assert.equal((await call('courier', route, { action: 'complete', pin: owned.pin })).status, 'finished');
  assert.deepEqual(await call('one', messages), { courierId, canSend: false, messages: [sent, answer] });
  await call('courier', messages, { courierId, clientId: 'courier-2', text: 'Pesan setelah selesai.' }, 409);
  await call('guest', 'push', null, 401);
  await call('courier', 'push', null, 404);
  await call('admin', 'push', null, 404);
  const pushConfig = await call('one', 'push');
  assert.deepEqual(Object.keys(pushConfig), ['publicKey']);
  assert.equal(Buffer.from(pushConfig.publicKey, 'base64url').length, 65);
  const pushEndpoint = 'https://fcm.googleapis.com/fcm/send/test-web-push';
  const subscription = { endpoint: pushEndpoint, keys: { p256dh: createECDH('prime256v1').generateKeys().toString('base64url'), auth: randomBytes(16).toString('base64url') } };
  await call('courier', 'push/subscribe', subscription, 404);
  await call('one', 'push/subscribe', { ...subscription, endpoint: 'http://127.0.0.1/private' }, 400);
  await call('one', 'push/subscribe', subscription);
  await call('two', 'push/unsubscribe', { endpoint: pushEndpoint });
  await call('two', 'push/subscribe', subscription, 409);
  await call('one', 'logout', {}, 403, { 'Sec-Fetch-Site': 'cross-site' });
  const oldCookie = cookies.one;
  await call('one', 'logout', {});
  await call('one', 'state', null, 401, { Cookie: oldCookie });
  await call('two', 'push/subscribe', subscription);
});
