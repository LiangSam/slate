import { useMemo, useState } from 'react';
import { FileText, FolderOpen, Plus, Search, Upload, X } from 'lucide-react';

export interface VaultFileEntry {
  name: string;
  relativePath: string;
  readText: () => Promise<string>;
}

interface VaultDrawerProps {
  open: boolean;
  vaultName: string;
  files: VaultFileEntry[];
  onClose: () => void;
  onPickDirectory: () => void;
  onPickLocalMdFiles: () => void;
  onInsertMdFile: (entry: VaultFileEntry) => void;
}

export function VaultDrawer({
  open,
  vaultName,
  files,
  onClose,
  onPickDirectory,
  onPickLocalMdFiles,
  onInsertMdFile,
}: VaultDrawerProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return files.slice(0, 80);
    return files
      .filter(
        (f) =>
          f.name.toLowerCase().includes(q) || f.relativePath.toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [files, query]);

  if (!open) return null;

  return (
    <aside className="vault-drawer" aria-label="本地 Markdown 笔记库">
      <div className="vault-header">
        <div className="vault-title">
          <FolderOpen size={14} aria-hidden="true" />
          <span>{vaultName || '本地笔记库'}</span>
        </div>
        <button
          type="button"
          className="vault-icon-btn"
          aria-label="关闭笔记库侧栏"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="vault-actions">
        <button type="button" className="vault-action-btn" onClick={onPickDirectory}>
          <FolderOpen size={13} aria-hidden="true" />
          <span>{vaultName ? '切换目录' : '挂载笔记目录'}</span>
        </button>
        <button type="button" className="vault-action-btn" onClick={onPickLocalMdFiles}>
          <Upload size={13} aria-hidden="true" />
          <span>选 .md 文件</span>
        </button>
      </div>

      {files.length > 0 ? (
        <>
          <div className="vault-search">
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`搜索 ${files.length} 篇 Markdown 笔记...`}
              aria-label="搜索本地笔记"
            />
          </div>
          <ul className="vault-list">
            {filtered.map((entry) => (
              <li key={entry.relativePath}>
                <button
                  type="button"
                  className="vault-item"
                  title={`点击插入到画布：${entry.relativePath}`}
                  onClick={() => onInsertMdFile(entry)}
                >
                  <FileText size={13} className="vault-item-icon" aria-hidden="true" />
                  <div className="vault-item-text">
                    <span className="vault-item-name">{entry.name.replace(/\.md$/i, '')}</span>
                    {entry.relativePath !== entry.name && (
                      <span className="vault-item-path">{entry.relativePath}</span>
                    )}
                  </div>
                  <Plus size={13} className="vault-item-add" aria-hidden="true" />
                </button>
              </li>
            ))}
            {filtered.length === 0 && (
              <li className="vault-empty">没有找到匹配的笔记</li>
            )}
          </ul>
        </>
      ) : (
        <div className="vault-placeholder">
          <p>挂载你的 <strong>FSNotes / Obsidian</strong> 文件夹（如 <code>myObsidian</code>），即可实时搜索并把本地 <code>.md</code> 笔记直接铺进画布。</p>
          <p className="vault-tip">也可以直接从 Finder 把任意 <code>.md</code> 文件拖进画布窗口。</p>
        </div>
      )}
    </aside>
  );
}
