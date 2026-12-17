export interface LuaFormatResult {
  ok: true;
  code: string;
}

export interface LuaFormatError {
  ok: false;
  error: string;
  line: number;
}

type FrameKind = 'block' | 'repeat' | 'brace' | 'paren' | 'bracket';

interface StackFrame {
  kind: FrameKind;
  label: string;
  line: number;
}

interface RawToken {
  type: 'comment' | 'string' | 'word' | 'symbol' | 'newline' | 'space';
  value: string;
  line: number;
}

function tokenizeForValidation(source: string): { tokens: RawToken[]; error?: LuaFormatError } {
  const normalized = source.replace(/\r\n/g, '\n');
  const tokens: RawToken[] = [];
  let i = 0;
  let line = 1;
  const n = normalized.length;

  const matchLongOpen = (idx: number): number | null => {
    if (normalized[idx] !== '[') return null;
    let eq = 0;
    let k = idx + 1;
    while (k < n && normalized[k] === '=') {
      eq++;
      k++;
    }
    if (k < n && normalized[k] === '[') {
      return eq;
    }
    return null;
  };

  while (i < n) {
    const ch = normalized[i];

    if (ch === '\n') {
      tokens.push({ type: 'newline', value: '\n', line });
      i++;
      line++;
      continue;
    }

    if (ch === ' ' || ch === '\t') {
      const start = i;
      while (i < n && (normalized[i] === ' ' || normalized[i] === '\t')) i++;
      tokens.push({ type: 'space', value: normalized.slice(start, i), line });
      continue;
    }

    // Comments
    if (ch === '-' && normalized[i + 1] === '-') {
      const eq = matchLongOpen(i + 2);
      if (eq !== null) {
        const start = i;
        const startLine = line;
        const closeToken = ']' + '='.repeat(eq) + ']';
        const openEnd = i + 4 + eq;
        const closeIdx = normalized.indexOf(closeToken, openEnd);
        if (closeIdx === -1) {
          return {
            tokens,
            error: {
              ok: false,
              line: startLine,
              error: `Line ${startLine}: Unclosed multiline comment (--[${'='.repeat(eq)}[).`,
            },
          };
        }
        const segment = normalized.slice(start, closeIdx + closeToken.length);
        for (const c of segment) if (c === '\n') line++;
        tokens.push({ type: 'comment', value: segment, line: startLine });
        i = closeIdx + closeToken.length;
        continue;
      }

      const nl = normalized.indexOf('\n', i);
      const end = nl === -1 ? n : nl;
      tokens.push({ type: 'comment', value: normalized.slice(i, end), line });
      i = end;
      continue;
    }

    // Long string [[...]] or [=[...]=]
    if (ch === '[') {
      const eq = matchLongOpen(i);
      if (eq !== null) {
        const start = i;
        const startLine = line;
        const closeToken = ']' + '='.repeat(eq) + ']';
        const openEnd = i + 2 + eq;
        const closeIdx = normalized.indexOf(closeToken, openEnd);
        if (closeIdx === -1) {
          return {
            tokens,
            error: {
              ok: false,
              line: startLine,
              error: `Line ${startLine}: Unclosed multiline string ([${'='.repeat(eq)}[).`,
            },
          };
        }
        const segment = normalized.slice(start, closeIdx + closeToken.length);
        for (const c of segment) if (c === '\n') line++;
        tokens.push({ type: 'string', value: segment, line: startLine });
        i = closeIdx + closeToken.length;
        continue;
      }
    }

    // Quoted strings & Luau backtick strings
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      const start = i;
      const startLine = line;
      i++;
      let closed = false;
      while (i < n) {
        if (normalized[i] === '\n') {
          return {
            tokens,
            error: {
              ok: false,
              line: startLine,
              error: `Line ${startLine}: Unclosed string literal before end of line.`,
            },
          };
        }
        if (normalized[i] === '\\' && i + 1 < n) {
          i += 2;
          continue;
        }
        if (normalized[i] === quote) {
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) {
        return {
          tokens,
          error: {
            ok: false,
            line: startLine,
            error: `Line ${startLine}: Unclosed string literal.`,
          },
        };
      }
      tokens.push({ type: 'string', value: normalized.slice(start, i), line: startLine });
      continue;
    }

    // Identifiers / words
    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < n && /[A-Za-z0-9_]/.test(normalized[i])) i++;
      tokens.push({ type: 'word', value: normalized.slice(start, i), line });
      continue;
    }

    // Symbols
    tokens.push({ type: 'symbol', value: ch, line });
    i++;
  }

  return { tokens };
}

/**
 * Safely validates Lua / Luau block & delimiter structure and formats line indentation
 * while preserving strings, multiline comments, and script semantics verbatim.
 */
export function validateAndFormatLua(
  source: string,
  options?: { tabSize?: number; useTabs?: boolean }
): LuaFormatResult | LuaFormatError {
  const { tokens, error } = tokenizeForValidation(source);
  if (error) return error;

  const indentUnit = options?.useTabs ? '\t' : ' '.repeat(Math.max(1, options?.tabSize ?? 2));
  const normalizedLines = source.replace(/\r\n/g, '\n').split('\n');

  // Group tokens by logical line (note: multiline string/comment spans are preserved verbatim)
  const stack: StackFrame[] = [];
  const lineIndentLevels: number[] = Array(normalizedLines.length).fill(0);
  const preserveLineRaw: boolean[] = Array(normalizedLines.length).fill(false);

  // Track lines inside multiline strings/comments so their internal formatting isn't touched
  for (const tok of tokens) {
    if ((tok.type === 'string' || tok.type === 'comment') && tok.value.includes('\n')) {
      const spanLines = tok.value.split('\n').length;
      for (let offset = 1; offset < spanLines; offset++) {
        const idx = tok.line - 1 + offset;
        if (idx >= 0 && idx < preserveLineRaw.length) {
          preserveLineRaw[idx] = true;
        }
      }
    }
  }

  // Split non-newline tokens by line index
  const tokensByLine: RawToken[][] = Array.from({ length: normalizedLines.length }, () => []);
  for (const tok of tokens) {
    if (tok.type === 'newline') continue;
    const idx = tok.line - 1;
    if (idx >= 0 && idx < tokensByLine.length) {
      tokensByLine[idx].push(tok);
    }
  }

  const countDistinctLines = (frames: StackFrame[]): number => {
    const lines = new Set<number>();
    for (const f of frames) lines.add(f.line);
    return lines.size;
  };

  for (let idx = 0; idx < normalizedLines.length; idx++) {
    const lineNum = idx + 1;
    if (preserveLineRaw[idx]) {
      continue;
    }

    const lineToks = tokensByLine[idx].filter((t) => t.type !== 'space' && t.type !== 'comment');
    if (lineToks.length === 0) {
      lineIndentLevels[idx] = countDistinctLines(stack);
      continue;
    }

    const stackSnapshotBefore = [...stack];

    // Walk tokens on this line and maintain exact block & bracket stack
    let expectingLoopDo = false; // for `for ... do` and `while ... do` so `do` doesn't double-push
    let ternaryIfPending = false; // inline `if cond then expr else expr` without `end`
    let leadingDedentPending = true;
    let sawElseOrElseif = false;
    const stackAfterLeadingClosers = [...stackSnapshotBefore];

    for (let tIdx = 0; tIdx < lineToks.length; tIdx++) {
      const tok = lineToks[tIdx];

      if (tok.type === 'symbol') {
        if (tok.value === '{') {
          leadingDedentPending = false;
          stack.push({ kind: 'brace', label: '{', line: lineNum });
        } else if (tok.value === '(') {
          leadingDedentPending = false;
          stack.push({ kind: 'paren', label: '(', line: lineNum });
        } else if (tok.value === '[') {
          leadingDedentPending = false;
          stack.push({ kind: 'bracket', label: '[', line: lineNum });
        } else if (tok.value === '}') {
          const top = stack[stack.length - 1];
          if (!top || top.kind !== 'brace') {
            return { ok: false, line: lineNum, error: `Line ${lineNum}: Unexpected closing brace '}'.` };
          }
          stack.pop();
          if (leadingDedentPending) stackAfterLeadingClosers.pop();
        } else if (tok.value === ')') {
          const top = stack[stack.length - 1];
          if (!top || top.kind !== 'paren') {
            return { ok: false, line: lineNum, error: `Line ${lineNum}: Unexpected closing parenthesis ')'.` };
          }
          stack.pop();
          if (leadingDedentPending) stackAfterLeadingClosers.pop();
        } else if (tok.value === ']') {
          const top = stack[stack.length - 1];
          if (!top || top.kind !== 'bracket') {
            return { ok: false, line: lineNum, error: `Line ${lineNum}: Unexpected closing bracket ']'.` };
          }
          stack.pop();
          if (leadingDedentPending) stackAfterLeadingClosers.pop();
        } else {
          leadingDedentPending = false;
        }
        continue;
      }

      if (tok.type !== 'word') {
        leadingDedentPending = false;
        continue;
      }
      const w = tok.value;

      // Ignore property/method names after `.` or `:` (e.g. `foo.end` or `tbl:type()`)
      const prev = tIdx > 0 ? lineToks[tIdx - 1] : null;
      if (prev && prev.type === 'symbol' && (prev.value === '.' || prev.value === ':')) {
        leadingDedentPending = false;
        continue;
      }

      if (w === 'if') {
        leadingDedentPending = false;
        // Check if this line is a single-line Luau ternary expression: `if cond then x else y`
        const restWords = lineToks.slice(tIdx + 1).map((x) => x.value);
        const thenIdx = restWords.indexOf('then');
        const elseIdx = restWords.indexOf('else');
        const hasEnd = restWords.includes('end');
        if (thenIdx !== -1 && elseIdx > thenIdx && elseIdx < restWords.length - 1 && !hasEnd) {
          ternaryIfPending = true;
          continue;
        }
        stack.push({ kind: 'block', label: 'if', line: lineNum });
      } else if (w === 'elseif') {
        if (ternaryIfPending) continue;
        if (stack.length === 0 || stack[stack.length - 1].kind !== 'block') {
          return { ok: false, line: lineNum, error: `Line ${lineNum}: 'elseif' outside of an 'if' block.` };
        }
        if (tIdx === 0) sawElseOrElseif = true;
        leadingDedentPending = false;
      } else if (w === 'else') {
        if (ternaryIfPending) {
          ternaryIfPending = false;
          continue;
        }
        if (stack.length === 0 || stack[stack.length - 1].kind !== 'block') {
          return { ok: false, line: lineNum, error: `Line ${lineNum}: 'else' outside of an 'if' block.` };
        }
        if (tIdx === 0) sawElseOrElseif = true;
        leadingDedentPending = false;
      } else if (w === 'for' || w === 'while') {
        leadingDedentPending = false;
        expectingLoopDo = true;
        stack.push({ kind: 'block', label: w, line: lineNum });
      } else if (w === 'do') {
        leadingDedentPending = false;
        if (expectingLoopDo) {
          expectingLoopDo = false;
        } else {
          stack.push({ kind: 'block', label: 'do', line: lineNum });
        }
      } else if (w === 'function') {
        leadingDedentPending = false;
        stack.push({ kind: 'block', label: 'function', line: lineNum });
      } else if (w === 'repeat') {
        leadingDedentPending = false;
        stack.push({ kind: 'repeat', label: 'repeat', line: lineNum });
      } else if (w === 'end') {
        const top = stack[stack.length - 1];
        if (!top || top.kind !== 'block') {
          return {
            ok: false,
            line: lineNum,
            error: `Line ${lineNum}: Unexpected 'end' without a matching block opener.`,
          };
        }
        stack.pop();
        if (leadingDedentPending) stackAfterLeadingClosers.pop();
      } else if (w === 'until') {
        const top = stack[stack.length - 1];
        if (!top || top.kind !== 'repeat') {
          return {
            ok: false,
            line: lineNum,
            error: `Line ${lineNum}: Unexpected 'until' without a matching 'repeat'.`,
          };
        }
        stack.pop();
        if (leadingDedentPending) stackAfterLeadingClosers.pop();
      } else {
        leadingDedentPending = false;
      }
    }

    const baseLevel = countDistinctLines(stackAfterLeadingClosers);
    lineIndentLevels[idx] = sawElseOrElseif ? Math.max(0, baseLevel - 1) : baseLevel;
  }

  if (stack.length > 0) {
    const unclosed = stack[stack.length - 1];
    return {
      ok: false,
      line: unclosed.line,
      error: `Line ${unclosed.line}: Unclosed '${unclosed.label}' (missing closing delimiter or 'end').`,
    };
  }

  const outLines = normalizedLines.map((raw, idx) => {
    if (preserveLineRaw[idx]) {
      return raw;
    }
    const trimmed = raw.trim();
    if (!trimmed) return '';
    return `${indentUnit.repeat(lineIndentLevels[idx])}${trimmed}`;
  });

  return { ok: true, code: outLines.join('\n') };
}
