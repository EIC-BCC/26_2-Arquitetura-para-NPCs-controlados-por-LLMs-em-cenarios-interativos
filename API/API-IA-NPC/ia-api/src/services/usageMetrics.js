import { AsyncLocalStorage } from 'node:async_hooks';
const storage = new AsyncLocalStorage();
export function beginUsage(kind, model) {
  const started = performance.now();
  const entry = { kind, model, success: false, inputTokens: null, outputTokens: null, durationNs: null };
  storage.getStore()?.push(entry);
  return data => Object.assign(entry, { success: true, elapsedMs: performance.now() - started,
    inputTokens: data.prompt_eval_count ?? null, outputTokens: data.eval_count ?? null, durationNs: data.total_duration ?? null });
}
export async function measureUsage(fn) {
  const calls = [];
  const value = await storage.run(calls, fn);
  return { value, calls };
}
