import React, { useState } from 'react';
import { Check, Copy, CornerDownLeft, GitCompareArrows } from 'lucide-react';
import { tokenizeLuaLine } from '../utils/luaHighlighter';
import { TOKEN_CLASSES } from './LuaCodePreview';

interface AiMessageContentProps {
  text: string;
  hasSelection: boolean;
  readOnly: boolean;
  onCopyCode: (code: string) => void;
  onInsertAtCursor: (code: string) => void;
  onReviewReplace: (code: string) => void;
}

type Segment =
  | { kind: 'text'; content: string }
  | { kind: 'code'; language: string; content: string };

function splitCodeBlocks(markdown: string): Segment[] {
  const segments: Segment[] = [];
  const normalized = markdown.replace(/\r\n/g, '\n');
  const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;

  for (let match = fenceRegex.exec(normalized); match !== null; match = fenceRegex.exec(normalized)) {
    if (match.index > lastIndex) {
      segments.push({
        kind: 'text',
        content: normalized.slice(lastIndex, match.index),
      });
    }
    segments.push({
      kind: 'code',
      language: (match[1] || 'lua').toLowerCase(),
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < normalized.length) {
    segments.push({
      kind: 'text',
      content: normalized.slice(lastIndex),
    });
  }

  return segments;
}

function renderInlineFormatting(line: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let last = 0;
  let key = 0;

  for (let m = tokenRegex.exec(line); m !== null; m = tokenRegex.exec(line)) {
    if (m.index > last) {
      nodes.push(<React.Fragment key={key++}>{line.slice(last, m.index)}</React.Fragment>);
    }
    const raw = m[0];
    if (raw.startsWith('`') && raw.endsWith('`')) {
      nodes.push(
        <code
          key={key++}
          className="rounded border border-[var(--vh-border)] bg-[var(--vh-code-bg)] px-1.5 py-0.5 font-mono text-[11px] text-violet-200"
        >
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      nodes.push(
        <strong key={key++} className="font-semibold text-[var(--vh-text)]">
          {raw.slice(2, -2)}
        </strong>
      );
    }
    last = m.index + raw.length;
  }

  if (last < line.length) {
    nodes.push(<React.Fragment key={key++}>{line.slice(last)}</React.Fragment>);
  }

  return nodes;
}

const TextSegmentView: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.split('\n');
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-[var(--vh-text)]/90">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1" />;
        }

        const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
        if (headingMatch) {
          return (
            <p key={idx} className="pt-1 font-display text-xs font-semibold text-violet-200">
              {renderInlineFormatting(headingMatch[2])}
            </p>
          );
        }

        const bulletMatch = /^([-*]|\d+\.)\s+(.+)$/.exec(trimmed);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-0.5 shrink-0 font-mono text-[11px] text-violet-400">
                {bulletMatch[1] === '-' || bulletMatch[1] === '*' ? '•' : bulletMatch[1]}
              </span>
              <span className="min-w-0 flex-1">{renderInlineFormatting(bulletMatch[2])}</span>
            </div>
          );
        }

        return (
          <p key={idx} className="break-words">
            {renderInlineFormatting(line)}
          </p>
        );
      })}
    </div>
  );
};

const CodeBlockCard: React.FC<{
  language: string;
  code: string;
  hasSelection: boolean;
  readOnly: boolean;
  onCopyCode: (code: string) => void;
  onInsertAtCursor: (code: string) => void;
  onReviewReplace: (code: string) => void;
}> = ({
  language,
  code,
  hasSelection,
  readOnly,
  onCopyCode,
  onInsertAtCursor,
  onReviewReplace,
}) => {
  const [copied, setCopied] = useState(false);
  const lines = code.split('\n');
  const isLuaLike = language === 'lua' || language === 'luau' || language === '';

  const handleCopy = () => {
    onCopyCode(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-[var(--vh-border)] bg-[var(--vh-code-bg)]">
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/10 bg-white/[0.03] px-2.5 py-1.5">
        <span className="font-mono text-[10px] font-medium text-violet-300">
          {language || 'lua'} · {lines.length} lines
        </span>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 text-[11px] font-medium text-[var(--vh-text)] hover:border-violet-400/50"
          >
            {copied ? (
              <Check className="h-3 w-3 text-emerald-400" />
            ) : (
              <Copy className="h-3 w-3 text-violet-300" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          {!readOnly && (
            <>
              <button
                type="button"
                onClick={() => onInsertAtCursor(code)}
                title="Insert code at current editor cursor"
                className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 text-[11px] font-medium text-[var(--vh-text)] hover:border-violet-400/50"
              >
                <CornerDownLeft className="h-3 w-3 text-violet-300" />
                <span>Insert</span>
              </button>

              <button
                type="button"
                onClick={() => onReviewReplace(code)}
                title={
                  hasSelection
                    ? 'Review diff before replacing selected code'
                    : 'Review diff before replacing editor file'
                }
                className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-violet-500/35 bg-violet-500/15 px-2 text-[11px] font-medium text-violet-200 hover:bg-violet-500/25"
              >
                <GitCompareArrows className="h-3 w-3" />
                <span>{hasSelection ? 'Replace Selection' : 'Review & Apply'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      <pre className="m-0 max-h-80 overflow-auto p-3 font-mono text-[11.5px] leading-relaxed text-[#e4e0f5]">
        {lines.map((line, lineIdx) => {
          if (!isLuaLike) {
            return (
              <div key={lineIdx} className="whitespace-pre">
                {line || ' '}
              </div>
            );
          }
          const tokens = tokenizeLuaLine(line);
          return (
            <div key={lineIdx} className="flex min-h-[1.45em]">
              <span className="mr-3 inline-block w-5 shrink-0 select-none text-right text-[#595175] tabular-nums">
                {lineIdx + 1}
              </span>
              <code className="whitespace-pre">
                {tokens.length === 0 ? (
                  ' '
                ) : (
                  tokens.map((tok, tIdx) => (
                    <span key={tIdx} className={TOKEN_CLASSES[tok.type]}>
                      {tok.value}
                    </span>
                  ))
                )}
              </code>
            </div>
          );
        })}
      </pre>
    </div>
  );
};

export const AiMessageContent: React.FC<AiMessageContentProps> = ({
  text,
  hasSelection,
  readOnly,
  onCopyCode,
  onInsertAtCursor,
  onReviewReplace,
}) => {
  const segments = splitCodeBlocks(text);

  return (
    <div className="min-w-0 space-y-2">
      {segments.map((seg, idx) =>
        seg.kind === 'code' ? (
          <CodeBlockCard
            key={idx}
            language={seg.language}
            code={seg.content}
            hasSelection={hasSelection}
            readOnly={readOnly}
            onCopyCode={onCopyCode}
            onInsertAtCursor={onInsertAtCursor}
            onReviewReplace={onReviewReplace}
          />
        ) : (
          <TextSegmentView key={idx} content={seg.content} />
        )
      )}
    </div>
  );
};
