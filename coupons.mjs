import { randomUUID } from 'node:crypto';

export function createCoupons(db, fail, { field }) {
  db.exec(`CREATE TABLE IF NOT EXISTS coupons (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    discount_type TEXT NOT NULL,
    discount_value INTEGER NOT NULL,
    max_discount INTEGER,
    scope TEXT NOT NULL,
    services TEXT NOT NULL DEFAULT 'all',
    stock INTEGER NOT NULL,
    used_count INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );`);

  const now = () => new Date().toISOString();
  const durationDays = { '3d': 3, '7d': 7, '30d': 30, '365d': 365 };
  const validServices = new Set(['ride', 'delivery', 'food']);

  function normalizeCode(value) {
    const cleaned = field(value, 'Kode kupon', 32).toUpperCase();
    if (!/^[A-Z0-9_-]{3,32}$/.test(cleaned)) {
      fail(400, 'Kode kupon harus berisi 3–32 karakter (huruf, angka, _, atau -).');
    }
    return cleaned;
  }

  function normalizeServices(value) {
    if (!value || value === 'all') return 'all';
    const list = Array.isArray(value) ? value : String(value).split(',').map(s => s.trim()).filter(Boolean);
    if (!list.length || list.includes('all')) return 'all';
    const unique = [...new Set(list)];
    if (!unique.every(s => validServices.has(s))) fail(400, 'Layanan kupon tidak valid.');
    return unique.length === 3 ? 'all' : unique.join(',');
  }

  function resolveExpiry(input, currentExpiresAt = null, isUpdate = false) {
    const duration = input.duration;
    if (duration === undefined || duration === null || duration === '' || duration === 'keep') {
      return isUpdate ? currentExpiresAt : null;
    }
    if (duration === 'unlimited') return null;
    if (Object.hasOwn(durationDays, duration)) {
      const currentMs = currentExpiresAt ? Date.parse(currentExpiresAt) : 0;
      const baseMs = isUpdate && Number.isFinite(currentMs) && currentMs > Date.now() ? currentMs : Date.now();
      return new Date(baseMs + durationDays[duration] * 86_400_000).toISOString();
    }
    if (duration === 'custom') {
      const dateStr = typeof input.customDate === 'string' ? input.customDate.trim() : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) fail(400, 'Pilih tanggal berakhir kupon yang valid.');
      const ms = Date.parse(`${dateStr}T23:59:59.999+07:00`);
      if (!Number.isFinite(ms) || ms <= Date.now()) fail(400, 'Tanggal berakhir kupon harus minimal hari ini.');
      return new Date(ms).toISOString();
    }
    fail(400, 'Pilihan durasi kupon tidak valid.');
  }

  function parseCouponInput(input, currentExpiresAt = null, isUpdate = false) {
    const code = normalizeCode(input.code);
    const discountType = input.discountType;
    if (!['fixed', 'percent'].includes(discountType)) fail(400, 'Jenis potongan kupon tidak valid.');
    const discountValue = Number(input.discountValue);
    if (!Number.isInteger(discountValue) || discountValue < 1 || (discountType === 'percent' && discountValue > 100) || (discountType === 'fixed' && discountValue > 10_000_000)) {
      fail(400, discountType === 'percent' ? 'Persentase potongan harus 1–100%.' : 'Nominal potongan harus antara Rp1–Rp10.000.000.');
    }
    let maxDiscount = null;
    if (discountType === 'percent' && input.maxDiscount !== undefined && input.maxDiscount !== null && input.maxDiscount !== '') {
      maxDiscount = Number(input.maxDiscount);
      if (!Number.isInteger(maxDiscount) || maxDiscount < 1 || maxDiscount > 10_000_000) {
        fail(400, 'Maksimal potongan tidak valid.');
      }
    }
    const scope = input.scope;
    if (!['service_fee', 'total'].includes(scope)) fail(400, 'Kondisi target potongan kupon tidak valid.');
    const stock = Number(input.stock);
    if (!Number.isInteger(stock) || stock < 0 || stock > 1_000_000) fail(400, 'Stok kupon tidak valid.');
    const services = normalizeServices(input.services);
    const active = input.active === false ? 0 : 1;
    const expiresAt = resolveExpiry(input, currentExpiresAt, isUpdate);
    return { code, discountType, discountValue, maxDiscount, scope, services, stock, active, expiresAt };
  }

  const mapCoupon = row => ({
    id: row.id,
    code: row.code,
    discountType: row.discount_type,
    discountValue: row.discount_value,
    maxDiscount: row.max_discount ?? null,
    scope: row.scope,
    services: row.services,
    stock: row.stock,
    usedCount: row.used_count,
    expiresAt: row.expires_at || null,
    expired: Boolean(row.expires_at && Date.parse(row.expires_at) <= Date.now()),
    active: Boolean(row.active),
    createdAt: row.created_at
  });

  function computeDiscount(row, { service, serviceFee, subtotal = 0 }) {
    if (!row) fail(404, 'Kode kupon tidak ditemukan.');
    if (!row.active) fail(409, 'Kupon sedang tidak aktif.');
    if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) fail(409, 'Masa berlaku kupon sudah berakhir.');
    if (row.stock <= 0) fail(409, 'Stok kupon sudah habis.');
    if (row.services !== 'all' && !row.services.split(',').includes(service)) {
      fail(409, 'Kupon tidak berlaku untuk layanan ini.');
    }
    const grossTotal = serviceFee + subtotal;
    const targetAmount = row.scope === 'service_fee' ? serviceFee : grossTotal;
    let discountAmount = row.discount_type === 'percent'
      ? Math.round(targetAmount * row.discount_value / 100)
      : row.discount_value;
    if (row.discount_type === 'percent' && row.max_discount !== null) {
      discountAmount = Math.min(discountAmount, row.max_discount);
    }
    discountAmount = Math.max(0, Math.min(targetAmount, discountAmount));
    return {
      id: row.id,
      code: row.code,
      scope: row.scope,
      discountType: row.discount_type,
      discountValue: row.discount_value,
      maxDiscount: row.max_discount ?? null,
      discountAmount,
      originalTotal: grossTotal,
      finalTotal: Math.max(0, grossTotal - discountAmount)
    };
  }

  return {
    list() {
      return db.prepare('SELECT * FROM coupons ORDER BY created_at DESC').all().map(mapCoupon);
    },

    add(input) {
      const data = parseCouponInput(input, null, false);
      if (db.prepare('SELECT 1 FROM coupons WHERE code = ?').get(data.code)) {
        fail(409, 'Kode kupon sudah terdaftar.');
      }
      const id = `CP-${randomUUID().split('-')[0].toUpperCase()}`;
      db.prepare(`INSERT INTO coupons (id, code, discount_type, discount_value, max_discount, scope, services, stock, used_count, expires_at, active, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`)
        .run(id, data.code, data.discountType, data.discountValue, data.maxDiscount, data.scope, data.services, data.stock, data.expiresAt, data.active, now());
      return mapCoupon(db.prepare('SELECT * FROM coupons WHERE id = ?').get(id));
    },

    update(id, input) {
      const current = db.prepare('SELECT * FROM coupons WHERE id = ?').get(id);
      if (!current) fail(404, 'Kupon tidak ditemukan.');
      const data = parseCouponInput(input, current.expires_at, true);
      const conflict = db.prepare('SELECT 1 FROM coupons WHERE code = ? AND id <> ?').get(data.code, id);
      if (conflict) fail(409, 'Kode kupon sudah digunakan oleh kupon lain.');
      db.prepare(`UPDATE coupons SET code = ?, discount_type = ?, discount_value = ?, max_discount = ?, scope = ?, services = ?, stock = ?, expires_at = ?, active = ?
        WHERE id = ?`)
        .run(data.code, data.discountType, data.discountValue, data.maxDiscount, data.scope, data.services, data.stock, data.expiresAt, data.active, id);
      return mapCoupon(db.prepare('SELECT * FROM coupons WHERE id = ?').get(id));
    },

    remove(id) {
      const deleted = db.prepare('DELETE FROM coupons WHERE id = ?').run(id);
      if (!deleted.changes) fail(404, 'Kupon tidak ditemukan.');
    },

    preview(codeInput, params) {
      const code = normalizeCode(codeInput);
      const row = db.prepare('SELECT * FROM coupons WHERE code = ?').get(code);
      return computeDiscount(row, params);
    },

    redeem(codeInput, params) {
      const code = normalizeCode(codeInput);
      const row = db.prepare('SELECT * FROM coupons WHERE code = ?').get(code);
      const result = computeDiscount(row, params);
      const updated = db.prepare(`UPDATE coupons SET stock = stock - 1, used_count = used_count + 1
        WHERE id = ? AND active = 1 AND stock > 0 AND (expires_at IS NULL OR expires_at > ?)`).run(row.id, now());
      if (!updated.changes) fail(409, 'Kupon sudah habis atau tidak berlaku.');
      return result;
    }
  };
}
