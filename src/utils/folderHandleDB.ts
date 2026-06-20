/**
 * IndexedDB helper for persisting FileSystemDirectoryHandle objects.
 *
 * FileSystemDirectoryHandle is a native browser object that CAN be stored
 * in IndexedDB and retrieved across browser sessions. When retrieved, call
 * `handle.requestPermission({ mode: 'readwrite' })` to re-grant access
 * without showing the full directory picker again.
 *
 * This completely eliminates the "pick a folder" prompt on every app restart.
 */

const DB_NAME = 'mvs-folder-handles';
const DB_VERSION = 1;
const STORE_NAME = 'handles';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Store a directory handle keyed by project ID. */
export async function storeFolderHandle(
  projectId: string,
  handle: FileSystemDirectoryHandle,
): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(handle, projectId);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('[FolderHandleDB] Failed to store handle:', err);
  }
}

/** Retrieve a directory handle by project ID. Returns null if not found. */
export async function getFolderHandle(
  projectId: string,
): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.get(projectId);
    const result = await new Promise<FileSystemDirectoryHandle | undefined>(
      (resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      },
    );
    db.close();
    return result ?? null;
  } catch (err) {
    console.warn('[FolderHandleDB] Failed to retrieve handle:', err);
    return null;
  }
}

/** Remove a stored directory handle. */
export async function removeFolderHandle(projectId: string): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.delete(projectId);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('[FolderHandleDB] Failed to remove handle:', err);
  }
}

/** List all stored project IDs. */
export async function listStoredProjectIds(): Promise<string[]> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.getAllKeys();
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return keys.map((k) => String(k));
  } catch (err) {
    console.warn('[FolderHandleDB] Failed to list handles:', err);
    return [];
  }
}

/**
 * Re-request permission for a stored handle.
 * In most Chromium-based browsers, this returns 'granted' without showing
 * a prompt, as long as the handle was already granted in a previous session.
 *
 * Uses `(handle as any)` because TypeScript's DOM types may not include
 * `requestPermission` on `FileSystemDirectoryHandle` in older TS versions.
 */
export async function requestHandlePermission(
  handle: FileSystemDirectoryHandle,
): Promise<PermissionState> {
  try {
    // Modern API: requestPermission is async
    const state = await (handle as any).requestPermission({ mode: 'readwrite' });
    return state ?? 'granted';
  } catch {
    return 'denied' as PermissionState;
  }
}
