import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  buildLuaAssistantPrompt,
  buildLuaAssistantSystemInstruction,
  validateAiRequestPayload,
} from './src/lib/aiValidation';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rawSupabaseTarget = (
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  ''
)
  .trim()
  .replace(/\/+$/, '');
const SUPABASE_TARGET = /^https?:\/\//i.test(rawSupabaseTarget) ? rawSupabaseTarget : '';
const SUPABASE_PUBLIC_KEY = (
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const GEMINI_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_FALLBACK_MODEL = 'gemini-4-hydrogen';
const PRIMARY_RATE_COOLDOWN_MS = 60_000;
let primaryRateLimitedUntil = 0;

const AI_RATE_WINDOW_MS = 60_000;
const AI_RATE_MAX_PER_MIN = 20;
const AI_RATE_HOUR_MS = 3_600_000;
const AI_RATE_MAX_PER_HOUR = 120;
const aiRateBuckets = new Map<string, number[]>();

function checkAiRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const stamps = (aiRateBuckets.get(key) || []).filter((ts) => now - ts < AI_RATE_HOUR_MS);
  const lastMinute = stamps.filter((ts) => now - ts < AI_RATE_WINDOW_MS);

  if (lastMinute.length >= AI_RATE_MAX_PER_MIN) {
    const oldest = lastMinute[0] || now;
    aiRateBuckets.set(key, stamps);
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((AI_RATE_WINDOW_MS - (now - oldest)) / 1000)),
    };
  }

  if (stamps.length >= AI_RATE_MAX_PER_HOUR) {
    const oldest = stamps[0] || now;
    aiRateBuckets.set(key, stamps);
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((AI_RATE_HOUR_MS - (now - oldest)) / 1000)),
    };
  }

  stamps.push(now);
  aiRateBuckets.set(key, stamps);
  return { allowed: true, retryAfterSec: 0 };
}

async function resolveRateLimitIdentity(req: Request): Promise<string> {
  const authHeader = req.headers.authorization;
  if (
    typeof authHeader === 'string' &&
    authHeader.startsWith('Bearer ') &&
    SUPABASE_TARGET &&
    SUPABASE_PUBLIC_KEY
  ) {
    try {
      const verifyRes = await fetch(`${SUPABASE_TARGET}/auth/v1/user`, {
        headers: {
          Authorization: authHeader,
          apikey: SUPABASE_PUBLIC_KEY,
        },
      });
      if (verifyRes.ok) {
        const user = (await verifyRes.json()) as { id?: string };
        if (user?.id) return `user:${user.id}`;
      }
    } catch {
      // Fallback to request IP if auth check is temporarily unreachable
    }
  }
  return `ip:${req.ip || 'unknown'}`;
}

const FORWARDED_REQ_HEADERS = [
  'apikey',
  'authorization',
  'content-type',
  'accept',
  'prefer',
  'accept-profile',
  'content-profile',
  'range',
  'x-client-info',
  'x-supabase-api-version',
];

const SKIPPED_RES_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-encoding',
  'content-length',
]);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post(
    '/api/ai/lua-assistant',
    express.json({ limit: '96kb' }),
    async (req: Request, res: Response) => {
      const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!geminiKey) {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets or your Supabase Edge Function.',
        });
        return;
      }

      const validated = validateAiRequestPayload(req.body);
      if (!validated.ok) {
        const failure = validated as { ok: false; status: number; error: string };
        res.status(failure.status).json({ error: failure.error });
        return;
      }

      const identity = await resolveRateLimitIdentity(req);
      const limit = checkAiRateLimit(identity);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSec));
        res.status(429).json({
          error: `Too many AI requests. Please wait ${limit.retryAfterSec}s before trying again.`,
        });
        return;
      }

      const extractContentItemsText = (content: unknown): string => {
        if (typeof content === 'string') return content;
        if (!Array.isArray(content)) return '';
        const parts: string[] = [];
        for (const item of content) {
          if (typeof item === 'string') {
            parts.push(item);
          } else if (item && typeof item === 'object') {
            const obj = item as {
              type?: unknown;
              text?: unknown;
              thought?: unknown;
              content?: unknown;
            };
            if (obj.type === 'thought' || obj.thought === true) continue;
            if (
              typeof obj.text === 'string' &&
              (obj.type === undefined || obj.type === 'text' || obj.type === 'output_text')
            ) {
              parts.push(obj.text);
            } else if (Array.isArray(obj.content)) {
              const nested = extractContentItemsText(obj.content);
              if (nested) parts.push(nested);
            }
          }
        }
        return parts.join('');
      };

      const extractInteractionText = (raw: unknown): string => {
        if (!raw || typeof raw !== 'object') return '';
        const payload = raw as Record<string, unknown>;

        if (typeof payload.output_text === 'string' && payload.output_text.trim()) {
          return payload.output_text.trim();
        }

        if (Array.isArray(payload.steps) && payload.steps.length > 0) {
          const steps = payload.steps as Array<Record<string, unknown>>;
          let lastUserIdx = -1;
          for (let i = steps.length - 1; i >= 0; i--) {
            if ((steps[i] as { type?: unknown })?.type === 'user_input') {
              lastUserIdx = i;
              break;
            }
          }
          const turnParts: string[] = [];
          for (let i = lastUserIdx + 1; i < steps.length; i++) {
            const step = steps[i];
            if (!step || typeof step !== 'object') continue;
            const stepType = typeof step.type === 'string' ? step.type : '';
            if (stepType === 'thought' || stepType === 'user_input' || stepType === 'function_call') {
              continue;
            }
            const chunk =
              extractContentItemsText(step.content) ||
              (typeof step.text === 'string' ? step.text : '');
            if (chunk) turnParts.push(chunk);
          }
          const joined = turnParts.join('').trim();
          if (joined) return joined;
        }

        if (Array.isArray(payload.outputs) && payload.outputs.length > 0) {
          const outputsJoined = extractContentItemsText(payload.outputs).trim();
          if (outputsJoined) return outputsJoined;
        }

        if (Array.isArray(payload.candidates) && payload.candidates.length > 0) {
          const cand = payload.candidates[0] as { content?: { parts?: unknown } } | undefined;
          const candText = extractContentItemsText(cand?.content?.parts).trim();
          if (candText) return candText;
        }

        if (typeof payload.text === 'string' && payload.text.trim()) {
          return payload.text.trim();
        }

        return '';
      };

      const logSafeServerDiag = (
        reason: string,
        model: string,
        httpStatus: number,
        raw: unknown,
        extractedChars: number
      ) => {
        const payload = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
        const stepTypes = Array.isArray(payload.steps)
          ? (payload.steps as Array<{ type?: unknown }>).slice(-6).map((s) => String(s?.type || 'unknown'))
          : [];
        console.info(
          JSON.stringify({
            event: 'express_ai_gemini_diag',
            reason,
            model,
            httpStatus,
            interactionStatus: typeof payload.status === 'string' ? payload.status : null,
            topLevelKeys: Object.keys(payload),
            stepTypes,
            outputsCount: Array.isArray(payload.outputs) ? payload.outputs.length : 0,
            extractedChars,
          })
        );
      };

      const classifyGeminiError = (err: unknown) => {
        const statusRaw =
          (err as { status?: number; statusCode?: number })?.status ??
          (err as { statusCode?: number })?.statusCode;
        const errName = err instanceof Error ? err.name : '';
        const rawMessage =
          err instanceof Error ? err.message : 'Unable to reach Gemini AI service.';
        const lower = rawMessage.toLowerCase();
        const isRateLimit =
          statusRaw === 429 ||
          lower.includes('resource_exhausted') ||
          lower.includes('quota') ||
          lower.includes('rate limit');
        const isAuth =
          statusRaw === 401 ||
          statusRaw === 403 ||
          lower.includes('api_key_invalid') ||
          lower.includes('permission_denied');
        const isTransient =
          statusRaw === 503 ||
          statusRaw === 504 ||
          errName.includes('Timeout') ||
          lower.includes('service_unavailable') ||
          lower.includes('high demand') ||
          lower.includes('timed out') ||
          lower.includes('timeout');
        return { isRateLimit, isAuth, isTransient, rawMessage, statusRaw };
      };

      const now = Date.now();
      const skipPrimaryForCooldown = now < primaryRateLimitedUntil;
      let sawRateLimit = skipPrimaryForCooldown;
      let sawPrimaryEmpty = false;

      try {
        const ai = new GoogleGenAI({
          apiKey: geminiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });

        const promptInput = buildLuaAssistantPrompt(validated.data);
        const systemInstruction = buildLuaAssistantSystemInstruction(
          validated.data.responseStyle,
          validated.data.includeExplanations
        );

        let usedModel = skipPrimaryForCooldown ? GEMINI_FALLBACK_MODEL : GEMINI_PRIMARY_MODEL;
        let interaction: unknown;
        let text = '';

        if (skipPrimaryForCooldown) {
          interaction = await ai.interactions.create(
            {
              model: GEMINI_FALLBACK_MODEL,
              input: promptInput,
              system_instruction: systemInstruction,
              store: false,
            },
            { timeout: 14_000, maxRetries: 0 }
          );
          text = extractInteractionText(interaction);
        } else {
          try {
            interaction = await ai.interactions.create(
              {
                model: GEMINI_PRIMARY_MODEL,
                input: promptInput,
                system_instruction: systemInstruction,
                store: false,
              },
              { timeout: 22_000, maxRetries: 1 }
            );
            text = extractInteractionText(interaction);
            if (!text) {
              sawPrimaryEmpty = true;
              logSafeServerDiag('primary_empty_text', GEMINI_PRIMARY_MODEL, 200, interaction, 0);
              usedModel = GEMINI_FALLBACK_MODEL;
              interaction = await ai.interactions.create(
                {
                  model: GEMINI_FALLBACK_MODEL,
                  input: promptInput,
                  system_instruction: systemInstruction,
                  store: false,
                },
                { timeout: 14_000, maxRetries: 0 }
              );
              text = extractInteractionText(interaction);
            }
          } catch (primaryErr) {
            const info = classifyGeminiError(primaryErr);
            if (!info.isRateLimit && !info.isTransient) {
              throw primaryErr;
            }
            logSafeServerDiag(
              info.isRateLimit ? 'primary_rate_limited' : 'primary_transient_error',
              GEMINI_PRIMARY_MODEL,
              info.statusRaw ?? 0,
              null,
              0
            );
            if (info.isRateLimit) {
              sawRateLimit = true;
              primaryRateLimitedUntil = Date.now() + PRIMARY_RATE_COOLDOWN_MS;
            }
            usedModel = GEMINI_FALLBACK_MODEL;
            interaction = await ai.interactions.create(
              {
                model: GEMINI_FALLBACK_MODEL,
                input: promptInput,
                system_instruction: systemInstruction,
                store: false,
              },
              { timeout: 14_000, maxRetries: 0 }
            );
            text = extractInteractionText(interaction);
          }
        }

        if (!text) {
          logSafeServerDiag('empty_text_final', usedModel, 200, interaction, 0);
          const statusField =
            interaction && typeof interaction === 'object'
              ? (interaction as { status?: unknown }).status
              : undefined;
          const statusHint =
            typeof statusField === 'string' && statusField !== 'completed'
              ? ` (interaction status: ${statusField})`
              : '';
          res.status(502).json({
            error: sawPrimaryEmpty
              ? `Both Gemini models completed without returning text output${statusHint}. Try clarifying your prompt or selecting a smaller Lua snippet.`
              : `Gemini completed without returning text output${statusHint}. Try clarifying your prompt or selecting a smaller Lua snippet.`,
          });
          return;
        }

        logSafeServerDiag('ok', usedModel, 200, interaction, text.length);
        res.json({
          text,
          model: usedModel,
          action: validated.data.action,
        });
      } catch (err) {
        const info = classifyGeminiError(err);
        logSafeServerDiag('upstream_error', GEMINI_FALLBACK_MODEL, info.statusRaw ?? 0, null, 0);

        if (info.isRateLimit || (sawRateLimit && info.isTransient)) {
          res.setHeader('Retry-After', '60');
          res.status(429).json({
            error:
              'All available Gemini free-tier models are currently rate-limited. Please wait about a minute and click Retry Failed Request.',
          });
          return;
        }
        if (info.isAuth) {
          res.status(403).json({
            error:
              'Gemini API credentials were rejected. Check your server-side GEMINI_API_KEY configuration.',
          });
          return;
        }
        if (info.isTransient) {
          res.setHeader('Retry-After', '5');
          res.status(503).json({
            error:
              'Gemini AI is temporarily busy or timed out. Please retry in a few seconds.',
          });
          return;
        }
        res.status(502).json({
          error: `AI service error: ${info.rawMessage}`,
        });
      }
    }
  );

  // Same-origin proxy for Supabase Auth, REST, and RPC so networks blocking *.supabase.co still connect
  app.use(
    '/sb-proxy',
    express.raw({ type: '*/*', limit: '5mb' }),
    async (req: Request, res: Response) => {
      if (!SUPABASE_TARGET) {
        res.status(503).json({
          error: 'supabase_not_configured',
          message: 'SUPABASE_URL or VITE_SUPABASE_URL is not configured on the server.',
        });
        return;
      }

      try {
        const targetPath = req.url.startsWith('/') ? req.url : `/${req.url}`;
        const targetUrl = `${SUPABASE_TARGET}${targetPath}`;

        const headers = new Headers();
        for (const name of FORWARDED_REQ_HEADERS) {
          const val = req.headers[name];
          if (typeof val === 'string' && val.length > 0) {
            headers.set(name, val);
          } else if (Array.isArray(val) && val.length > 0) {
            headers.set(name, val.join(', '));
          }
        }

        const method = req.method.toUpperCase();
        const hasBody = method !== 'GET' && method !== 'HEAD';
        const rawBody =
          hasBody && Buffer.isBuffer(req.body) && req.body.length > 0
            ? new Uint8Array(req.body)
            : undefined;

        const upstream = await fetch(targetUrl, {
          method,
          headers,
          body: rawBody,
        });

        upstream.headers.forEach((value, key) => {
          if (!SKIPPED_RES_HEADERS.has(key.toLowerCase())) {
            res.setHeader(key, value);
          }
        });

        const payload = Buffer.from(await upstream.arrayBuffer());
        res.status(upstream.status).send(payload);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Supabase proxy request failed';
        res.status(502).json({
          error: 'supabase_proxy_error',
          message: `Proxy failed to reach Supabase: ${message}`,
        });
      }
    }
  );

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VOIDHUB server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VOIDHUB server:', err);
  process.exit(1);
});
