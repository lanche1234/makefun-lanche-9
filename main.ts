// Rockline: Last Stone hand-in program (Node 22+ standard library only).
// Copies game/ and screenshots/ from beside this file into the output directory and builds dossier.json.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repositoryRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDirectory = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const dossierCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

export function assembleRocklineOutput(destination: string): void {
  mkdirSync(destination, { recursive: true });
  cpSync(join(repositoryRoot, 'game'), join(destination, 'game'), { recursive: true, force: true });

  const targetShots = join(destination, 'screenshots');
  mkdirSync(targetShots, { recursive: true });
  const sourceShots = join(repositoryRoot, 'screenshots');
  if (existsSync(sourceShots)) cpSync(sourceShots, targetShots, { recursive: true, force: true });

  const dossierBytes = buildDossier(destination, dossierCaps);
  writeFileSync(join(destination, 'dossier.json'), dossierBytes);
}

try {
  assembleRocklineOutput(outputDirectory);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: Rockline output ${outputDirectory} refused by buildDossier: ${err.message}`);
  process.exitCode = 1;
}
