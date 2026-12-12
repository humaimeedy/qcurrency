import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import {
  Contract, ContractFactory, HDNodeWallet, JsonRpcProvider,
  TypedDataEncoder, id, verifyTypedData,
} from "ethers";
import { IssuerAuthority, acceptanceTypes, authorizationTypes } from "./issuer-authorization.ts";

const seed = 4_355_592;
const J = 5, N = 2048, M = Math.ceil(Math.log2(J));
const claimValue = 100_000n;
const rtts = [0, 50];
const reps = Number(process.env.QC_V6_REPETITIONS ?? 40);
const warmups = Number(process.env.QC_V6_WARMUPS ?? 4);
const runName = process.env.QC_V6_RUN ?? "measured";
const apiUrl = "http://127.0.0.1:18766";
const rpcUrl = "http://127.0.0.1:18545";
const confirmationPollMs = 80;
const lifetimeSeconds = 3600;
const submissionWindow = 3600;
assert(Number.isInteger(reps) && reps >= 1 && reps <= 100);
assert(Number.isInteger(warmups) && warmups >= 0 && warmups <= 20);
assert(/^[a-z0-9-]+$/.test(runName));
const outputDirectory = path.resolve("..", "outputs", "processed", "besu_matched", runName);
fs.mkdirSync(path.dirname(outputDirectory), { recursive: true });
const load = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
const artifactQ = load("artifacts/contracts/QCurrencySettlement.sol/QCurrencySettlement.json");
const artifactC = load("matched/artifacts/ClassicalReservation.json");
const network = load("../besu/matched/runtime/experiment-config.json");
fs.mkdirSync(outputDirectory);

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const provider = new JsonRpcProvider(rpcUrl, undefined, { batchMaxCount: 1 });
const mnemonic = "test test test test test test test test test test test junk";
const wallets = Array.from({ length: 4 + J }, (_, i) =>
  HDNodeWallet.fromPhrase(mnemonic, undefined, `m/44'/60'/0'/0/${i}`).connect(provider),
);
const [admin, issuer, qps, holder, ...agents] = wallets;
const addresses = agents.map((agent) => agent.address);
const policyHash = id("qcurrency-v6:identical-ordered-five-recipient-policy");
const available = BigInt((reps + warmups) * rtts.length + 10) * claimValue;
const nextNonce = new Map<string, number>();
async function send(wallet: HDNodeWallet, transaction, gasLimit: bigint, value = 0n) {
  const nonce = nextNonce.get(wallet.address)
    ?? Number(await provider.send("eth_getTransactionCount", [wallet.address, "pending"]));
  const signed = await wallet.signTransaction({
    ...transaction, nonce, gasLimit, value, chainId: BigInt(network.chainId), type: 0, gasPrice: 0n,
  });
  const hash = await provider.send("eth_sendRawTransaction", [signed]);
  nextNonce.set(wallet.address, nonce + 1);
  return { hash };
}
const certificateTypes = {
  Certificate: [
    { name: "qid", type: "bytes32" },
    { name: "holder", type: "address" },
    { name: "recipientLabel", type: "uint8" },
    { name: "recipient", type: "address" },
    { name: "nonce", type: "uint256" },
    { name: "policyHash", type: "bytes32" },
    { name: "evidenceHash", type: "bytes32" },
    { name: "detectedCount", type: "uint32" },
    { name: "errorCount", type: "uint32" },
    { name: "checkCount", type: "uint32" },
    { name: "minimumBlockDetectedCount", type: "uint32" },
    { name: "minimumBlockCheckCount", type: "uint32" },
    { name: "maximumBlockErrorPpm", type: "uint32" },
    { name: "accepted", type: "bool" },
    { name: "presentedAt", type: "uint64" },
    { name: "validUntil", type: "uint64" },
  ],
};

async function request(url: string, body: object, expected = 200) {
  const response = await fetch(url, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
  });
  const data = await response.json();
  assert.equal(response.status, expected, `Request ${url}: ${JSON.stringify(data)}`);
  return data;
}
const quantum = (route: string, body: object, expected?: number) =>
  request(apiUrl + route, body, expected);

async function receipt(transaction) {
  const deadline = performance.now() + 45_000;
  while (performance.now() < deadline) {
    const result = await provider.send("eth_getTransactionReceipt", [transaction.hash]);
    if (result !== null) {
      assert.equal(result.status, "0x1", `Unexpected transaction failure: ${transaction.hash}`);
      return result;
    }
    await pause(confirmationPollMs);
  }
  throw new Error(`Timed out awaiting receipt ${transaction.hash}`);
}
async function blockTime() {
  for (let attempt = 0; attempt < 40; ++attempt) {
    const number = await provider.send("eth_blockNumber", []);
    const block = await provider.send("eth_getBlockByNumber", [number, false]);
    if (block !== null) return Number(block.timestamp);
    await pause(confirmationPollMs);
  }
  throw new Error("Latest committed block remained unavailable");
}
const observeCoordination = async (ms: number, action) => {
  if (ms > 0) await pause(ms / 2);
  const message = await action();
  if (ms > 0) await pause(ms / 2);
  return message;
};

function random(initial: number) {
  let state = initial >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
function quantile(values: number[], p: number) {
  const ordered = [...values].sort((a, b) => a - b);
  const index = (ordered.length - 1) * p;
  return ordered[Math.floor(index)] + (index % 1) * (ordered[Math.ceil(index)] - ordered[Math.floor(index)]);
}
const describe = (values: number[]) => ({ n: values.length, median: quantile(values, .5), p95: quantile(values, .95) });
function bootstrapMedian(values: number[], randomSeed: number) {
  const sample = random(randomSeed);
  const bootstrap = Array.from({ length: 10_000 }, () =>
    quantile(values.map(() => values[Math.floor(sample() * values.length)]), .5),
  );
  return [quantile(bootstrap, .025), quantile(bootstrap, .975)];
}

const client = await provider.send("web3_clientVersion", []);
assert.match(client, /besu\/v26\.7\.1\//);
const chain = await provider.getNetwork();
assert.equal(chain.chainId, BigInt(network.chainId));
const validatorCount = (await provider.send("qbft_getValidatorsByBlockNumber", ["latest"])).length;
assert.equal(validatorCount, 4);
assert.equal((await (await fetch(apiUrl + "/health", { signal: AbortSignal.timeout(10_000) })).json()).status, "ok");

async function deploy(artifact, args: unknown[] = []) {
  const factory = new ContractFactory(artifact.abi, artifact.bytecode);
  const transaction = await factory.getDeployTransaction(...args);
  const deployed = await receipt(await send(admin, transaction, 8_000_000n));
  return new Contract(deployed.contractAddress, artifact.abi, provider);
}
const s = await deploy(artifactQ);
const c = await deploy(artifactC, [issuer.address]);
const domainQ = { name: "QCurrencySettlement", version: "3", chainId: chain.chainId, verifyingContract: await s.getAddress() };
const domainC = { name: "ClassicalReservation", version: "1", chainId: chain.chainId, verifyingContract: await c.getAddress() };
const authority = new IssuerAuthority(issuer, domainC);
const issuerEndpoint = await authority.listen();
const authorize = (body: object, expected?: number) => request(issuerEndpoint.url + "/authorize", body, expected);
let nonce = 0;
let verificationChecks: Record<string, boolean> = {};
const rawRows: Record<string, string | number>[] = [];
const settleSender = admin;

try {
  for (const tx of [
    async () => send(admin, await s.grantRole.populateTransaction(id("ISSUER_ROLE"), issuer.address), 200_000n),
    async () => send(admin, await s.grantRole.populateTransaction(id("QPS_ROLE"), qps.address), 200_000n),
    async () => send(admin, await s.onboardRecipients.populateTransaction(addresses), 2_000_000n),
    async () => send(issuer, await s.depositReserve.populateTransaction(), 200_000n, available),
    async () => send(issuer, await c.depositReserve.populateTransaction(), 200_000n, available),
  ]) await receipt(await tx());

  const prng = random(seed);
  const balancedRtts = (count: number, measured: boolean) => {
    const firstOrder = rtts.map(() => prng() < .5);
    return Array.from({ length: count }, (_, trial) => {
      const conditions = rtts.map((rtt, index) => ({
        rtt, measured, quantumFirst: trial % 2 === 0 ? firstOrder[index] : !firstOrder[index],
      }));
      return prng() < .5 ? conditions : conditions.reverse();
    }).flat();
  };
  const schedule = [...balancedRtts(warmups, false), ...balancedRtts(reps, true)]
    .map((condition, index) => ({ ...condition, pair: index + 1 }));
  console.log(`Matched Besu comparison: ${validatorCount} validators, ${schedule.length} pairs including warmups`);

  for (let offset = 0; offset < schedule.length; offset += 12) {
    const group = schedule.slice(offset, offset + 12);
    const expiresAt = await blockTime() + lifetimeSeconds;
    const prepared = [] as Array<{
      entry: (typeof schedule)[number]; qid: string; cid: string; commitment: string;
      softwarePrepMs: number; submitCutoff: number; createGas: number; activateGas: number; reserveGas: number;
    }>;
    const lockTransactions = [];
    for (const entry of group) {
      const start = performance.now();
      const q = await quantum("/prepare", {
        token_size: N, detection_probability: .9, gamma_detection: .75, gamma_error: .08,
        minimum_check_count: 707, eligible_recipients: addresses.map((_, i) => i),
        profile: "moderate", mode: "honest", seed: seed + entry.pair,
      });
      const softwarePrepMs = performance.now() - start;
      assert.equal(q.recipient_count, J);
      assert.equal(q.total_quantum_states, M * N);
      const cid = id(`classical:${domainC.verifyingContract}:${entry.pair}`);
      const qLock = await send(issuer, await s.createPreparingToken.populateTransaction(
        q.token_id, holder.address, claimValue, expiresAt, submissionWindow, 30,
        N, 750_000, 707, 80_000, policyHash, q.preparation_commitment, addresses,
      ), 1_000_000n);
      const cLock = await send(issuer, await c.reserve.populateTransaction(
        cid, holder.address, claimValue, policyHash, expiresAt, submissionWindow, addresses,
      ), 1_000_000n);
      lockTransactions.push(qLock, cLock);
      prepared.push({
        entry, qid: q.token_id, cid, commitment: q.preparation_commitment, softwarePrepMs,
        submitCutoff: expiresAt + submissionWindow, createGas: 0, activateGas: 0, reserveGas: 0,
      });
    }
    const lockReceipts = await Promise.all(lockTransactions.map(receipt));
    const activateTransactions = [];
    for (const [index, item] of prepared.entries()) {
      item.createGas = Number(lockReceipts[2 * index].gasUsed);
      item.reserveGas = Number(lockReceipts[2 * index + 1].gasUsed);
      activateTransactions.push(await send(qps, await s.activateToken.populateTransaction(
        item.qid, item.commitment,
      ), 200_000n));
      authority.register({
        id: item.cid, holder: holder.address, value: claimValue.toString(), policyHash,
        eligible: addresses, presentationCutoff: expiresAt, validUntil: item.submitCutoff,
      });
    }
    const activateReceipts = await Promise.all(activateTransactions.map(receipt));
    for (const [index, item] of prepared.entries()) {
      item.activateGas = Number(activateReceipts[index].gasUsed);
      const { entry, qid, cid } = item;
      // This selection is performed only after both routes have a confirmed reservation.
      const chosen = Math.floor(prng() * J);
      const agent = agents[chosen];
      for (const mode of entry.quantumFirst ? ["qcurrency", "classical"] : ["classical", "qcurrency"]) {
        const start = performance.now();
        let decisionEvidenceMs: number, ledgerReadMs: number, recipientSigningMs: number;
        let coordinationMs: number, recipientVerificationMs: number, depositSettleArgs;
        if (mode === "qcurrency") {
          const presented = await quantum("/present", { token_id: qid, intended_recipient: chosen });
          const coordinationStart = performance.now();
          const routed = await observeCoordination(entry.rtt, () => quantum("/route", {
            token_id: qid, routing_vector: presented.routing_vector,
          }));
          coordinationMs = performance.now() - coordinationStart;
          const localStart = performance.now();
          const verified = await quantum("/verify/local", { presentation_id: presented.presentation_id, recipient: chosen });
          recipientVerificationMs = performance.now() - localStart;
          assert(verified.accepted && verified.recipient === chosen);
          assert.equal(verified.routing_commitment, routed.routing_commitment);
          decisionEvidenceMs = performance.now() - start;
          const readsStart = performance.now();
          const token = await s.tokens(qid);
          const presentedAt = await blockTime();
          assert.equal(Number(token.state), 2);
          assert.equal(token.holder, holder.address);
          assert.equal(token.value, claimValue);
          assert.equal(token.policyHash, policyHash);
          assert.equal(token.preparationCommitment, item.commitment);
          assert(presentedAt <= Number(token.presentationCutoff));
          ledgerReadMs = performance.now() - readsStart;
          const certificate = {
            qid, holder: holder.address, recipientLabel: chosen, recipient: agent.address,
            nonce: nonce++, policyHash, evidenceHash: verified.evidence_hash,
            detectedCount: verified.detected_count, errorCount: verified.error_count, checkCount: verified.check_count,
            minimumBlockDetectedCount: verified.minimum_block_detected_count,
            minimumBlockCheckCount: verified.minimum_block_check_count,
            maximumBlockErrorPpm: verified.maximum_block_error_ppm, accepted: true,
            presentedAt, validUntil: Number(token.submissionCutoff),
          };
          const signStart = performance.now();
          const signature = await agent.signTypedData(domainQ, certificateTypes, certificate);
          recipientSigningMs = performance.now() - signStart;
          depositSettleArgs = [certificate, signature] as const;
        } else {
          const coordinatedAt = performance.now();
          const { authorization, issuerSignature } = await observeCoordination(entry.rtt, () => authorize({
            id: cid, holder: holder.address, label: chosen,
          }));
          coordinationMs = performance.now() - coordinatedAt;
          const localStart = performance.now();
          assert.equal(verifyTypedData(domainC, authorizationTypes, authorization, issuerSignature), issuer.address);
          assert.equal(authorization.id, cid);
          assert.equal(authorization.holder, holder.address);
          assert.equal(authorization.label, chosen);
          assert.equal(authorization.recipient, agent.address);
          assert.equal(BigInt(authorization.value), claimValue);
          assert.equal(authorization.policyHash, policyHash);
          recipientVerificationMs = performance.now() - localStart;
          decisionEvidenceMs = performance.now() - start;
          const readsStart = performance.now();
          const claim = await c.claims(cid);
          const presentedAt = await blockTime();
          assert(claim.open);
          assert.equal(claim.holder, holder.address);
          assert.equal(claim.value, claimValue);
          assert.equal(claim.policyHash, policyHash);
          assert(presentedAt <= Number(claim.presentationCutoff));
          assert.equal(authorization.validUntil, Number(claim.submissionCutoff));
          ledgerReadMs = performance.now() - readsStart;
          const acceptance = { authorizationHash: TypedDataEncoder.hashStruct("Authorization", authorizationTypes, authorization), presentedAt };
          const signStart = performance.now();
          const signature = await agent.signTypedData(domainC, acceptanceTypes, acceptance);
          recipientSigningMs = performance.now() - signStart;
          depositSettleArgs = [authorization, issuerSignature, presentedAt, signature] as const;
        }
        const certificateMs = performance.now() - start;
        const contract = mode === "qcurrency" ? s : c;
        const method = contract.getFunction(mode === "qcurrency" ? "redeemWithCertificate" : "redeem");
        const transaction = await send(settleSender, await method.populateTransaction(...depositSettleArgs), 500_000n);
        const confirmed = await receipt(transaction);
        const totalMs = performance.now() - start;
        const events = confirmed.logs
          .filter((log) => log.address.toLowerCase() === String(contract.target).toLowerCase())
          .map((log) => contract.interface.parseLog(log));
        const redemption = events.find((event) => event?.name === (mode === "qcurrency" ? "TokenRedeemed" : "Redeemed"));
        assert(redemption && redemption.args[0] === (mode === "qcurrency" ? qid : cid));
        assert.equal(redemption.args.recipient, agent.address);
        rawRows.push({
          pair: entry.pair, rttMs: entry.rtt, mode, measured: Number(entry.measured),
          stageTwoOrder: entry.quantumFirst ? "quantum-first" : "classical-first", chosenLabel: chosen,
          preparationApiMs: mode === "qcurrency" ? item.softwarePrepMs : 0,
          reservationGas: mode === "qcurrency" ? item.createGas : item.reserveGas,
          activationGas: mode === "qcurrency" ? item.activateGas : 0,
          coordinationMs, recipientVerificationMs, decisionEvidenceMs, ledgerReadMs, recipientSigningMs,
          certificateMs, certificateToReceiptMs: totalMs - certificateMs, totalMs,
          redemptionGas: Number(confirmed.gasUsed), block: Number(confirmed.blockNumber),
          transactionHash: transaction.hash,
        });
        if (entry.pair === 1) {
          const alternate = (chosen + 1) % J;
          if (mode === "qcurrency") {
            await quantum("/present", { token_id: qid, intended_recipient: alternate }, 409);
            verificationChecks.quantumAlternateChoiceRejected = true;
          } else {
            await authorize({ id: cid, holder: holder.address, label: alternate }, 409);
            verificationChecks.classicalAlternateChoiceRejected = true;
          }
          await assert.rejects(method.staticCall(...depositSettleArgs), /not redeemable|claim closed/);
          verificationChecks[mode + "RepeatRedemptionRejected"] = true;
        }
      }
    }
    fs.writeFileSync(path.join(outputDirectory, "raw.json"), JSON.stringify(rawRows, null, 2));
    console.log(`${rawRows.length / 2}/${schedule.length} pairs complete`);
  }
  const reserve = {
    qcurrency: (await s.accountedReserve()) === available && (await s.totalReserve()) === available,
    classical: (await c.accountedReserve()) === available && (await c.totalReserve()) === available,
    noPendingReservations: (await s.totalEncumberedReserve()) === 0n && (await c.encumberedReserve()) === 0n,
  };
  for (const pass of Object.values(reserve)) assert(pass);
  for (const name of ["qcurrency", "classical"]) {
    const expected = addresses.map((_, label) =>
      claimValue * BigInt(rawRows.filter((row) => row.mode === name && row.chosenLabel === label).length));
    const contract = name === "qcurrency" ? s : c;
    for (const [index, address] of addresses.entries()) assert.equal(await contract.availableReserve(address), expected[index]);
    assert.equal(await contract.availableReserve(issuer.address), available - expected.reduce((a, b) => a + b, 0n));
  }
  verificationChecks.recipientBalancesMatchReceipts = true;
  const routeBoundary = {
    qcurrencyCoordinationRequestFields: ["token_id", "routing_vector"],
    classicalCoordinationRequestFields: ["id", "holder", "label"],
  };
  const groups = rtts.map((rttMs) => {
    const sample = rawRows.filter((row) => row.rttMs === rttMs && row.measured === 1);
    const q = sample.filter((row) => row.mode === "qcurrency");
    const c = sample.filter((row) => row.mode === "classical");
    assert.equal(q.length, reps);
    assert.equal(c.length, reps);
    const fields = [
      "coordinationMs", "recipientVerificationMs", "decisionEvidenceMs", "ledgerReadMs",
      "certificateMs", "certificateToReceiptMs", "totalMs", "reservationGas", "activationGas", "redemptionGas",
    ];
    return {
      rttMs, pairs: reps, quantumFirst: q.filter((row) => row.stageTwoOrder === "quantum-first").length,
      qcurrency: Object.fromEntries(fields.map((key) => [key, describe(q.map((row) => Number(row[key])))])),
      classical: Object.fromEntries(fields.map((key) => [key, describe(c.map((row) => Number(row[key])))])),
      pairedCertificateDifference: (() => {
        const delta = q.map((row, i) => {
          assert.equal(row.pair, c[i].pair);
          assert.equal(row.chosenLabel, c[i].chosenLabel);
          return Number(row.certificateMs) - Number(c[i].certificateMs);
        });
        return { medianMs: quantile(delta, .5), bootstrap95Ms: bootstrapMedian(delta, seed + rttMs) };
      })(),
    };
  });
  const summary = {
    completedAt: new Date().toISOString(), client, validatorCount, network,
    testbed: { os: os.platform(), release: os.release(), model: os.cpus()[0].model, logicalProcessors: os.cpus().length, node: process.version },
    seed, J, M, N, rtts, reps, warmups, claimValue: claimValue.toString(), confirmationPollMs,
    qcurrencyContract: domainQ.verifyingContract, classicalContract: domainC.verifyingContract,
    reserve, verificationChecks, routeBoundary, groups,
  };
  const fields = Object.keys(rawRows[0]);
  fs.writeFileSync(path.join(outputDirectory, "raw.csv"), [
    fields.join(","), ...rawRows.map((row) => fields.map((key) => row[key]).join(",")),
  ].join("\n") + "\n");
  fs.writeFileSync(path.join(outputDirectory, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify({ groups, reserve, verificationChecks }, null, 2));
} finally {
  issuerEndpoint.close();
  provider.destroy();
}
