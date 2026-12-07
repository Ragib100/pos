// Starts the Prism mock API on port 4010 (D-045) from contracts/schema.yml, or from the
// frontend's stand-in schema while the real contract has no operations yet.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const contract = fileURLToPath(new URL("../../contracts/schema.yml", import.meta.url));
const standIn = fileURLToPath(new URL("../mock/bootstrap-schema.yml", import.meta.url));

const hasOperations = !/^paths:\s*\{\s*\}\s*$/m.test(readFileSync(contract, "utf8"));
const schema = hasOperations ? contract : standIn;
console.log(
  `Prism mock: serving ${hasOperations ? "contracts/schema.yml" : "mock/bootstrap-schema.yml (stand-in)"}`,
);

const prism = spawn("prism", ["mock", schema, "--port", "4010", "--host", "127.0.0.1"], {
  stdio: "inherit",
  shell: process.platform === "win32",
});
prism.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => prism.kill(signal));
