const DashboardStorage = (() => {
  const storeName = 'workspace';
  let database;
  let revision;

  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('momo-bookmark-dashboard', 1);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    });
  }

  function completed(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error || new Error('保存事务已取消'));
    });
  }

  async function load(legacyState) {
    database = await open();
    const transaction = database.transaction(storeName, 'readwrite', { durability: 'strict' });
    const done = completed(transaction);
    const store = transaction.objectStore(storeName);
    const request = store.get('dashboard');
    let snapshot;
    let migrated = false;
    request.onsuccess = () => {
      snapshot = request.result;
      if (snapshot !== undefined) return;
      store.put(legacyState, 'dashboard');
      store.put(0, 'revision');
      snapshot = legacyState;
      migrated = true;
    };
    const version = store.get('revision');
    await done;
    revision = version.result ?? 0;
    return { snapshot, migrated };
  }

  function save(snapshot) {
    if (revision === undefined) return Promise.reject(new Error('本地数据库尚未载入'));
    // Capture edits before the asynchronous revision check. A single transaction
    // commits the complete dashboard, including image data, or leaves it intact.
    const data = structuredClone(snapshot);
    const transaction = database.transaction(storeName, 'readwrite', { durability: 'strict' });
    const done = completed(transaction);
    const store = transaction.objectStore(storeName);
    const request = store.get('revision');
    let nextRevision;
    request.onsuccess = () => {
      if (request.result !== revision) return;
      nextRevision = revision + 1;
      store.put(data, 'dashboard');
      store.put(nextRevision, 'revision');
    };
    return done.then(() => {
      if (nextRevision === undefined) {
        throw new DOMException('其他标签页已保存更新', 'InvalidStateError');
      }
      revision = nextRevision;
    });
  }

  return { load, save };
})();
