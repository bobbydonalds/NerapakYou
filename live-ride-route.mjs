function nearestSegment(position, geometry) {
  const longitudeScale = 111_195 * Math.cos(position.lat * Math.PI / 180);
  const relative = ([lon, lat]) => [(lon - position.lon) * longitudeScale, (lat - position.lat) * 111_195];
  let nearest = { meters: Infinity };
  for (const [lineIndex, line] of geometry.entries()) {
    for (let i = 1; i < line.length; i++) {
      const [x, y] = relative(line[i - 1]);
      const [endX, endY] = relative(line[i]);
      const dx = endX - x;
      const dy = endY - y;
      const lengthSquared = dx * dx + dy * dy;
      const fraction = lengthSquared ? Math.min(1, Math.max(0, -(x * dx + y * dy) / lengthSquared)) : 0;
      const meters = Math.hypot(x + fraction * dx, y + fraction * dy);
      if (meters >= nearest.meters) continue;
      const start = line[i - 1];
      nearest = { meters, lineIndex, i, point: start.map((value, index) => value + fraction * (line[i][index] - value)) };
    }
  }
  return nearest;
}

export function createLiveRideRoutes(routeBetween, distance, clock = Date.now) {
  const routes = new Map();
  const minimumInterval = 10_000;
  const lifetime = 60_000;
  return {
    clear(id) { routes.delete(id); },
    sweep(time) {
      for (const [id, record] of routes) if (time - record.seenAt > lifetime) routes.delete(id);
    },
    get(id, phase, position, target) {
      if (!position) {
        routes.delete(id);
        return null;
      }
      const origin = [position.lon, position.lat];
      const destination = [target.lon, target.lat];
      const lowAccuracy = position.accuracy > 100;
      const direct = { mode: 'fallback', geometry: [[origin, destination]], lowAccuracy };
      if (distance(position, target) <= 20) return { ...direct, status: 'nearby' };
      const time = clock();
      let record = routes.get(id);
      if (record?.phase !== phase) {
        record = { phase, lastAttempt: -Infinity };
        routes.set(id, record);
      }
      record.seenAt = time;
      const { route } = record;
      if (route?.mode === 'demo') return { ...direct, status: 'ready', mode: 'demo' };
      const nearest = route?.mode === 'road' && nearestSegment(position, route.geometry);
      const offRoute = nearest && nearest.meters > Math.max(45, Math.min(position.accuracy, 75) + 20);
      const needsRoute = !nearest?.point || offRoute && distance(position, record.origin) >= 25;
      if (needsRoute && !record.pending && time - record.lastAttempt >= minimumInterval) {
        record.lastAttempt = time;
        record.pending = true;
        void routeBetween(position, target).then(result => {
          record.route = result;
          record.origin = position;
          record.failed = false;
        }, () => { record.failed = true; }).finally(() => { record.pending = false; });
      }
      if (needsRoute) return { ...direct, status: record.failed && !record.pending ? 'unavailable' : 'calculating' };
      const geometry = [[nearest.point, ...route.geometry[nearest.lineIndex].slice(nearest.i)], ...route.geometry.slice(nearest.lineIndex + 1)];
      return { status: 'ready', mode: 'road', geometry, lowAccuracy,
        connectors: [[origin, nearest.point], [geometry.at(-1).at(-1), destination]] };
    }
  };
}
