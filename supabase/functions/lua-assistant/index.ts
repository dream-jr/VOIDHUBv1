// @ts-nocheck — Supabase Edge Function runs on Deno runtime
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const GEMINI_PRIMARY_MODEL = "gemini-3.5-flash-lite";
const GEMINI_FALLBACK_MODEL = "gemini-4-hydrogen";
const RATE_LIMIT_COOLDOWN_MS = 60_000;
const MAX_PROMPT_CHARS = 4000;
const MAX_CODE_CHARS = 24000;
const MAX_HISTORY_ITEMS = 12;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 20;

let primaryRateLimitedUntil = 0;
const rateBuckets = new Map<string, number[]>();

const ALLOWED_ACTIONS = new Set([
  "chat",
  "explain",
  "explain-lines",
  "find-bugs",
  "fix",
  "generate",
  "optimize",
  "convert",
]);

function buildCorsHeaders(req: Request): Record<string, string> {
  const allowedEnv = (Deno.env.get("ALLOWED_ORIGINS") || "").trim();
  const reqOrigin = req.headers.get("origin") || "";
  let allowOrigin = "";

  if (allowedEnv) {
    const allowList = allowedEnv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (reqOrigin && allowList.includes(reqOrigin)) {
      allowOrigin = reqOrigin;
    } else if (allowList[0]) {
      allowOrigin = allowList[0];
    }
  } else if (reqOrigin) {
    allowOrigin = reqOrigin;
  }

  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
  if (allowOrigin) {
    headers["Access-Control-Allow-Origin"] = allowOrigin;
  }
  return headers;
}

function checkRateLimit(userKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const recent = (rateBuckets.get(userKey) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    const oldest = recent[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - oldest)) / 1000));
    rateBuckets.set(userKey, recent);
    return { allowed: false, retryAfterSec };
  }
  recent.push(now);
  rateBuckets.set(userKey, recent);
  return { allowed: true, retryAfterSec: 0 };
}

function buildSystemInstruction(style: string, includeExplanations: boolean): string {
  const verbosityRule =
    style === "short"
      ? "Keep explanations concise in 2-5 short bullets or sentences. Prefer direct code blocks."
      : style === "detailed"
      ? "Provide thorough step-by-step reasoning, edge cases, Luau type details, and clear code comments."
      : "Give balanced, easy-to-scan explanations followed by clean, well-commented code blocks.";

  const explanationRule = includeExplanations
    ? "Include brief, clear explanations alongside any Lua/Luau code you provide."
    : "Minimize prose and prioritize ready-to-use Lua/Luau code blocks unless explanation was explicitly asked.";

  return [
    "You are the VOIDHUB Personal Lua & Roblox Luau Coding Assistant embedded inside a Roblox Studio developer IDE.",
    "Core domain: legitimate Roblox Studio development, Lua 5.1/5.4, and Roblox Luau.",
    verbosityRule,
    explanationRule,
    "- Never invent nonexistent Roblox APIs, services, properties, or events.",
    "- Distinguish confirmed syntax errors from potential runtime/logic issues when debugging.",
    "- Put all Lua/Luau code inside fenced ```lua blocks.",
    "- Refuse requests for exploit scripts, game injectors, backdoors, malware, or credential harvesters.",
  ].join("\n");
}

function buildPrompt(body: Record<string, unknown>): string {
  const action = String(body.action || "chat");
  const contextMode = String(body.contextMode || "none");
  const codeContext = typeof body.codeContext === "string" ? body.codeContext : "";
  const fileName = typeof body.fileName === "string" ? body.fileName.slice(0, 120) : "Untitled Script";
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const convertTarget = typeof body.convertTarget === "string" ? body.convertTarget.trim().slice(0, 120) : "";
  const syntaxCheckNote = typeof body.syntaxCheckNote === "string" ? body.syntaxCheckNote.trim().slice(0, 500) : "";

  const directives: Record<string, string> = {
    chat: "Answer the developer request clearly using Lua / Roblox Luau best practices.",
    explain: "Explain the provided Lua/Luau code in plain language, covering functions, variables, tables, loops, and Roblox events.",
    "explain-lines": "Explain the provided Lua/Luau code line by line (with line references) in simple terms.",
    "find-bugs": "Analyze the code for bugs. Separate Confirmed Syntax Errors from Potential Runtime/Logic Issues, explain why each happens, and suggest fixes.",
    fix: "Fix syntax errors and bugs in the provided code while preserving intended behavior. Return the corrected code in a ```lua block.",
    generate: "Generate clean, idiomatic Lua / Roblox Luau code matching the request.",
    optimize: "Suggest readability and performance improvements, explain each change, and provide the updated ```lua code.",
    convert: convertTarget
      ? `Convert the provided code to: ${convertTarget}. Explain Lua vs Luau compatibility differences.`
      : "Convert between standard Lua 5.1 style and modern typed Roblox Luau style, explaining compatibility differences.",
  };

  const parts: string[] = [];
  if (Array.isArray(body.history)) {
    const recent = body.history.slice(-MAX_HISTORY_ITEMS);
    if (recent.length > 0) {
      parts.push("Recent conversation context:");
      for (const item of recent) {
        if (item && typeof item === "object") {
          const r = (item as { role?: string }).role;
          const t = (item as { text?: string }).text;
          if ((r === "user" || r === "assistant") && typeof t === "string" && t.trim()) {
            parts.push(`[${r === "user" ? "Developer" : "Assistant"}]: ${t.trim().slice(0, 4000)}`);
          }
        }
      }
      parts.push("---");
    }
  }

  parts.push(`Task (${action}): ${directives[action] || directives.chat}`);
  if (contextMode !== "none" && codeContext.trim()) {
    const label = contextMode === "selection" ? `Selected snippet from "${fileName}"` : `Current file "${fileName}"`;
    parts.push(`\n${label}:\n\`\`\`lua\n${codeContext}\n\`\`\``);
  }
  if (syntaxCheckNote) parts.push(`\nEditor parser note: ${syntaxCheckNote}`);
  if (prompt) parts.push(`\nDeveloper instruction:\n${prompt}`);

  return parts.join("\n");
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed." }), {
      status: 405,
      headers: corsHeaders,
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const authHeader = req.headers.get("Authorization") || "";

  if (!supabaseUrl || !supabaseAnonKey) {
    return new Response(JSON.stringify({ error: "Supabase environment is missing in Edge Function." }), {
      status: 500,
      headers: corsHeaders,
    });
  }

  if (!authHeader.startsWith("Bearer ")) {
    return new Response(
      JSON.stringify({ error: "Sign in to your VOIDHUB account to use the cloud AI Edge Function." }),
      { status: 401, headers: corsHeaders }
    );
  }

  const sb = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: userData, error: authError } = await sb.auth.getUser();
  if (authError || !userData?.user) {
    return new Response(JSON.stringify({ error: "Invalid or expired session. Please sign in again." }), {
      status: 401,
      headers: corsHeaders,
    });
  }

  const limit = checkRateLimit(userData.user.id);
  if (!limit.allowed) {
    return new Response(
      JSON.stringify({ error: `Rate limit reached. Try again in ${limit.retryAfterSec}s.` }),
      {
        status: 429,
        headers: { ...corsHeaders, "Retry-After": String(limit.retryAfterSec) },
      }
    );
  }

  const geminiKey = (Deno.env.get("GEMINI_API_KEY") || "").trim();
  if (!geminiKey) {
    return new Response(
      JSON.stringify({
        error: "GEMINI_API_KEY is not configured in Supabase Edge Function secrets.",
      }),
      { status: 503, headers: corsHeaders }
    );
  }

  let body: Record<string, unknown>;
  try {
    const rawText = await req.text();
    if (rawText.length > 96_000) {
      return new Response(JSON.stringify({ error: "Request payload too large." }), {
        status: 413,
        headers: corsHeaders,
      });
    }
    body = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON payload." }), {
      status: 400,
      headers: corsHeaders,
    });
  }

  const action = ALLOWED_ACTIONS.has(String(body.action)) ? String(body.action) : "chat";
  const promptText = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const codeContext = typeof body.codeContext === "string" ? body.codeContext : "";

  if (promptText.length > MAX_PROMPT_CHARS) {
    return new Response(JSON.stringify({ error: `Prompt exceeds ${MAX_PROMPT_CHARS} chars.` }), {
      status: 413,
      headers: corsHeaders,
    });
  }
  if (codeContext.length > MAX_CODE_CHARS) {
    return new Response(JSON.stringify({ error: `Code exceeds ${MAX_CODE_CHARS} chars.` }), {
      status: 413,
      headers: corsHeaders,
    });
  }

  const style =
    body.responseStyle === "short" || body.responseStyle === "detailed"
      ? body.responseStyle
      : "balanced";
  const includeExplanations =
    typeof body.includeExplanations === "boolean" ? body.includeExplanations : true;

  const promptInput = buildPrompt({ ...body, action });
  const systemInstruction = buildSystemInstruction(style, includeExplanations);

  async function callGeminiModel(model: string, timeoutMs: number) {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/interactions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": geminiKey,
        },
        body: JSON.stringify({
          model,
          input: promptInput,
          system_instruction: systemInstruction,
          store: false,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      }
    );
    const rawBody = await response.text();
    let json: Record<string, unknown> = {};
    try {
      json = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
    } catch {
      json = {};
    }
    return { response, json, model };
  }

  function isRateLimitResponse(status: number, json: Record<string, unknown>): boolean {
    if (status === 429) return true;
    const errObj = (json?.error || {}) as { message?: string; status?: string };
    const msg = `${errObj.status || ""} ${errObj.message || ""}`.toLowerCase();
    return msg.includes("resource_exhausted") || msg.includes("rate limit") || msg.includes("quota");
  }

  function isTransientFailureResponse(status: number): boolean {
    return status === 503 || status === 504;
  }

  try {
    const now = Date.now();
    const skipPrimaryForCooldown = now < primaryRateLimitedUntil;
    let sawRateLimit = skipPrimaryForCooldown;
    let result: { response: Response; json: Record<string, unknown>; model: string };

    if (skipPrimaryForCooldown) {
      result = await callGeminiModel(GEMINI_FALLBACK_MODEL, 14_000);
    } else {
      try {
        result = await callGeminiModel(GEMINI_PRIMARY_MODEL, 22_000);
        const primaryRateLimited =
          !result.response.ok && isRateLimitResponse(result.response.status, result.json);
        const primaryTransient =
          !result.response.ok && isTransientFailureResponse(result.response.status);

        if (primaryRateLimited || primaryTransient) {
          if (primaryRateLimited) {
            sawRateLimit = true;
            primaryRateLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
          }
          result = await callGeminiModel(GEMINI_FALLBACK_MODEL, 14_000);
        }
      } catch (primaryErr) {
        const msg = primaryErr instanceof Error ? primaryErr.message.toLowerCase() : "";
        if (msg.includes("timeout") || msg.includes("abort") || msg.includes("network")) {
          result = await callGeminiModel(GEMINI_FALLBACK_MODEL, 14_000);
        } else {
          throw primaryErr;
        }
      }
    }

    if (!result.response.ok) {
      const errObj = (result.json?.error || {}) as { message?: string };
      const fallbackRateLimited = isRateLimitResponse(result.response.status, result.json);
      const fallbackTransient = isTransientFailureResponse(result.response.status);

      if (fallbackRateLimited || (sawRateLimit && fallbackTransient)) {
        return new Response(
          JSON.stringify({
            error:
              "All available Gemini free-tier models are currently rate-limited. Please wait about a minute and click Retry Failed Request.",
          }),
          {
            status: 429,
            headers: { ...corsHeaders, "Retry-After": "60" },
          }
        );
      }

      if (result.response.status === 401 || result.response.status === 403) {
        return new Response(
          JSON.stringify({
            error:
              "Gemini API credentials were rejected. Verify your GEMINI_API_KEY secret in Supabase Edge Function secrets.",
          }),
          { status: 403, headers: corsHeaders }
        );
      }

      if (fallbackTransient) {
        return new Response(
          JSON.stringify({
            error: "Gemini AI is temporarily busy or timed out. Please retry in a few seconds.",
          }),
          {
            status: 503,
            headers: { ...corsHeaders, "Retry-After": "5" },
          }
        );
      }

      const msg = errObj.message || `Gemini API returned HTTP ${result.response.status}.`;
      return new Response(JSON.stringify({ error: msg }), {
        status: 502,
        headers: corsHeaders,
      });
    }

    const text =
      typeof result.json?.output_text === "string" ? result.json.output_text.trim() : "";
    if (!text) {
      return new Response(
        JSON.stringify({ error: "Gemini returned an empty response. Try rephrasing." }),
        { status: 502, headers: corsHeaders }
      );
    }

    return new Response(
      JSON.stringify({
        text,
        model: result.model,
        action,
      }),
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    const raw = err instanceof Error ? err.message : "Failed to reach Gemini API.";
    const isTimeout = raw.toLowerCase().includes("timeout") || raw.toLowerCase().includes("abort");
    if (Date.now() < primaryRateLimitedUntil && isTimeout) {
      return new Response(
        JSON.stringify({
          error:
            "All available Gemini free-tier models are currently rate-limited or busy. Please wait about a minute and click Retry Failed Request.",
        }),
        {
          status: 429,
          headers: { ...corsHeaders, "Retry-After": "60" },
        }
      );
    }
    return new Response(
      JSON.stringify({
        error: isTimeout
          ? "Gemini AI timed out or is temporarily busy. Please retry in a few seconds."
          : raw,
      }),
      { status: isTimeout ? 503 : 502, headers: corsHeaders }
    );
  }
});
