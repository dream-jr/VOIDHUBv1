import type {
  AiActionType,
  AiContextMode,
  AiResponseStyle,
} from '../types/voidhub';
import { AI_LIMITS, type AiTurnInput } from './aiValidation';
import { isSupabaseConfigured, supabase } from './supabaseClient';

export interface AskLuaAssistantParams {
  action: AiActionType;
  contextMode: AiContextMode;
  responseStyle: AiResponseStyle;
  includeExplanations: boolean;
  prompt: string;
  codeContext: string;
  fileName: string;
  convertTarget?: string;
  syntaxCheckNote?: string;
  history: AiTurnInput[];
  signal?: AbortSignal;
}

export interface AskLuaAssistantResult {
  text: string;
  model: string;
  action: string;
  backend: 'express-api' | 'supabase-edge';
}

async function invokeSupabaseEdgeAssistant(
  payload: Record<string, unknown>
): Promise<AskLuaAssistantResult> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Cloud AI Edge Function requires Supabase configuration. Sign in after configuring Supabase URL and key.'
    );
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData?.session?.access_token) {
    throw new Error(
      'Please sign in to your VOIDHUB account on the Profile page to use the static GitHub Pages AI Edge Function.'
    );
  }

  const { data, error } = await supabase.functions.invoke('lua-assistant', {
    body: payload,
  });

  if (error) {
    const contextBody = (error as { context?: Response })?.context;
    if (contextBody && typeof contextBody.json === 'function') {
      try {
        const parsed = (await contextBody.json()) as { error?: string };
        if (parsed?.error) throw new Error(parsed.error);
      } catch (inner) {
        if (inner instanceof Error && inner.message && !inner.message.includes('JSON')) {
          throw inner;
        }
      }
    }
    throw new Error(
      error.message ||
        'Could not reach Supabase Edge Function "lua-assistant". Ensure it is deployed with your server-side Gemini secret configured.'
    );
  }

  const parsed = (data || {}) as { text?: string; model?: string; action?: string; error?: string };
  if (parsed.error) {
    throw new Error(parsed.error);
  }
  if (!parsed.text) {
    throw new Error('AI Edge Function returned an empty response.');
  }

  return {
    text: parsed.text,
    model: parsed.model || 'gemini-4-hydrogen',
    action: parsed.action || String(payload.action || 'chat'),
    backend: 'supabase-edge',
  };
}

export async function askLuaAssistant(
  params: AskLuaAssistantParams
): Promise<AskLuaAssistantResult> {
  if (params.prompt.length > AI_LIMITS.MAX_PROMPT_CHARS) {
    throw new Error(
      `Your question is too long (max ${AI_LIMITS.MAX_PROMPT_CHARS.toLocaleString()} characters).`
    );
  }
  if (params.codeContext.length > AI_LIMITS.MAX_CODE_CHARS) {
    throw new Error(
      `Selected code exceeds ${AI_LIMITS.MAX_CODE_CHARS.toLocaleString()} characters. Highlight a smaller block or function.`
    );
  }

  const requestPayload = {
    action: params.action,
    contextMode: params.contextMode,
    responseStyle: params.responseStyle,
    includeExplanations: params.includeExplanations,
    prompt: params.prompt,
    codeContext: params.codeContext,
    fileName: params.fileName.slice(0, AI_LIMITS.MAX_TITLE_CHARS),
    convertTarget: params.convertTarget || '',
    syntaxCheckNote: params.syntaxCheckNote || '',
    history: params.history.slice(-AI_LIMITS.MAX_HISTORY_ITEMS),
  };

  // On static GitHub Pages builds (VITE_SUPABASE_USE_PROXY === 'false'), call Supabase Edge Function directly
  const isStaticHostBuild = import.meta.env.VITE_SUPABASE_USE_PROXY === 'false';
  if (isStaticHostBuild) {
    return invokeSupabaseEdgeAssistant(requestPayload);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (isSupabaseConfigured && supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.access_token) {
        headers.Authorization = `Bearer ${data.session.access_token}`;
      }
    } catch {
      // Optional bearer header on Express backend
    }
  }

  const timeoutController = new AbortController();
  const timeoutId = window.setTimeout(() => timeoutController.abort(), 60_000);
  const onExternalAbort = () => timeoutController.abort();
  if (params.signal) {
    if (params.signal.aborted) {
      window.clearTimeout(timeoutId);
      throw new DOMException('Aborted', 'AbortError');
    }
    params.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let response: Response;
  try {
    response = await fetch('/api/ai/lua-assistant', {
      method: 'POST',
      headers,
      body: JSON.stringify(requestPayload),
      signal: timeoutController.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError' && !params.signal?.aborted) {
      throw new Error('The AI request timed out after 60 seconds. Please try again.');
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
    params.signal?.removeEventListener('abort', onExternalAbort);
  }

  // If served from a static host that does not expose Express /api/* routes, fall back to Supabase Edge Function
  const contentType = response.headers.get('content-type') || '';
  if (
    (response.status === 404 || response.status === 405 || !contentType.includes('application/json')) &&
    isSupabaseConfigured &&
    supabase
  ) {
    return invokeSupabaseEdgeAssistant(requestPayload);
  }

  let json: { text?: string; model?: string; action?: string; error?: string } = {};
  try {
    json = (await response.json()) as typeof json;
  } catch {
    throw new Error(`Unexpected response from AI endpoint (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    throw new Error(json.error || `AI request failed with HTTP ${response.status}.`);
  }

  if (!json.text) {
    throw new Error('AI assistant returned an empty response.');
  }

  return {
    text: json.text,
    model: json.model || 'gemini-4-hydrogen',
    action: json.action || params.action,
    backend: 'express-api',
  };
}
