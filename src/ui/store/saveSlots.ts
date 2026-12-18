declare global {
  interface Window {
    footbrDesktop?: {
      readSave(slot: number): string | null;
      writeSave(slot: number, data: string): void;
      deleteSave(slot: number): void;
    };
  }
}

export const saveKey = (slot = 0) => `footbr.save.v1.${slot}`;
const slotPrefix = 'footbr:slot:1:';
const storeName = 'saves';
let database: Promise<IDBDatabase> | undefined;
const pendingChanges = new Map<number, Promise<void>>();

export interface SaveSlotInfo { teamName: string; leagueName: string; season: number }

function storedSlot(raw: string) {
  if (!raw.startsWith(slotPrefix)) return undefined;
  const end = raw.indexOf('\n');
  if (end < 0 || end > 3000) throw new Error('Identificação do save inválida.');
  const info = JSON.parse(raw.slice(slotPrefix.length, end)) as SaveSlotInfo;
  if (typeof info.teamName !== 'string' || typeof info.leagueName !== 'string' || !Number.isSafeInteger(info.season)) throw new Error('Identificação do save inválida.');
  return { info, data: raw.slice(end + 1) };
}

export const saveSlotInfo = (raw: string) => storedSlot(raw)?.info;

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('footbr', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => { database = undefined; throw error; });
  return database;
}

export function readSlot(slot: number): string | null {
  if (typeof window !== 'undefined' && window.footbrDesktop) return window.footbrDesktop.readSave(slot);
  return typeof localStorage === 'undefined' ? null : localStorage.getItem(saveKey(slot));
}

export function readSlotData(slot: number, raw: string): string | Promise<string> {
  const record = storedSlot(raw);
  if (!record || record.data) return record ? record.data : raw;
  return (pendingChanges.get(slot)?.catch(() => {}) ?? Promise.resolve()).then(openDatabase).then((db) => new Promise<string>((resolve, reject) => {
    const request = db.transaction(storeName).objectStore(storeName).get(slot);
    request.onsuccess = () => typeof request.result === 'string' ? resolve(request.result) : reject(new Error('Dados do save não encontrados.'));
    request.onerror = () => reject(request.error);
  }));
}

function queueSlotChange(slot: number, change: () => void | Promise<void>): Promise<void> {
  const pending = (pendingChanges.get(slot)?.catch(() => {}) ?? Promise.resolve()).then(change).finally(() => {
    if (pendingChanges.get(slot) === pending) pendingChanges.delete(slot);
  });
  pendingChanges.set(slot, pending);
  return pending;
}

function setSlotRecord(key: string, record: string | null): void {
  if (record === null) localStorage.removeItem(key);
  else localStorage.setItem(key, record);
  if (localStorage.getItem(key) !== record) throw new Error('Não foi possível confirmar a alteração do slot.');
}

export function writeSlot(slot: number, data: string, info?: SaveSlotInfo): void | Promise<void> {
  if (typeof window !== 'undefined' && window.footbrDesktop) {
    window.footbrDesktop.writeSave(slot, data);
    if (window.footbrDesktop.readSave(slot) !== data) throw new Error('Não foi possível confirmar o arquivo gravado.');
    return;
  }
  if (typeof localStorage === 'undefined') throw new Error('Armazenamento local indisponível.');
  const key = saveKey(slot);
  const metadata = info ? slotPrefix + JSON.stringify(info) + '\n' : '';
  const previous = pendingChanges.get(slot);
  const external = info && typeof indexedDB !== 'undefined';
  if (!external && previous) return queueSlotChange(slot, () => setSlotRecord(key, metadata + data));
  if (!external || !previous && data.length <= 950_000) {
    try {
      setSlotRecord(key, metadata + data);
      return;
    }
    catch (error) { if (!external || !(error instanceof DOMException) || error.name !== 'QuotaExceededError') throw error; }
  }
  return queueSlotChange(slot, () => changeDatabaseSlot(slot, data, metadata));
}

export function deleteSlot(slot: number): void | Promise<void> {
  if (![0, 1, 2, 3].includes(slot)) throw new Error('Slot inválido.');
  if (typeof window !== 'undefined' && window.footbrDesktop) {
    window.footbrDesktop.deleteSave(slot);
    if (window.footbrDesktop.readSave(slot) !== null) throw new Error('Não foi possível confirmar a exclusão do arquivo.');
    return;
  }
  if (typeof localStorage === 'undefined') throw new Error('Armazenamento local indisponível.');
  if (typeof indexedDB === 'undefined') {
    setSlotRecord(saveKey(slot), null);
    return;
  }
  return queueSlotChange(slot, () => changeDatabaseSlot(slot, null, null));
}

function changeDatabaseSlot(slot: number, data: string | null, metadata: string | null): Promise<void> {
  const key = saveKey(slot);
  return openDatabase().then((db) => new Promise<void>((resolve, reject) => {
    const previousMetadata = localStorage.getItem(key);
    const transaction = db.transaction(storeName, 'readwrite');
    const store = transaction.objectStore(storeName);
    if (data === null) store.delete(slot);
    else store.put(data, slot);
    const verification = store.get(slot);
    let metadataWritten = false;
    let failure: unknown;
    verification.onsuccess = () => {
      try {
        if (verification.result !== (data ?? undefined)) throw new Error('Não foi possível confirmar a alteração do slot.');
        metadataWritten = true;
        setSlotRecord(key, metadata);
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => {
      try {
        if (metadataWritten && localStorage.getItem(key) === metadata) setSlotRecord(key, previousMetadata);
      } catch (error) {
        failure ??= error;
      }
      reject(failure ?? transaction.error ?? new Error('Alteração do slot interrompida.'));
    };
  }));
}
