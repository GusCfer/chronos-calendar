import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  CheckSquare,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  Minus,
  Quote,
} from 'lucide-react';
import type { ProjectNote } from '@shared/types';

interface ObsidianMarkdownEditorProps {
  content: string;
  notes: ProjectNote[];
  currentNoteId: string;
  onChange: (nextContent: string) => void;
  onWikiLinkClick: (targetTitle: string) => void;
}

function renderInlineRich(
  text: string,
  existingTitles: Set<string>,
  onWikiLinkClick: (target: string) => void
): React.ReactNode[] {
  const regex =
    /(\[\[[^[\]]+?\]\]|`[^`]+`|\*\*[^*]+?\*\*|\*[^*]+?\*|\[[^\]]+\]\(https?:\/\/[^)]+\))/g;
  const parts: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let idx = 0;

  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const tok = m[0];
    idx++;

    if (tok.startsWith('[[')) {
      const inner = tok.slice(2, -2);
      const [rawTarget, rawAlias] = inner.split('|');
      const target = rawTarget.trim();
      const label = (rawAlias ?? rawTarget).trim();
      const exists = existingTitles.has(target.toLowerCase());
      parts.push(
        <button
          key={`wl-${idx}`}
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onWikiLinkClick(target);
          }}
          className={`inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md text-xs font-semibold transition-colors align-baseline ${
            exists
              ? 'bg-accent-soft text-accent hover:brightness-95 dark:hover:brightness-110'
              : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-dashed border-amber-500/40'
          }`}
        >
          {label}
        </button>
      );
    } else if (tok.startsWith('`')) {
      parts.push(
        <code
          key={`cd-${idx}`}
          className="px-1.5 py-0.5 rounded bg-surface-hover text-accent font-mono text-[12px]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    } else if (tok.startsWith('**')) {
      parts.push(
        <strong key={`b-${idx}`} className="font-bold text-content-primary">
          {tok.slice(2, -2)}
        </strong>
      );
    } else if (tok.startsWith('*')) {
      parts.push(
        <em key={`i-${idx}`} className="italic">
          {tok.slice(1, -1)}
        </em>
      );
    } else if (tok.startsWith('[')) {
      const lm = tok.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (lm) {
        parts.push(
          <a
            key={`a-${idx}`}
            href={lm[2]}
            target="_blank"
            rel="noreferrer"
            onMouseDown={(e) => e.stopPropagation()}
            className="text-accent underline hover:opacity-80"
          >
            {lm[1]}
          </a>
        );
      } else {
        parts.push(tok);
      }
    }
    last = m.index + tok.length;
  }

  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function getLineTypographyClass(line: string): string {
  if (/^#\s/.test(line)) return 'text-2xl font-bold text-content-primary leading-snug';
  if (/^##\s/.test(line)) return 'text-xl font-bold text-content-primary leading-snug';
  if (/^###\s/.test(line)) return 'text-base font-bold text-content-primary leading-snug';
  if (/^####\s/.test(line))
    return 'text-xs font-bold uppercase tracking-wider text-content-secondary';
  if (/^>\s?/.test(line)) return 'text-sm italic text-content-secondary';
  if (/^```/.test(line.trim())) return 'text-xs font-mono text-accent';
  return 'text-sm text-content-primary leading-relaxed';
}

export const ObsidianMarkdownEditor: React.FC<ObsidianMarkdownEditorProps> = ({
  content,
  notes,
  currentNoteId,
  onChange,
  onWikiLinkClick,
}) => {
  const lines = useMemo(() => {
    const split = content.replace(/\r\n/g, '\n').split('\n');
    return split.length === 0 ? [''] : split;
  }, [content]);

  const [activeLine, setActiveLine] = useState<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const existingTitles = useMemo(
    () => new Set(notes.map((n) => n.title.trim().toLowerCase())),
    [notes]
  );

  // Track which lines are inside fenced ``` code blocks
  const codeBlockLines = useMemo(() => {
    const inside = new Set<number>();
    let inFence = false;
    lines.forEach((line, idx) => {
      if (line.trim().startsWith('```')) {
        inside.add(idx);
        inFence = !inFence;
      } else if (inFence) {
        inside.add(idx);
      }
    });
    return inside;
  }, [lines]);

  // Focus & auto-grow active line textarea
  useEffect(() => {
    if (activeLine === null) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [activeLine, lines[activeLine ?? 0]]);

  const commitLines = (nextLines: string[]) => {
    onChange(nextLines.join('\n'));
  };

  const updateLine = (index: number, value: string) => {
    const next = [...lines];
    // Handle multi-line paste gracefully
    if (value.includes('\n')) {
      const pasted = value.replace(/\r\n/g, '\n').split('\n');
      next.splice(index, 1, ...pasted);
      commitLines(next);
      setActiveLine(index + pasted.length - 1);
      return;
    }
    next[index] = value;
    commitLines(next);
  };

  const toggleCheckboxAtLine = (index: number) => {
    const line = lines[index];
    if (!line) return;
    const next = [...lines];
    if (/^\s*[-*]\s+\[\s\]\s/.test(line)) {
      next[index] = line.replace(/\[\s\]/, '[x]');
    } else if (/^\s*[-*]\s+\[[xX]\]\s/.test(line)) {
      next[index] = line.replace(/\[[xX]\]/, '[ ]');
    }
    commitLines(next);
  };

  const handleLineKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLTextAreaElement>
  ) => {
    const line = lines[index] ?? '';
    const cursor = e.currentTarget.selectionStart ?? 0;

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const before = line.slice(0, cursor);
      const after = line.slice(cursor);

      // Smart list continuation (Obsidian behavior)
      let continuation = '';
      if (/^\s*[-*]\s+\[[ xX]\]\s+/.test(before)) {
        if (before.replace(/^\s*[-*]\s+\[[ xX]\]\s+/, '').trim() === '') {
          // Empty checklist item -> exit list
          const next = [...lines];
          next[index] = '';
          commitLines(next);
          return;
        }
        continuation = '- [ ] ';
      } else if (/^\s*[-*]\s+/.test(before)) {
        if (before.replace(/^\s*[-*]\s+/, '').trim() === '') {
          const next = [...lines];
          next[index] = '';
          commitLines(next);
          return;
        }
        continuation = '- ';
      } else if (/^\s*(\d+)\.\s+/.test(before)) {
        const m = before.match(/^\s*(\d+)\.\s+/);
        if (m && before.slice(m[0].length).trim() === '') {
          const next = [...lines];
          next[index] = '';
          commitLines(next);
          return;
        }
        continuation = `${(m ? Number(m[1]) : 1) + 1}. `;
      } else if (/^>\s+/.test(before)) {
        if (before.replace(/^>\s+/, '').trim() === '') {
          const next = [...lines];
          next[index] = '';
          commitLines(next);
          return;
        }
        continuation = '> ';
      }

      const next = [...lines];
      next.splice(index, 1, before, `${continuation}${after}`);
      commitLines(next);
      setActiveLine(index + 1);
      requestAnimationFrame(() => {
        if (inputRef.current) {
          inputRef.current.selectionStart = continuation.length;
          inputRef.current.selectionEnd = continuation.length;
        }
      });
    } else if (e.key === 'Backspace' && cursor === 0 && index > 0) {
      if (e.currentTarget.selectionEnd === 0) {
        e.preventDefault();
        const prevLine = lines[index - 1];
        const next = [...lines];
        next.splice(index - 1, 2, `${prevLine}${line}`);
        commitLines(next);
        setActiveLine(index - 1);
        requestAnimationFrame(() => {
          if (inputRef.current) {
            inputRef.current.selectionStart = prevLine.length;
            inputRef.current.selectionEnd = prevLine.length;
          }
        });
      }
    } else if (e.key === 'ArrowUp' && index > 0) {
      e.preventDefault();
      setActiveLine(index - 1);
    } else if (e.key === 'ArrowDown' && index < lines.length - 1) {
      e.preventDefault();
      setActiveLine(index + 1);
    } else if (e.key === 'Escape') {
      setActiveLine(null);
    }
  };

  // Quick Formatting Toolbar actions (instant live formatting on current or last line)
  const applyLinePrefix = (prefix: string) => {
    const idx = activeLine !== null ? activeLine : lines.length - 1;
    const next = [...lines];
    const current = next[idx] ?? '';
    const cleaned = current.replace(/^(#{1,4}\s+|[-*]\s+\[[ xX]\]\s+|[-*]\s+|>\s+)/, '');
    next[idx] = `${prefix}${cleaned}`;
    commitLines(next);
    setActiveLine(idx);
  };

  const insertBlockBelow = (blockLines: string[]) => {
    const idx = activeLine !== null ? activeLine : lines.length - 1;
    const next = [...lines];
    next.splice(idx + 1, 0, ...blockLines);
    commitLines(next);
    setActiveLine(idx + blockLines.length);
  };

  const wrapSelectionOrAppend = (before: string, after: string, placeholder: string) => {
    const idx = activeLine !== null ? activeLine : lines.length - 1;
    const el = inputRef.current;
    const next = [...lines];
    const current = next[idx] ?? '';
    if (el && activeLine === idx && el.selectionStart !== el.selectionEnd) {
      const s = el.selectionStart;
      const end = el.selectionEnd;
      next[idx] =
        current.slice(0, s) + before + current.slice(s, end) + after + current.slice(end);
    } else {
      const sep = current.length === 0 || current.endsWith(' ') ? '' : ' ';
      next[idx] = `${current}${sep}${before}${placeholder}${after}`;
    }
    commitLines(next);
    setActiveLine(idx);
  };

  // Autocomplete when active line ends with `[[query`
  const wikiAutocomplete = useMemo(() => {
    if (activeLine === null) return null;
    const line = lines[activeLine] ?? '';
    const m = line.match(/\[\[([^[\]]*)$/);
    if (!m) return null;
    const query = m[1].toLowerCase();
    const matches = notes
      .filter(
        (n) =>
          n.id !== currentNoteId &&
          n.title.toLowerCase().includes(query)
      )
      .slice(0, 6);
    return { query, matches };
  }, [activeLine, lines, notes, currentNoteId]);

  const completeWikiLink = (title: string) => {
    if (activeLine === null) return;
    const line = lines[activeLine] ?? '';
    const replaced = line.replace(/\[\[([^[\]]*)$/, `[[${title}]]`);
    updateLine(activeLine, replaced);
  };

  return (
    <div className="flex flex-col h-full min-h-0 overflow-hidden bg-surface-base">
      {/* Compact Obsidian Formatting Bar */}
      <div className="px-4 py-1.5 border-b border-line-subtle bg-surface-subtle/40 flex items-center gap-1 flex-wrap shrink-0">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyLinePrefix('# ')}
          title="Título 1 (# )"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Heading1 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyLinePrefix('## ')}
          title="Título 2 (## )"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Heading2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyLinePrefix('### ')}
          title="Título 3 (### )"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Heading3 className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-line-subtle mx-1" />

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => wrapSelectionOrAppend('**', '**', 'negrito')}
          title="Negrito (**texto**)"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Bold className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => wrapSelectionOrAppend('*', '*', 'itálico')}
          title="Itálico (*texto*)"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Italic className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyLinePrefix('- ')}
          title="Lista (- )"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <List className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyLinePrefix('- [ ] ')}
          title="Checklist (- [ ] )"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <CheckSquare className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyLinePrefix('> ')}
          title="Citação (> )"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Quote className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-line-subtle mx-1" />

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => insertBlockBelow(['---', ''])}
          title="Inserir divisão horizontal (---)"
          className="px-2 py-1 rounded-md text-[11px] font-medium text-content-secondary hover:bg-surface-hover hover:text-content-primary inline-flex items-center gap-1"
        >
          <Minus className="w-3.5 h-3.5" />
          Divisão
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => insertBlockBelow(['```', '', '```'])}
          title="Bloco de código"
          className="p-1.5 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary"
        >
          <Code className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => wrapSelectionOrAppend('[[', ']]', 'Nome da Nota')}
          title="Inserir Wiki-Link [[Nota]]"
          className="px-2 py-1 rounded-md text-[11px] font-medium text-accent hover:bg-accent-soft inline-flex items-center gap-1"
        >
          <Link2 className="w-3.5 h-3.5" />
          [[Link]]
        </button>
      </div>

      {/* Single-Screen Live Preview Document Canvas */}
      <div
        className="flex-1 overflow-y-auto px-6 py-5 cursor-text select-text"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setActiveLine(lines.length - 1);
          }
        }}
      >
        <div className="max-w-3xl mx-auto space-y-1 pb-24">
          {lines.map((line, idx) => {
            const isActive = activeLine === idx;
            const inCode = codeBlockLines.has(idx);

            if (isActive) {
              return (
                <div key={idx} className="relative">
                  <textarea
                    ref={inputRef}
                    rows={1}
                    value={line}
                    onChange={(e) => updateLine(idx, e.target.value)}
                    onKeyDown={(e) => handleLineKeyDown(idx, e)}
                    onBlur={() => {
                      // Small delay allows clicking autocomplete buttons
                      setTimeout(() => {
                        setActiveLine((cur) => (cur === idx ? null : cur));
                      }, 140);
                    }}
                    placeholder={
                      idx === 0
                        ? 'Digite # Título, --- para divisão, - [ ] para tarefa ou [[Nota]]...'
                        : ''
                    }
                    className={`w-full bg-surface-subtle/60 rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-accent/40 resize-none overflow-hidden ${getLineTypographyClass(line)}`}
                  />

                  {/* Inline [[Wiki-Link]] Autocomplete */}
                  {wikiAutocomplete && wikiAutocomplete.matches.length > 0 && (
                    <div className="absolute left-0 top-full mt-1 z-30 w-64 rounded-xl bg-surface-elevated border border-line-strong shadow-2xl p-1">
                      <div className="px-2 py-1 text-[10px] font-semibold uppercase text-content-muted">
                        Conectar nota
                      </div>
                      {wikiAutocomplete.matches.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            completeWikiLink(n.title);
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-content-primary hover:bg-surface-hover truncate"
                        >
                          {n.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            }

            // LIVE RENDERED BLOCKS (Obsidian Live Preview!)
            // 1. Horizontal Divider (--- or ***)
            if (!inCode && /^(\-{3,}|\*{3,})$/.test(line.trim())) {
              return (
                <div
                  key={idx}
                  onClick={() => setActiveLine(idx)}
                  className="py-2.5 px-2 rounded-lg hover:bg-surface-hover/40 cursor-text"
                >
                  <hr className="border-t-2 border-line-strong" />
                </div>
              );
            }

            // 2. Code fence / code line
            if (inCode) {
              if (line.trim().startsWith('```')) {
                return (
                  <div
                    key={idx}
                    onClick={() => setActiveLine(idx)}
                    className="px-2 py-0.5 text-[10px] font-mono text-content-muted hover:bg-surface-hover/50 rounded cursor-text"
                  >
                    {line.trim()}
                  </div>
                );
              }
              return (
                <div
                  key={idx}
                  onClick={() => setActiveLine(idx)}
                  className="px-3 py-0.5 bg-surface-subtle font-mono text-xs text-content-primary border-l-2 border-accent/50 whitespace-pre-wrap"
                >
                  {line || ' '}
                </div>
              );
            }

            // 3. Empty line
            if (!line.trim()) {
              return (
                <div
                  key={idx}
                  onClick={() => setActiveLine(idx)}
                  className="h-5 rounded hover:bg-surface-hover/30 cursor-text"
                />
              );
            }

            // 4. Headings (# - ####)
            const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
            if (hMatch) {
              const lvl = hMatch[1].length;
              const cls =
                lvl === 1
                  ? 'text-2xl font-bold text-content-primary pt-2 pb-1.5 border-b border-line-subtle'
                  : lvl === 2
                    ? 'text-xl font-bold text-content-primary pt-2 pb-0.5'
                    : lvl === 3
                      ? 'text-base font-bold text-content-primary pt-1.5'
                      : 'text-xs font-bold uppercase tracking-wider text-content-secondary pt-1';
              return (
                <div
                  key={idx}
                  onClick={() => setActiveLine(idx)}
                  className={`px-2 rounded-lg hover:bg-surface-hover/40 cursor-text ${cls}`}
                >
                  {renderInlineRich(hMatch[2], existingTitles, onWikiLinkClick)}
                </div>
              );
            }

            // 5. Interactive Checklist (- [ ] / - [x])
            const chkMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
            if (chkMatch) {
              const checked = chkMatch[1].toLowerCase() === 'x';
              return (
                <div
                  key={idx}
                  onClick={() => setActiveLine(idx)}
                  className="flex items-start gap-2.5 px-2 py-0.5 rounded-lg hover:bg-surface-hover/40 cursor-text text-sm"
                >
                  <button
                    type="button"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCheckboxAtLine(idx);
                    }}
                    className={`mt-1 w-4 h-4 rounded border inline-flex items-center justify-center text-[10px] shrink-0 transition-colors ${
                      checked
                        ? 'bg-emerald-500 border-emerald-500 text-white'
                        : 'border-line-strong bg-surface-subtle hover:border-accent'
                    }`}
                  >
                    {checked ? '✓' : ''}
                  </button>
                  <span
                    className={`flex-1 leading-relaxed ${
                      checked
                        ? 'line-through text-content-muted'
                        : 'text-content-primary'
                    }`}
                  >
                    {renderInlineRich(chkMatch[2], existingTitles, onWikiLinkClick)}
                  </span>
                </div>
              );
            }

            // 6. Bullet List
            const ulMatch = line.match(/^\s*[-*]\s+(.*)$/);
            if (ulMatch) {
              return (
                <div
                  key={idx}
                  onClick={() => setActiveLine(idx)}
                  className="flex items-start gap-2.5 px-2 py-0.5 rounded-lg hover:bg-surface-hover/40 cursor-text text-sm text-content-primary"
                >
                  <span className="text-accent font-bold mt-0.5">•</span>
                  <span className="flex-1 leading-relaxed">
                    {renderInlineRich(ulMatch[1], existingTitles, onWikiLinkClick)}
                  </span>
                </div>
              );
            }

            // 7. Numbered List
            const olMatch = line.match(/^\s*(\d+\.)\s+(.*)$/);
            if (olMatch) {
              return (
                <div
                  key={idx}
                  onClick={() => setActiveLine(idx)}
                  className="flex items-start gap-2.5 px-2 py-0.5 rounded-lg hover:bg-surface-hover/40 cursor-text text-sm text-content-primary"
                >
                  <span className="text-content-muted font-semibold text-xs mt-0.5">
                    {olMatch[1]}
                  </span>
                  <span className="flex-1 leading-relaxed">
                    {renderInlineRich(olMatch[2], existingTitles, onWikiLinkClick)}
                  </span>
                </div>
              );
            }

            // 8. Blockquote
            if (line.trim().startsWith('> ')) {
              return (
                <div
                  key={idx}
                  onClick={() => setActiveLine(idx)}
                  className="px-3 py-1 my-0.5 border-l-4 border-accent/60 bg-surface-subtle/50 rounded-r-lg text-sm italic text-content-secondary hover:bg-surface-hover/40 cursor-text"
                >
                  {renderInlineRich(line.trim().slice(2), existingTitles, onWikiLinkClick)}
                </div>
              );
            }

            // 9. Standard Paragraph
            return (
              <div
                key={idx}
                onClick={() => setActiveLine(idx)}
                className="px-2 py-0.5 rounded-lg hover:bg-surface-hover/40 cursor-text text-sm text-content-primary leading-relaxed"
              >
                {renderInlineRich(line, existingTitles, onWikiLinkClick)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
