import React from 'react';

export type Locale = 'zh' | 'en';

export const LOCALE_STORAGE_KEY = 'slate_locale';

export function detectInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // ignore
  }
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export const MESSAGES = {
  zh: {
    untitled: '未命名画布',
    notesCount: (n: number) => `${n} 张便签`,
    vault: '笔记库',
    open: '打开',
    save: '保存',
    exportMd: '导出 MD',
    zoom: '缩放',
    resetZoom: '100%',
    fitView: '适配',
    shortcutsTitle: 'Slate 快捷键',
    emptyHint: '双击任意处新建便签 · 或拖入 .slate / .scap / .md 文件',
    openFileBtn: '打开文件 (⌘O)',
    mountVaultBtn: '挂载本地笔记库',
    recentTitle: '最近打开',
    vaultDefaultTitle: '本地笔记库',
    switchFolder: '切换目录',
    mountFolder: '挂载笔记目录',
    pickMdFiles: '选 .md 文件',
    searchNotes: (n: number) => `搜索 ${n} 篇 Markdown 笔记...`,
    noMatchingNotes: '没有找到匹配的笔记',
    vaultPlaceholder1: '挂载你的 FSNotes / Obsidian 目录，即可实时搜索并把本地 .md 笔记直接铺进画布。',
    vaultPlaceholder2: '也可以直接从 Finder 把任意 .md 文件拖进画布窗口。',
    subCanvas: '子画布',
    enterSubCanvas: '进入子画布',
    subCanvasChip: (n: number) => `子画布 · ${n}`,
    link: '链接',
    branch: '延伸',
    selectedCount: (n: number) => `已选 ${n}`,
    stack: '堆叠',
    groupBox: '分组框',
    packSubCanvas: '打包子画布',
    smoothstep: '圆角折线',
    step: '直角',
    bezier: '曲线',
    straight: '直线',
    dashed: '虚线',
    label: '标注',
    linkPlaceholder: '输入网址（留空按回车可移除）',
    edgeLabelPlaceholder: '输入连线标注...',
    dropSolid: '松手连实线箭头',
    dropDashed: '松手连虚线（⌘ 连实线）',
    wikiLocal: '本地笔记',
    wikiNode: '画布节点',
    wikiEmpty: '无匹配项（可先挂载「笔记库」）',
    groupPlaceholder: '分组',
    mdEmpty: '（空文档，双击可编辑）',
    shortcuts: [
      ['双击空白', '原地新建无框便签'],
      ['左键拖空白', '框选多个节点（可批量对齐/堆叠）'],
      ['Space + 拖动', '任意位置抓手平移画布'],
      ['拖到另一节点上', '连虚线并弹回（再拖断开）'],
      ['⌘ + 拖到节点上', '连带箭头的实线'],
      ['双击连线', '原位打标注（折线可拖中点调拐点）'],
      ['[[ 或 【【', '编辑时联想本地笔记 / 节点双链'],
      ['Tab / ⌘+Enter', '向右延伸 / 向下堆叠新便签'],
      ['⌘+G / ⌘+↓ / ⌘+↑', '转为子画布 / 钻入 / 返回上层'],
      ['⌘+N / ⌘+O / ⌘+S', '新建窗口 / 打开 / 保存'],
    ] as [string, string][],
  },
  en: {
    untitled: 'Untitled',
    notesCount: (n: number) => `${n} ${n === 1 ? 'note' : 'notes'}`,
    vault: 'Vault',
    open: 'Open',
    save: 'Save',
    exportMd: 'Export MD',
    zoom: 'Zoom',
    resetZoom: '100%',
    fitView: 'Fit',
    shortcutsTitle: 'Slate Shortcuts',
    emptyHint: 'Double-click anywhere to write · or drop .slate / .scap / .md files',
    openFileBtn: 'Open File (⌘O)',
    mountVaultBtn: 'Mount Notes Folder',
    recentTitle: 'Recent',
    vaultDefaultTitle: 'Local Vault',
    switchFolder: 'Change Folder',
    mountFolder: 'Mount Folder',
    pickMdFiles: 'Pick .md',
    searchNotes: (n: number) => `Search ${n} Markdown notes...`,
    noMatchingNotes: 'No matching notes found',
    vaultPlaceholder1: 'Mount your FSNotes / Obsidian folder to search and place local .md cards onto the canvas.',
    vaultPlaceholder2: 'You can also drag any .md file directly from Finder.',
    subCanvas: 'Sub-canvas',
    enterSubCanvas: 'Enter',
    subCanvasChip: (n: number) => `Board · ${n}`,
    link: 'Link',
    branch: 'Branch',
    selectedCount: (n: number) => `${n} selected`,
    stack: 'Stack',
    groupBox: 'Frame',
    packSubCanvas: 'Pack Board',
    smoothstep: 'Elbow',
    step: 'Step',
    bezier: 'Curve',
    straight: 'Line',
    dashed: 'Dashed',
    label: 'Label',
    linkPlaceholder: 'Enter URL (leave empty to remove)',
    edgeLabelPlaceholder: 'Edge label...',
    dropSolid: 'Drop for solid arrow',
    dropDashed: 'Drop for dashed (⌘ for arrow)',
    wikiLocal: 'Note',
    wikiNode: 'Node',
    wikiEmpty: 'No matches (mount Vault first)',
    groupPlaceholder: 'Group',
    mdEmpty: '(Empty note — double-click to edit)',
    shortcuts: [
      ['Double-click', 'Create borderless note at cursor'],
      ['Drag canvas', 'Marquee select multiple notes'],
      ['Space + Drag', 'Pan canvas anywhere (over notes/edges)'],
      ['Drop onto note', 'Connect dashed line & bounce back'],
      ['⌘ + Drop on note', 'Connect solid arrow'],
      ['Double-click edge', 'Edit label inline (drag midpoint to bend)'],
      ['[[', 'Autocomplete local Markdown & node links'],
      ['Tab / ⌘+Enter', 'Branch right / stack below'],
      ['⌘+G / ⌘+↓ / ⌘+↑', 'Make sub-canvas / drill in / go up'],
      ['⌘+N / ⌘+O / ⌘+S', 'New window / Open / Save'],
    ] as [string, string][],
  },
} as const;

export type I18nDict = (typeof MESSAGES)[Locale];

export const I18nContext = React.createContext<{
  locale: Locale;
  t: I18nDict;
  toggleLocale: () => void;
}>({
  locale: 'zh',
  t: MESSAGES.zh,
  toggleLocale: () => {},
});

export function useI18n() {
  return React.useContext(I18nContext);
}
