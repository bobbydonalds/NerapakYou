import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('NerapakFood supports admin restaurant registration, /resto portal menu management, and full order flow', { timeout: 20_000 }, async t => {
  const temp = mkdtempSync(join(tmpdir(), 'nerapak-food-test-'));
  const file = join(temp, 'app.sqlite');
  const env = { ...process.env, PORT: '0', NERAPAKYOU_DB: file, GEOAPIFY_API_KEY: '', NERAPAKYOU_SECURE_COOKIE: '' };
  const seed = spawnSync(process.execPath, ['server.mjs', 'create-admin', 'admin@food.test', 'Admin'], { env, encoding: 'utf8' });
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
    rmSync(temp, { recursive: true, force: true });
  });

  const [startup] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(5000) });
  const origin = String(startup).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(origin);

  const cookies = {};
  const prefixes = { admin: '/admin', courier: '/driver', restoA: '/resto', restoB: '/resto' };
  async function call(client, path, input, status = 200) {
    const prefix = prefixes[client] || '';
    const response = await fetch(origin + prefix + '/api/' + path, {
      method: input ? 'POST' : 'GET',
      headers: { ...(input ? { 'Content-Type': 'application/json' } : {}), ...(cookies[client] ? { Cookie: cookies[client] } : {}) },
      body: input ? JSON.stringify(input) : undefined
    });
    const result = await response.json();
    assert.equal(response.status, status, `${client} ${path}`);
    const cookie = response.headers.get('set-cookie');
    if (cookie) cookies[client] = cookie.split(';')[0];
    return result;
  }

  const restoPage = await fetch(`${origin}/resto`);
  assert.equal(restoPage.status, 200);
  assert.match(await restoPage.text(), /NerapakYou/);

  const password = 'food-password-1';
  const { id: captchaId, svg } = await call('guest', 'captcha', null, 200, {}, '/admin');
  const captchaAnswer = [...svg.matchAll(/<text[^>]*>([^<]+)<\/text>/g)].map(m => m[1]).join('');
  await call('admin', 'login', { email: 'admin@food.test', password: adminPassword, captchaId, captchaAnswer });
  await call('customer', 'register', { name: 'Pemesan Food', email: 'buyer@food.test', phone: '081234567890', password }, 201);
  await call('admin', 'couriers', {
    name: 'Kurir Food', email: 'courier@food.test', phone: '081298765432', password,
    plateNumber: 'B 1234 XY', motorcycleType: 'Honda Vario'
  }, 201);
  await call('courier', 'login', { email: 'courier@food.test', password });
  await call('courier', 'online', { online: true });

  const { places } = await call('guest', 'config');
  const png = readFileSync(new URL('../public/app-icon-192.png', import.meta.url)).toString('base64');

  await call('guest', 'food/catalog', null, 401);
  await call('courier', 'food/catalog', null, 404);
  await call('customer', 'food/banners', { title: 'Illegal', image: png }, 404);
  await call('customer', 'food/restaurants', { name: 'Illegal', category: 'Test', address: 'Jl Test', lat: places[0].lat, lon: places[0].lon, username: 'illegal', password }, 404);

  // Admin registers restaurants with username & password
  await call('admin', 'food/restaurants', {
    name: 'No Creds', category: 'Ayam', address: 'Jl. Merdeka 1', lat: places[0].lat, lon: places[0].lon
  }, 400);

  const restoA = await call('admin', 'food/restaurants', {
    name: 'Warung Geprek Mantap', category: 'Ayam & Bebek', address: 'Jl. Merdeka 1',
    lat: places[0].lat, lon: places[0].lon, phone: '08111111111', open: true, image: png,
    username: 'warung.geprek', password
  }, 201);
  assert.equal(restoA.username, 'warung.geprek');

  await call('admin', 'food/restaurants', {
    name: 'Duplicate User', category: 'Kopi', address: 'Jl. Thamrin 2',
    lat: places[1].lat, lon: places[1].lon, username: 'warung.geprek', password
  }, 409);

  const restoB = await call('admin', 'food/restaurants', {
    name: 'Kopi Senja', category: 'Minuman', address: 'Jl. Thamrin 2',
    lat: places[1].lat, lon: places[1].lon, open: true,
    username: 'kopi_senja', password
  }, 201);

  const adminRestos = await call('admin', 'food/restaurants');
  assert.equal(adminRestos.find(r => r.id === restoA.id).username, 'warung.geprek');

  // Admin cannot manage menus directly; only /resto portal manages menus
  await call('admin', 'food/menus', { name: 'Forbidden', price: 10000 }, 404);
  await call('admin', `food/restaurants/${restoA.id}/menus`, { name: 'Forbidden', price: 10000 }, 404);

  // Restaurant managers log in at /resto with username & password
  await call('restoA', 'login', { username: 'warung.geprek', password: 'wrongpass' }, 401);
  const meA = await call('restoA', 'login', { username: 'warung.geprek', password });
  assert.equal(meA.role, 'resto');
  assert.equal(meA.username, 'warung.geprek');
  assert.equal(meA.restaurantId, restoA.id);

  await call('restoB', 'login', { username: 'kopi_senja', password });

  // Resto managers create their own menus
  const menuA1 = await call('restoA', 'food/menus', {
    name: 'Ayam Geprek Keju', description: 'Pedas mantap', category: 'Makanan', price: 22000, available: true, image: png
  }, 201);
  const menuA2 = await call('restoA', 'food/menus', {
    name: 'Es Teh Manis', category: 'Minuman', price: 5000, available: false
  }, 201);
  const menuB1 = await call('restoB', 'food/menus', {
    name: 'Es Kopi Susu Gula Aren', category: 'Kopi', price: 18000, available: true
  }, 201);

  // Isolation: Resto A cannot edit or delete Resto B's menu or fetch Resto B's details
  await call('restoA', `food/menus/${menuB1.id}`, { name: 'Hack', price: 1000 }, 404);
  await call('restoA', `food/menus/${menuB1.id}/delete`, {}, 404);
  await call('restoA', `food/restaurants/${restoB.id}`, null, 404);

  // Resto A can toggle open/close status and update its own menu
  await call('restoA', 'food/my-restaurant/open', { open: false });
  assert.equal((await call('restoA', 'food/my-restaurant')).open, false);
  await call('restoA', 'food/my-restaurant/open', { open: true });

  // Admin uploads two hero banners
  await call('admin', 'food/banners', { title: 'Bad', image: Buffer.from('<svg></svg>').toString('base64') }, 400);
  const banner1 = await call('admin', 'food/banners', {
    title: 'Promo NerapakYou Hemat', subtitle: 'Diskon ongkir spesial', sortOrder: 1, active: true, image: png
  }, 201);
  const banner2 = await call('admin', 'food/banners', {
    title: 'Iklan Geprek Mantap', restaurantId: restoA.id, sortOrder: 2, active: true, image: png
  }, 201);

  // Customer catalog & search
  const fullCatalog = await call('customer', 'food/catalog');
  assert.deepEqual(fullCatalog.banners.map(b => b.id), [banner1.id, banner2.id]);
  assert.equal(fullCatalog.restaurants.length, 2);
  assert.equal(fullCatalog.restaurants[0].username, undefined);

  const menuSearch = await call('customer', 'food/catalog?q=geprek');
  assert.deepEqual(menuSearch.restaurants.map(r => r.id), [restoA.id]);
  assert.deepEqual(menuSearch.restaurants[0].matchedMenus.map(m => m.id), [menuA1.id]);

  // Food order flow
  const quote = await call('customer', 'quote', { service: 'food', from: { ...places[0], name: restoA.name }, to: places[1] });
  await call('customer', 'orders', {
    service: 'food', quoteId: quote.id, restaurantId: restoA.id,
    items: [{ menuId: menuA2.id, quantity: 1 }], recipient: { name: 'Budi', phone: '081234567890' }
  }, 409);

  const created = await call('customer', 'orders', {
    service: 'food', quoteId: quote.id, restaurantId: restoA.id,
    items: [{ menuId: menuA1.id, quantity: 2 }],
    recipient: { name: 'Budi', phone: '081234567890' },
    destinationNote: 'Pagar hitam',
    note: 'Sambal dipisah'
  }, 201);
  assert.equal(created.service, 'food');
  assert.equal(created.foodSubtotal, 44000);
  assert.equal(created.deliveryFee, quote.total);

  // Resto A sees incoming order in /resto/api/state without leaking customer private phone
  const restoState = await call('restoA', 'state');
  assert.equal(restoState.orders.length, 1);
  assert.equal(restoState.orders[0].id, created.id);
  assert.equal(restoState.orders[0].recipientName, 'Budi');
  assert.equal(restoState.orders[0].recipient, undefined);
  assert.equal((await call('restoB', 'state')).orders.length, 0);

  // Courier fulfills order
  const accepted = await call('courier', `orders/${created.id}`, { action: 'accept' });
  await call('courier', `foods/${created.id}/location`, {
    action: 'start', assignment: accepted.rideAssignment, shareId: randomUUID(),
    lat: places[0].lat, lon: places[0].lon, accuracy: 10, ageMs: 0
  });
  await call('courier', `orders/${created.id}`, { action: 'pickup', pickedUp: true });
  const completed = await call('courier', `orders/${created.id}`, { action: 'complete' });
  assert.equal(completed.status, 'finished');
  assert.ok(completed.paidAt);

  // Admin resets restoA password and deletes restoB (revoking restoB account)
  const newPass = 'newpass123';
  await call('admin', `food/restaurants/${restoA.id}`, {
    name: restoA.name, category: restoA.category, address: restoA.address,
    lat: restoA.lat, lon: restoA.lon, open: true, password: newPass
  });
  await call('restoA', 'my-restaurant', null, 401);
  await call('restoA', 'login', { username: 'warung.geprek', password: newPass });

  await call('admin', `food/restaurants/${restoB.id}/delete`, {});
  await call('restoB', 'my-restaurant', null, 401);
  assert.equal((await call('customer', 'food/catalog')).restaurants.length, 1);

  // Contract duration: 3d, extend +7d (adds to remaining), custom date, and expiry enforcement
  const contractResto = await call('admin', 'food/restaurants', {
    name: 'Resto Kontrak', category: 'Bakso', address: 'Jl. Kontrak 1',
    lat: places[0].lat, lon: places[0].lon, open: true,
    username: 'resto.kontrak', password, contractDuration: '3d'
  }, 201);
  const firstExpiry = Date.parse(contractResto.contractExpiresAt);
  assert.ok(firstExpiry > Date.now() + 2 * 86_400_000);

  const extended = await call('admin', `food/restaurants/${contractResto.id}`, {
    name: contractResto.name, category: contractResto.category, address: contractResto.address,
    lat: contractResto.lat, lon: contractResto.lon, open: true, contractDuration: '7d'
  });
  const extendedExpiry = Date.parse(extended.contractExpiresAt);
  assert.ok(Math.abs(extendedExpiry - firstExpiry - 7 * 86_400_000) < 5000);

  // Custom date and /resto portal cannot self-extend contract
  const customUpdated = await call('admin', `food/restaurants/${contractResto.id}`, {
    name: contractResto.name, category: contractResto.category, address: contractResto.address,
    lat: contractResto.lat, lon: contractResto.lon, open: true,
    contractDuration: 'custom', contractCustomDate: '2035-12-31'
  });
  assert.equal(customUpdated.contractExpiresAt.slice(0, 10), '2035-12-31');

  const unlimitedUpdated = await call('admin', `food/restaurants/${contractResto.id}`, {
    name: contractResto.name, category: contractResto.category, address: contractResto.address,
    lat: contractResto.lat, lon: contractResto.lon, open: true,
    contractDuration: 'unlimited'
  });
  assert.equal(unlimitedUpdated.contractExpiresAt, null);
  assert.equal(unlimitedUpdated.contractActive, true);

  const selfResto = await call('restoA', 'food/my-restaurant', {
    name: restoA.name, category: restoA.category, address: restoA.address,
    lat: restoA.lat, lon: restoA.lon, open: true, contractDuration: '365d'
  });
  assert.equal(selfResto.contractExpiresAt, restoA.contractExpiresAt);

  // Expired contract hides resto from catalog and blocks new orders
  const expiredCheckDb = new DatabaseSync(file);
  try {
    expiredCheckDb.prepare('UPDATE restaurants SET contract_expires_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 60_000).toISOString(), restoA.id);
  } finally {
    expiredCheckDb.close();
  }
  const catalogAfterExpire = await call('customer', 'food/catalog');
  assert.equal(catalogAfterExpire.restaurants.some(r => r.id === restoA.id), false);
  const expiredQuote = await call('customer', 'quote', {
    service: 'food',
    from: { lat: restoA.lat, lon: restoA.lon, name: restoA.name, address: restoA.address },
    to: places[1]
  });
  await call('customer', 'orders', {
    service: 'food', quoteId: expiredQuote.id, restaurantId: restoA.id,
    items: [{ menuId: menuA1.id, quantity: 1 }],
    recipient: { name: 'Pemesan', phone: '081234567890' }
  }, 409);
});
