# Reproducing the Q-Currency Prototype

This guide defines the clean-environment workflow for validating the Q-Currency
protocol implementation, regenerating its local experimental artifacts, and
running the localhost dashboard.

## 1. Environment

The reference execution environment is recorded in
`outputs/metadata/environment.json`. The principal versions are Python 3.12,
Qiskit 2.5.1, Qiskit Aer 0.17.2, FastAPI 0.139.2, Node.js 22 or later, and
pnpm 11.

Create an isolated Python environment from the repository root:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -e ".[test]"
```

Install the JavaScript dependencies from their lockfiles:

```powershell
Set-Location dashboard
npm ci
Set-Location ..\hardhat
pnpm install --frozen-lockfile
Set-Location ..
```

## 2. Validation matrix

Run the Python protocol and API suite:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

Run the production dashboard build and dashboard source checks:

```powershell
Set-Location dashboard
npm test
Set-Location ..
```

Compile and test the Solidity settlement layer:

```powershell
Set-Location hardhat
pnpm run build
pnpm test
pnpm benchmark
Set-Location ..
```

The 38 Python and 17 Solidity tests cover immutable multi-block preparation,
blind one-byte routing, deferred choice, QPS-interface privacy, transcript and
recipient-label tampering, ordered token-specific eligibility, per-block
thresholds, certificate timing, replay resistance, future-effective revocation,
single redemption, the 256-recipient limit, and reserve conservation.

## 3. Local experiment regeneration

The authoritative local experiment configuration is
`configs/experiment.yaml`. It records the seed, calibration conditions, token
sizes, attack strategies, detection/loss conditions, thresholds, repetitions,
and performance settings.

Regenerate the local results:

```powershell
.\.venv\Scripts\python.exe -m qcurrency_experiments.run_all
```

The principal generated artifacts are:

| Artifact | Meaning |
| --- | --- |
| `outputs/raw/aer_calibration.json` | Aer-derived conditional outcome probabilities |
| `outputs/processed/size_attack_sweep.csv` | Token size and presentation-strategy results |
| `outputs/processed/recipient_scaling_sweep.csv` | Multi-recipient correctness and conflict summaries for every \(J,N\) pair |
| `outputs/processed/recipient_pair_sweep.csv` | Pairwise conflicts and recipient-label Hamming distances |
| `outputs/processed/recipient_resource_scaling.csv` | Preparation, transcript, and verification scaling |
| `outputs/processed/noise_loss_sweep.csv` | Noise and detection-loss conditions |
| `outputs/processed/threshold_tradeoff.csv` | Availability-security threshold sweep |
| `outputs/processed/direct_throughput.csv` | Direct local-verification measurements |
| `outputs/processed/api_latency.csv` | Local verification and controlled online-delay comparison |
| `outputs/metadata/environment.json` | Runtime, platform, package, and configuration metadata |
| `outputs/figures/` | Regenerated evaluation figures in PNG and PDF |

Run the targeted adjacent-label calculation and empirical check:

```powershell
.\.venv\Scripts\python.exe -m qcurrency_experiments.security_analysis
```

Run the declared reserve and preparation-capacity sensitivity analysis:

```powershell
.\.venv\Scripts\python.exe -m qcurrency_experiments.capacity_model
```

The latter writes `reserve_capacity_summary.json` and
`reserve_capacity_sensitivity.csv`. The file labels the workload, lock
duration, token value, reserve coverage, and annual funding rate as illustrative
inputs so that measured system results remain distinct from economic
sensitivity assumptions.

The committed outputs are the evidence used by the manuscript. Platform,
package, processor, and stochastic differences can change regenerated timing or
sample values. Such differences must be reported rather than silently replacing
the reference evidence.

## 4. Connected FastAPI-to-Hardhat run

Start the API from the repository root:

```powershell
.\.venv\Scripts\python.exe -m uvicorn qcurrency_experiments.server:app --host 127.0.0.1 --port 8765
```

Run the connected flow from another PowerShell window:

```powershell
Set-Location hardhat
pnpm e2e
```

The resulting record is written to
`outputs/processed/e2e_api_hardhat.json`. It prepares five possible recipients,
selects label 3 after preparation, binds the one-byte blind route to per-block
local verification and the Solidity certificate, rejects all four alternative
labels after redemption, and checks reserve conservation.

## 5. Complete local dashboard

With the API running, start the local Hardhat node in a second terminal:

```powershell
Set-Location hardhat
pnpm hardhat node
```

Start the dashboard in a third terminal:

```powershell
Set-Location dashboard
npm run dev
```

Open <http://localhost:3000>. The first action prepares all \(M\) blocks,
deploys the Solidity contract, deposits reserve, binds the ordered recipient
set, and activates the token. Recipient selection is enabled only after this
stage. The second action performs routing, local verification, EIP-712 signing,
Hardhat redemption, competing-label rejection checks, and the reserve-invariant
check. Hardhat is the deterministic contract-test environment. The Besu
experiment in the next section executes the same contract under QBFT consensus.

## 6. Besu QBFT experiment

Docker Desktop must be running. From the repository root, execute:

```powershell
.\besu\run-experiments.ps1
```

The default command generates and evaluates four- and seven-validator networks.
It allows up to 600 seconds for all Besu JVMs, peers, validators, and block
production to become ready before measurement; this startup allowance is not
included in the transaction-latency samples. The gate confirms block-height
advancement over a five-second observation window, accommodating both tested
validator topologies.
For each topology it runs the connected smoke workflow, 50 measured latency
repetitions after five warmups for every configured recipient count, ten
measured throughput repetitions after two warmups for batches of 1, 10, 25,
50, and 100 redemptions, and the QBFT quorum-loss/recovery sequence. The runner
removes the network between topologies and writes topology-specific JSON files
plus `outputs/processed/besu_experiment_manifest.json`.

The within-threshold fault step uses a bounded 180-second observation window.
This allowance covers proposer changes and increasing QBFT round timeouts on
the controlled single host; the evidence records the actual settlement
confirmation time separately.

The recovery sequence records the time to the first committed block after the
quorum-restoring validator restarts and the time until the transaction submitted
during the pause commits. The same signed transaction is rebroadcast only if it
is absent after block production resumes, and the resulting artifact states
whether rebroadcast occurred.

The Besu scripts supply explicit conservative gas limits for deployment and
every state-changing contract operation. The measured token path uses
1,000,000, 200,000, and 500,000 for preparation, activation, and redemption,
respectively. This removes RPC gas-estimation traffic from the measured path.
Actual gas use continues to be read from each committed receipt and reported
in the raw and summarized evidence.

Each submitting account uses one ethers `NonceManager`, and every topology
artifact records this policy. This preserves deterministic nonce progression
across sequential administration and lifecycle transactions.

The experiment is complete only when the manifest includes smoke, latency,
throughput, and fault artifacts for both validator counts. The saved metadata
must be used when reporting the machine, software, consensus, repetition, and
configuration scope. The manifest records SHA-256 hashes for every evidence
artifact and for the Besu, contract, runner, dependency-lock, and experiment
configuration sources that produced it. The runner then invokes
`qcurrency_experiments.besu_evidence`, which writes
`besu_evidence_summary.json` and three manuscript-oriented CSV files only after
the topology, repetition, reserve, fault, recovery, and hash checks pass. These
local multi-process measurements support controlled comparison of QBFT behavior;
physical multi-host and
wide-area performance remain separate deployment questions.

The [matched comparison](besu/matched/README.md) is a separate four-validator
experiment with a classical issuer-signed baseline. From the repository root,
`./besu/matched/verify-results.ps1` checks its archived CSV and summary without
restarting the network. This archive is separate from the topology matrix and
its SHA-256 manifest.

## 7. Optional IBM hardware evidence

Install the IBM extra only when hardware access is required:

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[test,ibm]"
```

Run the local rehearsal before any QPU submission:

```powershell
.\.venv\Scripts\python.exe -m qcurrency_experiments.ibm_rehearsal
```

The committed `outputs/processed/ibm_hardware.json` contains non-credential job
metadata, counts, and derived intervals from the completed six-circuit
spot-check. Re-execution requires a separately authorized IBM Quantum account
and can produce different counts because hardware availability and calibration
change over time.

## 8. Integrity and secret handling

The repository must not contain IBM API keys, Qiskit credential stores,
blockchain private keys, `.env` files, virtual environments, dependency
directories, or generated build caches. The repository-level `.gitignore`
excludes these classes of local artifacts.

Before publishing any revision, run:

```powershell
git status --short
git ls-files
```

Inspect the complete tracked-file list and repeat the Python, dashboard, and
Hardhat validation commands. Experimental claims should be changed only when the
corresponding configuration, implementation, raw evidence, processed artifact,
and manuscript statement remain mutually consistent.

## 9. Interpretation limits

The implementation demonstrates a logically separated two-stage protocol and
configurable recipient policy in local processes. It does not physically
validate spacelike separation, independent recipient infrastructure, QPS
hardware protection, bounded revocation-message delivery, wide-area routing
delay, production key custody, wide-area validator communication, or
financial-network scalability. The Besu experiment uses locally isolated
validator processes and therefore evaluates QBFT function and controlled
performance rather than production institutional latency. The empirical attack
sweeps and the attack-specific calculation do not instantiate protocol-level
unforgeability or privacy parameters.
