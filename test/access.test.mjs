import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createECDH, randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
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
  const password = 'test-account-123';
  const shortPassword = 'akun1234';
  const account = (client, role) => ({ name: client, email: client + '@test.example', password, role, phone: '0812-3456-7890' });
  for (const path of ['/', '/admin', '/driver']) {
    const page = await fetch(origin + path);
    assert.equal(page.status, 200, path);
    const html = await page.text();
    assert.match(html, /NerapakYou/);
    const viewport = path === '/'
      ? 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover'
      : 'width=device-width, initial-scale=1';
    assert.ok(html.includes(`<meta name="viewport" content="${viewport}">`), path);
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
  await call('one', 'register', { ...account('one'), password: '1234567' }, 400);
  await call('one', 'register', { ...account('one'), password: '12345678901234567' }, 400);
  const registered = await call('one', 'register', account('one', 'admin'), 201);
  assert.equal(registered.role, 'pemesan');
  assert.equal(registered.phone, '+6281234567890');
  assert.equal((await call('one', 'me')).phone, registered.phone);
  const solveCaptcha = async (portal = '') => {
    const { id, svg } = await call('guest', 'captcha', null, 200, {}, portal);
    const answer = [...svg.matchAll(/<text[^>]*>([^<]+)<\/text>/g)].map(m => m[1]).join('');
    return { captchaId: id, captchaAnswer: answer };
  };
  await call('one', 'login', { ...account('one'), ...(await solveCaptcha('/admin')) }, 401, {}, '/admin');
  await call('one', 'login', account('one'), 401, {}, '/driver');
  assert.equal((await call('two', 'register', { ...account('two'), password: shortPassword, phone: '+6282234567890' }, 201)).phone, '+6282234567890');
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
  await call('admin', 'login', { email: 'admin@test.example', password: adminPassword, captchaId: 'bad', captchaAnswer: 'WRONG' }, 400);
  await call('admin', 'login', { email: 'admin@test.example', password, ...(await solveCaptcha('/admin')) }, 401);
  await call('admin', 'login', { email: 'ADMIN@test.example', password: adminPassword, ...(await solveCaptcha('/admin')) });
  await call('admin', 'profile', profileInput, 404);
  await call('admin', 'login', { email: 'admin@test.example', password: adminPassword }, 401, {}, '');
  await call('admin', 'state', null, 401, { Cookie: cookies.admin.replace('nerapak_session_admin', 'nerapak_session_pemesan') }, '');
  assert.deepEqual((await call('admin', 'state')).orders.map(o => o.id), ['NY-FFFFFFFF']);
  const vehicle = { plateNumber: ' kb  1234 ab ', motorcycleType: 'Honda Beat' };
  const photo = readFileSync(new URL('../public/app-icon-192.png', import.meta.url));
  await call('admin', 'couriers', { ...account('courier'), ...vehicle, phone: undefined }, 400);
  await call('admin', 'couriers', { ...account('courier'), ...vehicle, phone: '12345' }, 400);
  await call('admin', 'couriers', { ...account('courier'), ...vehicle, plateNumber: undefined }, 400);
  await call('admin', 'couriers', { ...account('courier'), ...vehicle, motorcycleType: '' }, 400);
  for (const id of ['courier', 'other']) {
    const details = id === 'courier' ? { ...vehicle, photo: photo.toString('base64') } : { ...vehicle, plateNumber: 'KB 4321 CD' };
    const { id: courierId, role, phone, plateNumber, motorcycleType, hasPhoto } = await call('admin', 'couriers', { ...account(id, 'admin'), ...details }, 201);
    assert.equal(role, 'kurir');
    assert.equal(phone, '+6281234567890');
    assert.equal(plateNumber, id === 'courier' ? 'KB 1234 AB' : 'KB 4321 CD');
    assert.equal(motorcycleType, vehicle.motorcycleType);
    assert.equal(hasPhoto, id === 'courier');
    const who = await call(id, 'login', account(id));
    assert.equal(who.id, courierId);
    assert.equal(who.phone, phone);
    assert.equal(who.hasPhoto, undefined);
    await call(id, 'online', { online: true });
  }
  const legacyPhonePath = `couriers/${legacyCourierId}/phone`;
  const before = (await call('admin', 'state')).couriers.find(courier => courier.id === legacyCourierId);
  assert.equal(before.phone, null);
  assert.equal(before.plateNumber, null);
  assert.equal(before.motorcycleType, null);
  assert.equal(before.hasPhoto, false);
  await call('one', legacyPhonePath, { phone: '081234567890' }, 404);
  await call('courier', legacyPhonePath, { phone: '081234567890' }, 404);
  await call('admin', `couriers/${registered.id}/phone`, { phone: '081234567890' }, 404);
  assert.equal((await call('admin', legacyPhonePath, { phone: '081234567890' })).phone, '+6281234567890');
  await call('admin', legacyPhonePath, { phone: '12345' }, 400);
  const edited = await call('admin', legacyPhonePath, { phone: '+6282234567890' });
  assert.equal(edited.phone, '+6282234567890');
  assert.equal(edited.email, before.email);
  assert.equal((await call('admin', 'state')).couriers.find(courier => courier.id === legacyCourierId).phone, edited.phone);
  await t.test('admin can add, replace and remove a private courier photo', async () => {
    const legacyPath = `couriers/${legacyCourierId}`;
    const courierPath = `couriers/${(await call('courier', 'me')).id}`;
    const details = { ...vehicle, phone: edited.phone };
    const photoFromAdmin = async path => {
      const response = await fetch(origin + '/admin/api/' + path + '/photo', { headers: { Cookie: cookies.admin } });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'image/png');
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return Buffer.from(await response.arrayBuffer());
    };
    assert.deepEqual(await photoFromAdmin(courierPath), photo);
    await call('courier', courierPath + '/photo', null, 404);
    await call('one', courierPath + '/photo', null, 404);
    await call('guest', courierPath + '/photo', null, 401, {}, '/admin');
    await call('one', legacyPath, details, 404);
    await call('admin', legacyPath, { ...details, photo: Buffer.from('<svg></svg>').toString('base64') }, 400);
    const uploaded = await call('admin', legacyPath, { ...details, photo: photo.toString('base64') });
    assert.equal(uploaded.plateNumber, 'KB 1234 AB');
    assert.equal(uploaded.hasPhoto, true);
    assert.deepEqual(await photoFromAdmin(legacyPath), photo);
    const replacement = readFileSync(new URL('../public/app-icon-512.png', import.meta.url));
    await call('admin', legacyPath, { ...details, photo: replacement.toString('base64') });
    assert.deepEqual(await photoFromAdmin(legacyPath), replacement);
    const kept = await call('admin', legacyPath, { ...details, motorcycleType: 'Yamaha Mio' });
    assert.equal(kept.motorcycleType, 'Yamaha Mio');
    assert.equal(kept.hasPhoto, true);
    assert.deepEqual(await photoFromAdmin(legacyPath), replacement);
    assert.equal((await call('admin', legacyPath, { ...details, photo: null })).hasPhoto, false);
    await call('admin', legacyPath + '/photo', null, 404);
  });
  assert.deepEqual((await call('one', 'state')).couriers, []);
  await call('courier', 'login', { ...account('courier'), ...(await solveCaptcha('/admin')) }, 401, {}, '/admin');
  const mixedCookie = `${cookies.one}; ${cookies.admin}; ${cookies.courier}`;
  for (const [prefix, role] of [['', 'pemesan'], ['/admin', 'admin'], ['/driver', 'kurir']]) {
    assert.equal((await call('guest', 'me', null, 200, { Cookie: mixedCookie }, prefix)).role, role);
  }
  const { places } = await call('guest', 'config');
  await call('guest', 'reverse-geocode', { lat: places[0].lat, lon: places[0].lon }, 401);
  await call('courier', 'reverse-geocode', { lat: places[0].lat, lon: places[0].lon }, 404);
  await call('one', 'reverse-geocode', { lat: 91, lon: places[0].lon }, 400);
  assert.equal(await call('one', 'reverse-geocode', { lat: places[0].lat, lon: places[0].lon }), null);
  await t.test('delivery and ride fares round up to the next Rp500', async () => {
    const { settings } = await call('admin', 'state');
    const cases = [
      [{ base: 0, per_km: 1, minimum: 20_000 }, 20_000],
      [{ base: 0, per_km: 1, minimum: 20_001 }, 20_500],
      [{ base: 75_000, per_km: 1, minimum: 0 }, 75_500]
    ];
    try {
      for (const [tariff, total] of cases) {
        await call('admin', 'tariff', tariff);
        for (const service of ['delivery', 'ride']) {
          assert.equal((await call('one', 'quote', { from: places[0], to: places[1], service })).total, total);
        }
      }
    } finally {
      await call('admin', 'tariff', settings);
    }
  });
  const quote = await call('one', 'quote', { from: places[0], to: places[1] });
  const input = {
    quoteId: quote.id, sender: { name: 'Pengirim', phone: '081234567890' }, recipient: { name: 'Penerima', phone: '082345678901' },
    item: 'Dokumen privat', note: 'Catatan privat', pickupNote: 'No. 12, pagar biru', destinationNote: 'Samping apotek'
  };
  await call('two', 'orders', input, 409);
  await call('one', 'orders', { ...input, pickupNote: 'a'.repeat(251) }, 400);
  await call('one', 'orders', { ...input, destinationNote: 'a'.repeat(251) }, 400);
  const created = await call('one', 'orders', input, 201);
  const activeOrder = 'orders/active';
  await call('guest', activeOrder, null, 401);
  await call('courier', activeOrder, null, 404);
  assert.deepEqual(await call('two', activeOrder), []);
  assert.deepEqual(await call('one', activeOrder), [{ id: created.id, service: 'delivery', status: 'waiting' }]);
  assert.equal(created.total, quote.total);
  assert.equal(created.pickupNote, input.pickupNote);
  assert.equal(created.destinationNote, input.destinationNote);
  const deliveryTracking = 'deliveries/' + created.id;
  const deliverySessions = 'deliveries/location-session';
  const deliveryPending = await call('one', deliveryTracking);
  assert.equal(deliveryPending.status, 'waiting');
  assert.equal(deliveryPending.driver, null);
  assert.equal(deliveryPending.driverLocation, null);
  assert.equal(deliveryPending.liveRoute, null);
  assert.deepEqual(await call('courier', deliverySessions), []);
  await call('one', deliverySessions, null, 404);
  await call('courier', deliveryTracking, null, 404);
  await call('two', deliveryTracking, null, 404);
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
  assert.equal(courierInbox.threads[0].service, 'delivery');
  assert.equal(courierInbox.threads[0].plateNumber, null);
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
  assert.equal(readInbox.threads[0].service, 'delivery');
  assert.equal(readInbox.threads[0].plateNumber, 'KB 1234 AB');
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
  const acceptedDelivery = await call('courier', route, { action: 'accept' });
  assert.equal(acceptedDelivery.chatAvailable, true);
  assert.deepEqual(await call('courier', deliverySessions), [{ id: created.id, status: 'assigned', service: 'delivery', rideAssignment: acceptedDelivery.rideAssignment }]);
  assert.deepEqual(await call('other', deliverySessions), []);
  await call('other', deliveryTracking, null, 404);
  assert.deepEqual((await call('one', messages)).messages, [sent, answer]);
  const courierOrder = (await call('courier', 'state')).orders[0];
  assert.equal(courierOrder.sender.name, 'Pengirim');
  assert.equal(courierOrder.pickupNote, input.pickupNote);
  assert.equal(courierOrder.destinationNote, input.destinationNote);
  assert.deepEqual((await call('other', 'state')).orders, []);
  await call('other', route, { action: 'accept' }, 404);
  await call('courier', route, { action: 'pickup' }, 400);
  const deliveryPosition = { action: 'start', assignment: acceptedDelivery.rideAssignment, shareId: randomUUID(),
    lat: places[0].lat, lon: places[0].lon, accuracy: 10, ageMs: 0 };
  await call('courier', 'rides/' + created.id + '/location', deliveryPosition, 404);
  await call('other', deliveryTracking + '/location', deliveryPosition, 404);
  await call('courier', deliveryTracking + '/location', deliveryPosition);
  const deliveryTracked = await call('one', deliveryTracking);
  assert.equal(deliveryTracked.driver.name, 'courier');
  assert.equal(deliveryTracked.driverLocation.distanceMeters, 0);
  assert.equal(deliveryTracked.rideAssignment, undefined);
  const deliveryPhoto = await fetch(origin + '/api/' + deliveryTracking + '/photo', { headers: { Cookie: cookies.one } });
  assert.equal(deliveryPhoto.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await deliveryPhoto.arrayBuffer()), photo);
  await call('two', deliveryTracking + '/photo', null, 404);
  const deliveryApproach = { ...deliveryPosition, action: 'update', lat: places[2].lat, lon: places[2].lon };
  await call('courier', deliveryTracking + '/location', deliveryApproach);
  const pickupLine = [[deliveryApproach.lon, deliveryApproach.lat], [created.from.lon, created.from.lat]];
  assert.deepEqual((await call('one', deliveryTracking)).liveRoute.geometry, [pickupLine]);
  assert.deepEqual((await call('courier', deliveryTracking)).liveRoute.geometry, [pickupLine]);
  const picked = await call('courier', route, { action: 'pickup', cash: true });
  assert.deepEqual(await call('courier', deliverySessions), [{ id: created.id, status: 'delivering', service: 'delivery', rideAssignment: acceptedDelivery.rideAssignment }]);
  const destinationLine = [pickupLine[0], [created.to.lon, created.to.lat]];
  const delivering = await call('one', deliveryTracking);
  assert.deepEqual(delivering.liveRoute.geometry, [destinationLine]);
  assert.equal(delivering.driverLocation.lat, deliveryApproach.lat);
  assert.equal(delivering.passengerLocation, undefined);
  await call('one', deliveryTracking + '/location', deliveryApproach, 404);
  assert.deepEqual(await call('one', activeOrder), [{ id: created.id, service: 'delivery', status: 'delivering' }]);
  assert.ok(picked.paidAt);
  assert.equal(picked.pin, undefined);
  const legacyPin = new DatabaseSync(file);
  try {
    legacyPin.prepare(`UPDATE orders SET data = json_set(data, '$.pin', '1111', '$.pinAttempts', json(?)) WHERE id = ?`)
      .run(JSON.stringify({ count: 5, until: Date.now() + 60_000 }), created.id);
  } finally {
    legacyPin.close();
  }
  const owned = (await call('one', 'state')).orders[0];
  assert.equal(owned.pickupNote, input.pickupNote);
  assert.equal(owned.destinationNote, input.destinationNote);
  assert.equal(owned.pin, undefined);
  assert.equal(owned.pinAttempts, undefined);
  assert.ok((await call('admin', 'state')).orders.every(order => !order.pin));
  await call('one', route, { action: 'complete' }, 403);
  await call('other', route, { action: 'complete' }, 404);
  const delivered = await call('courier', route, { action: 'complete' });
  assert.deepEqual(await call('one', activeOrder), []);
  assert.equal(delivered.status, 'finished');
  assert.equal(delivered.paidAt, picked.paidAt);
  assert.deepEqual(await call('courier', route, { action: 'complete' }), delivered);
  const finalDelivery = await call('one', deliveryTracking);
  assert.equal(finalDelivery.status, 'finished');
  assert.equal(finalDelivery.driver, null);
  assert.equal(finalDelivery.driverLocation, null);
  assert.equal(finalDelivery.liveRoute, null);
  assert.deepEqual(await call('courier', deliverySessions), []);
  assert.deepEqual(await call('one', messages), {
    courierId, canSend: false, messages: [sent, answer], chatExpiresAt: Date.parse(delivered.events.at(-1).at) + 3 * 24 * 60 * 60 * 1000
  });
  await call('courier', messages, { courierId, clientId: 'courier-2', text: 'Pesan setelah selesai.' }, 409);

  await t.test('NerapakRide protects passenger details and records cash at the destination', async () => {
    const points = { from: places[0], to: places[1] };
    await call('one', 'quote', { ...points, service: 'unknown' }, 400);
    const rideQuote = await call('one', 'quote', { ...points, service: 'ride' });
    assert.equal(rideQuote.service, 'ride');
    assert.equal(rideQuote.total, quote.total);
    const passenger = { name: 'Penumpang', phone: '081234567890' };
    const booking = { service: 'ride', quoteId: rideQuote.id, passenger, pickupNote: 'Pintu timur' };
    await call('one', 'orders', { ...input, quoteId: rideQuote.id }, 409);
    await call('two', 'orders', booking, 409);
    await call('one', 'orders', { ...booking, passenger: { ...passenger, phone: '12' } }, 400);
    const ride = await call('one', 'orders', booking, 201);
    assert.equal(ride.service, 'ride');
    assert.equal(ride.item, 'NerapakRide');
    assert.deepEqual(ride.passenger, passenger);
    assert.equal(ride.pickupNote, booking.pickupNote);
    assert.equal(ride.sender, undefined);
    assert.equal(ride.recipient, undefined);
    await call('one', 'orders', booking, 409);

    const ridePath = 'orders/' + ride.id;
    const tracking = 'rides/' + ride.id;
    await call('guest', tracking, null, 401);
    await call('one', 'rides/' + created.id, null, 404);
    await call('two', tracking, null, 404);
    await call('courier', tracking, null, 404);
    assert.equal((await call('one', tracking)).driver, null);
    assert.equal((await call('one', tracking)).driverLocation, null);
    await call('one', tracking + '/photo', null, 404);
    const queuedRide = (await call('courier', 'state')).orders.find(order => order.id === ride.id);
    assert.equal(queuedRide.service, 'ride');
    for (const key of ['passenger', 'pickupNote', 'from', 'to', 'pin']) assert.equal(queuedRide[key], undefined);
    await call('two', ridePath, { action: 'cancel' }, 404);
    const taken = await call('courier', ridePath, { action: 'accept' });
    assert.deepEqual(await call('one', activeOrder), [{ id: ride.id, service: 'ride', status: 'assigned' }]);
    assert.equal(taken.status, 'assigned');
    assert.deepEqual(taken.passenger, passenger);
    assert.equal(taken.chatAvailable, true);
    const locationSession = 'rides/location-session';
    await call('guest', locationSession, null, 401);
    await call('admin', locationSession, null, 404);
    assert.equal(await call('other', locationSession), null);
    assert.equal(await call('one', locationSession), null);
    assert.deepEqual(await call('courier', locationSession), {
      id: ride.id, service: 'ride', status: 'assigned', rideAssignment: taken.rideAssignment
    });
    const tracked = await call('one', tracking);
    assert.equal(tracked.status, 'assigned');
    assert.deepEqual(tracked.driver, { name: 'courier', phone: '+6281234567890', plateNumber: 'KB 1234 AB', motorcycleType: 'Honda Beat', hasPhoto: true });
    const rideThread = (await call('one', 'chats')).threads.find(thread => thread.orderId === ride.id);
    assert.equal(rideThread.service, 'ride');
    assert.equal(rideThread.plateNumber, 'KB 1234 AB');
    assert.equal(tracked.pin, undefined);
    assert.equal(tracked.rideAssignment, undefined);
    await call('two', tracking + '/photo', null, 404);
    const assignedPhoto = await fetch(origin + '/api/' + tracking + '/photo', { headers: { Cookie: cookies.one } });
    assert.equal(assignedPhoto.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await assignedPhoto.arrayBuffer()), photo);
    const locationPath = tracking + '/location';
    const sample = {
      action: 'start', assignment: taken.rideAssignment, shareId: randomUUID(),
      lat: points.from.lat, lon: points.from.lon, accuracy: 12, ageMs: 0
    };
    await call('one', locationPath, sample, 409);
    await call('other', locationPath, sample, 404);
    await call('courier', locationPath, { ...sample, assignment: 'other' }, 409);
    await call('courier', locationPath, { ...sample, lat: 91 }, 400);
    await call('courier', locationPath, sample);
    const near = (await call('one', tracking)).driverLocation;
    assert.deepEqual([near.lat, near.lon, near.accuracy, near.distanceMeters], [sample.lat, sample.lon, 12, 0]);
    assert.ok(near.expiresInMs > 0 && near.expiresInMs <= 30_000);
    assert.equal((await call('one', tracking)).liveRoute.status, 'nearby');
    assert.equal((await call('courier', tracking)).driverLocation.lat, near.lat);
    await call('other', tracking, null, 404);
    await call('two', tracking, null, 404);
    const far = { ...sample, action: 'update', lat: points.to.lat, lon: points.to.lon, accuracy: 180 };
    await call('courier', locationPath, far);
    const coarseTracking = await call('one', tracking);
    assert.ok(coarseTracking.driverLocation.distanceMeters > 300);
    assert.equal(coarseTracking.liveRoute.lowAccuracy, true);
    assert.deepEqual(coarseTracking.liveRoute.geometry[0], [[far.lon, far.lat], [sample.lon, sample.lat]]);
    const pickupRoute = (await call('one', tracking)).liveRoute;
    assert.equal(pickupRoute.mode, 'demo');
    assert.deepEqual(pickupRoute.geometry[0], [[far.lon, far.lat], [sample.lon, sample.lat]]);
    assert.deepEqual((await call('courier', tracking)).liveRoute, pickupRoute);
    const currentLocation = new DatabaseSync(file);
    try {
      currentLocation.prepare('UPDATE ride_locations SET observed_at = ? WHERE order_id = ?').run(Date.now() - 31_000, ride.id);
    } finally {
      currentLocation.close();
    }
    assert.equal((await call('one', tracking)).driverLocation, null);
    const replacement = { ...sample, shareId: randomUUID() };
    await call('courier', locationPath, replacement);
    await call('courier', locationPath, far, 409);
    await call('courier', locationPath, { ...sample, action: 'stop' });
    assert.ok((await call('one', tracking)).driverLocation);
    await call('courier', locationPath, { ...replacement, action: 'stop' });
    assert.equal((await call('one', tracking)).driverLocation, null);
    await call('courier', locationPath, sample);
    await call('admin', ridePath, { action: 'release' });
    assert.equal((await call('one', tracking)).driver, null);
    assert.equal((await call('one', tracking)).driverLocation, null);
    await call('one', tracking + '/photo', null, 404);
    const reassigned = await call('courier', ridePath, { action: 'accept' });
    await call('courier', ridePath, { action: 'complete' }, 409);
    await call('courier', locationPath, sample, 409);
    await call('courier', locationPath, { ...far, action: 'start', assignment: reassigned.rideAssignment });
    await call('other', ridePath, { action: 'pickup', boarded: true }, 404);
    await call('courier', ridePath, { action: 'pickup', cash: true }, 400);
    const started = await call('courier', ridePath, { action: 'pickup', boarded: true });
    assert.equal(started.status, 'delivering');
    assert.equal(started.paidAt, undefined);
    assert.equal(started.pin, undefined);
    assert.equal(started.rideAssignment, undefined);
    assert.equal(await call('courier', locationSession), null);
    assert.equal(await call('two', locationSession), null);
    assert.deepEqual(await call('one', locationSession), { id: ride.id, service: 'ride', status: 'delivering' });
    const boarding = await call('one', tracking);
    assert.equal(boarding.driverLocation, null);
    assert.equal(boarding.passengerLocation, null);
    assert.equal(boarding.liveRoute, null);
    await call('courier', locationPath, { ...far, assignment: reassigned.rideAssignment }, 409);
    const passengerSample = { ...sample, assignment: undefined, shareId: randomUUID() };
    await call('two', locationPath, passengerSample, 404);
    await call('one', locationPath, passengerSample);
    const inTrip = await call('one', tracking);
    assert.equal(inTrip.driverLocation, null);
    assert.equal(inTrip.passengerLocation.lat, passengerSample.lat);
    assert.equal(inTrip.total, boarding.total);
    const driverTracking = await call('courier', tracking);
    assert.equal(driverTracking.passengerLocation.lat, passengerSample.lat);
    assert.equal(driverTracking.liveRoute.mode, 'demo');
    assert.deepEqual(driverTracking.liveRoute.geometry[0], [[sample.lon, sample.lat], [far.lon, far.lat]]);
    await call('one', ridePath, { action: 'cancel' }, 409);
    await call('courier', ridePath, { action: 'issue', reason: 'Ban bocor' });
    assert.equal((await call('one', tracking)).driverLocation, null);
    assert.equal((await call('one', tracking)).passengerLocation, null);
    await call('one', locationPath, { ...passengerSample, action: 'update' }, 409);
    await call('admin', ridePath, { action: 'return' }, 409);
    assert.equal((await call('admin', ridePath, { action: 'retry' })).status, 'delivering');

    const currentRide = (await call('one', 'state')).orders.find(order => order.id === ride.id);
    assert.equal(currentRide.pin, undefined);
    assert.equal((await call('one', tracking)).pin, undefined);
    await call('one', locationPath, passengerSample);
    const completed = await call('courier', ridePath, { action: 'complete' });
    assert.equal(completed.status, 'finished');
    assert.equal(await call('one', locationSession), null);
    assert.ok(completed.paidAt);
    assert.equal(completed.pin, undefined);
    assert.deepEqual(await call('courier', ridePath, { action: 'complete' }), completed);
    assert.equal((await call('admin', 'state')).orders.find(order => order.id === ride.id).paidAt, completed.paidAt);
    assert.equal((await call('one', tracking)).driver, null);
    assert.equal((await call('one', tracking)).driverLocation, null);
    assert.equal((await call('one', tracking)).passengerLocation, null);
    await call('one', locationPath, passengerSample, 409);
    await call('one', tracking + '/photo', null, 404);

    const nextQuote = await call('one', 'quote', { ...points, service: 'ride' });
    const nextRide = await call('one', 'orders', { ...booking, quoteId: nextQuote.id }, 201);
    const nextPath = 'orders/' + nextRide.id;
    await call('admin', nextPath, { action: 'assign', courierId });
    await call('one', nextPath, { action: 'cancel' }, 409);
    assert.equal((await call('courier', nextPath, { action: 'courierCancel' })).status, 'cancelled');
    await call('courier', nextPath, { action: 'pickup', boarded: true }, 409);
  });

  await t.test('cancellation moves from the customer to the assigned driver when a booking is accepted', async () => {
    const points = { from: places[0], to: places[1] };
    const passenger = { name: 'Pemesan', phone: '081234567890' };
    async function book(service) {
      const { id: quoteId } = await call('one', 'quote', { ...points, service });
      const details = service === 'ride' ? { passenger } : { sender: passenger, recipient: passenger, item: 'Dokumen' };
      const { id } = await call('one', 'orders', { quoteId, service, ...details }, 201);
      return 'orders/' + id;
    }
    const queuedRide = await book('ride');
    const queuedDelivery = await book('delivery');
    const summary = (path, service) => ({ id: path.split('/')[1], service, status: 'waiting' });
    assert.deepEqual(await call('one', activeOrder), [summary(queuedDelivery, 'delivery'), summary(queuedRide, 'ride')]);
    await call('one', queuedDelivery, { action: 'cancel' });
    assert.deepEqual(await call('one', activeOrder), [summary(queuedRide, 'ride')]);
    await call('one', queuedRide, { action: 'cancel' });
    assert.deepEqual(await call('one', activeOrder), []);
    for (const service of ['ride', 'delivery']) {
      const waiting = await book(service);
      await call('courier', waiting, { action: 'courierCancel' }, 404);
      assert.equal((await call('one', waiting, { action: 'cancel' })).status, 'cancelled');

      const accepted = await book(service);
      await call('courier', accepted, { action: 'accept' });
      await call('one', accepted, { action: 'cancel' }, 409);
      await call('one', accepted, { action: 'courierCancel' }, 403);
      await call('other', accepted, { action: 'courierCancel' }, 404);
      const { canSend } = await call('one', accepted + '/messages');
      assert.equal(canSend, true);
      await call('one', accepted + '/messages', { courierId, clientId: 'cancel-request', text: 'Mohon batalkan pesanan.' }, 201);
      await call('courier', accepted, { action: 'courierCancel', reason: 'a'.repeat(301) }, 400);
      const cancelled = await call('courier', accepted, { action: 'courierCancel', reason: 'Kendaraan bermasalah.' });
      assert.equal(cancelled.status, 'cancelled');
      assert.equal(cancelled.cancelReason, 'Kendaraan bermasalah.');
      assert.equal(cancelled.paidAt, undefined);
      assert.equal((await call('one', accepted + '/messages')).canSend, false);
    }

    const ride = await book('ride');
    const assigned = await call('courier', ride, { action: 'accept' });
    await call('courier', ride, { action: 'pickup', boarded: true });
    const tracking = 'rides/' + assigned.id;
    await call('one', tracking + '/location', {
      ...points.from, action: 'start', shareId: randomUUID(), accuracy: 10, ageMs: 0
    });
    assert.ok((await call('one', tracking)).passengerLocation);
    assert.equal((await call('courier', ride, { action: 'courierCancel' })).status, 'cancelled');
    assert.equal((await call('one', tracking)).passengerLocation, null);

    const delivery = await book('delivery');
    await call('courier', delivery, { action: 'accept' });
    const pickedUp = await call('courier', delivery, { action: 'pickup', cash: true });
    assert.equal((await call('courier', delivery, { action: 'courierCancel' })).status, 'returning');
    assert.equal((await call('one', delivery + '/messages')).canSend, true);
    await call('courier', delivery, { action: 'complete' }, 409);
    const returned = await call('courier', delivery, { action: 'returned' });
    assert.equal(returned.status, 'cancelled');
    assert.equal(returned.paidAt, pickedUp.paidAt);
    assert.equal((await call('one', delivery + '/messages')).canSend, false);
  });

  await t.test('completed chats expire three days after completion and are purged without reusing message IDs', async () => {
    const completed = await call('one', deliveryTracking);
    const retention = new DatabaseSync(file);
    const lastMessageId = 100_000;
    try {
      const { chat_expires_at: expiresAt } = retention.prepare('SELECT chat_expires_at FROM orders WHERE id = ?').get(created.id);
      assert.equal(expiresAt, Date.parse(completed.events.at(-1).at) + 3 * 24 * 60 * 60 * 1000);
      assert.ok((await call('one', 'chats')).threads.some(thread => thread.orderId === created.id));
      retention.prepare(`INSERT INTO order_messages (id, order_id, courier_id, sender_id, client_id, text, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(lastMessageId, created.id, courierId, registered.id, 'retention-test', 'Pesan uji', completed.events.at(-1).at);
      const { id: subscriptionId } = retention.prepare(`INSERT INTO web_push_subscriptions (user_id, session_hash, endpoint, p256dh, auth)
        VALUES (?, ?, ?, ?, ?) RETURNING id`).get(registered.id, 'retention-test', 'https://fcm.googleapis.com/fcm/send/retention-test', 'test-key', 'test-auth');
      const time = Date.now();
      retention.prepare(`INSERT INTO web_push_outbox (subscription_id, message_id, expires_at, next_attempt_at) VALUES (?, ?, ?, ?)`)
        .run(subscriptionId, lastMessageId, time + 120_000, time + 60_000);
      retention.prepare('UPDATE orders SET chat_expires_at = ? WHERE id = ?').run(time - 1, created.id);

      assert.equal((await call('one', deliveryTracking)).chatAvailable, false);
      assert.ok(!(await call('one', 'chats')).threads.some(thread => thread.orderId === created.id));
      assert.ok(!(await call('courier', 'chats')).threads.some(thread => thread.orderId === created.id));
      await call('one', messages, null, 404);
      await call('courier', messages, null, 404);

      const restarted = spawn(process.execPath, ['server.mjs'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
      try {
        const [ready] = await once(restarted.stdout, 'data', { signal: AbortSignal.timeout(5000) });
        assert.match(String(ready), /NerapakYou tersedia/);
        assert.equal(retention.prepare('SELECT COUNT(*) AS count FROM order_messages WHERE order_id = ?').get(created.id).count, 0);
        assert.equal(retention.prepare('SELECT COUNT(*) AS count FROM order_chat_reads WHERE order_id = ?').get(created.id).count, 0);
        assert.equal(retention.prepare('SELECT COUNT(*) AS count FROM web_push_outbox WHERE message_id = ?').get(lastMessageId).count, 0);
      } finally {
        if (restarted.exitCode === null && restarted.signalCode === null) {
          const exited = once(restarted, 'exit');
          restarted.kill();
          await exited;
        }
      }
      const quote = await call('one', 'quote', { from: created.from, to: created.to });
      const next = await call('one', 'orders', { ...input, quoteId: quote.id }, 201);
      const nextPath = `orders/${next.id}`;
      await call('courier', nextPath, { action: 'accept' });
      const activeMessage = await call('one', nextPath + '/messages', { courierId, clientId: 'after-purge', text: 'Chat aktif' }, 201);
      assert.ok(activeMessage.id > lastMessageId);
      assert.deepEqual((await call('one', nextPath + '/messages')).messages, [activeMessage]);
    } finally {
      retention.close();
    }
  });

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

  await t.test('admin can toggle QRIS payment method and disabled QRIS is blocked on checkout', async () => {
    assert.deepEqual(await call('admin', 'payment-methods'), { cash: true, qris: true });
    await call('two', 'payment-methods', null, 404);
    await call('admin', 'payment-methods', { cash: false, qris: false }, 400);

    const qrisQuote = await call('two', 'quote', { service: 'ride', from: places[0], to: places[1] });
    const qrisOrder = await call('two', 'orders', {
      service: 'ride', quoteId: qrisQuote.id, paymentMethod: 'qris',
      passenger: { name: 'Penumpang QRIS', phone: '081234567890' }
    }, 201);
    assert.equal(qrisOrder.paymentMethod, 'QRIS');

    assert.deepEqual(await call('admin', 'payment-methods', { cash: true, qris: false }), { cash: true, qris: false });
    assert.deepEqual((await call('guest', 'config')).paymentMethods, { cash: true, qris: false });
    const blockedQuote = await call('two', 'quote', { service: 'ride', from: places[0], to: places[1] });
    await call('two', 'orders', {
      service: 'ride', quoteId: blockedQuote.id, paymentMethod: 'qris',
      passenger: { name: 'Penumpang QRIS', phone: '081234567890' }
    }, 409);

    assert.deepEqual(await call('admin', 'payment-methods', { cash: true, qris: true }), { cash: true, qris: true });
  });

  await t.test('password changes validate the policy and revoke the account sessions in every portal', async () => {
    const request = async (currentPassword, newPassword, confirmPassword = newPassword) => ({
      currentPassword, newPassword, confirmPassword, ...(await solveCaptcha())
    });
    await call('guest', 'password', await request('', 'baru1234'), 401);
    await call('two', 'password', await request(shortPassword, 'baru1234'), 403, { 'Sec-Fetch-Site': 'cross-site' });
    await call('two', 'password', await request(shortPassword, 'baru1234'), 401, {}, '/driver');
    await call('two', 'password', { currentPassword: shortPassword, newPassword: 'baru1234', confirmPassword: 'baru1234', captchaId: 'bad', captchaAnswer: 'XXXXX' }, 400);
    await call('two', 'password', await request(shortPassword, '1234567'), 400);
    await call('two', 'password', await request(shortPassword, '12345678901234567'), 400);
    await call('two', 'password', await request(shortPassword, 'baru1234', 'beda1234'), 400);
    await call('two', 'password', await request('keliru123', 'baru1234'), 400);
    const extra = await call('other-device', 'login', { ...account('two'), password: shortPassword });
    assert.equal(extra.id, second.id);

    for (const [client, oldPassword, newPassword] of [
      ['two', shortPassword, 'baru1234'],
      ['courier', password, 'password-16-baru'],
      ['admin', adminPassword, 'password-baru']
    ]) {
      const token = cookies[client];
      const accountId = (await call(client, 'me')).id;
      await call(client, 'password', await request(oldPassword, newPassword));
      assert.equal((await call(client, 'me')).id, accountId);
      assert.equal((await call(client, 'me', null, 200, { Cookie: token })).id, accountId);
      if (client === 'two') {
        assert.equal(await call('other-device', 'me'), null);
      }
      const loginPayload = { ...account(client), password: newPassword, ...(client === 'admin' ? await solveCaptcha('/admin') : {}) };
      assert.equal((await call(client, 'login', loginPayload)).id, accountId);
      if (client === 'two') {
        await call('two', 'push/unsubscribe', { endpoint: pushEndpoint });
        await call('legacy', 'push/subscribe', subscription);
      }
      await call(client, 'password', await request(oldPassword, 'uji-baru123'), 400);
    }

    // Admin resets customer and driver passwords
    const customers = await call('admin', 'customers');
    const targetCustomer = customers.find(c => c.id === second.id);
    assert.ok(targetCustomer);
    await call('admin', `customers/${targetCustomer.id}/password`, { password: 'reset-user-1' });
    assert.equal(await call('two', 'me'), null);
    assert.equal((await call('two', 'login', { ...account('two'), password: 'reset-user-1' })).id, second.id);

    const couriersList = (await call('admin', 'state')).couriers;
    const targetCourier = couriersList.find(c => c.email === account('courier').email);
    await call('admin', `couriers/${targetCourier.id}`, {
      phone: targetCourier.phone, plateNumber: targetCourier.plateNumber, motorcycleType: targetCourier.motorcycleType,
      password: 'reset-driver-1'
    });
    assert.equal(await call('courier', 'me'), null);
    assert.equal((await call('courier', 'login', { ...account('courier'), password: 'reset-driver-1' })).id, targetCourier.id);
  });
});
