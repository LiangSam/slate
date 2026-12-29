import type {
  BoardData,
  EdgeArrowMode,
  EdgeLineStyle,
  NodeTheme,
  ScappleEdge,
  ScappleNode,
  WorkspaceDocument,
} from '../types';

function classifyScappleFill(fillText: string | null): NodeTheme {
  if (!fillText) return 'plain';
  const parts = fillText.trim().split(/\s+/).map(Number);
  if (parts.length < 3 || parts.some(Number.isNaN)) return 'paper';
  const [r, g, b] = parts;
  // 匹配 Scapple 原版 Bubble 配色
  if (b > 0.9 && r < 0.85) return 'sky';       // Bubble (Blue)
  if (g > 0.93 && r < 0.85) return 'sage';     // Bubble (Green)
  if (r > 0.95 && g > 0.88 && b < 0.78) return 'amber'; // Bubble (Yellow)
  if (r > 0.95 && b > 0.92 && g < 0.9) return 'lavender'; // Bubble (Pink/Purple)
  if (r > 0.95 && g < 0.88) return 'rose';     // Bubble (Red)
  return 'paper';
}

function parseIdList(raw: string | null): string[] {
  if (!raw) return [];
  const result: string[] = [];
  for (const token of raw.split(',')) {
    const t = token.trim();
    if (!t) continue;
    if (t.includes('-')) {
      const [start, end] = t.split('-').map(Number);
      if (!Number.isNaN(start) && !Number.isNaN(end) && end >= start) {
        for (let i = start; i <= end; i++) result.push(String(i));
      }
    } else {
      result.push(t);
    }
  }
  return result;
}

/**
 * 解析 Scapple (.scap) XML 文件为 ScapFlow WorkspaceDocument
 */
export function parseScappleXml(xmlText: string, title = '导入的 Scapple 画布'): WorkspaceDocument {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');

  const nodes: ScappleNode[] = [];
  const idToNodeId = new Map<string, string>();
  const rawConnections: { from: string; to: string; pointsTo: boolean }[] = [];

  // 1. 解析 BackgroundShapes（分组框）
  const shapeEls = Array.from(doc.querySelectorAll('BackgroundShapes > Shape'));
  for (const el of shapeEls) {
    const rawId = el.getAttribute('ID') ?? '';
    const posStr = el.getAttribute('Position') ?? '0,0';
    const [x, y] = posStr.split(',').map(Number);
    const width = Number(el.getAttribute('Width') ?? 260);
    const height = Number(el.getAttribute('Height') ?? 160);
    const nodeId = `scap-shape-${rawId}`;
    idToNodeId.set(rawId, nodeId);

    nodes.push({
      id: nodeId,
      type: 'scappleNote',
      position: { x: Number.isNaN(x) ? 0 : x, y: Number.isNaN(y) ? 0 : y },
      style: { width, height },
      zIndex: -1,
      data: {
        text: '',
        theme: 'group',
        boxWidth: width,
        boxHeight: height,
      },
    });

    const connected = parseIdList(el.querySelector('ConnectedNoteIDs')?.textContent ?? null);
    const pointsTo = new Set(parseIdList(el.querySelector('PointsToNoteIDs')?.textContent ?? null));
    for (const targetRawId of connected) {
      rawConnections.push({ from: rawId, to: targetRawId, pointsTo: pointsTo.has(targetRawId) });
    }
  }

  // 2. 解析 Notes（便签与胶囊节点）
  const noteEls = Array.from(doc.querySelectorAll('Notes > Note'));
  for (const el of noteEls) {
    const rawId = el.getAttribute('ID') ?? '';
    const posStr = el.getAttribute('Position') ?? '0,0';
    const [x, y] = posStr.split(',').map(Number);
    const width = Number(el.getAttribute('Width') ?? 0);
    const text = el.querySelector('String')?.textContent ?? '';
    const fill = el.querySelector('Appearance > Fill')?.textContent ?? null;
    const theme = classifyScappleFill(fill);
    const nodeId = `scap-note-${rawId}`;
    idToNodeId.set(rawId, nodeId);

    nodes.push({
      id: nodeId,
      type: 'scappleNote',
      position: { x: Number.isNaN(x) ? 0 : x, y: Number.isNaN(y) ? 0 : y },
      data: {
        text,
        theme,
        preferredWidth: width > 140 ? width : undefined,
      },
    });

    const connected = parseIdList(el.querySelector('ConnectedNoteIDs')?.textContent ?? null);
    const pointsTo = new Set(parseIdList(el.querySelector('PointsToNoteIDs')?.textContent ?? null));
    for (const targetRawId of connected) {
      rawConnections.push({ from: rawId, to: targetRawId, pointsTo: pointsTo.has(targetRawId) });
    }
  }

  // 3. 解析连线上的 Labels
  const labelMap = new Map<string, string>();
  const labelEls = Array.from(doc.querySelectorAll('Labels > Label'));
  for (const el of labelEls) {
    const ids = parseIdList(el.getAttribute('IDs'));
    if (ids.length === 2) {
      const key = [ids[0], ids[1]].sort().join('::');
      labelMap.set(key, (el.textContent ?? '').trim());
    }
  }

  // 4. 合并双向连接记录，还原 Scapple 实线/箭头 vs 虚线/无箭头规则
  const pairMap = new Map<
    string,
    { a: string; b: string; aToB: boolean; bToA: boolean }
  >();
  for (const conn of rawConnections) {
    if (!idToNodeId.has(conn.from) || !idToNodeId.has(conn.to)) continue;
    const [first, second] = [conn.from, conn.to].sort();
    const key = `${first}::${second}`;
    const entry = pairMap.get(key) ?? { a: first, b: second, aToB: false, bToA: false };
    if (conn.pointsTo) {
      if (conn.from === first) entry.aToB = true;
      else entry.bToA = true;
    }
    pairMap.set(key, entry);
  }

  const edges: ScappleEdge[] = [];
  let idx = 0;
  for (const [key, entry] of pairMap.entries()) {
    const aNodeId = idToNodeId.get(entry.a)!;
    const bNodeId = idToNodeId.get(entry.b)!;
    let source = aNodeId;
    let target = bNodeId;
    let arrowMode: EdgeArrowMode = 'none';
    let lineStyle: EdgeLineStyle = 'dashed';

    if (entry.aToB && entry.bToA) {
      arrowMode = 'both';
      lineStyle = 'solid';
    } else if (entry.aToB) {
      source = aNodeId;
      target = bNodeId;
      arrowMode = 'end';
      lineStyle = 'solid';
    } else if (entry.bToA) {
      source = bNodeId;
      target = aNodeId;
      arrowMode = 'end';
      lineStyle = 'solid';
    }

    edges.push({
      id: `scap-edge-${idx++}`,
      source,
      target,
      type: 'scappleEdge',
      data: {
        curve: 'straight',
        lineStyle,
        arrowMode,
        label: labelMap.get(key),
      },
    });
  }

  const rootId = 'board-root';
  const rootBoard: BoardData = {
    id: rootId,
    title,
    parentId: null,
    parentNodeId: null,
    nodes,
    edges,
  };

  return {
    version: 1,
    rootBoardId: rootId,
    updatedAt: Date.now(),
    boards: {
      [rootId]: rootBoard,
    },
  };
}
