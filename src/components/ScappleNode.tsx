import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react';
import {
  ArrowDownRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Layers,
  Link2,
} from 'lucide-react';
import type { ScappleNode as ScappleNodeType } from '../types';
import { useI18n } from '../i18n';
import { MarkdownBody } from './MarkdownBody';

export interface WikiSuggestion {
  label: string;
  source: 'vault' | 'node';
  subtitle?: string;
}

export interface NodeActionCallbacks {
  onTextChange: (nodeId: string, text: string) => void;
  onDeleteEmptyNode: (nodeId: string) => void;
  onFinishAutoEdit: (nodeId: string) => void;
  onEnterChildBoard: (nodeId: string) => void;
  onToggleMdCollapsed: (nodeId: string) => void;
  onResizeNode: (nodeId: string, width: number, height: number) => void;
  onOpenWikilink: (fromNodeId: string, linkTitle: string) => void;
  wikiCandidates: WikiSuggestion[];
}

export const NodeActionsContext = React.createContext<NodeActionCallbacks>({
  onTextChange: () => {},
  onDeleteEmptyNode: () => {},
  onFinishAutoEdit: () => {},
  onEnterChildBoard: () => {},
  onToggleMdCollapsed: () => {},
  onResizeNode: () => {},
  onOpenWikilink: () => {},
  wikiCandidates: [],
});

/** 渲染纯文本中的 [[双链]] / 【【双链】】 为可点击标签 */
function renderTextWithWikilinks(
  text: string,
  nodeId: string,
  onOpenWikilink: (fromNodeId: string, title: string) => void
): React.ReactNode {
  const re = /(?:\[\[([^\[\]\n]+)\]\]|【【([^【】\n]+)】】)/g;
  const parts: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;

  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      parts.push(text.slice(last, m.index));
    }
    const title = (m[1] || m[2] || '').trim();
    parts.push(
      <button
        key={key++}
        type="button"
        className="wikilink-pill nodrag"
        title={`点击展开或定位双链：${title}`}
        onClick={(e) => {
          e.stopPropagation();
          onOpenWikilink(nodeId, title);
        }}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <Link2 size={10} aria-hidden="true" />
        <span>{title}</span>
      </button>
    );
    last = re.lastIndex;
  }

  if (last === 0) return text;
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function ScappleNodeComponent({ id, data, selected }: NodeProps<ScappleNodeType>) {
  const { t } = useI18n();
  const {
    onTextChange,
    onDeleteEmptyNode,
    onFinishAutoEdit,
    onEnterChildBoard,
    onToggleMdCollapsed,
    onResizeNode,
    onOpenWikilink,
    wikiCandidates,
  } = React.useContext(NodeActionsContext);

  const [isEditing, setIsEditing] = useState(Boolean(data.autoEdit));
  const [draft, setDraft] = useState(data.text);
  const [cursorPos, setCursorPos] = useState(0);
  const [wikiActiveIdx, setWikiActiveIdx] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setDraft(data.text);
  }, [data.text]);

  useEffect(() => {
    if (data.autoEdit) {
      setIsEditing(true);
      onFinishAutoEdit(id);
    }
  }, [data.autoEdit, id, onFinishAutoEdit]);

  useEffect(() => {
    if (!isEditing) return;
    const focusInput = () => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      const len = el.value.length;
      el.setSelectionRange(len, len);
      setCursorPos(len);
    };
    focusInput();
    const raf = requestAnimationFrame(focusInput);
    const t = window.setTimeout(focusInput, 60);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [isEditing]);

  // 检测光标前是否输入了 [[ 或 【【 触发双链自动补全
  const wikiTrigger = useMemo(() => {
    if (!isEditing) return null;
    const before = draft.slice(0, cursorPos);
    const match = before.match(/(?:\[\[|【【)([^\[\]【】\n]*)$/);
    if (!match) return null;
    return {
      startIndex: match.index ?? 0,
      query: match[1].trim().toLowerCase(),
    };
  }, [isEditing, draft, cursorPos]);

  const filteredWiki = useMemo(() => {
    if (!wikiTrigger) return [];
    const q = wikiTrigger.query;
    const list = q
      ? wikiCandidates.filter(
          (c) =>
            c.label.toLowerCase().includes(q) ||
            (c.subtitle && c.subtitle.toLowerCase().includes(q))
        )
      : wikiCandidates;
    return list.slice(0, 6);
  }, [wikiTrigger, wikiCandidates]);

  useEffect(() => {
    setWikiActiveIdx(0);
  }, [wikiTrigger?.query]);

  const applyWikiSuggestion = (suggestion: WikiSuggestion) => {
    if (!wikiTrigger) return;
    const before = draft.slice(0, wikiTrigger.startIndex);
    const after = draft.slice(cursorPos);
    const inserted = `[[${suggestion.label}]]`;
    const nextDraft = `${before}${inserted}${after}`;
    const nextCursor = before.length + inserted.length;
    setDraft(nextDraft);
    setCursorPos(nextCursor);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  // 选中状态下按 Enter 进入编辑
  useEffect(() => {
    if (!selected || isEditing) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          (active as HTMLElement).isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
        e.preventDefault();
        setIsEditing(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selected, isEditing]);

  const commitEdit = () => {
    setIsEditing(false);
    const isEmptyOrdinaryNote =
      !draft.trim() &&
      data.theme !== 'group' &&
      !data.mdTitle &&
      !data.imageUrl &&
      !data.linkUrl &&
      !data.childBoardId;
    if (isEmptyOrdinaryNote) {
      onDeleteEmptyNode(id);
      return;
    }
    if (draft !== data.text) {
      onTextChange(id, draft);
    }
  };

  const isGroup = data.theme === 'group';
  const isMarkdownCard = Boolean(data.mdTitle);
  const hasChildBoard = Boolean(data.childBoardId);
  const resizable = isGroup || isMarkdownCard;

  const customStyle: React.CSSProperties = {};
  if (data.boxWidth) customStyle.width = data.boxWidth;
  if (data.boxHeight && isGroup) customStyle.height = data.boxHeight;
  if (!data.boxWidth && data.preferredWidth) customStyle.maxWidth = data.preferredWidth;

  return (
    <div
      style={customStyle}
      className={[
        'scapple-node',
        `theme-${data.theme}`,
        isMarkdownCard ? 'is-md-card' : '',
        data.mdCollapsed ? 'is-md-collapsed' : '',
        selected ? 'is-selected' : '',
        data.isConnectTarget ? 'is-connect-target' : '',
        hasChildBoard ? 'has-child-board' : '',
        isEditing ? 'is-editing' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (isMarkdownCard && data.mdCollapsed) {
          onToggleMdCollapsed(id);
          return;
        }
        setIsEditing(true);
      }}
    >
      {/* 分组框 & Markdown 卡片支持拖边自由缩放 */}
      {resizable && (
        <NodeResizer
          isVisible={Boolean(selected)}
          minWidth={isGroup ? 160 : 220}
          minHeight={isGroup ? 100 : 80}
          lineClassName="sf-resize-line"
          handleClassName="sf-resize-handle"
          onResizeEnd={(_ev, params) => {
            onResizeNode(id, Math.round(params.width), Math.round(params.height));
          }}
        />
      )}

      {/* 拖拽连线命中时的轻提示（区分虚线 / 实线箭头） */}
      {data.isConnectTarget && (
        <div
          className={`connect-target-badge ${data.connectPreviewStyle === 'solid' ? 'is-solid' : ''}`}
          aria-hidden="true"
        >
          {data.connectPreviewStyle === 'solid' ? t.dropSolid : t.dropDashed}
        </div>
      )}

      {/* 四个方向的低存在感连接点 */}
      <Handle type="source" position={Position.Top} id="top" className="scapple-handle" />
      <Handle type="target" position={Position.Top} id="top-t" className="scapple-handle" />
      <Handle type="source" position={Position.Right} id="right" className="scapple-handle" />
      <Handle type="target" position={Position.Right} id="right-t" className="scapple-handle" />
      <Handle type="source" position={Position.Bottom} id="bottom" className="scapple-handle" />
      <Handle type="target" position={Position.Bottom} id="bottom-t" className="scapple-handle" />
      <Handle type="source" position={Position.Left} id="left" className="scapple-handle" />
      <Handle type="target" position={Position.Left} id="left-t" className="scapple-handle" />

      {/* 内嵌图片 */}
      {data.imageUrl && (
        <div className="scapple-node-image-wrap">
          <img src={data.imageUrl} alt="" className="scapple-node-image" draggable={false} />
        </div>
      )}

      {/* Markdown 笔记卡片顶栏 */}
      {isMarkdownCard && (
        <div className="md-card-header" title={data.mdSourcePath || data.mdTitle}>
          <FileText size={13} className="md-card-icon" aria-hidden="true" />
          <span className="md-card-title">{data.mdTitle}</span>
          <button
            type="button"
            className="md-card-toggle nodrag"
            aria-label={data.mdCollapsed ? '展开笔记内容' : '折叠笔记内容'}
            title={data.mdCollapsed ? '展开阅读' : '折叠为标题'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleMdCollapsed(id);
            }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {data.mdCollapsed ? (
              <ChevronDown size={13} aria-hidden="true" />
            ) : (
              <ChevronUp size={13} aria-hidden="true" />
            )}
          </button>
        </div>
      )}

      {/* 文本内容 / 就地编辑 */}
      {isMarkdownCard ? (
        !data.mdCollapsed &&
        (isEditing ? (
          <textarea
            ref={textareaRef}
            className="md-card-editor nodrag nowheel"
            value={draft}
            rows={8}
            onChange={(e) => {
              setDraft(e.target.value);
              setCursorPos(e.target.selectionStart ?? e.target.value.length);
            }}
            onBlur={commitEdit}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === 'Enter')) {
                e.preventDefault();
                commitEdit();
              }
            }}
          />
        ) : (
          <div className="md-card-scroll nowheel">
            <MarkdownBody
              content={data.text}
              onOpenWikilink={(title) => onOpenWikilink(id, title)}
            />
          </div>
        ))
      ) : isEditing ? (
        <div
          className="scapple-edit-sizer"
          data-value={draft || (isGroup ? '分组' : ' ')}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <textarea
            ref={textareaRef}
            className="scapple-node-textarea nodrag nowheel"
            value={draft}
            placeholder={isGroup ? '分组名称' : ''}
            rows={1}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setCursorPos(e.currentTarget.selectionStart ?? draft.length);
            }}
            onChange={(e) => {
              setDraft(e.target.value);
              setCursorPos(e.target.selectionStart ?? e.target.value.length);
            }}
            onKeyUp={(e) => setCursorPos(e.currentTarget.selectionStart ?? draft.length)}
            onBlur={() => {
              // 若正在点双链补全菜单项，稍微等待 mouseDown 生效
              window.setTimeout(() => {
                if (document.activeElement !== textareaRef.current) {
                  commitEdit();
                }
              }, 90);
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (wikiTrigger && filteredWiki.length > 0) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setWikiActiveIdx((i) => (i + 1) % filteredWiki.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setWikiActiveIdx((i) => (i - 1 + filteredWiki.length) % filteredWiki.length);
                  return;
                }
                if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault();
                  applyWikiSuggestion(filteredWiki[wikiActiveIdx]);
                  return;
                }
              }
              if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === 'Enter')) {
                e.preventDefault();
                commitEdit();
              }
            }}
          />
        </div>
      ) : (
        <div className="scapple-node-content">
          {!data.text.trim() ? (
            isGroup ? <span className="scapple-node-placeholder">分组</span> : null
          ) : (
            <div className="scapple-node-single">
              {renderTextWithWikilinks(data.text, id, onOpenWikilink)}
            </div>
          )}
        </div>
      )}

      {/* [[ 或 【【 触发的双链补全浮层 */}
      {isEditing && wikiTrigger && (
        <div className="wikilink-popup nodrag nopan" role="listbox" aria-label="双链联想">
          {filteredWiki.length > 0 ? (
            filteredWiki.map((item, idx) => (
              <button
                key={`${item.source}-${item.label}-${idx}`}
                type="button"
                role="option"
                aria-selected={idx === wikiActiveIdx}
                className={`wikilink-option ${idx === wikiActiveIdx ? 'is-active' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyWikiSuggestion(item);
                }}
              >
                {item.source === 'vault' ? (
                  <FileText size={12} className="wiki-opt-icon" aria-hidden="true" />
                ) : (
                  <Link2 size={12} className="wiki-opt-icon" aria-hidden="true" />
                )}
                <span className="wiki-opt-label">{item.label}</span>
                <span className="wiki-opt-tag">
                  {item.source === 'vault' ? t.wikiLocal : t.wikiNode}
                </span>
              </button>
            ))
          ) : (
            <div className="wikilink-empty">{t.wikiEmpty}</div>
          )}
        </div>
      )}

      {/* 内嵌超链接胶囊 */}
      {data.linkUrl && (
        <a
          href={data.linkUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="scapple-node-link nodrag"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          title={data.linkUrl}
        >
          <ExternalLink size={12} aria-hidden="true" />
          <span>{data.linkTitle || data.linkUrl.replace(/^https?:\/\//, '')}</span>
        </a>
      )}

      {/* 子画布门户角标 */}
      {hasChildBoard && (
        <button
          type="button"
          className="scapple-portal-chip nodrag"
          aria-label={`进入子画布，包含 ${data.childCount ?? 0} 个节点`}
          title="点击或按 ⌘↓ 进入子画布"
          onClick={(e) => {
            e.stopPropagation();
            onEnterChildBoard(id);
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onEnterChildBoard(id);
          }}
        >
          <Layers size={11} aria-hidden="true" />
          <span>{t.subCanvasChip(data.childCount ?? 0)}</span>
          <ArrowDownRight size={11} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
