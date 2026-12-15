export function createFoodUI({
  api, getConfig, getUser, main, dialog, notify, createMap, icon, esc, rupiah, km, openOrderTracking, getState, transitionView, passwordPolicy
}) {
  const cart = { restaurantId: null, restaurant: null, items: new Map(), note: '' };
  let carouselTimer;
  let activeCleanup;

  function cleanup() {
    clearInterval(carouselTimer);
    carouselTimer = undefined;
    activeCleanup?.();
    activeCleanup = undefined;
  }

  function readImageFile(file) {
    if (!file.size) throw new Error('File gambar kosong.');
    if (file.size > 2 * 1024 * 1024) throw new Error('Ukuran gambar maksimal 2 MB.');
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(new Error('Gambar tidak dapat dibaca.'));
      reader.readAsDataURL(file);
    });
  }

  async function mediaPayload(form, fieldName = 'image', required = false) {
    const raw = new FormData(form);
    const file = raw.get(fieldName);
    const remove = raw.get('removeImage');
    const data = Object.fromEntries(raw);
    delete data[fieldName];
    delete data.removeImage;
    if (file?.name) {
      data[fieldName] = await readImageFile(file);
    } else if (remove) {
      data[fieldName] = null;
    } else if (required) {
      throw new Error('Pilih gambar terlebih dahulu.');
    }
    return data;
  }

  function foodImageField(label, currentUrl = '', required = false, helpId = 'food-img-help') {
    return `<div class="courier-photo-field">
      <label class="field"><span>${label}</span>
        <input type="file" name="image" accept="image/jpeg,image/png,image/webp" aria-describedby="${helpId}"${required ? ' required' : ''}>
      </label>
      <p id="${helpId}" class="courier-photo-format">JPG, PNG, atau WebP. Maksimal 2 MB.</p>
      ${currentUrl ? `<div class="courier-photo-current"><img class="food-thumb-preview" src="${esc(currentUrl)}" alt="" width="72" height="54">${required ? '' : '<label class="check-field"><input type="checkbox" name="removeImage"> Hapus gambar saat ini</label>'}</div>` : ''}
    </div>`;
  }

  function wireImageToggle(form) {
    if (form.elements.removeImage && form.elements.image) {
      form.elements.image.onchange = () => {
        if (form.elements.image.files.length) form.elements.removeImage.checked = false;
        form.elements.removeImage.disabled = Boolean(form.elements.image.files.length);
      };
    }
  }

  function bannerImageSrc(banner, prefix = '') {
    return `${prefix}/api/food/banners/${banner.id}/image?v=${banner.imageVersion}`;
  }

  function restaurantImageSrc(resto, prefix = '') {
    return resto.hasPhoto ? `${prefix}/api/food/restaurants/${resto.id}/image?v=${resto.imageVersion}` : '';
  }

  function menuImageSrc(menu, prefix = '') {
    return menu.hasPhoto ? `${prefix}/api/food/menus/${menu.id}/image?v=${menu.imageVersion}` : '';
  }

  function renderBannerOptions(restaurants, selectedId) {
    return `<option value="">Promo umum NerapakYou (tidak tertaut resto)</option>${restaurants.map(r =>
      `<option value="${esc(r.id)}"${r.id === selectedId ? ' selected' : ''}>Resto: ${esc(r.name)}</option>`).join('')}`;
  }

  async function renderAdminBanners() {
    cleanup();
    main.innerHTML = '<p role="status">Memuat banner promo…</p>';
    let banners = [];
    let restaurants = [];
    try {
      [banners, restaurants] = await Promise.all([api('/api/food/banners'), api('/api/food/restaurants')]);
    } catch (error) {
      main.innerHTML = `<p>${esc(error.message)}</p>`;
      return;
    }
    if (!main.isConnected) return;

    function paint() {
      main.innerHTML = `<section class="page-heading"><div><h1>Banner Promo NerapakFood</h1><p>Upload gambar iklan resto mitra atau promo NerapakYou untuk hero carousel di menu NerapakFood.</p></div></section>
        <form id="banner-form" class="card tariff-card">
          <header class="card-title"><span class="card-icon">${icon('image', 19)}</span><div><h2>Tambah gambar iklan</h2><p>Hero NerapakFood otomatis bergerak sesuai jumlah banner aktif.</p></div></header>
          <div class="field-grid">
            <label class="field"><span>Judul iklan / promo</span><input name="title" placeholder="Contoh: Diskon Ayam Geprek 30%" maxlength="100" required></label>
            <label class="field"><span>Tautan iklan</span><select name="restaurantId">${renderBannerOptions(restaurants)}</select></label>
            <label class="field"><span>Keterangan singkat (opsional)</span><input name="subtitle" placeholder="Contoh: Berlaku sepanjang hari" maxlength="180"></label>
            <label class="field"><span>Urutan tampil</span><input name="sortOrder" type="number" min="0" max="9999" value="0"></label>
          </div>
          ${foodImageField('Gambar banner (disarankan landscape)', '', true, 'banner-add-help')}
          <label class="check-field food-check"><input type="checkbox" name="active" checked> Tampilkan di hero NerapakFood</label>
          <p class="form-error" role="alert" hidden></p>
          <button class="primary" type="submit">Upload banner ${icon('plus', 17)}</button>
        </form>
        <section class="card courier-list food-admin-list">
          <h2>Daftar banner (${banners.length})</h2>
          ${banners.length ? banners.map(b => `<div class="food-admin-row">
            <div class="courier-info">
              <img class="food-banner-thumb" src="${bannerImageSrc(b, '/admin')}" alt="${esc(b.title)}" width="104" height="58">
              <div>
                <strong>${esc(b.title)}</strong>
                <small>${b.restaurantName ? `Iklan Resto · ${esc(b.restaurantName)}` : 'Promo Umum NerapakYou'} · Urutan ${b.sortOrder}</small>
                ${b.subtitle ? `<small>${esc(b.subtitle)}</small>` : ''}
              </div>
            </div>
            <span class="courier-actions">
              <span class="badge ${b.active ? 'finished' : ''}">${b.active ? 'Aktif' : 'Nonaktif'}</span>
              <button class="secondary" type="button" data-edit-banner="${b.id}">Edit</button>
              <button class="secondary danger-btn" type="button" data-delete-banner="${b.id}">Hapus</button>
            </span>
          </div>`).join('') : '<p>Belum ada gambar banner yang diupload.</p>'}
        </section>`;

      const form = main.querySelector('#banner-form');
      form.onsubmit = async event => {
        event.preventDefault();
        const button = form.querySelector('[type="submit"]');
        const errorBox = form.querySelector('.form-error');
        errorBox.hidden = true;
        button.disabled = true;
        try {
          const payload = await mediaPayload(form, 'image', true);
          payload.active = form.elements.active.checked;
          payload.sortOrder = Number(payload.sortOrder || 0);
          payload.restaurantId = payload.restaurantId || null;
          const created = await api('/api/food/banners', { data: payload });
          banners.push(created);
          banners.sort((a, b) => a.sortOrder - b.sortOrder);
          paint();
          notify('Banner iklan ditambahkan.');
        } catch (error) {
          errorBox.textContent = error.message;
          errorBox.hidden = false;
          button.disabled = false;
        }
      };

      main.querySelectorAll('[data-edit-banner]').forEach(btn => {
        btn.onclick = () => openBannerEditor(banners.find(b => b.id === btn.dataset.editBanner));
      });
      main.querySelectorAll('[data-delete-banner]').forEach(btn => {
        btn.onclick = async () => {
          const banner = banners.find(b => b.id === btn.dataset.deleteBanner);
          if (!banner) return;
          btn.disabled = true;
          try {
            await api(`/api/food/banners/${banner.id}/delete`, { data: {} });
            banners = banners.filter(b => b.id !== banner.id);
            paint();
            notify('Banner dihapus.');
          } catch (error) {
            notify(error.message, true);
            btn.disabled = false;
          }
        };
      });
    }

    function openBannerEditor(banner) {
      if (!banner) return;
      dialog.innerHTML = `<form id="edit-banner-form">
        <div class="dialog-heading"><div><p>${banner.id}</p><h2>Edit banner promo</h2></div><button type="button" class="icon-button" data-close>${icon('close')}</button></div>
        <div class="field-grid">
          <label class="field"><span>Judul iklan / promo</span><input name="title" value="${esc(banner.title)}" maxlength="100" required></label>
          <label class="field"><span>Tautan iklan</span><select name="restaurantId">${renderBannerOptions(restaurants, banner.restaurantId)}</select></label>
          <label class="field"><span>Keterangan singkat</span><input name="subtitle" value="${esc(banner.subtitle)}" maxlength="180"></label>
          <label class="field"><span>Urutan tampil</span><input name="sortOrder" type="number" min="0" max="9999" value="${banner.sortOrder}"></label>
        </div>
        ${foodImageField('Ganti gambar (opsional)', bannerImageSrc(banner, '/admin'), false, 'banner-edit-help')}
        <label class="check-field food-check"><input type="checkbox" name="active"${banner.active ? ' checked' : ''}> Tampilkan di hero NerapakFood</label>
        <p class="form-error" role="alert" hidden></p>
        <div class="dialog-actions"><button type="button" class="secondary" data-close>Batal</button><button type="submit" class="primary">Simpan</button></div>
      </form>`;
      dialog.querySelectorAll('[data-close]').forEach(btn => btn.onclick = () => dialog.close());
      dialog.showModal();
      const form = dialog.querySelector('#edit-banner-form');
      form.onsubmit = async event => {
        event.preventDefault();
        const button = form.querySelector('[type="submit"]');
        const errorBox = form.querySelector('.form-error');
        errorBox.hidden = true;
        button.disabled = true;
        try {
          const payload = await mediaPayload(form, 'image', false);
          payload.active = form.elements.active.checked;
          payload.sortOrder = Number(payload.sortOrder || 0);
          payload.restaurantId = payload.restaurantId || null;
          const updated = await api(`/api/food/banners/${banner.id}`, { data: payload });
          banners = banners.map(b => b.id === updated.id ? updated : b).sort((a, b) => a.sortOrder - b.sortOrder);
          dialog.close();
          paint();
          notify('Banner diperbarui.');
        } catch (error) {
          errorBox.textContent = error.message;
          errorBox.hidden = false;
          button.disabled = false;
        }
      };
    }

    transitionView(paint);
  }

  function wireLocationPicker(root, initialPoint, onPointChange) {
    const config = getConfig();
    const searchInput = root.querySelector('[data-loc-search]');
    const results = root.querySelector('[data-loc-results]');
    const addressInput = root.querySelector('[name="address"]');
    const coordLabel = root.querySelector('[data-coord-label]');
    const sampleBtn = root.querySelector('[data-loc-sample]');
    let selected = initialPoint ? { ...initialPoint } : null;
    let timer;
    let seq = 0;

    const mapWidget = createMap(root.querySelector('[data-loc-map]'), {
      tileKey: config.tileKey,
      onPoint(coords) { void resolveCoords(coords); },
      onMovePoint(_kind, coords) { void resolveCoords(coords, false); }
    });
    activeCleanup = () => mapWidget.destroy();

    function applyPoint(pt, fit = true) {
      selected = { lat: pt.lat, lon: pt.lon };
      if (pt.address || pt.name) {
        const text = [pt.name, pt.address].filter(Boolean).join(', ');
        if (addressInput && (!addressInput.value || pt.fromSearch)) addressInput.value = text.slice(0, 250);
      }
      coordLabel.textContent = `Koordinat: ${pt.lat.toFixed(5)}, ${pt.lon.toFixed(5)}`;
      mapWidget.update({ from: selected }, null, fit);
      onPointChange(selected);
    }

    async function resolveCoords(coords, fit = true) {
      applyPoint(coords, fit);
      if (!config.routing) return;
      try {
        const place = await api('/api/reverse-geocode', { data: coords });
        if (place && selected?.lat === coords.lat && selected?.lon === coords.lon) {
          if (addressInput) addressInput.value = (place.address || place.name || '').slice(0, 250);
        }
      } catch { /* Keep coordinate even if reverse geocode fails. */ }
    }

    if (selected) applyPoint(selected, true);

    if (sampleBtn) {
      sampleBtn.onclick = () => {
        const place = config.places[0];
        applyPoint({ ...place, fromSearch: true }, true);
      };
    }

    searchInput.addEventListener('input', () => {
      clearTimeout(timer);
      const q = searchInput.value.trim();
      const reqSeq = ++seq;
      if (q.length < 3) { results.hidden = true; return; }
      timer = setTimeout(async () => {
        try {
          const list = await api('/api/search?q=' + encodeURIComponent(q));
          if (reqSeq !== seq) return;
          results.hidden = false;
          results.innerHTML = list.length
            ? list.map((p, i) => `<button type="button" data-idx="${i}">${icon('pin', 16)}<span><strong>${esc(p.name)}</strong><small>${esc(p.address)}</small></span></button>`).join('')
            : '<p>Alamat tidak ditemukan. Klik titik pada peta.</p>';
          results.querySelectorAll('button').forEach(btn => {
            btn.onmousedown = e => e.preventDefault();
            btn.onclick = () => {
              const p = list[btn.dataset.idx];
              searchInput.value = p.name;
              results.hidden = true;
              applyPoint({ ...p, fromSearch: true }, true);
            };
          });
        } catch { results.hidden = true; }
      }, 320);
    });
    return {
      get coords() { return selected; },
      destroy() { mapWidget.destroy(); }
    };
  }

  async function renderAdminRestaurants() {
    cleanup();
    main.innerHTML = '<p role="status">Memuat daftar resto…</p>';
    let restaurants = [];
    try {
      restaurants = await api('/api/food/restaurants');
    } catch (error) {
      main.innerHTML = `<p>${esc(error.message)}</p>`;
      return;
    }
    if (!main.isConnected) return;

    let tableQuery = '';
    let pageSize = 5;
    let currentPage = 1;
    const passwordLimits = `minlength="${passwordPolicy.minLength}" maxlength="${passwordPolicy.maxLength}"`;
    const passwordHint = `Gunakan ${passwordPolicy.minLength}–${passwordPolicy.maxLength} karakter untuk masuk di /resto.`;

    function paintTable() {
      const tbody = main.querySelector('[data-resto-tbody]');
      const pager = main.querySelector('[data-resto-pager]');
      const info = main.querySelector('[data-resto-info]');
      const totalEl = main.querySelector('[data-resto-total]');
      if (!tbody || !pager || !info) return;

      const q = tableQuery.trim().toLowerCase();
      const filtered = q ? restaurants.filter(r =>
        r.name.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.address.toLowerCase().includes(q) ||
        (r.username || '').toLowerCase().includes(q)
      ) : restaurants;

      const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
      currentPage = Math.max(1, Math.min(currentPage, totalPages));
      const startIndex = (currentPage - 1) * pageSize;
      const slice = filtered.slice(startIndex, startIndex + pageSize);
      if (totalEl) totalEl.textContent = String(restaurants.length);

      tbody.innerHTML = slice.length ? slice.map(r => `<tr>
        <td>
          <div class="datatable-resto">
            ${r.hasPhoto ? `<img class="courier-photo" src="${restaurantImageSrc(r, '/admin')}" alt="${esc(r.name)}" width="40" height="40">` : `<span class="order-icon datatable-icon">${icon('food', 18)}</span>`}
            <div><strong>${esc(r.name)}</strong><small>${esc(r.category)}</small></div>
          </div>
        </td>
        <td><code class="resto-username">${esc(r.username || '—')}</code></td>
        <td><div class="datatable-address"><span>${esc(r.address)}</span>${r.phone ? `<small>${esc(r.phone)}</small>` : ''}</div></td>
        <td>${r.menuCount ?? 0} menu</td>
        <td><span class="badge ${r.open ? 'finished' : ''}">${r.open ? 'Buka' : 'Tutup'}</span></td>
        <td>
          <div class="datatable-actions">
            <button class="secondary" type="button" data-edit-resto="${r.id}">Edit</button>
            <button class="secondary danger-btn" type="button" data-delete-resto="${r.id}">Hapus</button>
          </div>
        </td>
      </tr>`).join('') : `<tr><td colspan="6" class="datatable-empty">${restaurants.length ? 'Tidak ada mitra resto yang cocok dengan pencarian.' : 'Belum ada mitra resto terdaftar.'}</td></tr>`;

      const startLabel = filtered.length ? startIndex + 1 : 0;
      const endLabel = Math.min(startIndex + pageSize, filtered.length);
      info.textContent = `Menampilkan ${startLabel}–${endLabel} dari ${filtered.length} mitra`;

      if (totalPages <= 1) {
        pager.innerHTML = '';
      } else {
        const pageButtons = [];
        for (let p = 1; p <= totalPages; p++) {
          pageButtons.push(`<button type="button" class="datatable-page${p === currentPage ? ' active' : ''}" data-page="${p}" aria-label="Halaman ${p}"${p === currentPage ? ' aria-current="page"' : ''}>${p}</button>`);
        }
        pager.innerHTML = `<button type="button" class="datatable-page" data-page="${currentPage - 1}"${currentPage === 1 ? ' disabled' : ''} aria-label="Halaman sebelumnya">‹</button>
          ${pageButtons.join('')}
          <button type="button" class="datatable-page" data-page="${currentPage + 1}"${currentPage === totalPages ? ' disabled' : ''} aria-label="Halaman berikutnya">›</button>`;
        pager.querySelectorAll('[data-page]').forEach(btn => {
          btn.onclick = () => {
            currentPage = Number(btn.dataset.page);
            paintTable();
          };
        });
      }

      tbody.querySelectorAll('[data-edit-resto]').forEach(btn => {
        btn.onclick = () => openRestaurantEditor(restaurants.find(r => r.id === btn.dataset.editResto));
      });
      tbody.querySelectorAll('[data-delete-resto]').forEach(btn => {
        btn.onclick = async () => {
          const resto = restaurants.find(r => r.id === btn.dataset.deleteResto);
          if (!resto) return;
          btn.disabled = true;
          try {
            await api(`/api/food/restaurants/${resto.id}/delete`, { data: {} });
            restaurants = restaurants.filter(r => r.id !== resto.id);
            paintTable();
            notify('Resto dan akun pengelolanya dihapus.');
          } catch (error) {
            notify(error.message, true);
            btn.disabled = false;
          }
        };
      });
    }

    function paint() {
      cleanup();
      main.innerHTML = `<section class="page-heading"><div><h1>Mitra Resto</h1><p>Daftarkan resto mitra NerapakFood beserta akun pengelolanya untuk masuk ke halaman <a class="text-button" href="/resto" target="_blank" rel="noopener">/resto</a>.</p></div></section>
        <form id="resto-form" class="card tariff-card">
          <header class="card-title"><span class="card-icon">${icon('food', 19)}</span><div><h2>Daftarkan mitra resto</h2><p>Isi data resto, titik lokasi di peta, serta username dan kata sandi pengelola resto.</p></div></header>
          <div class="field-grid">
            <label class="field"><span>Nama resto</span><input name="name" placeholder="Contoh: Ayam Geprek Juara" maxlength="120" required></label>
            <label class="field"><span>Kategori</span><input name="category" placeholder="Contoh: Ayam & Bebek" maxlength="60" required></label>
            <label class="field"><span>Telepon resto (opsional)</span><input name="phone" type="tel" placeholder="081234567890" maxlength="28"></label>
            <label class="field"><span>Alamat resto</span><input name="address" placeholder="Alamat lengkap resto" maxlength="250" required></label>
            <label class="field"><span>Username pengelola resto</span><input name="username" placeholder="Contoh: ayam.geprek" minlength="3" maxlength="40" pattern="[a-zA-Z0-9._-]{3,40}" autocomplete="off" required></label>
            <label class="field"><span>Kata sandi pengelola resto</span><input name="password" type="password" ${passwordLimits} autocomplete="new-password" aria-describedby="resto-pass-hint" required><small id="resto-pass-hint" class="password-hint">${passwordHint}</small></label>
          </div>
          <div class="location-field food-loc-picker">
            <label>Titik lokasi resto di peta</label>
            <div class="location-control">
              <div class="loc-input"><span class="loc-marker from">A</span><input data-loc-search placeholder="Cari nama jalan / area resto…" autocomplete="off">
                ${getConfig().routing ? '' : '<button type="button" class="gps-button" data-loc-sample>Titik contoh</button>'}
              </div>
              <div class="suggestions" data-loc-results hidden></div>
            </div>
            <p class="loc-address" data-coord-label>Klik peta untuk menentukan titik koordinat resto.</p>
            <div class="map food-admin-map" data-loc-map></div>
          </div>
          ${foodImageField('Foto resto (opsional)', '', false, 'resto-add-help')}
          <label class="check-field food-check"><input type="checkbox" name="open" checked> Resto sedang buka</label>
          <p class="form-error" role="alert" hidden></p>
          <button class="primary" type="submit">Daftarkan resto ${icon('plus', 17)}</button>
        </form>
        <section class="card orders-card food-datatable-card">
          <div class="datatable-toolbar">
            <h2>Daftar mitra resto (<span data-resto-total>${restaurants.length}</span>)</h2>
            <div class="datatable-controls">
              <input id="resto-table-search" type="search" placeholder="Cari nama, username, kategori…" maxlength="80">
              <label class="filter"><span>Tampil</span>
                <select id="resto-table-size"><option value="5" selected>5</option><option value="10">10</option><option value="25">25</option></select>
              </label>
            </div>
          </div>
          <div class="table-wrap">
            <table class="food-datatable">
              <thead><tr><th>Resto</th><th>Username</th><th>Alamat & Kontak</th><th>Menu</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody data-resto-tbody></tbody>
            </table>
          </div>
          <div class="datatable-footer">
            <span class="datatable-info" data-resto-info></span>
            <div class="datatable-pagination" data-resto-pager></div>
          </div>
        </section>`;

      const form = main.querySelector('#resto-form');
      let pickedCoords = null;
      wireLocationPicker(form, null, coords => { pickedCoords = coords; });

      main.querySelector('#resto-table-search').addEventListener('input', e => {
        tableQuery = e.target.value;
        currentPage = 1;
        paintTable();
      });
      main.querySelector('#resto-table-size').addEventListener('change', e => {
        pageSize = Number(e.target.value);
        currentPage = 1;
        paintTable();
      });
      paintTable();

      form.onsubmit = async event => {
        event.preventDefault();
        const button = form.querySelector('[type="submit"]');
        const errorBox = form.querySelector('.form-error');
        errorBox.hidden = true;
        if (!pickedCoords) {
          errorBox.textContent = 'Pilih titik lokasi resto pada peta terlebih dahulu.';
          errorBox.hidden = false;
          return;
        }
        button.disabled = true;
        try {
          const payload = await mediaPayload(form, 'image', false);
          payload.lat = pickedCoords.lat;
          payload.lon = pickedCoords.lon;
          payload.open = form.elements.open.checked;
          const created = await api('/api/food/restaurants', { data: payload });
          restaurants.unshift(created);
          currentPage = 1;
          paint();
          notify(`Mitra resto ditambahkan (username: ${created.username}).`);
        } catch (error) {
          errorBox.textContent = error.message;
          errorBox.hidden = false;
          button.disabled = false;
        }
      };
    }

    function openRestaurantEditor(resto) {
      if (!resto) return;
      dialog.innerHTML = `<form id="edit-resto-form">
        <div class="dialog-heading"><div><p>${resto.id}${resto.username ? ` · Username: ${esc(resto.username)}` : ''}</p><h2>Edit mitra resto</h2></div><button type="button" class="icon-button" data-close>${icon('close')}</button></div>
        <div class="field-grid">
          <label class="field"><span>Nama resto</span><input name="name" value="${esc(resto.name)}" maxlength="120" required></label>
          <label class="field"><span>Kategori</span><input name="category" value="${esc(resto.category)}" maxlength="60" required></label>
          <label class="field"><span>Telepon resto</span><input name="phone" type="tel" value="${esc(resto.phone || '')}" maxlength="28"></label>
          <label class="field"><span>Alamat resto</span><input name="address" value="${esc(resto.address)}" maxlength="250" required></label>
        </div>
        <label class="field food-desc-field"><span>Reset kata sandi pengelola (opsional)</span><input name="password" type="password" placeholder="Kosongkan jika tidak diubah" ${passwordLimits} autocomplete="new-password"></label>
        <div class="location-field food-loc-picker">
          <label>Titik lokasi resto di peta</label>
          <div class="location-control">
            <div class="loc-input"><span class="loc-marker from">A</span><input data-loc-search placeholder="Cari alamat baru…" autocomplete="off"></div>
            <div class="suggestions" data-loc-results hidden></div>
          </div>
          <p class="loc-address" data-coord-label></p>
          <div class="map food-admin-map" data-loc-map></div>
        </div>
        ${foodImageField('Foto resto', restaurantImageSrc(resto, '/admin'), false, 'resto-edit-help')}
        <label class="check-field food-check"><input type="checkbox" name="open"${resto.open ? ' checked' : ''}> Resto sedang buka</label>
        <p class="form-error" role="alert" hidden></p>
        <div class="dialog-actions"><button type="button" class="secondary" data-close>Batal</button><button type="submit" class="primary">Simpan</button></div>
      </form>`;
      const form = dialog.querySelector('#edit-resto-form');
      wireImageToggle(form);
      dialog.showModal();
      let pickedCoords = { lat: resto.lat, lon: resto.lon };
      const picker = wireLocationPicker(form, pickedCoords, coords => { pickedCoords = coords; });
      const closeEditor = () => {
        picker.destroy();
        dialog.close();
      };
      dialog.querySelectorAll('[data-close]').forEach(btn => btn.onclick = closeEditor);
      dialog.addEventListener('close', () => picker.destroy(), { once: true });

      form.onsubmit = async event => {
        event.preventDefault();
        const button = form.querySelector('[type="submit"]');
        const errorBox = form.querySelector('.form-error');
        errorBox.hidden = true;
        button.disabled = true;
        try {
          const payload = await mediaPayload(form, 'image', false);
          if (!payload.password) delete payload.password;
          payload.lat = pickedCoords.lat;
          payload.lon = pickedCoords.lon;
          payload.open = form.elements.open.checked;
          const updated = await api(`/api/food/restaurants/${resto.id}`, { data: payload });
          restaurants = restaurants.map(r => r.id === updated.id ? updated : r);
          closeEditor();
          paintTable();
          notify('Data resto disimpan.');
        } catch (error) {
          errorBox.textContent = error.message;
          errorBox.hidden = false;
          button.disabled = false;
        }
      };
    }

    transitionView(paint);
  }

  async function renderRestoMenus() {
    cleanup();
    main.innerHTML = '<p role="status">Memuat menu resto…</p>';
    let resto;
    try {
      resto = await api('/api/food/my-restaurant');
    } catch (error) {
      main.innerHTML = `<p>${esc(error.message)}</p>`;
      return;
    }
    if (!main.isConnected) return;

    function paint() {
      main.innerHTML = `<section class="page-heading">
          <div><h1>Kelola Menu · ${esc(resto.name)}</h1><p>${esc(resto.category)} · ${esc(resto.address)}</p></div>
          <button class="secondary online" id="resto-open-toggle" role="switch" aria-checked="${Boolean(resto.open)}"><i></i> ${resto.open ? 'Resto buka' : 'Resto tutup'}</button>
        </section>
        <form id="menu-form" class="card tariff-card">
          <header class="card-title"><span class="card-icon">${icon('plus', 19)}</span><div><h2>Tambah menu baru</h2><p>Menu yang tersedia langsung tampil di halaman pemesan NerapakFood.</p></div></header>
          <div class="field-grid">
            <label class="field"><span>Nama menu</span><input name="name" placeholder="Contoh: Ayam Geprek Sambal Ijo" maxlength="100" required></label>
            <label class="field"><span>Kategori menu</span><input name="category" placeholder="Contoh: Makanan Utama" value="Menu Utama" maxlength="60"></label>
            <label class="field"><span>Harga (Rp)</span><input name="price" type="number" min="100" max="10000000" placeholder="18000" required></label>
            <label class="field"><span>Urutan tampil</span><input name="sortOrder" type="number" min="0" max="9999" value="0"></label>
          </div>
          <label class="field food-desc-field"><span>Deskripsi (opsional)</span><textarea name="description" maxlength="250" placeholder="Contoh: Nasi hangat + ayam krispi + lalapan"></textarea></label>
          ${foodImageField('Foto menu (opsional)', '', false, 'menu-add-help')}
          <label class="check-field food-check"><input type="checkbox" name="available" checked> Menu tersedia</label>
          <p class="form-error" role="alert" hidden></p>
          <button class="primary" type="submit">Tambah menu ${icon('plus', 17)}</button>
        </form>
        <section class="card courier-list food-admin-list">
          <h2>Daftar menu (${resto.menus.length})</h2>
          ${resto.menus.length ? resto.menus.map(m => `<div class="food-admin-row">
            <div class="courier-info">
              ${m.hasPhoto ? `<img class="courier-photo" src="${menuImageSrc(m, '/resto')}" alt="${esc(m.name)}" width="52" height="52">` : `<span class="order-icon">${icon('food', 20)}</span>`}
              <div>
                <strong>${esc(m.name)} · ${rupiah(m.price)}</strong>
                <small>${esc(m.category)} · Urutan ${m.sortOrder}</small>
                ${m.description ? `<small>${esc(m.description)}</small>` : ''}
              </div>
            </div>
            <span class="courier-actions">
              <span class="badge ${m.available ? 'finished' : ''}">${m.available ? 'Tersedia' : 'Habis'}</span>
              <button class="secondary" type="button" data-edit-menu="${m.id}">Edit</button>
              <button class="secondary danger-btn" type="button" data-delete-menu="${m.id}">Hapus</button>
            </span>
          </div>`).join('') : '<p>Resto Anda belum memiliki menu.</p>'}
        </section>`;

      const toggleBtn = main.querySelector('#resto-open-toggle');
      toggleBtn.onclick = async () => {
        toggleBtn.disabled = true;
        try {
          const updated = await api('/api/food/my-restaurant/open', { data: { open: !resto.open } });
          resto.open = updated.open;
          paint();
          notify(resto.open ? 'Resto sekarang buka.' : 'Resto sementara ditutup.');
        } catch (error) {
          notify(error.message, true);
          toggleBtn.disabled = false;
        }
      };

      const form = main.querySelector('#menu-form');
      form.onsubmit = async event => {
        event.preventDefault();
        const button = form.querySelector('[type="submit"]');
        const errorBox = form.querySelector('.form-error');
        errorBox.hidden = true;
        button.disabled = true;
        try {
          const payload = await mediaPayload(form, 'image', false);
          payload.price = Number(payload.price);
          payload.sortOrder = Number(payload.sortOrder || 0);
          payload.available = form.elements.available.checked;
          const created = await api('/api/food/menus', { data: payload });
          resto.menus.push(created);
          resto.menus.sort((a, b) => a.sortOrder - b.sortOrder);
          paint();
          notify('Menu ditambahkan.');
        } catch (error) {
          errorBox.textContent = error.message;
          errorBox.hidden = false;
          button.disabled = false;
        }
      };

      main.querySelectorAll('[data-edit-menu]').forEach(btn => {
        btn.onclick = () => openMenuEditor(resto.menus.find(m => m.id === btn.dataset.editMenu));
      });
      main.querySelectorAll('[data-delete-menu]').forEach(btn => {
        btn.onclick = async () => {
          const menu = resto.menus.find(m => m.id === btn.dataset.deleteMenu);
          if (!menu) return;
          btn.disabled = true;
          try {
            await api(`/api/food/menus/${menu.id}/delete`, { data: {} });
            resto.menus = resto.menus.filter(m => m.id !== menu.id);
            paint();
            notify('Menu dihapus.');
          } catch (error) {
            notify(error.message, true);
            btn.disabled = false;
          }
        };
      });
    }

    function openMenuEditor(menu) {
      if (!menu) return;
      dialog.innerHTML = `<form id="edit-menu-form">
        <div class="dialog-heading"><div><p>${menu.id}</p><h2>Edit menu</h2></div><button type="button" class="icon-button" data-close>${icon('close')}</button></div>
        <div class="field-grid">
          <label class="field"><span>Nama menu</span><input name="name" value="${esc(menu.name)}" maxlength="100" required></label>
          <label class="field"><span>Kategori menu</span><input name="category" value="${esc(menu.category)}" maxlength="60"></label>
          <label class="field"><span>Harga (Rp)</span><input name="price" type="number" min="100" max="10000000" value="${menu.price}" required></label>
          <label class="field"><span>Urutan tampil</span><input name="sortOrder" type="number" min="0" max="9999" value="${menu.sortOrder}"></label>
        </div>
        <label class="field food-desc-field"><span>Deskripsi (opsional)</span><textarea name="description" maxlength="250">${esc(menu.description)}</textarea></label>
        ${foodImageField('Foto menu', menuImageSrc(menu, '/resto'), false, 'menu-edit-help')}
        <label class="check-field food-check"><input type="checkbox" name="available"${menu.available ? ' checked' : ''}> Menu tersedia</label>
        <p class="form-error" role="alert" hidden></p>
        <div class="dialog-actions"><button type="button" class="secondary" data-close>Batal</button><button type="submit" class="primary">Simpan</button></div>
      </form>`;
      const form = dialog.querySelector('#edit-menu-form');
      wireImageToggle(form);
      dialog.querySelectorAll('[data-close]').forEach(btn => btn.onclick = () => dialog.close());
      dialog.showModal();
      form.onsubmit = async event => {
        event.preventDefault();
        const button = form.querySelector('[type="submit"]');
        const errorBox = form.querySelector('.form-error');
        errorBox.hidden = true;
        button.disabled = true;
        try {
          const payload = await mediaPayload(form, 'image', false);
          payload.price = Number(payload.price);
          payload.sortOrder = Number(payload.sortOrder || 0);
          payload.available = form.elements.available.checked;
          const updated = await api(`/api/food/menus/${menu.id}`, { data: payload });
          resto.menus = resto.menus.map(m => m.id === updated.id ? updated : m).sort((a, b) => a.sortOrder - b.sortOrder);
          dialog.close();
          paint();
          notify('Menu diperbarui.');
        } catch (error) {
          errorBox.textContent = error.message;
          errorBox.hidden = false;
          button.disabled = false;
        }
      };
    }

    transitionView(paint);
  }

  async function renderRestoProfile() {
    cleanup();
    main.innerHTML = '<p role="status">Memuat profil resto…</p>';
    let resto;
    try {
      resto = await api('/api/food/my-restaurant');
    } catch (error) {
      main.innerHTML = `<p>${esc(error.message)}</p>`;
      return;
    }
    if (!main.isConnected) return;

    function paint() {
      cleanup();
      main.innerHTML = `<section class="page-heading"><div><h1>Profil Resto</h1><p>Perbarui informasi, foto, status buka/tutup, dan titik lokasi resto Anda.</p></div></section>
        <form id="my-resto-form" class="card tariff-card">
          <header class="card-title"><span class="card-icon">${icon('food', 19)}</span><div><h2>${esc(resto.name)}</h2><p>Username: ${esc(getUser()?.username || '-')}</p></div></header>
          <div class="field-grid">
            <label class="field"><span>Nama resto</span><input name="name" value="${esc(resto.name)}" maxlength="120" required></label>
            <label class="field"><span>Kategori</span><input name="category" value="${esc(resto.category)}" maxlength="60" required></label>
            <label class="field"><span>Telepon resto (opsional)</span><input name="phone" type="tel" value="${esc(resto.phone || '')}" maxlength="28"></label>
            <label class="field"><span>Alamat resto</span><input name="address" value="${esc(resto.address)}" maxlength="250" required></label>
          </div>
          <div class="location-field food-loc-picker">
            <label>Titik lokasi resto di peta</label>
            <div class="location-control">
              <div class="loc-input"><span class="loc-marker from">A</span><input data-loc-search placeholder="Cari alamat resto…" autocomplete="off"></div>
              <div class="suggestions" data-loc-results hidden></div>
            </div>
            <p class="loc-address" data-coord-label></p>
            <div class="map food-admin-map" data-loc-map></div>
          </div>
          ${foodImageField('Foto resto', restaurantImageSrc(resto, '/resto'), false, 'my-resto-help')}
          <label class="check-field food-check"><input type="checkbox" name="open"${resto.open ? ' checked' : ''}> Resto sedang buka</label>
          <p class="form-error" role="alert" hidden></p>
          <button class="primary" type="submit">Simpan profil resto ${icon('check', 18)}</button>
        </form>`;

      const form = main.querySelector('#my-resto-form');
      wireImageToggle(form);
      let pickedCoords = { lat: resto.lat, lon: resto.lon };
      wireLocationPicker(form, pickedCoords, coords => { pickedCoords = coords; });

      form.onsubmit = async event => {
        event.preventDefault();
        const button = form.querySelector('[type="submit"]');
        const errorBox = form.querySelector('.form-error');
        errorBox.hidden = true;
        button.disabled = true;
        try {
          const payload = await mediaPayload(form, 'image', false);
          payload.lat = pickedCoords.lat;
          payload.lon = pickedCoords.lon;
          payload.open = form.elements.open.checked;
          resto = await api('/api/food/my-restaurant', { data: payload });
          paint();
          notify('Profil resto disimpan.');
        } catch (error) {
          errorBox.textContent = error.message;
          errorBox.hidden = false;
          button.disabled = false;
        }
      };
    }

    transitionView(paint);
  }

  function cartTotals(resto) {
    if (cart.restaurantId !== resto.id) return { count: 0, subtotal: 0, entries: [] };
    let count = 0;
    let subtotal = 0;
    const entries = [];
    for (const entry of cart.items.values()) {
      count += entry.quantity;
      subtotal += entry.menu.price * entry.quantity;
      entries.push(entry);
    }
    return { count, subtotal, entries };
  }

  function wireHeroCarousel(banners) {
    const root = main.querySelector('[data-food-hero]');
    if (!root || banners.length < 2) return;
    const track = root.querySelector('.food-hero-track');
    const dots = [...root.querySelectorAll('[data-hero-dot]')];
    let index = 0;
    let gesture;
    let suppressClick = false;

    const go = next => {
      index = ((next % banners.length) + banners.length) % banners.length;
      track.style.transform = `translateX(-${index * 100}%)`;
      dots.forEach((dot, i) => {
        dot.classList.toggle('active', i === index);
        dot.setAttribute('aria-pressed', String(i === index));
      });
    };

    const startAuto = () => {
      clearInterval(carouselTimer);
      carouselTimer = setInterval(() => {
        if (document.visibilityState === 'visible' && root.isConnected) go(index + 1);
      }, 4200);
    };

    root.querySelector('[data-hero-prev]')?.addEventListener('click', () => { go(index - 1); startAuto(); });
    root.querySelector('[data-hero-next]')?.addEventListener('click', () => { go(index + 1); startAuto(); });
    dots.forEach(dot => dot.addEventListener('click', () => { go(Number(dot.dataset.heroDot)); startAuto(); }));

    root.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.target.closest('button')) return;
      clearInterval(carouselTimer);
      suppressClick = false;
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, swiping: false };
    });
    root.addEventListener('pointermove', event => {
      if (gesture?.id !== event.pointerId) return;
      const dx = event.clientX - gesture.x;
      if (!gesture.swiping) {
        const dy = Math.abs(event.clientY - gesture.y);
        if (dy > 10 && dy > Math.abs(dx)) { gesture = undefined; startAuto(); return; }
        if (Math.abs(dx) < 8) return;
        gesture.swiping = true;
        suppressClick = true;
        track.style.transition = 'none';
      }
      const width = root.clientWidth || 1;
      track.style.transform = `translateX(calc(-${index * 100}% + ${dx}px))`;
      void width;
    });
    const endSwipe = (event, cancelled = false) => {
      if (gesture?.id !== event.pointerId) return;
      const { swiping, x } = gesture;
      gesture = undefined;
      track.style.transition = '';
      if (swiping) {
        const dx = event.clientX - x;
        go(!cancelled && Math.abs(dx) >= 40 ? index - Math.sign(dx) : index);
      }
      startAuto();
    };
    root.addEventListener('pointerup', endSwipe);
    root.addEventListener('pointercancel', e => endSwipe(e, true));
    root.addEventListener('click', e => {
      if (suppressClick) { e.preventDefault(); suppressClick = false; }
    }, true);
    root.addEventListener('mouseenter', () => clearInterval(carouselTimer));
    root.addEventListener('mouseleave', startAuto);

    startAuto();
  }

  async function renderCustomerFood(restaurantId = null) {
    cleanup();
    if (restaurantId) return renderRestaurantDetail(restaurantId);
    main.innerHTML = '<p role="status">Memuat NerapakFood…</p>';
    let catalog;
    try {
      catalog = await api('/api/food/catalog');
    } catch (error) {
      main.innerHTML = `<div class="card empty"><span>${icon('food', 27)}</span><h3>NerapakFood belum dapat dimuat</h3><p>${esc(error.message)}</p></div>`;
      return;
    }
    if (!main.isConnected) return;

    const { banners, restaurants } = catalog;
    let searchQuery = '';

    function heroSection() {
      if (!banners.length) {
        return `<section class="food-hero-fallback">
          <span class="food-hero-badge">${icon('food', 16)} NerapakFood</span>
          <h1>Lapar? Pesan makanan favoritmu.</h1>
          <p>Pilih mitra resto di bawah ini, atur lokasi antar, dan bayar tunai saat tiba.</p>
        </section>`;
      }
      return `<section class="food-hero-carousel" data-food-hero aria-label="Promo dan iklan resto">
        <div class="food-hero-track">
          ${banners.map(b => {
            const inner = `<img src="${bannerImageSrc(b)}" alt="${esc(b.title)}" draggable="false">
              <div class="food-hero-overlay">
                <span class="food-hero-tag">${b.restaurantId ? `Resto · ${esc(b.restaurantName || 'Mitra')}` : 'Promo NerapakYou'}</span>
                <strong>${esc(b.title)}</strong>
                ${b.subtitle ? `<small>${esc(b.subtitle)}</small>` : ''}
              </div>`;
            return b.restaurantId
              ? `<a class="food-hero-slide" href="#food/${esc(b.restaurantId)}">${inner}</a>`
              : `<div class="food-hero-slide">${inner}</div>`;
          }).join('')}
        </div>
        ${banners.length > 1 ? `<button type="button" class="food-hero-nav prev" data-hero-prev aria-label="Iklan sebelumnya">${icon('back', 16)}</button>
          <button type="button" class="food-hero-nav next" data-hero-next aria-label="Iklan berikutnya">${icon('arrow', 16)}</button>
          <div class="food-hero-dots" aria-label="Pilih iklan">${banners.map((b, i) => `<button type="button" class="food-hero-dot${i === 0 ? ' active' : ''}" data-hero-dot="${i}" aria-label="Iklan ${i + 1}: ${esc(b.title)}" aria-pressed="${i === 0}"></button>`).join('')}</div>` : ''}
      </section>`;
    }

    function filteredRestaurants() {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return restaurants.map(r => ({ ...r, matchedMenus: [] }));
      return restaurants.map(r => {
        const matchedMenus = (r.menus || []).filter(m =>
          m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)
        );
        const matchedResto = r.name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q) || r.address.toLowerCase().includes(q);
        if (!matchedResto && !matchedMenus.length) return null;
        return { ...r, matchedMenus: matchedMenus.slice(0, 2) };
      }).filter(Boolean);
    }

    function paintRestoGrid() {
      const list = filteredRestaurants();
      const grid = main.querySelector('[data-food-grid]');
      const count = main.querySelector('[data-food-count]');
      if (!grid) return;
      count.textContent = searchQuery.trim() ? `${list.length} hasil ditemukan` : `${list.length} mitra resto`;
      grid.innerHTML = list.length ? list.map(r => {
        const inCart = cart.restaurantId === r.id && cart.items.size > 0;
        return `<a class="food-resto-card${r.open ? '' : ' is-closed'}" href="#food/${esc(r.id)}">
          <div class="food-resto-media">
            ${r.hasPhoto ? `<img src="${restaurantImageSrc(r)}" alt="${esc(r.name)}" loading="lazy">` : `<div class="food-resto-placeholder">${icon('food', 32)}</div>`}
            ${!r.open ? '<span class="food-closed-badge">Tutup</span>' : ''}
            ${inCart ? '<span class="food-cart-badge">Di keranjang</span>' : ''}
          </div>
          <div class="food-resto-body">
            <span class="food-resto-cat">${esc(r.category)}</span>
            <strong>${esc(r.name)}</strong>
            <small>${esc(r.address)}</small>
            ${r.matchedMenus.length ? `<div class="food-matched-menus">${r.matchedMenus.map(m => `<span>${esc(m.name)} · ${rupiah(m.price)}</span>`).join('')}</div>`
              : `<span class="food-menu-count">${r.menuCount} menu tersedia</span>`}
          </div>
        </a>`;
      }).join('') : `<div class="card empty food-empty"><span>${icon('food', 27)}</span><h3>${restaurants.length ? 'Resto atau menu tidak ditemukan' : 'Belum ada mitra resto'}</h3><p>${restaurants.length ? 'Coba kata kunci nama resto atau menu lain.' : 'Mitra resto akan muncul di sini setelah didaftarkan admin.'}</p></div>`;
    }

    transitionView(() => {
      main.innerHTML = `<div class="food-page">
      <div class="food-topbar-head"><a class="secondary food-back-home" href="#beranda">${icon('back', 17)} Beranda</a><h1>NerapakFood</h1></div>
      ${heroSection()}
      <div class="food-search-wrap">
        <label class="food-searchbar" aria-label="Cari resto atau menu">
          <span class="food-search-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></span>
          <input id="food-search-input" type="search" placeholder="Cari resto atau nama menu…" autocomplete="off" maxlength="100">
          <button type="button" class="icon-button" id="food-search-clear" aria-label="Hapus pencarian" hidden>${icon('close', 16)}</button>
        </label>
      </div>
      <section class="food-section-head"><h2>Mitra Resto</h2><span data-food-count></span></section>
      <div class="food-resto-grid" data-food-grid></div>
    </div>`;

      wireHeroCarousel(banners);
      paintRestoGrid();
    });

    const input = main.querySelector('#food-search-input');
    const clearBtn = main.querySelector('#food-search-clear');
    input.addEventListener('input', () => {
      searchQuery = input.value;
      clearBtn.hidden = !searchQuery;
      paintRestoGrid();
    });
    clearBtn.onclick = () => {
      searchQuery = '';
      input.value = '';
      clearBtn.hidden = true;
      paintRestoGrid();
      input.focus();
    };
  }

  async function renderRestaurantDetail(restaurantId) {
    cleanup();
    main.innerHTML = '<p role="status">Memuat menu resto…</p>';
    let resto;
    try {
      resto = await api(`/api/food/restaurants/${restaurantId}`);
    } catch (error) {
      main.innerHTML = `<div class="card empty"><span>${icon('food', 27)}</span><h3>Resto tidak ditemukan</h3><p>${esc(error.message)}</p><a class="secondary" href="#food">Kembali ke NerapakFood</a></div>`;
      return;
    }
    if (!main.isConnected) return;

    let checkoutMode = false;
    let selectedCategory = 'Semua';
    let deliveryPoint = null;
    let deliveryQuote = null;
    let quoteSeq = 0;
    let deliveryMap;
    let locating = false;
    let submitting = false;
    let mapTarget = false;
    const user = getUser();
    let recipientName = user.name;
    let recipientPhone = user.phone || '';
    let destinationNote = '';
    let orderNote = cart.restaurantId === resto.id ? cart.note : '';

    const categories = ['Semua', ...new Set(resto.menus.map(m => m.category).filter(Boolean))];

    function addMenu(menu) {
      if (!resto.open || !menu.available) return;
      if (cart.restaurantId && cart.restaurantId !== resto.id && cart.items.size > 0) {
        dialog.innerHTML = `<div class="dialog-heading"><div><p>Keranjang berbeda resto</p><h2>Ganti pilihan resto?</h2></div></div>
          <p class="queue-privacy">Keranjang masih berisi pesanan dari <strong>${esc(cart.restaurant?.name)}</strong>. Kosongkan keranjang dan pesan dari <strong>${esc(resto.name)}</strong>?</p>
          <div class="dialog-actions"><button type="button" class="secondary" data-cancel-switch>Batal</button><button type="button" class="primary" data-confirm-switch>Ganti resto</button></div>`;
        dialog.showModal();
        dialog.querySelector('[data-cancel-switch]').onclick = () => dialog.close();
        dialog.querySelector('[data-confirm-switch]').onclick = () => {
          dialog.close();
          cart.restaurantId = resto.id;
          cart.restaurant = resto;
          cart.items.clear();
          cart.note = '';
          cart.items.set(menu.id, { menu, quantity: 1 });
          paintMenuPage();
        };
        return;
      }
      cart.restaurantId = resto.id;
      cart.restaurant = resto;
      const existing = cart.items.get(menu.id);
      if (existing) {
        if (existing.quantity < 99) existing.quantity++;
      } else {
        cart.items.set(menu.id, { menu, quantity: 1 });
      }
      paintMenuPage();
    }

    function changeQty(menuId, delta) {
      if (cart.restaurantId !== resto.id) return;
      const entry = cart.items.get(menuId);
      if (!entry) return;
      const next = entry.quantity + delta;
      if (next <= 0) cart.items.delete(menuId);
      else entry.quantity = Math.min(99, next);
      if (!cart.items.size) {
        cart.restaurantId = null;
        cart.restaurant = null;
        if (checkoutMode) checkoutMode = false;
      }
      if (checkoutMode) paintCheckoutPage();
      else paintMenuPage();
    }

    function paintMenuPage() {
      cleanup();
      const { count, subtotal } = cartTotals(resto);
      const visibleMenus = resto.menus.filter(m => selectedCategory === 'Semua' || m.category === selectedCategory);

      main.innerHTML = `<div class="food-detail-page${count ? ' has-food-cart' : ''}">
        <div class="food-topbar-head"><a class="secondary food-back-home" href="#food">${icon('back', 17)} NerapakFood</a></div>
        <section class="card food-resto-header">
          ${resto.hasPhoto ? `<img class="food-resto-cover" src="${restaurantImageSrc(resto)}" alt="${esc(resto.name)}">` : ''}
          <div class="food-resto-meta">
            <div class="food-resto-title-row"><h1>${esc(resto.name)}</h1><span class="badge ${resto.open ? 'finished' : ''}">${resto.open ? 'Buka' : 'Tutup'}</span></div>
            <p>${esc(resto.category)} · ${esc(resto.address)}</p>
          </div>
        </section>
        ${!resto.open ? '<p class="food-closed-alert" role="status">Resto sedang tutup dan belum dapat menerima pesanan baru.</p>' : ''}
        ${categories.length > 2 ? `<div class="food-cat-pills" role="tablist" aria-label="Kategori menu">${categories.map(cat =>
          `<button type="button" class="food-cat-pill${selectedCategory === cat ? ' active' : ''}" data-cat="${esc(cat)}">${esc(cat)}</button>`).join('')}</div>` : ''}
        <div class="food-menu-list">
          ${visibleMenus.length ? visibleMenus.map(m => {
            const qty = cart.restaurantId === resto.id ? (cart.items.get(m.id)?.quantity ?? 0) : 0;
            return `<article class="card food-menu-card${m.available ? '' : ' is-unavailable'}">
              <div class="food-menu-media">
                ${m.hasPhoto ? `<img class="food-menu-photo" src="${menuImageSrc(m)}" alt="${esc(m.name)}" loading="lazy">` : `<div class="food-menu-placeholder">${icon('food', 28)}</div>`}
                ${!m.available ? '<span class="food-closed-badge">Habis</span>' : ''}
              </div>
              <div class="food-menu-info">
                <strong>${esc(m.name)}</strong>
                ${m.description ? `<p>${esc(m.description)}</p>` : ''}
                <div class="food-menu-footer">
                  <strong class="food-menu-price">${rupiah(m.price)}</strong>
                  ${!m.available || !resto.open ? '' : qty ? `<div class="food-qty-stepper">
                    <button type="button" data-qty-dec="${m.id}" aria-label="Kurangi ${esc(m.name)}">−</button>
                    <span>${qty}</span>
                    <button type="button" data-qty-inc="${m.id}" aria-label="Tambah ${esc(m.name)}">+</button>
                  </div>` : `<button type="button" class="primary food-add-btn" data-add-menu="${m.id}">Tambah</button>`}
                </div>
              </div>
            </article>`;
          }).join('') : `<div class="card empty"><span>${icon('food', 27)}</span><h3>Belum ada menu</h3><p>Resto ini belum memiliki menu yang tersedia.</p></div>`}
        </div>
        ${count ? `<div class="food-cart-bar">
          <div><small>${count} item · ${esc(resto.name)}</small><strong>${rupiah(subtotal)}</strong></div>
          <button type="button" class="primary" id="food-go-checkout">Lanjut pesan ${icon('arrow', 17)}</button>
        </div>` : ''}
      </div>`;

      main.querySelectorAll('[data-cat]').forEach(btn => {
        btn.onclick = () => { selectedCategory = btn.dataset.cat; paintMenuPage(); };
      });
      main.querySelectorAll('[data-add-menu]').forEach(btn => {
        btn.onclick = () => addMenu(resto.menus.find(m => m.id === btn.dataset.addMenu));
      });
      main.querySelectorAll('[data-qty-dec]').forEach(btn => {
        btn.onclick = () => changeQty(btn.dataset.qtyDec, -1);
      });
      main.querySelectorAll('[data-qty-inc]').forEach(btn => {
        btn.onclick = () => changeQty(btn.dataset.qtyInc, 1);
      });
      main.querySelector('#food-go-checkout')?.addEventListener('click', () => {
        checkoutMode = true;
        transitionView(paintCheckoutPage);
      });
    }

    function paintCheckoutPage() {
      cleanup();
      const config = getConfig();
      const { entries, subtotal } = cartTotals(resto);
      const fromPoint = { lat: resto.lat, lon: resto.lon, name: resto.name, address: resto.address };

      main.innerHTML = `<div class="food-checkout-page">
        <div class="food-topbar-head"><button type="button" class="secondary food-back-home" id="food-back-menu">${icon('back', 17)} Kembali ke menu</button><h1>Checkout NerapakFood</h1></div>
        <form id="food-checkout-form" class="booking-form">
          <section class="card">
            <header class="card-title"><span class="card-icon">${icon('food', 19)}</span><div><h2>Pesanan dari ${esc(resto.name)}</h2><p>${esc(resto.address)}</p></div></header>
            <div class="food-checkout-items">
              ${entries.map(({ menu, quantity }) => `<div class="food-checkout-item">
                <div><strong>${esc(menu.name)}</strong><small>${rupiah(menu.price)} × ${quantity}</small></div>
                <div class="food-qty-stepper">
                  <button type="button" data-qty-dec="${menu.id}" aria-label="Kurangi ${esc(menu.name)}">−</button>
                  <span>${quantity}</span>
                  <button type="button" data-qty-inc="${menu.id}" aria-label="Tambah ${esc(menu.name)}">+</button>
                </div>
              </div>`).join('')}
            </div>
            <label class="field food-note-field"><span>Catatan pesanan (opsional)</span><input name="note" value="${esc(orderNote)}" placeholder="Contoh: sambal dipisah, tanpa seledri" maxlength="300"></label>
          </section>

          <section class="card">
            <header class="card-title"><span class="card-icon">${icon('route', 19)}</span><div><h2>Lokasi pengantaran</h2><p>Pilih alamat tujuan agar ongkos kirim dapat dihitung.</p></div></header>
            <div class="location-field">
              <label for="food-to">Alamat tujuan</label>
              <div class="location-control">
                <div class="loc-input">
                  <span class="loc-marker to">B</span>
                  <input id="food-to" placeholder="Cari alamat tujuan atau pilih di peta" value="${esc(deliveryPoint?.name || '')}" autocomplete="off" maxlength="200">
                  <button type="button" class="icon-button" id="food-map-pick" aria-label="Pilih titik tujuan dari peta">${icon('pin', 17)}</button>
                  <button type="button" class="gps-button" id="food-gps-btn" aria-label="Gunakan lokasi GPS">${icon('locate', 17)} GPS</button>
                </div>
                <div class="suggestions" id="food-to-results" hidden></div>
              </div>
              <p class="loc-address" id="food-to-address"${deliveryPoint?.address ? '' : ' hidden'}>${esc(deliveryPoint?.address || '')}</p>
              <p class="loc-status" id="food-to-status" role="status" hidden></p>
              <div class="loc-note"><label class="field"><span>Catatan alamat tujuan (opsional)</span><input name="destinationNote" value="${esc(destinationNote)}" placeholder="Contoh: Rumah pagar hitam" maxlength="250"></label></div>
            </div>
            <div class="map-frame food-checkout-map-frame">
              <div id="food-checkout-map" class="map"></div>
              <div class="map-instruction" id="food-map-hint">${icon('locate', 16)} Klik peta untuk memilih titik antar</div>
            </div>
          </section>

          <section class="card">
            <header class="card-title"><span class="card-icon">${icon('user', 19)}</span><div><h2>Penerima</h2></div></header>
            <div class="field-grid">
              <label class="field"><span>Nama penerima</span><input name="recipientName" value="${esc(recipientName)}" maxlength="100" required></label>
              <label class="field"><span>Nomor ponsel</span><input name="recipientPhone" type="tel" value="${esc(recipientPhone)}" maxlength="28" required></label>
            </div>
          </section>

          <section class="card summary">
            <div class="summary-head"><h2>Ringkasan pembayaran</h2><span class="cash-pill">${icon('cash', 16)} Tunai</span></div>
            <div id="food-quote-summary"></div>
            <div class="payment-note">${icon('cash', 17)} <span>Bayar tunai ke kurir saat makanan tiba di tujuan.</span></div>
            <button type="submit" id="food-submit-order" class="primary wide tracking-book-button" disabled>Pesan makanan ${icon('arrow', 18)}</button>
          </section>
        </form>
      </div>`;

      main.querySelector('#food-back-menu').onclick = () => {
        checkoutMode = false;
        transitionView(paintMenuPage);
      };
      main.querySelectorAll('[data-qty-dec]').forEach(btn => btn.onclick = () => changeQty(btn.dataset.qtyDec, -1));
      main.querySelectorAll('[data-qty-inc]').forEach(btn => btn.onclick = () => changeQty(btn.dataset.qtyInc, 1));

      const form = main.querySelector('#food-checkout-form');
      const toInput = main.querySelector('#food-to');
      const results = main.querySelector('#food-to-results');
      const addressLine = main.querySelector('#food-to-address');
      const statusLine = main.querySelector('#food-to-status');
      const gpsBtn = main.querySelector('#food-gps-btn');
      const submitBtn = main.querySelector('#food-submit-order');
      const quotePanel = main.querySelector('#food-quote-summary');

      form.addEventListener('input', e => {
        if (e.target.name === 'note') orderNote = cart.note = e.target.value;
        if (e.target.name === 'destinationNote') destinationNote = e.target.value;
        if (e.target.name === 'recipientName') recipientName = e.target.value;
        if (e.target.name === 'recipientPhone') recipientPhone = e.target.value;
      });

      function updateQuoteView(msg = '') {
        const deliveryFee = deliveryQuote?.total ?? null;
        const grandTotal = deliveryFee !== null ? subtotal + deliveryFee : null;
        quotePanel.classList.toggle('has-quote', Boolean(deliveryQuote));
        quotePanel.innerHTML = `<div class="quote-row"><span>Subtotal makanan</span><strong>${rupiah(subtotal)}</strong></div>
          <div class="quote-row"><span>Ongkos kirim${deliveryQuote ? ` (${km(deliveryQuote.meters)})` : ''}</span><strong>${deliveryFee !== null ? rupiah(deliveryFee) : '—'}</strong></div>
          <div class="quote-row total"><span>Total bayar</span><strong>${grandTotal !== null ? rupiah(grandTotal) : '—'}</strong></div>
          ${msg ? `<div class="quote-hint" aria-live="polite">${esc(msg)}</div>` : !config.routing ? '<div class="quote-hint">Demo · estimasi jarak garis lurus</div>' : ''}`;
        submitBtn.disabled = !deliveryQuote || locating || submitting;
      }

      deliveryMap = createMap(main.querySelector('#food-checkout-map'), {
        tileKey: config.tileKey,
        onPoint(coords) { mapTarget = false; void pickDestination(coords); },
        onMovePoint(_kind, coords) { void pickDestination(coords, { fit: false }); }
      });
      activeCleanup = () => deliveryMap.destroy();
      deliveryMap.update({ from: fromPoint, to: deliveryPoint }, deliveryQuote, true);
      updateQuoteView();

      async function calcDeliveryQuote(fit = true) {
        const seq = ++quoteSeq;
        if (!deliveryPoint || locating) { updateQuoteView(); return; }
        updateQuoteView('Menghitung ongkos kirim…');
        try {
          const result = await api('/api/quote', { data: { service: 'food', from: fromPoint, to: deliveryPoint } });
          if (seq !== quoteSeq || !form.isConnected) return;
          deliveryQuote = result;
          deliveryMap.update({ from: fromPoint, to: deliveryPoint }, deliveryQuote, fit);
          updateQuoteView();
        } catch (error) {
          if (seq !== quoteSeq || !form.isConnected) return;
          deliveryQuote = null;
          updateQuoteView(error.message);
        }
      }

      async function pickDestination(coords, { fit = true, isGps = false } = {}) {
        const fallback = { ...coords, name: isGps ? 'Lokasi GPS' : 'Titik antar', address: `${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}` };
        deliveryPoint = fallback;
        deliveryQuote = null;
        quoteSeq++;
        toInput.value = fallback.name;
        addressLine.hidden = false;
        addressLine.textContent = fallback.address;
        deliveryMap.update({ from: fromPoint, to: deliveryPoint }, null, fit);
        if (config.routing) {
          locating = true;
          statusLine.hidden = false;
          statusLine.textContent = 'Mencari nama jalan…';
          updateQuoteView();
          try {
            const addr = await api('/api/reverse-geocode', { data: coords });
            if (addr && form.isConnected) {
              deliveryPoint = addr;
              toInput.value = addr.name;
              addressLine.textContent = addr.address;
            }
          } catch { /* Keep coordinate fallback. */ }
          finally { locating = false; }
        }
        statusLine.hidden = true;
        if (form.isConnected) void calcDeliveryQuote(fit);
      }

      function selectSearchPlace(place) {
        results.hidden = true;
        deliveryPoint = place;
        deliveryQuote = null;
        toInput.value = place.name;
        addressLine.hidden = !place.address;
        addressLine.textContent = place.address || '';
        statusLine.hidden = true;
        deliveryMap.update({ from: fromPoint, to: deliveryPoint }, null, true);
        void calcDeliveryQuote(true);
      }

      let searchTimer;
      let searchSeq = 0;
      toInput.addEventListener('focus', () => {
        if (!toInput.value && !config.routing) {
          results.hidden = false;
          results.innerHTML = config.places.map((p, i) => `<button type="button" data-idx="${i}">${icon('pin', 16)}<span><strong>${esc(p.name)}</strong><small>${esc(p.address)}</small></span></button>`).join('');
          results.querySelectorAll('button').forEach(b => {
            b.onmousedown = e => e.preventDefault();
            b.onclick = () => selectSearchPlace(config.places[b.dataset.idx]);
          });
        }
      });
      toInput.addEventListener('input', () => {
        deliveryPoint = null;
        deliveryQuote = null;
        quoteSeq++;
        addressLine.hidden = true;
        deliveryMap.update({ from: fromPoint }, null);
        updateQuoteView();
        clearTimeout(searchTimer);
        const q = toInput.value.trim();
        const seq = ++searchSeq;
        if (q.length < 3) { results.hidden = true; return; }
        searchTimer = setTimeout(async () => {
          try {
            const list = await api('/api/search?q=' + encodeURIComponent(q));
            if (seq !== searchSeq || !form.isConnected) return;
            results.hidden = false;
            results.innerHTML = list.length
              ? list.map((p, i) => `<button type="button" data-idx="${i}">${icon('pin', 16)}<span><strong>${esc(p.name)}</strong><small>${esc(p.address)}</small></span></button>`).join('')
              : '<p>Alamat tidak ditemukan. Pilih titik di peta.</p>';
            results.querySelectorAll('button').forEach(b => {
              b.onmousedown = e => e.preventDefault();
              b.onclick = () => selectSearchPlace(list[b.dataset.idx]);
            });
          } catch { results.hidden = true; }
        }, 320);
      });

      gpsBtn.onclick = () => {
        if (!navigator.geolocation) {
          statusLine.hidden = false;
          statusLine.textContent = 'GPS tidak tersedia di browser ini.';
          return;
        }
        locating = true;
        gpsBtn.disabled = true;
        statusLine.hidden = false;
        statusLine.textContent = 'Mendeteksi lokasi…';
        updateQuoteView();
        navigator.geolocation.getCurrentPosition(({ coords }) => {
          locating = false;
          gpsBtn.disabled = false;
          if (form.isConnected) void pickDestination({ lat: coords.latitude, lon: coords.longitude }, { isGps: true });
        }, () => {
          locating = false;
          gpsBtn.disabled = false;
          statusLine.hidden = false;
          statusLine.textContent = 'Lokasi belum ditemukan. Pilih titik pada peta.';
          updateQuoteView();
        }, { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 });
      };

      main.querySelector('#food-map-pick').onclick = () => {
        mapTarget = true;
        main.querySelector('#food-checkout-map').focus();
        main.querySelector('#food-map-hint').innerHTML = `${icon('locate', 16)} Klik peta untuk menempatkan titik antar`;
      };

      form.onsubmit = async event => {
        event.preventDefault();
        if (!deliveryQuote || submitting || locating) return;
        submitting = true;
        updateQuoteView();
        try {
          const result = await api('/api/orders', {
            data: {
              service: 'food',
              quoteId: deliveryQuote.id,
              restaurantId: resto.id,
              items: entries.map(e => ({ menuId: e.menu.id, quantity: e.quantity })),
              recipient: { name: recipientName, phone: recipientPhone },
              destinationNote,
              note: orderNote
            }
          });
          cart.restaurantId = null;
          cart.restaurant = null;
          cart.items.clear();
          cart.note = '';
          const state = getState();
          if (state && !state.orders.some(o => o.id === result.id)) state.orders.unshift(result);
          if (form.isConnected) openOrderTracking(result, submitBtn);
        } catch (error) {
          if (error.status === 409) {
            deliveryQuote = null;
            void calcDeliveryQuote(false);
          }
          notify(error.message, true);
        } finally {
          submitting = false;
          if (form.isConnected) updateQuoteView();
        }
      };
    }

    transitionView(paintMenuPage);
  }

  function renderOrderItemsBlock(order) {
    if (order.service !== 'food' || !order.items?.length) return '';
    return `<div class="food-order-items-box">
      <h3>Rincian pesanan · ${esc(order.restaurant?.name || 'Resto')}</h3>
      <ul>${order.items.map(item => `<li><span>${item.quantity}× ${esc(item.name)}</span><strong>${rupiah(item.subtotal)}</strong></li>`).join('')}</ul>
      <div class="food-order-subtotals">
        <div><span>Subtotal makanan</span><span>${rupiah(order.foodSubtotal ?? 0)}</span></div>
        <div><span>Ongkos kirim</span><span>${rupiah(order.deliveryFee ?? 0)}</span></div>
        <div class="food-order-total"><span>Total</span><strong>${rupiah((order.foodSubtotal ?? 0) + (order.deliveryFee ?? 0))}</strong></div>
      </div>
    </div>`;
  }

  return {
    cleanup,
    renderAdminBanners,
    renderAdminRestaurants,
    renderRestoMenus,
    renderRestoProfile,
    renderCustomerFood,
    renderOrderItemsBlock
  };
}
