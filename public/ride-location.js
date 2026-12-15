export function createOrderLocation(api, onChange, { customer = false } = {}) {
  let sharing;
  let notice;
  let automaticOrder;
  const path = record => `/api/${record.service === 'ride' ? 'rides' : record.service === 'food' ? 'foods' : 'deliveries'}/${record.orderId}/location`;
  const request = (record, action, data = {}) => ({
    data: { action, assignment: record.assignment, shareId: record.id, ...data }, signal: AbortSignal.timeout(7000)
  });

  function message(record, text) {
    if (notice?.orderId === record.orderId && notice.text === text) return;
    notice = { orderId: record.orderId, text };
    onChange();
  }

  function schedule(record, delay = 3000) {
    if (sharing === record) record.timer = setTimeout(() => sample(record), delay);
  }

  function sample(record) {
    navigator.geolocation.getCurrentPosition(position => {
      if (sharing !== record) return;
      const { latitude: lat, longitude: lon, accuracy } = position.coords;
      const ageMs = Math.max(0, Date.now() - position.timestamp);
      if (ageMs > 20_000) {
        message(record, 'Menunggu posisi GPS terbaru…');
        schedule(record);
        return;
      }
      record.pending = sendPosition(record, { lat, lon, accuracy, ageMs: Math.floor(ageMs) });
    }, error => {
      if (sharing !== record) return;
      if (error.code === 1) {
        void stop();
        message(record, 'Izin lokasi ditolak. Izinkan akses GPS untuk membagikan lokasi.');
      } else {
        message(record, 'Posisi GPS belum tersedia. Mencoba lagi…');
        schedule(record, 5000);
      }
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 });
  }

  async function sendPosition(record, position) {
    try {
      record.sent = true;
      await api(path(record), request(record, record.started ? 'update' : 'start', position));
      record.started = true;
      if (sharing === record) message(record, 'Lokasi dibagikan. Biarkan NerapakYou tetap terbuka.');
    } catch (error) {
      if (sharing !== record) return;
      if ([401, 403, 404, 409].includes(error.status)) {
        void stop(false);
        message(record, error.message);
      } else {
        message(record, 'Lokasi belum terkirim. Mencoba lagi…');
      }
    } finally {
      record.pending = null;
      schedule(record);
    }
  }

  async function stop(send = true) {
    if (!sharing) return;
    const record = sharing;
    sharing = undefined;
    notice = undefined;
    clearTimeout(record.timer);
    onChange();
    if (send && record.sent) {
      await record.pending;
      await api(path(record), request(record, 'stop')).catch(() => {});
    }
  }

  function start(order) {
    if (customer ? order.service !== 'ride' || order.status !== 'delivering' : !order.rideAssignment) return;
    if (!window.isSecureContext || !navigator.geolocation) {
      message({ orderId: order.id }, 'Buka portal melalui HTTPS untuk membagikan lokasi GPS.');
      return;
    }
    if (sharing) void stop();
    sharing = { orderId: order.id, service: order.service || 'delivery', assignment: order.rideAssignment, id: crypto.randomUUID() };
    message(sharing, 'Mencari posisi GPS…');
    sample(sharing);
  }

  return {
    get orderId() { return sharing?.orderId; },
    status(id) { return notice?.orderId === id ? notice.text : ''; },
    stop(send) {
      automaticOrder = undefined;
      return stop(send);
    },
    syncAutomatic(order) {
      if (order?.id === automaticOrder?.id && order?.rideAssignment === automaticOrder?.rideAssignment) return;
      void stop();
      automaticOrder = order;
      if (order) start(order);
    },
    retryAutomatic() {
      if (automaticOrder && !sharing) start(automaticOrder);
    },
    pagehide() {
      automaticOrder = undefined;
      if (!sharing) return;
      if (sharing.sent) {
        const data = request(sharing, 'stop').data;
        navigator.sendBeacon((customer ? '' : '/driver') + path(sharing), new Blob([JSON.stringify(data)], { type: 'application/json' }));
      }
      void stop(false);
    }
  };
}

export function createDeliveryLocations(api, onChange) {
  const locations = new Map();
  return {
    status(id) { return locations.get(id)?.status(id); },
    syncAutomatic(orders) {
      const active = new Set(orders.map(order => order.id));
      for (const [id, location] of locations) {
        if (active.has(id)) continue;
        locations.delete(id);
        void location.stop(false);
      }
      for (const order of orders) {
        if (!locations.has(order.id)) locations.set(order.id, createOrderLocation(api, onChange));
        locations.get(order.id).syncAutomatic(order);
      }
    },
    stop(send) {
      const pending = [...locations.values()].map(location => location.stop(send));
      locations.clear();
      return Promise.all(pending);
    },
    retryAutomatic() {
      for (const location of locations.values()) location.retryAutomatic();
    },
    pagehide() {
      for (const location of locations.values()) location.pagehide();
      locations.clear();
    }
  };
}
