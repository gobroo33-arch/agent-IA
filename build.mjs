// Prépare dist/ : la page, et le serveur avec les instructions de l'agent intégrées.
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
cpSync("public", "dist", { recursive: true });
const instructions = JSON.stringify(readFileSync("prompt-agent.md", "utf8"));
const source = readFileSync("src/worker.js", "utf8");
if (!source.includes('"__INSTRUCTIONS__"')) throw new Error("Repère __INSTRUCTIONS__ introuvable");
writeFileSync("dist/_worker.js", source.replace('"__INSTRUCTIONS__"', () => instructions));
