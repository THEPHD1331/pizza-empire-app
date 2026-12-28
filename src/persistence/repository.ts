import { migrateRecord, type SaveRecord } from './record'

const database = 'pizza-empire-local'
const storeName = 'slots'
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('Local storage is unavailable.')); return }
    const request = indexedDB.open(database, 1)
    request.onupgradeneeded = () => { request.result.createObjectStore(storeName) }
    request.onsuccess = () => { const db = request.result; db.onversionchange = () => db.close(); resolve(db) }
    request.onerror = () => reject(request.error ?? new Error('Could not open local saves.'))
    request.onblocked = () => reject(new Error('Local saves are open in another tab.'))
  })
}
function transaction<T>(db: IDBDatabase, mode: IDBTransactionMode,
  work: (store: IDBObjectStore, done: (value: T) => void, fail: (error: Error) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode)
    let result: T, failure: Error | undefined
    tx.oncomplete = () => failure ? reject(failure) : resolve(result)
    tx.onerror = () => reject(failure ?? tx.error ?? new Error('Local save failed.'))
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('Local save was interrupted.'))
    const fail = (error: Error) => { failure = error; tx.abort() }
    try { work(tx.objectStore(storeName), (v) => { result = v }, fail) }
    catch (error) { fail(error instanceof Error ? error : new Error('Local save failed.')) }
  })
}
function revision(raw: unknown) {
  const n = raw && typeof raw === 'object' ? (raw as { revision?: unknown }).revision : 0
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : 0
}
export const localSaves = {
  async load(): Promise<{ record: SaveRecord | null; revision: number; recovered: boolean; invalid: boolean }> {
    const db = await openDatabase()
    try {
      return await transaction(db, 'readonly', (store, done) => {
        const current = store.get('current'), backup = store.get('backup')
        backup.onsuccess = () => {
          const good = migrateRecord(current.result), previous = migrateRecord(backup.result)
          done({ record: good ?? previous, revision: revision(current.result), recovered: !good && !!previous,
            invalid: !!current.result && !good && !previous })
        }
      })
    } finally { db.close() }
  },
  async save(record: SaveRecord, expected: number): Promise<number> {
    if (!migrateRecord(record)) throw new Error('The game state could not be validated for saving.')
    const db = await openDatabase()
    try {
      return await transaction(db, 'readwrite', (store, done, fail) => {
        const current = store.get('current')
        current.onsuccess = () => {
          if (revision(current.result) !== expected) { fail(new Error('Another tab changed this save. Load it before saving.')); return }
          const next = expected + 1
          if (!Number.isSafeInteger(next)) { fail(new Error('Save revision limit reached.')); return }
          if (migrateRecord(current.result)) store.put(current.result, 'backup')
          store.put({ ...record, revision: next }, 'current')
          done(next)
        }
      })
    } finally { db.close() }
  },
}
