import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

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
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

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
