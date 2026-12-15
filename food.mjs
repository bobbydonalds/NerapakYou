import { randomUUID } from 'node:crypto';

const imageLimit = 2 * 1024 * 1024;

function parseImage(value, required = false) {
  if (value === undefined || value === null) {
    if (required) return null;
    return { bytes: null, type: null };
  }
  if (typeof value !== 'string' || !value) return null;
  if (value.length > Math.ceil(imageLimit / 3) * 4) return { tooLarge: true };
  const bytes = Buffer.from(value, 'base64');
  if (bytes.toString('base64') !== value) return null;
  if (bytes.length > imageLimit) return { tooLarge: true };
  if (bytes.length >= 33 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) && bytes.toString('ascii', 12, 16) === 'IHDR') {
    return { bytes, type: 'image/png' };
  }
  if (bytes.length >= 12 && bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) && bytes.subarray(-2).equals(Buffer.from('ffd9', 'hex'))) {
    return { bytes, type: 'image/jpeg' };
  }
  if (bytes.length >= 20 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP' && bytes.readUInt32LE(4) + 8 === bytes.length) {
    return { bytes, type: 'image/webp' };
  }
  return null;
}

export function createFood(db, fail, { field, coordinates, auth }) {
  db.exec(`CREATE TABLE IF NOT EXISTS restaurants (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    address TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    phone TEXT,
    open INTEGER NOT NULL DEFAULT 1,
    image_type TEXT,
    image BLOB,
    image_version INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS restaurant_menus (
    id TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Menu Utama',
    price INTEGER NOT NULL,
    available INTEGER NOT NULL DEFAULT 1,
    image_type TEXT,
    image BLOB,
    image_version INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS restaurant_menus_resto ON restaurant_menus(restaurant_id, sort_order, created_at);
  CREATE TABLE IF NOT EXISTS food_banners (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    restaurant_id TEXT REFERENCES restaurants(id) ON DELETE SET NULL,
    image_type TEXT NOT NULL,
    image BLOB NOT NULL,
    image_version INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS food_banners_order ON food_banners(active, sort_order, created_at);`);
  {
    const restoCols = db.prepare('PRAGMA table_info(restaurants)').all().map(c => c.name);
    if (!restoCols.includes('contract_expires_at')) db.exec('ALTER TABLE restaurants ADD COLUMN contract_expires_at TEXT');
  }

  const now = () => new Date().toISOString();
  const contractDays = { '3d': 3, '7d': 7, '30d': 30, '365d': 365 };

  function resolveContractExpiry(input, currentExpiresAt = null, isUpdate = false) {
    const duration = input.contractDuration;
    if (duration === undefined || duration === null || duration === '' || duration === 'keep') {
      return isUpdate ? currentExpiresAt : null;
    }
    if (duration === 'unlimited') return null;
    if (Object.hasOwn(contractDays, duration)) {
      const currentMs = currentExpiresAt ? Date.parse(currentExpiresAt) : 0;
      const baseMs = isUpdate && Number.isFinite(currentMs) && currentMs > Date.now() ? currentMs : Date.now();
      return new Date(baseMs + contractDays[duration] * 86_400_000).toISOString();
    }
    if (duration === 'custom') {
      const dateStr = typeof input.contractCustomDate === 'string' ? input.contractCustomDate.trim() : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) fail(400, 'Pilih tanggal berakhir kerja sama yang valid.');
      const ms = Date.parse(`${dateStr}T23:59:59.999+07:00`);
      if (!Number.isFinite(ms) || ms <= Date.now()) fail(400, 'Tanggal berakhir kerja sama harus minimal hari ini.');
      return new Date(ms).toISOString();
    }
    fail(400, 'Pilihan durasi kerja sama tidak valid.');
  }

  function validatedImage(value, required = false) {
    const parsed = parseImage(value, required);
    if (parsed?.tooLarge) fail(413, 'Ukuran gambar maksimal 2 MB.');
    if (!parsed) fail(400, required ? 'Unggah gambar JPG, PNG, atau WebP.' : 'Gunakan gambar JPG, PNG, atau WebP.');
    return parsed;
  }

  function phoneOf(value) {
    if (value === undefined || value === null || String(value).trim() === '') return null;
    const cleaned = field(value, 'Telepon resto', 28);
    if (!/^\+?[\d ()-]+$/.test(cleaned) || cleaned.replace(/\D/g, '').length < 7) fail(400, 'Telepon resto tidak valid.');
    return cleaned;
  }

  function intOf(value, label, min, max, fallback = 0) {
    if (value === undefined || value === null || value === '') return fallback;
    const n = Number(value);
    if (!Number.isInteger(n) || n < min || n > max) fail(400, `${label} tidak valid.`);
    return n;
  }

  const mapBanner = row => ({
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    restaurantId: row.restaurant_id || null,
    restaurantName: row.restaurant_name || null,
    imageVersion: row.image_version,
    active: Boolean(row.active),
    sortOrder: row.sort_order,
    createdAt: row.created_at
  });

  const mapRestaurant = (row, includeUsername = false) => ({
    id: row.id,
    name: row.name,
    category: row.category,
    address: row.address,
    lat: row.lat,
    lon: row.lon,
    phone: row.phone || null,
    open: Boolean(row.open),
    hasPhoto: Boolean(row.has_photo),
    imageVersion: row.image_version,
    contractExpiresAt: row.contract_expires_at || null,
    contractActive: !row.contract_expires_at || Date.parse(row.contract_expires_at) > Date.now(),
    menuCount: row.menu_count ?? undefined,
    ...(includeUsername ? { username: row.username || null } : {}),
    createdAt: row.created_at
  });

  const mapMenu = row => ({
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    description: row.description,
    category: row.category,
    price: row.price,
    available: Boolean(row.available),
    hasPhoto: Boolean(row.has_photo),
    imageVersion: row.image_version,
    sortOrder: row.sort_order,
    createdAt: row.created_at
  });

  return {
    listBanners(activeOnly = false) {
      const sql = `SELECT b.id, b.title, b.subtitle, b.restaurant_id, r.name AS restaurant_name,
        b.image_version, b.active, b.sort_order, b.created_at
        FROM food_banners AS b LEFT JOIN restaurants AS r ON r.id = b.restaurant_id
        ${activeOnly ? 'WHERE b.active = 1' : ''}
        ORDER BY b.sort_order ASC, b.created_at DESC`;
      return db.prepare(sql).all().map(mapBanner);
    },

    getBannerImage(id) {
      const image = db.prepare('SELECT image_type AS type, image AS bytes FROM food_banners WHERE id = ?').get(id);
      if (!image?.bytes) fail(404, 'Gambar banner tidak ditemukan.');
      return image;
    },

    addBanner(input) {
      const title = field(input.title, 'Judul iklan', 100);
      const subtitle = field(input.subtitle, 'Keterangan iklan', 180, false);
      const restaurantId = input.restaurantId ? field(input.restaurantId, 'Resto tujuan', 36) : null;
      if (restaurantId && !db.prepare('SELECT 1 FROM restaurants WHERE id = ?').get(restaurantId)) {
        fail(404, 'Resto tujuan iklan tidak ditemukan.');
      }
      const image = validatedImage(input.image, true);
      const active = input.active === false ? 0 : 1;
      const sortOrder = intOf(input.sortOrder, 'Urutan banner', 0, 9999, 0);
      const id = `BN-${randomUUID().split('-')[0].toUpperCase()}`;
      db.prepare(`INSERT INTO food_banners (id, title, subtitle, restaurant_id, image_type, image, image_version, active, sort_order, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`).run(id, title, subtitle, restaurantId, image.type, image.bytes, active, sortOrder, now());
      return this.listBanners().find(b => b.id === id);
    },

    updateBanner(id, input) {
      const current = db.prepare('SELECT id, image_version FROM food_banners WHERE id = ?').get(id);
      if (!current) fail(404, 'Banner iklan tidak ditemukan.');
      const title = field(input.title, 'Judul iklan', 100);
      const subtitle = field(input.subtitle, 'Keterangan iklan', 180, false);
      const restaurantId = input.restaurantId ? field(input.restaurantId, 'Resto tujuan', 36) : null;
      if (restaurantId && !db.prepare('SELECT 1 FROM restaurants WHERE id = ?').get(restaurantId)) {
        fail(404, 'Resto tujuan iklan tidak ditemukan.');
      }
      const changeImage = Object.hasOwn(input, 'image') && input.image !== undefined;
      const image = changeImage ? validatedImage(input.image, true) : null;
      const active = input.active === false ? 0 : 1;
      const sortOrder = intOf(input.sortOrder, 'Urutan banner', 0, 9999, 0);
      db.prepare(`UPDATE food_banners SET title = ?, subtitle = ?, restaurant_id = ?, active = ?, sort_order = ?,
        image_type = CASE WHEN ? THEN ? ELSE image_type END,
        image = CASE WHEN ? THEN ? ELSE image END,
        image_version = CASE WHEN ? THEN image_version + 1 ELSE image_version END
        WHERE id = ?`)
        .run(title, subtitle, restaurantId, active, sortOrder, Number(changeImage), image?.type ?? null, Number(changeImage), image?.bytes ?? null, Number(changeImage), id);
      return this.listBanners().find(b => b.id === id);
    },

    deleteBanner(id) {
      const deleted = db.prepare('DELETE FROM food_banners WHERE id = ?').run(id);
      if (!deleted.changes) fail(404, 'Banner iklan tidak ditemukan.');
    },

    listRestaurants(includeUsername = false) {
      return db.prepare(`SELECT r.id, r.name, r.category, r.address, r.lat, r.lon, r.phone, r.open,
        r.image IS NOT NULL AS has_photo, r.image_version, r.contract_expires_at, r.created_at,
        (SELECT COUNT(*) FROM restaurant_menus AS m WHERE m.restaurant_id = r.id) AS menu_count
        ${includeUsername ? ", (SELECT u.username FROM users AS u WHERE u.restaurant_id = r.id AND u.role = 'resto' LIMIT 1) AS username" : ''}
        FROM restaurants AS r ORDER BY r.open DESC, r.created_at DESC`).all().map(row => mapRestaurant(row, includeUsername));
    },

    getRestaurantImage(id) {
      const image = db.prepare('SELECT image_type AS type, image AS bytes FROM restaurants WHERE id = ?').get(id);
      if (!image?.bytes) fail(404, 'Foto resto tidak ditemukan.');
      return image;
    },

    async addRestaurant(input) {
      const name = field(input.name, 'Nama resto', 120);
      const category = field(input.category, 'Kategori resto', 60);
      const address = field(input.address, 'Alamat resto', 250);
      const { lat, lon } = coordinates(input);
      const phone = phoneOf(input.phone);
      const open = input.open === false ? 0 : 1;
      const image = validatedImage(input.image);
      const contractExpiresAt = resolveContractExpiry(input, null, false);
      const creds = await auth.prepareRestoCredentials(input, true);
      const id = `RS-${randomUUID().split('-')[0].toUpperCase()}`;
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(`INSERT INTO restaurants (id, name, category, address, lat, lon, phone, open, image_type, image, image_version, contract_expires_at, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(id, name, category, address, lat, lon, phone, open, image.type, image.bytes, image.bytes ? 1 : 0, contractExpiresAt, now());
        const username = auth.insertRestoAccount(creds, name, id);
        db.exec('COMMIT');
        return { ...this.getRestaurant(id), username };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },

    async updateRestaurant(id, input) {
      const current = db.prepare('SELECT id, contract_expires_at FROM restaurants WHERE id = ?').get(id);
      if (!current) fail(404, 'Resto tidak ditemukan.');
      const name = field(input.name, 'Nama resto', 120);
      const category = field(input.category, 'Kategori resto', 60);
      const address = field(input.address, 'Alamat resto', 250);
      const { lat, lon } = coordinates(input);
      const phone = phoneOf(input.phone);
      const open = input.open === false ? 0 : 1;
      const changeImage = Object.hasOwn(input, 'image');
      const image = changeImage ? validatedImage(input.image) : { type: null, bytes: null };
      const contractExpiresAt = resolveContractExpiry(input, current.contract_expires_at, true);
      const hasPassword = typeof input.password === 'string' && input.password.length > 0;
      const passwordHash = hasPassword ? await auth.preparePasswordHash(input.password) : null;
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(`UPDATE restaurants SET name = ?, category = ?, address = ?, lat = ?, lon = ?, phone = ?, open = ?,
          contract_expires_at = ?,
          image_type = CASE WHEN ? THEN ? ELSE image_type END,
          image = CASE WHEN ? THEN ? ELSE image END,
          image_version = CASE WHEN ? THEN image_version + 1 ELSE image_version END
          WHERE id = ?`)
          .run(name, category, address, lat, lon, phone, open, contractExpiresAt, Number(changeImage), image.type, Number(changeImage), image.bytes, Number(changeImage), id);
        auth.updateRestoAccount(id, name, passwordHash);
        db.exec('COMMIT');
        const username = db.prepare("SELECT username FROM users WHERE restaurant_id = ? AND role = 'resto' LIMIT 1").get(id)?.username || null;
        return { ...this.getRestaurant(id), username };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },

    setRestaurantOpen(id, open) {
      if (typeof open !== 'boolean') fail(400, 'Status buka/tutup resto tidak valid.');
      const updated = db.prepare('UPDATE restaurants SET open = ? WHERE id = ?').run(Number(open), id);
      if (!updated.changes) fail(404, 'Resto tidak ditemukan.');
      return { open };
    },

    deleteRestaurant(id) {
      db.exec('BEGIN IMMEDIATE');
      try {
        auth.deleteRestoAccount(id);
        const deleted = db.prepare('DELETE FROM restaurants WHERE id = ?').run(id);
        if (!deleted.changes) fail(404, 'Resto tidak ditemukan.');
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },

    getRestaurant(id, availableOnly = false) {
      const row = db.prepare(`SELECT id, name, category, address, lat, lon, phone, open,
        image IS NOT NULL AS has_photo, image_version, contract_expires_at, created_at FROM restaurants WHERE id = ?`).get(id);
      if (!row) fail(404, 'Resto tidak ditemukan.');
      const menus = db.prepare(`SELECT id, restaurant_id, name, description, category, price, available,
        image IS NOT NULL AS has_photo, image_version, sort_order, created_at
        FROM restaurant_menus WHERE restaurant_id = ? ${availableOnly ? 'AND available = 1' : ''}
        ORDER BY sort_order ASC, created_at ASC`).all(id).map(mapMenu);
      return { ...mapRestaurant(row), menuCount: menus.length, menus };
    },

    getMenuImage(id) {
      const image = db.prepare('SELECT image_type AS type, image AS bytes FROM restaurant_menus WHERE id = ?').get(id);
      if (!image?.bytes) fail(404, 'Foto menu tidak ditemukan.');
      return image;
    },

    addMenu(restaurantId, input) {
      if (!db.prepare('SELECT 1 FROM restaurants WHERE id = ?').get(restaurantId)) fail(404, 'Resto tidak ditemukan.');
      const name = field(input.name, 'Nama menu', 100);
      const description = field(input.description, 'Deskripsi menu', 250, false);
      const category = field(input.category, 'Kategori menu', 60, false) || 'Menu Utama';
      const price = intOf(input.price, 'Harga menu', 100, 10_000_000);
      const available = input.available === false ? 0 : 1;
      const sortOrder = intOf(input.sortOrder, 'Urutan menu', 0, 9999, 0);
      const image = validatedImage(input.image);
      const id = `MN-${randomUUID().split('-')[0].toUpperCase()}`;
      db.prepare(`INSERT INTO restaurant_menus (id, restaurant_id, name, description, category, price, available, image_type, image, image_version, sort_order, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, restaurantId, name, description, category, price, available, image.type, image.bytes, image.bytes ? 1 : 0, sortOrder, now());
      const row = db.prepare(`SELECT id, restaurant_id, name, description, category, price, available,
        image IS NOT NULL AS has_photo, image_version, sort_order, created_at FROM restaurant_menus WHERE id = ?`).get(id);
      return mapMenu(row);
    },

    updateMenu(id, input, restaurantId = null) {
      const current = restaurantId
        ? db.prepare('SELECT id FROM restaurant_menus WHERE id = ? AND restaurant_id = ?').get(id, restaurantId)
        : db.prepare('SELECT id FROM restaurant_menus WHERE id = ?').get(id);
      if (!current) fail(404, 'Menu tidak ditemukan.');
      const name = field(input.name, 'Nama menu', 100);
      const description = field(input.description, 'Deskripsi menu', 250, false);
      const category = field(input.category, 'Kategori menu', 60, false) || 'Menu Utama';
      const price = intOf(input.price, 'Harga menu', 100, 10_000_000);
      const available = input.available === false ? 0 : 1;
      const sortOrder = intOf(input.sortOrder, 'Urutan menu', 0, 9999, 0);
      const changeImage = Object.hasOwn(input, 'image');
      const image = changeImage ? validatedImage(input.image) : { type: null, bytes: null };
      db.prepare(`UPDATE restaurant_menus SET name = ?, description = ?, category = ?, price = ?, available = ?, sort_order = ?,
        image_type = CASE WHEN ? THEN ? ELSE image_type END,
        image = CASE WHEN ? THEN ? ELSE image END,
        image_version = CASE WHEN ? THEN image_version + 1 ELSE image_version END
        WHERE id = ?`)
        .run(name, description, category, price, available, sortOrder, Number(changeImage), image.type, Number(changeImage), image.bytes, Number(changeImage), id);
      const row = db.prepare(`SELECT id, restaurant_id, name, description, category, price, available,
        image IS NOT NULL AS has_photo, image_version, sort_order, created_at FROM restaurant_menus WHERE id = ?`).get(id);
      return mapMenu(row);
    },

    deleteMenu(id, restaurantId = null) {
      const deleted = restaurantId
        ? db.prepare('DELETE FROM restaurant_menus WHERE id = ? AND restaurant_id = ?').run(id, restaurantId)
        : db.prepare('DELETE FROM restaurant_menus WHERE id = ?').run(id);
      if (!deleted.changes) fail(404, 'Menu tidak ditemukan.');
    },

    catalog(query = '') {
      const q = typeof query === 'string' ? query.trim().toLowerCase() : '';
      const banners = this.listBanners(true);
      const restaurants = this.listRestaurants().filter(r => r.contractActive);
      const allMenus = db.prepare(`SELECT id, restaurant_id, name, description, category, price, available,
        image IS NOT NULL AS has_photo, image_version, sort_order, created_at
        FROM restaurant_menus WHERE available = 1 ORDER BY sort_order ASC, created_at ASC`).all().map(mapMenu);
      const byRestaurant = new Map();
      for (const menu of allMenus) {
        if (!byRestaurant.has(menu.restaurantId)) byRestaurant.set(menu.restaurantId, []);
        byRestaurant.get(menu.restaurantId).push(menu);
      }
      const catalogRestaurants = restaurants.map(resto => {
        const menus = byRestaurant.get(resto.id) ?? [];
        const matchedMenus = q ? menus.filter(m => m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)) : [];
        const matchedResto = !q || resto.name.toLowerCase().includes(q) || resto.category.toLowerCase().includes(q) || resto.address.toLowerCase().includes(q);
        if (!matchedResto && !matchedMenus.length) return null;
        return {
          ...resto,
          menuCount: menus.length,
          matchedMenus: matchedMenus.slice(0, 3).map(({ id, name, price }) => ({ id, name, price })),
          menus: menus.map(({ id, name, category, price }) => ({ id, name, category, price }))
        };
      }).filter(Boolean);
      return { banners, restaurants: catalogRestaurants };
    },

    prepareOrder(restaurantId, itemsInput) {
      const resto = db.prepare('SELECT id, name, address, lat, lon, phone, open, contract_expires_at FROM restaurants WHERE id = ?').get(restaurantId);
      if (!resto) fail(404, 'Resto tidak ditemukan.');
      if (resto.contract_expires_at && Date.parse(resto.contract_expires_at) <= Date.now()) {
        fail(409, 'Masa kerja sama resto telah berakhir.');
      }
      if (!resto.open) fail(409, 'Resto sedang tutup. Pilih resto lain.');
      if (!Array.isArray(itemsInput) || !itemsInput.length || itemsInput.length > 30) {
        fail(400, 'Pilih minimal 1 menu untuk dipesan.');
      }
      const quantities = new Map();
      for (const entry of itemsInput) {
        const menuId = field(entry?.menuId, 'Menu', 36);
        const qty = intOf(entry?.quantity, 'Jumlah menu', 1, 99);
        quantities.set(menuId, (quantities.get(menuId) ?? 0) + qty);
      }
      const menuRows = db.prepare('SELECT id, name, price, available FROM restaurant_menus WHERE restaurant_id = ?').all(restaurantId);
      const menuById = new Map(menuRows.map(m => [m.id, m]));
      const items = [];
      let subtotal = 0;
      for (const [menuId, quantity] of quantities) {
        if (quantity > 99) fail(400, 'Jumlah tiap menu maksimal 99.');
        const menu = menuById.get(menuId);
        if (!menu || !menu.available) fail(409, 'Menu sudah tidak tersedia. Muat ulang daftar menu.');
        const itemSubtotal = menu.price * quantity;
        subtotal += itemSubtotal;
        items.push({ id: menu.id, name: menu.name, price: menu.price, quantity, subtotal: itemSubtotal });
      }
      const summary = items.map(item => `${item.quantity}x ${item.name}`).join(', ');
      const itemLabel = summary.length > 80 ? summary.slice(0, 77) + '…' : summary;
      return {
        restaurant: { id: resto.id, name: resto.name, address: resto.address, lat: resto.lat, lon: resto.lon, phone: resto.phone || null },
        items,
        subtotal,
        item: `${resto.name} (${itemLabel})`
      };
    }
  };
}
