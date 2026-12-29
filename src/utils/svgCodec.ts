import type { BoardData, NodeTheme, ScappleNode, WorkspaceDocument } from '../types';

const THEME_PALETTE: Record<NodeTheme, { fill: string; stroke: string; radius: number }> = {
  plain: { fill: 'none', stroke: 'none', radius: 6 },
  paper: { fill: '#ffffff', stroke: '#d6d3cb', radius: 10 },
  sky: { fill: '#c8ebfe', stroke: '#b8d8ea', radius: 13 },
  sage: { fill: '#c8f9b0', stroke: '#b8e5a2', radius: 13 },
  rose: { fill: '#ffd4d5', stroke: '#eac3c3', radius: 13 },
  amber: { fill: '#faedaf', stroke: '#e6daa0', radius: 13 },
  lavender: { fill: '#f0d9f7', stroke: '#dcbce6', radius: 13 },
  group: { fill: 'none', stroke: '#222222', radius: 10 },
};

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function estimateNodeBox(node: ScappleNode): { w: number; h: number } {
  if (node.data.theme === 'group') {
    const w = Number(node.data.boxWidth ?? node.measured?.width ?? node.style?.width ?? 280);
    const h = Number(node.data.boxHeight ?? node.measured?.height ?? node.style?.height ?? 160);
    return { w, h };
  }
  if (node.measured?.width && node.measured?.height) {
    return { w: node.measured.width, h: node.measured.height };
  }
  const text = node.data.text || '';
  const lines = text.split('\n');
  let maxCharWidth = 0;
  for (const line of lines) {
    let w = 0;
    for (const ch of line) {
      w += /[\u4e00-\u9fff\uff00-\uffef]/.test(ch) ? 12.5 : 7.2;
    }
    if (w > maxCharWidth) maxCharWidth = w;
  }
  const padX = node.data.theme === 'plain' ? 12 : 22;
  const maxW = Number(node.data.preferredWidth ?? 240);
  const w = Math.max(36, Math.min(maxCharWidth + padX, maxW));
  const wrappedLines = lines.reduce((acc, l) => {
    let lw = 0;
    for (const ch of l) lw += /[\u4e00-\u9fff\uff00-\uffef]/.test(ch) ? 12.5 : 7.2;
    return acc + Math.max(1, Math.ceil(lw / Math.max(40, w - padX)));
  }, 0);
  const extraChild = node.data.childBoardId ? 20 : 0;
  const extraLink = node.data.linkUrl ? 20 : 0;
  const h = Math.max(24, wrappedLines * 18 + 10 + extraChild + extraLink);
  return { w, h };
}

function computeClippedEndpoint(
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

/**
 * 将整个 WorkspaceDocument 序列化为标准 SVG（可在 macOS Finder 按空格原生高清预览），
 * 同时把完整 JSON 藏在 <metadata id="scapflow-data"> 中实现 100% 无损重新打开编辑。
 */
export function exportWorkspaceToScapflowSvg(
  doc: WorkspaceDocument,
  activeBoardId?: string
): string {
  const board: BoardData = doc.boards[activeBoardId ?? doc.rootBoardId] ?? doc.boards[doc.rootBoardId];
  const boxes = new Map<string, { x: number; y: number; w: number; h: number }>();

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of board.nodes) {
    const { w, h } = estimateNodeBox(node);
    const x = node.position.x;
    const y = node.position.y;
    boxes.set(node.id, { x, y, w, h });
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 800;
    maxY = 500;
  }

  const pad = 44;
  const viewX = Math.floor(minX - pad);
  const viewY = Math.floor(minY - pad);
  const viewW = Math.ceil(maxX - minX + pad * 2);
  const viewH = Math.ceil(maxY - minY + pad * 2);

  const svgParts: string[] = [];
  svgParts.push(
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${viewW}" height="${viewH}" viewBox="${viewX} ${viewY} ${viewW} ${viewH}">`,
    `  <defs>`,
    `    <marker id="sf-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">`,
    `      <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#222222"/>`,
    `    </marker>`,
    `  </defs>`,
    `  <metadata id="scapflow-data"><![CDATA[${JSON.stringify(doc).replace(/]]>/g, ']]]]><![CDATA[>')}]]></metadata>`,
    `  <rect x="${viewX}" y="${viewY}" width="${viewW}" height="${viewH}" fill="#fffcf5"/>`
  );

  // 1. 先绘制分组框
  for (const node of board.nodes) {
    if (node.data.theme !== 'group') continue;
    const b = boxes.get(node.id)!;
    svgParts.push(
      `  <rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h.toFixed(1)}" rx="10" ry="10" fill="none" stroke="#222222" stroke-width="1"/>`
    );
    if (node.data.text?.trim()) {
      svgParts.push(
        `  <text x="${(b.x + 12).toFixed(1)}" y="${(b.y + b.h - 10).toFixed(1)}" font-family="-apple-system, PingFang SC, Helvetica Neue, sans-serif" font-size="12" fill="#222222">${escapeXml(node.data.text.trim())}</text>`
      );
    }
  }

  // 2. 绘制连线
  for (const edge of board.edges) {
    const sb = boxes.get(edge.source);
    const tb = boxes.get(edge.target);
    if (!sb || !tb) continue;
    const scx = sb.x + sb.w / 2;
    const scy = sb.y + sb.h / 2;
    const tcx = tb.x + tb.w / 2;
    const tcy = tb.y + tb.h / 2;

    const p1 = computeClippedEndpoint(scx, scy, sb.w, sb.h, tcx, tcy);
    const p2 = computeClippedEndpoint(tcx, tcy, tb.w, tb.h, scx, scy);

    const curve = edge.data?.curve ?? 'straight';
    const dash = edge.data?.lineStyle === 'dashed' ? ' stroke-dasharray="3.5 3.5"' : '';
    const arrowMode = edge.data?.arrowMode ?? 'end';
    const markerEnd = arrowMode === 'end' || arrowMode === 'both' ? ' marker-end="url(#sf-arrow)"' : '';
    const markerStart = arrowMode === 'both' ? ' marker-start="url(#sf-arrow)"' : '';

    let pathD = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    if (curve === 'smoothstep' || curve === 'step') {
      const midX = (p1.x + p2.x) / 2;
      pathD = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${midX.toFixed(1)} ${p1.y.toFixed(1)} L ${midX.toFixed(1)} ${p2.y.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    } else if (curve === 'bezier') {
      const cx1 = (p1.x + p2.x) / 2;
      pathD = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} C ${cx1.toFixed(1)} ${p1.y.toFixed(1)}, ${cx1.toFixed(1)} ${p2.y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }

    svgParts.push(
      `  <path d="${pathD}" fill="none" stroke="#222222" stroke-width="1.05"${dash}${markerStart}${markerEnd}/>`
    );

    if (edge.data?.label) {
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2 - 4;
      svgParts.push(
        `  <text x="${mx.toFixed(1)}" y="${my.toFixed(1)}" text-anchor="middle" font-family="-apple-system, PingFang SC, Helvetica Neue, sans-serif" font-size="10.5" fill="#6b665e">${escapeXml(edge.data.label)}</text>`
      );
    }
  }

  // 3. 绘制普通/胶囊节点
  for (const node of board.nodes) {
    if (node.data.theme === 'group') continue;
    const b = boxes.get(node.id)!;
    const palette = THEME_PALETTE[node.data.theme] ?? THEME_PALETTE.plain;

    if (palette.fill !== 'none' || palette.stroke !== 'none') {
      svgParts.push(
        `  <rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h.toFixed(1)}" rx="${palette.radius}" ry="${palette.radius}" fill="${palette.fill}" stroke="${palette.stroke}" stroke-width="1"/>`
      );
    }

    const displayLines = node.data.mdTitle
      ? [`📄 ${node.data.mdTitle}`, ...((node.data.mdCollapsed ? [] : (node.data.text || '').split('\n').slice(0, 6)))]
      : (node.data.text || '').split('\n');
    const padX = node.data.theme === 'plain' ? 4 : 10;
    const startY = b.y + 16;
    displayLines.forEach((line, i) => {
      const weight = node.data.mdTitle && i === 0 ? ' font-weight="600"' : '';
      svgParts.push(
        `  <text x="${(b.x + padX).toFixed(1)}" y="${(startY + i * 17).toFixed(1)}" font-family="-apple-system, PingFang SC, Helvetica Neue, sans-serif" font-size="12"${weight} fill="#1d1c1a">${escapeXml(line.slice(0, 42))}</text>`
      );
    });

    if (node.data.childBoardId) {
      const count = doc.boards[node.data.childBoardId]?.nodes.length ?? 0;
      svgParts.push(
        `  <text x="${(b.x + b.w - 6).toFixed(1)}" y="${(b.y + b.h - 5).toFixed(1)}" text-anchor="end" font-family="-apple-system, PingFang SC, sans-serif" font-size="9.5" fill="#2b5b8e">◫ ${count}</text>`
      );
    }
  }

  svgParts.push(`</svg>`);
  return svgParts.join('\n');
}

/**
 * 从 .scapflow.svg 文件中提取内嵌的完整 WorkspaceDocument
 */
export function parseScapflowSvg(svgText: string): WorkspaceDocument | null {
  const match = svgText.match(/<metadata\s+id="scapflow-data"[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/metadata>/);
  if (!match?.[1]) return null;
  try {
    const parsed = JSON.parse(match[1]) as WorkspaceDocument;
    if (parsed && parsed.version === 1 && parsed.boards && parsed.boards[parsed.rootBoardId]) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}
