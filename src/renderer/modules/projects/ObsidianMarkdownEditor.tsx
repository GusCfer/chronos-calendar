import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  CheckSquare,
  Code,
  Eye,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Trash2,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ProjectNote } from '@shared/types';

interface ObsidianMarkdownEditorProps {
  content: string;
  notes: ProjectNote[];
  currentNoteId: string;
  onChange: (nextContent: string) => void;
  onWikiLinkClick: (targetTitle: string) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function inlineMdToHtml(text: string): string {
  let html = escapeHtml(text);
  // [[Wiki-Links]]
  html = html.replace(/\[\[([^[\]]+?)\]\]/g, (_m, inner: string) => {
    const target = inner.split('|')[0].trim();
    return `<span class="chronos-wikilink" data-wikilink="${target.replace(/"/g, '&quot;')}">[[${inner}]]</span>`;
  });
  // `inline code`
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  // **bold**
  html = html.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
  // *italic*
  html = html.replace(/\*([^*]+?)\*/g, '<em>$1</em>');
  return html;
}

function markdownToEditorHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      out.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      i++;
      continue;
    }

    // Standalone Markdown image: ![alt](src) or ![alt|480](src)
    const imgMatch = line.trim().match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      const rawAlt = imgMatch[1] || 'imagem';
      const [altPart, widthPart] = rawAlt.split('|');
      const alt = (altPart || 'imagem').trim();
      const parsedWidth = widthPart ? parseInt(widthPart.trim(), 10) : NaN;
      const widthAttr =
        !Number.isNaN(parsedWidth) && parsedWidth >= 100
          ? ` data-image-width="${parsedWidth}"`
          : '';
      const imgStyle =
        !Number.isNaN(parsedWidth) && parsedWidth >= 100
          ? ` style="width:${parsedWidth}px;max-height:none;"`
          : '';
      const src = imgMatch[2].trim();
      out.push(
        `<figure class="chronos-image-block" contenteditable="false" data-image-src="${src.replace(/"/g, '&quot;')}" data-image-alt="${escapeHtml(alt)}"${widthAttr}><img src="${src.replace(/"/g, '&quot;')}" alt="${escapeHtml(alt)}"${imgStyle} /><button type="button" class="chronos-image-remove" data-remove-img="true" title="Remover imagem">×</button><div class="chronos-image-resizer" data-resize-img="true" title="Arraste para redimensionar"></div></figure>`
      );
      i++;
      continue;
    }

    // Horizontal divider
    if (/^(\-{3,}|\*{3,})$/.test(line.trim())) {
      out.push('<hr />');
      i++;
      continue;
    }

    // Headings
    const hMatch = line.match(/^(#{1,3})\s+(.*)$/);
    if (hMatch) {
      const lvl = hMatch[1].length;
      out.push(`<h${lvl}>${inlineMdToHtml(hMatch[2]) || '<br>'}</h${lvl}>`);
      i++;
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(line)) {
      out.push(`<blockquote>${inlineMdToHtml(line.replace(/^>\s?/, '')) || '<br>'}</blockquote>`);
      i++;
      continue;
    }

    // Checklist item
    const chkMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s*(.*)$/);
    if (chkMatch) {
      const checked = chkMatch[1].toLowerCase() === 'x';
      out.push(
        `<div class="chronos-todo-row" data-todo="true" data-checked="${checked}"><input type="checkbox" contenteditable="false" ${checked ? 'checked' : ''} /><span class="chronos-todo-text">${inlineMdToHtml(chkMatch[2]) || '<br>'}</span></div>`
      );
      i++;
      continue;
    }

    // Bullet list group
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i]) && !/^\s*[-*]\s+\[[ xX]\]/.test(lines[i])) {
        items.push(`<li>${inlineMdToHtml(lines[i].replace(/^\s*[-*]\s+/, ''))}</li>`);
        i++;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Numbered list group
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${inlineMdToHtml(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
        i++;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Empty line or paragraph (preserve leading indentation spaces)
    if (!line.trim()) {
      out.push('<p><br></p>');
    } else {
      const leadMatch = line.match(/^([ \t]+)/);
      const leadPrefix = leadMatch
        ? leadMatch[1].replace(/\t/g, '    ').replace(/ /g, '&nbsp;')
        : '';
      const rest = leadMatch ? line.slice(leadMatch[1].length) : line;
      out.push(`<p>${leadPrefix}${inlineMdToHtml(rest)}</p>`);
    }
    i++;
  }

  return out.length > 0 ? out.join('') : '<p><br></p>';
}

function serializeInline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? '').replace(/\u00A0/g, ' ');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') return '';
  if (el.dataset.wikilink) {
    const raw = (el.textContent ?? '').trim();
    return raw.startsWith('[[') && raw.endsWith(']]')
      ? raw
      : `[[${el.dataset.wikilink}]]`;
  }

  const inner = Array.from(el.childNodes).map(serializeInline).join('');
  if (tag === 'strong' || tag === 'b') return inner ? `**${inner}**` : '';
  if (tag === 'em' || tag === 'i') return inner ? `*${inner}*` : '';
  if (tag === 'code') return inner ? `\`${inner}\`` : '';
  return inner;
}

function serializeListElement(listEl: HTMLElement, depth = 0): string[] {
  const out: string[] = [];
  const isOrdered = listEl.tagName.toLowerCase() === 'ol';
  const indent = '  '.repeat(depth);
  let itemNum = 1;

  for (const child of Array.from(listEl.children)) {
    const tag = child.tagName.toLowerCase();
    if (tag === 'ul' || tag === 'ol') {
      out.push(...serializeListElement(child as HTMLElement, depth + 1));
      continue;
    }
    if (tag !== 'li') continue;

    const inlineParts: string[] = [];
    const nestedLists: HTMLElement[] = [];
    for (const node of Array.from(child.childNodes)) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const subTag = (node as HTMLElement).tagName.toLowerCase();
        if (subTag === 'ul' || subTag === 'ol') {
          nestedLists.push(node as HTMLElement);
          continue;
        }
      }
      inlineParts.push(serializeInline(node));
    }

    const prefix = isOrdered ? `${itemNum++}. ` : '- ';
    out.push(`${indent}${prefix}${inlineParts.join('').trim()}`);
    for (const nested of nestedLists) {
      out.push(...serializeListElement(nested, depth + 1));
    }
  }
  return out;
}
function editorHtmlToMarkdown(root: HTMLElement): string {
  const lines: string[] = [];

  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const t = (child.textContent ?? '').trim();
      if (t) lines.push(t);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'hr') {
      lines.push('---');
    } else if (tag === 'figure' && el.dataset.imageSrc) {
      const alt = el.dataset.imageAlt || 'imagem';
      const w = el.dataset.imageWidth;
      const altWithWidth = w ? `${alt}|${w}` : alt;
      lines.push(`![${altWithWidth}](${el.dataset.imageSrc})`);
    } else if (tag === 'img' && (el as HTMLImageElement).src) {
      lines.push(`![imagem](${(el as HTMLImageElement).src})`);
    } else if (tag === 'h1') {
      lines.push(`# ${Array.from(el.childNodes).map(serializeInline).join('').trim()}`);
    } else if (tag === 'h2') {
      lines.push(`## ${Array.from(el.childNodes).map(serializeInline).join('').trim()}`);
    } else if (tag === 'h3') {
      lines.push(`### ${Array.from(el.childNodes).map(serializeInline).join('').trim()}`);
    } else if (tag === 'blockquote') {
      lines.push(`> ${Array.from(el.childNodes).map(serializeInline).join('').trim()}`);
    } else if (tag === 'pre') {
      lines.push('```');
      lines.push((el.textContent ?? '').replace(/\n$/, ''));
      lines.push('```');
    } else if (tag === 'ul' || tag === 'ol') {
      lines.push(...serializeListElement(el, 0));
    } else if (el.dataset.todo === 'true') {
      const checked = el.dataset.checked === 'true';
      const textEl = el.querySelector('.chronos-todo-text');
      const txt = textEl
        ? Array.from(textEl.childNodes).map(serializeInline).join('').trim()
        : Array.from(el.childNodes).map(serializeInline).join('').trim();
      lines.push(`- [${checked ? 'x' : ' '}] ${txt}`);
    } else {
      lines.push(Array.from(el.childNodes).map(serializeInline).join(''));
    }
  }

  return lines.join('\n');
}

async function optimizeImageBlobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler imagem'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => resolve(rawUrl);
      img.onload = () => {
        const MAX_WIDTH = 1400;
        if (img.width <= MAX_WIDTH && blob.size <= 450_000) {
          resolve(rawUrl);
          return;
        }
        const scale = img.width > MAX_WIDTH ? MAX_WIDTH / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const webp = canvas.toDataURL('image/webp', 0.86);
        resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png'));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(blob);
  });
}

export const ObsidianMarkdownEditor: React.FC<ObsidianMarkdownEditorProps> = ({
  content,
  notes,
  currentNoteId,
  onChange,
  onWikiLinkClick,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const loadedNoteIdRef = useRef<string | null>(null);
  const [linkMenuOpen, setLinkMenuOpen] = useState(false);
  const [rawMode, setRawMode] = useState(false);
  const [noteZoom, setNoteZoom] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('chronos-note-zoom'));
      if (!Number.isNaN(saved) && saved >= 70 && saved <= 220) return saved;
    } catch {
      // ignore
    }
    return 100;
  });
  const [imageContextMenu, setImageContextMenu] = useState<{
    x: number;
    y: number;
    figure: HTMLElement;
  } | null>(null);

  // Persist note zoom level
  useEffect(() => {
    try {
      localStorage.setItem('chronos-note-zoom', String(noteZoom));
    } catch {
      // ignore
    }
  }, [noteZoom]);

  // Ctrl + '+' / '=' / '-' / '0' to zoom note font size
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Only handle when this note editor is actually visible
      if (!containerRef.current || containerRef.current.offsetParent === null) return;
      if (!e.ctrlKey && !e.metaKey) return;

      if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
        e.preventDefault();
        setNoteZoom((z) => Math.min(220, z + 10));
      } else if (e.key === '-' || e.code === 'NumpadSubtract') {
        e.preventDefault();
        setNoteZoom((z) => Math.max(70, z - 10));
      } else if (e.key === '0' || e.code === 'Numpad0') {
        e.preventDefault();
        setNoteZoom(100);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close image context menu on outside click
  useEffect(() => {
    if (!imageContextMenu) return;
    const close = () => setImageContextMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('blur', close);
    };
  }, [imageContextMenu]);

  // Hydrate DOM when switching notes or exiting raw Markdown mode
  useEffect(() => {
    if (rawMode) return;
    const el = editorRef.current;
    if (!el) return;
    if (loadedNoteIdRef.current !== currentNoteId) {
      el.innerHTML = markdownToEditorHtml(content);
      loadedNoteIdRef.current = currentNoteId;
    }
  }, [currentNoteId, content, rawMode]);

  const handleToggleRawMode = () => {
    if (rawMode) {
      // Switching from raw Markdown back to WYSIWYG: force re-hydration
      loadedNoteIdRef.current = null;
      setRawMode(false);
    } else {
      setLinkMenuOpen(false);
      setImageContextMenu(null);
      setRawMode(true);
    }
  };

  const syncMarkdown = () => {
    const el = editorRef.current;
    if (!el) return;
    onChange(editorHtmlToMarkdown(el));
  };

  const getCurrentBlockElement = (): HTMLElement | null => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !editorRef.current) return null;
    let node: Node | null = sel.anchorNode;
    while (node && node !== editorRef.current) {
      if (node.parentNode === editorRef.current && node.nodeType === Node.ELEMENT_NODE) {
        return node as HTMLElement;
      }
      node = node.parentNode;
    }
    return null;
  };

  const placeCaretAtEnd = (el: HTMLElement) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  };

  const replaceBlockWith = (oldBlock: HTMLElement, newEl: HTMLElement) => {
    oldBlock.replaceWith(newEl);
    placeCaretAtEnd(newEl);
    syncMarkdown();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Tab / Shift+Tab indentation
    if (e.key === 'Tab') {
      e.preventDefault();
      const sel = window.getSelection();
      const anchorEl =
        sel?.anchorNode?.nodeType === Node.ELEMENT_NODE
          ? (sel.anchorNode as HTMLElement)
          : sel?.anchorNode?.parentElement;
      const inListItem = Boolean(anchorEl?.closest('li'));

      if (inListItem) {
        document.execCommand(e.shiftKey ? 'outdent' : 'indent');
        syncMarkdown();
        return;
      }

      if (e.shiftKey) {
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          if (range.startContainer.nodeType === Node.TEXT_NODE) {
            const textNode = range.startContainer as Text;
            const before = textNode.data.slice(0, range.startOffset);
            const match = before.match(/([ \u00A0]{1,4}|\t)$/);
            if (match) {
              const removeLen = match[0].length;
              const nextOffset = range.startOffset - removeLen;
              textNode.deleteData(nextOffset, removeLen);
              range.setStart(textNode, nextOffset);
              range.collapse(true);
              sel.removeAllRanges();
              sel.addRange(range);
              syncMarkdown();
            }
          }
        }
        return;
      }

      document.execCommand('insertText', false, '\u00A0\u00A0\u00A0\u00A0');
      syncMarkdown();
      return;
    }

    const block = getCurrentBlockElement();

    // Instant Markdown shortcuts on Space (# , ## , ### , > , - , 1. , [] )
    if (e.key === ' ' && block) {
      const raw = (block.textContent ?? '').replace(/\u00A0/g, ' ');
      if (raw === '#' || raw === '##' || raw === '###') {
        e.preventDefault();
        const tag = raw.length === 1 ? 'h1' : raw.length === 2 ? 'h2' : 'h3';
        const h = document.createElement(tag);
        h.innerHTML = '<br>';
        replaceBlockWith(block, h);
        return;
      }
      if (raw === '>') {
        e.preventDefault();
        const bq = document.createElement('blockquote');
        bq.innerHTML = '<br>';
        replaceBlockWith(block, bq);
        return;
      }
      if (raw === '-' || raw === '*') {
        e.preventDefault();
        const ul = document.createElement('ul');
        const li = document.createElement('li');
        li.innerHTML = '<br>';
        ul.appendChild(li);
        block.replaceWith(ul);
        placeCaretAtEnd(li);
        syncMarkdown();
        return;
      }
      if (raw === '1.') {
        e.preventDefault();
        const ol = document.createElement('ol');
        const li = document.createElement('li');
        li.innerHTML = '<br>';
        ol.appendChild(li);
        block.replaceWith(ol);
        placeCaretAtEnd(li);
        syncMarkdown();
        return;
      }
      if (raw === '[]' || raw === '[ ]' || raw === '- [ ]') {
        e.preventDefault();
        const row = createTodoRowElement('', false);
        block.replaceWith(row);
        const span = row.querySelector('.chronos-todo-text') as HTMLElement;
        placeCaretAtEnd(span);
        syncMarkdown();
        return;
      }
    }

    // Instant horizontal divider on `---` + Enter, or smooth Enter inside headings/todos
    if (e.key === 'Enter' && !e.shiftKey && block) {
      const raw = (block.textContent ?? '').trim();
      if (raw === '---' || raw === '***') {
        e.preventDefault();
        const hr = document.createElement('hr');
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        block.replaceWith(hr);
        hr.after(p);
        placeCaretAtEnd(p);
        syncMarkdown();
        return;
      }

      if (block.dataset.todo === 'true') {
        e.preventDefault();
        const textSpan = block.querySelector('.chronos-todo-text');
        const txt = (textSpan?.textContent ?? '').trim();
        if (!txt) {
          // Empty todo -> exit to regular paragraph
          const p = document.createElement('p');
          p.innerHTML = '<br>';
          replaceBlockWith(block, p);
          return;
        }
        const nextRow = createTodoRowElement('', false);
        block.after(nextRow);
        const nextSpan = nextRow.querySelector('.chronos-todo-text') as HTMLElement;
        placeCaretAtEnd(nextSpan);
        syncMarkdown();
        return;
      }
    }
  };

  const createTodoRowElement = (text: string, checked: boolean): HTMLDivElement => {
    const row = document.createElement('div');
    row.className = 'chronos-todo-row';
    row.dataset.todo = 'true';
    row.dataset.checked = String(checked);

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.contentEditable = 'false';
    cb.checked = checked;

    const span = document.createElement('span');
    span.className = 'chronos-todo-text';
    span.innerHTML = text ? escapeHtml(text) : '<br>';

    row.appendChild(cb);
    row.appendChild(span);
    return row;
  };

  const insertImageDataUrl = (dataUrl: string, alt = 'imagem') => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();

    const figure = document.createElement('figure');
    figure.className = 'chronos-image-block';
    figure.contentEditable = 'false';
    figure.dataset.imageSrc = dataUrl;
    figure.dataset.imageAlt = alt;

    const img = document.createElement('img');
    img.src = dataUrl;
    img.alt = alt;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'chronos-image-remove';
    removeBtn.dataset.removeImg = 'true';
    removeBtn.title = 'Remover imagem';
    removeBtn.textContent = '×';

    const resizer = document.createElement('div');
    resizer.className = 'chronos-image-resizer';
    resizer.dataset.resizeImg = 'true';
    resizer.title = 'Arraste para redimensionar';

    figure.appendChild(img);
    figure.appendChild(removeBtn);
    figure.appendChild(resizer);

    const p = document.createElement('p');
    p.innerHTML = '<br>';

    const block = getCurrentBlockElement();
    if (block) {
      block.after(figure);
      figure.after(p);
    } else {
      el.appendChild(figure);
      el.appendChild(p);
    }
    placeCaretAtEnd(p);
    syncMarkdown();
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageItems = items.filter((item) => item.type.startsWith('image/'));
    if (imageItems.length === 0) return;

    e.preventDefault();
    for (const item of imageItems) {
      const file = item.getAsFile();
      if (!file) continue;
      const dataUrl = await optimizeImageBlobToDataUrl(file);
      insertImageDataUrl(dataUrl, file.name || 'imagem-colada');
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    const files = Array.from(e.dataTransfer?.files ?? []).filter((f) =>
      f.type.startsWith('image/')
    );
    if (files.length === 0) return;
    e.preventDefault();
    for (const file of files) {
      const dataUrl = await optimizeImageBlobToDataUrl(file);
      insertImageDataUrl(dataUrl, file.name || 'imagem');
    }
  };

  const applyImageWidth = (figure: HTMLElement, widthPx: number | null) => {
    const img = figure.querySelector('img') as HTMLImageElement | null;
    if (!img) return;
    if (widthPx === null) {
      delete figure.dataset.imageWidth;
      img.style.width = '';
      img.style.maxHeight = '';
    } else {
      const clamped = Math.max(120, Math.min(1100, Math.round(widthPx)));
      figure.dataset.imageWidth = String(clamped);
      img.style.width = `${clamped}px`;
      img.style.maxHeight = 'none';
    }
    syncMarkdown();
  };

  const handleEditorMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.dataset.resizeImg !== 'true') return;
    const figure = target.closest('figure') as HTMLElement | null;
    const img = figure?.querySelector('img') as HTMLImageElement | null;
    if (!figure || !img) return;

    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startWidth = img.getBoundingClientRect().width;

    const onMove = (ev: MouseEvent) => {
      const nextWidth = Math.max(120, Math.min(1100, Math.round(startWidth + (ev.clientX - startX))));
      figure.dataset.imageWidth = String(nextWidth);
      img.style.width = `${nextWidth}px`;
      img.style.maxHeight = 'none';
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      syncMarkdown();
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleEditorContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const figure = target.closest('figure.chronos-image-block') as HTMLElement | null;
    if (!figure) return;
    e.preventDefault();
    e.stopPropagation();
    setImageContextMenu({ x: e.clientX, y: e.clientY, figure });
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;

    // Remove pasted image button
    if (target.dataset.removeImg === 'true') {
      e.preventDefault();
      e.stopPropagation();
      const fig = target.closest('figure');
      fig?.remove();
      syncMarkdown();
      return;
    }

    // Interactive checkbox click
    if (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'checkbox') {
      const row = target.closest('.chronos-todo-row') as HTMLElement | null;
      if (row) {
        row.dataset.checked = String((target as HTMLInputElement).checked);
        syncMarkdown();
      }
      return;
    }

    // Wiki-Link click
    const wikiEl = target.closest('[data-wikilink]') as HTMLElement | null;
    if (wikiEl?.dataset.wikilink) {
      e.preventDefault();
      onWikiLinkClick(wikiEl.dataset.wikilink);
    }
  };

  // Toolbar helpers
  const execFormat = (cmd: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, value);
    syncMarkdown();
  };

  const insertDivider = () => {
    editorRef.current?.focus();
    const block = getCurrentBlockElement();
    const hr = document.createElement('hr');
    const p = document.createElement('p');
    p.innerHTML = '<br>';
    if (block) {
      block.after(hr);
      hr.after(p);
    } else {
      editorRef.current?.appendChild(hr);
      editorRef.current?.appendChild(p);
    }
    placeCaretAtEnd(p);
    syncMarkdown();
  };

  const insertChecklist = () => {
    editorRef.current?.focus();
    const block = getCurrentBlockElement();
    const row = createTodoRowElement('', false);
    if (block) {
      block.after(row);
    } else {
      editorRef.current?.appendChild(row);
    }
    const span = row.querySelector('.chronos-todo-text') as HTMLElement;
    placeCaretAtEnd(span);
    syncMarkdown();
  };

  const insertCodeBlock = () => {
    editorRef.current?.focus();
    const block = getCurrentBlockElement();
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.textContent = '// código aqui';
    pre.appendChild(code);
    const p = document.createElement('p');
    p.innerHTML = '<br>';
    if (block) {
      block.after(pre);
      pre.after(p);
    } else {
      editorRef.current?.appendChild(pre);
      editorRef.current?.appendChild(p);
    }
    placeCaretAtEnd(code);
    syncMarkdown();
  };

  const insertWikiLink = (title: string) => {
    editorRef.current?.focus();
    const spanHtml = `&nbsp;<span class="chronos-wikilink" data-wikilink="${title.replace(/"/g, '&quot;')}">[[${escapeHtml(title)}]]</span>&nbsp;`;
    document.execCommand('insertHTML', false, spanHtml);
    setLinkMenuOpen(false);
    syncMarkdown();
  };

  const handleRawKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const ta = e.currentTarget;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const indentStr = '    ';

    if (e.shiftKey) {
      const lineStart = content.lastIndexOf('\n', start - 1) + 1;
      const lineText = content.slice(lineStart);
      const match = lineText.match(/^( {1,4}|\t)/);
      if (!match) return;
      const removeLen = match[1].length;
      const next =
        content.slice(0, lineStart) + content.slice(lineStart + removeLen);
      onChange(next);
      requestAnimationFrame(() => {
        ta.selectionStart = Math.max(lineStart, start - removeLen);
        ta.selectionEnd = Math.max(lineStart, end - removeLen);
      });
      return;
    }

    const next = content.slice(0, start) + indentStr + content.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      ta.selectionStart = ta.selectionEnd = start + indentStr.length;
    });
  };

  const handleEditorWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setNoteZoom((z) =>
      e.deltaY < 0 ? Math.min(220, z + 10) : Math.max(70, z - 10)
    );
  };

  return (
    <div
      ref={containerRef}
      onWheel={handleEditorWheel}
      className="flex flex-col h-full min-h-0 overflow-hidden bg-surface-base"
    >
      {/* Sleek Single-Bar Obsidian Formatting Toolbar */}
      <div className="px-5 py-2 border-b border-line-subtle bg-surface-subtle/40 flex items-center justify-between gap-2 flex-wrap shrink-0 relative">
        <div className={`flex items-center gap-1 flex-wrap ${rawMode ? 'opacity-40 pointer-events-none' : ''}`}>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('formatBlock', 'p')}
          title="Texto normal"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Type className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('formatBlock', 'h1')}
          title="Título 1 (ou digite # + Espaço)"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Heading1 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('formatBlock', 'h2')}
          title="Título 2 (ou digite ## + Espaço)"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Heading2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('formatBlock', 'h3')}
          title="Título 3 (ou digite ### + Espaço)"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Heading3 className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-line-subtle mx-1" />

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('bold')}
          title="Negrito (Ctrl+B)"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Bold className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('italic')}
          title="Itálico (Ctrl+I)"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Italic className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('insertUnorderedList')}
          title="Lista (ou digite - + Espaço)"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <List className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('insertOrderedList')}
          title="Lista numerada (ou digite 1. + Espaço)"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <ListOrdered className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={insertChecklist}
          title="Checklist (ou digite [] + Espaço)"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <CheckSquare className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('formatBlock', 'blockquote')}
          title="Citação (ou digite > + Espaço)"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Quote className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-line-subtle mx-1" />

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={insertDivider}
          title="Divisão horizontal (ou digite --- + Enter)"
          className="px-2 py-1 rounded-md text-[11px] font-medium text-content-secondary hover:bg-surface-hover hover:text-content-primary inline-flex items-center gap-1"
        >
          <Minus className="w-3.5 h-3.5" />
          Divisão
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={insertCodeBlock}
          title="Bloco de código"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Code className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => fileInputRef.current?.click()}
          title="Inserir imagem (ou cole com Ctrl+V / arraste para a nota)"
          className="px-2 py-1 rounded-md text-[11px] font-medium text-content-secondary hover:bg-surface-hover hover:text-content-primary inline-flex items-center gap-1"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          Imagem
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const dataUrl = await optimizeImageBlobToDataUrl(file);
            insertImageDataUrl(dataUrl, file.name);
            e.target.value = '';
          }}
        />

        <div className="relative">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setLinkMenuOpen((v) => !v)}
            title="Conectar outra folha com [[Wiki-Link]]"
            className="px-2 py-1 rounded-md text-[11px] font-semibold text-accent hover:bg-accent-soft inline-flex items-center gap-1"
          >
            <Link2 className="w-3.5 h-3.5" />
            Vincular folha
          </button>

          {linkMenuOpen && (
            <div className="absolute left-0 top-full mt-1 z-30 w-60 rounded-xl bg-surface-elevated border border-line-strong shadow-2xl p-1.5 max-h-64 overflow-y-auto">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase text-content-muted">
                Inserir link para folha
              </div>
              {notes
                .filter((n) => n.id !== currentNoteId)
                .map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insertWikiLink(n.title || 'Sem título');
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-content-primary hover:bg-surface-hover truncate"
                  >
                    {n.title || 'Sem título'}
                  </button>
                ))}
              {notes.length <= 1 && (
                <div className="px-2.5 py-2 text-xs text-content-muted">
                  Crie outra folha para vincular.
                </div>
              )}
            </div>
          )}
        </div>
        </div>

        {/* Right Controls: Zoom + Raw Markdown Toggle */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center rounded-md border border-line-subtle bg-surface-elevated overflow-hidden">
            <button
              type="button"
              onClick={() => setNoteZoom((z) => Math.max(70, z - 10))}
              title="Diminuir fonte (Ctrl + -)"
              className="p-1 text-content-secondary hover:bg-surface-hover hover:text-content-primary"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setNoteZoom(100)}
              title="Resetar zoom para 100% (Ctrl + 0)"
              className="px-1.5 py-0.5 text-[10px] font-semibold text-content-secondary hover:bg-surface-hover min-w-[38px] text-center"
            >
              {noteZoom}%
            </button>
            <button
              type="button"
              onClick={() => setNoteZoom((z) => Math.min(220, z + 10))}
              title="Aumentar fonte (Ctrl + +)"
              className="p-1 text-content-secondary hover:bg-surface-hover hover:text-content-primary"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleRawMode}
            title={
              rawMode
                ? 'Voltar para visualização formatada'
                : 'Editar em Markdown cru'
            }
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 border transition-colors shrink-0 ${
              rawMode
                ? 'bg-accent text-white border-accent shadow-sm'
                : 'bg-surface-elevated border-line-subtle text-content-secondary hover:bg-surface-hover hover:text-content-primary'
            }`}
          >
            {rawMode ? (
              <>
                <Eye className="w-3.5 h-3.5" />
                Visual
              </>
            ) : (
              <>
                <FileCode2 className="w-3.5 h-3.5" />
                Markdown cru
              </>
            )}
          </button>
        </div>
      </div>

      {/* Editor Surface: Raw Markdown OR Continuous Unified WYSIWYG */}
      {rawMode ? (
        <div className="flex-1 min-h-0 flex flex-col px-8 py-6 overflow-hidden">
          <div className="max-w-3xl w-full mx-auto flex-1 min-h-0 flex flex-col">
            <div className="text-[11px] text-content-muted mb-2 flex items-center justify-between">
              <span>Modo Markdown cru — use Tab para indentar e Ctrl +/- para zoom.</span>
              <span>Alterações são salvas automaticamente</span>
            </div>
            <textarea
              value={content}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleRawKeyDown}
              spellCheck={false}
              style={{ fontSize: `${Math.round(13 * (noteZoom / 100))}px` }}
              placeholder="# Título da nota..."
              className="flex-1 w-full p-4 rounded-xl bg-surface-subtle border border-line-subtle font-mono leading-relaxed text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent resize-none select-text"
            />
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-8 py-6">
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={syncMarkdown}
            onKeyDown={handleKeyDown}
            onMouseDown={handleEditorMouseDown}
            onContextMenu={handleEditorContextMenu}
            onPaste={(e) => void handlePaste(e)}
            onDrop={(e) => void handleDrop(e)}
            onClick={handleEditorClick}
            style={{ fontSize: `${(15 * (noteZoom / 100)).toFixed(1)}px` }}
            data-placeholder="Comece a escrever... Use Tab para indentar, # + Espaço para títulos, --- + Enter para divisão, Ctrl+V para colar imagens ou Ctrl +/- para zoom."
            className="chronos-prose max-w-3xl mx-auto min-h-[70vh] pb-24 select-text"
          />
        </div>
      )}

      {/* Right-Click Context Menu for Images (Resize & Delete) */}
      {imageContextMenu && (
        <div
          style={{ left: imageContextMenu.x, top: imageContextMenu.y }}
          className="fixed z-[70] w-48 rounded-xl bg-surface-elevated border border-line-strong shadow-2xl p-1.5 text-xs"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase text-content-muted">
            Tamanho da imagem
          </div>
          <button
            type="button"
            onClick={() => {
              applyImageWidth(imageContextMenu.figure, 280);
              setImageContextMenu(null);
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-lg text-content-primary hover:bg-surface-hover"
          >
            Pequena (280px)
          </button>
          <button
            type="button"
            onClick={() => {
              applyImageWidth(imageContextMenu.figure, 520);
              setImageContextMenu(null);
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-lg text-content-primary hover:bg-surface-hover"
          >
            Média (520px)
          </button>
          <button
            type="button"
            onClick={() => {
              applyImageWidth(imageContextMenu.figure, null);
              setImageContextMenu(null);
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-lg text-content-primary hover:bg-surface-hover"
          >
            Original / Grande (100%)
          </button>
          <div className="my-1 border-t border-line-subtle" />
          <button
            type="button"
            onClick={() => {
              imageContextMenu.figure.remove();
              setImageContextMenu(null);
              syncMarkdown();
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 font-semibold inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Excluir imagem
          </button>
        </div>
      )}
    </div>
  );
};
