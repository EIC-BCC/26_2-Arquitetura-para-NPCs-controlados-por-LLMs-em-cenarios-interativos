export const positive = (key, fallback) => {
  const value = Number(process.env[key]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};
export const memoryMode = () => ['A', 'B', 'C'].includes(process.env.MEMORY_MODE) ? process.env.MEMORY_MODE : 'C';
export const batchSize = () => Math.max(2, Math.ceil(positive('MEMORY_BATCH_MESSAGES', 6) / 2) * 2);
export const model = () => process.env.MEMORY_MODEL || process.env.LLM_MODEL || 'gpt-oss:120b-cloud';
export const retryDate = attempts => new Date(Date.now() + Math.min(300000, 5000 * 2 ** Math.min(attempts, 6)));
export const conflict = (code = 'CONVERSATION_CHANGED') => Object.assign(new Error(code), { status: 409, code });
