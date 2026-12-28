import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function renderInline(text: string, keyPrefix = 'in'): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let tokenIdx = 0;

  while (cursor < text.length) {
    const rest = text.slice(cursor);

    // 1. Inline code: `code`
    if (rest.startsWith('`')) {
      const end = rest.indexOf('`', 1);
      if (end > 1) {
        const codeText = rest.slice(1, end);
        nodes.push(
          <code key={`${keyPrefix}-c-${tokenIdx++}`} className="md-inline-code">
            {codeText}
          </code>
        );
        cursor += end + 1;
        continue;
      }
    }

    // 2. Link: [label](url)
    if (rest.startsWith('[')) {
      const linkMatch = /^\[([^\]\n]+)\]\(([^)\s]+)\)/.exec(rest);
      if (linkMatch) {
        const [full, label, href] = linkMatch;
        if (isSafeHttpUrl(href)) {
          nodes.push(
            <a
              key={`${keyPrefix}-a-${tokenIdx++}`}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {label}
            </a>
          );
        } else {
          nodes.push(label);
        }
        cursor += full.length;
        continue;
      }
    }

    // 3. Bold: **text**
    if (rest.startsWith('**')) {
      const end = rest.indexOf('**', 2);
      if (end > 2) {
        const inner = rest.slice(2, end);
        nodes.push(
          <strong key={`${keyPrefix}-b-${tokenIdx++}`}>
            {renderInline(inner, `${keyPrefix}-b${tokenIdx}`)}
          </strong>
        );
        cursor += end + 2;
        continue;
      }
    }

    // 4. Italic: *text*
    if (rest.startsWith('*') && !rest.startsWith('**')) {
      const end = rest.indexOf('*', 1);
      if (end > 1) {
        const inner = rest.slice(1, end);
        nodes.push(
          <em key={`${keyPrefix}-i-${tokenIdx++}`}>
            {renderInline(inner, `${keyPrefix}-i${tokenIdx}`)}
          </em>
        );
        cursor += end + 1;
        continue;
      }
    }

    // 5. Italic with underscores: _text_ (word-boundary guarded so snake_case stays intact)
    if (rest.startsWith('_')) {
      const prevChar = cursor > 0 ? text[cursor - 1] : '';
      const prevIsWord = /[A-Za-z0-9_]/.test(prevChar);
      if (!prevIsWord) {
        const end = rest.indexOf('_', 1);
        const afterChar = end > 1 ? rest[end + 1] || '' : '';
        const afterIsWord = /[A-Za-z0-9_]/.test(afterChar);
        if (end > 1 && !afterIsWord) {
          const inner = rest.slice(1, end);
          nodes.push(
            <em key={`${keyPrefix}-u-${tokenIdx++}`}>
              {renderInline(inner, `${keyPrefix}-u${tokenIdx}`)}
            </em>
          );
          cursor += end + 1;
          continue;
        }
      }
    }

    // Plain text until next potential markdown delimiter
    const nextSpecial = rest.slice(1).search(/[`[*_]/);
    if (nextSpecial === -1) {
      nodes.push(rest);
      break;
    } else {
      nodes.push(rest.slice(0, nextSpecial + 1));
      cursor += nextSpecial + 1;
    }
  }

  return nodes;
}

const CodeBlock: React.FC<{ code: string; language: string }> = ({ code, language }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const ta = document.createElement('textarea');
        ta.value = code;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="md-code-block">
      <div className="md-code-header">
        <span>{language || 'code'}</span>
        <button
          type="button"
          className="md-code-copy"
          onClick={handleCopy}
          aria-label={copied ? 'Copied code to clipboard' : 'Copy code to clipboard'}
        >
          {copied ? (
            <>
              <Check size={13} /> Copied
            </>
          ) : (
            <>
              <Copy size={13} /> Copy
            </>
          )}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
};

function isFenceStart(line: string): boolean {
  return /^\s{0,3}```/.test(line);
}

function isHeading(line: string): RegExpExecArray | null {
  return /^(#{1,3})\s+(.+)$/.exec(line.trim());
}

function isBlockquote(line: string): boolean {
  return /^\s*>\s?/.test(line);
}

function isUnorderedItem(line: string): RegExpExecArray | null {
  return /^\s*[-*]\s+(.+)$/.exec(line);
}

function isOrderedItem(line: string): RegExpExecArray | null {
  return /^\s*\d+\.\s+(.+)$/.exec(line);
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content, className }) => {
  const normalized = (content || '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];

  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (line.trim() === '') {
      i++;
      continue;
    }

    // Fenced code block
    if (isFenceStart(line)) {
      const lang = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !isFenceStart(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && isFenceStart(lines[i])) {
        i++;
      }
      blocks.push(<CodeBlock key={`b-${blockKey++}`} code={codeLines.join('\n')} language={lang} />);
      continue;
    }

    // Headings (#, ##, ###)
    const headingMatch = isHeading(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].trim();
      const key = `b-${blockKey++}`;
      const children = renderInline(text, key);
      if (level === 1) {
        blocks.push(<h1 key={key}>{children}</h1>);
      } else if (level === 2) {
        blocks.push(<h2 key={key}>{children}</h2>);
      } else {
        blocks.push(<h3 key={key}>{children}</h3>);
      }
      i++;
      continue;
    }

    // Blockquote
    if (isBlockquote(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && isBlockquote(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      const key = `b-${blockKey++}`;
      blocks.push(
        <blockquote key={key} className="md-blockquote">
          {quoteLines.map((qLine, idx) => (
            <React.Fragment key={`${key}-q-${idx}`}>
              {idx > 0 && <br />}
              {renderInline(qLine, `${key}-q-${idx}`)}
            </React.Fragment>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (isUnorderedItem(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = isUnorderedItem(lines[i]);
        if (!m) break;
        items.push(m[1]);
        i++;
      }
      const key = `b-${blockKey++}`;
      blocks.push(
        <ul key={key} className="md-list">
          {items.map((item, idx) => (
            <li key={`${key}-li-${idx}`}>{renderInline(item, `${key}-li-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (isOrderedItem(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = isOrderedItem(lines[i]);
        if (!m) break;
        items.push(m[1]);
        i++;
      }
      const key = `b-${blockKey++}`;
      blocks.push(
        <ol key={key} className="md-list">
          {items.map((item, idx) => (
            <li key={`${key}-oi-${idx}`}>{renderInline(item, `${key}-oi-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (consecutive non-block lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !isFenceStart(lines[i]) &&
      !isHeading(lines[i]) &&
      !isBlockquote(lines[i]) &&
      !isUnorderedItem(lines[i]) &&
      !isOrderedItem(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    const key = `b-${blockKey++}`;
    blocks.push(
      <p key={key}>
        {paraLines.map((pLine, idx) => (
          <React.Fragment key={`${key}-p-${idx}`}>
            {idx > 0 && <br />}
            {renderInline(pLine, `${key}-p-${idx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className={className ? `md-prose ${className}` : 'md-prose'}>{blocks}</div>;
};
