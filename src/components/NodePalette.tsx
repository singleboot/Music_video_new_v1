import { useState, useMemo, useCallback } from 'react';
import {
  type NodeCategory,
  type NodeRegistration,
  CATEGORY_ICONS,
  CATEGORY_COLORS,
} from '../types';
import { getRegistrationsByCategory } from '../nodes/registry';
import { WORKFLOW_TEMPLATES, type WorkflowTemplate } from '../nodes/templates';

// ─── NodePalette ───────────────────────────────────────────────────────────────

export default function NodePalette() {
  const [search, setSearch] = useState('');

  const categoryMap = useMemo(() => getRegistrationsByCategory(), []);

  // Initialize all categories as expanded using a lazy initializer (runs once)
  const [expandedCategories, setExpandedCategories] = useState<Set<NodeCategory>>(
    () => {
      const all = new Set<NodeCategory>();
      const map = getRegistrationsByCategory();
      map.forEach((_v, k) => all.add(k));
      return all;
    },
  );

  const [workflowsExpanded, setWorkflowsExpanded] = useState(true);

  const filteredMap = useMemo(() => {
    if (!search.trim()) return categoryMap;
    const q = search.toLowerCase();
    const filtered = new Map<NodeCategory, NodeRegistration[]>();
    categoryMap.forEach((regs, cat) => {
      const matches = regs.filter(
        (r) =>
          r.label.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q),
      );
      if (matches.length > 0) filtered.set(cat, matches);
    });
    return filtered;
  }, [search, categoryMap]);

  const filteredTemplates = useMemo(() => {
    if (!search.trim()) return WORKFLOW_TEMPLATES;
    const q = search.toLowerCase();
    return WORKFLOW_TEMPLATES.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q),
    );
  }, [search]);

  const toggleCategory = useCallback((cat: NodeCategory) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  }, []);

  const onDragStart = useCallback(
    (event: React.DragEvent, reg: NodeRegistration) => {
      event.dataTransfer.setData('application/mvs-node-type', reg.type);
      event.dataTransfer.effectAllowed = 'move';
    },
    [],
  );

  const onTemplateDragStart = useCallback(
    (event: React.DragEvent, template: WorkflowTemplate) => {
      event.dataTransfer.setData('application/mvs-template-id', template.id);
      event.dataTransfer.effectAllowed = 'move';
    },
    [],
  );

  const showWorkflows = filteredTemplates.length > 0;
  const isWfExpanded = workflowsExpanded || search.trim().length > 0;

  return (
    <div className="w-64 h-full glass-dark flex flex-col border-r border-surface-border/50 select-none">
      {/* ── Header ───────────────────────────────────────────────────── */}
      <div className="px-3 pt-3 pb-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-widest text-white/40 mb-2">
          Node Palette
        </h2>
        <div className="relative">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search nodes…"
            className="w-full bg-surface/60 border border-surface-border rounded-lg px-3 py-1.5
                       text-xs text-white/80 placeholder-white/25 outline-none
                       focus:border-accent-cyan/50 focus:ring-1 focus:ring-accent-cyan/20
                       transition-all duration-200"
          />
          {/* Search icon */}
          <svg
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/25"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"
            />
          </svg>
        </div>
      </div>

      {/* ── Scrollable content ────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-1.5 pb-3 space-y-0.5">

        {/* ── Workflows section ──────────────────────────────────────── */}
        {showWorkflows && (
          <div className="rounded-lg overflow-hidden">
            {/* Section header */}
            <button
              onClick={() => setWorkflowsExpanded((p) => !p)}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg
                         hover:bg-surface/50 transition-colors duration-150 group"
            >
              <span className="text-sm">⚡</span>
              <span
                className="text-[11px] font-semibold uppercase tracking-wide flex-1 text-left truncate"
                style={{ color: '#FF6B6B' }}
              >
                Workflows
              </span>
              <svg
                className={`w-3 h-3 text-white/30 transition-transform duration-200 ${
                  isWfExpanded ? 'rotate-180' : ''
                }`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {/* Template cards */}
            <div
              className="overflow-hidden transition-all duration-300 ease-in-out"
              style={{
                maxHeight: isWfExpanded ? `${filteredTemplates.length * 80}px` : '0px',
                opacity: isWfExpanded ? 1 : 0,
              }}
            >
              <div className="space-y-1 px-1 pb-1">
                {filteredTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    draggable
                    onDragStart={(e) => onTemplateDragStart(e, tpl)}
                    className="relative flex items-start gap-2.5 px-3 py-2.5 rounded-lg cursor-grab
                               active:cursor-grabbing transition-all duration-150 group/tpl"
                    style={{
                      background: 'rgba(255, 107, 107, 0.04)',
                      border: '1px solid rgba(255, 107, 107, 0.12)',
                    }}
                    onMouseEnter={(e) => {
                      const el = e.currentTarget;
                      el.style.background = 'rgba(255, 107, 107, 0.10)';
                      el.style.borderColor = 'rgba(255, 107, 107, 0.25)';
                    }}
                    onMouseLeave={(e) => {
                      const el = e.currentTarget;
                      el.style.background = 'rgba(255, 107, 107, 0.04)';
                      el.style.borderColor = 'rgba(255, 107, 107, 0.12)';
                    }}
                  >
                    {/* Icon */}
                    <span className="text-base mt-0.5 flex-shrink-0">{tpl.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className="text-[11px] font-semibold text-white/90 truncate leading-tight">
                        {tpl.name}
                      </div>
                      <div className="text-[9px] text-white/35 leading-tight mt-0.5 line-clamp-2">
                        {tpl.description}
                      </div>
                      <div className="text-[8px] text-white/20 mt-1">
                        {tpl.nodes.length} nodes · {tpl.edges.length} connections
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Separator */}
            <div className="mx-2 my-1.5 h-px bg-gradient-to-r from-transparent via-surface-border/60 to-transparent" />
          </div>
        )}

        {/* ── Categories ───────────────────────────────────────────────── */}
        {Array.from(filteredMap.entries()).map(([cat, regs]) => {
          const isExpanded = expandedCategories.has(cat) || search.trim().length > 0;
          const catColor = CATEGORY_COLORS[cat] ?? '#888';
          const catIcon = CATEGORY_ICONS[cat] ?? '⚙️';

          return (
            <div key={cat} className="rounded-lg overflow-hidden">
              {/* Category header */}
              <button
                onClick={() => toggleCategory(cat)}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg
                           hover:bg-surface/50 transition-colors duration-150 group"
              >
                <span className="text-sm">{catIcon}</span>
                <span
                  className="text-[11px] font-semibold uppercase tracking-wide flex-1 text-left truncate"
                  style={{ color: catColor }}
                >
                  {cat}
                </span>
                <svg
                  className={`w-3 h-3 text-white/30 transition-transform duration-200 ${
                    isExpanded ? 'rotate-180' : ''
                  }`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {/* Node entries */}
              <div
                className="overflow-hidden transition-all duration-300 ease-in-out"
                style={{
                  maxHeight: isExpanded ? `${regs.length * 60}px` : '0px',
                  opacity: isExpanded ? 1 : 0,
                }}
              >
                <div className="space-y-0.5 px-1 pb-1">
                  {regs.map((reg) => (
                    <div
                      key={reg.type}
                      draggable
                      onDragStart={(e) => onDragStart(e, reg)}
                      className="flex items-start gap-2.5 px-2.5 py-2 rounded-lg cursor-grab
                                 hover:bg-surface/60 active:cursor-grabbing
                                 transition-all duration-150 group/node"
                    >
                      {/* Color dot */}
                      <span
                        className="w-2 h-2 rounded-full mt-1 flex-shrink-0 
                                   group-hover/node:scale-125 transition-transform duration-150"
                        style={{ background: catColor }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-[11px] font-medium text-white/80 truncate leading-tight">
                          {reg.label}
                        </div>
                        <div className="text-[9px] text-white/30 leading-tight mt-0.5 line-clamp-1">
                          {reg.description}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}

        {filteredMap.size === 0 && filteredTemplates.length === 0 && (
          <div className="text-center py-8 text-white/20 text-xs">
            No matching nodes
          </div>
        )}
      </div>
    </div>
  );
}
