import {
  autocompletion,
  snippetCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { foldService, HighlightStyle, StreamLanguage, syntaxHighlighting, type StringStream } from '@codemirror/language';
import { type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import type { EditorFontFamily, EditorThemeId } from '../types/voidhub';

// ---------------------------------------------------------------------------
// Luau Stateful StreamLanguage (Keywords, Strings, Comments, Luau Types, Roblox)
// ---------------------------------------------------------------------------

interface LuauStreamState {
  mode: 'normal' | 'long_string' | 'long_comment' | 'quoted_string' | 'backtick';
  quoteChar: string;
  longEqCount: number;
  expectType: boolean;
  indentDepth: number;
  bracketDepth: number;
}

const LUA_KEYWORDS = new Set([
  'and', 'break', 'do', 'else', 'elseif', 'end', 'for', 'function',
  'if', 'in', 'local', 'not', 'or', 'repeat', 'return', 'then',
  'until', 'while', 'continue', 'type', 'export',
]);

const LUA_BOOLEANS = new Set(['true', 'false']);
const LUA_NULLS = new Set(['nil']);

const LUA_STDLIB = new Set([
  'assert', 'bit32', 'collectgarbage', 'coroutine', 'debug', 'dofile', 'error',
  'getfenv', 'getmetatable', 'ipairs', 'load', 'loadstring', 'math', 'next',
  'os', 'pairs', 'pcall', 'print', 'rawequal', 'rawget', 'rawlen', 'rawset',
  'require', 'select', 'setfenv', 'setmetatable', 'string', 'table', 'tonumber',
  'tostring', 'typeof', 'unpack', 'utf8', 'warn', 'xpcall', '_G', '_VERSION',
]);

const ROBLOX_APIS = new Set([
  'game', 'workspace', 'script', 'shared', 'task', 'wait', 'spawn', 'delay',
  'tick', 'time', 'Instance', 'Vector3', 'Vector2', 'Vector3int16', 'Vector2int16',
  'CFrame', 'Color3', 'UDim2', 'UDim', 'TweenInfo', 'Enum', 'Ray', 'RaycastParams',
  'RaycastResult', 'OverlapParams', 'BrickColor', 'NumberRange', 'NumberSequence',
  'NumberSequenceKeypoint', 'ColorSequence', 'ColorSequenceKeypoint', 'Rect',
  'Region3', 'Faces', 'Axes', 'PhysicalProperties', 'PathWaypoint', 'DateTime',
  'Random', 'Players', 'RunService', 'TweenService', 'UserInputService',
  'ReplicatedStorage', 'ServerStorage', 'ServerScriptService', 'StarterGui',
  'StarterPack', 'StarterPlayer', 'HttpService', 'Lighting', 'Workspace',
  'CollectionService', 'Debris', 'ContextActionService', 'SoundService',
  'MarketplaceService', 'DataStoreService', 'TeleportService', 'ProximityPromptService',
  'PathfindingService', 'GuiService', 'Teams', 'Chat', 'TextService',
]);

const LUAU_TYPE_BUILTINS = new Set([
  'any', 'boolean', 'buffer', 'never', 'nil', 'number', 'string', 'table', 'thread', 'unknown', 'void',
]);

function countOpeningLongEquals(stream: StringStream): number | null {
  const start = stream.pos;
  if (stream.peek() !== '[') return null;
  stream.next();
  let eq = 0;
  while (stream.peek() === '=') {
    stream.next();
    eq++;
  }
  if (stream.peek() === '[') {
    stream.next();
    return eq;
  }
  stream.pos = start;
  return null;
}

function consumeUntilLongClose(stream: StringStream, eqCount: number): boolean {
  const target = ']' + '='.repeat(eqCount) + ']';
  while (!stream.eol()) {
    if (stream.match(target, true)) {
      return true;
    }
    stream.next();
  }
  return false;
}

function consumeQuotedString(stream: StringStream, quote: string): boolean {
  let escaped = false;
  while (!stream.eol()) {
    const ch = stream.next();
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === quote) {
      return true;
    }
  }
  return false;
}

const luauStreamParser = StreamLanguage.define<LuauStreamState>({
  name: 'luau',
  startState: (): LuauStreamState => ({
    mode: 'normal',
    quoteChar: '',
    longEqCount: 0,
    expectType: false,
    indentDepth: 0,
    bracketDepth: 0,
  }),
  copyState: (state) => ({ ...state }),
  token: (stream, state): string | null => {
    if (state.mode === 'long_comment') {
      if (consumeUntilLongClose(stream, state.longEqCount)) {
        state.mode = 'normal';
      }
      return 'blockComment';
    }

    if (state.mode === 'long_string') {
      if (consumeUntilLongClose(stream, state.longEqCount)) {
        state.mode = 'normal';
      }
      return 'string';
    }

    if (state.mode === 'quoted_string') {
      if (consumeQuotedString(stream, state.quoteChar)) {
        state.mode = 'normal';
      }
      return 'string';
    }

    if (state.mode === 'backtick') {
      if (consumeQuotedString(stream, '`')) {
        state.mode = 'normal';
      }
      return 'string';
    }

    if (stream.eatSpace()) {
      return null;
    }

    // Comments: --[[ ... ]] or -- ...
    if (stream.match('--', true)) {
      const eq = countOpeningLongEquals(stream);
      if (eq !== null) {
        state.longEqCount = eq;
        if (!consumeUntilLongClose(stream, eq)) {
          state.mode = 'long_comment';
        }
        return 'blockComment';
      }
      stream.skipToEnd();
      return 'lineComment';
    }

    // Long strings: [[ ... ]] or [=[ ... ]=]
    if (stream.peek() === '[') {
      const eq = countOpeningLongEquals(stream);
      if (eq !== null) {
        state.longEqCount = eq;
        if (!consumeUntilLongClose(stream, eq)) {
          state.mode = 'long_string';
        }
        return 'string';
      }
    }

    // Quoted strings & Luau backtick strings
    const ch = stream.peek();
    if (ch === '"' || ch === "'") {
      stream.next();
      if (!consumeQuotedString(stream, ch)) {
        state.mode = 'quoted_string';
        state.quoteChar = ch;
      }
      return 'string';
    }
    if (ch === '`') {
      stream.next();
      if (!consumeQuotedString(stream, '`')) {
        state.mode = 'backtick';
      }
      return 'string';
    }

    // Numbers: hex, binary, decimal, float, underscores
    if (stream.match(/^0[xX][0-9a-fA-F_]+/, true) || stream.match(/^0[bB][01_]+/, true)) {
      return 'number';
    }
    if (stream.match(/^(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?/, true)) {
      return 'number';
    }

    // Operators (including Luau compound ops & arrows)
    if (
      stream.match(/^(\+=|-=|\*=|\/=|\/\/=|%=|\^=|\.\.=|\.\.\.|\.\.|->|::|==|~=|<=|>=|\/\/)/, true)
    ) {
      if (stream.current() === '->') {
        state.expectType = true;
      }
      return 'operator';
    }

    // Single-char brackets & punctuation
    if (ch === '{' || ch === '(' || ch === '[') {
      stream.next();
      state.bracketDepth += 1;
      if (ch === '{') state.indentDepth += 1;
      state.expectType = false;
      return ch === '{' ? 'brace' : ch === '(' ? 'paren' : 'squareBracket';
    }
    if (ch === '}' || ch === ')' || ch === ']') {
      stream.next();
      state.bracketDepth = Math.max(0, state.bracketDepth - 1);
      if (ch === '}') state.indentDepth = Math.max(0, state.indentDepth - 1);
      state.expectType = false;
      return ch === '}' ? 'brace' : ch === ')' ? 'paren' : 'squareBracket';
    }
    if (ch === ':') {
      stream.next();
      // Distinguish method call vs Luau type annotation `: Type`
      const after = stream.string.slice(stream.pos);
      state.expectType = /^\s*[A-Za-z_({?]/.test(after) && !/^\s*[A-Za-z_][A-Za-z0-9_]*\s*\(/.test(after);
      return 'punctuation';
    }
    if (ch && /[+\-*/%^#<>~=.,;?]/.test(ch)) {
      stream.next();
      if (ch !== '.' && ch !== '?') {
        state.expectType = false;
      }
      return 'operator';
    }

    // Identifiers, keywords, Roblox globals, Luau types, function names
    if (stream.match(/^[A-Za-z_][A-Za-z0-9_]*/, true)) {
      const word = stream.current();

      if (LUA_KEYWORDS.has(word)) {
        state.expectType = word === 'type';
        if (word === 'function' || word === 'then' || word === 'do' || word === 'repeat') {
          state.indentDepth += 1;
        } else if (word === 'end' || word === 'until') {
          state.indentDepth = Math.max(0, state.indentDepth - 1);
        }
        return 'keyword';
      }

      if (LUA_BOOLEANS.has(word)) {
        state.expectType = false;
        return 'bool';
      }
      if (LUA_NULLS.has(word)) {
        state.expectType = false;
        return 'null';
      }

      if (state.expectType && LUAU_TYPE_BUILTINS.has(word)) {
        state.expectType = false;
        return 'typeName';
      }
      state.expectType = false;

      if (ROBLOX_APIS.has(word)) {
        return 'typeName';
      }
      if (LUA_STDLIB.has(word)) {
        return 'standard';
      }

      // Check if invoked as function or method
      if (/^\s*(\(|:)/.test(stream.string.slice(stream.pos))) {
        return 'function';
      }
      return 'variableName';
    }

    stream.next();
    return null;
  },
  indent: (state, textAfter, ctx) => {
    const trimmed = textAfter.trim();
    const dedent = /^(end\b|else\b|elseif\b|until\b|\}|\))/.test(trimmed) ? 1 : 0;
    const depth = Math.max(0, state.indentDepth - dedent);
    return depth * ctx.unit;
  },
  languageData: {
    commentTokens: { line: '--', block: { open: '--[[', close: ']]' } },
    closeBrackets: { brackets: ['(', '[', '{', '"', "'", '`'] },
  },
});

export { luauStreamParser };

// ---------------------------------------------------------------------------
// Lua / Luau Code Folding Service
// ---------------------------------------------------------------------------

export const luauFoldService = foldService.of((state, lineStart, lineEnd) => {
  const doc = state.doc;
  const startLine = doc.lineAt(lineStart);
  const text = startLine.text;
  const trimmed = text.trim();
  if (!trimmed) return null;

  // Fold multiline block comments --[[ ... ]]
  if (/^--\[(=*)\[/.test(trimmed) && !trimmed.includes(']]')) {
    const eqMatch = trimmed.match(/^--\[(=*)\[/);
    const closeToken = ']' + (eqMatch?.[1] || '') + ']';
    for (let ln = startLine.number + 1; ln <= doc.lines; ln++) {
      const l = doc.line(ln);
      if (l.text.includes(closeToken)) {
        return { from: lineEnd, to: l.to };
      }
    }
  }

  // Fold multi-line { ... } or ( ... )
  const openBraceIdx = text.lastIndexOf('{');
  const closeBraceIdx = text.lastIndexOf('}');
  if (openBraceIdx > closeBraceIdx && trimmed.endsWith('{')) {
    let depth = 0;
    for (let ln = startLine.number; ln <= doc.lines; ln++) {
      const l = doc.line(ln);
      for (const ch of l.text) {
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
      }
      if (depth <= 0 && ln > startLine.number) {
        return { from: lineEnd, to: l.from + Math.max(0, l.text.lastIndexOf('}')) };
      }
    }
  }

  // Fold Lua block keywords: function ... end, if ... then ... end, for/while/do ... end, repeat ... until
  const opensBlock =
    /\b(then|do|repeat)\s*(--.*)?$/.test(trimmed) ||
    /\bfunction\b[^)]*\)\s*(?::\s*[^\s-]+)?\s*(--.*)?$/.test(trimmed);
  const closesSameLine = /\bend\s*(--.*)?$/.test(trimmed);

  if (opensBlock && !closesSameLine) {
    let depth = 0;
    for (let ln = startLine.number; ln <= doc.lines; ln++) {
      const l = doc.line(ln);
      // Strip single-line comments & quoted strings coarsely for fold scanning
      const clean = l.text
        .replace(/--.*$/, '')
        .replace(/"(?:\\.|[^"\\])*"/g, '""')
        .replace(/'(?:\\.|[^'\\])*'/g, "''");

      const openers = clean.match(/\b(function|if|for|while|repeat)\b/g)?.length ?? 0;
      const standaloneDo = /\bdo\b/.test(clean) && !/\b(for|while)\b/.test(clean) ? 1 : 0;
      const closers = clean.match(/\b(end|until)\b/g)?.length ?? 0;

      // Ignore inline ternary `if a then b else c` (no `end`)
      const hasInlineTernary = /\bif\b.*\bthen\b.*\belse\b/.test(clean) && !/\bend\b/.test(clean) && !/\bthen\s*$/.test(clean.trim());
      depth += (hasInlineTernary ? 0 : openers) + standaloneDo - closers;

      if (ln > startLine.number && depth <= 0) {
        return { from: lineEnd, to: l.to };
      }
    }
  }

  return null;
});

// ---------------------------------------------------------------------------
// Intelligent Lua / Luau + Roblox API Autocomplete
// ---------------------------------------------------------------------------

const KEYWORD_COMPLETIONS: Completion[] = [
  snippetCompletion('local ${name} = ${value}', { label: 'local', type: 'keyword', detail: 'Declare local variable' }),
  snippetCompletion('local function ${name}(${params})\n\t${}\nend', { label: 'local function', type: 'keyword', detail: 'Local function block' }),
  snippetCompletion('function ${name}(${params})\n\t${}\nend', { label: 'function', type: 'keyword', detail: 'Function declaration' }),
  snippetCompletion('if ${condition} then\n\t${}\nend', { label: 'if', type: 'keyword', detail: 'Conditional block' }),
  snippetCompletion('elseif ${condition} then\n\t${}', { label: 'elseif', type: 'keyword', detail: 'Else-if branch' }),
  snippetCompletion('for ${i} = ${1}, ${10} do\n\t${}\nend', { label: 'for numeric', type: 'keyword', detail: 'Numeric for loop' }),
  snippetCompletion('for ${k}, ${v} in pairs(${tbl}) do\n\t${}\nend', { label: 'for pairs', type: 'keyword', detail: 'Dictionary loop' }),
  snippetCompletion('for ${i}, ${v} in ipairs(${arr}) do\n\t${}\nend', { label: 'for ipairs', type: 'keyword', detail: 'Array loop' }),
  snippetCompletion('while ${condition} do\n\t${}\nend', { label: 'while', type: 'keyword', detail: 'While loop' }),
  snippetCompletion('repeat\n\t${}\nuntil ${condition}', { label: 'repeat', type: 'keyword', detail: 'Repeat-until loop' }),
  { label: 'return', type: 'keyword', detail: 'Return value(s)' },
  { label: 'break', type: 'keyword', detail: 'Exit current loop' },
  { label: 'continue', type: 'keyword', detail: 'Luau: skip to next iteration' },
  { label: 'export type', type: 'keyword', detail: 'Luau: export type alias' },
  { label: 'type', type: 'keyword', detail: 'Luau: define type alias' },
  { label: 'true', type: 'keyword', detail: 'Boolean true' },
  { label: 'false', type: 'keyword', detail: 'Boolean false' },
  { label: 'nil', type: 'keyword', detail: 'Null / empty value' },
  { label: 'and', type: 'keyword', detail: 'Logical AND' },
  { label: 'or', type: 'keyword', detail: 'Logical OR' },
  { label: 'not', type: 'keyword', detail: 'Logical NOT' },
];

const STDLIB_AND_ROBLOX_COMPLETIONS: Completion[] = [
  { label: 'print', type: 'function', detail: '(...any) -> ()', info: 'Output message to the Roblox developer console.' },
  { label: 'warn', type: 'function', detail: '(...any) -> ()', info: 'Output warning message in yellow.' },
  { label: 'error', type: 'function', detail: '(message: string, level?: number) -> never', info: 'Raise a runtime error.' },
  { label: 'assert', type: 'function', detail: '<T>(value: T, message?: string) -> T', info: 'Assert value is truthy or raise an error.' },
  { label: 'pcall', type: 'function', detail: '(fn, ...args) -> (boolean, ...any)', info: 'Protected call catching runtime errors.' },
  { label: 'xpcall', type: 'function', detail: '(fn, errHandler, ...args) -> (boolean, ...any)', info: 'Protected call with custom error handler.' },
  { label: 'pairs', type: 'function', detail: '(t: table) -> iterator', info: 'Iterate over all key-value pairs in a table.' },
  { label: 'ipairs', type: 'function', detail: '(t: {T}) -> iterator', info: 'Iterate sequentially over array indices 1..#t.' },
  { label: 'next', type: 'function', detail: '(t: table, lastKey?) -> (key, val)', info: 'Return next key/value pair in a table.' },
  { label: 'tonumber', type: 'function', detail: '(e: any, base?: number) -> number?', info: 'Convert string/value to number.' },
  { label: 'tostring', type: 'function', detail: '(e: any) -> string', info: 'Convert value to string.' },
  { label: 'typeof', type: 'function', detail: '(value: any) -> string', info: 'Roblox Luau runtime type name.' },
  { label: 'require', type: 'function', detail: '(module: ModuleScript) -> any', info: 'Load and cache a ModuleScript.' },
  { label: 'setmetatable', type: 'function', detail: '(t: table, mt: table) -> table', info: 'Attach a metatable to a table.' },
  { label: 'getmetatable', type: 'function', detail: '(obj: any) -> table?', info: 'Get metatable of a table or userdata.' },
  { label: 'select', type: 'function', detail: '(index: number | "#", ...any)', info: 'Inspect or slice variadic arguments.' },
  { label: 'unpack', type: 'function', detail: '(list: table, i?, j?) -> ...any', info: 'Unpack array elements (Lua 5.1 / Luau).' },
  // Libraries
  { label: 'math', type: 'namespace', detail: 'Lua Math Library', info: 'math.clamp, math.floor, math.abs, math.rad, math.random...' },
  { label: 'string', type: 'namespace', detail: 'Lua String Library', info: 'string.format, string.sub, string.find, string.gsub...' },
  { label: 'table', type: 'namespace', detail: 'Lua Table Library', info: 'table.insert, table.remove, table.sort, table.find...' },
  { label: 'task', type: 'namespace', detail: 'Roblox Task Scheduler', info: 'task.wait, task.spawn, task.delay, task.defer...' },
  { label: 'coroutine', type: 'namespace', detail: 'Coroutine Library', info: 'coroutine.create, coroutine.resume, coroutine.yield...' },
  { label: 'bit32', type: 'namespace', detail: '32-bit Bitwise Ops', info: 'bit32.band, bit32.bor, bit32.bxor, bit32.lshift...' },
  { label: 'os', type: 'namespace', detail: 'OS / Clock Utilities', info: 'os.clock, os.time, os.date, os.difftime' },
  { label: 'utf8', type: 'namespace', detail: 'UTF-8 String Library', info: 'utf8.len, utf8.codes, utf8.char' },
  // Roblox Globals & Constructors
  { label: 'game', type: 'variable', detail: 'DataModel', info: 'Root Roblox DataModel instance.' },
  { label: 'workspace', type: 'variable', detail: 'Workspace', info: '3D world container holding parts, models, and CurrentCamera.' },
  { label: 'script', type: 'variable', detail: 'LuaSourceContainer', info: 'Reference to the currently running Script / LocalScript / ModuleScript.' },
  { label: 'Instance', type: 'class', detail: 'Roblox Instance Constructor', info: 'Instance.new(className, parent?)' },
  { label: 'Vector3', type: 'class', detail: '3D Vector Type', info: 'Vector3.new(x, y, z), Vector3.zero, Vector3.one' },
  { label: 'Vector2', type: 'class', detail: '2D Vector Type', info: 'Vector2.new(x, y), Vector2.zero' },
  { label: 'CFrame', type: 'class', detail: 'Coordinate Frame', info: 'CFrame.new, CFrame.lookAt, CFrame.Angles, CFrame.fromOrientation' },
  { label: 'Color3', type: 'class', detail: 'RGB / HSV Color', info: 'Color3.fromRGB, Color3.fromHSV, Color3.fromHex, Color3.new' },
  { label: 'UDim2', type: 'class', detail: '2D UI Dimension', info: 'UDim2.fromScale, UDim2.fromOffset, UDim2.new' },
  { label: 'UDim', type: 'class', detail: '1D UI Dimension', info: 'UDim.new(scale, offset)' },
  { label: 'TweenInfo', type: 'class', detail: 'Tween Animation Config', info: 'TweenInfo.new(time, easingStyle, easingDirection, ...)' },
  { label: 'RaycastParams', type: 'class', detail: 'Raycast Filter Config', info: 'RaycastParams.new()' },
  { label: 'OverlapParams', type: 'class', detail: 'Spatial Query Config', info: 'OverlapParams.new()' },
  { label: 'Enum', type: 'namespace', detail: 'Roblox Enums', info: 'Enum.KeyCode, Enum.EasingStyle, Enum.UserInputType...' },
  { label: 'Players', type: 'variable', detail: 'Players Service', info: 'game:GetService("Players")' },
  { label: 'RunService', type: 'variable', detail: 'RunService', info: 'RenderStepped, Heartbeat, Stepped events' },
  { label: 'TweenService', type: 'variable', detail: 'TweenService', info: 'TweenService:Create(instance, tweenInfo, goals)' },
  { label: 'UserInputService', type: 'variable', detail: 'UserInputService', info: 'InputBegan, InputEnded, InputChanged' },
  { label: 'ReplicatedStorage', type: 'variable', detail: 'ReplicatedStorage', info: 'Shared client-server storage container' },
  { label: 'HttpService', type: 'variable', detail: 'HttpService', info: 'JSONEncode, JSONDecode, GenerateGUID' },
  { label: 'CollectionService', type: 'variable', detail: 'CollectionService', info: 'Tag-based instance queries (GetTagged, AddTag)' },
];

const MEMBER_COMPLETIONS: Record<string, Completion[]> = {
  math: [
    { label: 'clamp', type: 'function', detail: '(x, min, max) -> number', info: 'Clamp x between min and max.' },
    { label: 'floor', type: 'function', detail: '(x) -> number', info: 'Round down to integer.' },
    { label: 'ceil', type: 'function', detail: '(x) -> number', info: 'Round up to integer.' },
    { label: 'round', type: 'function', detail: '(x) -> number', info: 'Round to nearest integer (Luau).' },
    { label: 'abs', type: 'function', detail: '(x) -> number', info: 'Absolute value.' },
    { label: 'min', type: 'function', detail: '(...number) -> number', info: 'Minimum value.' },
    { label: 'max', type: 'function', detail: '(...number) -> number', info: 'Maximum value.' },
    { label: 'rad', type: 'function', detail: '(deg) -> number', info: 'Degrees to radians.' },
    { label: 'deg', type: 'function', detail: '(rad) -> number', info: 'Radians to degrees.' },
    { label: 'sin', type: 'function', detail: '(rad) -> number', info: 'Sine.' },
    { label: 'cos', type: 'function', detail: '(rad) -> number', info: 'Cosine.' },
    { label: 'atan2', type: 'function', detail: '(y, x) -> number', info: 'Arctangent of y/x.' },
    { label: 'sqrt', type: 'function', detail: '(x) -> number', info: 'Square root.' },
    { label: 'random', type: 'function', detail: '(m?, n?) -> number', info: 'Pseudorandom number.' },
    { label: 'noise', type: 'function', detail: '(x, y?, z?) -> number', info: '3D Perlin noise (Luau).' },
    { label: 'lerp', type: 'function', detail: '(a, b, t) -> number', info: 'Linear interpolation (Luau).' },
    { label: 'pi', type: 'constant', detail: '3.14159265...', info: 'Pi constant.' },
    { label: 'huge', type: 'constant', detail: 'inf', info: 'Positive infinity.' },
  ],
  string: [
    { label: 'format', type: 'function', detail: '(fmt, ...any) -> string', info: 'Printf-style string formatting.' },
    { label: 'sub', type: 'function', detail: '(s, i, j?) -> string', info: 'Extract substring.' },
    { label: 'find', type: 'function', detail: '(s, pattern, init?, plain?)', info: 'Find pattern match indices.' },
    { label: 'match', type: 'function', detail: '(s, pattern, init?)', info: 'Capture first pattern match.' },
    { label: 'gmatch', type: 'function', detail: '(s, pattern) -> iterator', info: 'Iterate over all pattern matches.' },
    { label: 'gsub', type: 'function', detail: '(s, pattern, repl, n?)', info: 'Replace pattern matches.' },
    { label: 'split', type: 'function', detail: '(s, separator?) -> {string}', info: 'Split string into array (Luau).' },
    { label: 'lower', type: 'function', detail: '(s) -> string', info: 'Convert to lowercase.' },
    { label: 'upper', type: 'function', detail: '(s) -> string', info: 'Convert to uppercase.' },
    { label: 'len', type: 'function', detail: '(s) -> number', info: 'String byte length.' },
    { label: 'byte', type: 'function', detail: '(s, i?, j?) -> ...number', info: 'Byte codes of characters.' },
    { label: 'char', type: 'function', detail: '(...number) -> string', info: 'String from byte codes.' },
  ],
  table: [
    { label: 'insert', type: 'function', detail: '(t, pos?, value)', info: 'Insert element into array.' },
    { label: 'remove', type: 'function', detail: '(t, pos?) -> any', info: 'Remove element from array.' },
    { label: 'find', type: 'function', detail: '(haystack, needle, init?) -> number?', info: 'Find index of value (Luau).' },
    { label: 'sort', type: 'function', detail: '(t, comp?)', info: 'Sort array in place.' },
    { label: 'concat', type: 'function', detail: '(t, sep?, i?, j?) -> string', info: 'Join array items into string.' },
    { label: 'clear', type: 'function', detail: '(t)', info: 'Clear all keys in table (Luau).' },
    { label: 'clone', type: 'function', detail: '(t) -> table', info: 'Shallow copy table (Luau).' },
    { label: 'freeze', type: 'function', detail: '(t) -> table', info: 'Make table read-only (Luau).' },
    { label: 'create', type: 'function', detail: '(count, value?) -> table', info: 'Pre-allocate array (Luau).' },
  ],
  task: [
    { label: 'wait', type: 'function', detail: '(duration?: number) -> number', info: 'Yield thread without throttling.' },
    { label: 'spawn', type: 'function', detail: '(fn, ...args) -> thread', info: 'Resume function immediately on scheduler.' },
    { label: 'defer', type: 'function', detail: '(fn, ...args) -> thread', info: 'Schedule function on next resumption cycle.' },
    { label: 'delay', type: 'function', detail: '(duration, fn, ...args) -> thread', info: 'Run function after duration seconds.' },
    { label: 'cancel', type: 'function', detail: '(thread)', info: 'Cancel a scheduled thread.' },
  ],
  os: [
    { label: 'clock', type: 'function', detail: '() -> number', info: 'High-precision CPU/session timer in seconds.' },
    { label: 'time', type: 'function', detail: '(t?) -> number', info: 'Unix timestamp in seconds.' },
    { label: 'date', type: 'function', detail: '(fmt?, time?) -> string | table', info: 'Format UTC or local date.' },
    { label: 'difftime', type: 'function', detail: '(t2, t1) -> number', info: 'Seconds between two timestamps.' },
  ],
  bit32: [
    { label: 'band', type: 'function', detail: '(...number) -> number', info: 'Bitwise AND.' },
    { label: 'bor', type: 'function', detail: '(...number) -> number', info: 'Bitwise OR.' },
    { label: 'bxor', type: 'function', detail: '(...number) -> number', info: 'Bitwise XOR.' },
    { label: 'lshift', type: 'function', detail: '(x, disp) -> number', info: 'Logical left shift.' },
    { label: 'rshift', type: 'function', detail: '(x, disp) -> number', info: 'Logical right shift.' },
  ],
  Instance: [
    { label: 'new', type: 'function', detail: '(className: string, parent?: Instance)', info: 'Create a new Roblox Instance.' },
    { label: 'fromExisting', type: 'function', detail: '(instance: Instance)', info: 'Clone properties from existing Instance.' },
  ],
  Vector3: [
    { label: 'new', type: 'function', detail: '(x?, y?, z?) -> Vector3', info: 'Construct 3D vector.' },
    { label: 'zero', type: 'constant', detail: 'Vector3(0, 0, 0)', info: 'Zero vector.' },
    { label: 'one', type: 'constant', detail: 'Vector3(1, 1, 1)', info: 'Unit-one vector.' },
    { label: 'xAxis', type: 'constant', detail: 'Vector3(1, 0, 0)', info: 'X unit axis.' },
    { label: 'yAxis', type: 'constant', detail: 'Vector3(0, 1, 0)', info: 'Y unit axis.' },
    { label: 'zAxis', type: 'constant', detail: 'Vector3(0, 0, 1)', info: 'Z unit axis.' },
  ],
  CFrame: [
    { label: 'new', type: 'function', detail: '(...) -> CFrame', info: 'Construct CFrame.' },
    { label: 'lookAt', type: 'function', detail: '(at, lookAt, up?) -> CFrame', info: 'Create CFrame facing target.' },
    { label: 'Angles', type: 'function', detail: '(rx, ry, rz) -> CFrame', info: 'Rotation CFrame from Euler angles (XYZ).' },
    { label: 'fromOrientation', type: 'function', detail: '(rx, ry, rz) -> CFrame', info: 'Rotation CFrame from YXZ Euler angles.' },
    { label: 'identity', type: 'constant', detail: 'CFrame', info: 'Identity CFrame.' },
  ],
  Color3: [
    { label: 'fromRGB', type: 'function', detail: '(r, g, b) -> Color3', info: 'Color from 0–255 RGB.' },
    { label: 'fromHSV', type: 'function', detail: '(h, s, v) -> Color3', info: 'Color from 0–1 HSV.' },
    { label: 'fromHex', type: 'function', detail: '(hex: string) -> Color3', info: 'Color from hex string.' },
    { label: 'new', type: 'function', detail: '(r?, g?, b?) -> Color3', info: 'Color from 0–1 RGB floats.' },
  ],
  UDim2: [
    { label: 'fromScale', type: 'function', detail: '(xScale, yScale) -> UDim2', info: 'Responsive scale UDim2.' },
    { label: 'fromOffset', type: 'function', detail: '(xOffset, yOffset) -> UDim2', info: 'Pixel offset UDim2.' },
    { label: 'new', type: 'function', detail: '(xS, xO, yS, yO) -> UDim2', info: 'Full scale + offset UDim2.' },
  ],
  TweenInfo: [
    { label: 'new', type: 'function', detail: '(time?, style?, direction?, repeat?, reverses?, delay?)', info: 'Construct TweenInfo.' },
  ],
  RaycastParams: [
    { label: 'new', type: 'function', detail: '() -> RaycastParams', info: 'Construct raycast filter settings.' },
  ],
  game: [
    { label: 'GetService', type: 'method', detail: '(serviceName: string) -> Service', info: 'Retrieve a Roblox service safely.' },
    { label: 'FindFirstChild', type: 'method', detail: '(name: string, recursive?: boolean)', info: 'Find child by name.' },
    { label: 'WaitForChild', type: 'method', detail: '(name: string, timeout?: number)', info: 'Yield until child exists.' },
  ],
  Players: [
    { label: 'LocalPlayer', type: 'property', detail: 'Player?', info: 'Client player (LocalScript only).' },
    { label: 'PlayerAdded', type: 'property', detail: 'RBXScriptSignal<Player>', info: 'Fires when a player joins.' },
    { label: 'PlayerRemoving', type: 'property', detail: 'RBXScriptSignal<Player>', info: 'Fires before a player leaves.' },
    { label: 'GetPlayers', type: 'method', detail: '() -> {Player}', info: 'Return array of active players.' },
  ],
  RunService: [
    { label: 'RenderStepped', type: 'property', detail: 'RBXScriptSignal<number>', info: 'Client pre-render frame step.' },
    { label: 'Heartbeat', type: 'property', detail: 'RBXScriptSignal<number>', info: 'Post-physics frame step.' },
    { label: 'Stepped', type: 'property', detail: 'RBXScriptSignal<number, number>', info: 'Pre-physics simulation step.' },
    { label: 'IsClient', type: 'method', detail: '() -> boolean', info: 'True on client.' },
    { label: 'IsServer', type: 'method', detail: '() -> boolean', info: 'True on server.' },
  ],
  TweenService: [
    { label: 'Create', type: 'method', detail: '(instance, tweenInfo, propertyTable) -> Tween', info: 'Create property animation Tween.' },
  ],
  UserInputService: [
    { label: 'InputBegan', type: 'property', detail: 'RBXScriptSignal<InputObject, boolean>', info: 'Fires when input begins.' },
    { label: 'InputEnded', type: 'property', detail: 'RBXScriptSignal<InputObject, boolean>', info: 'Fires when input ends.' },
    { label: 'InputChanged', type: 'property', detail: 'RBXScriptSignal<InputObject, boolean>', info: 'Fires when pointer/axis moves.' },
    { label: 'IsKeyDown', type: 'method', detail: '(keyCode: Enum.KeyCode) -> boolean', info: 'Check if key is held.' },
  ],
};

function extractDocumentSymbols(docText: string): Completion[] {
  const cleaned = docText
    .replace(/--\[(=*)\[[\s\S]*?\]\1\]/g, '')
    .replace(/--[^\n]*/g, '')
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''");

  const seen = new Map<string, Completion>();

  // local function name(args)
  for (const m of cleaned.matchAll(/\blocal\s+function\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)/g)) {
    const name = m[1];
    const params = m[2].trim();
    seen.set(name, {
      label: name,
      type: 'function',
      detail: `local fn(${params})`,
      info: 'Local function defined in this script.',
    });
  }

  // function Mod.name(args) / function name(args)
  for (const m of cleaned.matchAll(/\bfunction\s+([A-Za-z_][A-Za-z0-9_.:]*)\s*\(([^)]*)\)/g)) {
    const full = m[1];
    const base = full.split(/[.:]/).pop() || full;
    const params = m[2].trim();
    if (!seen.has(base)) {
      seen.set(base, {
        label: base,
        type: 'function',
        detail: `${full}(${params})`,
        info: 'Function defined in this script.',
      });
    }
  }

  // local a, b = ...
  for (const m of cleaned.matchAll(/\blocal\s+(?!function\b)([A-Za-z_][A-Za-z0-9_,\s]*)/g)) {
    const list = m[1].split(',');
    for (const raw of list) {
      const name = raw.trim().split(/[:=\s]/)[0];
      if (name && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !seen.has(name) && !LUA_KEYWORDS.has(name)) {
        seen.set(name, {
          label: name,
          type: 'variable',
          detail: 'local variable',
          info: 'Local variable declared in this script.',
        });
      }
    }
  }

  // type TypeName = ...
  for (const m of cleaned.matchAll(/\b(?:export\s+)?type\s+([A-Za-z_][A-Za-z0-9_]*)/g)) {
    const name = m[1];
    if (!seen.has(name)) {
      seen.set(name, {
        label: name,
        type: 'type',
        detail: 'Luau type',
        info: 'Type alias defined in this script.',
      });
    }
  }

  return Array.from(seen.values());
}

export function luauCompletionSource(context: CompletionContext): CompletionResult | null {
  // Check member completion: e.g. `math.` or `game:`
  const memberMatch = context.matchBefore(/([A-Za-z_][A-Za-z0-9_]*)[.:][A-Za-z0-9_]*$/);
  if (memberMatch) {
    const text = memberMatch.text;
    const sepIdx = Math.max(text.lastIndexOf('.'), text.lastIndexOf(':'));
    const owner = text.slice(0, sepIdx);
    const items = MEMBER_COMPLETIONS[owner];
    if (items && items.length > 0) {
      return {
        from: memberMatch.from + sepIdx + 1,
        options: items,
        validFor: /^[A-Za-z0-9_]*$/,
      };
    }
  }

  const word = context.matchBefore(/[A-Za-z_][A-Za-z0-9_]*$/);
  if (!word || (word.from === word.to && !context.explicit)) {
    return null;
  }

  const docSymbols = extractDocumentSymbols(context.state.doc.toString());
  const combined = [...docSymbols, ...STDLIB_AND_ROBLOX_COMPLETIONS, ...KEYWORD_COMPLETIONS];

  // Deduplicate by label (document symbols take priority)
  const deduped: Completion[] = [];
  const used = new Set<string>();
  for (const item of combined) {
    if (!used.has(item.label)) {
      used.add(item.label);
      deduped.push(item);
    }
  }

  return {
    from: word.from,
    options: deduped,
    validFor: /^[A-Za-z0-9_]*$/,
  };
}

export const luauAutocompleteExtension: Extension = autocompletion({
  override: [luauCompletionSource],
  activateOnTyping: true,
  maxRenderedOptions: 14,
});

// ---------------------------------------------------------------------------
// 5 Editor Themes & Font Families
// ---------------------------------------------------------------------------

export const EDITOR_FONT_STACKS: Record<EditorFontFamily, string> = {
  'jetbrains-mono': '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  'fira-code': '"Fira Code", "JetBrains Mono", ui-monospace, monospace',
  'cascadia-code': '"Cascadia Code", "JetBrains Mono", ui-monospace, monospace',
  'system-mono': 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
};

export interface EditorThemePalette {
  id: EditorThemeId;
  label: string;
  isDark: boolean;
  bg: string;
  gutterBg: string;
  gutterFg: string;
  gutterActive: string;
  fg: string;
  cursor: string;
  selection: string;
  activeLine: string;
  keyword: string;
  string: string;
  number: string;
  comment: string;
  roblox: string;
  fn: string;
  operator: string;
}

export const EDITOR_THEMES: Record<EditorThemeId, EditorThemePalette> = {
  'voidhub-dark': {
    id: 'voidhub-dark',
    label: 'VOIDHUB Dark',
    isDark: true,
    bg: '#090710',
    gutterBg: '#0c0916',
    gutterFg: '#5a527a',
    gutterActive: '#c084fc',
    fg: '#e6e2f5',
    cursor: '#a855f7',
    selection: 'rgba(139, 92, 246, 0.30)',
    activeLine: 'rgba(139, 92, 246, 0.08)',
    keyword: '#c084fc',
    string: '#a5f3fc',
    number: '#f9a8d4',
    comment: '#6e678c',
    roblox: '#93c5fd',
    fn: '#e9d5ff',
    operator: '#a78bfa',
  },
  'midnight-purple': {
    id: 'midnight-purple',
    label: 'Midnight Purple',
    isDark: true,
    bg: '#070816',
    gutterBg: '#0a0b1f',
    gutterFg: '#5a608a',
    gutterActive: '#a855f7',
    fg: '#eef0ff',
    cursor: '#c084fc',
    selection: 'rgba(124, 58, 237, 0.32)',
    activeLine: 'rgba(99, 102, 241, 0.10)',
    keyword: '#c084fc',
    string: '#67e8f9',
    number: '#fda4af',
    comment: '#646b94',
    roblox: '#7dd3fc',
    fn: '#ddd6fe',
    operator: '#818cf8',
  },
  dracula: {
    id: 'dracula',
    label: 'Dracula',
    isDark: true,
    bg: '#282a36',
    gutterBg: '#242631',
    gutterFg: '#6272a4',
    gutterActive: '#f8f8f2',
    fg: '#f8f8f2',
    cursor: '#f8f8f2',
    selection: 'rgba(68, 71, 90, 0.85)',
    activeLine: 'rgba(68, 71, 90, 0.45)',
    keyword: '#ff79c6',
    string: '#f1fa8c',
    number: '#bd93f9',
    comment: '#6272a4',
    roblox: '#8be9fd',
    fn: '#50fa7b',
    operator: '#ff79c6',
  },
  monokai: {
    id: 'monokai',
    label: 'Monokai',
    isDark: true,
    bg: '#272822',
    gutterBg: '#21221d',
    gutterFg: '#75715e',
    gutterActive: '#f8f8f2',
    fg: '#f8f8f2',
    cursor: '#f8f8f0',
    selection: 'rgba(73, 72, 62, 0.85)',
    activeLine: 'rgba(62, 61, 50, 0.55)',
    keyword: '#f92672',
    string: '#e6db74',
    number: '#ae81ff',
    comment: '#75715e',
    roblox: '#66d9ef',
    fn: '#a6e22e',
    operator: '#f92672',
  },
  light: {
    id: 'light',
    label: 'Light',
    isDark: false,
    bg: '#fbfaff',
    gutterBg: '#f3f0fc',
    gutterFg: '#948ab5',
    gutterActive: '#6d28d9',
    fg: '#161124',
    cursor: '#7c3aed',
    selection: 'rgba(124, 58, 237, 0.18)',
    activeLine: 'rgba(124, 58, 237, 0.06)',
    keyword: '#7c3aed',
    string: '#0e7490',
    number: '#be185d',
    comment: '#7c7399',
    roblox: '#1d4ed8',
    fn: '#6d28d9',
    operator: '#5b21b6',
  },
};

export function createEditorThemeExtension(
  themeId: EditorThemeId,
  fontSize: number,
  fontFamily: EditorFontFamily
): Extension {
  const palette = EDITOR_THEMES[themeId] || EDITOR_THEMES['voidhub-dark'];
  const fontStack = EDITOR_FONT_STACKS[fontFamily] || EDITOR_FONT_STACKS['jetbrains-mono'];

  const baseTheme = EditorView.theme(
    {
      '&': {
        backgroundColor: palette.bg,
        color: palette.fg,
        fontSize: `${fontSize}px`,
        fontFamily: fontStack,
        height: '100%',
      },
      '.cm-scroller': {
        fontFamily: fontStack,
        lineHeight: '1.6',
        overflow: 'auto',
      },
      '.cm-content': {
        caretColor: palette.cursor,
        padding: '12px 0',
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: palette.cursor,
        borderLeftWidth: '2px',
      },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
        backgroundColor: palette.selection,
      },
      '.cm-activeLine': {
        backgroundColor: palette.activeLine,
      },
      '.cm-gutters': {
        backgroundColor: palette.gutterBg,
        color: palette.gutterFg,
        borderRight: palette.isDark
          ? '1px solid rgba(167, 139, 250, 0.12)'
          : '1px solid rgba(109, 40, 217, 0.14)',
        userSelect: 'none',
      },
      '.cm-activeLineGutter': {
        backgroundColor: palette.activeLine,
        color: palette.gutterActive,
        fontWeight: '600',
      },
      '.cm-foldPlaceholder': {
        backgroundColor: palette.isDark ? 'rgba(139, 92, 246, 0.18)' : 'rgba(124, 58, 237, 0.14)',
        border: '1px solid rgba(139, 92, 246, 0.35)',
        color: palette.keyword,
        borderRadius: '4px',
        padding: '0 6px',
        margin: '0 3px',
      },
      '.cm-matchingBracket': {
        backgroundColor: palette.isDark ? 'rgba(139, 92, 246, 0.28)' : 'rgba(124, 58, 237, 0.18)',
        outline: `1px solid ${palette.keyword}`,
        borderRadius: '2px',
      },
      '.cm-tooltip': {
        backgroundColor: palette.isDark ? '#120d21' : '#ffffff',
        border: palette.isDark ? '1px solid rgba(167, 139, 250, 0.28)' : '1px solid rgba(109, 40, 217, 0.22)',
        color: palette.fg,
        borderRadius: '10px',
        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.45)',
        overflow: 'hidden',
      },
      '.cm-tooltip-autocomplete > ul > li': {
        padding: '5px 10px',
        fontSize: '12px',
      },
      '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
        backgroundColor: palette.isDark ? 'rgba(139, 92, 246, 0.28)' : 'rgba(124, 58, 237, 0.14)',
        color: palette.isDark ? '#ffffff' : '#161124',
      },
      '.cm-completionDetail': {
        opacity: '0.72',
        marginLeft: '8px',
        fontSize: '11px',
      },
      '.cm-searchMatch': {
        backgroundColor: 'rgba(250, 204, 21, 0.25)',
        outline: '1px solid rgba(250, 204, 21, 0.65)',
        borderRadius: '2px',
      },
      '.cm-searchMatch-selected': {
        backgroundColor: 'rgba(168, 85, 247, 0.45)',
        outline: '1px solid #c084fc',
      },
    },
    { dark: palette.isDark }
  );

  const highlight = HighlightStyle.define([
    { tag: [t.comment, t.lineComment, t.blockComment], color: palette.comment, fontStyle: 'italic' },
    { tag: t.string, color: palette.string },
    { tag: t.number, color: palette.number },
    { tag: [t.keyword, t.controlKeyword, t.definitionKeyword], color: palette.keyword, fontWeight: '600' },
    { tag: [t.bool, t.null], color: palette.number, fontWeight: '600' },
    { tag: t.typeName, color: palette.roblox },
    { tag: t.standard(t.variableName), color: palette.roblox },
    { tag: t.function(t.variableName), color: palette.fn },
    { tag: t.operator, color: palette.operator },
    { tag: [t.brace, t.paren, t.squareBracket, t.punctuation], color: palette.operator },
    { tag: t.variableName, color: palette.fg },
  ]);

  return [baseTheme, syntaxHighlighting(highlight)];
}
