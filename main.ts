// Fog Harbor Lighthouse entrypoint for the make.fun maze bounty.
//
// The playable game is plain static files under game/ (open game/index.html in
// desktop Chrome, straight from disk, no server and no network). This program
// is only the packaging step the grader runs: it stages game/ and
// screenshots/ into the output folder and asks the kit library to write the
// dossier describing them. Node 22 standard library only; vendor/ holds the
// kit copy, used exactly as shipped.
//
// Output folder: $MAKEFUN_OUTPUT_DIR when set (local runs), else /output.
// The copy is byte-for-byte deterministic: two runs stage identical trees.
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError } from "./vendor/makefun-game.ts";
import type { DossierCaps } from "./vendor/makefun-game.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// Intake limits the scorer enforces: at most four screenshots of 256 KiB
// each, dossier text up to 160 KiB, and generous caps on the game tree.
const caps: DossierCaps = {
  text_max_bytes: 160 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function stageTree(name: string): void {
  const from = join(repoRoot, name);
  if (!existsSync(from)) return;
  cpSync(from, join(outputDir, name), { recursive: true });
}

mkdirSync(outputDir, { recursive: true });
stageTree("game");
mkdirSync(join(outputDir, "screenshots"), { recursive: true });
stageTree("screenshots");

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, "dossier.json"), dossier);
  console.log(`fog-harbor-lighthouse: staged game/, screenshots/ and dossier.json in ${outputDir}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: dossier refused: ${err.message}`);
  process.exitCode = 1;
}
