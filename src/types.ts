import type { Edge, Node } from '@xyflow/react';

export type NodeTheme =
  | 'paper'    // 默认 Scapple 纯净米白/无框感
  | 'plain'    // 纯文字透明背景（Scapple 经典无边框便签）
  | 'amber'    // 暖黄便签
  | 'sky'      // 浅蓝模块
  | 'sage'     // 鼠尾草绿
  | 'rose'     // 淡玫瑰红
  | 'lavender' // 淡薰衣草紫
  | 'group';   // 背景分组框（Scapple Background Shape）

export type EdgeCurve = 'smoothstep' | 'step' | 'bezier' | 'straight';
export type EdgeLineStyle = 'solid' | 'dashed';
export type EdgeArrowMode = 'none' | 'end' | 'both';

export interface ScappleNodeData extends Record<string, unknown> {
  text: string;
  theme: NodeTheme;
  /** 可选内嵌链接 */
  linkUrl?: string;
  linkTitle?: string;
  /** 可选内嵌图片（data URL 或 URL） */
  imageUrl?: string;
  /** 如果该节点是一张子画布门户，指向 boards 中的子画布 ID */
  childBoardId?: string;
  /** 仅用于展示：子节点数（由画布容器动态注入） */
  childCount?: number;
  /** 是否自动进入编辑模式（新建时触发） */
  autoEdit?: boolean;
  /** 是否正处于拖拽连线目标高亮态 */
  isConnectTarget?: boolean;
  /** 拖拽悬停时提示将建立虚线还是实线箭头 */
  connectPreviewStyle?: 'dashed' | 'solid';
  /** 分组框或指定宽度便签的自定义尺寸 */
  boxWidth?: number;
  boxHeight?: number;
  preferredWidth?: number;
  /** 本地嵌入的 Markdown 笔记卡片元数据 */
  mdTitle?: string;
  mdSourcePath?: string;
  mdCollapsed?: boolean;
}

export interface ScappleEdgeData extends Record<string, unknown> {
  curve: EdgeCurve;
  lineStyle: EdgeLineStyle;
  arrowMode: EdgeArrowMode;
  label?: string;
  /** 手动拖动折线拐点时的偏移量（px） */
  bendOffset?: number;
  /** 是否自动进入原位标注编辑 */
  autoEditLabel?: boolean;
}

export type ScappleNode = Node<ScappleNodeData, 'scappleNote'>;
export type ScappleEdge = Edge<ScappleEdgeData>;

export interface BoardData {
  id: string;
  title: string;
  parentId: string | null;
  parentNodeId: string | null;
  nodes: ScappleNode[];
  edges: ScappleEdge[];
}

export interface WorkspaceDocument {
  version: 1;
  rootBoardId: string;
  boards: Record<string, BoardData>;
  updatedAt: number;
}
