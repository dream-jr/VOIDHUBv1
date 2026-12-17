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

  function extractContentItemsText(content: unknown): string {
    if (typeof content === "string") return content;
    if (!Array.isArray(content)) return "";
    const parts: string[] = [];
    for (const item of content) {
      if (typeof item === "string") {
        parts.push(item);
      } else if (item && typeof item === "object") {
        const obj = item as { type?: unknown; text?: unknown; thought?: unknown; content?: unknown };
        if (obj.type === "thought" || obj.thought === true) continue;
        if (typeof obj.text === "string" && (obj.type === undefined || obj.type === "text" || obj.type === "output_text")) {
          parts.push(obj.text);
        } else if (Array.isArray(obj.content)) {
          const nested = extractContentItemsText(obj.content);
          if (nested) parts.push(nested);
        }
      }
    }
    return parts.join("");
  }

  function extractInteractionText(payload: Record<string, unknown>): string {
    if (!payload || typeof payload !== "object") return "";

    // 1. Top-level convenience text fields (when returned by SDK or proxy)
    if (typeof payload.output_text === "string" && payload.output_text.trim()) {
      return payload.output_text.trim();
    }

    // 2. Standard v1beta/interactions wire format: steps[]
    if (Array.isArray(payload.steps) && payload.steps.length > 0) {
      const steps = payload.steps as Array<Record<string, unknown>>;
      const trailingParts: string[] = [];
      let collecting = false;

      // Mirror @google/genai SDK addOutputProperties: walk backwards from trailing turn
      for (let i = steps.length - 1; i >= 0; i--) {
        const step = steps[i];
        if (!step || typeof step !== "object") continue;
        const stepType = typeof step.type === "string" ? step.type : "";
        if (stepType === "user_input") break;
        if (stepType === "thought") continue;
        if (stepType && stepType !== "model_output") {
          if (collecting) break;
          continue;
        }

        const chunk =
          extractContentItemsText(step.content) ||
          (typeof step.text === "string" ? step.text : "");
        if (chunk) {
          collecting = true;
          trailingParts.push(chunk);
        }
      }

      const trailingJoined = trailingParts.reverse().join("").trim();
      if (trailingJoined) return trailingJoined;

      // Broader pass across the last turn (everything after the last user_input)
      let lastUserIdx = -1;
      for (let i = steps.length - 1; i >= 0; i--) {
        if ((steps[i] as { type?: unknown })?.type === "user_input") {
          lastUserIdx = i;
          break;
        }
      }
      const turnParts: string[] = [];
      for (let i = lastUserIdx + 1; i < steps.length; i++) {
        const step = steps[i];
        if (!step || typeof step !== "object") continue;
        const stepType = typeof step.type === "string" ? step.type : "";
        if (stepType === "thought" || stepType === "user_input" || stepType === "function_call") continue;
        const chunk =
          extractContentItemsText(step.content) ||
          (typeof step.text === "string" ? step.text : "");
        if (chunk) turnParts.push(chunk);
      }
      const turnJoined = turnParts.join("").trim();
      if (turnJoined) return turnJoined;
    }

    // 3. Alternate Interactions wire format: outputs[]
    if (Array.isArray(payload.outputs) && payload.outputs.length > 0) {
      const outputsJoined = extractContentItemsText(payload.outputs).trim();
      if (outputsJoined) return outputsJoined;
    }

    // 4. Standard generateContent wire format: candidates[0].content.parts[]
    if (Array.isArray(payload.candidates) && payload.candidates.length > 0) {
      const cand = payload.candidates[0] as { content?: { parts?: unknown } } | undefined;
      const partsText = extractContentItemsText(cand?.content?.parts).trim();
      if (partsText) return partsText;
    }

    // 5. Flat text field fallback
    if (typeof payload.text === "string" && payload.text.trim()) {
      return payload.text.trim();
    }

    return "";
  }

  function buildSafeDiagnostic(
    httpStatus: number,
    model: string,
    payload: Record<string, unknown>,
    extractedChars: number,
    reason: string
  ) {
    const steps = Array.isArray(payload?.steps)
      ? (payload.steps as Array<Record<string, unknown>>).slice(-6).map((s) => ({
          type: typeof s?.type === "string" ? s.type : "unknown",
          contentTypes: Array.isArray(s?.content)
            ? (s.content as Array<Record<string, unknown>>).slice(0, 6).map((c) =>
                typeof c === "string" ? "string" : typeof c?.type === "string" ? c.type : "object"
              )
            : typeof s?.content,
        }))
      : undefined;

    const outputs = Array.isArray(payload?.outputs)
      ? (payload.outputs as Array<Record<string, unknown>>).slice(0, 6).map((o) =>
          typeof o === "string" ? "string" : typeof o?.type === "string" ? o.type : "object"
        )
      : undefined;

    const candidates = Array.isArray(payload?.candidates)
      ? (payload.candidates as Array<Record<string, unknown>>).slice(0, 2).map((c) => ({
          finishReason: c?.finishReason ?? null,
          partsCount: Array.isArray((c?.content as { parts?: unknown })?.parts)
            ? ((c?.content as { parts?: unknown[] })?.parts?.length ?? 0)
            : 0,
        }))
      : undefined;

    const errorCodes = Array.isArray(payload?.errors)
      ? (payload.errors as Array<{ code?: unknown }>).map((e) => e?.code ?? "unknown")
      : undefined;

    return {
      event: "lua_assistant_gemini_diag",
      reason,
      model,
      httpStatus,
      interactionStatus: typeof payload?.status === "string" ? payload.status : null,
      topLevelKeys: payload && typeof payload === "object" ? Object.keys(payload) : [],
      stepsCount: Array.isArray(payload?.steps) ? payload.steps.length : 0,
      stepSummary: steps,
      outputsCount: Array.isArray(payload?.outputs) ? payload.outputs.length : 0,
      outputTypes: outputs,
      candidatesCount: Array.isArray(payload?.candidates) ? payload.candidates.length : 0,
      candidateSummary: candidates,
      errorCodes,
      extractedChars,
    };
  }

  function buildUsefulEmptyResponseMessage(payload: Record<string, unknown>, sawPrimaryEmpty: boolean): string {
    const status = typeof payload?.status === "string" ? payload.status : "";
    const candidates = Array.isArray(payload?.candidates)
      ? (payload.candidates as Array<{ finishReason?: unknown }>)
      : [];
    const finishReason =
      typeof candidates[0]?.finishReason === "string" ? candidates[0].finishReason : "";

    if (status && status !== "completed") {
      return `Gemini finished with status "${status}" and returned no text output. Please retry or shorten the selected Lua snippet.`;
    }
    if (finishReason && finishReason !== "STOP") {
      return `Gemini returned no text output (finish reason: ${finishReason}). Try adjusting your prompt or selected code.`;
    }
    if (sawPrimaryEmpty) {
      return "Both Gemini models completed the request without returning text output. Try clarifying your prompt or selecting a smaller Lua snippet.";
    }
    return "Gemini completed the request without returning text output. Try clarifying your prompt or selecting a smaller Lua snippet.";
  }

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
    let sawPrimaryEmpty = false;
    let result: { response: Response; json: Record<string, unknown>; model: string };
    let extractedText = "";

    if (skipPrimaryForCooldown) {
      result = await callGeminiModel(GEMINI_FALLBACK_MODEL, 14_000);
      if (result.response.ok) {
        extractedText = extractInteractionText(result.json);
      }
    } else {
      try {
        result = await callGeminiModel(GEMINI_PRIMARY_MODEL, 22_000);
        const primaryRateLimited =
          !result.response.ok && isRateLimitResponse(result.response.status, result.json);
        const primaryTransient =
          !result.response.ok && isTransientFailureResponse(result.response.status);

        if (result.response.ok) {
          extractedText = extractInteractionText(result.json);
        }

        const primaryEmpty = result.response.ok && !extractedText;
        if (primaryRateLimited || primaryTransient || primaryEmpty) {
          const reason = primaryRateLimited
            ? "primary_rate_limited"
            : primaryTransient
            ? "primary_transient_error"
            : "primary_empty_text";
          console.warn(
            JSON.stringify(
              buildSafeDiagnostic(
                result.response.status,
                result.model,
                result.json,
                extractedText.length,
                reason
              )
            )
          );

          if (primaryRateLimited) {
            sawRateLimit = true;
            primaryRateLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
          }
          if (primaryEmpty) {
            sawPrimaryEmpty = true;
          }

          result = await callGeminiModel(GEMINI_FALLBACK_MODEL, 14_000);
          extractedText = result.response.ok ? extractInteractionText(result.json) : "";
        }
      } catch (primaryErr) {
        const msg = primaryErr instanceof Error ? primaryErr.message.toLowerCase() : "";
        if (msg.includes("timeout") || msg.includes("abort") || msg.includes("network")) {
          console.warn(
            JSON.stringify({
              event: "lua_assistant_gemini_diag",
              reason: "primary_timeout_or_network",
              model: GEMINI_PRIMARY_MODEL,
            })
          );
          result = await callGeminiModel(GEMINI_FALLBACK_MODEL, 14_000);
          extractedText = result.response.ok ? extractInteractionText(result.json) : "";
        } else {
          throw primaryErr;
        }
      }
    }

    if (!result.response.ok) {
      console.warn(
        JSON.stringify(
          buildSafeDiagnostic(
            result.response.status,
            result.model,
            result.json,
            0,
            "upstream_http_error"
          )
        )
      );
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

    if (!extractedText) {
      console.warn(
        JSON.stringify(
          buildSafeDiagnostic(
            result.response.status,
            result.model,
            result.json,
            0,
            "empty_text_final"
          )
        )
      );
      return new Response(
        JSON.stringify({
          error: buildUsefulEmptyResponseMessage(result.json, sawPrimaryEmpty),
        }),
        { status: 502, headers: corsHeaders }
      );
    }

    console.info(
      JSON.stringify(
        buildSafeDiagnostic(
          result.response.status,
          result.model,
          result.json,
          extractedText.length,
          "ok"
        )
      )
    );

    return new Response(
      JSON.stringify({
        text: extractedText,
        model: result.model,
        action,
      }),
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    const raw = err instanceof Error ? err.message : "Failed to reach Gemini API.";
    const isTimeout = raw.toLowerCase().includes("timeout") || raw.toLowerCase().includes("abort");
    console.warn(
      JSON.stringify({
        event: "lua_assistant_gemini_diag",
        reason: isTimeout ? "request_timeout" : "unexpected_exception",
      })
    );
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
