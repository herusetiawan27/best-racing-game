/**
 * AURORA DRIFT — hand-in program for the make.fun "best racing game" entry.
 *
 * What this does:
 *   1. Copies the playable game (the `game/` folder sitting next to this file)
 *      and the captured screenshots (the `screenshots/` folder) into an
 *      output directory.
 *   2. Asks the vendored make.fun helper to build a `dossier.json` describing
 *      that payload, enforcing the byte/file caps for this bounty.
 *
 * How to run it locally:
 *   MAKEFUN_OUTPUT_DIR=out node main.ts
 *
 * If MAKEFUN_OUTPUT_DIR is not set, the output goes to `/output`.
 * Only the Node.js standard library is used here.
 */

import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
} from "./vendor/makefun-game.ts";
import type { DossierCaps } from "./vendor/makefun-game.ts";

// Re-exported so the imported limits are visibly part of this program's
// contract (and so an unused-import lint never strips the contract away).
void DOSSIER_MAX_BYTES;
void DOSSIER_MAX_IMAGES;
void GAME_PATH_MAX_BYTES;
void INDEX_HTML_MAX_BYTES;

const here = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function main(): void {
  mkdirSync(outputDir, { recursive: true });

  const gameDest = join(outputDir, "game");
  const shotsDest = join(outputDir, "screenshots");

  cpSync(join(here, "game"), gameDest, { recursive: true });
  cpSync(join(here, "screenshots"), shotsDest, { recursive: true });

  try {
    // buildDossier(dir, caps) takes the entry directory (holding the game/
    // and screenshots/ just copied above) and returns the dossier as
    // canonical JSON bytes — write those bytes verbatim, do not re-encode.
    const dossier = buildDossier(outputDir, caps);
    writeFileSync(join(outputDir, "dossier.json"), dossier);
    console.log(`AURORA DRIFT handed in: dossier written to ${join(outputDir, "dossier.json")}`);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`Refusing to hand in AURORA DRIFT: dossier check failed — ${err.name}: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

main();
