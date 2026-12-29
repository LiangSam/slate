import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import {
  AlignCenterHorizontal,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowLeftRight,
  ArrowRight,
  BoxSelect,
  Check,
  CornerDownRight,
  FolderArchive,
  GitBranch,
  Layers,
  Link2,
  ListCollapse,
  Minus,
  Spline,
  SquareDashed,
  Tag,
  Trash2,
  Waypoints,
  X,
} from 'lucide-react';
import type {
  EdgeArrowMode,
  EdgeCurve,
  EdgeLineStyle,
  NodeTheme,
  ScappleEdge,
  ScappleNode,
} from '../types';

export type AlignAction = 'left' | 'centerX' | 'top' | 'stackVertical';

interface SelectionToolbarProps {
  selectedNodes: ScappleNode[];
  selectedEdge: ScappleEdge | null;
  onChangeNodesTheme: (nodeIds: string[], theme: NodeTheme) => void;
  onToggleChildBoard: (nodeId: string) => void;
  onSaveNodeLink: (nodeId: string, rawUrl: string) => void;
  onBranchNode: (nodeId: string) => void;
  onDeleteNodes: (nodeIds: string[]) => void;
  onAlignNodes: (nodeIds: string[], mode: AlignAction) => void;
  onWrapNodesInGroup: (nodeIds: string[]) => void;
  onPackNodesToSubBoard: (nodeIds: string[]) => void;
  onUpdateEdge: (
    edgeId: string,
    patch: Partial<{
      curve: EdgeCurve;
      lineStyle: EdgeLineStyle;
      arrowMode: EdgeArrowMode;
      label: string;
      autoEditLabel: boolean;
    }>
  ) => void;
  onDeleteEdge: (edgeId: string) => void;
}

const NODE_THEMES: { id: NodeTheme; label: string; swatch: string }[] = [
  { id: 'plain', label: '无框纯字', swatch: 'transparent' },
  { id: 'sky', label: '蓝胶囊', swatch: '#c8ebfe' },
  { id: 'rose', label: '粉胶囊', swatch: '#ffd4d5' },
  { id: 'sage', label: '绿胶囊', swatch: '#c8f9b0' },
  { id: 'amber', label: '黄胶囊', swatch: '#faedaf' },
  { id: 'lavender', label: '紫胶囊', swatch: '#f0d9f7' },
  { id: 'paper', label: '白卡片', swatch: '#ffffff' },
  { id: 'group', label: '细黑分组框', swatch: '#fffcf5' },
];

export function SelectionToolbar({
  selectedNodes,
  selectedEdge,
  onChangeNodesTheme,
  onToggleChildBoard,
  onSaveNodeLink,
  onBranchNode,
  onDeleteNodes,
  onAlignNodes,
  onWrapNodesInGroup,
  onPackNodesToSubBoard,
  onUpdateEdge,
  onDeleteEdge,
}: SelectionToolbarProps) {
  const { t } = useI18n();
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkDraft, setLinkDraft] = useState('');
  const linkInputRef = useRef<HTMLInputElement>(null);

  const singleNode = selectedNodes.length === 1 && !selectedEdge ? selectedNodes[0] : null;
  const multiNodes = selectedNodes.length > 1 ? selectedNodes : null;

  useEffect(() => {
    setLinkPopoverOpen(false);
  }, [singleNode?.id, selectedNodes.length, selectedEdge?.id]);

  useEffect(() => {
    if (linkPopoverOpen && linkInputRef.current) {
      linkInputRef.current.focus();
      linkInputRef.current.select();
    }
  }, [linkPopoverOpen]);

  if (!singleNode && !multiNodes && !selectedEdge) return null;

  // 多选节点批量操作工具条（对齐 / 堆叠 / 批量改色 / 套分组框 / 打包为子画布）
  if (multiNodes) {
    const ids = multiNodes.map((n) => n.id);
    return (
      <div className="floating-toolbar-wrap">
        <div className="floating-toolbar" role="toolbar" aria-label="多选节点批量操作">
          <span className="toolbar-count">{t.selectedCount(ids.length)}</span>

          <span className="toolbar-sep" role="separator" aria-orientation="vertical" />

          <div className="toolbar-group" role="group" aria-label="批量改色">
            {NODE_THEMES.slice(0, 7).map((t) => (
              <button
                key={t.id}
                type="button"
                className={`swatch-btn ${t.id === 'plain' ? 'swatch-plain' : ''}`}
                aria-label={`全部设为${t.label}`}
                title={`全部设为${t.label}`}
                onClick={() => onChangeNodesTheme(ids, t.id)}
              >
                <span className="swatch-dot" style={{ backgroundColor: t.swatch }} aria-hidden="true" />
              </button>
            ))}
          </div>

          <span className="toolbar-sep" role="separator" aria-orientation="vertical" />

          <div className="toolbar-group" role="group" aria-label="对齐与堆叠">
            <button
              type="button"
              className="tb-btn"
              aria-label="左对齐"
              title="左对齐"
              onClick={() => onAlignNodes(ids, 'left')}
            >
              <AlignStartVertical size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tb-btn"
              aria-label="水平居中对齐"
              title="水平居中对齐"
              onClick={() => onAlignNodes(ids, 'centerX')}
            >
              <AlignCenterHorizontal size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tb-btn"
              aria-label="顶对齐"
              title="顶对齐"
              onClick={() => onAlignNodes(ids, 'top')}
            >
              <AlignStartHorizontal size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tb-btn"
              aria-label="垂直紧贴堆叠"
              title="垂直紧贴堆叠（Scapple 列表堆叠）"
              onClick={() => onAlignNodes(ids, 'stackVertical')}
            >
              <ListCollapse size={15} aria-hidden="true" />
              <span>{t.stack}</span>
            </button>
          </div>

          <span className="toolbar-sep" role="separator" aria-orientation="vertical" />

          <div className="toolbar-group" role="group" aria-label="分组与嵌套">
            <button
              type="button"
              className="tb-btn"
              aria-label={t.groupBox}
              title={t.groupBox}
              onClick={() => onWrapNodesInGroup(ids)}
            >
              <BoxSelect size={15} aria-hidden="true" />
              <span>{t.groupBox}</span>
            </button>
            <button
              type="button"
              className="tb-btn"
              aria-label={t.packSubCanvas}
              title={t.packSubCanvas}
              onClick={() => onPackNodesToSubBoard(ids)}
            >
              <FolderArchive size={15} aria-hidden="true" />
              <span>{t.packSubCanvas}</span>
            </button>
          </div>

          <span className="toolbar-sep" role="separator" aria-orientation="vertical" />

          <button
            type="button"
            className="tb-btn tb-danger"
            aria-label="批量删除节点"
            title="删除选中节点"
            onClick={() => onDeleteNodes(ids)}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  // 单选节点工具条
  if (singleNode) {
    const hasChild = Boolean(singleNode.data.childBoardId);
    const submitLink = () => {
      onSaveNodeLink(singleNode.id, linkDraft);
      setLinkPopoverOpen(false);
    };

    return (
      <div className="floating-toolbar-wrap">
        {linkPopoverOpen && (
          <div className="inline-link-bar" role="dialog" aria-label="编辑嵌入超链接">
            <Link2 size={14} className="inline-link-icon" aria-hidden="true" />
            <input
              ref={linkInputRef}
              type="url"
              className="inline-link-input"
              value={linkDraft}
              placeholder={t.linkPlaceholder}
              onChange={(e) => setLinkDraft(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submitLink();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setLinkPopoverOpen(false);
                }
              }}
            />
            <button
              type="button"
              className="tb-btn"
              aria-label="确认保存链接"
              onClick={submitLink}
            >
              <Check size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tb-btn"
              aria-label="取消"
              onClick={() => setLinkPopoverOpen(false)}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="floating-toolbar" role="toolbar" aria-label="节点样式与操作">
          <div className="toolbar-group" role="group" aria-label="卡片颜色">
            {NODE_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`swatch-btn ${t.id === 'plain' ? 'swatch-plain' : ''} ${t.id === 'group' ? 'swatch-group' : ''}`}
                aria-label={t.label}
                aria-pressed={singleNode.data.theme === t.id}
                title={t.label}
                onClick={() => onChangeNodesTheme([singleNode.id], t.id)}
              >
                <span className="swatch-dot" style={{ backgroundColor: t.swatch }} aria-hidden="true" />
              </button>
            ))}
          </div>

          <span className="toolbar-sep" role="separator" aria-orientation="vertical" />

          <div className="toolbar-group" role="group" aria-label="节点能力">
            <button
              type="button"
              className="tb-btn"
              aria-pressed={hasChild}
              aria-label={hasChild ? '进入子画布' : '转为子画布节点'}
              title={hasChild ? '进入子画布 (⌘↓)' : '设为子画布节点 (⌘G)'}
              onClick={() => onToggleChildBoard(singleNode.id)}
            >
              <Layers size={15} aria-hidden="true" />
              <span>{hasChild ? t.enterSubCanvas : t.subCanvas}</span>
            </button>

            <button
              type="button"
              className="tb-btn"
              aria-pressed={Boolean(singleNode.data.linkUrl) || linkPopoverOpen}
              aria-label={t.link}
              title={t.link}
              onClick={() => {
                setLinkDraft(singleNode.data.linkUrl ?? '');
                setLinkPopoverOpen((v) => !v);
              }}
            >
              <Link2 size={15} aria-hidden="true" />
              <span>{t.link}</span>
            </button>

            <button
              type="button"
              className="tb-btn"
              aria-label={t.branch}
              title={`${t.branch} (Tab)`}
              onClick={() => onBranchNode(singleNode.id)}
            >
              <GitBranch size={15} aria-hidden="true" />
              <span>{t.branch}</span>
            </button>
          </div>

          <span className="toolbar-sep" role="separator" aria-orientation="vertical" />

          <button
            type="button"
            className="tb-btn tb-danger"
            aria-label="删除节点"
            title="删除节点 (Delete)"
            onClick={() => onDeleteNodes([singleNode.id])}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  // 单选连线工具条
  if (selectedEdge) {
    const curve = selectedEdge.data?.curve ?? 'smoothstep';
    const lineStyle = selectedEdge.data?.lineStyle ?? 'solid';
    const arrowMode = selectedEdge.data?.arrowMode ?? 'end';

    return (
      <div className="floating-toolbar-wrap">
        <div className="floating-toolbar" role="toolbar" aria-label="连线样式与操作">
          <div className="toolbar-group" role="group" aria-label="线条拐弯方式">
            <button
              type="button"
              className="tb-btn"
              aria-pressed={curve === 'smoothstep'}
              aria-label="圆角折线"
              title="圆角拐弯折线（选中后可拖动中点调拐点）"
              onClick={() => onUpdateEdge(selectedEdge.id, { curve: 'smoothstep' })}
            >
              <CornerDownRight size={15} aria-hidden="true" />
              <span>{t.smoothstep}</span>
            </button>
            <button
              type="button"
              className="tb-btn"
              aria-pressed={curve === 'step'}
              aria-label={t.step}
              title={t.step}
              onClick={() => onUpdateEdge(selectedEdge.id, { curve: 'step' })}
            >
              <Waypoints size={15} aria-hidden="true" />
              <span>{t.step}</span>
            </button>
            <button
              type="button"
              className="tb-btn"
              aria-pressed={curve === 'bezier'}
              aria-label={t.bezier}
              title={t.bezier}
              onClick={() => onUpdateEdge(selectedEdge.id, { curve: 'bezier' })}
            >
              <Spline size={15} aria-hidden="true" />
              <span>{t.bezier}</span>
            </button>
            <button
              type="button"
              className="tb-btn"
              aria-pressed={curve === 'straight'}
              aria-label={t.straight}
              title={t.straight}
              onClick={() => onUpdateEdge(selectedEdge.id, { curve: 'straight' })}
            >
              <Minus size={15} aria-hidden="true" />
              <span>{t.straight}</span>
            </button>
          </div>

          <span className="toolbar-sep" role="separator" aria-orientation="vertical" />

          <div className="toolbar-group" role="group" aria-label="虚实与箭头">
            <button
              type="button"
              className="tb-btn"
              aria-pressed={lineStyle === 'dashed'}
              aria-label={t.dashed}
              title={t.dashed}
              onClick={() =>
                onUpdateEdge(selectedEdge.id, {
                  lineStyle: lineStyle === 'dashed' ? 'solid' : 'dashed',
                })
              }
            >
              <SquareDashed size={15} aria-hidden="true" />
              <span>{t.dashed}</span>
            </button>

            <button
              type="button"
              className="tb-btn"
              aria-pressed={arrowMode === 'none'}
              aria-label="无箭头"
              title="无箭头"
              onClick={() => onUpdateEdge(selectedEdge.id, { arrowMode: 'none' })}
            >
              <Minus size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tb-btn"
              aria-pressed={arrowMode === 'end'}
              aria-label="单向箭头"
              title="单向箭头"
              onClick={() => onUpdateEdge(selectedEdge.id, { arrowMode: 'end' })}
            >
              <ArrowRight size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tb-btn"
              aria-pressed={arrowMode === 'both'}
              aria-label="双向箭头"
              title="双向箭头"
              onClick={() => onUpdateEdge(selectedEdge.id, { arrowMode: 'both' })}
            >
              <ArrowLeftRight size={14} aria-hidden="true" />
            </button>
          </div>

          <span className="toolbar-sep" role="separator" aria-orientation="vertical" />

          <button
            type="button"
            className="tb-btn"
            aria-label="原位编辑连线标注"
            title="在线条上直接输入标注（也可双击线条）"
            onClick={() => onUpdateEdge(selectedEdge.id, { autoEditLabel: true })}
          >
            <Tag size={15} aria-hidden="true" />
            <span>{t.label}</span>
          </button>

          <button
            type="button"
            className="tb-btn tb-danger"
            aria-label="删除连线"
            title="删除连线 (Delete)"
            onClick={() => onDeleteEdge(selectedEdge.id)}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  return null;
}
