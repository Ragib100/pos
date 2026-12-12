// Generates the API's TypeScript types from contracts/schema.yml with openapi-typescript (D-045)
// into contracts/schema.d.ts, which is committed next to the schema.
//   pnpm gen:api            write the file (run after the schema changes)
//   pnpm gen:api --check    fail if the committed file is out of date (part of pnpm typecheck)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

import openapiTS, { astToString } from "openapi-typescript";

const schema = fileURLToPath(new URL("../../contracts/schema.yml", import.meta.url));
const out = fileURLToPath(new URL("../../contracts/schema.d.ts", import.meta.url));

const header =
  "// Generated from contracts/schema.yml by frontend/scripts/gen-api.mjs (openapi-typescript).\n" +
  "// Do not edit by hand: run `pnpm gen:api` in frontend/ after the schema changes.\n\n";
const content = header + astToString(await openapiTS(pathToFileURL(schema)));

if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(out, "utf8").replace(/\r\n/g, "\n");
  } catch {
    // missing file: reported below
  }
  if (current !== content) {
    console.error(
      "contracts/schema.d.ts is out of date with contracts/schema.yml. Run: pnpm gen:api",
    );
    process.exit(1);
  }
  console.log("contracts/schema.d.ts is up to date.");
} else {
  writeFileSync(out, content);
  console.log("Wrote contracts/schema.d.ts");
}
