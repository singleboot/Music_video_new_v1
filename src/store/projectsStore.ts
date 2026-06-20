import { v4 as uuidv4 } from 'uuid';
import type { ProjectFileData, ProjectFolderInfo } from '../types';
import {
  storeFolderHandle,
  getFolderHandle,
  removeFolderHandle,
  requestHandlePermission,
} from '../utils/folderHandleDB';

// ─── Types ────────────────────────────────────────────────────────────────

export interface ProjectMeta {
  id: string;
  name: string;
  createdAt: string;
  lastModifiedAt: string;
  nodeCount: number;
  edgeCount: number;
}

// ─── Constants ────────────────────────────────────────────────────────────

const PROJECT_FOLDER_HANDLES_KEY = 'mvs-folder-handles';
const PROJECT_FILE_NAME = 'project.json';

// ─── IndexedDB helpers for persisting directory handles ───────────────────

function getFolderHandles(): Record<string, FileSystemDirectoryHandle> {
  return (window as any).__mvsFolderHandles || {};
}

function setFolderHandles(handles: Record<string, FileSystemDirectoryHandle>): void {
  (window as any).__mvsFolderHandles = handles;
}

/** Persist handle IDs to localStorage (the actual handles are kept in memory). */
function saveHandleIndex(ids: string[]): void {
  try {
    localStorage.setItem(PROJECT_FOLDER_HANDLES_KEY, JSON.stringify(ids));
  } catch { /* best-effort */ }
}

function loadHandleIndex(): string[] {
  try {
    const raw = localStorage.getItem(PROJECT_FOLDER_HANDLES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

// ─── Project folder helpers ──────────────────────────────────────────────

async function ensureSubfolder(
  root: FileSystemDirectoryHandle,
  name: string,
): Promise<FileSystemDirectoryHandle> {
  return root.getDirectoryHandle(name, { create: true });
}

export async function readProjectFile(
  dir: FileSystemDirectoryHandle,
): Promise<ProjectFileData | null> {
  try {
    const fileHandle = await dir.getFileHandle(PROJECT_FILE_NAME);
    const file = await fileHandle.getFile();
    const text = await file.text();
    return JSON.parse(text) as ProjectFileData;
  } catch {
    return null;
  }
}

async function writeProjectFile(
  dir: FileSystemDirectoryHandle,
  data: ProjectFileData,
): Promise<void> {
  const fileHandle = await dir.getFileHandle(PROJECT_FILE_NAME, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(JSON.stringify(data, null, 2));
  await writable.close();
}

async function deleteProjectFolder(
  dir: FileSystemDirectoryHandle,
): Promise<void> {
  // Remove all known subfolders recursively
  for (const sub of ['audio', 'images', 'videos', 'prompts', 'lyrics']) {
    try {
      await dir.removeEntry(sub, { recursive: true });
    } catch { /* best-effort */ }
  }
  try {
    await dir.removeEntry(PROJECT_FILE_NAME);
  } catch { /* best-effort */ }
}

// ─── Asset helpers ────────────────────────────────────────────────────────

/** Save a Blob (audio/image/video) to the project's subfolder. Returns the relative path. */
export async function saveAssetToProject(
  projectDir: FileSystemDirectoryHandle,
  subfolder: string,
  fileName: string,
  blob: Blob,
): Promise<string> {
  const folder = await ensureSubfolder(projectDir, subfolder);
  const fileHandle = await folder.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
  return `${subfolder}/${fileName}`;
}

/** Read an asset from the project folder by its relative path. Returns a Blob URL. */
export async function getAssetUrl(
  projectDir: FileSystemDirectoryHandle,
  relativePath: string,
): Promise<string> {
  const parts = relativePath.split('/');
  let dir: FileSystemDirectoryHandle = projectDir;
  for (let i = 0; i < parts.length - 1; i++) {
    dir = await dir.getDirectoryHandle(parts[i]);
  }
  const fileName = parts[parts.length - 1];
  const fileHandle = await dir.getFileHandle(fileName);
  const file = await fileHandle.getFile();
  return URL.createObjectURL(file);
}

/** List all files in a project subfolder. */
export async function listProjectAssets(
  projectDir: FileSystemDirectoryHandle,
  subfolder: string,
): Promise<string[]> {
  try {
    const folder = await projectDir.getDirectoryHandle(subfolder);
    const names: string[] = [];
    // TypeScript DOM types don't include entries() on FileSystemDirectoryHandle
    for await (const [name] of (folder as any).entries()) {
      names.push(name);
    }
    return names.sort();
  } catch {
    return [];
  }
}

// ─── Public API ───────────────────────────────────────────────────────────

/** Get recently opened projects (from localStorage index). */
export function getRecentProjects(): ProjectMeta[] {
  try {
    const raw = localStorage.getItem('mvs-projects-index');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

/** Open the native folder picker and create a new project folder. */
export async function createProjectWithFolder(
  name: string,
): Promise<{ meta: ProjectMeta; dir: FileSystemDirectoryHandle } | null> {
  try {
    // Show native folder picker — user picks where the project goes
    const rootHandle = await (window as any).showDirectoryPicker();
    const now = new Date().toISOString();
    const projectId = uuidv4();

    // Create subfolder structure
    await ensureSubfolder(rootHandle, 'audio');
    await ensureSubfolder(rootHandle, 'images');
    await ensureSubfolder(rootHandle, 'videos');
    await ensureSubfolder(rootHandle, 'prompts');
    await ensureSubfolder(rootHandle, 'lyrics');

    // Write project.json
    const projectData: ProjectFileData = {
      version: 1,
      id: projectId,
      name,
      createdAt: now,
      lastModifiedAt: now,
      workflowName: name,
      nodes: [],
      edges: [],
      assetIndex: {
        audio: [],
        images: [],
        videos: [],
        prompts: [],
        lyrics: [],
      },
    };
    await writeProjectFile(rootHandle, projectData);

    // Save handle in memory + IndexedDB (persists across sessions)
    const handles = getFolderHandles();
    handles[projectId] = rootHandle;
    setFolderHandles(handles);
    storeFolderHandle(projectId, rootHandle); // Persist in IndexedDB
    const index = loadHandleIndex();
    if (!index.includes(projectId)) index.push(projectId);
    saveHandleIndex(index);

    // Add to recent projects index
    const meta: ProjectMeta = {
      id: projectId,
      name,
      createdAt: now,
      lastModifiedAt: now,
      nodeCount: 0,
      edgeCount: 0,
    };
    const recent = getRecentProjects();
    recent.unshift(meta);
    localStorage.setItem('mvs-projects-index', JSON.stringify(recent.slice(0, 12)));

    return { meta, dir: rootHandle };
  } catch (err: any) {
    if (err?.name === 'AbortError' || err?.message?.includes('abort')) {
      // User cancelled the folder picker
      return null;
    }
    console.error('[ProjectsStore] Failed to create project:', err);
    return null;
  }
}

/** Open an existing project by picking its folder. */
export async function openProjectFolder(
  projectId?: string,
): Promise<{ meta: ProjectMeta | null; dir: FileSystemDirectoryHandle | null }> {
  // Step 1: Try in-memory handles first
  if (projectId) {
    const handles = getFolderHandles();
    const existing = handles[projectId];
    if (existing) {
      // Try to request permission silently — in Chromium this often
      // returns 'granted' without a prompt if already authorized.
      // 'prompt' means the browser will show a small notification bar
      // and requestPermission will wait for user response.
      const perm = await requestHandlePermission(existing);
      if (perm === 'granted' || perm === 'prompt') {
        const data = await readProjectFile(existing);
        if (data) {
          const meta: ProjectMeta = {
            id: data.id,
            name: data.name,
            createdAt: data.createdAt,
            lastModifiedAt: data.lastModifiedAt,
            nodeCount: data.nodes?.length || 0,
            edgeCount: data.edges?.length || 0,
          };
          return { meta, dir: existing };
        }
      }
      // Permission denied or data missing — remove from memory, fall through
      delete handles[projectId];
      setFolderHandles(handles);
    }
  }

  // Step 2: Try IndexedDB (persists across browser restarts)
  if (projectId) {
    const storedHandle = await getFolderHandle(projectId);
    if (storedHandle) {
      const perm = await requestHandlePermission(storedHandle);
      if (perm === 'granted' || perm === 'prompt') {
        const data = await readProjectFile(storedHandle);
        if (data) {
          // Restore to in-memory for fast subsequent opens
          const handles = getFolderHandles();
          handles[projectId] = storedHandle;
          setFolderHandles(handles);
          const meta: ProjectMeta = {
            id: data.id,
            name: data.name,
            createdAt: data.createdAt,
            lastModifiedAt: data.lastModifiedAt,
            nodeCount: data.nodes?.length || 0,
            edgeCount: data.edges?.length || 0,
          };
          return { meta, dir: storedHandle };
        }
      }
    }
  }

  // Step 3: Fall back to showing the native folder picker
  try {
    const rootHandle = await (window as any).showDirectoryPicker();
    const data = await readProjectFile(rootHandle);
    if (!data) {
      return { meta: null, dir: rootHandle };
    }

    // Store handle in memory + IndexedDB
    const handles = getFolderHandles();
    handles[data.id] = rootHandle;
    setFolderHandles(handles);
    storeFolderHandle(data.id, rootHandle);
    const index = loadHandleIndex();
    if (!index.includes(data.id)) index.push(data.id);
    saveHandleIndex(index);

    const meta: ProjectMeta = {
      id: data.id,
      name: data.name,
      createdAt: data.createdAt,
      lastModifiedAt: data.lastModifiedAt,
      nodeCount: data.nodes?.length || 0,
      edgeCount: data.edges?.length || 0,
    };

    // Update recent projects
    const recent = getRecentProjects().filter(p => p.id !== data.id);
    recent.unshift(meta);
    localStorage.setItem('mvs-projects-index', JSON.stringify(recent.slice(0, 12)));

    return { meta, dir: rootHandle };
  } catch (err: any) {
    if (err?.name === 'AbortError' || err?.message?.includes('abort')) {
      return { meta: null, dir: null };
    }
    console.error('[ProjectsStore] Failed to open project:', err);
    return { meta: null, dir: null };
  }
}

/** Save the full workflow into the project's project.json. */
export async function saveProjectFile(
  dir: FileSystemDirectoryHandle,
  params: {
    id: string;
    name: string;
    workflowName: string;
    nodes: any[];
    edges: any[];
    assetIndex?: Record<string, string[]>;
  },
): Promise<void> {
  const existing = await readProjectFile(dir);
  const now = new Date().toISOString();

  const data: ProjectFileData = {
    version: 1,
    id: params.id,
    name: params.name,
    createdAt: existing?.createdAt || now,
    lastModifiedAt: now,
    workflowName: params.workflowName,
    nodes: params.nodes,
    edges: params.edges,
    assetIndex: params.assetIndex || existing?.assetIndex || {},
  };

  await writeProjectFile(dir, data);

  // Update recent projects index
  const meta: ProjectMeta = {
    id: params.id,
    name: params.name,
    createdAt: data.createdAt,
    lastModifiedAt: now,
    nodeCount: params.nodes.length,
    edgeCount: params.edges.length,
  };
  const recent = getRecentProjects().filter(p => p.id !== params.id);
  recent.unshift(meta);
  localStorage.setItem('mvs-projects-index', JSON.stringify(recent.slice(0, 12)));
}

/** Delete a project and optionally its folder contents. */
export async function deleteProjectFolderAndData(
  projectId: string,
): Promise<void> {
  const handles = getFolderHandles();
  const dir = handles[projectId];
  if (dir) {
    try {
      await deleteProjectFolder(dir);
    } catch { /* best-effort */ }
    delete handles[projectId];
    setFolderHandles(handles);
  }

  // Also clean up from IndexedDB
  removeFolderHandle(projectId);

  const index = loadHandleIndex().filter(id => id !== projectId);
  saveHandleIndex(index);

  const recent = getRecentProjects().filter(p => p.id !== projectId);
  localStorage.setItem('mvs-projects-index', JSON.stringify(recent));
}

/** Legacy: create a project in localStorage (for backward compat). */
export function createProject(
  name: string,
  workflowJson?: string,
): ProjectMeta {
  const now = new Date().toISOString();
  const meta: ProjectMeta = {
    id: uuidv4(),
    name,
    createdAt: now,
    lastModifiedAt: now,
    nodeCount: 0,
    edgeCount: 0,
  };
  const data = workflowJson ?? JSON.stringify({ version: 1, workflowName: name, nodes: [], edges: [] });
  localStorage.setItem('mvs-project-' + meta.id, data);
  const recent = getRecentProjects();
  recent.unshift(meta);
  localStorage.setItem('mvs-projects-index', JSON.stringify(recent.slice(0, 12)));
  return meta;
}

export function saveProject(
  id: string,
  workflowName: string,
  workflowJson: string,
  nodeCount: number,
  edgeCount: number,
): ProjectMeta | null {
  const recent = getRecentProjects();
  const existing = recent.find(p => p.id === id);
  const now = new Date().toISOString();
  const meta: ProjectMeta = {
    id,
    name: workflowName,
    createdAt: existing?.createdAt ?? now,
    lastModifiedAt: now,
    nodeCount,
    edgeCount,
  };
  try {
    localStorage.setItem('mvs-project-' + id, workflowJson);
  } catch { return null; }
  const newIndex = recent.filter(p => p.id !== id);
  newIndex.unshift(meta);
  localStorage.setItem('mvs-projects-index', JSON.stringify(newIndex.slice(0, 12)));
  return meta;
}

export function loadProject(id: string): string | null {
  try { return localStorage.getItem('mvs-project-' + id); } catch { return null; }
}

export function deleteProject(id: string): void {
  localStorage.setItem('mvs-projects-index', JSON.stringify(getRecentProjects().filter(p => p.id !== id)));
  try { localStorage.removeItem('mvs-project-' + id); } catch { /* ignore */ }
}

export function renameProject(id: string, newName: string): void {
  const recent = getRecentProjects();
  const project = recent.find(p => p.id === id);
  if (project) {
    project.name = newName;
    project.lastModifiedAt = new Date().toISOString();
    localStorage.setItem('mvs-projects-index', JSON.stringify(recent));
  }
}

export function createNewProject(name?: string): ProjectMeta {
  return createProject(name ?? 'Untitled Project');
}
