import React, { useMemo, useRef, useState } from 'react';
import { Link2, Maximize2, Plus, Sparkles, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { hexToRgba } from '@shared/colors';

export interface GraphNodeItem {
  id: string;
  label: string;
  subtitle?: string;
  color: string;
  x: number;
  y: number;
  radius?: number;
  selected?: boolean;
  badge?: string;
}

export interface GraphEdgeItem {
  id: string;
  sourceId: string;
  targetId: string;
  label?: string;
  /** 'wikilink' edges come from [[Markdown]] links; 'manual' edges can be deleted directly on the graph */
  kind: 'manual' | 'wikilink';
}

interface InteractiveGraphCanvasProps {
  title: string;
  hint: string;
  nodes: GraphNodeItem[];
  edges: GraphEdgeItem[];
  emptyMessage: string;
  onMoveNode: (id: string, x: number, y: number) => void;
  onConnectNodes: (sourceId: string, targetId: string) => void;
  onDeleteEdge?: (edgeId: string) => void;
  onSelectNode?: (id: string) => void;
  onDoubleClickNode?: (id: string) => void;
  onContextMenuNode?: (id: string, e: React.MouseEvent) => void;
  onAutoLayout?: () => void;
  onCreateAction?: { label: string; onClick: () => void };
}

type DragState =
  | {
      type: 'pan';
      startClientX: number;
      startClientY: number;
      origPanX: number;
      origPanY: number;
    }
  | {
      type: 'node';
      nodeId: string;
      offsetX: number;
      offsetY: number;
      moved: boolean;
    }
  | {
      type: 'connect';
      sourceId: string;
      cursorX: number;
      cursorY: number;
      hoverTargetId: string | null;
    };

export const InteractiveGraphCanvas: React.FC<InteractiveGraphCanvasProps> = ({
  title,
  hint,
  nodes,
  edges,
  emptyMessage,
  onMoveNode,
  onConnectNodes,
  onDeleteEdge,
  onSelectNode,
  onDoubleClickNode,
  onContextMenuNode,
  onAutoLayout,
  onCreateAction,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  // Adjacency for Obsidian-style hover highlighting
  const connectedToHovered = useMemo(() => {
    if (!hoveredNodeId) return null;
    const set = new Set<string>([hoveredNodeId]);
    for (const e of edges) {
      if (e.sourceId === hoveredNodeId) set.add(e.targetId);
      if (e.targetId === hoveredNodeId) set.add(e.sourceId);
    }
    return set;
  }, [hoveredNodeId, edges]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

  const findNodeAtWorld = (wx: number, wy: number, excludeId?: string): string | null => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (n.id === excludeId) continue;
      const r = (n.radius ?? 22) + 12;
      const dx = wx - n.x;
      const dy = wy - n.y;
      if (dx * dx + dy * dy <= r * r) return n.id;
    }
    return null;
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    setSelectedEdgeId(null);
    setDrag({
      type: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    });
  };

  const handleNodeMouseDown = (node: GraphNodeItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    setSelectedEdgeId(null);
    const world = screenToWorld(e.clientX, e.clientY);

    // Shift+drag on a node OR dragging from its connector port connects nodes
    if (e.shiftKey) {
      setDrag({
        type: 'connect',
        sourceId: node.id,
        cursorX: world.x,
        cursorY: world.y,
        hoverTargetId: null,
      });
      return;
    }

    setDrag({
      type: 'node',
      nodeId: node.id,
      offsetX: world.x - node.x,
      offsetY: world.y - node.y,
      moved: false,
    });
  };

  const handlePortMouseDown = (node: GraphNodeItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    setSelectedEdgeId(null);
    const world = screenToWorld(e.clientX, e.clientY);
    setDrag({
      type: 'connect',
      sourceId: node.id,
      cursorX: world.x,
      cursorY: world.y,
      hoverTargetId: null,
    });
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!drag) return;
    if (drag.type === 'pan') {
      setPan({
        x: drag.origPanX + (e.clientX - drag.startClientX),
        y: drag.origPanY + (e.clientY - drag.startClientY),
      });
    } else if (drag.type === 'node') {
      const world = screenToWorld(e.clientX, e.clientY);
      const nextX = Math.round(world.x - drag.offsetX);
      const nextY = Math.round(world.y - drag.offsetY);
      onMoveNode(drag.nodeId, nextX, nextY);
      if (!drag.moved) {
        setDrag({ ...drag, moved: true });
      }
    } else if (drag.type === 'connect') {
      const world = screenToWorld(e.clientX, e.clientY);
      const hoverTargetId = findNodeAtWorld(world.x, world.y, drag.sourceId);
      setDrag({
        ...drag,
        cursorX: world.x,
        cursorY: world.y,
        hoverTargetId,
      });
    }
  };

  const handleMouseUp = () => {
    if (!drag) return;
    if (drag.type === 'node' && !drag.moved) {
      onSelectNode?.(drag.nodeId);
    } else if (drag.type === 'connect' && drag.hoverTargetId) {
      onConnectNodes(drag.sourceId, drag.hoverTargetId);
    }
    setDrag(null);
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setZoom((z) => Math.max(0.4, Math.min(2.2, Number((z * factor).toFixed(2)))));
  };

  const resetCamera = () => {
    setPan({ x: 0, y: 0 });
    setZoom(1);
  };

  const selectedEdge = selectedEdgeId
    ? edges.find((e) => e.id === selectedEdgeId) ?? null
    : null;

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden bg-surface-subtle/50 select-none"
      style={{
        backgroundImage:
          'radial-gradient(circle, var(--border-strong) 1px, transparent 1px)',
        backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
      }}
    >
      {/* Top Overlay Toolbar */}
      <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto px-3 py-1.5 rounded-xl bg-surface-elevated/90 backdrop-blur border border-line-subtle shadow-sm">
          <div className="text-xs font-bold text-content-primary">{title}</div>
          <div className="text-[10px] text-content-muted">{hint}</div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {onCreateAction && (
            <button
              type="button"
              onClick={onCreateAction.onClick}
              className="px-3 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {onCreateAction.label}
            </button>
          )}
          {onAutoLayout && (
            <button
              type="button"
              onClick={onAutoLayout}
              title="Organizar bolinhas automaticamente"
              className="px-2.5 py-1.5 rounded-xl bg-surface-elevated/90 backdrop-blur border border-line-subtle hover:bg-surface-hover text-content-primary text-xs font-medium inline-flex items-center gap-1.5 shadow-sm"
            >
              <Sparkles className="w-3.5 h-3.5 text-accent" />
              Organizar
            </button>
          )}
          <div className="inline-flex items-center rounded-xl bg-surface-elevated/90 backdrop-blur border border-line-subtle shadow-sm overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))}
              className="p-1.5 text-content-secondary hover:bg-surface-hover hover:text-content-primary"
              title="Diminuir zoom"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={resetCamera}
              className="px-2 py-1 text-[11px] font-semibold text-content-secondary hover:bg-surface-hover"
              title="Centralizar câmera"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
              className="p-1.5 text-content-secondary hover:bg-surface-hover hover:text-content-primary"
              title="Aumentar zoom"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={resetCamera}
              className="p-1.5 text-content-secondary hover:bg-surface-hover hover:text-content-primary border-l border-line-subtle"
              title="Resetar visualização"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Selected Edge Action Bar */}
      {selectedEdge && selectedEdge.kind === 'manual' && onDeleteEdge && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 px-3.5 py-2 rounded-xl bg-surface-elevated border border-line-strong shadow-xl flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-medium text-content-primary">
            <Link2 className="w-3.5 h-3.5 text-accent" />
            <span>
              {nodeMap.get(selectedEdge.sourceId)?.label} ↔{' '}
              {nodeMap.get(selectedEdge.targetId)?.label}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              onDeleteEdge(selectedEdge.id);
              setSelectedEdgeId(null);
            }}
            className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-semibold inline-flex items-center gap-1"
          >
            <Trash2 className="w-3 h-3" />
            Remover conexão
          </button>
        </div>
      )}

      {nodes.length === 0 ? (
        <div className="h-full flex items-center justify-center p-8">
          <div className="text-center max-w-sm">
            <p className="text-sm text-content-muted">{emptyMessage}</p>
          </div>
        </div>
      ) : (
        <svg
          className={`w-full h-full ${
            drag?.type === 'pan'
              ? 'cursor-grabbing'
              : drag?.type === 'connect'
                ? 'cursor-crosshair'
                : 'cursor-grab'
          }`}
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={handleWheel}
        >
          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {/* Edges */}
            {edges.map((edge) => {
              const s = nodeMap.get(edge.sourceId);
              const t = nodeMap.get(edge.targetId);
              if (!s || !t) return null;

              const isHighlighted =
                !connectedToHovered ||
                edge.sourceId === hoveredNodeId ||
                edge.targetId === hoveredNodeId;
              const isSelected = selectedEdgeId === edge.id;

              const midX = (s.x + t.x) / 2;
              const midY = (s.y + t.y) / 2;
              const dx = t.x - s.x;
              const dy = t.y - s.y;
              const curveOffset = Math.min(28, Math.hypot(dx, dy) * 0.08);
              const ctrlX = midX - (dy === 0 ? 0 : (dy / (Math.hypot(dx, dy) || 1)) * curveOffset);
              const ctrlY = midY + (dx === 0 ? 0 : (dx / (Math.hypot(dx, dy) || 1)) * curveOffset);
              const dPath = `M ${s.x} ${s.y} Q ${ctrlX} ${ctrlY} ${t.x} ${t.y}`;

              return (
                <g key={edge.id} style={{ opacity: isHighlighted ? 1 : 0.18 }}>
                  {/* Wide invisible hit target for easy clicking */}
                  <path
                    d={dPath}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    className={edge.kind === 'manual' ? 'cursor-pointer' : ''}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      if (edge.kind === 'manual') {
                        setSelectedEdgeId(edge.id);
                      }
                    }}
                  />
                  <path
                    d={dPath}
                    fill="none"
                    stroke={
                      isSelected
                        ? '#f43f5e'
                        : edge.kind === 'wikilink'
                          ? 'var(--accent)'
                          : 'var(--text-secondary)'
                    }
                    strokeWidth={isSelected ? 3 : isHighlighted && hoveredNodeId ? 2.4 : 1.8}
                    strokeDasharray={edge.kind === 'manual' ? '6 4' : undefined}
                    strokeLinecap="round"
                  />
                </g>
              );
            })}

            {/* Live Drag-to-Connect Wire */}
            {drag?.type === 'connect' &&
              (() => {
                const source = nodeMap.get(drag.sourceId);
                if (!source) return null;
                const target = drag.hoverTargetId ? nodeMap.get(drag.hoverTargetId) : null;
                const endX = target ? target.x : drag.cursorX;
                const endY = target ? target.y : drag.cursorY;
                return (
                  <line
                    x1={source.x}
                    y1={source.y}
                    x2={endX}
                    y2={endY}
                    stroke="var(--accent)"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    strokeLinecap="round"
                  />
                );
              })()}

            {/* Nodes ("bolinhas") */}
            {nodes.map((node) => {
              const r = node.radius ?? 22;
              const isDimmed =
                connectedToHovered !== null && !connectedToHovered.has(node.id);
              const isDropTarget =
                drag?.type === 'connect' && drag.hoverTargetId === node.id;
              const isActive = node.selected || hoveredNodeId === node.id || isDropTarget;

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  style={{ opacity: isDimmed ? 0.28 : 1, transition: 'opacity 140ms ease' }}
                  onMouseEnter={() => setHoveredNodeId(node.id)}
                  onMouseLeave={() => setHoveredNodeId(null)}
                  onMouseDown={(e) => handleNodeMouseDown(node, e)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onDoubleClickNode?.(node.id);
                  }}
                  onContextMenu={(e) => {
                    if (!onContextMenuNode) return;
                    e.preventDefault();
                    e.stopPropagation();
                    onContextMenuNode(node.id, e);
                  }}
                  className="cursor-pointer"
                >
                  {/* Soft outer glow when active / drop target */}
                  {isActive && (
                    <circle
                      r={r + 8}
                      fill={hexToRgba(node.color, isDropTarget ? 0.32 : 0.16)}
                    />
                  )}

                  {/* Main bubble */}
                  <circle
                    r={r}
                    fill={node.color}
                    stroke={isDropTarget ? '#ffffff' : 'var(--surface-base)'}
                    strokeWidth={isDropTarget ? 3.5 : 2.5}
                  />

                  {/* Subtle inner shine */}
                  <circle r={r * 0.42} cx={-r * 0.22} cy={-r * 0.22} fill="rgba(255,255,255,0.22)" />

                  {/* Draggable Connection Handle (small glowing dot on the right rim) */}
                  <g
                    transform={`translate(${r + 2}, 0)`}
                    onMouseDown={(e) => handlePortMouseDown(node, e)}
                    className="cursor-crosshair"
                  >
                    <title>Arraste esta bolinha até outro nó para conectar</title>
                    <circle r={9} fill="transparent" />
                    <circle
                      r={5.5}
                      fill="var(--surface-elevated)"
                      stroke={node.color}
                      strokeWidth={2}
                    />
                    <circle r={2} fill={node.color} />
                  </g>

                  {/* Node Label */}
                  <text
                    y={r + 16}
                    textAnchor="middle"
                    fill="var(--text-primary)"
                    fontSize={12}
                    fontWeight={node.selected ? 700 : 600}
                    style={{ pointerEvents: 'none' }}
                  >
                    {node.label.length > 26 ? `${node.label.slice(0, 25)}…` : node.label}
                  </text>

                  {node.subtitle && (
                    <text
                      y={r + 30}
                      textAnchor="middle"
                      fill="var(--text-muted)"
                      fontSize={10}
                      style={{ pointerEvents: 'none' }}
                    >
                      {node.subtitle}
                    </text>
                  )}

                  {node.badge && (
                    <g transform={`translate(0, ${-r - 12})`} style={{ pointerEvents: 'none' }}>
                      <rect
                        x={-28}
                        y={-9}
                        width={56}
                        height={16}
                        rx={8}
                        fill="var(--surface-elevated)"
                        stroke="var(--border-subtle)"
                      />
                      <text
                        y={3}
                        textAnchor="middle"
                        fill="var(--text-secondary)"
                        fontSize={9}
                        fontWeight={600}
                      >
                        {node.badge}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      )}
    </div>
  );
};
