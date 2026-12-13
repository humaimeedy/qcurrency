# Q-Currency Research Prototype

This repository contains the reproducible prototype and evaluation package for
**Q-Currency: A Two-Level Assurance Architecture Integrating Quantum S-Tokens
with Blockchain Settlement**.

Q-Currency combines advance quantum S-token evidence with a reserve-backed,
permissioned settlement contract. An issuer locks reserve and prepares a
Q-token for an ordered set of possible recipients. The holder selects exactly
one recipient after preparation, that recipient verifies the evidence locally,
and the contract records one canonical redemption.

## Multi-recipient protocol

The implementation supports 2–256 possible recipients per token. The default is
two. For a policy containing \(J\) recipients, the token uses
\(M=\lceil\log_2 J\rceil\) independent QT1 blocks of \(N\) states each:

| Possible recipients \(J\) | Routing width \(M\) | Total states |
| ---: | ---: | ---: |
| 2 | 1 | \(N\) |
| 3 | 2 | \(2N\) |
| 5 | 3 | \(3N\) |
| 7 | 3 | \(3N\) |
| 256 | 8 | \(8N\) |

Labels 0–255 fit in one byte. The one-time Stage-II instruction is also encoded
as one byte, with only the lowest \(M\) bits active. Increasing \(J\) therefore
increases preparation, transcript storage, and selected-recipient verification
according to \(M\), while contract creation additionally records all \(J\)
label-to-address bindings.

The ordered recipient set is fixed before activation. Recipient selection
remains open until Stage II. The selected label and address are jointly bound
to the recipient-signed EIP-712 certificate. After one successful redemption,
the contract rejects every alternative label.

## Included components

| Path | Purpose |
| --- | --- |
| `src/qcurrency_experiments/` | QT1 model, Aer calibration, simulation, FastAPI service, statistics, plots, and benchmarks |
| `tests/` | Python protocol, API, privacy, routing, and tampering tests |
| `configs/experiment.yaml` | Authoritative random seed, recipient counts, token sizes, thresholds, and repetitions |
| `hardhat/` | Solidity contract, tests, gas benchmark, and API-to-contract run |
| `besu/` | Four- and seven-validator Besu QBFT evaluation and matched classical comparison |
| `dashboard/` | Local two-stage Next.js interface connected to FastAPI and Hardhat |
| `outputs/` | Saved calibration, processed results, metadata, and generated figures |
| `EXPERIMENTS.md` | Experiment definitions and metric boundaries |
| `REPRODUCIBILITY.md` | Clean-environment validation instructions |
| `PAPER_CODE_TRACEABILITY.md` | Manuscript-claim-to-artifact mapping |
| `DASHBOARD_USER_MANUAL.pdf` | Illustrated guide to the connected dashboard workflow |
| [Supplementary Results (V7.1 PDF)](QCurrencyV7_1_Results_Supplement.pdf) | Figures S1–S5, Tables S1–S3, and detailed validation results |
| [Supplementary Materials (V7.1 ZIP)](QCurrencyV7_1_Supplementary.zip) | Supplement source, Section VII evidence, and the archived matched Besu experiment |

## Scope

The prototype evaluates:

- immutable multi-block Stage-I preparation and one-time blind Stage-II routing;
- deferred choice among 2–256 token-specific recipients;
- per-block detection, minimum-check, and error thresholds;
- honest, Breidbart, and random presentation strategies;
- \(J=\{2,3,5,7\}\) across \(N=\{128,512,2048,8192\}\);
- local verification latency, throughput, preparation time, and transcript size;
- ordered label-to-address policy, replay protection, certificate timing,
  revocation-safe claiming, single redemption, and reserve conservation;
- exact attack-specific finite-size calculation and a targeted adjacent-label
  Monte Carlo check;
- local four- and seven-validator Besu QBFT latency, batched throughput, and
  quorum-loss/recovery behavior;
- matched recipient acceptance and settlement timing against an issuer-signed
  classical reservation on four Besu validators; and
- a limited shallow-circuit IBM Quantum spot-check.

The implementation is a research prototype. Hardhat provides deterministic
contract testing, while the controlled Docker experiment executes the same
settlement contract on local four- and seven-validator Besu QBFT networks.
Physical multi-site separation, production custody, wide-area quantum
communication, and financial-scale operation remain future validation work.

## Prerequisites and installation

The validated environment uses Python 3.12, Node.js 22 or later, npm, and pnpm
11. From the repository root:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -e ".[test]"

Set-Location dashboard
npm ci
Set-Location ..\hardhat
pnpm install --frozen-lockfile
Set-Location ..
```

On Linux or macOS, use `.venv/bin/python` in place of
`.\.venv\Scripts\python.exe`.

## Run the complete localhost prototype

Open three terminals in the repository.

1. Start FastAPI:

```powershell
.\.venv\Scripts\python.exe -m uvicorn qcurrency_experiments.server:app --host 127.0.0.1 --port 8765
```

2. Start the local Hardhat chain:

```powershell
Set-Location hardhat
pnpm hardhat node
```

3. Start the dashboard:

```powershell
Set-Location dashboard
npm run dev
```

Open <http://localhost:3000>. No sign-in is required.

For the complete user sequence and annotated interface screenshots, see the
[Q-Currency Dashboard User Manual](DASHBOARD_USER_MANUAL.pdf).

The dashboard first asks for a user-defined participant pool \(P\), with
\(3\leq P\leq257\). One participant is selected as the holder, and an ordered
set of \(2\leq J\leq\min(P-1,256)\) different participants is selected as the
eligible-recipient policy. “Prepare and lock Q-token” provisions the wallets,
binds the selected holder, fixes the quantum transcript, deploys the contract,
deposits reserve, records the ordered recipient policy, and activates the
token. A dedicated post-preparation panel then lists only those eligible
participants with their protocol labels. The interface enables “Route, verify,
and settle” after the holder makes an explicit post-preparation recipient
choice. The action executes the blind route,
per-block local verification, EIP-712 signature, canonical redemption,
reserve-invariant check, and rejection checks for the remaining \(J-1\) labels.
The live decision panel reports bit mismatches and QBER separately from
conflicting-acceptance events; a single presentation does not evaluate a
conflict event.

The live runner treats identity and wallet provisioning and reserve funding as
advance experimental setup. Each isolated run uses a fresh contract, a
1,000,000-unit issuer reserve, and one fixed 100,000-unit Q-Token. This reset
supports reproducibility across parameter choices. In a persistent contract,
successive token issuances draw from the same issuer balance, and
`createPreparingToken` proceeds only when the available reserve covers the
requested denomination.

The evidence section displays the saved results reported in the paper,
including the matched Besu comparison. Interactive runs use Hardhat and leave
these archived results unchanged.

## Validate the implementation

```powershell
.\.venv\Scripts\python.exe -m pytest -q

Set-Location dashboard
npm test
Set-Location ..\hardhat
pnpm run build
pnpm test
pnpm benchmark
Set-Location ..
```

The current suites contain 38 Python tests and 17 Solidity tests.

## Regenerate local experiments

```powershell
.\.venv\Scripts\python.exe -m qcurrency_experiments.run_all
```

This preserves the original two-recipient size, attack, noise, loss, threshold,
throughput, and API comparisons and adds the \(J=\{2,3,5,7\}\) security and
resource grid at every configured \(N\). Generated artifacts are written under
`outputs/`.

Run the pair-aware finite-size calculation and its 10,000-trial empirical check:

```powershell
.\.venv\Scripts\python.exe -m qcurrency_experiments.security_analysis
```

Run the declared reserve and quantum-preparation capacity sensitivity model:

```powershell
.\.venv\Scripts\python.exe -m qcurrency_experiments.capacity_model
```

## Run the Besu QBFT experiment

Start Docker Desktop, then run the complete four- and seven-validator matrix
from the repository root:

```powershell
.\besu\run-experiments.ps1
```

The script starts the FastAPI protocol service, generates each QBFT network,
checks live validator participation and block production, and executes the
smoke, latency, batched-throughput, and quorum-loss/recovery experiments. The
default matrix uses 50 measured latency repetitions plus 5 warmups for each
recipient count and 10 measured throughput repetitions plus 2 warmups for each
batch size. The fault test allows a bounded 180-second window for an
in-threshold settlement to accommodate QBFT proposer changes and increasing
round timeouts, while recording the actual confirmation time. Results and a
SHA-256 evidence manifest are written to
`outputs/processed/`. The manifest hashes both the evidence artifacts and the
Besu, contract, runner, dependency-lock, and experiment-configuration sources.
The runner then validates the complete evidence matrix, repetition counts,
reserve invariants, QBFT fault-threshold behavior, quorum-loss observation,
recovery of block production, commitment of the pending settlement, and every
recorded hash. If the RPC transaction pool no longer retains the paused
transaction after block production resumes, the runner rebroadcasts the
identical signed transaction and records that action explicitly. Each
submitting account uses a recorded ethers `NonceManager` policy for deterministic
sequential submission. The runner writes manuscript-ready latency,
throughput, and fault-tolerance summaries only after these checks pass.

### Matched Q-Currency and classical comparison

The [balanced Besu run](outputs/processed/besu_matched/matched-v6-balanced)
compares Q-Currency with a classical issuer-signed reservation under the same
four-validator QBFT configuration. Across 40 matched pairs per delay setting,
Q-Currency's local acceptance preceded its own settlement receipt by a median
of 0.824–0.854 s. Both paths provided acceptance before settlement and had
comparable median final settlement times in these settings. See the
[method and reproduction steps](besu/matched/README.md).

## Run the independent API-to-contract flow

Keep FastAPI running, then execute:

```powershell
Set-Location hardhat
pnpm e2e
```

The script prepares a five-recipient token, selects label 3 after preparation,
verifies it locally, redeems it on Hardhat, rejects labels 0, 1, 2, and 4, and
checks reserve conservation.

## Optional IBM Quantum experiment

All parameter sweeps run locally. IBM access is optional and limited to the
saved six-circuit primitive spot-check.

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[test,ibm]"
.\.venv\Scripts\python.exe -m qcurrency_experiments.ibm_rehearsal
.\.venv\Scripts\python.exe -m qcurrency_experiments.ibm_save_account
.\.venv\Scripts\python.exe -m qcurrency_experiments.ibm_hardware
```

Only run `ibm_hardware --execute` when new QPU use is explicitly intended. IBM
credentials remain in the user’s local Qiskit configuration and are excluded
from the repository.

## Evidence boundaries

- The holder, QPS, and recipient roles are logically separated in the local
  prototype; the dashboard and API do not claim physical separation.
- The QPS receives `(qid, routing_vector)` and enforces one route while remaining
  blind to the recipient label and holder selection secret.
- `N` is the number of quantum states in each QT1 block, not a user count.
- Zero observed conflicting-acceptance events are accompanied by Wilson
  confidence bounds and do not establish zero protocol attack probability.
- The IBM artifact validates shallow primitives rather than a complete
  multi-recipient token.
