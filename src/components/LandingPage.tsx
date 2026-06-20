import { useState, useEffect, useCallback, useRef } from 'react';
import {
  createProjectWithFolder,
  openProjectFolder,
  getRecentProjects,
  saveProjectFile,
  type ProjectMeta,
} from '../store/projectsStore';

// ─── Types ──────────────────────────────────────────────────────────────────

interface ProjectWithHandle {
  meta: ProjectMeta;
  dir: FileSystemDirectoryHandle;
}

interface LandingPageProps {
  /** Called when a project is opened (folder-based or localStorage) */
  onOpenProject: (projectId: string, dirHandle?: FileSystemDirectoryHandle) => void;
  /** Called when a project is created from localStorage fallback */
  onCreateProject: (name: string) => string;
}

// ─── LandingPage ────────────────────────────────────────────────────────────

export default function LandingPage({ onOpenProject, onCreateProject }: LandingPageProps) {
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [showConfirmDelete, setShowConfirmDelete] = useState<string | null>(null);
  const [recentIndex, setRecentIndex] = useState<ProjectWithHandle[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshProjects = useCallback(() => {
    setProjects(getRecentProjects());
  }, []);

  useEffect(() => {
    refreshProjects();
  }, [refreshProjects]);

  // ── Create new project with folder picker ──────────────────────────────
  const handleCreateWithFolder = useCallback(async () => {
    const name = newProjectName.trim() || 'Untitled Project';
    const result = await createProjectWithFolder(name);
    if (!result) return; // user cancelled

    setShowCreateModal(false);
    setNewProjectName('');
    refreshProjects();
    onOpenProject(result.meta.id, result.dir);
  }, [newProjectName, onOpenProject, refreshProjects]);

  // ── Open existing project with folder picker ───────────────────────────
  const handleOpenExistingFolder = useCallback(async () => {
    const result = await openProjectFolder();
    if (!result.dir) return; // user cancelled

    if (result.meta) {
      refreshProjects();
      onOpenProject(result.meta.id, result.dir);
    } else {
      // Folder exists but no valid project.json — can't open
      alert('This folder does not contain a valid Music Video Studio project.');
    }
  }, [onOpenProject, refreshProjects]);

  // ── Open a project from the recent list ────────────────────────────────
  const handleOpenRecent = useCallback(async (projectId: string) => {
    const result = await openProjectFolder(projectId);
    if (result.dir && result.meta) {
      onOpenProject(result.meta.id, result.dir);
    } else {
      // Handle not found or folder missing project.json —
      // silently open the folder picker (no alert)
      await handleOpenExistingFolder();
    }
  }, [onOpenProject, handleOpenExistingFolder]);

  // ── Import a workflow JSON file ────────────────────────────────────────
  const handleImport = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // First, create a project folder
    const result = await createProjectWithFolder(file.name.replace(/\.json$/, '') || 'Imported Workflow');
    if (!result) {
      // User cancelled folder picker
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const content = evt.target?.result as string;
      try {
        const parsed = JSON.parse(content);
        // Save the imported workflow into the new project folder
        await saveProjectFile(result.dir, {
          id: result.meta.id,
          name: result.meta.name,
          workflowName: parsed.workflowName || result.meta.name,
          nodes: parsed.nodes || [],
          edges: parsed.edges || [],
        });
        refreshProjects();
        onOpenProject(result.meta.id, result.dir);
      } catch {
        alert('Invalid workflow file. Please select a valid .json workflow.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }, [onCreateProject, onOpenProject, refreshProjects]);

  // ── Delete project ────────────────────────────────────────────────────
  const handleDelete = useCallback((id: string) => {
    // For localStorage projects, delete the stored data
    localStorage.removeItem(`mvs-project-${id}`);
    const recent = getRecentProjects().filter(p => p.id !== id);
    localStorage.setItem('mvs-projects-index', JSON.stringify(recent));
    setShowConfirmDelete(null);
    refreshProjects();
  }, [refreshProjects]);

  // ── Render ──────────────────────────────────────────────────────────────

  return (
    <div className="w-screen h-screen flex flex-col bg-[#0D0D0D] overflow-hidden">
      {/* ── Hidden file input for import ──────────────────────── */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={handleImport}
      />

      {/* ── Header ────────────────────────────────────────────── */}
      <header className="h-16 flex items-center px-8 border-b border-white/5">
        <div className="flex items-center gap-3">
          <span className="text-2xl">🎬</span>
          <div>
            <h1 className="text-lg font-bold text-white tracking-wide">
              Music Video Studio
            </h1>
            <p className="text-[10px] text-white/30 font-mono">
              Self-Contained Project Studio
            </p>
          </div>
        </div>
      </header>

      {/* ── Body ───────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col overflow-hidden px-8 py-6">
        {/* Action buttons */}
        <div className="flex items-center gap-3 mb-8 flex-wrap">
          {/* New Project (folder picker) */}
          <button
            onClick={() => {
              setNewProjectName('');
              setShowCreateModal(true);
            }}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl
                       bg-accent-cyan/15 border border-accent-cyan/30
                       text-accent-cyan text-sm font-semibold
                       hover:bg-accent-cyan/25 hover:border-accent-cyan/50
                       hover:shadow-lg hover:shadow-accent-cyan/10
                       active:scale-[0.97] transition-all duration-200"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            New Project
          </button>

          {/* Open Existing Folder */}
          <button
            onClick={handleOpenExistingFolder}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl
                       bg-surface/40 border border-surface-border/40
                       text-white/70 text-sm font-medium
                       hover:bg-surface/60 hover:border-surface-border/60
                       active:scale-[0.97] transition-all duration-200"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 19a2 2 0 01-2-2V7a2 2 0 012-2h4l3 3h7a2 2 0 012 2v7a2 2 0 01-2 2H5z" />
            </svg>
            Open Folder
          </button>

          {/* Import Workflow */}
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl
                       bg-surface/40 border border-surface-border/40
                       text-white/70 text-sm font-medium
                       hover:bg-surface/60 hover:border-surface-border/60
                       active:scale-[0.97] transition-all duration-200"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
            </svg>
            Import JSON
          </button>
        </div>

        {/* Recent projects */}
        <div className="flex-1 overflow-y-auto min-h-0">
          <h2 className="text-[11px] font-semibold uppercase tracking-widest text-white/30 mb-4">
            Recent Projects
          </h2>

          {projects.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 text-center">
              <div className="text-5xl mb-4 opacity-10">🎬</div>
              <p className="text-white/20 text-sm font-mono">
                No projects yet. Create one to get started.
              </p>
              <p className="text-white/10 text-xs font-mono mt-2">
                Projects are stored in a folder you choose — all assets stay inside.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {projects.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  onOpen={() => handleOpenRecent(project.id)}
                  onDelete={() => setShowConfirmDelete(project.id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Footer ──────────────────────────────────────────────── */}
      <footer className="h-10 flex items-center px-8 border-t border-white/5">
        <span className="text-[10px] text-white/15 font-mono">
          {projects.length} project{projects.length !== 1 ? 's' : ''}
        </span>
        <span className="text-[10px] text-white/10 font-mono ml-3">
          · Projects are fully self-contained in your chosen folders
        </span>
      </footer>

      {/* ── Create Modal ──────────────────────────────────────────── */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
             onClick={() => setShowCreateModal(false)}>
          <div className="bg-[#1B1B1F] border border-white/10 rounded-2xl p-6 w-96 shadow-2xl"
               onClick={(e) => e.stopPropagation()}>
            <h3 className="text-white/90 text-sm font-semibold mb-4">New Project</h3>
            <p className="text-white/30 text-xs mb-4">
              You'll pick a folder location next. All project files (workflow, audio, images, videos, lyrics) will be stored there.
            </p>
            <input
              type="text"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              placeholder="Project name..."
              className="w-full bg-surface/60 border border-surface-border rounded-lg px-3 py-2
                         text-sm text-white/80 placeholder-white/25 outline-none
                         focus:border-accent-cyan/50 focus:ring-1 focus:ring-accent-cyan/20
                         transition-all duration-200 mb-4"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreateWithFolder();
                if (e.key === 'Escape') setShowCreateModal(false);
              }}
            />
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-1.5 rounded-lg text-xs text-white/50 hover:text-white/80 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateWithFolder}
                className="px-4 py-1.5 rounded-lg bg-accent-cyan/20 border border-accent-cyan/30
                           text-accent-cyan text-xs font-semibold hover:bg-accent-cyan/30 transition-all"
              >
                Choose Folder
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete Confirmation Modal ──────────────────────────────── */}
      {showConfirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
             onClick={() => setShowConfirmDelete(null)}>
          <div className="bg-[#1B1B1F] border border-white/10 rounded-2xl p-6 w-80 shadow-2xl"
               onClick={(e) => e.stopPropagation()}>
            <h3 className="text-white/90 text-sm font-semibold mb-2">Remove from Recent?</h3>
            <p className="text-white/40 text-xs mb-4">
              This removes the project from your recent list. The project files on disk will not be affected.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowConfirmDelete(null)}
                className="px-4 py-1.5 rounded-lg text-xs text-white/50 hover:text-white/80 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(showConfirmDelete)}
                className="px-4 py-1.5 rounded-lg bg-red-500/20 border border-red-500/30
                           text-red-400 text-xs font-semibold hover:bg-red-500/30 transition-all"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── ProjectCard ─────────────────────────────────────────────────────────────

function ProjectCard({
  project,
  onOpen,
  onDelete,
}: {
  project: ProjectMeta;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const lastModified = new Date(project.lastModifiedAt);
  const isToday = new Date().toDateString() === lastModified.toDateString();
  const timeStr = isToday
    ? lastModified.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : lastModified.toLocaleDateString([], { month: 'short', day: 'numeric' });

  return (
    <div
      onClick={onOpen}
      className="group relative bg-[#1B1B1F] border border-white/5 rounded-xl p-4
                 cursor-pointer transition-all duration-200
                 hover:border-accent-cyan/25 hover:bg-[#202028] hover:shadow-lg hover:shadow-black/30
                 active:scale-[0.98]"
    >
      {/* Project icon */}
      <div className="w-10 h-10 rounded-lg bg-accent-cyan/10 flex items-center justify-center mb-3
                      group-hover:bg-accent-cyan/20 transition-colors">
        <span className="text-lg">📁</span>
      </div>

      {/* Name */}
      <h3 className="text-sm font-semibold text-white/80 truncate mb-1 group-hover:text-white transition-colors">
        {project.name}
      </h3>

      {/* Stats */}
      <div className="flex items-center gap-3 text-[10px] text-white/30 font-mono">
        <span>{project.nodeCount} nodes</span>
        <span>·</span>
        <span>{project.edgeCount} edges</span>
      </div>

      {/* Timestamp */}
      <div className="mt-2 text-[9px] text-white/20 font-mono">
        {timeStr}
      </div>

      {/* Remove button (hidden until hover) */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        className="absolute top-2 right-2 w-6 h-6 rounded-full bg-red-500/0
                   flex items-center justify-center opacity-0 group-hover:opacity-100
                   hover:bg-red-500/20 transition-all duration-200"
        title="Remove from recent"
      >
        <svg className="w-3 h-3 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
        </svg>
      </button>
    </div>
  );
}
