import { useEffect, useCallback, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import Toolbar from './components/Toolbar';
import NodePalette from './components/NodePalette';
import Canvas from './components/Canvas';
import PropertiesPanel from './components/PropertiesPanel';
import StatusBar from './components/StatusBar';
import PreviewPanel from './components/PreviewPanel';
import LandingPage from './components/LandingPage';
import BackendConsole from './components/BackendConsole';
import { useWorkflowStore } from './store/workflowStore';
import { createNewProject, getRecentProjects, createProject } from './store/projectsStore';
import { validateWorkflowSchema } from './utils/workflowSchema';
import { comfyui } from './services/comfyuiApi';

// ─── App ───────────────────────────────────────────────────────────────────────

export default function App() {
  const currentPage = useWorkflowStore((s) => s.currentPage);
  const openProject = useWorkflowStore((s) => s.openProject);
  const setIsConnected = useWorkflowStore((s) => s.setIsConnected);
  const selectedNodeId = useWorkflowStore((s) => s.selectedNodeId);
  const [showConsole, setShowConsole] = useState(false);

  // Toggle backend console with Ctrl+`
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === '`') {
        e.preventDefault();
        setShowConsole(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // On mount: migrate legacy workflow, attempt ComfyUI connection
  useEffect(() => {
    // Migrate legacy workflow (pre-projects) into a named project on first visit
    const legacyRaw = localStorage.getItem('mvs-workflow');
    const hasProjects = getRecentProjects().length > 0;
    if (legacyRaw && !hasProjects) {
      try {
        const validation = validateWorkflowSchema(legacyRaw);
        if (validation.valid) {
          const parsed = JSON.parse(legacyRaw);
          const name = parsed.workflowName || 'Imported Workflow';
          createProject(name, legacyRaw);
          console.log('[App] Legacy workflow migrated to project');
        }
      } catch { /* ignore migration errors */ }
    }

    // ComfyUI connection
    comfyui.connect();

    const onConnection = (data: { connected: boolean }) => {
      setIsConnected(data.connected);
    };

    comfyui.on('connection', onConnection);

    // Also do an initial health check
    comfyui.checkHealth().then((ok) => setIsConnected(ok)).catch(() => setIsConnected(false));

    return () => {
      comfyui.off('connection', onConnection);
    };
  }, [setIsConnected]);

  const setProjectDir = useWorkflowStore((s) => s.setProjectDir);

  const handleOpenProject = useCallback(
    (projectId: string, dirHandle?: FileSystemDirectoryHandle) => {
      if (dirHandle) {
        setProjectDir(dirHandle);
      }
      openProject(projectId);
    },
    [openProject, setProjectDir],
  );

  const handleCreateProject = useCallback(
    (name: string): string => {
      const meta = createNewProject(name);
      return meta.id;
    },
    [],
  );

  // ── Landing page ─────────────────────────────────────────────────────
  if (currentPage === 'landing') {
    return (
      <LandingPage
        onOpenProject={handleOpenProject}
        onCreateProject={handleCreateProject}
      />
    );
  }

  // ── Editor ────────────────────────────────────────────────────────────
  return (
    <div className="w-screen h-screen flex flex-col overflow-hidden bg-app-bg">
      {/* ── Top bar ──────────────────────────────────────────────── */}
      <Toolbar onToggleConsole={() => setShowConsole(!showConsole)} showConsole={showConsole} />

      {/* ── Main workspace ───────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Node Palette */}
        <NodePalette />

        {/* Center: Canvas */}
        <ReactFlowProvider>
          <Canvas />
        </ReactFlowProvider>

        {/* Right: Properties Panel (shown only when a node is selected) */}
        {selectedNodeId && <PropertiesPanel />}
      </div>

      {/* ── Preview Panel ───────────────────────────────────────── */}
      <PreviewPanel />

      {/* ── Backend Console ─────────────────────────────────────── */}
      {showConsole && <BackendConsole onClose={() => setShowConsole(false)} />}

      {/* ── Bottom bar ───────────────────────────────────────────── */}
      <StatusBar />
    </div>
  );
}