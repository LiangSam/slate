import React from 'react';
import { Link2 } from 'lucide-react';
import { useI18n } from '../i18n';

/**
 * 极简零依赖 Markdown 渲染器（支持 [[双链]] 胶囊、行内代码、粗体、链接、标题、引用、列表）
 */
function renderInline(
  text: string,
  onOpenWikilink?: (title: string) => void
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRe =
    /(?:\[\[([^\[\]\n]+)\]\]|【【([^【】\n]+)】】|`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)]+\)|https?:\/\/[^\s)]+)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (match[1] || match[2]) {
      const title = (match[1] || match[2]).trim();
      nodes.push(
        <button
          key={key++}
          type="button"
          className="wikilink-pill nodrag"
          title={title}
          onClick={(e) => {
            e.stopPropagation();
            onOpenWikilink?.(title);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <Link2 size={10} aria-hidden="true" />
          <span>{title}</span>
        </button>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={key++} className="md-inline-code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('[')) {
      const m = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (m) {
        nodes.push(
          <a
            key={key++}
            href={m[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="md-link nodrag"
            onClick={(e) => e.stopPropagation()}
          >
            {m[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    } else if (/^https?:\/\//.test(token)) {
      nodes.push(
        <a
          key={key++}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="md-link nodrag"
          onClick={(e) => e.stopPropagation()}
        >
          {token.replace(/^https?:\/\//, '')}
        </a>
      );
    }
    lastIdx = tokenRe.lastIndex;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

export function MarkdownBody({
  content,
  onOpenWikilink,
}: {
  content: string;
  onOpenWikilink?: (title: string) => void;
}) {
  const { t } = useI18n();
  const cleaned = content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
  if (!cleaned) {
    return <div className="md-empty">{t.mdEmpty}</div>;
  }

  const lines = cleaned.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(
        <div key={key++} className={`md-h md-h${level}`}>
          {renderInline(headingMatch[2], onOpenWikilink)}
        </div>
      );
      i++;
      continue;
    }

    if (line.trimStart().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('>')) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote key={key++} className="md-quote">
          {renderInline(quoteLines.join(' '), onOpenWikilink)}
        </blockquote>
      );
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={key++} className="md-list">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, onOpenWikilink)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (line.trimStart().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre key={key++} className="md-code-block">
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^#{1,3}\s+/.test(lines[i]) &&
      !lines[i].trimStart().startsWith('>') &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !lines[i].trimStart().startsWith('```')
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={key++} className="md-p">
        {renderInline(paraLines.join('\n'), onOpenWikilink)}
      </p>
    );
  }

  return <div className="md-body">{blocks}</div>;
}
