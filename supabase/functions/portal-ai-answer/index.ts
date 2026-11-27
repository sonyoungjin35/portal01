import { createHandler } from './handler.mjs';
// AI_API_KEY is set only in Supabase function secrets (never in Pages or the repository).
// Without it the function answers 501 ai_not_configured and the app shows found passages only.
Deno.serve(createHandler({
 url:Deno.env.get('SUPABASE_URL'),
 anonKey:Deno.env.get('SUPABASE_ANON_KEY'),
 origin:Deno.env.get('PORTAL_ORIGIN') || 'https://3hs3624.github.io',
 provider:Deno.env.get('AI_PROVIDER') || 'anthropic',
 apiKey:Deno.env.get('AI_API_KEY') || '',
 model:Deno.env.get('AI_MODEL') || 'claude-opus-5-5',
 effort:Deno.env.get('AI_EFFORT') || 'medium',
}));
