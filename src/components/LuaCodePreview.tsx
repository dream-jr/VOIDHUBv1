import React from 'react';
import { tokenizeLuaLine, type LuaTokenType } from '../utils/luaHighlighter';

interface LuaCodePreviewProps {
  code: string;
  maxLines?: number;
  fontSize?: number;
  showLineNumbers?: boolean;
  className?: string;
}

export const TOKEN_CLASSES: Record<LuaTokenType, string> = {
  comment: 'text-[#6e678c] italic',
  string: 'text-[#a5f3fc]',
  keyword: 'text-[#c084fc] font-medium',
  roblox: 'text-[#93c5fd]',
  number: 'text-[#f9a8d4]',
  operator: 'text-[#a78bfa]',
  function: 'text-[#e9d5ff]',
  plain: 'text-[#e4e0f5]',
};

export const LuaCodePreview: React.FC<LuaCodePreviewProps> = ({
  code,
  maxLines,
  fontSize = 13,
  showLineNumbers = true,
  className = '',
}) => {
  const allLines = code.replace(/\r\n/g, '\n').split('\n');
  const lines = maxLines ? allLines.slice(0, maxLines) : allLines;
  const truncated = Boolean(maxLines && allLines.length > maxLines);

  return (
    <div
      className={`overflow-x-auto rounded-xl border border-[var(--vh-border)] bg-[var(--vh-code-bg)] text-[#e4e0f5] ${className}`}
    >
      <pre
        className="m-0 p-3.5 font-mono leading-relaxed"
        style={{ fontSize: `${fontSize}px` }}
      >
        {lines.map((line, idx) => {
          const tokens = tokenizeLuaLine(line);
          return (
            <div key={idx} className="flex min-h-[1.5em]">
              {showLineNumbers && (
                <span className="mr-4 inline-block w-7 shrink-0 select-none text-right text-[#595175] tabular-nums">
                  {idx + 1}
                </span>
              )}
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
        {truncated && (
          <div className="mt-1 pl-11 text-xs text-[#7c739e]">
            … {allLines.length - (maxLines || 0)} more lines
          </div>
        )}
      </pre>
    </div>
  );
};
