const rpcUrl = process.env.BESU_RPC_URL ?? "http://127.0.0.1:18545";
const expectedValidators = Number(process.env.BESU_VALIDATORS ?? 4);
const readinessTimeoutMs = Number(process.env.BESU_READINESS_TIMEOUT_MS ?? 600_000);
if (!Number.isFinite(readinessTimeoutMs) || readinessTimeoutMs < 30_000) {
  throw new Error("BESU_READINESS_TIMEOUT_MS must be at least 30000 milliseconds");
}
const deadline = Date.now() + readinessTimeoutMs;

async function rpc(method, params = []) {
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = await response.json();
  if (payload.error) throw new Error(payload.error.message);
  return payload.result;
}

let latestError;
while (Date.now() < deadline) {
  try {
    const [version, peers, validators, firstBlock] = await Promise.all([
      rpc("web3_clientVersion"),
      rpc("net_peerCount"),
      rpc("qbft_getValidatorsByBlockNumber", ["latest"]),
      rpc("eth_blockNumber"),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    const secondBlock = await rpc("eth_blockNumber");
    const peerCount = Number.parseInt(peers, 16);
    if (
      validators.length === expectedValidators &&
      peerCount >= expectedValidators - 1 &&
      Number.parseInt(secondBlock, 16) > Number.parseInt(firstBlock, 16)
    ) {
      console.log(
        JSON.stringify(
          {
            ready: true,
            version,
            peerCount,
            validatorCount: validators.length,
            blockNumber: Number.parseInt(secondBlock, 16),
          },
          null,
          2,
        ),
      );
      process.exit(0);
    }
  } catch (error) {
    latestError = error;
  }
  await new Promise((resolve) => setTimeout(resolve, 2_000));
}

throw new Error(
  `Besu network was not ready within ${readinessTimeoutMs} milliseconds: ${latestError ?? "unknown state"}`,
);
