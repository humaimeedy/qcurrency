import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const solc = process.env.QC_V6_SOLC;
if (!solc) throw new Error("Set QC_V6_SOLC to the Solidity 0.8.28 executable");
const version = execFileSync(solc, ["--version"], { encoding: "utf8" });
if (!version.includes("0.8.28+commit.7893614a")) {
  throw new Error("The classical comparator requires Solidity 0.8.28");
}
const source = "contracts/ClassicalReservation.sol";
const sources = {};
function addSource(name) {
  if (sources[name]) return;
  const file = name.startsWith("@") ? path.join("node_modules", name) : path.join("matched", name);
  const content = fs.readFileSync(file, "utf8");
  sources[name] = { content };
  for (const [, imported] of content.matchAll(/\bimport\s+[^;]*?["']([^"']+)["']\s*;/g)) {
    addSource(imported.startsWith(".") ? path.posix.normalize(path.posix.join(path.posix.dirname(name), imported)) : imported);
  }
}
addSource(source);
const output = JSON.parse(execFileSync(solc, [
  "--standard-json", "--no-import-callback",
], {
  encoding: "utf8",
  maxBuffer: 16 * 1024 * 1024,
  input: JSON.stringify({
    language: "Solidity",
    sources,
    settings: {
      viaIR: true,
      optimizer: { enabled: true, runs: 200 },
      outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
    },
  }),
}));
if (output.errors?.some((error) => error.severity === "error")) {
  throw new Error(output.errors.map((error) => error.formattedMessage).join("\n"));
}
const compiled = output.contracts[source].ClassicalReservation;
const target = path.resolve("matched/artifacts/ClassicalReservation.json");
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify({
  abi: compiled.abi, bytecode: "0x" + compiled.evm.bytecode.object,
}, null, 2));
console.log(target);
