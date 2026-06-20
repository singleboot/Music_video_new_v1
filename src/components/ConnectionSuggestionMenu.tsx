import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { PortType, PORT_COLORS, type NodeRegistration } from '../types';
import { getCompatibleNodes } from '../nodes/templates';

// ─── Props ──────────────────────────────────────────────────────────────────

interface ConnectionSuggestionMenuProps {
  visible: boolean;
  position: { x: number; y: number };
  portType: PortType;
  sourceNodeId: string;
  sourceHandleId: string;
  direction: 'source' | 'target';
  onSelect: (reg: NodeRegistration, handleId: string) => void;
  onClose: () => void;
  /** Optional override list of suggestions. When provided, portType/direction filtering is skipped. */
  overrideNodes?: NodeRegistration[];
}

// ─── Component ──────────────────────────────────────────────────────────────

export default function ConnectionSuggestionMenu({
  visible,
  position,
  portType,
  sourceNodeId,
  sourceHandleId,
  direction,
  onSelect,
  onClose,
  overrideNodes,
}: ConnectionSuggestionMenuProps) {
  const [search, setSearch] = useState('');
  const [focusedIndex, setFocusedIndex] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  // Get compatible nodes — query correct directional requirements
  const compatibleNodes = useMemo(() => {
    if (!visible) return [];
    // If overrideNodes is provided, use it directly (multi-port merge from Canvas)
    if (overrideNodes) return overrideNodes;
    // If we dragged out from a 'source' (output port), search for compatible nodes containing 'input' ports
    // If we dragged out from a 'target' (input port), search for compatible nodes containing 'output' ports
    const lookupDirection = direction === 'source' ? 'output' : 'input';
    return getCompatibleNodes(portType, lookupDirection);
  }, [portType, visible, direction, overrideNodes]);

  const filtered = useMemo(() => {
    if (!search.trim()) return compatibleNodes;
    const q = search.toLowerCase();
    return compatibleNodes.filter(
      (r) =>
        r.label.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q),
    );
  }, [search, compatibleNodes]);

  // Focus the search input when menu opens
  useEffect(() => {
    if (visible) {
      setSearch('');
      // Small delay to allow the DOM to render
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [visible]);

  // Close on click outside
  useEffect(() => {
    if (!visible) return;

    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    // Use a short timeout so the click that triggered the menu doesn't close it
    const timer = setTimeout(() => {
      window.addEventListener('mousedown', handleClick);
    }, 50);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('mousedown', handleClick);
    };
  }, [visible, onClose]);

  const handleSelect = useCallback(
    (reg: NodeRegistration) => {
      const ports = direction === 'source' ? reg.inputs : reg.outputs;

      // Merged-suggestions mode (multi-port): use the first available port
      // since port types may differ from the single portType used for the menu badge.
      if (overrideNodes) {
        if (ports.length > 0) {
          onSelect(reg, ports[0].id);
        }
        return;
      }

      // Normal mode: filter by portType
      const matchingPorts = ports.filter((p) => p.type === portType);
      if (matchingPorts.length === 0) return;
      if (matchingPorts.length === 1) {
        onSelect(reg, matchingPorts[0].id);
        return;
      }

      // If there are multiple matching ports, find the best semantic match
      const sourceKey = sourceHandleId.toLowerCase();
      let bestPort = matchingPorts[0];
      let bestScore = -1;

      for (const port of matchingPorts) {
        const targetKey = port.id.toLowerCase();
        let score = 0;

        // Check for substring matches (e.g. "lyrics" -> "lyrics_in")
        if (sourceKey.includes('lyrics') && targetKey.includes('lyrics')) score += 10;
        if (sourceKey.includes('prompt') && targetKey.includes('prompt')) score += 10;
        if (sourceKey.includes('story') && targetKey.includes('story')) score += 5;
        if (sourceKey.includes('audio') && targetKey.includes('audio')) score += 5;
        if (sourceKey.includes('image') && targetKey.includes('image')) score += 5;
        if (sourceKey.includes('video') && targetKey.includes('video')) score += 5;

        if (score > bestScore) {
          bestScore = score;
          bestPort = port;
        }
      }

      onSelect(reg, bestPort.id);
    },
    [portType, onSelect, direction, sourceHandleId, overrideNodes],
  );

  // Keyboard navigation (after handleSelect so it's in scope)
  useEffect(() => {
    if (!visible) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedIndex((prev) => {
          const next = prev < filtered.length - 1 ? prev + 1 : prev;
          requestAnimationFrame(() => {
            itemRefs.current.get(next)?.scrollIntoView({ block: 'nearest' });
          });
          return next;
        });
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedIndex((prev) => {
          const next = prev > 0 ? prev - 1 : 0;
          requestAnimationFrame(() => {
            itemRefs.current.get(next)?.scrollIntoView({ block: 'nearest' });
          });
          return next;
        });
        return;
      }

      if (e.key === 'Enter' && filtered.length > 0) {
        e.preventDefault();
        const reg = filtered[focusedIndex];
        if (reg) handleSelect(reg);
        return;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose, filtered, focusedIndex, handleSelect]);

  // Reset focused index when filtered list changes
  useEffect(() => {
    setFocusedIndex(0);
  }, [filtered.length]);

  if (!visible) return null;

  const dotColor = PORT_COLORS[portType] ?? '#888';

  return (
    <div
      ref={menuRef}
      className="connection-suggestion-menu"
      style={{
        position: 'fixed',
        left: position.x,
        top: position.y,
        zIndex: 9999,
      }}
    >
      {/* Search */}
      <div className="csm-search-wrapper">
        <input
          ref={inputRef}
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search nodes…"
          className="csm-search"
        />
        <svg
          className="csm-search-icon"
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

      {/* Port type badge */}
      <div className="csm-type-badge" style={{ borderColor: `${dotColor}30` }}>
        <span className="csm-type-dot" style={{ background: dotColor }} />
        <span className="csm-type-label" style={{ color: dotColor }}>
          {portType}
        </span>
      </div>

      {/* Results list */}
      <div className="csm-list">
        {filtered.length > 0 ? (
          filtered.map((reg, idx) => (
            <button
              key={reg.type}
              ref={(el) => {
                if (el) itemRefs.current.set(idx, el);
                else itemRefs.current.delete(idx);
              }}
              onClick={() => handleSelect(reg)}
              onMouseEnter={() => setFocusedIndex(idx)}
              className={`csm-item${idx === focusedIndex ? ' csm-item-focused' : ''}`}
            >
              <span
                className="csm-item-dot"
                style={{ background: dotColor }}
              />
              <div className="csm-item-content">
                <div className="csm-item-label">{reg.label}</div>
                <div className="csm-item-desc">{reg.description}</div>
              </div>
            </button>
          ))
        ) : (
          <div className="csm-empty">No matching nodes</div>
        )}
      </div>

      {/* ── Inline styles (scoped to this component) ── */}
      <style>{`
        .connection-suggestion-menu {
          width: 260px;
          background: rgba(18, 18, 22, 0.92);
          backdrop-filter: blur(20px) saturate(1.4);
          -webkit-backdrop-filter: blur(20px) saturate(1.4);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 12px;
          padding: 6px;
          box-shadow:
            0 8px 32px rgba(0, 0, 0, 0.5),
            0 0 0 1px rgba(255, 255, 255, 0.04) inset;
          animation: csm-fade-in 0.15s ease-out;
        }

        @keyframes csm-fade-in {
          from {
            opacity: 0;
            transform: translateY(6px) scale(0.97);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        .csm-search-wrapper {
          position: relative;
          margin-bottom: 4px;
        }

        .csm-search {
          width: 100%;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 8px;
          padding: 7px 30px 7px 10px;
          font-size: 12px;
          color: rgba(255, 255, 255, 0.85);
          outline: none;
          transition: border-color 0.2s, box-shadow 0.2s;
        }
        .csm-search::placeholder { color: rgba(255, 255, 255, 0.2); }
        .csm-search:focus {
          border-color: rgba(0, 229, 255, 0.4);
          box-shadow: 0 0 0 2px rgba(0, 229, 255, 0.08);
        }

        .csm-search-icon {
          position: absolute;
          right: 8px;
          top: 50%;
          transform: translateY(-50%);
          width: 14px;
          height: 14px;
          color: rgba(255, 255, 255, 0.2);
          pointer-events: none;
        }

        .csm-type-badge {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 4px 8px;
          margin-bottom: 4px;
          border-radius: 6px;
          border: 1px solid;
          background: rgba(255, 255, 255, 0.02);
        }

        .csm-type-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          flex-shrink: 0;
        }

        .csm-type-label {
          font-size: 9px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.08em;
        }

        .csm-list {
          max-height: 260px;
          overflow-y: auto;
          scrollbar-width: thin;
          scrollbar-color: rgba(255,255,255,0.1) transparent;
        }
        .csm-list::-webkit-scrollbar { width: 4px; }
        .csm-list::-webkit-scrollbar-track { background: transparent; }
        .csm-list::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.1);
          border-radius: 4px;
        }

        .csm-item {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          width: 100%;
          padding: 8px;
          border-radius: 8px;
          border: none;
          background: transparent;
          cursor: pointer;
          text-align: left;
          transition: background 0.12s;
        }
        .csm-item:hover {
          background: rgba(255, 255, 255, 0.06);
        }
        .csm-item-focused {
          background: rgba(0, 229, 255, 0.08);
        }
        .csm-item-focused .csm-item-dot {
          box-shadow: 0 0 6px currentColor;
        }
        .csm-item-focused .csm-item-label {
          color: rgba(255, 255, 255, 1);
        }

        .csm-item-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          flex-shrink: 0;
          margin-top: 3px;
        }

        .csm-item-content {
          flex: 1;
          min-width: 0;
        }

        .csm-item-label {
          font-size: 12px;
          font-weight: 500;
          color: rgba(255, 255, 255, 0.85);
          line-height: 1.3;
        }

        .csm-item-desc {
          font-size: 10px;
          color: rgba(255, 255, 255, 0.3);
          line-height: 1.3;
          margin-top: 1px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .csm-empty {
          text-align: center;
          padding: 16px 8px;
          font-size: 11px;
          color: rgba(255, 255, 255, 0.2);
        }
      `}</style>
    </div>
  );
}
