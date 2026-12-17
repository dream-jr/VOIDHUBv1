export const AI_LIMITS = {
  MAX_PROMPT_CHARS: 4000,
  MAX_CODE_CHARS: 24000,
  MAX_HISTORY_ITEMS: 12,
  MAX_HISTORY_ITEM_CHARS: 4000,
  MAX_TITLE_CHARS: 120,
} as const;

export type ValidAiAction =
  | 'chat'
  | 'explain'
  | 'explain-lines'
  | 'find-bugs'
  | 'fix'
  | 'generate'
  | 'optimize'
  | 'convert';

export type ValidContextMode = 'selection' | 'file' | 'none';
export type ValidResponseStyle = 'short' | 'balanced' | 'detailed';

export interface AiTurnInput {
  role: 'user' | 'assistant';
  text: string;
}

export interface ValidatedAiRequest {
  action: ValidAiAction;
  contextMode: ValidContextMode;
  responseStyle: ValidResponseStyle;
  includeExplanations: boolean;
  prompt: string;
  codeContext: string;
  fileName: string;
  convertTarget: string;
  syntaxCheckNote: string;
  history: AiTurnInput[];
}

const ALLOWED_ACTIONS = new Set<ValidAiAction>([
  'chat',
  'explain',
  'explain-lines',
  'find-bugs',
  'fix',
  'generate',
  'optimize',
  'convert',
]);

const ALLOWED_CONTEXT_MODES = new Set<ValidContextMode>(['selection', 'file', 'none']);
const ALLOWED_STYLES = new Set<ValidResponseStyle>(['short', 'balanced', 'detailed']);

export function validateAiRequestPayload(
  raw: unknown
): { ok: true; data: ValidatedAiRequest } | { ok: false; status: number; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, status: 400, error: 'Request body must be a JSON object.' };
  }

  const body = raw as Record<string, unknown>;
  const action =
    typeof body.action === 'string' && ALLOWED_ACTIONS.has(body.action as ValidAiAction)
      ? (body.action as ValidAiAction)
      : 'chat';
  const contextMode =
    typeof body.contextMode === 'string' &&
    ALLOWED_CONTEXT_MODES.has(body.contextMode as ValidContextMode)
      ? (body.contextMode as ValidContextMode)
      : 'none';
  const responseStyle =
    typeof body.responseStyle === 'string' &&
    ALLOWED_STYLES.has(body.responseStyle as ValidResponseStyle)
      ? (body.responseStyle as ValidResponseStyle)
      : 'balanced';

  const includeExplanations =
    typeof body.includeExplanations === 'boolean' ? body.includeExplanations : true;

  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const codeContext = typeof body.codeContext === 'string' ? body.codeContext : '';
  const fileName =
    typeof body.fileName === 'string'
      ? body.fileName.trim().slice(0, AI_LIMITS.MAX_TITLE_CHARS)
      : 'Untitled Script';
  const convertTarget =
    typeof body.convertTarget === 'string' ? body.convertTarget.trim().slice(0, 120) : '';
  const syntaxCheckNote =
    typeof body.syntaxCheckNote === 'string' ? body.syntaxCheckNote.trim().slice(0, 500) : '';

  if (prompt.length > AI_LIMITS.MAX_PROMPT_CHARS) {
    return {
      ok: false,
      status: 413,
      error: `Question exceeds ${AI_LIMITS.MAX_PROMPT_CHARS} character limit.`,
    };
  }

  if (codeContext.length > AI_LIMITS.MAX_CODE_CHARS) {
    return {
      ok: false,
      status: 413,
      error: `Code context exceeds ${AI_LIMITS.MAX_CODE_CHARS} character limit. Select a smaller function or section.`,
    };
  }

  if (contextMode !== 'none' && !codeContext.trim() && !prompt) {
    return {
      ok: false,
      status: 400,
      error: 'Provide a prompt or select Lua code to analyze.',
    };
  }

  if (!prompt && action === 'chat') {
    return { ok: false, status: 400, error: 'Please enter a message for the assistant.' };
  }

  if (action === 'generate' && !prompt) {
    return {
      ok: false,
      status: 400,
      error: 'Describe the Lua/Luau script or function you want to generate.',
    };
  }

  const history: AiTurnInput[] = [];
  if (Array.isArray(body.history)) {
    const recent = body.history.slice(-AI_LIMITS.MAX_HISTORY_ITEMS);
    for (const item of recent) {
      if (!item || typeof item !== 'object') continue;
      const role = (item as { role?: unknown }).role;
      const text = (item as { text?: unknown }).text;
      if ((role === 'user' || role === 'assistant') && typeof text === 'string' && text.trim()) {
        history.push({
          role,
          text: text.trim().slice(0, AI_LIMITS.MAX_HISTORY_ITEM_CHARS),
        });
      }
    }
  }

  return {
    ok: true,
    data: {
      action,
      contextMode,
      responseStyle,
      includeExplanations,
      prompt,
      codeContext,
      fileName,
      convertTarget,
      syntaxCheckNote,
      history,
    },
  };
}

export function buildLuaAssistantSystemInstruction(
  style: ValidResponseStyle,
  includeExplanations: boolean
): string {
  const verbosityRule =
    style === 'short'
      ? 'Keep explanations concise and focused in 2-5 short bullets or sentences. Prefer direct code blocks.'
      : style === 'detailed'
        ? 'Provide thorough step-by-step reasoning, edge cases, Luau type details, and clear comments inside code blocks.'
        : 'Give balanced, easy-to-scan explanations followed by clean, well-commented code blocks.';

  const explanationRule = includeExplanations
    ? 'Include brief, clear explanations alongside any Lua/Luau code you provide.'
    : 'Minimize prose and prioritize ready-to-use Lua/Luau code blocks unless explanation was explicitly asked.';

  return [
    'You are the VOIDHUB Personal Lua & Roblox Luau Coding Assistant embedded inside a Roblox Studio developer IDE.',
    'Core domain: legitimate Roblox Studio development, Lua 5.1/5.4, and Roblox Luau.',
    verbosityRule,
    explanationRule,
    'Accuracy & API discipline:',
    '- Never invent nonexistent Roblox APIs, services, properties, or events.',
    '- Explicitly label any uncertain detail or assumption (for example: client LocalScript vs server Script context).',
    '- Distinguish confirmed syntax errors from potential logical/runtime issues when debugging.',
    '- Put all Lua/Luau code inside fenced ```lua code blocks so the user can review, copy, insert, or diff-apply them.',
    '- When fixing or optimizing user code, preserve intended behavior and provide the complete updated snippet/block cleanly.',
    'Strict safety policy:',
    '- Refuse requests to create exploit scripts, game injectors, remote abuse/backdoors, anti-ban bypasses, malware, keyloggers, or credential harvesters.',
    '- Keep answers practical, safe, and focused strictly on helping the developer build legitimate scripts.',
  ].join('\n');
}

export function buildLuaAssistantPrompt(req: ValidatedAiRequest): string {
  const actionDirectiveMap: Record<ValidAiAction, string> = {
    chat: 'Answer the developer request clearly using Lua / Roblox Luau best practices.',
    explain:
      'Explain the provided Lua/Luau code in plain, approachable language, covering functions, variables, tables, loops, and Roblox events.',
    'explain-lines':
      'Explain the provided Lua/Luau code line by line (or logical block by block with line references) in simple terms.',
    'find-bugs':
      'Analyze the provided code for bugs. Separate "Confirmed Syntax Errors" from "Potential Runtime / Logic Issues", explain why each happens, and propose concrete fixes.',
    fix:
      'Fix all syntax errors and clear bugs in the provided code while preserving its intended behavior. Return the corrected code in a single ```lua block and briefly summarize what changed.',
    generate:
      'Generate clean, idiomatic Lua / Roblox Luau code matching the request. Keep variables typed cleanly where helpful and avoid nonexistent Roblox APIs.',
    optimize:
      'Suggest readability and performance improvements (such as caching services, avoiding unnecessary allocations/connections, clean guard clauses). Explain each improvement and provide the updated ```lua code.',
    convert:
      req.convertTarget
        ? `Convert the provided code to: ${req.convertTarget}. Explain key compatibility differences between standard Lua and Roblox Luau.`
        : 'Convert between standard Lua 5.1 style and modern typed Roblox Luau style (e.g., task library, type annotations, ModuleScript structure), and explain the compatibility differences.',
  };

  const parts: string[] = [];

  if (req.history.length > 0) {
    parts.push('Recent conversation context:');
    for (const turn of req.history) {
      parts.push(`[${turn.role === 'user' ? 'Developer' : 'Assistant'}]: ${turn.text}`);
    }
    parts.push('---');
  }

  parts.push(`Task (${req.action}): ${actionDirectiveMap[req.action]}`);

  if (req.contextMode !== 'none' && req.codeContext.trim()) {
    const scopeLabel =
      req.contextMode === 'selection'
        ? `Selected Lua snippet from "${req.fileName}"`
        : `Current Lua file "${req.fileName}"`;
    parts.push(`\n${scopeLabel}:\n\`\`\`lua\n${req.codeContext}\n\`\`\``);
  }

  if (req.syntaxCheckNote) {
    parts.push(`\nEditor parser note: ${req.syntaxCheckNote}`);
  }

  if (req.prompt) {
    parts.push(`\nDeveloper instruction:\n${req.prompt}`);
  }

  return parts.join('\n');
}
