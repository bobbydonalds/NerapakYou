export function createCouponsUI({ api, main, dialog, notify, icon, esc, rupiah }) {
  const dateFmt = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' });
  const durationDays = { '3d': 3, '7d': 7, '30d': 30, '365d': 365 };
  const serviceLabels = { all: 'Semua layanan', ride: 'NerapakRide', delivery: 'NerapakSend', food: 'NerapakFood' };

  function expirySummary(coupon) {
    if (!coupon?.expiresAt) return { active: true, label: 'Tanpa batas', dateText: '' };
    const expiresMs = Date.parse(coupon.expiresAt);
    const diffMs = expiresMs - Date.now();
    const dateText = dateFmt.format(new Date(expiresMs));
    if (diffMs <= 0) return { active: false, label: 'Kedaluwarsa', dateText };
    const days = Math.max(1, Math.ceil(diffMs / 86_400_000));
    return { active: true, label: `Sisa ${days} hari`, dateText };
  }

  function servicesText(services) {
    if (!services || services === 'all') return 'Semua layanan';
    return services.split(',').map(s => serviceLabels[s] || s).join(', ');
  }

  function discountText(c) {
    if (c.discountType === 'percent') {
      const base = c.discountValue === 100 ? '100% (Gratis)' : `${c.discountValue}%`;
      return c.maxDiscount ? `${base} · maks ${rupiah(c.maxDiscount)}` : base;
    }
    return rupiah(c.discountValue);
  }

  function couponFormHtml(coupon = null) {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    const selectedServices = new Set((coupon?.services || 'all').split(','));
    const allServices = !coupon || coupon.services === 'all';
    const isPercent = coupon?.discountType === 'percent';
    return `<div class="dialog-heading"><div><p>${coupon ? coupon.id : 'Manajemen Kupon'}</p><h2>${coupon ? 'Edit Kupon' : 'Tambah Kupon'}</h2></div><button type="button" class="icon-button" data-close>${icon('close')}</button></div>
      <div class="field-grid">
        <label class="field"><span>Kode kupon</span><input name="code" value="${esc(coupon?.code || '')}" placeholder="Contoh: HEMAT10" maxlength="32" style="text-transform:uppercase" required></label>
        <label class="field"><span>Kondisi potongan</span>
          <select name="scope">
            <option value="service_fee"${!coupon || coupon.scope === 'service_fee' ? ' selected' : ''}>Biaya jasa / ongkos saja</option>
            <option value="total"${coupon?.scope === 'total' ? ' selected' : ''}>Total keseluruhan (termasuk item)</option>
          </select>
        </label>
        <label class="field"><span>Jenis potongan</span>
          <select name="discountType">
            <option value="fixed"${!isPercent ? ' selected' : ''}>Nominal (Rp)</option>
            <option value="percent"${isPercent ? ' selected' : ''}>Persentase (%)</option>
          </select>
        </label>
        <label class="field"><span data-discount-label>${isPercent ? 'Persentase (%)' : 'Nominal potongan (Rp)'}</span>
          <input name="discountValue" type="number" min="1" max="${isPercent ? 100 : 10000000}" value="${coupon?.discountValue ?? ''}" placeholder="${isPercent ? 'Contoh: 100 untuk gratis' : 'Contoh: 5000'}" required>
        </label>
        <label class="field" data-max-discount-wrap${isPercent ? '' : ' hidden'}><span>Maksimal potongan (Rp, opsional)</span>
          <input name="maxDiscount" type="number" min="1" max="10000000" value="${coupon?.maxDiscount ?? ''}" placeholder="Kosongkan jika tanpa batas">
        </label>
        <label class="field"><span>Stok pemakaian</span>
          <input name="stock" type="number" min="0" max="1000000" value="${coupon?.stock ?? 50}" required>
        </label>
      </div>
      <div class="coupon-services-field">
        <span>Berlaku untuk layanan</span>
        <div class="coupon-service-checks">
          <label class="check-field"><input type="checkbox" name="svc_all"${allServices ? ' checked' : ''}> Semua</label>
          <label class="check-field"><input type="checkbox" name="svc_ride"${!allServices && selectedServices.has('ride') ? ' checked' : ''}> NerapakRide</label>
          <label class="check-field"><input type="checkbox" name="svc_delivery"${!allServices && selectedServices.has('delivery') ? ' checked' : ''}> NerapakSend</label>
          <label class="check-field"><input type="checkbox" name="svc_food"${!allServices && selectedServices.has('food') ? ' checked' : ''}> NerapakFood</label>
        </div>
      </div>
      <div class="field-grid contract-fields">
        <label class="field"><span>${coupon ? 'Perpanjang / ubah durasi berlaku' : 'Durasi berlaku'}</span>
          <select name="duration">
            ${coupon ? '<option value="keep" selected>Pertahankan durasi saat ini</option>' : ''}
            <option value="3d">${coupon ? 'Tambah 3 hari' : '3 hari'}</option>
            <option value="7d">${coupon ? 'Tambah 7 hari' : '7 hari'}</option>
            <option value="30d"${coupon ? '' : ' selected'}>${coupon ? 'Tambah 30 hari' : '30 hari'}</option>
            <option value="365d">${coupon ? 'Tambah 1 tahun' : '1 tahun'}</option>
            <option value="unlimited">${coupon ? 'Ubah ke tanpa batas' : 'Tanpa batas'}</option>
            <option value="custom">${coupon ? 'Atur tanggal custom' : 'Tanggal custom'}</option>
          </select>
        </label>
        <label class="field" data-coupon-custom-wrap hidden><span>Tanggal berakhir custom</span>
          <input type="date" name="customDate" min="${today}">
        </label>
      </div>
      <p class="password-hint contract-preview" data-coupon-preview></p>
      <label class="check-field food-check"><input type="checkbox" name="active"${!coupon || coupon.active ? ' checked' : ''}> Kupon aktif</label>
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions"><button type="button" class="secondary" data-close>Batal</button><button class="primary" type="submit">${coupon ? 'Simpan kupon' : `Buat kupon ${icon('plus', 17)}`}</button></div>`;
  }

  function wireCouponForm(form, currentExpiresAt = null) {
    const typeSelect = form.elements.discountType;
    const valueInput = form.elements.discountValue;
    const valueLabel = form.querySelector('[data-discount-label]');
    const maxWrap = form.querySelector('[data-max-discount-wrap]');
    const durationSelect = form.elements.duration;
    const customWrap = form.querySelector('[data-coupon-custom-wrap]');
    const customInput = form.elements.customDate;
    const preview = form.querySelector('[data-coupon-preview]');
    const svcAll = form.elements.svc_all;
    const svcItems = [form.elements.svc_ride, form.elements.svc_delivery, form.elements.svc_food];

    svcAll.addEventListener('change', () => {
      if (svcAll.checked) svcItems.forEach(cb => { cb.checked = false; });
    });
    svcItems.forEach(cb => cb.addEventListener('change', () => {
      if (cb.checked) svcAll.checked = false;
      else if (svcItems.every(item => !item.checked)) svcAll.checked = true;
    }));

    function syncType() {
      const percent = typeSelect.value === 'percent';
      valueLabel.textContent = percent ? 'Persentase (%)' : 'Nominal potongan (Rp)';
      valueInput.max = percent ? '100' : '10000000';
      valueInput.placeholder = percent ? 'Contoh: 100 untuk gratis' : 'Contoh: 5000';
      maxWrap.hidden = !percent;
    }
    typeSelect.addEventListener('change', syncType);

    function syncDuration() {
      const val = durationSelect.value;
      const isCustom = val === 'custom';
      customWrap.hidden = !isCustom;
      customInput.required = isCustom;
      const currentMs = currentExpiresAt ? Date.parse(currentExpiresAt) : 0;
      const remainingMs = Number.isFinite(currentMs) ? currentMs - Date.now() : 0;
      if (val === 'keep') {
        const info = expirySummary({ expiresAt: currentExpiresAt });
        preview.textContent = `Saat ini: ${info.label}${info.dateText ? ` (s/d ${info.dateText})` : ''}`;
        return;
      }
      if (val === 'unlimited') {
        preview.textContent = 'Kupon berlaku tanpa batas waktu.';
        return;
      }
      if (isCustom) {
        if (!customInput.value) { preview.textContent = 'Pilih tanggal berakhir kupon.'; return; }
        const ms = Date.parse(`${customInput.value}T23:59:59.999+07:00`);
        preview.textContent = Number.isFinite(ms) ? `Berlaku s/d ${dateFmt.format(new Date(ms))}` : 'Tanggal tidak valid.';
        return;
      }
      const days = durationDays[val] || 0;
      const baseMs = currentExpiresAt && remainingMs > 0 ? currentMs : Date.now();
      const targetDate = dateFmt.format(new Date(baseMs + days * 86_400_000));
      if (currentExpiresAt && remainingMs > 0) {
        const remDays = Math.max(1, Math.ceil(remainingMs / 86_400_000));
        preview.textContent = `Sisa ${remDays} hari + ${days} hari → Berlaku s/d ${targetDate}`;
      } else {
        preview.textContent = `Berlaku ${days} hari (s/d ${targetDate})`;
      }
    }
    durationSelect.addEventListener('change', syncDuration);
    customInput.addEventListener('input', syncDuration);
    syncType();
    syncDuration();
  }

  function formPayload(form) {
    const services = form.elements.svc_all.checked
      ? 'all'
      : ['ride', 'delivery', 'food'].filter(s => form.elements[`svc_${s}`].checked);
    return {
      code: form.elements.code.value.trim().toUpperCase(),
      scope: form.elements.scope.value,
      discountType: form.elements.discountType.value,
      discountValue: Number(form.elements.discountValue.value),
      maxDiscount: form.elements.discountType.value === 'percent' && form.elements.maxDiscount.value
        ? Number(form.elements.maxDiscount.value) : null,
      stock: Number(form.elements.stock.value),
      services: services.length ? services : 'all',
      duration: form.elements.duration.value,
      customDate: form.elements.customDate.value,
      active: form.elements.active.checked
    };
  }

  async function renderAdminCoupons() {
    main.innerHTML = '<p role="status">Memuat daftar kupon…</p>';
    let coupons = [];
    try {
      coupons = await api('/api/coupons');
    } catch (error) {
      main.innerHTML = `<p>${esc(error.message)}</p>`;
      return;
    }
    if (!main.isConnected) return;

    let query = '';
    let currentPage = 1;
    let pageSize = 5;

    function paint() {
      main.innerHTML = `<section class="page-heading">
          <div><h1>Kupon</h1><p>Kelola kode kupon potongan harga atau gratis untuk biaya jasa maupun total transaksi.</p></div>
          <button type="button" class="primary" id="open-add-coupon">${icon('plus', 17)} Tambah Kupon</button>
        </section>
        <section class="card orders-card food-datatable-card">
          <div class="datatable-toolbar">
            <h2>Daftar kupon (<span data-coupon-total>${coupons.length}</span>)</h2>
            <div class="datatable-controls">
              <input id="coupon-table-search" type="search" value="${esc(query)}" placeholder="Cari kode kupon…" maxlength="80">
              <label class="filter"><span>Tampil</span>
                <select id="coupon-table-size"><option value="5"${pageSize === 5 ? ' selected' : ''}>5</option><option value="10"${pageSize === 10 ? ' selected' : ''}>10</option><option value="25"${pageSize === 25 ? ' selected' : ''}>25</option></select>
              </label>
            </div>
          </div>
          <div class="table-wrap">
            <table class="food-datatable">
              <thead><tr><th>Kode</th><th>Potongan</th><th>Target</th><th>Layanan</th><th>Stok</th><th>Durasi</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody data-coupon-tbody></tbody>
            </table>
          </div>
          <div class="datatable-footer">
            <span class="datatable-info" data-coupon-info></span>
            <div class="datatable-pagination" data-coupon-pager></div>
          </div>
        </section>`;

      const tbody = main.querySelector('[data-coupon-tbody]');
      const info = main.querySelector('[data-coupon-info]');
      const pager = main.querySelector('[data-coupon-pager]');
      const totalEl = main.querySelector('[data-coupon-total]');

      function paintTable() {
        const q = query.trim().toLowerCase();
        const filtered = q ? coupons.filter(c => `${c.code} ${servicesText(c.services)}`.toLowerCase().includes(q)) : coupons;
        const total = filtered.length;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        currentPage = Math.min(currentPage, totalPages);
        const start = (currentPage - 1) * pageSize;
        const slice = filtered.slice(start, start + pageSize);
        totalEl.textContent = String(coupons.length);
        info.textContent = total ? `Menampilkan ${start + 1}–${start + slice.length} dari ${total} kupon` : 'Tidak ada kupon';

        tbody.innerHTML = slice.length ? slice.map(c => {
          const exp = expirySummary(c);
          return `<tr>
            <td><code class="resto-username">${esc(c.code)}</code></td>
            <td><strong>${esc(discountText(c))}</strong></td>
            <td>${c.scope === 'service_fee' ? 'Ongkos / Jasa saja' : 'Total keseluruhan'}</td>
            <td>${esc(servicesText(c.services))}</td>
            <td><strong>${c.stock}</strong> <small class="coupon-used">(${c.usedCount} dipakai)</small></td>
            <td><div class="datatable-contract"><strong class="contract-status${exp.active ? '' : ' is-expired'}">${esc(exp.label)}</strong>${exp.dateText ? `<small>${esc(exp.dateText)}</small>` : ''}</div></td>
            <td><span class="badge ${c.active && exp.active && c.stock > 0 ? 'finished' : ''}">${!c.active ? 'Nonaktif' : !exp.active ? 'Kedaluwarsa' : c.stock <= 0 ? 'Habis' : 'Aktif'}</span></td>
            <td><div class="datatable-actions">
              <button class="secondary" type="button" data-edit-coupon="${c.id}">Edit</button>
              <button class="secondary danger-btn" type="button" data-delete-coupon="${c.id}">Hapus</button>
            </div></td>
          </tr>`;
        }).join('') : `<tr><td colspan="8" class="datatable-empty">${coupons.length ? 'Tidak ada kupon yang cocok.' : 'Belum ada kupon terdaftar.'}</td></tr>`;

        pager.innerHTML = totalPages > 1 ? Array.from({ length: totalPages }, (_, i) => i + 1)
          .map(p => `<button type="button" class="datatable-page${p === currentPage ? ' active' : ''}" data-coupon-page="${p}">${p}</button>`).join('') : '';
      }

      tbody.onclick = async event => {
        const editBtn = event.target.closest('[data-edit-coupon]');
        if (editBtn) {
          openCouponDialog(coupons.find(c => c.id === editBtn.dataset.editCoupon));
          return;
        }
        const delBtn = event.target.closest('[data-delete-coupon]');
        if (delBtn) {
          const coupon = coupons.find(c => c.id === delBtn.dataset.deleteCoupon);
          if (!coupon) return;
          delBtn.disabled = true;
          try {
            await api(`/api/coupons/${coupon.id}/delete`, { data: {} });
            coupons = coupons.filter(c => c.id !== coupon.id);
            paintTable();
            notify('Kupon dihapus.');
          } catch (error) {
            notify(error.message, true);
            delBtn.disabled = false;
          }
        }
      };
      pager.onclick = event => {
        const btn = event.target.closest('[data-coupon-page]');
        if (!btn) return;
        currentPage = Number(btn.dataset.couponPage);
        paintTable();
      };
      main.querySelector('#coupon-table-search').addEventListener('input', e => {
        query = e.target.value;
        currentPage = 1;
        paintTable();
      });
      main.querySelector('#coupon-table-size').addEventListener('change', e => {
        pageSize = Number(e.target.value);
        currentPage = 1;
        paintTable();
      });
      main.querySelector('#open-add-coupon').onclick = () => openCouponDialog(null);
      paintTable();
    }

    function openCouponDialog(coupon) {
      dialog.innerHTML = `<form id="coupon-form">${couponFormHtml(coupon)}</form>`;
      const form = dialog.querySelector('#coupon-form');
      wireCouponForm(form, coupon?.expiresAt || null);
      dialog.querySelectorAll('[data-close]').forEach(btn => btn.onclick = () => dialog.close());
      dialog.showModal();
      form.elements.code.focus();
      form.onsubmit = async event => {
        event.preventDefault();
        const button = form.querySelector('[type="submit"]');
        const errorBox = form.querySelector('.form-error');
        errorBox.hidden = true;
        button.disabled = true;
        try {
          if (coupon) {
            const updated = await api(`/api/coupons/${coupon.id}`, { data: formPayload(form) });
            coupons = coupons.map(c => c.id === updated.id ? updated : c);
            dialog.close();
            paint();
            notify('Kupon diperbarui.');
          } else {
            const created = await api('/api/coupons', { data: formPayload(form) });
            coupons.unshift(created);
            currentPage = 1;
            dialog.close();
            paint();
            notify(`Kupon ${created.code} ditambahkan.`);
          }
        } catch (error) {
          errorBox.textContent = error.message;
          errorBox.hidden = false;
          button.disabled = false;
        }
      };
    }

    paint();
  }

  return { renderAdminCoupons };
}
