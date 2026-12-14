const tileSize = 256;
const center = { lat: -6.1848, lon: 106.8234 };
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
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

export function createMap(root, { tileKey, onPoint }) {
  root.innerHTML = `<canvas class="map-drawing" aria-hidden="true"></canvas><div class="tiles" aria-hidden="true"></div><canvas class="map-route" aria-hidden="true"></canvas><div class="pins"></div><span class="map-source">Skema peta · memuat peta jalan</span><div class="zoom"><button type="button" data-zoom="1" aria-label="Perbesar peta">+</button><button type="button" data-zoom="-1" aria-label="Perkecil peta">−</button></div>`;
  root.tabIndex = 0;
  root.setAttribute('aria-label', 'Peta rute. Gunakan tombol panah untuk menggeser, Enter untuk memilih titik tengah.');
  const drawing = root.querySelector('.map-drawing');
  const overlay = root.querySelector('.map-route');
  const tiles = root.querySelector('.tiles');
  const pins = root.querySelector('.pins');
  const source = root.querySelector('.map-source');
  let zoom = 15;
  let focus = center;
  let points = {};
  let route = [];
  let mode = '';
  let origin;
  let drag;
  let sawTile = false;
  const cache = new Map();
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
    const world = 2 ** zoom;
    for (let y = Math.floor(origin.y / 256); y <= Math.floor((origin.y + h) / 256); y++) {
      if (y < 0 || y >= world) continue;
      for (let x = Math.floor(origin.x / 256); x <= Math.floor((origin.x + w) / 256); x++) {
        const id = `${zoom}/${x}/${y}`;
        active.add(id);
        let tile = cache.get(id);
        if (!tile) {
          const file = `${zoom}/${((x % world) + world) % world}/${y}.png`;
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
        tile.style.translate = `${Math.round(x * 256 - origin.x)}px ${Math.round(y * 256 - origin.y)}px`;
      }
    }
    for (const [id, tile] of cache) if (!active.has(id)) { tile.remove(); cache.delete(id); }
    if (tiles.querySelector('.loaded')) source.innerHTML = attribution;
    else if (sawTile) source.textContent = 'Skema peta · memuat peta jalan';
    const screen = point => {
      const p = project(point, zoom);
      return [p.x - origin.x, p.y - origin.y];
    };
    const ctx = overlay.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    for (const line of route) line.forEach(([lon, lat], i) => {
      const [x, y] = screen({ lon, lat });
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#7150da';
    ctx.setLineDash(mode === 'demo' ? [8, 7] : []);
    ctx.stroke();
    ctx.setLineDash([]);
    pins.replaceChildren();
    for (const [kind, point] of Object.entries(points)) {
      if (!point) continue;
      const [x, y] = screen(point);
      const pin = document.createElement('span');
      pin.className = `pin ${kind}`;
      pin.style.left = `${x}px`;
      pin.style.top = `${y}px`;
      pin.textContent = kind === 'from' ? 'A' : 'B';
      pins.append(pin);
    }
  }
  function pan(x, y) {
    const p = project(focus, zoom);
    focus = unproject(p.x + x, clamp(p.y + y, 0, 256 * 2 ** zoom), zoom);
    paint();
  }
  root.addEventListener('pointerdown', event => {
    if (!onPoint || event.target.closest('button, a') || event.button !== 0) return;
    drag = { x: event.clientX, y: event.clientY, used: false };
    root.setPointerCapture(event.pointerId);
  });
  root.addEventListener('pointermove', event => {
    if (!drag) return;
    const dx = drag.x - event.clientX;
    const dy = drag.y - event.clientY;
    if (!drag.used && Math.hypot(dx, dy) < 5) return;
    drag = { x: event.clientX, y: event.clientY, used: true };
    pan(dx, dy);
  });
  root.addEventListener('pointerup', event => {
    if (drag && !drag.used) {
      const rect = root.getBoundingClientRect();
      onPoint(unproject(origin.x + event.clientX - rect.left, origin.y + event.clientY - rect.top, zoom));
    }
    drag = undefined;
  });
  root.addEventListener('pointercancel', () => { drag = undefined; });
  root.addEventListener('click', event => {
    const btn = event.target.closest('[data-zoom]');
    if (btn) { zoom = clamp(zoom + Number(btn.dataset.zoom), 4, 19); paint(); }
  });
  root.addEventListener('keydown', event => {
    if (event.target !== root) return;
    const vector = { ArrowLeft: [-64, 0], ArrowRight: [64, 0], ArrowUp: [0, -64], ArrowDown: [0, 64] }[event.key];
    if (vector) { event.preventDefault(); pan(...vector); }
    if (event.key === 'Enter' && onPoint) { event.preventDefault(); onPoint(focus); }
  });
  const observer = new ResizeObserver(paint);
  observer.observe(root);
  return {
    update(nextPoints, quote, fit = false) {
      points = nextPoints;
      route = quote?.geometry || [];
      mode = quote?.mode;
      if (fit) {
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
      paint();
    },
    destroy() { observer.disconnect(); }
  };
}
