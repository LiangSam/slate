import { useMemo, useState } from 'react';
import { FileText, FolderOpen, Plus, Search, Upload, X } from 'lucide-react';
import { useI18n } from '../i18n';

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
  const { t } = useI18n();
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
          <span>{vaultName || t.vaultDefaultTitle}</span>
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
          <span>{vaultName ? t.switchFolder : t.mountFolder}</span>
        </button>
        <button type="button" className="vault-action-btn" onClick={onPickLocalMdFiles}>
          <Upload size={13} aria-hidden="true" />
          <span>{t.pickMdFiles}</span>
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
              placeholder={t.searchNotes(files.length)}
              aria-label={t.vaultDefaultTitle}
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
              <li className="vault-empty">{t.noMatchingNotes}</li>
            )}
          </ul>
        </>
      ) : (
        <div className="vault-placeholder">
          <p>{t.vaultPlaceholder1}</p>
          <p className="vault-tip">{t.vaultPlaceholder2}</p>
        </div>
      )}
    </aside>
  );
}
