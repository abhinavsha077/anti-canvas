import type { Project } from "./types";

const DB = "atelier";
const STORE = "projects";
const INDEX_KEY = "atelier:project-index";

// In-memory fallback if IndexedDB is blocked, unavailable, or in private browsing
const memoryStore = new Map<string, Project>();

/** The browser has no usable IndexedDB (private mode, blocked site data). Memory is all there is. */
class StorageUnavailable extends Error {}

let dbPromise: Promise<IDBDatabase> | null = null;

/** One shared connection. A slow or blocked open rejects with a plain Error, which callers must not read as "empty". */
function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new StorageUnavailable("IndexedDB unavailable"));
    const timer = setTimeout(() => reject(new Error("Browser storage is not responding")), 6000);
    const done = (fn: () => void) => {
      clearTimeout(timer);
      fn();
    };
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB, 1);
    } catch (err) {
      return done(() => reject(new StorageUnavailable(String(err))));
    }
    req.onblocked = () => done(() => reject(new Error("Browser storage is blocked by another tab")));
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => {
      const drop = () => {
        dbPromise = null;
      };
      req.result.onclose = drop;
      req.result.onversionchange = () => {
        req.result.close();
        drop();
      };
      done(() => resolve(req.result));
    };
    req.onerror = () => done(() => reject(new StorageUnavailable(req.error?.message ?? "IndexedDB open error")));
  }).catch((err) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

export async function saveProject(project: Project): Promise<void> {
  memoryStore.set(project.id, project);

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(project, project.id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    // Non-fatal, memoryStore holds it
    console.warn("IndexedDB save failed, saved to memory fallback:", err);
  }

  try {
    const index = listProjectMeta().filter((p) => p.id !== project.id);
    index.unshift({ id: project.id, name: project.name, updatedAt: project.updatedAt });
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(INDEX_KEY, JSON.stringify(index.slice(0, 50)));
    }
  } catch {
    // Ignore storage quota errors
  }
}

/** null means "no such project". Throws when storage failed and the answer is unknown. */
export async function loadProject(id: string): Promise<Project | null> {
  if (memoryStore.has(id)) {
    return memoryStore.get(id)!;
  }

  try {
    const db = await openDb();
    const result = await new Promise<Project | null>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve((req.result as Project) ?? null);
      req.onerror = () => reject(req.error);
    });
    if (result) {
      memoryStore.set(id, result);
    }
    return result;
  } catch (err) {
    if (err instanceof StorageUnavailable) return null;
    throw err; // the project may exist: never report it as missing
  }
}

export async function deleteProject(id: string): Promise<void> {
  memoryStore.delete(id);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal
  }

  try {
    const index = listProjectMeta().filter((p) => p.id !== id);
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(INDEX_KEY, JSON.stringify(index));
    }
  } catch {
    // Non-fatal
  }
}

export function listProjectMeta(): { id: string; name: string; updatedAt: number }[] {
  try {
    if (typeof localStorage !== "undefined") {
      const index: unknown = JSON.parse(localStorage.getItem(INDEX_KEY) || "[]");
      return Array.isArray(index) ? index : [];
    }
    return [];
  } catch {
    return [];
  }
}
