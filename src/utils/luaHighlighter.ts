export type LuaTokenType =
  | 'comment'
  | 'string'
  | 'keyword'
  | 'roblox'
  | 'number'
  | 'operator'
  | 'function'
  | 'plain';

export interface LuaToken {
  type: LuaTokenType;
  value: string;
}

const LUA_KEYWORDS = new Set([
  'and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for',
  'function', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat',
  'return', 'then', 'true', 'until', 'while', 'continue', 'type', 'export',
]);

const ROBLOX_GLOBALS = new Set([
  'game', 'workspace', 'script', 'shared', '_G', 'task', 'wait', 'spawn',
  'delay', 'tick', 'time', 'os', 'math', 'string', 'table', 'coroutine',
  'bit32', 'utf8', 'debug', 'Instance', 'Vector3', 'Vector2', 'CFrame',
  'Color3', 'UDim2', 'UDim', 'TweenInfo', 'Enum', 'Ray', 'RaycastParams',
  'OverlapParams', 'BrickColor', 'NumberRange', 'NumberSequence',
  'ColorSequence', 'Players', 'RunService', 'TweenService',
  'UserInputService', 'ReplicatedStorage', 'HttpService', 'Lighting',
  'StarterGui', 'Workspace', 'pcall', 'xpcall', 'typeof', 'tonumber',
  'tostring', 'pairs', 'ipairs', 'next', 'select', 'unpack', 'error',
  'assert', 'require', 'getfenv', 'setfenv', 'setmetatable', 'getmetatable',
  'print', 'warn',
]);

export function tokenizeLuaLine(line: string): LuaToken[] {
  const tokens: LuaToken[] = [];
  let i = 0;

  while (i < line.length) {
    // Line comment --
    if (line[i] === '-' && line[i + 1] === '-') {
      tokens.push({ type: 'comment', value: line.slice(i) });
      break;
    }

    // Long bracket string [[...]]
    if (line[i] === '[' && line[i + 1] === '[') {
      const endIdx = line.indexOf(']]', i + 2);
      if (endIdx !== -1) {
        tokens.push({ type: 'string', value: line.slice(i, endIdx + 2) });
        i = endIdx + 2;
        continue;
      }
      tokens.push({ type: 'string', value: line.slice(i) });
      break;
    }

    // Quoted strings
    if (line[i] === '"' || line[i] === "'") {
      const quote = line[i];
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\' && j + 1 < line.length) {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      tokens.push({ type: 'string', value: line.slice(i, j) });
      i = j;
      continue;
    }

    // Numbers (hex or decimal)
    if (
      /[0-9]/.test(line[i]) ||
      (line[i] === '.' && /[0-9]/.test(line[i + 1] ?? ''))
    ) {
      let j = i;
      if (line[i] === '0' && (line[i + 1] === 'x' || line[i + 1] === 'X')) {
        j += 2;
        while (j < line.length && /[0-9a-fA-F_]/.test(line[j])) j++;
      } else {
        while (j < line.length && /[0-9._eE+-]/.test(line[j])) {
          if ((line[j] === '+' || line[j] === '-') && line[j - 1] !== 'e' && line[j - 1] !== 'E') {
            break;
          }
          j++;
        }
      }
      tokens.push({ type: 'number', value: line.slice(i, j) });
      i = j;
      continue;
    }

    // Identifiers & keywords
    if (/[a-zA-Z_]/.test(line[i])) {
      let j = i + 1;
      while (j < line.length && /[a-zA-Z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);

      if (LUA_KEYWORDS.has(word)) {
        tokens.push({ type: 'keyword', value: word });
      } else if (ROBLOX_GLOBALS.has(word)) {
        tokens.push({ type: 'roblox', value: word });
      } else if (line[j] === '(' || line[j] === ':') {
        tokens.push({ type: 'function', value: word });
      } else {
        tokens.push({ type: 'plain', value: word });
      }
      i = j;
      continue;
    }

    // Operators & punctuation
    if (/[=+\-*/%^#<>~.:,;(){}[\]]/.test(line[i])) {
      tokens.push({ type: 'operator', value: line[i] });
      i++;
      continue;
    }

    // Whitespace or anything else
    let j = i + 1;
    while (
      j < line.length &&
      !/[a-zA-Z0-9_"'[\]=+\-*/%^#<>~.:,;(){}]/.test(line[j]) &&
      !(line[j] === '-' && line[j + 1] === '-')
    ) {
      j++;
    }
    tokens.push({ type: 'plain', value: line.slice(i, j) });
    i = j;
  }

  return tokens;
}

export function formatLuaCode(code: string, tabSize = 2): string {
  const indentUnit = ' '.repeat(tabSize);
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  let indent = 0;
  const formatted: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      formatted.push('');
      continue;
    }

    const startsClosing = /^(end\b|else\b|elseif\b|until\b|\}|\))/.test(trimmed);
    if (startsClosing) {
      indent = Math.max(0, indent - 1);
    }

    formatted.push(`${indentUnit.repeat(indent)}${trimmed}`);

    const opensBlock =
      /\b(then|do|repeat)\s*(--.*)?$/.test(trimmed) ||
      /\bfunction\s*[a-zA-Z0-9_.:]*\s*\([^)]*\)\s*(--.*)?$/.test(trimmed) ||
      /^else\b/.test(trimmed) ||
      /(\{|\()\s*(--.*)?$/.test(trimmed);

    const closesSameLine = /\bend\s*(--.*)?$/.test(trimmed) && !startsClosing;

    if (opensBlock && !closesSameLine) {
      indent += 1;
    }
  }

  return formatted.join('\n');
}

export interface DiffLine {
  type: 'same' | 'added' | 'removed';
  text: string;
  oldLine?: number;
  newLine?: number;
}

export function computeLineDiff(oldCode: string, newCode: string): DiffLine[] {
  const a = oldCode.replace(/\r\n/g, '\n').split('\n');
  const b = newCode.replace(/\r\n/g, '\n').split('\n');
  const m = a.length;
  const n = b.length;

  // Guard for very large files to keep UI snappy
  if (m * n > 250000) {
    const result: DiffLine[] = [];
    const maxLen = Math.max(m, n);
    for (let i = 0; i < maxLen; i++) {
      if (i < m && i < n && a[i] === b[i]) {
        result.push({ type: 'same', text: a[i], oldLine: i + 1, newLine: i + 1 });
      } else {
        if (i < m) result.push({ type: 'removed', text: a[i], oldLine: i + 1 });
        if (i < n) result.push({ type: 'added', text: b[i], newLine: i + 1 });
      }
    }
    return result;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const diff: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      diff.push({ type: 'same', text: a[i], oldLine: i + 1, newLine: j + 1 });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diff.push({ type: 'removed', text: a[i], oldLine: i + 1 });
      i++;
    } else {
      diff.push({ type: 'added', text: b[j], newLine: j + 1 });
      j++;
    }
  }
  while (i < m) {
    diff.push({ type: 'removed', text: a[i], oldLine: i + 1 });
    i++;
  }
  while (j < n) {
    diff.push({ type: 'added', text: b[j], newLine: j + 1 });
    j++;
  }

  return diff;
}
