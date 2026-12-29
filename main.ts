import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname, basename, resolve } from 'node:path';
import process from 'node:process';

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
for (const name of existsSync(INPUT) ? readdirSync(INPUT).sort() : []) {
  const path = resolve(join(INPUT, name));
  const a = readFileSync(path);
  for (let i in a) if ((a[i] | 32) - 97 >>> 0 < 26) a[i] ^= 32;
  writeFileSync(join(process.env.MAKEFUN_OUTPUT_DIR ?? '/output', name.slice(0, -2) + 'out'), a);
}
