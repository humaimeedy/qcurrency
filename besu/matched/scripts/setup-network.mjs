import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../../../hardhat/package.json", import.meta.url));
const { HDNodeWallet, parseEther } = require("ethers");

const BESU_IMAGE = "hyperledger/besu:26.7.1";
const CHAIN_ID = 4_355_592;
const MNEMONIC = "test test test test test test test test test test test junk";

function numericArgument(name, fallback) {
  const position = process.argv.indexOf(name);
  if (position === -1) return fallback;
  const parsed = Number(process.argv[position + 1]);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} requires a positive integer`);
  }
  return parsed;
}

const validatorCount = numericArgument("--validators", 4);
const blockPeriodSeconds = numericArgument("--block-period", 1);
const requestTimeoutSeconds = numericArgument(
  "--request-timeout",
  Math.max(2, blockPeriodSeconds * 2),
);

if (validatorCount !== 4) {
  throw new Error("The matched comparison uses four validators");
}

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const besuDirectory = path.resolve(scriptDirectory, "..");
const runtimeDirectory = path.resolve(besuDirectory, "runtime");
if (path.dirname(runtimeDirectory) !== besuDirectory) {
  throw new Error("Runtime must be inside the matched Besu directory");
}
fs.mkdirSync(runtimeDirectory);

const accounts = Array.from({ length: 16 }, (_, index) => {
  const wallet = HDNodeWallet.fromPhrase(
    MNEMONIC,
    undefined,
    `m/44'/60'/0'/0/${index}`,
  );
  return { index, address: wallet.address };
});

const allocation = Object.fromEntries(
  accounts.map(({ address }) => [
    address.slice(2).toLowerCase(),
    { balance: `0x${parseEther("1000000").toString(16)}` },
  ]),
);

const generatorConfiguration = {
  genesis: {
    config: {
      chainId: CHAIN_ID,
      berlinBlock: 0,
      londonBlock: 0,
      shanghaiTime: 0,
      cancunTime: 0,
      zeroBaseFee: true,
      qbft: {
        blockperiodseconds: blockPeriodSeconds,
        epochlength: 30000,
        requesttimeoutseconds: requestTimeoutSeconds,
      },
    },
    nonce: "0x0",
    timestamp: "0x0",
    gasLimit: "0x1c9c380",
    difficulty: "0x1",
    mixHash: "0x63746963616c2062797a616e74696e65206661756c7420746f6c6572616e6365",
    coinbase: "0x0000000000000000000000000000000000000000",
    alloc: allocation,
  },
  blockchain: {
    nodes: {
      generate: true,
      count: validatorCount,
    },
  },
};

const configurationPath = path.join(runtimeDirectory, "qbftConfigFile.json");
fs.writeFileSync(configurationPath, JSON.stringify(generatorConfiguration, null, 2));

execFileSync(
  "docker",
  [
    "run",
    "--rm",
    "--entrypoint",
    "/opt/besu/bin/besu",
    "-v",
    `${runtimeDirectory}:/work`,
    BESU_IMAGE,
    "operator",
    "generate-blockchain-config",
    "--config-file=/work/qbftConfigFile.json",
    "--to=/work/generated",
    "--private-key-file-name=key",
  ],
  { stdio: "inherit" },
);

const generatedDirectory = path.join(runtimeDirectory, "generated");
const keyRoot = path.join(generatedDirectory, "keys");
const validatorDirectories = fs
  .readdirSync(keyRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

if (validatorDirectories.length !== validatorCount) {
  throw new Error(
    `Besu generated ${validatorDirectories.length} validator directories; expected ${validatorCount}`,
  );
}

const staticNodes = [];
const validatorAddresses = [];
for (let index = 0; index < validatorDirectories.length; index += 1) {
  const generatedNode = path.join(keyRoot, validatorDirectories[index]);
  const nodeDirectory = path.join(runtimeDirectory, `node${index + 1}`);
  fs.mkdirSync(nodeDirectory, { recursive: true });
  fs.copyFileSync(path.join(generatedNode, "key"), path.join(nodeDirectory, "key"));
  fs.copyFileSync(path.join(generatedNode, "key.pub"), path.join(nodeDirectory, "key.pub"));
  const publicKey = fs
    .readFileSync(path.join(generatedNode, "key.pub"), "utf8")
    .trim()
    .replace(/^0x/, "");
  staticNodes.push(`enode://${publicKey}@172.29.146.${11 + index}:30303`);
  validatorAddresses.push(validatorDirectories[index]);
}

fs.mkdirSync(path.join(runtimeDirectory, "rpcnode"), { recursive: true });
fs.copyFileSync(
  path.join(generatedDirectory, "genesis.json"),
  path.join(runtimeDirectory, "genesis.json"),
);
fs.writeFileSync(
  path.join(runtimeDirectory, "static-nodes.json"),
  JSON.stringify(staticNodes, null, 2),
);
fs.writeFileSync(
  path.join(runtimeDirectory, "experiment-config.json"),
  JSON.stringify(
    {
      besuImage: BESU_IMAGE,
      chainId: CHAIN_ID,
      validatorCount,
      blockPeriodSeconds,
      requestTimeoutSeconds,
      rpcUrl: "http://127.0.0.1:18545",
      accountMnemonic: "standard Hardhat development mnemonic",
      accountAddresses: accounts,
      validatorAddresses,
    },
    null,
    2,
  ),
);

console.log(
  JSON.stringify(
    {
      runtimeDirectory,
      besuImage: BESU_IMAGE,
      chainId: CHAIN_ID,
      validatorCount,
      blockPeriodSeconds,
      requestTimeoutSeconds,
    },
    null,
    2,
  ),
);
