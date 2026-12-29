import React, { useEffect, useRef, useState } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  Position,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  useInternalNode,
  useReactFlow,
  type EdgeProps,
} from '@xyflow/react';
import type { ScappleEdge as ScappleEdgeType } from '../types';

export interface EdgeActionCallbacks {
  onEdgeLabelChange: (edgeId: string, label: string) => void;
  onFinishAutoEditLabel: (edgeId: string) => void;
  onEdgeBendChange: (edgeId: string, bendOffset: number | undefined) => void;
}

export const EdgeActionsContext = React.createContext<EdgeActionCallbacks>({
  onEdgeLabelChange: () => {},
  onFinishAutoEditLabel: () => {},
  onEdgeBendChange: () => {},
});

/**
 * 根据两个节点的真实中心与尺寸，自动选取距离最近的边缘中点作为起止点。
 */
function getSmartEdgePoints(
  sourceNode: ReturnType<typeof useInternalNode>,
  targetNode: ReturnType<typeof useInternalNode>
) {
  if (!sourceNode || !targetNode) return null;

  const sw = sourceNode.measured.width ?? 120;
  const sh = sourceNode.measured.height ?? 36;
  const tw = targetNode.measured.width ?? 120;
  const th = targetNode.measured.height ?? 36;

  const sx = sourceNode.internals.positionAbsolute.x;
  const sy = sourceNode.internals.positionAbsolute.y;
  const tx = targetNode.internals.positionAbsolute.x;
  const ty = targetNode.internals.positionAbsolute.y;

  const scx = sx + sw / 2;
  const scy = sy + sh / 2;
  const tcx = tx + tw / 2;
  const tcy = ty + th / 2;

  const dx = tcx - scx;
  const dy = tcy - scy;

  let sourcePos: Position;
  let targetPos: Position;
  let sourceX: number;
  let sourceY: number;
  let targetX: number;
  let targetY: number;
  let axis: 'horizontal' | 'vertical';

  if (Math.abs(dx) >= Math.abs(dy)) {
    axis = 'horizontal';
    if (dx >= 0) {
      sourcePos = Position.Right;
      targetPos = Position.Left;
      sourceX = sx + sw;
      sourceY = scy;
      targetX = tx;
      targetY = tcy;
    } else {
      sourcePos = Position.Left;
      targetPos = Position.Right;
      sourceX = sx;
      sourceY = scy;
      targetX = tx + tw;
      targetY = tcy;
    }
  } else {
    axis = 'vertical';
    if (dy >= 0) {
      sourcePos = Position.Bottom;
      targetPos = Position.Top;
      sourceX = scx;
      sourceY = sy + sh;
      targetX = tcx;
      targetY = ty;
    } else {
      sourcePos = Position.Top;
      targetPos = Position.Bottom;
      sourceX = scx;
      sourceY = sy;
      targetX = tcx;
      targetY = ty + th;
    }
  }

  return { sourceX, sourceY, targetX, targetY, sourcePos, targetPos, axis };
}

function clipRayToBox(
  cx: number,
  cy: number,
  w: number,
  h: number,
  targetX: number,
  targetY: number
) {
  const dx = targetX - cx;
  const dy = targetY - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const hw = w / 2 + 2;
  const hh = h / 2 + 2;
  const scaleX = dx !== 0 ? hw / Math.abs(dx) : Infinity;
  const scaleY = dy !== 0 ? hh / Math.abs(dy) : Infinity;
  const scale = Math.min(scaleX, scaleY);
  return { x: cx + dx * scale, y: cy + dy * scale };
}

function getStraightClippedPoints(
  sourceNode: ReturnType<typeof useInternalNode>,
  targetNode: ReturnType<typeof useInternalNode>
) {
  if (!sourceNode || !targetNode) return null;
  const sw = sourceNode.measured.width ?? 80;
  const sh = sourceNode.measured.height ?? 28;
  const tw = targetNode.measured.width ?? 80;
  const th = targetNode.measured.height ?? 28;

  const scx = sourceNode.internals.positionAbsolute.x + sw / 2;
  const scy = sourceNode.internals.positionAbsolute.y + sh / 2;
  const tcx = targetNode.internals.positionAbsolute.x + tw / 2;
  const tcy = targetNode.internals.positionAbsolute.y + th / 2;

  const p1 = clipRayToBox(scx, scy, sw, sh, tcx, tcy);
  const p2 = clipRayToBox(tcx, tcy, tw, th, scx, scy);
  return { sourceX: p1.x, sourceY: p1.y, targetX: p2.x, targetY: p2.y };
}

export function ScappleEdgeComponent({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
  markerEnd,
  markerStart,
}: EdgeProps<ScappleEdgeType>) {
  const { onEdgeLabelChange, onFinishAutoEditLabel, onEdgeBendChange } =
    React.useContext(EdgeActionsContext);
  const { getZoom } = useReactFlow();
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);

  const [editingLabel, setEditingLabel] = useState(Boolean(data?.autoEditLabel));
  const [labelDraft, setLabelDraft] = useState(data?.label ?? '');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLabelDraft(data?.label ?? '');
  }, [data?.label]);

  useEffect(() => {
    if (data?.autoEditLabel) {
      setEditingLabel(true);
      onFinishAutoEditLabel(id);
    }
  }, [data?.autoEditLabel, id, onFinishAutoEditLabel]);

  useEffect(() => {
    if (editingLabel && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingLabel]);

  const curve = data?.curve ?? 'smoothstep';
  const lineStyle = data?.lineStyle ?? 'solid';
  const bendOffset = data?.bendOffset ?? 0;

  const smart = curve === 'straight' ? null : getSmartEdgePoints(sourceNode, targetNode);
  const clipped = curve === 'straight' ? getStraightClippedPoints(sourceNode, targetNode) : null;

  const sx = clipped ? clipped.sourceX : smart ? smart.sourceX : sourceX;
  const sy = clipped ? clipped.sourceY : smart ? smart.sourceY : sourceY;
  const tx = clipped ? clipped.targetX : smart ? smart.targetX : targetX;
  const ty = clipped ? clipped.targetY : smart ? smart.targetY : targetY;
  const sp = smart ? smart.sourcePos : sourcePosition;
  const tp = smart ? smart.targetPos : targetPosition;
  const axis = smart?.axis ?? 'horizontal';

  const isStepped = curve === 'smoothstep' || curve === 'step';
  const defaultMidX = (sx + tx) / 2;
  const defaultMidY = (sy + ty) / 2;
  const centerX = axis === 'horizontal' ? defaultMidX + bendOffset : undefined;
  const centerY = axis === 'vertical' ? defaultMidY + bendOffset : undefined;

  let edgePath = '';
  let labelX = defaultMidX;
  let labelY = defaultMidY;

  if (curve === 'smoothstep') {
    [edgePath, labelX, labelY] = getSmoothStepPath({
      sourceX: sx,
      sourceY: sy,
      sourcePosition: sp,
      targetX: tx,
      targetY: ty,
      targetPosition: tp,
      borderRadius: 10,
      offset: 20,
      centerX,
      centerY,
    });
  } else if (curve === 'step') {
    [edgePath, labelX, labelY] = getSmoothStepPath({
      sourceX: sx,
      sourceY: sy,
      sourcePosition: sp,
      targetX: tx,
      targetY: ty,
      targetPosition: tp,
      borderRadius: 0,
      offset: 20,
      centerX,
      centerY,
    });
  } else if (curve === 'bezier') {
    [edgePath, labelX, labelY] = getBezierPath({
      sourceX: sx,
      sourceY: sy,
      sourcePosition: sp,
      targetX: tx,
      targetY: ty,
      targetPosition: tp,
    });
  } else {
    [edgePath, labelX, labelY] = getStraightPath({
      sourceX: sx,
      sourceY: sy,
      targetX: tx,
      targetY: ty,
    });
  }

  const commitLabel = () => {
    setEditingLabel(false);
    const trimmed = labelDraft.trim();
    if (trimmed !== (data?.label ?? '')) {
      onEdgeLabelChange(id, trimmed);
    }
  };

  // 手动拖动折线拐点手柄
  const handleBendPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startOffset = bendOffset;
    const zoom = getZoom() || 1;

    const onMove = (ev: PointerEvent) => {
      const delta =
        axis === 'horizontal'
          ? (ev.clientX - startClientX) / zoom
          : (ev.clientY - startClientY) / zoom;
      onEdgeBendChange(id, Math.round(startOffset + delta));
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleX = axis === 'horizontal' ? defaultMidX + bendOffset : labelX;
  const handleY = axis === 'vertical' ? defaultMidY + bendOffset : labelY;

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        markerStart={markerStart}
        interactionWidth={18}
        style={{
          stroke: selected ? 'var(--accent-strong)' : 'var(--edge-stroke)',
          strokeWidth: selected ? 1.8 : 1.1,
          strokeDasharray: lineStyle === 'dashed' ? '3.5 3.5' : undefined,
        }}
      />

      <EdgeLabelRenderer>
        {/* 选中折线时显示手动拖拐点手柄（双击重置拐点） */}
        {selected && isStepped && !editingLabel && (
          <button
            type="button"
            className={`edge-bend-handle nodrag nopan ${axis === 'horizontal' ? 'axis-x' : 'axis-y'}`}
            style={{
              transform: `translate(-50%, -50%) translate(${handleX}px, ${handleY}px)`,
            }}
            title="拖动微调折线拐弯位置（双击重置）"
            aria-label="拖动调整折线拐点"
            onPointerDown={handleBendPointerDown}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onEdgeBendChange(id, undefined);
            }}
          />
        )}

        {/* 原位连线标注编辑或展示 */}
        {editingLabel ? (
          <div
            className="scapple-edge-editor-wrap nodrag nopan"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
          >
            <input
              ref={inputRef}
              type="text"
              className="scapple-edge-input"
              value={labelDraft}
              placeholder="输入连线标注..."
              onChange={(e) => setLabelDraft(e.target.value)}
              onBlur={commitLabel}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitLabel();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setLabelDraft(data?.label ?? '');
                  setEditingLabel(false);
                }
              }}
            />
          </div>
        ) : (
          data?.label && (
            <div
              className={`scapple-edge-label nodrag nopan ${selected ? 'is-selected' : ''}`}
              style={{
                transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY - (selected && isStepped ? 16 : 0)}px)`,
              }}
              title="双击编辑标注"
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingLabel(true);
              }}
            >
              {data.label}
            </div>
          )
        )}
      </EdgeLabelRenderer>
    </>
  );
}
