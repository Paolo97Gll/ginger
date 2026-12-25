// Stops the deploy when the offline map is missing or incomplete.
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

import { OUTPUT, PART_SIZE } from './config.mjs';

try {
  const { parts, rivers } = JSON.parse(await readFile(join(OUTPUT, 'manifest.json'), 'utf8'));
  for (const { file, size } of [...parts, rivers]) {
    if ((await stat(join(OUTPUT, file))).size !== size || size > PART_SIZE) throw new Error(`Wrong size: ${file}`);
  }
} catch (error) {
  console.error(`The offline map is not ready (${error.message}).\nRun "pnpm map" first (see the README).`);
  process.exit(1);
}
