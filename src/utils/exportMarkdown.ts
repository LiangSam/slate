import type { BoardData, WorkspaceDocument } from '../types';

function formatBoardToMarkdown(
  doc: WorkspaceDocument,
  boardId: string,
  depth = 1,
  visited = new Set<string>()
): string {
  if (visited.has(boardId)) return '';
  visited.add(boardId);

  const board: BoardData | undefined = doc.boards[boardId];
  if (!board) return '';

  const headingPrefix = '#'.repeat(Math.min(depth, 6));
  const lines: string[] = [`${headingPrefix} ${board.title}`, ''];

  // 按位置从上到下、从左到右排序，建立邻接表以便先输出起点节点
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const node of board.nodes) {
    inDegree.set(node.id, 0);
    outgoing.set(node.id, []);
  }
  for (const edge of board.edges) {
    if (outgoing.has(edge.source) && inDegree.has(edge.target)) {
      outgoing.get(edge.source)!.push(edge.target);
      inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
    }
  }

  const nodeMap = new Map(board.nodes.map((n) => [n.id, n]));
  const sortedRoots = [...board.nodes]
    .filter((n) => (inDegree.get(n.id) ?? 0) === 0)
    .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);

  const printed = new Set<string>();

  const visitNode = (nodeId: string, indent: number) => {
    if (printed.has(nodeId)) return;
    printed.add(nodeId);
    const node = nodeMap.get(nodeId);
    if (!node) return;

    const pad = '  '.repeat(indent);
    const cleanText = (node.data.text || '(空白便签)').trim().replace(/\n+/g, ' — ');
    const linkSuffix = node.data.linkUrl ? ` ([链接](${node.data.linkUrl}))` : '';
    const subTag = node.data.childBoardId ? ' *(含子画布)*' : '';
    lines.push(`${pad}- ${cleanText}${linkSuffix}${subTag}`);

    const children = outgoing.get(nodeId) ?? [];
    for (const childId of children) {
      visitNode(childId, indent + 1);
    }
  };

  for (const root of sortedRoots) {
    visitNode(root.id, 0);
  }
  // 处理环或孤立未访问节点
  const remaining = [...board.nodes]
    .filter((n) => !printed.has(n.id))
    .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
  for (const node of remaining) {
    visitNode(node.id, 0);
  }

  lines.push('');

  // 递归导出所有子画布
  for (const node of board.nodes) {
    if (node.data.childBoardId && doc.boards[node.data.childBoardId]) {
      lines.push(formatBoardToMarkdown(doc, node.data.childBoardId, depth + 1, visited));
    }
  }

  return lines.join('\n');
}

export function exportWorkspaceToMarkdown(doc: WorkspaceDocument): string {
  return formatBoardToMarkdown(doc, doc.rootBoardId, 1).trim() + '\n';
}
