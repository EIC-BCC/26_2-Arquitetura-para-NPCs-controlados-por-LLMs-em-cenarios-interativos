import { spawnSync } from 'node:child_process';
const result = spawnSync(process.execPath, ['--test', 'test/memory.integration.test.js'], {
  stdio: 'inherit', env: { ...process.env, MEMORY_INTEGRATION: '1' }
});
process.exitCode = result.status ?? 1;
