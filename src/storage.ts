export type PageDocument = {
  id: string
  title: string
  content: Record<string, any>
  createdAt: number
  updatedAt: number
}

export type DocumentStore = {
  list(): Promise<PageDocument[]>
  save(doc: PageDocument): Promise<void>
  remove(id: string): Promise<void>
  history(id: string): Promise<PageDocument[]>
  checkpoint(doc: PageDocument): Promise<void>
}

const historyLimit = 25
let connection: Promise<IDBDatabase> | undefined

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('gt.page', 1)
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore('documents', { keyPath: 'id' })
      db.createObjectStore('versions', { keyPath: ['id', 'updatedAt'] })
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      db.onclose = db.onversionchange = () => {
        connection = undefined
        db.close()
      }
      resolve(db)
    }
  })
}

// A successful request can still be rolled back. Report success only on commit.
async function run<T>(
  stores: string[],
  mode: IDBTransactionMode,
  operation: (tx: IDBTransaction) => IDBRequest<T>,
): Promise<T> {
  try {
    connection ??= openDatabase().catch((error) => {
      connection = undefined
      throw error
    })
    const db = await connection
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode)
      tx.onabort = () => reject(tx.error)
      const request = operation(tx)
      tx.oncomplete = () => resolve(request.result)
    })
  } catch (cause) {
    const full = cause instanceof DOMException && cause.name === 'QuotaExceededError'
    throw new Error(
      full
        ? 'Browser storage is full. Free up space and try again.'
        : 'Could not access local documents. Check that site storage is enabled and try again.',
      { cause },
    )
  }
}

function versionsFor(id: string) {
  return IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])
}

export const localDocuments: DocumentStore = {
  async list() {
    const docs = await run<PageDocument[]>(['documents'], 'readonly', (tx) =>
      tx.objectStore('documents').getAll(),
    )
    return docs.sort((a, b) => b.updatedAt - a.updatedAt)
  },
  async save(doc) {
    await run(['documents'], 'readwrite', (tx) => tx.objectStore('documents').put(doc))
  },
  async remove(id) {
    await run(['documents', 'versions'], 'readwrite', (tx) => {
      tx.objectStore('versions').delete(versionsFor(id))
      return tx.objectStore('documents').delete(id)
    })
  },
  async history(id) {
    const versions = await run<PageDocument[]>(['versions'], 'readonly', (tx) =>
      tx.objectStore('versions').getAll(versionsFor(id)),
    )
    return versions.reverse()
  },
  async checkpoint(doc) {
    // Allocate timestamps and prune in one transaction, even across browser tabs.
    await run(['versions'], 'readwrite', (tx) => {
      const versions = tx.objectStore('versions')
      const keys = versions.getAllKeys(versionsFor(doc.id))
      keys.onsuccess = () => {
        const previous = keys.result.at(-1) as [string, number] | undefined
        const updatedAt = Math.max(Date.now(), (previous?.[1] ?? 0) + 1)
        versions.add({ ...doc, updatedAt })
        const overflow = Math.max(0, keys.result.length + 1 - historyLimit)
        for (const key of keys.result.slice(0, overflow)) versions.delete(key)
      }
      return keys
    })
  },
}
