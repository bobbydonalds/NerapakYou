const tileSize = 256;
const center = { lat: -6.1848, lon: 106.8234 };
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const wrapOffset = (offset, width) => ((offset + width * 1.5) % width) - width / 2;
function project({ lat, lon }, zoom) {
  const size = tileSize * 2 ** zoom;
  const sin = Math.sin(clamp(lat, -85, 85) * Math.PI / 180);
  return { x: (lon + 180) / 360 * size, y: (.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size };
}
function unproject(x, y, zoom) {
  const size = tileSize * 2 ** zoom;
  return { lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y / size))) * 180 / Math.PI, lon: ((x / size * 360 % 360) + 360) % 360 - 180 };
}

function drawSchematic(canvas) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  ctx.save();
  ctx.scale(width / 680, height / 520);
  ctx.fillStyle = '#edf0e9';
  ctx.fillRect(0, 0, 680, 520);
  function path(points, color, width, fill = false) {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (fill) { ctx.fillStyle = color; ctx.fill(); }
    else { ctx.strokeStyle = color; ctx.stroke(); }
  }
  const parks = [ [[338,21],[449,3],[460,94],[347,111]], [[529,229],[643,196],[667,242],[548,270]], [[20,321],[126,304],[147,365],[47,398]], [[380,450],[456,424],[477,490],[402,517]], [[-8,93],[97,78],[105,130],[-8,143]], [[542,407],[607,390],[622,438],[554,456]] ];
  parks.forEach(p => path(p, '#d9e8d4', 0, true));
  const canal = [[-20,208],[76,219],[144,212],[219,182],[302,182],[375,205],[426,190],[475,150],[569,134],[695,138]];
  path(canal, '#c5dfe7', 15);
  for (let i = -5; i < 23; i++) {
    const x = i * 42;
    path([[x+77,-15],[x+101,107],[x+61,176],[x+85,260],[x+45,346],[x+89,520]], '#fff', i % 4 ? 3 : 6);
  }
  for (let i = -4; i < 17; i++) {
    const y = i * 42;
    path([[-14,y+100],[102,y+74],[169,y+80],[245,y+56],[334,y+70],[439,y+36],[552,y+27],[698,y-8]], '#fff', i % 4 ? 3 : 6);
  }
  const roads = [ [[-10,435],[108,417],[228,358],[313,320],[374,305],[462,315],[550,286],[698,272]], [[201,-10],[218,92],[253,160],[275,240],[313,320],[334,416],[369,528]], [[-10,263],[134,251],[275,240],[365,233],[457,207],[544,174],[690,180]], [[578,-10],[516,87],[519,137],[492,189],[485,251],[462,315],[458,389],[504,523]] ];
  roads.forEach(p => { path(p, '#e4dcc3', 10); path(p, '#fff6db', 7); });
  ctx.restore();
}

export function createMap(root, { tileKey, onPoint, onMovePoint, driverMarker, followDriver = false, initialView }) {
  root.innerHTML = `<canvas class="map-drawing" aria-hidden="true"></canvas><div class="tiles" aria-hidden="true"></div><canvas class="map-route" aria-hidden="true"></canvas><div class="pins"></div><span class="map-source">Skema peta · memuat peta jalan</span><div class="zoom"><button type="button" data-zoom="1" aria-label="Perbesar peta">+</button><button type="button" data-zoom="-1" aria-label="Perkecil peta">−</button></div>`;
  root.tabIndex = 0;
  root.setAttribute('aria-label', onPoint
    ? 'Peta rute. Gunakan tombol panah untuk menggeser, Enter untuk memilih titik tengah.'
    : 'Peta rute. Gunakan tombol panah untuk menggeser.');
  const drawing = root.querySelector('.map-drawing');
  const overlay = root.querySelector('.map-route');
  const tiles = root.querySelector('.tiles');
  const pins = root.querySelector('.pins');
  const source = root.querySelector('.map-source');
  const markerLabels = { from: 'A', to: 'B' };
  if (driverMarker) markerLabels.driver = driverMarker;
  const markers = Object.fromEntries(Object.entries(markerLabels).map(([kind, label]) => {
    const pin = document.createElement('span');
    pin.className = `pin ${kind}`;
    pin.innerHTML = label;
    pin.hidden = true;
    pin.setAttribute('aria-hidden', 'true');
    if (onMovePoint) pin.dataset.pin = kind;
    pins.append(pin);
    return [kind, pin];
  }));
  let zoom = initialView?.zoom ?? 15;
  let focus = initialView?.focus ?? center;
  let points = {};
  let route = [];
  let connectors = [];
  let mode = '';
  let origin;
  let drag;
  let pinch;
  let viewRevision = 0;
  let sawTile = false;
  let following = followDriver;
  let cameraTarget;
  let cameraZoom;
  let cameraFrame;
  const reducedMotion = followDriver && window.matchMedia('(prefers-reduced-motion: reduce)');
  const cache = new Map();
  const pointers = new Map();
  const attribution = `<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>${tileKey ? ' · <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a>' : ''}`;
  function paint() {
    const { clientWidth: w, clientHeight: h } = root;
    if (!w || !h) return;
    const middle = project(focus, zoom);
    origin = { x: middle.x - w / 2, y: middle.y - h / 2 };
    for (const canvas of [drawing, overlay]) {
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        if (canvas === drawing) drawSchematic(canvas);
      }
    }
    const active = new Set();
    const tileZoom = Math.round(zoom);
    const scaledTileSize = tileSize * 2 ** (zoom - tileZoom);
    const world = 2 ** tileZoom;
    for (let y = Math.floor(origin.y / scaledTileSize); y <= Math.floor((origin.y + h) / scaledTileSize); y++) {
      if (y < 0 || y >= world) continue;
      for (let x = Math.floor(origin.x / scaledTileSize); x <= Math.floor((origin.x + w) / scaledTileSize); x++) {
        const id = `${tileZoom}/${x}/${y}`;
        active.add(id);
        let tile = cache.get(id);
        if (!tile) {
          const file = `${tileZoom}/${((x % world) + world) % world}/${y}.png`;
          tile = new Image(256, 256);
          tile.alt = '';
          tile.draggable = false;
          tile.onload = () => {
            tile.classList.add('loaded');
            sawTile = true;
            if (tile.isConnected) source.innerHTML = attribution;
          };
          tile.onerror = () => { if (!tiles.querySelector('.loaded')) source.textContent = 'Skema peta · peta jalan tidak tersedia'; };
          tile.src = tileKey ? `https://maps.geoapify.com/v1/tile/osm-bright/${file}?apiKey=${encodeURIComponent(tileKey)}` : `https://tile.openstreetmap.org/${file}`;
          cache.set(id, tile);
          tiles.append(tile);
        }
        tile.style.width = tile.style.height = `${Math.ceil(scaledTileSize)}px`;
        tile.style.translate = `${Math.round(x * scaledTileSize - origin.x)}px ${Math.round(y * scaledTileSize - origin.y)}px`;
      }
    }
    for (const [id, tile] of cache) if (!active.has(id)) { tile.remove(); cache.delete(id); }
    if (tiles.querySelector('.loaded')) {
      if (!source.firstElementChild) source.innerHTML = attribution;
    }
    else if (sawTile) source.textContent = 'Skema peta · memuat peta jalan';
    const screen = point => {
      const p = project(point, zoom);
      return [w / 2 + wrapOffset(p.x - middle.x, tileSize * 2 ** zoom), p.y - origin.y];
    };
    const ctx = overlay.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    function strokeRoute(lines, dashed) {
      if (!lines.length || drag?.preview) return;
      ctx.beginPath();
      for (const line of lines) line.forEach(([lon, lat], i) => {
        const [x, y] = screen({ lon, lat });
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      });
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash(dashed ? [8, 7] : []);
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#7150da';
      ctx.stroke();
      ctx.setLineDash([]);
    }
    strokeRoute(connectors, true);
    strokeRoute(route, mode === 'demo' || mode === 'fallback');
    for (const [kind, pin] of Object.entries(markers)) {
      const point = drag?.kind === kind && drag.preview ? drag.preview : points[kind];
      pin.hidden = !point;
      if (!point) continue;
      const [x, y] = kind === 'driver' && following && cameraTarget ? [w / 2, h / 2] : screen(point);
      pin.style.left = `${x}px`;
      pin.style.top = `${y}px`;
    }
  }
  function followPosition(force = false) {
    const position = points.driver;
    if (!following || !position || pointers.size || !root.clientWidth || !root.clientHeight) return;
    const to = project(position, 0);
    let dxMax = 0;
    let dyMax = 0;
    const include = point => {
      const p = project(point, 0);
      dxMax = Math.max(dxMax, Math.abs(wrapOffset(p.x - to.x, tileSize)));
      dyMax = Math.max(dyMax, Math.abs(p.y - to.y));
    };
    if (points.from) include(points.from);
    if (points.to) include(points.to);
    for (const line of route) for (const [lon, lat] of line) include({ lon, lat });
    const horizontal = Math.max(1, root.clientWidth / 2 - Math.min(42, root.clientWidth / 4));
    const vertical = Math.max(1, root.clientHeight / 2 - Math.min(60, root.clientHeight / 4));
    const fitZoom = Math.log2(Math.min(horizontal / dxMax, vertical / dyMax));
    const targetZoom = clamp(Math.floor(fitZoom * 4) / 4, 1, 17);
    if (!force && cameraTarget?.lat === position.lat && cameraTarget?.lon === position.lon && cameraZoom === targetZoom) return;
    const firstFix = !cameraTarget;
    cameraTarget = position;
    cameraZoom = targetZoom;
    cancelAnimationFrame(cameraFrame);
    if (reducedMotion.matches) {
      focus = position;
      zoom = targetZoom;
      return;
    }
    if (firstFix && !initialView) focus = position;
    const from = project(focus, 0);
    const dx = wrapOffset(to.x - from.x, tileSize);
    const initialZoom = zoom;
    const startedAt = performance.now();
    const animate = time => {
      const progress = clamp((time - startedAt) / 850, 0, 1);
      const ease = 1 - (1 - progress) ** 3;
      focus = unproject(from.x + dx * ease, from.y + (to.y - from.y) * ease, 0);
      zoom = initialZoom + (targetZoom - initialZoom) * ease;
      paint();
      if (progress < 1) cameraFrame = requestAnimationFrame(animate);
    };
    cameraFrame = requestAnimationFrame(animate);
  }
  function pauseFollowing() {
    following = false;
    cancelAnimationFrame(cameraFrame);
  }
  function pointAt(x, y) {
    const point = unproject(x, y, zoom);
    return { ...point, lat: clamp(point.lat, -85, 85) };
  }
  function mapPosition(x, y) {
    const rect = root.getBoundingClientRect();
    return { x: x - rect.left - root.clientLeft, y: y - rect.top - root.clientTop };
  }
  function pan(x, y) {
    pauseFollowing();
    const p = project(focus, zoom);
    focus = pointAt(p.x + x, p.y + y);
    viewRevision++;
    paint();
  }
  function pinchPosition() {
    const [a, b] = pointers.values();
    return {
      ...mapPosition((a.x + b.x) / 2, (a.y + b.y) / 2),
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
    };
  }
  root.addEventListener('pointerdown', event => {
    if (!origin || pointers.size === 2 || event.target.closest('button, a') || event.button !== 0) return;
    if (pointers.size && (event.pointerType !== 'touch' || [...pointers.values()][0].type !== 'touch')) return;
    const position = { x: event.clientX, y: event.clientY, type: event.pointerType };
    pointers.set(event.pointerId, position);
    root.setPointerCapture(event.pointerId);
    if (pointers.size === 2) {
      pauseFollowing();
      const { x, y, distance } = pinchPosition();
      pinch = { distance, zoom, anchor: pointAt(origin.x + x, origin.y + y) };
      drag = undefined;
      paint();
    } else {
      const kind = event.target.closest('[data-pin]')?.dataset.pin;
      drag = { ...position, kind, initialPoint: points[kind], used: false };
    }
  });
  root.addEventListener('pointermove', event => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (pinch) {
      const { x, y, distance } = pinchPosition();
      zoom = clamp(pinch.zoom + Math.log2(distance / pinch.distance), 4, 19);
      const anchor = project(pinch.anchor, zoom);
      focus = pointAt(anchor.x - x + root.clientWidth / 2, anchor.y - y + root.clientHeight / 2);
      viewRevision++;
      paint();
      return;
    }
    if (!drag) return;
    const dx = pointer.x - drag.x;
    const dy = pointer.y - drag.y;
    if (!drag.used && Math.hypot(dx, dy) < 5) return;
    drag.used = true;
    if (drag.kind) {
      const start = project(drag.initialPoint, zoom);
      drag.preview = pointAt(start.x + dx, start.y + dy);
      paint();
    } else {
      drag.x = pointer.x;
      drag.y = pointer.y;
      pan(-dx, -dy);
    }
  });
  function finishPointer(event, cancelled = false) {
    if (!pointers.delete(event.pointerId)) return;
    pinch = undefined;
    followPosition();
    if (!drag) return;
    const gesture = drag;
    drag = undefined;
    if (gesture.preview) {
      if (!cancelled && points[gesture.kind] === gesture.initialPoint) {
        onMovePoint(gesture.kind, gesture.preview);
      } else paint();
    } else if (!cancelled && !gesture.used && !gesture.kind && onPoint) {
      const { x, y } = mapPosition(event.clientX, event.clientY);
      onPoint(pointAt(origin.x + x, origin.y + y));
    }
  }
  root.addEventListener('pointerup', finishPointer);
  root.addEventListener('pointercancel', event => finishPointer(event, true));
  root.addEventListener('lostpointercapture', event => finishPointer(event, true));
  root.addEventListener('click', event => {
    const btn = event.target.closest('[data-zoom]');
    if (!btn) return;
    pauseFollowing();
    zoom = clamp(zoom + Number(btn.dataset.zoom), 4, 19);
    viewRevision++;
    paint();
  });
  root.addEventListener('keydown', event => {
    if (event.target !== root) return;
    const vector = { ArrowLeft: [-64, 0], ArrowRight: [64, 0], ArrowUp: [0, -64], ArrowDown: [0, 64] }[event.key];
    if (vector) { event.preventDefault(); pan(...vector); }
    if (event.key === 'Enter' && onPoint) { event.preventDefault(); onPoint(focus); }
  });
  const observer = new ResizeObserver(() => { followPosition(); paint(); });
  observer.observe(root);
  return {
    get view() { return { focus, zoom }; },
    get viewRevision() { return viewRevision; },
    resumeFollowing() {
      if (!followDriver || !points.driver) return;
      following = true;
      followPosition(true);
      paint();
    },
    contains(point) {
      if (!origin) return false;
      const p = project(point, zoom);
      return p.x >= origin.x + 30 && p.x <= origin.x + root.clientWidth - 30 &&
        p.y >= origin.y + 30 && p.y <= origin.y + root.clientHeight - 30;
    },
    update(nextPoints, quote, fit = false) {
      points = nextPoints;
      route = quote?.geometry || [];
      connectors = quote?.connectors || [];
      mode = quote?.mode;
      if (fit && !pointers.size) {
        const list = [...Object.values(points).filter(Boolean), ...route.flat().map(([lon, lat]) => ({ lat, lon }))];
        if (list.length) {
          const projected = list.map(p => project(p, 0));
          const xs = projected.map(p => p.x);
          const ys = projected.map(p => p.y);
          const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
          focus = unproject((minX + maxX) / 2, (minY + maxY) / 2, 0);
          zoom = list.length === 1 ? 15 : clamp(Math.floor(Math.log2(Math.min(Math.max(100, root.clientWidth - 110) / (maxX - minX), Math.max(100, root.clientHeight - 130) / (maxY - minY)))), 4, 17);
        }
      }
      followPosition();
      paint();
    },
    destroy() {
      cancelAnimationFrame(cameraFrame);
      observer.disconnect();
    }
  };
}
