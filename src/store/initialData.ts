import type { WorkspaceDocument } from '../types';

export function createBlankWorkspace(title = '未命名画布'): WorkspaceDocument {
  const rootId = 'board-root';
  return {
    version: 1,
    rootBoardId: rootId,
    updatedAt: Date.now(),
    boards: {
      [rootId]: {
        id: rootId,
        title,
        parentId: null,
        parentNodeId: null,
        nodes: [],
        edges: [],
      },
    },
  };
}

export function createDemoWorkspace(): WorkspaceDocument {
  const rootId = 'board-root';
  const subArchId = 'board-sub-arch';
  const subWritingId = 'board-sub-writing';

  return {
    version: 1,
    rootBoardId: rootId,
    updatedAt: Date.now(),
    boards: {
      [rootId]: {
        id: rootId,
        title: '主画布',
        parentId: null,
        parentNodeId: null,
        nodes: [
          {
            id: 'n-welcome',
            type: 'scappleNote',
            position: { x: 120, y: 90 },
            data: {
              text: 'Slate 自由画布\n双击空白处新建便签，像在白纸上随手落字',
              theme: 'amber',
            },
          },
          {
            id: 'n-drag-connect',
            type: 'scappleNote',
            position: { x: 460, y: 70 },
            data: {
              text: '拖放连线\n把任意节点拖到另一个节点上松手，自动建立拐弯折线并弹回原位',
              theme: 'paper',
            },
          },
          {
            id: 'n-nested-arch',
            type: 'scappleNote',
            position: { x: 130, y: 270 },
            data: {
              text: '工作架构思路（子画布）\n双击右下角角标，或选中按 ⌘↓ 钻入下一层',
              theme: 'sky',
              childBoardId: subArchId,
            },
          },
          {
            id: 'n-nested-writing',
            type: 'scappleNote',
            position: { x: 470, y: 270 },
            data: {
              text: '写作与灵感卡片（子画布）\n支持嵌套画布、超链接与本地 Markdown 拖入',
              theme: 'sage',
              childBoardId: subWritingId,
            },
          },
          {
            id: 'n-embed-link',
            type: 'scappleNote',
            position: { x: 820, y: 170 },
            data: {
              text: '直接粘贴网址或截图\n在画布上按 ⌘V 可生成超链接卡片或内嵌图片',
              theme: 'paper',
              linkUrl: 'https://liangmouyin.com',
              linkTitle: 'liangmouyin.com',
            },
          },
        ],
        edges: [
          {
            id: 'e-1',
            source: 'n-welcome',
            target: 'n-drag-connect',
            type: 'scappleEdge',
            data: { curve: 'smoothstep', lineStyle: 'solid', arrowMode: 'end' },
          },
          {
            id: 'e-2',
            source: 'n-welcome',
            target: 'n-nested-arch',
            type: 'scappleEdge',
            data: { curve: 'smoothstep', lineStyle: 'dashed', arrowMode: 'none' },
          },
          {
            id: 'e-3',
            source: 'n-welcome',
            target: 'n-nested-writing',
            type: 'scappleEdge',
            data: { curve: 'smoothstep', lineStyle: 'dashed', arrowMode: 'none' },
          },
          {
            id: 'e-4',
            source: 'n-drag-connect',
            target: 'n-embed-link',
            type: 'scappleEdge',
            data: { curve: 'smoothstep', lineStyle: 'solid', arrowMode: 'end', label: '点击线条可改拐弯/样式' },
          },
        ],
      },
      [subArchId]: {
        id: subArchId,
        title: '工作架构思路',
        parentId: rootId,
        parentNodeId: 'n-nested-arch',
        nodes: [
          {
            id: 'sa-1',
            type: 'scappleNote',
            position: { x: 100, y: 120 },
            data: {
              text: '输入层\n素材采集 / 访谈记录 / 行业数据',
              theme: 'paper',
            },
          },
          {
            id: 'sa-2',
            type: 'scappleNote',
            position: { x: 400, y: 120 },
            data: {
              text: '核心加工层\n拆解核心观点 → 提炼结构 → 校验逻辑',
              theme: 'sky',
            },
          },
          {
            id: 'sa-3',
            type: 'scappleNote',
            position: { x: 720, y: 60 },
            data: {
              text: '长内容输出\n深度文章 / 长视频脚本',
              theme: 'sage',
            },
          },
          {
            id: 'sa-4',
            type: 'scappleNote',
            position: { x: 720, y: 200 },
            data: {
              text: '短内容切片\n短视频口播 / 金句卡片',
              theme: 'amber',
            },
          },
        ],
        edges: [
          {
            id: 'sae-1',
            source: 'sa-1',
            target: 'sa-2',
            type: 'scappleEdge',
            data: { curve: 'smoothstep', lineStyle: 'solid', arrowMode: 'end' },
          },
          {
            id: 'sae-2',
            source: 'sa-2',
            target: 'sa-3',
            type: 'scappleEdge',
            data: { curve: 'smoothstep', lineStyle: 'solid', arrowMode: 'end' },
          },
          {
            id: 'sae-3',
            source: 'sa-2',
            target: 'sa-4',
            type: 'scappleEdge',
            data: { curve: 'smoothstep', lineStyle: 'solid', arrowMode: 'end' },
          },
        ],
      },
      [subWritingId]: {
        id: subWritingId,
        title: '写作与灵感卡片',
        parentId: rootId,
        parentNodeId: 'n-nested-writing',
        nodes: [
          {
            id: 'sw-1',
            type: 'scappleNote',
            position: { x: 140, y: 110 },
            data: {
              text: '旧卡片扦插\n把分散的零碎想法拖进同一张画布',
              theme: 'sage',
            },
          },
          {
            id: 'sw-2',
            type: 'scappleNote',
            position: { x: 460, y: 110 },
            data: {
              text: '按 Tab 键向右延伸\n按 ⌘+Enter 向下新建同级节点',
              theme: 'paper',
            },
          },
        ],
        edges: [
          {
            id: 'swe-1',
            source: 'sw-1',
            target: 'sw-2',
            type: 'scappleEdge',
            data: { curve: 'smoothstep', lineStyle: 'solid', arrowMode: 'end' },
          },
        ],
      },
    },
  };
}
