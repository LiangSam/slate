import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  applyEdgeChanges,
  applyNodeChanges,
  useReactFlow,
  useViewport,
  type Connection,
  type EdgeChange,
  type NodeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ChevronDown, ChevronRight, FileText, Folder, HelpCircle, Home } from 'lucide-react';
import { EdgeActionsContext, ScappleEdgeComponent } from './components/ScappleEdge';
import {
  NodeActionsContext,
  ScappleNodeComponent,
  type WikiSuggestion,
} from './components/ScappleNode';
import { SelectionToolbar, type AlignAction } from './components/SelectionToolbar';
import { VaultDrawer, type VaultFileEntry } from './components/VaultDrawer';
import {
  I18nContext,
  LOCALE_STORAGE_KEY,
  MESSAGES,
  detectInitialLocale,
  type Locale,
} from './i18n';
import { createBlankWorkspace, createDemoWorkspace } from './store/initialData';
import type {
  BoardData,
  EdgeArrowMode,
  EdgeCurve,
  EdgeLineStyle,
  NodeTheme,
  ScappleEdge,
  ScappleNode,
  WorkspaceDocument,
} from './types';
import { exportWorkspaceToMarkdown } from './utils/exportMarkdown';
import { parseScappleXml } from './utils/importScapple';
import { exportWorkspaceToScapflowSvg, parseScapflowSvg } from './utils/svgCodec';

const STORAGE_KEY = 'scapflow_workspace_v1';
const TABS_STORAGE_KEY = 'scapflow_tabs_v2';

interface WorkspaceTab {
  id: string;
  doc: WorkspaceDocument;
  currentBoardId: string;
  /** 若从本地磁盘打开或保存过，记住其绝对路径以支持 ⌘S 原地保存 */
  filePath?: string;
}

type TauriInvokeFn = <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

function getTauriInvoke(): TauriInvokeFn | null {
  const fn = (window as unknown as {
    __TAURI_INTERNALS__?: { invoke?: TauriInvokeFn };
  }).__TAURI_INTERNALS__?.invoke;
  return typeof fn === 'function' ? fn : null;
}

function isNativeSwiftMac(): boolean {
  return Boolean((window as unknown as { __SCAPFLOW_NATIVE__?: boolean }).__SCAPFLOW_NATIVE__);
}

function postNativeMac(payload: Record<string, unknown>) {
  const handler = (window as unknown as {
    webkit?: { messageHandlers?: { scapflow?: { postMessage: (msg: unknown) => void } } };
  }).webkit?.messageHandlers?.scapflow;
  handler?.postMessage(payload);
}

const nodeTypes = {
  scappleNote: ScappleNodeComponent,
};

const edgeTypes = {
  scappleEdge: ScappleEdgeComponent,
};

function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function buildMarkers(arrowMode: EdgeArrowMode) {
  const arrow = {
    type: MarkerType.ArrowClosed,
    width: 13,
    height: 13,
    color: '#222222',
  };
  return {
    markerEnd: arrowMode === 'end' || arrowMode === 'both' ? arrow : undefined,
    markerStart: arrowMode === 'both' ? arrow : undefined,
  };
}

function loadInitialDocument(): WorkspaceDocument {
  if (isNativeSwiftMac()) {
    return createBlankWorkspace('未命名画布');
  }
  const params = new URLSearchParams(window.location.search);
  // 独立新建窗口或指定打开文件时，先给一张干净空白画布
  if (params.get('win') || params.get('open')) {
    return createBlankWorkspace('未命名画布');
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceDocument;
      if (parsed && parsed.version === 1 && parsed.boards && parsed.boards[parsed.rootBoardId]) {
        return parsed;
      }
    }
  } catch {
    // 忽略损坏缓存
  }
  return createDemoWorkspace();
}

function isUrl(text: string): boolean {
  try {
    const trimmed = text.trim();
    if (!/^https?:\/\//i.test(trimmed)) return false;
    new URL(trimmed);
    return true;
  } catch {
    return false;
  }
}

function CanvasWorkspace() {
  const { screenToFlowPosition, getIntersectingNodes, fitView, zoomTo } =
    useReactFlow<ScappleNode, ScappleEdge>();
  const { zoom } = useViewport();
  const [locale, setLocale] = useState<Locale>(detectInitialLocale);
  const t = MESSAGES[locale];
  const setLocaleSafe = useCallback((next: Locale) => {
    setLocale(next);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);
  const toggleLocale = useCallback(() => {
    setLocale((prev) => {
      const next: Locale = prev === 'zh' ? 'en' : 'zh';
      try {
        localStorage.setItem(LOCALE_STORAGE_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);
  const i18nValue = useMemo(() => ({ locale, t, toggleLocale }), [locale, t, toggleLocale]);

  const [doc, setDoc] = useState<WorkspaceDocument>(loadInitialDocument);
  const [currentBoardId, setCurrentBoardId] = useState<string>(() => loadInitialDocument().rootBoardId);
  const [filePath, setFilePath] = useState<string | undefined>(undefined);
  const [connectTargetId, setConnectTargetId] = useState<string | null>(null);
  const [connectPreviewStyle, setConnectPreviewStyle] = useState<'dashed' | 'solid'>('dashed');
  const [toast, setToast] = useState<string>('');
  const [historyPast, setHistoryPast] = useState<Record<string, BoardData[]>>({});
  const [historyFuture, setHistoryFuture] = useState<Record<string, BoardData[]>>({});
  const [vaultOpen, setVaultOpen] = useState(false);
  const [vaultName, setVaultName] = useState('');
  const [vaultFiles, setVaultFiles] = useState<VaultFileEntry[]>([]);
  const [recentFiles, setRecentFiles] = useState<Array<{ name: string; path: string; folder: string }>>([]);
  const [isSpacePanning, setIsSpacePanning] = useState(false);
  const [titlePopoverOpen, setTitlePopoverOpen] = useState(false);
  const [titleNameDraft, setTitleNameDraft] = useState('');

  const dragOriginRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const dragBoardSnapshotRef = useRef<BoardData | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mdInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const nativeDirtyReadyRef = useRef<boolean>(false);
  const nativeReadySentRef = useRef<boolean>(false);
  const pendingMdResolversRef = useRef<Map<string, (content: string) => void>>(new Map());
  const nativeMac = isNativeSwiftMac();

  const currentBoard = doc.boards[currentBoardId] ?? doc.boards[doc.rootBoardId];
  const rootTitle = doc.boards[doc.rootBoardId]?.title || '未命名画布';
  const windowTitle = filePath ? filePath.split('/').pop() || rootTitle : rootTitle;
  const currentDirPath = filePath ? filePath.slice(0, filePath.lastIndexOf('/')) : '';
  const currentDirName = currentDirPath ? currentDirPath.split('/').pop() || currentDirPath : '选择文件夹...';

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2200);
  }, []);

  // 实时同步 macOS 原生窗口标题栏名字（像 Scapple 一样只在最上方居中显示文件名）
  useEffect(() => {
    document.title = windowTitle;
    const tauriInvoke = getTauriInvoke();
    if (tauriInvoke) {
      tauriInvoke('set_window_title', { title: windowTitle }).catch(() => {});
    }
  }, [windowTitle]);

  const loadDocumentIntoCurrentWindow = useCallback(
    (newDoc: WorkspaceDocument, toastMsg?: string, nextPath?: string) => {
      setDoc(newDoc);
      setCurrentBoardId(newDoc.rootBoardId);
      setFilePath(nextPath);
      setHistoryPast({});
      setHistoryFuture({});
      if (toastMsg) showToast(toastMsg);
      // 等待节点完成真实宽高测量后再适配视野，避免左右裁切
      window.setTimeout(() => fitView({ padding: 0.08, duration: 180 }), 80);
      window.setTimeout(() => fitView({ padding: 0.08, duration: 160 }), 260);
    },
    [fitView, showToast]
  );

  // 新建独立空白画布窗口（像 Scapple 一样一窗一档）
  const handleNewDocument = useCallback(async () => {
    const tauriInvoke = getTauriInvoke();
    if (tauriInvoke) {
      try {
        await tauriInvoke('open_new_window', { filePath: null, title: '未命名画布' });
        return;
      } catch {
        // 降级
      }
    }
    window.open(`${window.location.origin}/?win=${makeId('w')}`, '_blank');
  }, []);

  // 启动参数：支持 ?open=<path>（新窗口直接打开指定本地文件）或 ?file=llm
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const openPath = params.get('open');
    const tauriInvoke = getTauriInvoke();
    if (openPath && tauriInvoke) {
      tauriInvoke<{ path: string; name: string; content: string }>('read_file_by_path', {
        path: openPath,
      })
        .then((res) => {
          const lower = res.name.toLowerCase();
          let parsed: WorkspaceDocument | null = null;
          let saveablePath: string | undefined;
          if (lower.endsWith('.scap')) {
            parsed = parseScappleXml(res.content, res.name.replace(/\.scap$/i, ''));
          } else if (lower.endsWith('.svg')) {
            parsed = parseScapflowSvg(res.content);
            saveablePath = res.path;
          } else {
            const json = JSON.parse(res.content) as WorkspaceDocument;
            if (json.version === 1 && json.boards && json.boards[json.rootBoardId]) {
              parsed = json;
            }
          }
          if (parsed) {
            loadDocumentIntoCurrentWindow(parsed, undefined, saveablePath);
          }
        })
        .catch(() => {});
      return;
    }

    if (params.get('file') === 'llm') {
      fetch('/大模型探究.scapflow.svg')
        .then((res) => (res.ok ? res.text() : ''))
        .then((svgText) => {
          const parsed = parseScapflowSvg(svgText);
          if (parsed) {
            loadDocumentIntoCurrentWindow(parsed, '已加载《大模型探究》');
          }
        })
        .catch(() => {});
    }
  }, [loadDocumentIntoCurrentWindow]);

  // 主窗口自动保存到 localStorage（原生 Swift NSDocument 模式仅在文档加载完成且进入可编辑态后才同步 SVG，防止初始空画布覆盖已打开文件！）
  useEffect(() => {
    if (nativeMac) {
      if (!nativeDirtyReadyRef.current) return;
      const timer = window.setTimeout(() => {
        if (!nativeDirtyReadyRef.current) return;
        const svg = exportWorkspaceToScapflowSvg(doc, currentBoardId);
        postNativeMac({
          type: 'sync-svg',
          svg,
          dirty: true,
        });
      }, 260);
      return () => window.clearTimeout(timer);
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get('win') || params.get('open')) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
    } catch {
      // 超出容量时静默降级
    }
  }, [currentBoardId, doc, nativeMac]);

  // 记录当前画布的撤销快照
  const pushUndoSnapshot = useCallback((boardSnapshot: BoardData) => {
    setHistoryPast((prev) => {
      const list = prev[boardSnapshot.id] ?? [];
      return { ...prev, [boardSnapshot.id]: [...list.slice(-39), boardSnapshot] };
    });
    setHistoryFuture((prev) => ({ ...prev, [boardSnapshot.id]: [] }));
  }, []);

  const updateCurrentBoard = useCallback(
    (updater: (board: BoardData) => BoardData, recordHistory = false) => {
      setDoc((prev) => {
        const board = prev.boards[currentBoardId];
        if (!board) return prev;
        if (recordHistory) {
          pushUndoSnapshot(board);
        }
        const nextBoard = updater(board);
        return {
          ...prev,
          updatedAt: Date.now(),
          boards: {
            ...prev.boards,
            [currentBoardId]: nextBoard,
          },
        };
      });
    },
    [currentBoardId, pushUndoSnapshot]
  );

  // 计算面包屑路径
  const breadcrumbs = useMemo(() => {
    const chain: BoardData[] = [];
    let cursor: BoardData | undefined = currentBoard;
    const guard = new Set<string>();
    while (cursor && !guard.has(cursor.id)) {
      guard.add(cursor.id);
      chain.unshift(cursor);
      cursor = cursor.parentId ? doc.boards[cursor.parentId] : undefined;
    }
    return chain;
  }, [currentBoard, doc.boards]);

  const navigateToBoard = useCallback(
    (boardId: string) => {
      if (!doc.boards[boardId]) return;
      setCurrentBoardId(boardId);
      setConnectTargetId(null);
      window.setTimeout(() => {
        fitView({ padding: 0.24, duration: 220 });
      }, 30);
    },
    [doc.boards, fitView]
  );

  // 为当前画布的节点注入动态属性（子画布节点数、连线高亮态）
  const decoratedNodes = useMemo<ScappleNode[]>(() => {
    return currentBoard.nodes.map((node) => {
      const childCount = node.data.childBoardId
        ? doc.boards[node.data.childBoardId]?.nodes.length ?? 0
        : undefined;
      return {
        ...node,
        zIndex: node.data.theme === 'group' ? -1 : node.selected ? 10 : 1,
        data: {
          ...node.data,
          childCount,
          isConnectTarget: node.id === connectTargetId,
          connectPreviewStyle: node.id === connectTargetId ? connectPreviewStyle : undefined,
        },
      };
    });
  }, [currentBoard.nodes, doc.boards, connectTargetId, connectPreviewStyle]);

  // 为连线注入箭头 marker
  const decoratedEdges = useMemo<ScappleEdge[]>(() => {
    return currentBoard.edges.map((edge) => {
      const arrowMode = edge.data?.arrowMode ?? 'end';
      const markers = buildMarkers(arrowMode);
      return {
        ...edge,
        type: 'scappleEdge',
        ...markers,
      };
    });
  }, [currentBoard.edges]);

  const selectedNodes = useMemo(() => decoratedNodes.filter((n) => n.selected), [decoratedNodes]);
  const selectedEdges = useMemo(() => decoratedEdges.filter((e) => e.selected), [decoratedEdges]);
  const singleSelectedNode = selectedNodes.length === 1 && selectedEdges.length === 0 ? selectedNodes[0] : null;
  const singleSelectedEdge = selectedEdges.length === 1 && selectedNodes.length === 0 ? selectedEdges[0] : null;

  const onNodesChange = useCallback(
    (changes: NodeChange<ScappleNode>[]) => {
      updateCurrentBoard((board) => ({
        ...board,
        nodes: applyNodeChanges(changes, board.nodes),
      }));
    },
    [updateCurrentBoard]
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange<ScappleEdge>[]) => {
      updateCurrentBoard((board) => ({
        ...board,
        edges: applyEdgeChanges(changes, board.edges),
      }));
    },
    [updateCurrentBoard]
  );

  // 切换或创建两个节点间的连线（支持区分虚线无箭头 / 实线带箭头）
  const toggleOrCreateEdge = useCallback(
    (sourceId: string, targetId: string, style: 'dashed' | 'solid' = 'dashed') => {
      if (sourceId === targetId) return;
      let actionMsg = style === 'solid' ? '已连实线箭头' : '已连虚线';
      updateCurrentBoard((board) => {
        const existing = board.edges.find(
          (e) =>
            (e.source === sourceId && e.target === targetId) ||
            (e.source === targetId && e.target === sourceId)
        );
        if (existing) {
          actionMsg = '已断开连线';
          return {
            ...board,
            edges: board.edges.filter((e) => e.id !== existing.id),
          };
        }
        const newEdge: ScappleEdge = {
          id: makeId('edge'),
          source: sourceId,
          target: targetId,
          type: 'scappleEdge',
          data: {
            curve: 'smoothstep',
            lineStyle: style,
            arrowMode: style === 'solid' ? 'end' : 'none',
          },
        };
        return {
          ...board,
          edges: [...board.edges, newEdge],
        };
      }, true);
      showToast(actionMsg);
    },
    [updateCurrentBoard, showToast]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (connection.source && connection.target) {
        toggleOrCreateEdge(connection.source, connection.target, 'solid');
      }
    },
    [toggleOrCreateEdge]
  );

  // Scapple 招牌手感：拖一个节点叠到另一个节点上松手 -> 普通拖放连虚线，⌘+拖放连实线箭头，并弹回原位
  // 同时记录拖拽前完整画布快照，确保拖动单个节点或分组框后按 ⌘Z 100% 可撤回！
  const onNodeDragStart = useCallback(
    (_e: React.MouseEvent | MouseEvent | TouchEvent, node: ScappleNode) => {
      dragOriginRef.current = { id: node.id, x: node.position.x, y: node.position.y };
      dragBoardSnapshotRef.current = currentBoard;
      setConnectTargetId(null);
    },
    [currentBoard]
  );

  const onNodeDrag = useCallback(
    (e: React.MouseEvent | MouseEvent | TouchEvent, node: ScappleNode) => {
      const altPressed = 'altKey' in e && e.altKey;
      const cmdPressed = ('metaKey' in e && e.metaKey) || ('ctrlKey' in e && e.ctrlKey);
      // 按住 Option/Alt 或拖动分组背景框时不触发拖放连线
      if (altPressed || node.data.theme === 'group') {
        if (connectTargetId) setConnectTargetId(null);
        return;
      }
      const hits = getIntersectingNodes(node, true).filter(
        (n) => n.id !== node.id && n.data.theme !== 'group'
      );
      if (hits.length > 0) {
        setConnectTargetId(hits[0].id);
        setConnectPreviewStyle(cmdPressed ? 'solid' : 'dashed');
      } else if (connectTargetId) {
        setConnectTargetId(null);
      }
    },
    [getIntersectingNodes, connectTargetId]
  );

  const onNodeDragStop = useCallback(
    (e: React.MouseEvent | MouseEvent | TouchEvent, node: ScappleNode) => {
      const origin = dragOriginRef.current;
      const beforeDragSnapshot = dragBoardSnapshotRef.current;
      dragOriginRef.current = null;
      dragBoardSnapshotRef.current = null;
      const altPressed = 'altKey' in e && e.altKey;
      const cmdPressed = ('metaKey' in e && e.metaKey) || ('ctrlKey' in e && e.ctrlKey);

      if (!altPressed && connectTargetId && connectTargetId !== node.id) {
        const targetId = connectTargetId;
        const edgeStyle = cmdPressed ? 'solid' : connectPreviewStyle;
        setConnectTargetId(null);
        // 弹回拖拽前原位 + 建立/切换连线
        if (origin && origin.id === node.id) {
          updateCurrentBoard((board) => ({
            ...board,
            nodes: board.nodes.map((n) =>
              n.id === node.id ? { ...n, position: { x: origin.x, y: origin.y } } : n
            ),
          }));
        }
        toggleOrCreateEdge(node.id, targetId, edgeStyle);
        return;
      }

      // 普通移动结束：若位置确实变化了，将拖拽前快照压入撤销栈，支持 ⌘Z 撤回拖动
      if (
        origin &&
        beforeDragSnapshot &&
        (Math.abs(node.position.x - origin.x) > 1 || Math.abs(node.position.y - origin.y) > 1)
      ) {
        pushUndoSnapshot(beforeDragSnapshot);
      }

      setConnectTargetId(null);
    },
    [connectPreviewStyle, connectTargetId, pushUndoSnapshot, toggleOrCreateEdge, updateCurrentBoard]
  );

  // 清理画布上所有残留的空普通便签（兜底防残留）
  const pruneEmptyNotes = useCallback(
    (exceptId?: string) => {
      updateCurrentBoard((board) => {
        const emptyIds = new Set(
          board.nodes
            .filter(
              (n) =>
                n.id !== exceptId &&
                !n.data.text.trim() &&
                n.data.theme !== 'group' &&
                !n.data.mdTitle &&
                !n.data.imageUrl &&
                !n.data.linkUrl &&
                !n.data.childBoardId
            )
            .map((n) => n.id)
        );
        if (emptyIds.size === 0) return board;
        return {
          ...board,
          nodes: board.nodes.filter((n) => !emptyIds.has(n.id)),
          edges: board.edges.filter((e) => !emptyIds.has(e.source) && !emptyIds.has(e.target)),
        };
      });
    },
    [updateCurrentBoard]
  );

  // 双击空白画布直接新建便签（默认 Scapple 无框纯文字风格，紧贴光标落点，同时清理其他空壳）
  const createNoteAt = useCallback(
    (x: number, y: number, overrides?: Partial<ScappleNode['data']>) => {
      const id = makeId('node');
      const newNode: ScappleNode = {
        id,
        type: 'scappleNote',
        position: { x: x - 12, y: y - 14 },
        selected: true,
        data: {
          text: '',
          theme: 'plain',
          autoEdit: true,
          ...overrides,
        },
      };
      updateCurrentBoard(
        (board) => {
          const keptNodes = board.nodes.filter(
            (n) =>
              n.data.text.trim() ||
              n.data.theme === 'group' ||
              n.data.mdTitle ||
              n.data.imageUrl ||
              n.data.linkUrl ||
              n.data.childBoardId
          );
          const keptIds = new Set(keptNodes.map((n) => n.id));
          return {
            ...board,
            nodes: [...keptNodes.map((n) => ({ ...n, selected: false })), newNode],
            edges: board.edges.filter((e) => keptIds.has(e.source) && keptIds.has(e.target)),
          };
        },
        true
      );
      return id;
    },
    [updateCurrentBoard]
  );

  const handleCanvasDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement;
      if (!target.classList.contains('react-flow__pane')) return;
      e.preventDefault();
      const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      createNoteAt(pos.x, pos.y);
    },
    [screenToFlowPosition, createNoteAt]
  );

  // 统一处理打开一个本地文本文件内容（.scap / .scapflow.svg / .json / .md）
  const openLoadedTextFile = useCallback(
    async (name: string, content: string, nextFilePath?: string) => {
      const lower = name.toLowerCase();
      if (lower.endsWith('.md')) {
        const center = screenToFlowPosition({
          x: window.innerWidth / 2,
          y: window.innerHeight / 2,
        });
        const title = name.replace(/\.md$/i, '');
        createNoteAt(center.x - 120, center.y - 80, {
          text: content,
          theme: 'paper',
          mdTitle: title,
          mdSourcePath: nextFilePath || name,
          mdCollapsed: false,
          autoEdit: false,
        });
        showToast(`已嵌入 Markdown 笔记：${title}`);
        return;
      }

      // 在 Tauri 原生 App 中，若当前窗口已有内容且打开的是磁盘文件，直接像 Scapple 一样开独立新窗口
      const tauriInvoke = getTauriInvoke();
      const hasContent = currentBoard.nodes.length > 0;
      if (tauriInvoke && nextFilePath && hasContent) {
        try {
          await tauriInvoke('open_new_window', { filePath: nextFilePath, title: name });
          return;
        } catch {
          // 回退到当前窗口加载
        }
      }

      try {
        let parsed: WorkspaceDocument | null = null;
        let saveablePath: string | undefined;
        if (lower.endsWith('.scap')) {
          parsed = parseScappleXml(content, name.replace(/\.scap$/i, ''));
        } else if (lower.endsWith('.svg')) {
          parsed = parseScapflowSvg(content);
          saveablePath = nextFilePath;
        } else {
          const json = JSON.parse(content) as WorkspaceDocument;
          if (json.version === 1 && json.boards && json.boards[json.rootBoardId]) {
            parsed = json;
          }
        }
        if (parsed) {
          loadDocumentIntoCurrentWindow(parsed, `已打开：${name}`, saveablePath);
        } else {
          showToast('文件格式不匹配或不包含 ScapFlow 数据');
        }
      } catch {
        showToast('读取文件失败');
      }
    },
    [createNoteAt, currentBoard.nodes.length, loadDocumentIntoCurrentWindow, screenToFlowPosition, showToast]
  );

  // 打开本地文件（Tauri 下调原生 macOS 打开对话框，浏览器下用文件选择器）
  const handleTriggerOpenFile = useCallback(async () => {
    const tauriInvoke = getTauriInvoke();
    if (tauriInvoke) {
      try {
        const result = await tauriInvoke<{ path: string; name: string; content: string } | null>(
          'pick_and_read_file'
        );
        if (result) {
          await openLoadedTextFile(result.name, result.content, result.path);
        }
        return;
      } catch {
        // 降级到浏览器 input
      }
    }
    fileInputRef.current?.click();
  }, [openLoadedTextFile]);

  // 保存为自包含可预览 .scapflow.svg（Tauri 下支持 ⌘S 原地保存或弹出原生保存框）
  const handleExportSvg = useCallback(async () => {
    const svg = exportWorkspaceToScapflowSvg(doc, currentBoardId);
    const defaultName = `${doc.boards[doc.rootBoardId]?.title || 'scapflow'}.scapflow.svg`;
    const tauriInvoke = getTauriInvoke();

    if (tauriInvoke) {
      try {
        if (filePath && filePath.toLowerCase().endsWith('.svg')) {
          await tauriInvoke('write_file_direct', { path: filePath, content: svg });
          showToast(`已保存：${filePath.split('/').pop()}`);
          return;
        }
        const saved = await tauriInvoke<{ path: string; name: string } | null>('save_file_dialog', {
          defaultName,
          content: svg,
        });
        if (saved) {
          setFilePath(saved.path);
          showToast(`已保存：${saved.name}`);
        }
        return;
      } catch {
        // 降级到浏览器下载
      }
    }

    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultName;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已保存 .scapflow.svg（Finder 按空格可直接预览）');
  }, [currentBoardId, doc, filePath, showToast]);

  // 节点文本更新（同时同步子画布标题）
  const handleNodeTextChange = useCallback(
    (nodeId: string, text: string) => {
      setDoc((prev) => {
        const board = prev.boards[currentBoardId];
        if (!board) return prev;
        pushUndoSnapshot(board);
        let childBoardIdToRename: string | undefined;
        const nextNodes = board.nodes.map((n) => {
          if (n.id !== nodeId) return n;
          childBoardIdToRename = n.data.childBoardId;
          return { ...n, data: { ...n.data, text } };
        });
        const nextBoards: Record<string, BoardData> = {
          ...prev.boards,
          [currentBoardId]: { ...board, nodes: nextNodes },
        };
        if (childBoardIdToRename && nextBoards[childBoardIdToRename]) {
          const firstLine = text.split('\n')[0].trim() || '子画布';
          nextBoards[childBoardIdToRename] = {
            ...nextBoards[childBoardIdToRename],
            title: firstLine,
          };
        }
        return { ...prev, updatedAt: Date.now(), boards: nextBoards };
      });
    },
    [currentBoardId, pushUndoSnapshot]
  );

  // 静默清理退出编辑时无任何内容的空便签（Scapple 同款体验）
  const handleDeleteEmptyNode = useCallback(
    (nodeId: string) => {
      updateCurrentBoard((board) => ({
        ...board,
        nodes: board.nodes.filter((n) => n.id !== nodeId),
        edges: board.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
      }));
    },
    [updateCurrentBoard]
  );

  const handleFinishAutoEdit = useCallback(
    (nodeId: string) => {
      updateCurrentBoard((board) => ({
        ...board,
        nodes: board.nodes.map((n) =>
          n.id === nodeId ? { ...n, data: { ...n.data, autoEdit: false } } : n
        ),
      }));
    },
    [updateCurrentBoard]
  );

  // 将节点设为子画布或直接进入子画布
  const handleEnterOrConvertChildBoard = useCallback(
    (nodeId: string) => {
      const node = currentBoard.nodes.find((n) => n.id === nodeId);
      if (!node) return;
      if (node.data.childBoardId && doc.boards[node.data.childBoardId]) {
        navigateToBoard(node.data.childBoardId);
        return;
      }
      const newBoardId = makeId('board');
      const title = (node.data.text || '').split('\n')[0].trim() || '未命名子画布';
      const newBoard: BoardData = {
        id: newBoardId,
        title,
        parentId: currentBoardId,
        parentNodeId: nodeId,
        nodes: [
          {
            id: makeId('node'),
            type: 'scappleNote',
            position: { x: 180, y: 140 },
            data: {
              text: `${title}\n双击空白处继续展开这一层的思路`,
              theme: 'paper',
            },
          },
        ],
        edges: [],
      };
      setDoc((prev) => {
        const board = prev.boards[currentBoardId];
        if (!board) return prev;
        pushUndoSnapshot(board);
        return {
          ...prev,
          updatedAt: Date.now(),
          boards: {
            ...prev.boards,
            [currentBoardId]: {
              ...board,
              nodes: board.nodes.map((n) =>
                n.id === nodeId ? { ...n, data: { ...n.data, childBoardId: newBoardId } } : n
              ),
            },
            [newBoardId]: newBoard,
          },
        };
      });
      setCurrentBoardId(newBoardId);
      showToast(`已创建并进入子画布「${title}」`);
      window.setTimeout(() => fitView({ padding: 0.25, duration: 220 }), 40);
    },
    [currentBoard.nodes, currentBoardId, doc.boards, fitView, navigateToBoard, pushUndoSnapshot, showToast]
  );

  // 向右延伸新节点（Tab 快捷键）
  const handleBranchNode = useCallback(
    (sourceId: string) => {
      const source = currentBoard.nodes.find((n) => n.id === sourceId);
      if (!source) return;
      const newNodeId = makeId('node');
      const newNode: ScappleNode = {
        id: newNodeId,
        type: 'scappleNote',
        position: { x: source.position.x + 240, y: source.position.y },
        selected: true,
        data: { text: '', theme: 'plain', autoEdit: true },
      };
      const newEdge: ScappleEdge = {
        id: makeId('edge'),
        source: sourceId,
        target: newNodeId,
        type: 'scappleEdge',
        data: { curve: 'smoothstep', lineStyle: 'solid', arrowMode: 'end' },
      };
      updateCurrentBoard(
        (board) => ({
          ...board,
          nodes: [...board.nodes.map((n) => ({ ...n, selected: false })), newNode],
          edges: [...board.edges, newEdge],
        }),
        true
      );
    },
    [currentBoard.nodes, updateCurrentBoard]
  );

  // 向下堆叠新建同级节点（⌘+Enter）
  const handleStackNodeBelow = useCallback(
    (sourceId: string) => {
      const source = currentBoard.nodes.find((n) => n.id === sourceId);
      if (!source) return;
      const newNodeId = makeId('node');
      const newNode: ScappleNode = {
        id: newNodeId,
        type: 'scappleNote',
        position: { x: source.position.x, y: source.position.y + 92 },
        selected: true,
        data: { text: '', theme: source.data.theme === 'group' ? 'paper' : source.data.theme, autoEdit: true },
      };
      updateCurrentBoard(
        (board) => ({
          ...board,
          nodes: [...board.nodes.map((n) => ({ ...n, selected: false })), newNode],
        }),
        true
      );
    },
    [currentBoard.nodes, updateCurrentBoard]
  );

  const handleChangeNodesTheme = useCallback(
    (nodeIds: string[], theme: NodeTheme) => {
      const idSet = new Set(nodeIds);
      updateCurrentBoard(
        (board) => ({
          ...board,
          nodes: board.nodes.map((n) => (idSet.has(n.id) ? { ...n, data: { ...n.data, theme } } : n)),
        }),
        true
      );
    },
    [updateCurrentBoard]
  );

  const handleSaveNodeLink = useCallback(
    (nodeId: string, rawUrl: string) => {
      const trimmed = rawUrl.trim();
      if (!trimmed) {
        updateCurrentBoard(
          (board) => ({
            ...board,
            nodes: board.nodes.map((n) =>
              n.id === nodeId ? { ...n, data: { ...n.data, linkUrl: undefined, linkTitle: undefined } } : n
            ),
          }),
          true
        );
        showToast('已移除链接');
        return;
      }
      const url = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      let title = trimmed;
      try {
        title = new URL(url).hostname.replace(/^www\./, '');
      } catch {
        // 保留原始输入
      }
      updateCurrentBoard(
        (board) => ({
          ...board,
          nodes: board.nodes.map((n) =>
            n.id === nodeId ? { ...n, data: { ...n.data, linkUrl: url, linkTitle: title } } : n
          ),
        }),
        true
      );
      showToast('已保存链接');
    },
    [updateCurrentBoard, showToast]
  );

  const handleDeleteNodes = useCallback(
    (nodeIds: string[]) => {
      const idSet = new Set(nodeIds);
      updateCurrentBoard(
        (board) => ({
          ...board,
          nodes: board.nodes.filter((n) => !idSet.has(n.id)),
          edges: board.edges.filter((e) => !idSet.has(e.source) && !idSet.has(e.target)),
        }),
        true
      );
    },
    [updateCurrentBoard]
  );

  // 多选对齐 & Scapple 垂直紧贴堆叠
  const handleAlignNodes = useCallback(
    (nodeIds: string[], mode: AlignAction) => {
      const idSet = new Set(nodeIds);
      updateCurrentBoard((board) => {
        const targets = board.nodes.filter((n) => idSet.has(n.id));
        if (targets.length < 2) return board;

        const nextPos = new Map<string, { x: number; y: number }>();

        if (mode === 'left') {
          const minX = Math.min(...targets.map((n) => n.position.x));
          targets.forEach((n) => nextPos.set(n.id, { x: minX, y: n.position.y }));
        } else if (mode === 'top') {
          const minY = Math.min(...targets.map((n) => n.position.y));
          targets.forEach((n) => nextPos.set(n.id, { x: n.position.x, y: minY }));
        } else if (mode === 'centerX') {
          const avgCx =
            targets.reduce((sum, n) => sum + n.position.x + (n.measured?.width ?? 100) / 2, 0) /
            targets.length;
          targets.forEach((n) => {
            const w = n.measured?.width ?? 100;
            nextPos.set(n.id, { x: Math.round(avgCx - w / 2), y: n.position.y });
          });
        } else if (mode === 'stackVertical') {
          const sorted = [...targets].sort((a, b) => a.position.y - b.position.y);
          const baseX = sorted[0].position.x;
          let cursorY = sorted[0].position.y;
          sorted.forEach((n) => {
            nextPos.set(n.id, { x: baseX, y: Math.round(cursorY) });
            cursorY += (n.measured?.height ?? 28) + 6;
          });
        }

        return {
          ...board,
          nodes: board.nodes.map((n) => (nextPos.has(n.id) ? { ...n, position: nextPos.get(n.id)! } : n)),
        };
      }, true);
      showToast(mode === 'stackVertical' ? '已垂直紧贴堆叠' : '已对齐选中节点');
    },
    [updateCurrentBoard, showToast]
  );

  // 一键给选中节点套细黑分组框
  const handleWrapNodesInGroup = useCallback(
    (nodeIds: string[]) => {
      const idSet = new Set(nodeIds);
      updateCurrentBoard((board) => {
        const targets = board.nodes.filter((n) => idSet.has(n.id) && n.data.theme !== 'group');
        if (targets.length === 0) return board;
        const pad = 22;
        const minX = Math.min(...targets.map((n) => n.position.x)) - pad;
        const minY = Math.min(...targets.map((n) => n.position.y)) - pad;
        const maxX = Math.max(...targets.map((n) => n.position.x + (n.measured?.width ?? 120))) + pad;
        const maxY = Math.max(...targets.map((n) => n.position.y + (n.measured?.height ?? 32))) + pad + 18;
        const width = Math.round(maxX - minX);
        const height = Math.round(maxY - minY);

        const groupNode: ScappleNode = {
          id: makeId('group'),
          type: 'scappleNote',
          position: { x: Math.round(minX), y: Math.round(minY) },
          style: { width, height },
          zIndex: -1,
          selected: true,
          data: {
            text: '',
            theme: 'group',
            boxWidth: width,
            boxHeight: height,
            autoEdit: true,
          },
        };
        return {
          ...board,
          nodes: [groupNode, ...board.nodes.map((n) => ({ ...n, selected: false }))],
        };
      }, true);
      showToast('已套上细黑分组框');
    },
    [updateCurrentBoard, showToast]
  );

  // 一键将多选节点打包收进一个新子画布（内部连线迁移，外部连线自动重连到门户节点）
  const handlePackNodesToSubBoard = useCallback(
    (nodeIds: string[]) => {
      const idSet = new Set(nodeIds);
      const targets = currentBoard.nodes.filter((n) => idSet.has(n.id));
      if (targets.length < 2) return;

      const minX = Math.min(...targets.map((n) => n.position.x));
      const minY = Math.min(...targets.map((n) => n.position.y));
      const avgX = Math.round(targets.reduce((s, n) => s + n.position.x, 0) / targets.length);
      const avgY = Math.round(targets.reduce((s, n) => s + n.position.y, 0) / targets.length);

      const newBoardId = makeId('board');
      const portalId = makeId('node');
      const firstTitle = (targets[0].data.text || '').split('\n')[0].trim() || '打包子画布';
      const boardTitle = `${firstTitle} 等`;

      const innerNodes: ScappleNode[] = targets.map((n) => ({
        ...n,
        selected: false,
        position: {
          x: Math.round(n.position.x - minX + 120),
          y: Math.round(n.position.y - minY + 100),
        },
      }));

      const innerEdges: ScappleEdge[] = [];
      const outerEdges: ScappleEdge[] = [];
      const seenExternal = new Set<string>();

      for (const e of currentBoard.edges) {
        const srcIn = idSet.has(e.source);
        const tgtIn = idSet.has(e.target);
        if (srcIn && tgtIn) {
          innerEdges.push(e);
        } else if (srcIn || tgtIn) {
          const nextSrc = srcIn ? portalId : e.source;
          const nextTgt = tgtIn ? portalId : e.target;
          const pairKey = `${nextSrc}::${nextTgt}`;
          if (!seenExternal.has(pairKey)) {
            seenExternal.add(pairKey);
            outerEdges.push({ ...e, source: nextSrc, target: nextTgt });
          }
        } else {
          outerEdges.push(e);
        }
      }

      const portalNode: ScappleNode = {
        id: portalId,
        type: 'scappleNote',
        position: { x: avgX, y: avgY },
        selected: true,
        data: {
          text: boardTitle,
          theme: 'sky',
          childBoardId: newBoardId,
        },
      };

      const newBoard: BoardData = {
        id: newBoardId,
        title: boardTitle,
        parentId: currentBoardId,
        parentNodeId: portalId,
        nodes: innerNodes,
        edges: innerEdges,
      };

      setDoc((prev) => {
        const board = prev.boards[currentBoardId];
        if (!board) return prev;
        pushUndoSnapshot(board);
        return {
          ...prev,
          updatedAt: Date.now(),
          boards: {
            ...prev.boards,
            [currentBoardId]: {
              ...board,
              nodes: [...board.nodes.filter((n) => !idSet.has(n.id)), portalNode],
              edges: outerEdges,
            },
            [newBoardId]: newBoard,
          },
        };
      });
      showToast(`已将 ${targets.length} 个节点打包进子画布「${boardTitle}」`);
    },
    [currentBoard.edges, currentBoard.nodes, currentBoardId, pushUndoSnapshot, showToast]
  );

  // 节点拖边缩放尺寸持久化
  const handleResizeNode = useCallback(
    (nodeId: string, width: number, height: number) => {
      updateCurrentBoard(
        (board) => ({
          ...board,
          nodes: board.nodes.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  style: { ...n.style, width, height: n.data.theme === 'group' ? height : undefined },
                  data: { ...n.data, boxWidth: width, boxHeight: height },
                }
              : n
          ),
        }),
        true
      );
    },
    [updateCurrentBoard]
  );

  // 点击 [[双链]] 时：若匹配本地笔记库则直接展开插入并连线；若匹配画布已有节点则自动连线
  const handleOpenWikilink = useCallback(
    async (fromNodeId: string, linkTitle: string) => {
      const fromNode = currentBoard.nodes.find((n) => n.id === fromNodeId);
      const lower = linkTitle.trim().toLowerCase();

      // 1. 先检查当前画布是否已有同名节点
      const existingNode = currentBoard.nodes.find((n) => {
        if (n.id === fromNodeId) return false;
        const t = (n.data.mdTitle || n.data.text.split('\n')[0] || '').trim().toLowerCase();
        return t === lower;
      });
      if (existingNode) {
        toggleOrCreateEdge(fromNodeId, existingNode.id, 'dashed');
        return;
      }

      // 2. 再检查本地挂载笔记库
      const matchedVault = vaultFiles.find(
        (f) => f.name.replace(/\.md$/i, '').trim().toLowerCase() === lower
      );
      if (matchedVault && fromNode) {
        try {
          const content = await matchedVault.readText();
          const newId = createNoteAt(fromNode.position.x + 280, fromNode.position.y, {
            text: content,
            theme: 'paper',
            mdTitle: matchedVault.name.replace(/\.md$/i, ''),
            mdSourcePath: matchedVault.relativePath,
            mdCollapsed: false,
            autoEdit: false,
          });
          toggleOrCreateEdge(fromNodeId, newId, 'dashed');
          showToast(`已通过双链展开本地笔记：${linkTitle}`);
          return;
        } catch {
          showToast('读取该双链笔记失败');
          return;
        }
      }

      // 3. 都没找到则新建同名便签并连线
      if (fromNode) {
        const newId = createNoteAt(fromNode.position.x + 240, fromNode.position.y, {
          text: linkTitle,
          theme: 'plain',
          autoEdit: false,
        });
        toggleOrCreateEdge(fromNodeId, newId, 'dashed');
        showToast(`已新建双链节点：${linkTitle}`);
      }
    },
    [createNoteAt, currentBoard.nodes, showToast, toggleOrCreateEdge, vaultFiles]
  );

  // 连线原位标注 & 拐点微调回调
  const handleUpdateEdge = useCallback(
    (
      edgeId: string,
      patch: Partial<{
        curve: EdgeCurve;
        lineStyle: EdgeLineStyle;
        arrowMode: EdgeArrowMode;
        label: string;
        bendOffset: number | undefined;
        autoEditLabel: boolean;
      }>
    ) => {
      updateCurrentBoard(
        (board) => ({
          ...board,
          edges: board.edges.map((e) =>
            e.id === edgeId
              ? {
                  ...e,
                  data: {
                    curve: e.data?.curve ?? 'smoothstep',
                    lineStyle: e.data?.lineStyle ?? 'solid',
                    arrowMode: e.data?.arrowMode ?? 'end',
                    ...e.data,
                    ...patch,
                  },
                }
              : e
          ),
        }),
        patch.autoEditLabel === undefined && patch.bendOffset === undefined
      );
    },
    [updateCurrentBoard]
  );

  const handleEdgeLabelChange = useCallback(
    (edgeId: string, label: string) => {
      handleUpdateEdge(edgeId, { label: label || undefined, autoEditLabel: false });
    },
    [handleUpdateEdge]
  );

  const handleFinishAutoEditLabel = useCallback(
    (edgeId: string) => {
      updateCurrentBoard((board) => ({
        ...board,
        edges: board.edges.map((e) =>
          e.id === edgeId && e.data ? { ...e, data: { ...e.data, autoEditLabel: false } } : e
        ),
      }));
    },
    [updateCurrentBoard]
  );

  const handleEdgeBendChange = useCallback(
    (edgeId: string, bendOffset: number | undefined) => {
      updateCurrentBoard((board) => ({
        ...board,
        edges: board.edges.map((e) =>
          e.id === edgeId && e.data ? { ...e, data: { ...e.data, bendOffset } } : e
        ),
      }));
    },
    [updateCurrentBoard]
  );

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      updateCurrentBoard(
        (board) => ({
          ...board,
          edges: board.edges.filter((e) => e.id !== edgeId),
        }),
        true
      );
    },
    [updateCurrentBoard]
  );

  // 撤销 / 重做
  const canUndo = (historyPast[currentBoardId]?.length ?? 0) > 0;
  const canRedo = (historyFuture[currentBoardId]?.length ?? 0) > 0;

  const handleUndo = useCallback(() => {
    const past = historyPast[currentBoardId] ?? [];
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setHistoryPast((prev) => ({ ...prev, [currentBoardId]: past.slice(0, -1) }));
    setHistoryFuture((prev) => ({
      ...prev,
      [currentBoardId]: [...(prev[currentBoardId] ?? []), currentBoard],
    }));
    setDoc((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      boards: { ...prev.boards, [currentBoardId]: previous },
    }));
    showToast('已撤销');
  }, [currentBoard, currentBoardId, historyPast, showToast]);

  const handleRedo = useCallback(() => {
    const future = historyFuture[currentBoardId] ?? [];
    if (future.length === 0) return;
    const next = future[future.length - 1];
    setHistoryFuture((prev) => ({ ...prev, [currentBoardId]: future.slice(0, -1) }));
    setHistoryPast((prev) => ({
      ...prev,
      [currentBoardId]: [...(prev[currentBoardId] ?? []), currentBoard],
    }));
    setDoc((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      boards: { ...prev.boards, [currentBoardId]: next },
    }));
    showToast('已重做');
  }, [currentBoard, currentBoardId, historyFuture, showToast]);

  // 全选当前画布全部节点（⌘A）
  const handleSelectAll = useCallback(() => {
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      (active as HTMLInputElement | HTMLTextAreaElement).select();
      return;
    }
    updateCurrentBoard((board) => ({
      ...board,
      nodes: board.nodes.map((n) => ({ ...n, selected: true })),
    }));
  }, [updateCurrentBoard]);

  // 顶部 Scapple 风格文档面板：修改文档名并同步重命名磁盘文件
  const handleCommitDocumentTitle = useCallback(
    async (rawName: string) => {
      const trimmed = rawName.trim();
      if (!trimmed) return;
      const displayTitle = trimmed.replace(/\.scapflow\.svg$/i, '').replace(/\.svg$/i, '').replace(/\.scap$/i, '');

      const nextDoc: WorkspaceDocument = {
        ...doc,
        updatedAt: Date.now(),
        boards: {
          ...doc.boards,
          [doc.rootBoardId]: {
            ...doc.boards[doc.rootBoardId],
            title: displayTitle || '未命名画布',
          },
        },
      };
      setDoc(nextDoc);

      const tauriInvoke = getTauriInvoke();
      if (tauriInvoke && currentDirPath) {
        try {
          const svg = exportWorkspaceToScapflowSvg(nextDoc, currentBoardId);
          const saved = await tauriInvoke<{ path: string; name: string }>('save_or_move_document', {
            oldPath: filePath ?? null,
            dirPath: currentDirPath,
            fileName: trimmed,
            content: svg,
          });
          setFilePath(saved.path);
          showToast(`已重命名并保存：${saved.name}`);
          return;
        } catch {
          showToast('重命名本地文件失败');
          return;
        }
      }
      showToast(`已更新名称：${displayTitle}`);
    },
    [currentBoardId, currentDirPath, doc, filePath, showToast]
  );

  // 顶部 Scapple 风格文档面板：选择保存文件夹（Where）
  const handlePickSaveFolder = useCallback(async () => {
    const tauriInvoke = getTauriInvoke();
    if (!tauriInvoke) {
      await handleExportSvg();
      return;
    }
    try {
      const folder = await tauriInvoke<string | null>('pick_folder');
      if (!folder) return;
      const svg = exportWorkspaceToScapflowSvg(doc, currentBoardId);
      const saved = await tauriInvoke<{ path: string; name: string }>('save_or_move_document', {
        oldPath: filePath ?? null,
        dirPath: folder,
        fileName: titleNameDraft.trim() || windowTitle,
        content: svg,
      });
      setFilePath(saved.path);
      showToast(`已保存到：${folder.split('/').pop()}/${saved.name}`);
    } catch {
      showToast('更改保存文件夹失败');
    }
  }, [currentBoardId, doc, filePath, handleExportSvg, showToast, titleNameDraft, windowTitle]);

  // 打开顶部标题下拉面板时自动聚焦 Name 输入框
  useEffect(() => {
    if (titlePopoverOpen && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [titlePopoverOpen]);

  // 全局快捷键 + 粘贴 URL/图片/文本
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;
      const inInput =
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          (active as HTMLElement).isContentEditable);
      if (inInput) return;

      if (e.code === 'Space' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (!e.repeat) setIsSpacePanning(true);
        return;
      }

      const mod = e.metaKey || e.ctrlKey;

      if (!nativeMac && mod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewDocument();
        return;
      }

      if (!nativeMac && mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        handleTriggerOpenFile();
        return;
      }

      if (!nativeMac && mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleExportSvg();
        return;
      }

      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        handleSelectAll();
        return;
      }

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (e.key === 'Tab' && singleSelectedNode) {
        e.preventDefault();
        handleBranchNode(singleSelectedNode.id);
        return;
      }

      if (mod && e.key === 'Enter' && singleSelectedNode) {
        e.preventDefault();
        handleStackNodeBelow(singleSelectedNode.id);
        return;
      }

      if (mod && e.key === 'ArrowDown' && singleSelectedNode) {
        e.preventDefault();
        handleEnterOrConvertChildBoard(singleSelectedNode.id);
        return;
      }

      if (mod && e.key === 'ArrowUp' && currentBoard.parentId) {
        e.preventDefault();
        navigateToBoard(currentBoard.parentId);
        return;
      }

      if (mod && e.key.toLowerCase() === 'g' && singleSelectedNode) {
        e.preventDefault();
        handleEnterOrConvertChildBoard(singleSelectedNode.id);
        return;
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      const active = document.activeElement;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return;

      const items = e.clipboardData?.items;
      if (!items) return;

      const center = screenToFlowPosition({
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      });

      // 优先检查粘贴图片
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (!file) continue;
          e.preventDefault();
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              createNoteAt(center.x, center.y, {
                text: '',
                imageUrl: reader.result,
                autoEdit: false,
              });
              showToast('已粘贴内嵌图片');
            }
          };
          reader.readAsDataURL(file);
          return;
        }
      }

      // 检查文本或超链接
      const text = e.clipboardData?.getData('text/plain')?.trim();
      if (text) {
        e.preventDefault();
        if (isUrl(text)) {
          const host = new URL(text).hostname.replace(/^www\./, '');
          createNoteAt(center.x, center.y, {
            text: host,
            linkUrl: text,
            linkTitle: host,
            autoEdit: false,
          });
          showToast('已粘贴超链接卡片');
        } else {
          createNoteAt(center.x, center.y, {
            text,
            autoEdit: false,
          });
          showToast('已粘贴为便签');
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpacePanning(false);
      }
    };

    const onWindowBlur = () => {
      setIsSpacePanning(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('paste', onPaste);
    };
  }, [
    createNoteAt,
    currentBoard.parentId,
    handleBranchNode,
    handleEnterOrConvertChildBoard,
    handleRedo,
    handleStackNodeBelow,
    handleUndo,
    navigateToBoard,
    screenToFlowPosition,
    showToast,
    singleSelectedNode,
  ]);

  const handleToggleMdCollapsed = useCallback(
    (nodeId: string) => {
      updateCurrentBoard((board) => ({
        ...board,
        nodes: board.nodes.map((n) =>
          n.id === nodeId
            ? { ...n, data: { ...n.data, mdCollapsed: !n.data.mdCollapsed } }
            : n
        ),
      }));
    },
    [updateCurrentBoard]
  );

  // 递归扫描本地笔记目录（原生 Swift 走 NSOpenPanel，浏览器走 File System Access API）
  const handlePickDirectory = useCallback(async () => {
    if (nativeMac) {
      postNativeMac({ type: 'pick-vault-folder' });
      return;
    }
    const picker = (window as unknown as {
      showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
    }).showDirectoryPicker;

    if (!picker) {
      mdInputRef.current?.click();
      return;
    }

    try {
      const dirHandle = await picker();
      const collected: VaultFileEntry[] = [];

      async function walk(handle: FileSystemDirectoryHandle, prefix: string) {
        const iter = (handle as unknown as {
          values: () => AsyncIterable<FileSystemHandle>;
        }).values();
        for await (const entry of iter) {
          if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
          const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
          if (entry.kind === 'directory') {
            await walk(entry as FileSystemDirectoryHandle, rel);
          } else if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.md')) {
            const fileHandle = entry as FileSystemFileHandle;
            collected.push({
              name: entry.name,
              relativePath: rel,
              readText: async () => (await fileHandle.getFile()).text(),
            });
          }
        }
      }

      await walk(dirHandle, '');
      collected.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
      setVaultName(dirHandle.name);
      setVaultFiles(collected);
      showToast(`已挂载「${dirHandle.name}」，索引 ${collected.length} 篇 Markdown 笔记`);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        showToast('未能挂载目录，可直接选 .md 文件或拖入画布');
      }
    }
  }, [showToast]);

  // 从抽屉点击插入一篇本地 Markdown 笔记到画布中央
  const handleInsertVaultMd = useCallback(
    async (entry: VaultFileEntry) => {
      try {
        const content = await entry.readText();
        const center = screenToFlowPosition({
          x: window.innerWidth / 2 + (Math.random() * 60 - 30),
          y: window.innerHeight / 2 + (Math.random() * 60 - 30),
        });
        const title = entry.name.replace(/\.md$/i, '');
        createNoteAt(center.x - 120, center.y - 80, {
          text: content,
          theme: 'paper',
          mdTitle: title,
          mdSourcePath: entry.relativePath,
          mdCollapsed: false,
          autoEdit: false,
        });
        showToast(`已嵌入笔记：${title}`);
      } catch {
        showToast('读取该 Markdown 文件失败');
      }
    },
    [createNoteAt, screenToFlowPosition, showToast]
  );

  // 通过文件选择器多选 .md 文件嵌入画布
  const handlePickMdFilesChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      if (files.length === 0) return;
      const center = screenToFlowPosition({
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      });
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const content = await file.text();
        const title = file.name.replace(/\.md$/i, '');
        createNoteAt(center.x - 120 + i * 36, center.y - 80 + i * 28, {
          text: content,
          theme: 'paper',
          mdTitle: title,
          mdSourcePath: file.name,
          mdCollapsed: false,
          autoEdit: false,
        });
      }
      showToast(`已嵌入 ${files.length} 篇本地 Markdown 笔记`);
      e.target.value = '';
    },
    [createNoteAt, screenToFlowPosition, showToast]
  );

  // 拖入外部 .scap / .scapflow.svg / 图片 / 多个 .md 文件
  const handleDropFile = useCallback(
    async (e: React.DragEvent<HTMLDivElement>) => {
      const files = Array.from(e.dataTransfer.files ?? []);
      if (files.length === 0) return;
      e.preventDefault();
      const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const first = files[0];

      if (first.name.endsWith('.scap')) {
        const content = await first.text();
        const parsed = parseScappleXml(content, first.name.replace(/\.scap$/i, ''));
        loadDocumentIntoCurrentWindow(parsed, `已打开：${first.name}`);
        return;
      }

      if (first.name.endsWith('.svg')) {
        const content = await first.text();
        const parsed = parseScapflowSvg(content);
        if (parsed) {
          loadDocumentIntoCurrentWindow(parsed, `已打开：${first.name}`);
        } else {
          showToast('该 SVG 不包含 ScapFlow 编辑数据');
        }
        return;
      }

      let offset = 0;
      for (const file of files) {
        if (file.type.startsWith('image/')) {
          const reader = new FileReader();
          const dropOffset = offset;
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              createNoteAt(pos.x + dropOffset, pos.y + dropOffset, {
                text: file.name.replace(/\.[^.]+$/, ''),
                imageUrl: reader.result,
                theme: 'paper',
                autoEdit: false,
              });
            }
          };
          reader.readAsDataURL(file);
          offset += 32;
        } else if (file.name.toLowerCase().endsWith('.md') || file.type === 'text/plain') {
          const content = await file.text();
          const title = file.name.replace(/\.md$/i, '');
          createNoteAt(pos.x + offset, pos.y + offset, {
            text: content,
            theme: 'paper',
            mdTitle: title,
            mdSourcePath: file.name,
            mdCollapsed: false,
            autoEdit: false,
          });
          offset += 36;
        }
      }
      if (offset > 0) {
        showToast(`已嵌入 ${files.length} 个本地文件`);
      }
    },
    [createNoteAt, fitView, screenToFlowPosition, showToast]
  );

  // 打开 .scapflow.svg / .scap / .json / .md 文件（浏览器回退用）
  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      openLoadedTextFile(file.name, String(reader.result));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // 复制 Markdown 大纲到剪贴板
  const handleCopyMarkdown = useCallback(async () => {
    const md = exportWorkspaceToMarkdown(doc);
    try {
      await navigator.clipboard.writeText(md);
      showToast('已复制整份画布（含子画布）为 Markdown 大纲');
    } catch {
      showToast('复制失败，请检查剪贴板权限');
    }
  }, [doc, showToast]);

  // 原生 Swift NSDocument 桥接接收器（加载文件 / 菜单快捷键 / 本地笔记库）
  useEffect(() => {
    if (!nativeMac) return;
    const win = window as unknown as {
      __scapflowNativeReceive?: (msg: Record<string, unknown>) => void;
    };

    win.__scapflowNativeReceive = (msg) => {
      const type = msg.type as string;
      if (type === 'recent-files') {
        const list = (msg.files as Array<{ name: string; path: string; folder: string }>) ?? [];
        setRecentFiles(list);
      } else if (type === 'init-blank') {
        const title = (msg.title as string) || '未命名画布';
        nativeDirtyReadyRef.current = false;
        const blank = createBlankWorkspace(title);
        loadDocumentIntoCurrentWindow(blank, undefined, undefined);
        window.setTimeout(() => {
          nativeDirtyReadyRef.current = true;
        }, 450);
      } else if (type === 'load-file') {
        const name = (msg.name as string) || '未命名画布';
        const content = (msg.content as string) || '';
        const path = (msg.path as string) || undefined;
        nativeDirtyReadyRef.current = false;
        const lower = name.toLowerCase();
        const trimmed = content.trimStart();
        try {
          let parsed: WorkspaceDocument | null = null;
          if (lower.endsWith('.scap') || trimmed.includes('<ScappleDocument')) {
            parsed = parseScappleXml(content, name.replace(/\.scap$/i, ''));
          } else if (
            lower.endsWith('.slate') ||
            lower.endsWith('.scapflow') ||
            lower.endsWith('.svg') ||
            trimmed.includes('<svg') ||
            trimmed.includes('id="scapflow-data"')
          ) {
            parsed = parseScapflowSvg(content);
          } else {
            const json = JSON.parse(content) as WorkspaceDocument;
            if (json.version === 1 && json.boards && json.boards[json.rootBoardId]) {
              parsed = json;
            }
          }
          if (parsed) {
            loadDocumentIntoCurrentWindow(parsed, undefined, path);
          } else {
            showToast('该文件不包含 ScapFlow 画布数据');
          }
        } catch {
          showToast('读取画布文件失败');
        }
        window.setTimeout(() => {
          nativeDirtyReadyRef.current = true;
        }, 500);
      } else if (type === 'vault-loaded') {
        const name = (msg.vaultName as string) || '本地笔记库';
        const rawFiles = (msg.files as Array<{ name: string; relativePath: string; fullPath: string }>) ?? [];
        const entries: VaultFileEntry[] = rawFiles.map((f) => ({
          name: f.name,
          relativePath: f.relativePath,
          readText: () =>
            new Promise<string>((resolve) => {
              const reqId = makeId('mdreq');
              pendingMdResolversRef.current.set(reqId, resolve);
              postNativeMac({ type: 'read-md', path: f.fullPath, requestId: reqId });
            }),
        }));
        setVaultName(name);
        setVaultFiles(entries);
        showToast(`已挂载「${name}」，索引 ${entries.length} 篇 Markdown 笔记`);
      } else if (type === 'md-content') {
        const reqId = msg.requestId as string;
        const content = (msg.content as string) || '';
        const resolver = pendingMdResolversRef.current.get(reqId);
        if (resolver) {
          pendingMdResolversRef.current.delete(reqId);
          resolver(content);
        }
      } else if (type === 'menu-action') {
        const action = msg.action as string;
        const active = document.activeElement;
        const inInput =
          active &&
          (active.tagName === 'INPUT' ||
            active.tagName === 'TEXTAREA' ||
            (active as HTMLElement).isContentEditable);

        if (action === 'export-md') handleCopyMarkdown();
        else if (action === 'toggle-vault') setVaultOpen((v) => !v);
        else if (action === 'lang-zh') setLocaleSafe('zh');
        else if (action === 'lang-en') setLocaleSafe('en');
        else if (action === 'select-all') handleSelectAll();
        else if (action === 'undo') {
          if (inInput) document.execCommand('undo');
          else handleUndo();
        } else if (action === 'redo') {
          if (inInput) document.execCommand('redo');
          else handleRedo();
        }
      }
    };

    // 主动告知原生 Swift 壳（仅首次挂载发送一次，避免后续重渲染重复触发 init-blank）
    if (!nativeReadySentRef.current) {
      nativeReadySentRef.current = true;
      postNativeMac({ type: 'ready' });
    }

    return () => {
      delete win.__scapflowNativeReceive;
    };
  }, [
    handleCopyMarkdown,
    handleRedo,
    handleSelectAll,
    handleUndo,
    loadDocumentIntoCurrentWindow,
    nativeMac,
    setLocaleSafe,
    showToast,
  ]);

  // 监听 Tauri 原生菜单栏事件（文件 → 新建/打开/保存）和 Finder 原生拖拽事件
  useEffect(() => {
    const tauriInvoke = getTauriInvoke();
    const internals = (window as unknown as {
      __TAURI_INTERNALS__?: {
        transformCallback?: (cb: (payload: unknown) => void, once?: boolean) => number;
      };
    }).__TAURI_INTERNALS__;

    if (!tauriInvoke || !internals?.transformCallback) return;

    const unlisteners: Array<() => void> = [];

    const registerEvent = async (eventName: string, handler: (payload: unknown) => void) => {
      const cbId = internals.transformCallback!((ev: unknown) => {
        const payload = (ev as { payload?: unknown })?.payload;
        handler(payload);
      });
      try {
        const eventId = await tauriInvoke<number>('plugin:event|listen', {
          event: eventName,
          target: { kind: 'Any' },
          handler: cbId,
        });
        unlisteners.push(() => {
          tauriInvoke('plugin:event|unlisten', { event: eventName, eventId }).catch(() => {});
        });
      } catch {
        // 静默忽略
      }
    };

    registerEvent('menu-action', (action) => {
      const active = document.activeElement;
      const inInput =
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          (active as HTMLElement).isContentEditable);

      if (action === 'open-file') handleTriggerOpenFile();
      else if (action === 'save-file') handleExportSvg();
      else if (action === 'export-md') handleCopyMarkdown();
      else if (action === 'toggle-vault') setVaultOpen((v) => !v);
      else if (action === 'select-all') handleSelectAll();
      else if (action === 'undo') {
        if (inInput) document.execCommand('undo');
        else handleUndo();
      } else if (action === 'redo') {
        if (inInput) document.execCommand('redo');
        else handleRedo();
      }
    });

    registerEvent('tauri://drag-drop', async (payload) => {
      const paths = (payload as { paths?: string[] })?.paths ?? [];
      for (const filePath of paths) {
        const lower = filePath.toLowerCase();
        if (
          lower.endsWith('.scap') ||
          lower.endsWith('.svg') ||
          lower.endsWith('.json') ||
          lower.endsWith('.md')
        ) {
          try {
            const loaded = await tauriInvoke<{ path: string; name: string; content: string }>(
              'read_file_by_path',
              { path: filePath }
            );
            openLoadedTextFile(loaded.name, loaded.content, loaded.path);
          } catch {
            showToast('读取拖入的文件失败');
          }
        }
      }
    });

    return () => {
      unlisteners.forEach((fn) => fn());
    };
  }, [
    handleCopyMarkdown,
    handleExportSvg,
    handleRedo,
    handleSelectAll,
    handleTriggerOpenFile,
    handleUndo,
    openLoadedTextFile,
    showToast,
  ]);

  const handleResetDemo = () => {
    if (!window.confirm('重置为初始示例画布？当前未导出的改动将被覆盖。')) return;
    const fresh = createDemoWorkspace();
    setDoc(fresh);
    setCurrentBoardId(fresh.rootBoardId);
    setHistoryPast({});
    setHistoryFuture({});
    showToast('已恢复示例画布');
    window.setTimeout(() => fitView({ padding: 0.24, duration: 220 }), 50);
  };

  const wikiCandidates = useMemo<WikiSuggestion[]>(() => {
    const seen = new Set<string>();
    const list: WikiSuggestion[] = [];
    for (const f of vaultFiles) {
      const label = f.name.replace(/\.md$/i, '').trim();
      if (!label || seen.has(label.toLowerCase())) continue;
      seen.add(label.toLowerCase());
      list.push({ label, source: 'vault', subtitle: f.relativePath });
    }
    for (const n of currentBoard.nodes) {
      if (n.data.theme === 'group') continue;
      const label = (n.data.mdTitle || n.data.text.split('\n')[0] || '').trim();
      if (!label || seen.has(label.toLowerCase())) continue;
      seen.add(label.toLowerCase());
      list.push({ label, source: 'node' });
    }
    return list;
  }, [vaultFiles, currentBoard.nodes]);

  const nodeActionContextValue = useMemo(
    () => ({
      onTextChange: handleNodeTextChange,
      onDeleteEmptyNode: handleDeleteEmptyNode,
      onFinishAutoEdit: handleFinishAutoEdit,
      onEnterChildBoard: handleEnterOrConvertChildBoard,
      onToggleMdCollapsed: handleToggleMdCollapsed,
      onResizeNode: handleResizeNode,
      onOpenWikilink: handleOpenWikilink,
      wikiCandidates,
    }),
    [
      handleNodeTextChange,
      handleDeleteEmptyNode,
      handleFinishAutoEdit,
      handleEnterOrConvertChildBoard,
      handleToggleMdCollapsed,
      handleResizeNode,
      handleOpenWikilink,
      wikiCandidates,
    ]
  );

  const edgeActionContextValue = useMemo(
    () => ({
      onEdgeLabelChange: handleEdgeLabelChange,
      onFinishAutoEditLabel: handleFinishAutoEditLabel,
      onEdgeBendChange: handleEdgeBendChange,
    }),
    [handleEdgeLabelChange, handleFinishAutoEditLabel, handleEdgeBendChange]
  );

  return (
    <I18nContext.Provider value={i18nValue}>
    <div
      className="app-shell"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={handleDropFile}
    >
      {/* 隐藏文件选择器（仅浏览器环境回退使用） */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".svg,.scap,.json,.md"
        hidden
        onChange={handleImportFile}
      />
      <input
        ref={mdInputRef}
        type="file"
        accept=".md,text/markdown,text/plain"
        multiple
        hidden
        onChange={handlePickMdFilesChange}
      />

      {/* 原生 Popover 快捷键速查（点击底部 ? 呼出） */}
      <div id="shortcuts-popover" popover="auto" className="shortcuts-popover">
        <h3>{t.shortcutsTitle}</h3>
        <ul>
          {t.shortcuts.map(([k, desc]) => (
            <li key={k}>
              <kbd>{k}</kbd>
              <span>{desc}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* 非原生 Swift NSDocument 模式才显示自绘 28px 标题栏；原生模式 100% 交给 macOS 系统标题栏 */}
      {!nativeMac && (
        <header className="mac-titlebar" data-tauri-drag-region>
        <div className="mac-titlebar-trigger-wrap">
          <button
            type="button"
            className={`mac-titlebar-btn ${titlePopoverOpen ? 'is-open' : ''}`}
            onClick={() => {
              setTitleNameDraft(windowTitle);
              setTitlePopoverOpen((v) => !v);
            }}
            title="点击重命名或选择保存文件夹"
          >
            <FileText size={13} className="mac-titlebar-doc-icon" aria-hidden="true" />
            <span className="mac-titlebar-name">{windowTitle}</span>
            <ChevronDown size={12} className="mac-titlebar-chevron" aria-hidden="true" />
          </button>

          {titlePopoverOpen && (
            <>
              <div
                className="doc-popover-backdrop"
                onClick={() => {
                  handleCommitDocumentTitle(titleNameDraft);
                  setTitlePopoverOpen(false);
                }}
              />
              <div className="doc-title-popover" role="dialog" aria-label="文档名称与保存位置">
                <div className="doc-pop-row">
                  <label htmlFor="doc-name-input" className="doc-pop-label">
                    Name:
                  </label>
                  <input
                    id="doc-name-input"
                    ref={titleInputRef}
                    type="text"
                    className="doc-pop-input"
                    value={titleNameDraft}
                    onChange={(e) => setTitleNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleCommitDocumentTitle(titleNameDraft);
                        setTitlePopoverOpen(false);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setTitlePopoverOpen(false);
                      }
                    }}
                  />
                </div>
                <div className="doc-pop-row">
                  <span className="doc-pop-label">Where:</span>
                  <button
                    type="button"
                    className="doc-pop-folder-btn"
                    title={currentDirPath || '点击选择保存文件夹'}
                    onClick={handlePickSaveFolder}
                  >
                    <Folder size={13} className="doc-pop-folder-icon" aria-hidden="true" />
                    <span>{currentDirName}</span>
                    <ChevronDown size={11} className="doc-pop-folder-arrow" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </header>
      )}

      {/* 主无限画布：上方零工具栏遮挡，100% 纯净纸面 */}
      <main
        className={`canvas-stage ${isSpacePanning ? 'is-space-panning' : ''}`}
        onDoubleClick={handleCanvasDoubleClick}
      >
        {/* 仅当钻入子画布时，左上角浮现一枚极简半透明面包屑返回上一层 */}
        {breadcrumbs.length > 1 && (
          <nav className="floating-breadcrumbs" aria-label="子画布层级导航">
            {breadcrumbs.map((b, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <React.Fragment key={b.id}>
                  {idx > 0 && <ChevronRight size={13} className="crumb-sep" aria-hidden="true" />}
                  <button
                    type="button"
                    className={`crumb-btn ${isLast ? 'is-current' : ''}`}
                    aria-current={isLast ? 'page' : undefined}
                    onClick={() => navigateToBoard(b.id)}
                  >
                    {idx === 0 && <Home size={12} aria-hidden="true" />}
                    <span>{b.title}</span>
                  </button>
                </React.Fragment>
              );
            })}
          </nav>
        )}

        {/* 空白画布时的极简克制引导 + 最近打开列表（外层透传鼠标事件，不影响任意处双击新建） */}
        {currentBoard.nodes.length === 0 && (
          <div className="empty-canvas-overlay">
            <div className="empty-canvas-hint">{t.emptyHint}</div>
            <div className="empty-canvas-actions">
              <button
                type="button"
                className="empty-action-btn"
                onClick={() => {
                  if (nativeMac) postNativeMac({ type: 'trigger-open-dialog' });
                  else handleTriggerOpenFile();
                }}
              >
                {t.openFileBtn}
              </button>
              <button
                type="button"
                className="empty-action-btn"
                onClick={() => setVaultOpen(true)}
              >
                {t.mountVaultBtn}
              </button>
            </div>
            {recentFiles.length > 0 && (
              <div className="empty-recent-box">
                <div className="empty-recent-title">{t.recentTitle}</div>
                <ul className="empty-recent-list">
                  {recentFiles.map((item) => (
                    <li key={item.path}>
                      <button
                        type="button"
                        className="empty-recent-item"
                        onClick={() => postNativeMac({ type: 'open-recent', path: item.path })}
                        title={item.path}
                      >
                        <FileText size={13} className="empty-recent-icon" aria-hidden="true" />
                        <span className="empty-recent-name">{item.name}</span>
                        <span className="empty-recent-folder">{item.folder}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <VaultDrawer
          open={vaultOpen}
          vaultName={vaultName}
          files={vaultFiles}
          onClose={() => setVaultOpen(false)}
          onPickDirectory={handlePickDirectory}
          onPickLocalMdFiles={() => mdInputRef.current?.click()}
          onInsertMdFile={handleInsertVaultMd}
        />

        <NodeActionsContext.Provider value={nodeActionContextValue}>
          <EdgeActionsContext.Provider value={edgeActionContextValue}>
            <ReactFlow
              nodes={decoratedNodes}
              edges={decoratedEdges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeDragStart={onNodeDragStart}
              onNodeDrag={onNodeDrag}
              onNodeDragStop={onNodeDragStop}
              onPaneClick={() => pruneEmptyNotes()}
              onNodeClick={(_e, node) => pruneEmptyNotes(node.id)}
              onEdgeDoubleClick={(_e, edge) => {
                handleUpdateEdge(edge.id, { autoEditLabel: true });
              }}
              defaultViewport={{ x: 0, y: 0, zoom: 1 }}
              fitView={currentBoard.nodes.length > 3}
              fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
              zoomOnDoubleClick={false}
              panOnScroll
              panOnDrag={isSpacePanning ? true : [1]}
              selectionOnDrag={!isSpacePanning}
              nodesDraggable={!isSpacePanning}
              nodesConnectable={!isSpacePanning}
              elementsSelectable={!isSpacePanning}
              selectionMode={SelectionMode.Partial}
              deleteKeyCode={['Backspace', 'Delete']}
              minZoom={0.2}
              maxZoom={2.5}
              proOptions={{ hideAttribution: true }}
            />
          </EdgeActionsContext.Provider>
        </NodeActionsContext.Provider>

        <SelectionToolbar
          selectedNodes={
            selectedNodes.length === 1 &&
            !selectedNodes[0].data.text.trim() &&
            selectedNodes[0].data.theme === 'plain' &&
            !selectedNodes[0].data.imageUrl &&
            !selectedNodes[0].data.linkUrl
              ? []
              : selectedNodes
          }
          selectedEdge={singleSelectedEdge}
          onChangeNodesTheme={handleChangeNodesTheme}
          onToggleChildBoard={handleEnterOrConvertChildBoard}
          onSaveNodeLink={handleSaveNodeLink}
          onBranchNode={handleBranchNode}
          onDeleteNodes={handleDeleteNodes}
          onAlignNodes={handleAlignNodes}
          onWrapNodesInGroup={handleWrapNodesInGroup}
          onPackNodesToSubBoard={handlePackNodesToSubBoard}
          onUpdateEdge={handleUpdateEdge}
          onDeleteEdge={handleDeleteEdge}
        />

        {/* 轻提示与屏幕阅读器状态播报 */}
        <div className={`toast-pill ${toast ? 'is-visible' : ''}`} aria-hidden={!toast}>
          {toast}
        </div>
        <p role="status" className="sr-only">
          {toast}
        </p>
      </main>

      {/* Scapple 同款极简底部状态栏（中英文无缝切换 + 100% 锐利缩放复位） */}
      <footer className="status-footer">
        <div className="footer-left">
          <button
            type="button"
            className={`footer-link ${vaultOpen ? 'is-active' : ''}`}
            onClick={() => setVaultOpen((v) => !v)}
            title="⌘⇧B"
          >
            {t.vault}
          </button>
          {!nativeMac && (
            <>
              <button type="button" className="footer-link" onClick={handleTriggerOpenFile}>
                {t.open}
              </button>
              <button type="button" className="footer-link" onClick={handleExportSvg}>
                {t.save}
              </button>
            </>
          )}
          <button
            type="button"
            className="footer-link"
            onClick={handleCopyMarkdown}
            title="⌘⇧M"
          >
            {t.exportMd}
          </button>
        </div>

        <div className="footer-center">
          {t.notesCount(currentBoard.nodes.filter((n) => n.data.theme !== 'group').length)}
        </div>

        <div className="footer-right">
          <label className="zoom-slider-wrap" title={t.zoom}>
            <span>{t.zoom}:</span>
            <input
              type="range"
              min={0.25}
              max={2}
              step={0.05}
              value={Math.min(2, Math.max(0.25, zoom))}
              onChange={(e) => zoomTo(Number(e.target.value), { duration: 0 })}
              aria-label={t.zoom}
            />
          </label>
          <button
            type="button"
            className="footer-reset-btn"
            onClick={() => zoomTo(1, { duration: 160 })}
            onDoubleClick={() => fitView({ padding: 0.12, maxZoom: 1, duration: 200 })}
            title="单击恢复 100%，双击适配全图"
          >
            Reset
          </button>
          <button
            type="button"
            className="footer-help-btn"
            aria-label={t.shortcutsTitle}
            title={t.shortcutsTitle}
            popoverTarget="shortcuts-popover"
          >
            <HelpCircle size={13} aria-hidden="true" />
          </button>
        </div>
      </footer>
    </div>
    </I18nContext.Provider>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <CanvasWorkspace />
    </ReactFlowProvider>
  );
}
