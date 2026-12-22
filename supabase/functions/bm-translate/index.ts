// Supabase Edge Function "bm-translate" (v5.16.0): AI translation for BM Translator, for signed-in QS CRM accounts only.
// Deploy with JWT verification ON. Secret needed: ANTHROPIC_API_KEY (Supabase > Edge Functions > Secrets). Never put the key in an app or in this repository.
import Anthropic from "npm:@anthropic-ai/sdk@1.24.0";
import { makeHandler } from "./core.mjs";

const env = { SUPABASE_URL: Deno.env.get("SUPABASE_URL") ?? "", ANTHROPIC_API_KEY: Deno.env.get("ANTHROPIC_API_KEY") ?? "" };
const claude = env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 130_000, maxRetries: 1 }) : null;

Deno.serve(makeHandler({ env, fetch, ask: (params: any) => claude!.beta.messages.create(params) }));
