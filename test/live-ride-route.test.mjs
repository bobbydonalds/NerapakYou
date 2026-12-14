import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createLiveRideRoutes } from '../live-ride-route.mjs';

const point = (lat, lon) => ({ lat, lon, accuracy: 10 });
const distance = (a, b) => Math.hypot(a.lat - b.lat, a.lon - b.lon) * 111_195;

test('live route trims the travelled road and recalculates from a shortcut', async () => {
  let now = 0;
  const calls = [];
  const routes = createLiveRideRoutes(async (from, to) => {
    calls.push({ from, to });
    return { mode: 'road', geometry: [[[from.lon, from.lat], [to.lon, from.lat], [to.lon, to.lat]]] };
  }, distance, () => now);
  const origin = point(0, 0);
  const pickup = point(0.002, 0.002);
  const shortcut = point(0.001, 0.001);
  const get = position => routes.get('ride', 'assigned', position, pickup);
  assert.equal(get(origin).status, 'calculating');
  assert.equal(get(origin).status, 'calculating');
  await setImmediate();
  assert.equal(calls.length, 1);
  assert.deepEqual(get(point(0, 0.001)).geometry, [[[0.001, 0], [0.002, 0], [0.002, 0.002]]]);
  assert.equal(get(shortcut).status, 'calculating');
  assert.equal(calls.length, 1);
  now += 10_000;
  assert.equal(get(shortcut).status, 'calculating');
  await setImmediate();
  assert.deepEqual(calls[1], { from: shortcut, to: pickup });
  assert.deepEqual(get(shortcut).geometry[0][0], [shortcut.lon, shortcut.lat]);
  assert.equal(get({ ...shortcut, accuracy: 150 }).lowAccuracy, true);
  assert.equal(get(pickup).status, 'nearby');
  const destination = point(0.003, 0.003);
  assert.equal(routes.get('ride', 'delivering', pickup, destination).status, 'calculating');
  await setImmediate();
  assert.deepEqual(calls[2], { from: pickup, to: destination });
  assert.equal(routes.get('ride', 'delivering', null, destination), null);
});

test('pickup route starts with approximate GPS and connects snapped roads to both pins', async () => {
  const driver = { ...point(0, 0), accuracy: 180 };
  const pickup = point(0.002, 0.003);
  const road = [[[0, 0.001], [0.0029, 0.002]]];
  const routes = createLiveRideRoutes(async (origin, target) => {
    assert.deepEqual(origin, driver);
    assert.deepEqual(target, pickup);
    return { mode: 'road', geometry: road };
  }, distance);
  const get = position => routes.get('id', 'assigned', position, pickup);
  assert.deepEqual(get(driver), { status: 'calculating', mode: 'fallback', geometry: [[[0, 0], [0.003, 0.002]]], lowAccuracy: true });
  await setImmediate();
  const route = get(driver);
  assert.equal(route.status, 'ready');
  assert.equal(route.mode, 'road');
  assert.equal(route.lowAccuracy, true);
  assert.deepEqual(route.geometry, road);
  assert.deepEqual(route.connectors, [[[0, 0], [0, 0.001]], [[0.0029, 0.002], [0.003, 0.002]]]);
  assert.deepEqual(get(point(0.002, 0.00295)).geometry, [[[0.00295, 0.002], [0.003, 0.002]]]);
});

test('live route can recover from a routing provider failure after the retry interval', async () => {
  let now = 0;
  let calls = 0;
  const routes = createLiveRideRoutes(async () => {
    if (++calls === 1) throw new Error('Provider unavailable');
    return { mode: 'road', geometry: [[[0, 0], [0.002, 0]]] };
  }, distance, () => now);
  const get = () => routes.get('ride', 'delivering', point(0, 0), point(0, 0.002));
  assert.equal(get().status, 'calculating');
  await setImmediate();
  assert.deepEqual(get(), { status: 'unavailable', mode: 'fallback', geometry: [[[0, 0], [0.002, 0]]], lowAccuracy: false });
  assert.equal(calls, 1);
  now += 10_000;
  assert.equal(get().status, 'calculating');
  await setImmediate();
  assert.equal(get().status, 'ready');
});
