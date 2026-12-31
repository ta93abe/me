#!/usr/bin/env node
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { checkProseRules } from "./lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const { ok, findings } = checkProseRules(root);

if (ok) {
	console.log("shift-left prose rules: ok");
	process.exit(0);
}

console.error("shift-left prose rules: failed");
for (const finding of findings) {
	console.error(`- ${finding}`);
}
process.exit(1);
