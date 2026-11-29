const PowerHistory = (() => {
  let opening;
  function open() {
    if (!opening) opening = new Promise((resolve, reject) => {
      const request = indexedDB.open('IdleTK Power Board', 1);
      request.onupgradeneeded = () => {
        for (const name of ['days','boards']) request.result.createObjectStore(name, {keyPath:['ladder','day']});
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); opening = null; };
        resolve(db);
      };
      request.onerror = () => { opening = null; reject(request.error); };
    });
    return opening;
  }
  async function read(store, key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const records = db.transaction(store).objectStore(store);
      const q = key ? records.get(key) : records.getAll();
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
  }
  async function save(board) {
    const db = await open(), {rows, ...day} = board;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['days','boards'],'readwrite');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || Error('Saving the Power Board failed.'));
      const days = tx.objectStore('days'), current = days.get([day.ladder,day.day]);
      current.onsuccess = () => {
        if (current.result?.at >= day.at) return;
        days.put({...day, count:rows.length});
        tx.objectStore('boards').put(board);
      };
    });
  }
  return {save, days:() => read('days'), day:(ladder, day) => read('days',[ladder,day]),
    board:(ladder, day) => read('boards',[ladder,day])};
})();
