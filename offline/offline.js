/* PCash Vs IP – offline storage (IndexedDB).
 * kv store:     'data' (last copy loaded from Google), 'idmap' (phone id -> sheet id), 'pinHash'
 * outbox store: saves made without signal, sent to Google in order when signal is back.
 * Nothing here deletes an outbox item except a confirmed send (or the user's own double-tap Remove). */
(function () {
  const DB_NAME = 'pcash-offline', DB_VER = 1;
  let dbP = null;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, DB_VER);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('outbox')) d.createObjectStore('outbox', { keyPath: 'id' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbP;
  }
  function tx(store, mode, fn) {
    return db().then(d => new Promise((res, rej) => {
      const t = d.transaction(store, mode), s = t.objectStore(store);
      let out;
      const r = fn(s);
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('Phone storage write failed'));
    }));
  }
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

  window.PCashOffline = {
    uid,
    kvGet: k => tx('kv', 'readonly', s => s.get(k)),
    kvSet: (k, v) => tx('kv', 'readwrite', s => s.put(v, k)),
    /** Outbox items sorted oldest first. */
    list: () => tx('outbox', 'readonly', s => s.getAll()).then(a => (a || []).sort((x, y) => x.seq - y.seq)),
    put: item => tx('outbox', 'readwrite', s => s.put(item)),
    del: id => tx('outbox', 'readwrite', s => s.delete(id)),
    async add(action, payload, extra) {
      const item = Object.assign({ id: uid(), seq: Date.now() + Math.random(), at: new Date().toISOString(), action, payload, tries: 0, maybeSent: false }, extra || {});
      await this.put(item);
      return item;
    },
    async hashPin(pin) {
      try {
        const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('pcash|' + pin));
        return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join('');
      } catch (e) { return 'plain|' + pin; }
    },
    async persist() { try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { } return false; }
  };
})();
