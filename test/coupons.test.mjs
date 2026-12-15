import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('coupons support admin CRUD, stock, expiry, service-fee and total-order discounts', { timeout: 20_000 }, async t => {
  const temp = mkdtempSync(join(tmpdir(), 'nerapak-coupon-test-'));
  const file = join(temp, 'app.sqlite');
  const adminCreation = spawnSync(process.execPath, ['server.mjs', 'create-admin', 'admin@coupon.test', 'Admin Kupon'], {
    env: { ...process.env, NERAPAKYOU_DB: file, GEOAPIFY_API_KEY: '', GEOAPIFY_TILE_KEY: '' },
    encoding: 'utf8'
  });
  assert.equal(adminCreation.status, 0);
  const adminPassword = /Kata sandi: (\S+)/.exec(adminCreation.stdout)[1];

  const server = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PORT: '0', NERAPAKYOU_DB: file, GEOAPIFY_API_KEY: '', GEOAPIFY_TILE_KEY: '' },
    stdio: ['ignore', 'pipe', 'inherit']
  });
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
    rmSync(temp, { recursive: true, force: true });
  });

  let output = '';
  const port = await new Promise((resolve, reject) => {
    server.stdout.on('data', chunk => {
      output += chunk;
      const match = /http:\/\/127\.0\.0\.1:(\d+)/.exec(output);
      if (match) resolve(match[1]);
    });
    server.once('exit', code => reject(new Error(`Server keluar lebih awal (${code})`)));
  });
  const origin = `http://127.0.0.1:${port}`;
  const cookies = {};

  async function call(client, path, data, expected = 200, portal = '') {
    const prefix = portal || ({ admin: '/admin', resto: '/resto' }[client] ?? '');
    const headers = cookies[client] ? { Cookie: cookies[client] } : {};
    if (data !== undefined && data !== null) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${origin}${prefix}/api/${path}`, {
      method: data !== undefined && data !== null ? 'POST' : 'GET',
      headers,
      body: data !== undefined && data !== null ? JSON.stringify(data) : undefined
    });
    const result = await response.json();
    assert.equal(response.status, expected, `${path} status ${response.status} != ${expected}: ${JSON.stringify(result)}`);
    const cookie = response.headers.get('set-cookie');
    if (cookie) cookies[client] = cookie.split(';')[0];
    return result;
  }

  const { id: captchaId, svg } = await call('guest', 'captcha', null, 200, '/admin');
  const captchaAnswer = [...svg.matchAll(/<text[^>]*>([^<]+)<\/text>/g)].map(m => m[1]).join('');
  await call('admin', 'login', { email: 'admin@coupon.test', password: adminPassword, captchaId, captchaAnswer });

  const password = 'coupon-user-1';
  await call('customer', 'register', { name: 'Pemesan Kupon', email: 'buyer@coupon.test', phone: '081234567890', password }, 201);

  // Customer cannot manage coupons
  await call('customer', 'coupons', null, 404);
  await call('customer', 'coupons', { code: 'HACK', scope: 'total', discountType: 'fixed', discountValue: 5000, stock: 5 }, 404);

  // Admin creates 2 coupons: 100% service_fee (stock 1) and Rp15000 total for food (stock 2)
  const freeRide = await call('admin', 'coupons', {
    code: 'gratisongkir', scope: 'service_fee', discountType: 'percent', discountValue: 100,
    services: 'all', stock: 1, duration: '7d', active: true
  }, 201);
  assert.equal(freeRide.code, 'GRATISONGKIR');

  const foodTotalCoupon = await call('admin', 'coupons', {
    code: 'DISKFOOD15', scope: 'total', discountType: 'fixed', discountValue: 15000,
    services: ['food'], stock: 2, duration: '30d', active: true
  }, 201);
  assert.equal(foodTotalCoupon.services, 'food');

  const { places } = await call('guest', 'config');
  const rideQuote = await call('customer', 'quote', { service: 'ride', from: places[0], to: places[1] });

  // Food-only coupon rejected on ride
  await call('customer', 'coupons/check', { code: 'DISKFOOD15', quoteId: rideQuote.id }, 409);

  // 100% service_fee coupon makes ride free (Rp0)
  const ridePreview = await call('customer', 'coupons/check', { code: 'GRATISONGKIR', quoteId: rideQuote.id });
  assert.equal(ridePreview.discountAmount, rideQuote.total);
  assert.equal(ridePreview.finalTotal, 0);

  const rideOrder = await call('customer', 'orders', {
    service: 'ride', quoteId: rideQuote.id, couponCode: 'GRATISONGKIR',
    passenger: { name: 'Pemesan Kupon', phone: '081234567890' }
  }, 201);
  assert.equal(rideOrder.total, 0);
  assert.equal(rideOrder.coupon.code, 'GRATISONGKIR');

  // Stock is now 0 -> second use rejected
  const rideQuote2 = await call('customer', 'quote', { service: 'ride', from: places[0], to: places[1] });
  await call('customer', 'coupons/check', { code: 'GRATISONGKIR', quoteId: rideQuote2.id }, 409);

  // NerapakFood order with total-scope coupon (discounts item + delivery fee)
  const resto = await call('admin', 'food/restaurants', {
    name: 'Resto Kupon', category: 'Bakmi', address: 'Jl. Bakmi 1',
    lat: places[0].lat, lon: places[0].lon, open: true,
    username: 'resto.kupon', password, contractDuration: '30d'
  }, 201);
  await call('resto', 'login', { username: 'resto.kupon', password });
  const menu = await call('resto', 'food/menus', { name: 'Bakmi Spesial', price: 25000, available: true }, 201);

  const foodQuote = await call('customer', 'quote', {
    service: 'food',
    from: { lat: resto.lat, lon: resto.lon, name: resto.name, address: resto.address },
    to: places[1]
  });
  const foodPreview = await call('customer', 'coupons/check', {
    code: 'DISKFOOD15', quoteId: foodQuote.id, restaurantId: resto.id, items: [{ menuId: menu.id, quantity: 1 }]
  });
  assert.equal(foodPreview.discountAmount, 15000);
  assert.equal(foodPreview.finalTotal, 25000 + foodQuote.total - 15000);

  const foodOrder = await call('customer', 'orders', {
    service: 'food', quoteId: foodQuote.id, restaurantId: resto.id,
    items: [{ menuId: menu.id, quantity: 1 }],
    recipient: { name: 'Pemesan Kupon', phone: '081234567890' },
    couponCode: 'DISKFOOD15'
  }, 201);
  assert.equal(foodOrder.total, 25000 + foodQuote.total - 15000);
  assert.equal(foodOrder.coupon.discountAmount, 15000);

  // Expired coupon is rejected
  const db = new DatabaseSync(file);
  try {
    db.prepare('UPDATE coupons SET expires_at = ? WHERE id = ?').run(new Date(Date.now() - 60_000).toISOString(), foodTotalCoupon.id);
  } finally {
    db.close();
  }
  const foodQuote2 = await call('customer', 'quote', {
    service: 'food',
    from: { lat: resto.lat, lon: resto.lon, name: resto.name, address: resto.address },
    to: places[1]
  });
  await call('customer', 'coupons/check', {
    code: 'DISKFOOD15', quoteId: foodQuote2.id, restaurantId: resto.id, items: [{ menuId: menu.id, quantity: 1 }]
  }, 409);

  // Admin can delete coupon
  await call('admin', `coupons/${freeRide.id}/delete`, {});
  assert.equal((await call('admin', 'coupons')).some(c => c.id === freeRide.id), false);
});
