import { parseProject, type Project } from "../shared/project";
function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("winglab", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("projects");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function loadProject() {
  const db = await database();
  try {
    return await new Promise<Project | null>((resolve, reject) => {
      const req = db
        .transaction("projects")
        .objectStore("projects")
        .get("current");
      req.onsuccess = () => {
        try {
          resolve(req.result ? parseProject(req.result) : null);
        } catch (e) {
          reject(e);
        }
      };
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}
let writes = Promise.resolve();
export function saveProject(project: Project) {
  writes = writes.catch(() => {}).then(() => persistProject(project));
  return writes;
}
async function persistProject(project: Project) {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("projects", "readwrite");
      tx.objectStore("projects").put(project, "current");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
