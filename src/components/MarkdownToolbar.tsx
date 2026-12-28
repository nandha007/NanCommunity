import React, { useRef, useState } from 'react';
import { Bold, Code, Eye, Heading2, Italic, List, Pencil, Quote } from 'lucide-react';
import { MarkdownRenderer } from './MarkdownRenderer';

export interface MarkdownToolbarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  id?: string;
  minHeight?: number;
  maxLength?: number;
  required?: boolean;
}

export const MarkdownToolbar: React.FC<MarkdownToolbarProps> = ({
  value,
  onChange,
  placeholder,
  id,
  minHeight,
  maxLength,
  required,
}) => {
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const focusWithSelection = (start: number, end: number) => {
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(start, end);
    });
  };

  const applyWrap = (prefix: string, suffix: string, fallbackText: string) => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : value.length;
    const end = el ? el.selectionEnd : value.length;
    const selected = value.slice(start, end) || fallbackText;
    const next = value.slice(0, start) + prefix + selected + suffix + value.slice(end);
    onChange(next);
    focusWithSelection(start + prefix.length, start + prefix.length + selected.length);
  };

  const applyLinePrefix = (prefix: string, fallbackText: string) => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : value.length;
    const end = el ? el.selectionEnd : value.length;

    if (start === end) {
      const before = value.slice(0, start);
      const after = value.slice(end);
      const needsNewline = before.length > 0 && !before.endsWith('\n');
      const insertion = `${needsNewline ? '\n' : ''}${prefix}${fallbackText}`;
      const next = before + insertion + after;
      const selStart = before.length + (needsNewline ? 1 : 0) + prefix.length;
      onChange(next);
      focusWithSelection(selStart, selStart + fallbackText.length);
      return;
    }

    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const selectedBlock = value.slice(lineStart, end);
    const prefixedBlock = selectedBlock
      .split('\n')
      .map((line) => `${prefix}${line}`)
      .join('\n');
    const next = value.slice(0, lineStart) + prefixedBlock + value.slice(end);
    onChange(next);
    focusWithSelection(lineStart, lineStart + prefixedBlock.length);
  };

  const applyCodeBlock = () => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : value.length;
    const end = el ? el.selectionEnd : value.length;
    const before = value.slice(0, start);
    const after = value.slice(end);
    const selected = value.slice(start, end) || 'code here';
    const leading = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
    const trailing = after.length > 0 && !after.startsWith('\n') ? '\n' : '';
    const openFence = `${leading}\`\`\`\n`;
    const closeFence = `\n\`\`\`${trailing}`;
    const next = before + openFence + selected + closeFence + after;
    const selStart = before.length + openFence.length;
    onChange(next);
    focusWithSelection(selStart, selStart + selected.length);
  };

  const handleToolClick = (action: () => void) => {
    if (mode === 'preview') {
      setMode('write');
      window.requestAnimationFrame(action);
      return;
    }
    action();
  };

  return (
    <div className="md-editor">
      <div className="md-editor-bar">
        <div className="md-editor-tabs" role="tablist" aria-label="Editor mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'write'}
            className={`md-editor-tab ${mode === 'write' ? 'active' : ''}`}
            onClick={() => setMode('write')}
          >
            <Pencil size={13} /> Write
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'preview'}
            className={`md-editor-tab ${mode === 'preview' ? 'active' : ''}`}
            onClick={() => setMode('preview')}
          >
            <Eye size={13} /> Preview
          </button>
        </div>

        <div className="md-editor-tools" aria-label="Markdown formatting">
          <button
            type="button"
            className="md-tool-btn"
            title="Bold"
            aria-label="Bold"
            disabled={mode === 'preview'}
            onClick={() => handleToolClick(() => applyWrap('**', '**', 'bold text'))}
          >
            <Bold size={14} />
          </button>
          <button
            type="button"
            className="md-tool-btn"
            title="Italic"
            aria-label="Italic"
            disabled={mode === 'preview'}
            onClick={() => handleToolClick(() => applyWrap('*', '*', 'italic text'))}
          >
            <Italic size={14} />
          </button>
          <button
            type="button"
            className="md-tool-btn"
            title="Heading"
            aria-label="Heading"
            disabled={mode === 'preview'}
            onClick={() => handleToolClick(() => applyLinePrefix('## ', 'Heading'))}
          >
            <Heading2 size={14} />
          </button>
          <button
            type="button"
            className="md-tool-btn"
            title="Code block"
            aria-label="Code block"
            disabled={mode === 'preview'}
            onClick={() => handleToolClick(applyCodeBlock)}
          >
            <Code size={14} />
          </button>
          <button
            type="button"
            className="md-tool-btn"
            title="Bullet list"
            aria-label="Bullet list"
            disabled={mode === 'preview'}
            onClick={() => handleToolClick(() => applyLinePrefix('- ', 'List item'))}
          >
            <List size={14} />
          </button>
          <button
            type="button"
            className="md-tool-btn"
            title="Quote"
            aria-label="Quote"
            disabled={mode === 'preview'}
            onClick={() => handleToolClick(() => applyLinePrefix('> ', 'Quote'))}
          >
            <Quote size={14} />
          </button>
        </div>
      </div>

      {mode === 'write' ? (
        <textarea
          ref={textareaRef}
          id={id}
          className="textarea"
          style={minHeight ? { minHeight } : undefined}
          placeholder={placeholder}
          value={value}
          maxLength={maxLength}
          required={required}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <div
          className="md-preview-box"
          style={minHeight ? { minHeight } : undefined}
          aria-live="polite"
        >
          <MarkdownRenderer content={value.trim() ? value : '_Nothing to preview yet._'} />
        </div>
      )}
    </div>
  );
};
