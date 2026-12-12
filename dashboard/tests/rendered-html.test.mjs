import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("contains the complete localhost protocol runner", async () => {
  const [page, layout, packageJson, settlementRoute] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../app/api/settlement/route.ts", import.meta.url), "utf8"),
  ]);

  assert.match(page, /Q-Currency/);
  assert.match(page, /http:\/\/127\.0\.0\.1:8765/);
  assert.match(page, /\/prepare/);
  assert.match(page, /\/present/);
  assert.match(page, /\/route/);
  assert.match(page, /\/verify\/local/);
  assert.match(page, /Candidate participant wallets in this experiment \(P\)/);
  assert.match(page, /Eligible recipients for this Q-Token/);
  assert.match(page, /Transfer initiator \/ holder/);
  assert.match(page, /Choose a holder account…/);
  assert.match(page, /useState<number \| null>\(null\)/);
  assert.match(page, /participant_count: participantCount/);
  assert.match(page, /holder_index: selectedHolderIndex/);
  assert.match(page, /recipient_indices: selectedRecipientParticipants/);
  assert.match(page, /User-defined pool P/);
  assert.match(page, /2 ≤ J ≤ min\(P−1, 256\)/);
  assert.match(page, /Choose a holder to prepare/);
  assert.match(page, /Select at least two recipients/);
  assert.match(page, /Select all remaining/);
  assert.match(page, /Clear selection/);
  assert.match(page, /Prepare and lock Q-token/);
  assert.match(page, /Route, verify, and settle/);
  assert.match(page, /useState<number \| null>\(null\)/);
  assert.match(page, /Post-preparation recipient selection/);
  assert.match(page, /Select one eligible recipient node/);
  assert.match(page, /Choose a recipient node…/);
  assert.match(page, /binding\.participant_index \+ 1/);
  assert.match(page, /Choose a recipient to continue/);
  assert.match(page, /selectedRecipient === null/);
  assert.match(page, /Bit mismatches/);
  assert.match(page, /Aggregate mismatch rate/);
  assert.match(page, /Worst-block QBER/);
  assert.match(page, /Conflict events/);
  assert.match(page, /Not evaluated—single presentation/);
  assert.match(page, /Pre-established experimental state/);
  assert.match(page, /Reserve sender \/ issuer/);
  assert.match(page, /Fresh contract per run/);
  assert.match(page, /Experimental session boundary/);
  assert.match(page, /two\s+issuances leave 800,000 available/);
  assert.match(page, /contract stops token creation/);
  assert.match(page, /insufficient reserve/);
  assert.match(page, /Stored manuscript evidence/);
  assert.match(page, /Experimental results reported in the paper/);
  assert.match(page, /do not overwrite this stored evidence/);
  assert.doesNotMatch(page, /setRecipient\(0\)/);
  assert.match(page, /participantCount.*5/);
  assert.match(page, /256/);
  assert.match(page, /multi_recipient_security\.png/);
  assert.match(page, /multi_recipient_scaling\.png/);
  assert.match(page, /Matched Besu comparison \(archived\)/);
  assert.match(page, /presentation\. Acceptance/);
  assert.match(page, /\/api\/settlement/);
  assert.match(page, /ibm_marrakesh/);
  assert.match(settlementRoute, /http:\/\/127\.0\.0\.1:8545/);
  assert.match(settlementRoute, /action: "prepare"/);
  assert.match(settlementRoute, /MAX_PARTICIPANTS = MAX_RECIPIENTS \+ 1/);
  assert.match(settlementRoute, /participant_count/);
  assert.match(settlementRoute, /holder_index/);
  assert.match(settlementRoute, /recipient_indices/);
  assert.match(settlementRoute, /recipientParticipantIndices\.includes\(holderIndex\)/);
  assert.match(settlementRoute, /action: "redeem"/);
  assert.match(settlementRoute, /allAlternativesRejected/);
  assert.match(settlementRoute, /issuer_address/);
  assert.match(settlementRoute, /holder_address/);
  assert.match(settlementRoute, /issuer_available_reserve/);
  assert.match(settlementRoute, /issuer_encumbered_reserve/);
  assert.match(settlementRoute, /QCurrencySettlement\.json/);
  assert.match(layout, /Q-Currency Protocol Observatory/);
  assert.match(layout, /\/og\.png/);
  assert.match(packageJson, /"qcurrency-protocol-observatory"/);
  assert.match(packageJson, /"ethers"/);
  assert.match(packageJson, /"dev": "next dev"/);
  assert.doesNotMatch(
    packageJson,
    /vinext|wrangler|cloudflare|drizzle|react-loading-skeleton/i,
  );
});

test("renders verification and settlement medians from the archived experiments", { timeout: 30_000 }, async (t) => {
  const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
  const next = spawn(process.execPath, [
    "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "0",
  ], {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    windowsHide: true,
  });
  t.after(() => next.kill());
  const url = await new Promise((resolve, reject) => {
    let log = "";
    const readyTimeout = setTimeout(() => reject(new Error(log || "No Next.js startup output")), 20_000);
    t.after(() => clearTimeout(readyTimeout));
    next.stdout.on("data", (chunk) => {
      log += chunk;
      const address = log.match(/Local:\s+(http:\/\/127\.0\.0\.1:\d+)/)?.[1];
      if (address && /Ready in/.test(log)) {
        clearTimeout(readyTimeout);
        resolve(address);
      }
    });
    next.stderr.on("data", (chunk) => { log += chunk; });
    next.once("error", reject);
    next.once("exit", (code) => reject(new Error(`Next.js exited (${code}): ${log}`)));
  });
  const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  assert.equal(response.status, 200);
  const [html, direct, api, matched] = await Promise.all([
    response.text(),
    read("../../outputs/processed/direct_throughput.csv"),
    read("../../outputs/processed/api_latency.csv"),
    read("../../outputs/processed/besu_matched/matched-v6-balanced/summary.json"),
  ]);
  function median(csv, path, recipients, states) {
    const [header, ...rows] = csv.trim().split(/\r?\n/).map((line) => line.split(","));
    const index = (name) => header.indexOf(name);
    const row = rows.find((row) => row[index("path")] === path &&
      Number(row[index("recipient_count")]) === recipients &&
      Number(row[index("token_size")]) === states);
    assert.ok(row);
    return Number(row[index("median_ms")]).toFixed(3);
  }
  for (const value of [
    median(direct, "direct_local_verification", 2, 2048),
    median(api, "local_qcurrency_api", 2, 2048),
  ]) {
    assert.ok(html.includes(`<strong>${value} ms</strong>`));
  }
  const seconds = (value) => (value / 1000).toFixed(3);
  for (const { rttMs, qcurrency, classical } of JSON.parse(matched).groups) {
    const cells = [
      rttMs,
      qcurrency.certificateMs.median.toFixed(1),
      classical.certificateMs.median.toFixed(1),
      seconds(qcurrency.totalMs.median),
      seconds(classical.totalMs.median),
      seconds(qcurrency.certificateToReceiptMs.median),
    ];
    assert.ok(html.includes(`<tr>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`));
  }
});

test("retains the research figures and excludes hosting scaffolding", async () => {
  await access(new URL("../public/og.png", import.meta.url));
  for (const figure of [
    "protocol_evaluation.png",
    "system_performance.png",
    "multi_recipient_security.png",
    "multi_recipient_scaling.png",
  ]) {
    const [dashboard, archived] = await Promise.all([
      readFile(new URL(`../public/${figure}`, import.meta.url)),
      readFile(new URL(`../../outputs/figures/${figure}`, import.meta.url)),
    ]);
    assert.deepEqual(dashboard, archived, `${figure} differs from the archived figure`);
  }
  await assert.rejects(access(new URL("../.openai/hosting.json", import.meta.url)));
  await assert.rejects(access(new URL("../vite.config.ts", import.meta.url)));
  await assert.rejects(access(new URL("../worker/index.ts", import.meta.url)));
  await assert.rejects(access(new URL("../db/index.ts", import.meta.url)));
  await assert.rejects(access(new URL("../drizzle.config.ts", import.meta.url)));
  await assert.rejects(
    access(new URL("../examples/d1/app/api/notes/route.ts", import.meta.url)),
  );
});
