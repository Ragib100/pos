// Starts the Prism mock API on port 4010 from contracts/schema.yml (D-045).
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const schema = fileURLToPath(new URL("../../contracts/schema.yml", import.meta.url));

const prism = spawn("prism", ["mock", schema, "--port", "4010", "--host", "127.0.0.1"], {
  stdio: "inherit",
  shell: process.platform === "win32",
});
prism.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => prism.kill(signal));
