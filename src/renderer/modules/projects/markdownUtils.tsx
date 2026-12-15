import React from 'react';

const WIKILINK_REGEX = /\[\[([^[\]]+?)\]\]/g;

/** Extract all unique [[Target Note]] titles referenced in a Markdown string */
export function extractWikiLinks(markdown: string): string[] {
  const found = new Set<string>();
  let match: RegExpExecArray | null;
  const regex = new RegExp(WIKILINK_REGEX.source, 'g');
  while ((match = regex.exec(markdown)) !== null) {
    const raw = match[1].split('|')[0].trim();
    if (raw) found.add(raw);
  }
  return Array.from(found);
}

interface InlineOptions {
  existingNoteTitles: Set<string>;
  onWikiLinkClick: (targetTitle: string) => void;
}

function renderInline(text: string, opts: InlineOptions): React.ReactNode[] {
  // Tokenize [[wikilinks]], `code`, **bold**, *italic*
  const tokenRegex =
    /(\[\[[^[\]]+?\]\]|`[^`]+`|\*\*[^*]+?\*\*|\*[^*]+?\*|\[[^\]]+\]\(https?:\/\/[^)]+\))/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  let keyIdx = 0;

  while ((m = tokenRegex.exec(text)) !== null) {
    if (m.index > lastIndex) {
      nodes.push(text.slice(lastIndex, m.index));
    }
    const token = m[0];
    keyIdx++;

    if (token.startsWith('[[')) {
      const inner = token.slice(2, -2);
      const [rawTarget, rawAlias] = inner.split('|');
      const target = rawTarget.trim();
      const label = (rawAlias ?? rawTarget).trim();
      const exists = opts.existingNoteTitles.has(target.toLowerCase());
      nodes.push(
        <button
          key={`wl-${keyIdx}`}
          type="button"
          onClick={() => opts.onWikiLinkClick(target)}
          title={exists ? `Abrir nota "${target}"` : `Criar e abrir nota "${target}"`}
          className={`inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md text-xs font-semibold transition-colors align-baseline ${
            exists
              ? 'bg-accent-soft text-accent hover:brightness-95 dark:hover:brightness-110'
              : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-dashed border-amber-500/40 hover:bg-amber-500/25'
          }`}
        >
          {label}
        </button>
      );
    } else if (token.startsWith('`')) {
      nodes.push(
        <code
          key={`cd-${keyIdx}`}
          className="px-1.5 py-0.5 rounded bg-surface-hover text-accent font-mono text-[12px]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**')) {
      nodes.push(
        <strong key={`b-${keyIdx}`} className="font-bold text-content-primary">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*')) {
      nodes.push(
        <em key={`i-${keyIdx}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (linkMatch) {
        nodes.push(
          <a
            key={`a-${keyIdx}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noreferrer"
            className="text-accent underline hover:opacity-80"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    }

    lastIndex = m.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export const MarkdownPreview: React.FC<{
  content: string;
  existingNoteTitles: Set<string>;
  onWikiLinkClick: (title: string) => void;
}> = ({ content, existingNoteTitles, onWikiLinkClick }) => {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const elements: React.ReactNode[] = [];
  const opts: InlineOptions = { existingNoteTitles, onWikiLinkClick };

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
      elements.push(
        <pre
          key={`code-${i}`}
          className="my-3 p-3.5 rounded-xl bg-surface-subtle border border-line-subtle overflow-x-auto text-xs font-mono text-content-primary leading-relaxed"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      i++;
      continue;
    }

    if (!line.trim()) {
      elements.push(<div key={`sp-${i}`} className="h-2" />);
      i++;
      continue;
    }

    // Headings
    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const text = hMatch[2];
      const cls =
        level === 1
          ? 'text-xl font-bold text-content-primary mt-3 mb-2 pb-1.5 border-b border-line-subtle'
          : level === 2
            ? 'text-base font-bold text-content-primary mt-4 mb-1.5'
            : level === 3
              ? 'text-sm font-bold text-content-primary mt-3 mb-1'
              : 'text-xs font-bold uppercase tracking-wider text-content-secondary mt-3 mb-1';
      elements.push(
        <div key={`h-${i}`} className={cls}>
          {renderInline(text, opts)}
        </div>
      );
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(\-{3,}|\*{3,})$/.test(line.trim())) {
      elements.push(<hr key={`hr-${i}`} className="my-4 border-line-subtle" />);
      i++;
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('> ')) {
      elements.push(
        <blockquote
          key={`bq-${i}`}
          className="my-2 pl-3 border-l-4 border-accent/60 text-xs text-content-secondary italic"
        >
          {renderInline(line.trim().slice(2), opts)}
        </blockquote>
      );
      i++;
      continue;
    }

    // Checklist item
    const checkMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.+)$/);
    if (checkMatch) {
      const checked = checkMatch[1].toLowerCase() === 'x';
      elements.push(
        <div key={`chk-${i}`} className="flex items-start gap-2 my-1 text-sm">
          <span
            className={`mt-1 w-3.5 h-3.5 rounded border inline-flex items-center justify-center text-[10px] shrink-0 ${
              checked
                ? 'bg-emerald-500 border-emerald-500 text-white'
                : 'border-line-strong bg-surface-subtle'
            }`}
          >
            {checked ? '✓' : ''}
          </span>
          <span
            className={
              checked ? 'line-through text-content-muted' : 'text-content-primary'
            }
          >
            {renderInline(checkMatch[2], opts)}
          </span>
        </div>
      );
      i++;
      continue;
    }

    // Bullet list
    const ulMatch = line.match(/^\s*[-*]\s+(.+)$/);
    if (ulMatch) {
      elements.push(
        <div key={`ul-${i}`} className="flex items-start gap-2 my-1 text-sm text-content-primary">
          <span className="text-accent font-bold mt-0.5">•</span>
          <span className="flex-1 leading-relaxed">{renderInline(ulMatch[1], opts)}</span>
        </div>
      );
      i++;
      continue;
    }

    // Numbered list
    const olMatch = line.match(/^\s*(\d+\.)\s+(.+)$/);
    if (olMatch) {
      elements.push(
        <div key={`ol-${i}`} className="flex items-start gap-2 my-1 text-sm text-content-primary">
          <span className="text-content-muted font-semibold text-xs mt-0.5">
            {olMatch[1]}
          </span>
          <span className="flex-1 leading-relaxed">{renderInline(olMatch[2], opts)}</span>
        </div>
      );
      i++;
      continue;
    }

    // Paragraph
    elements.push(
      <p key={`p-${i}`} className="text-sm text-content-primary leading-relaxed my-1">
        {renderInline(line, opts)}
      </p>
    );
    i++;
  }

  return <div className="select-text">{elements}</div>;
};
