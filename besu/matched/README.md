# Matched pre-settlement assurance on Besu

Q-Currency and a classical issuer-signed reservation run on the same
four-validator Besu 26.7.1 QBFT test network. Both lock 100,000 synthetic
reserve units, offer the same five eligible recipients, and defer recipient
choice until both reservations have committed. Q-Currency uses the FastAPI
prepare, present, route, and verify endpoints with the saved Aer calibration
and three 2,048-state blocks under moderate noise. The classical issuer signs
one authorization for the requested label. The selected recipient verifies
and signs acceptance in each path, and the corresponding contract settles
one redemption.

The comparison uses 40 measured pairs and four warmups at 0 and 50 ms of
added coordination round-trip delay. The added delay applies to both paths,
and the execution order is balanced within each setting. Both paths read
the committed claim and block time before signing. Q-Currency's preparation
service receives a masked routing vector; the classical issuer receives the
selected label. The comparison uses local development accounts, loopback
transport, and simulated quantum evidence.

The timer starts at presentation, after preparation and reservation.
Acceptance ends at recipient signing. Final settlement is measured at receipt
observation with 80-ms polling. These intervals exclude physical quantum state
distribution. The [archive](../../outputs/processed/besu_matched/matched-v6-balanced)
contains raw trials and summary statistics; the
[experiment specification](../../EXPERIMENTS.md#e13-matched-operational-assurance-and-settlement-on-besu)
lists the medians and their interpretation.

## Verify the archive

From the repository root in PowerShell 7:

```powershell
./besu/matched/verify-results.ps1
```

The verifier recomputes medians and p95s from the CSV, checks paired
recipients and execution order, and validates the saved transaction identifiers
and success flags. It does not need a running chain.

## Replicate the experiment

Use the [repository setup](../../README.md#prerequisites-and-installation),
Node.js 24, Docker Compose, and the native Solidity 0.8.28 compiler. Set
`QC_V6_SOLC` to the compiler's executable path.

1. From `hardhat/`, compile the contracts and start a fresh test network:

   ```powershell
   pnpm run build
   node matched/compile-classical.mjs
   docker pull hyperledger/besu:26.7.1
   node ../besu/matched/scripts/setup-network.mjs --validators 4
   docker compose -f ../besu/matched/docker-compose.yml up -d
   $env:BESU_RPC_URL = 'http://127.0.0.1:18545'
   $env:BESU_VALIDATORS = '4'
   node ../besu/matched/scripts/wait-ready.mjs
   ```

2. From the repository root in another terminal, start the FastAPI service:

   ```powershell
   ./.venv/Scripts/python.exe -m uvicorn qcurrency_experiments.server:app --host 127.0.0.1 --port 18766
   ```

3. From `hardhat/`, choose an unused run name and start the driver:

   ```powershell
   $env:QC_V6_RUN = 'replication'
   node matched/matched-assurance.ts
   ```

   Results go to `outputs/processed/besu_matched/replication/`. From the
   repository root, validate them with
   `./besu/matched/verify-results.ps1 -Run replication`.
   The original archive is preserved.
