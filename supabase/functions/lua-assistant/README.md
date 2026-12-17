# VOIDHUB `lua-assistant` Supabase Edge Function

This Deno Edge Function powers the VOIDHUB Personal AI Lua Assistant when the app is deployed as a static bundle on **GitHub Pages** (`VITE_SUPABASE_USE_PROXY=false`).

## Features
- Requires a valid signed-in Supabase user session (`Authorization: Bearer <jwt>`).
- Stores `GEMINI_API_KEY` exclusively inside Supabase Edge Function secrets (never in browser JS or `VITE_*` variables).
- Enforces payload size bounds (`<= 96 KB` request, `<= 4,000` chars prompt, `<= 24,000` chars code) and per-user rate limiting (20 requests/minute).
- Uses Google Gemini (`gemini-3.5-flash-lite` primary for higher Flash-Lite free-tier throughput, with automatic HTTP 429 / 503 fallback to `gemini-4-hydrogen`) via server-side HTTPS (`x-goog-api-key` header) with Roblox Luau safety instructions.

## Deployment (Android Phone — No PC Required)

Supabase supports creating, editing, and deploying Edge Functions directly from the **Supabase Dashboard** in your mobile browser (no PC or CLI needed):

1. Open [https://supabase.com/dashboard](https://supabase.com/dashboard) on your Android browser and select your VOIDHUB project.
2. Open **Edge Functions** from the left menu → tap **Secrets** (or **Manage Secrets**) and add:
   - Name: `GEMINI_API_KEY` → Value: your Gemini API key
   - *(Optional)* Name: `ALLOWED_ORIGINS` → Value: `https://<YOUR_USERNAME>.github.io`
3. Go back to **Edge Functions** → tap **Deploy a new function** → choose **Via Editor**.
4. Set Function Name to **`lua-assistant`**.
5. Replace the starter editor code with the full contents of `supabase/functions/lua-assistant/index.ts`.
6. Under the function's **Details / Settings**, if your project uses newer signing keys or you see `401 Invalid JWT`, turn **Verify JWT with legacy secret** **OFF** (`index.ts` already verifies your logged-in user directly via `supabase.auth.getUser()`).
7. Tap **Deploy function**.

## Deployment Commands (Optional CLI Method)
1. Install and log in with the Supabase CLI:
   ```bash
   npm install -g supabase
   supabase login
   supabase link --project-ref <YOUR_PROJECT_REF>
   ```
2. Set server-side secrets (never commit `.env` or API keys to GitHub):
   ```bash
   supabase secrets set GEMINI_API_KEY="<YOUR_GEMINI_API_KEY>"
   # Optional: restrict CORS to your GitHub Pages origin
   supabase secrets set ALLOWED_ORIGINS="https://<YOUR_USERNAME>.github.io"
   ```
3. Deploy the Edge Function:
   ```bash
   supabase functions deploy lua-assistant
   ```
