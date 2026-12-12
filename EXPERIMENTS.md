# Experiment specification

## Common protocol parameters

The default recipient count is \(J=2\); the implementation accepts
\(2\leq J\leq256\). For each token, \(M=\lceil\log_2J\rceil\) independent QT1
blocks contain \(N\) states each. Each verification decision applies the
detection, minimum-check, and error thresholds to every block. The configured
sizes are \(N\in\{128,512,2048,8192\}\).

## E1: circuit calibration

Twelve single-qubit circuits cover both BB84 preparation bases, both bits, and
Z, X, or Breidbart measurement. Each circuit uses 20,000 shots under ideal,
moderate, and stressed Aer profiles.

## E2: two-recipient correctness and token size

The preserved baseline evaluates honest, Breidbart, and random strategies at
\(J=2\) for every configured \(N\). It uses 4,000 trials except at \(N=8192\),
which uses 1,500. The per-block `n_min` values are 33, 162, 707, and 2,951,
derived from a maximum honest check-set shortfall probability of 0.001.

## E3: multi-recipient security

The new grid evaluates \(J\in\{2,3,5,7\}\) at every configured \(N\) under
moderate noise and honest, Breidbart, and random strategies. Each immutable
Stage-I transcript is checked at all \(J\) labels. The outputs report:

- intended-recipient acceptance;
- wrong-label acceptance over all \(J-1\) alternatives;
- any wrong-label acceptance per trial;
- any conflicting trial in which at least two labels accept;
- every recipient-pair conflict rate, including label Hamming distance; and
- Wilson 95% intervals for intended and conflicting acceptance.

Zero observed conflicting-acceptance events retain a positive finite-sample
upper endpoint and do not instantiate a protocol-level unforgeability
parameter.

## E4: noise, loss, and threshold sensitivity

The preserved experiment reports honest error under three Aer profiles, abort
behavior as detection probability changes, and the robustness-security
trade-off for error thresholds from 0 to 0.20.

## E5: local performance and resource scaling

The original direct-verification benchmark uses 1,000 repetitions per \(N\) at
\(J=2\). The multi-recipient benchmark adds 100 repetitions for every
\((J,N)\) pair and reports:

- total prepared states \(MN\);
- one-byte routing-instruction size;
- measured holder transcript bytes;
- preparation median and p95 time; and
- selected-recipient verification median, p95, and throughput.

These are local software measurements. They exclude physical quantum
distribution, persistence, signing, and wide-area communication.

## E6: controlled local-versus-online API comparison

FastAPI is exercised through an in-process ASGI transport. Stage I fixes the
transcript. Stage II sends the one-byte blind routing vector to the QPS, which
accepts one instruction. The timed local endpoint begins after routing and has
no injected remote delay. The comparator executes the same decision after a
controlled 0, 10, 25, 50, or 100 ms round trip. This isolates post-routing local
verification rather than end-to-end settlement latency.

## E7: Solidity lifecycle and security tests

Seventeen Hardhat tests cover reserve conservation, activation, replay,
five-recipient label mapping, one-of-five settlement, label/address
substitution, per-block evidence thresholds, token-specific eligibility,
recipient signature binding, signed presentation time, expiry, future-effective
revocation, delayed release, and the 256-recipient policy limit.

The gas benchmark executes \(J=\{2,3,5,7\}\) at \(N=2048\). Contract execution
uses a local Hardhat chain; gas is reported separately from monetary fees.

## E8: connected FastAPI-to-Hardhat run

The independent end-to-end script prepares \(J=5\), \(M=3\), and \(N=2048\);
selects label 3 only after preparation; submits the blind routing vector; applies
per-block local verification; signs the label/address-bound EIP-712 certificate;
redeems once on Hardhat; checks that labels 0, 1, 2, and 4 fail; and verifies the
reserve invariant.

The dashboard executes the same component chain in two visible stages against a
persistent localhost Hardhat node. Preparation leaves the recipient unselected;
the second stage becomes available only after an explicit post-preparation
choice. Its single-presentation panel reports bit mismatches and QBER, while
conflicting-acceptance events remain a separate multi-presentation experiment.

## E9: targeted adjacent-label finite-size analysis

The pair-aware analysis selects two eligible recipient labels at Hamming
distance one. The holder uses Breidbart-basis evidence in the differing QT1
block and matched random-basis evidence in every common block. For the
calibrated moderate-noise profile, the analysis computes the complete
attack-specific dual-acceptance probability by summing the binomial detection,
check-set, and mismatch distributions over their full support. Independent
10,000-trial Monte Carlo conditions at
\(N\in\{64,96,128,192,256,512\}\) check the calculation for
\(J\in\{2,3,5,7\}\). The calculation characterizes this stated strategy under
the independent calibrated model; the protocol-level theorem retains the QT1
unforgeability premise.

## E10: reserve and preparation-capacity sensitivity

The executable capacity model uses Little's law to relate transaction rate,
reserve-lock duration, and average encumbered reserve. It also derives the
required quantum-state preparation rate from \(M N\) states per Q-Token. The
declared example uses 1,000 fixed-denomination transfers over eight hours,
\(J=5\), \(N=2048\), a two-hour lock duration, a 100,000-unit token value,
unit reserve coverage, and a 5\% annual funding rate. Lock-duration sensitivity
is reported at 0.25, 1, 2, 4, and 8 hours. These inputs are transparent
illustrative assumptions rather than observed demand or market cost.

## E11: Besu QBFT settlement evaluation

The same Solidity settlement contract is executed on local Docker networks
using Hyperledger Besu 26.7.1 and QBFT. Separate four- and seven-validator
topologies use a one-second block period, two-second request timeout, an RPC
node, fixed 30,000,000 block gas limit, and zero minimum gas price. The matrix
contains:

- a connected smoke run for contract deployment, reserve deposit, token
  activation, FastAPI evidence preparation, recipient-local verification,
  EIP-712 certification, redemption, alternative-label rejection, and reserve
  conservation;
- 50 measured settlement-latency repetitions after five warmups for each
  \(J\in\{2,3,5,7\}\);
- ten measured throughput repetitions after two warmups for submitted batches
  of 1, 10, 25, 50, and 100 independent redemptions; and
- QBFT availability tests with \(f=\lfloor(n-1)/3\rfloor\) validators
  unavailable, progression paused with \(f+1\) unavailable, and settlement
  recovery after one validator restarts. In-threshold commitment uses a bounded
  180-second observation window that accommodates proposer changes and QBFT's
  increasing round timeouts while preserving the measured confirmation time.
  Recovery timing distinguishes the
  first committed block after quorum restoration from commitment of the
  transaction submitted during the pause. The identical signed transaction is
  rebroadcast only when the RPC transaction pool requires it, and the evidence
  records whether this policy was exercised.

The Besu scripts use explicit conservative gas limits for deployment and each
state-changing contract operation. The measured token path uses 1,000,000 for
preparation, 200,000 for activation, and 500,000 for certificate-based
redemption. This removes RPC gas-estimation requests from the measured path
while preserving receipt-level gas-use measurements for every completed
transaction.

Each submitting account uses an ethers `NonceManager`, preserving an explicit
sequential nonce stream when the RPC node's latest-state view follows a newly
committed transaction by a short interval. Every topology artifact records this
submission policy.

The runner records validator count, block configuration, software and host
metadata, transaction receipts, block intervals, latency distributions,
throughput, quorum-loss observations, recovery, and reserve invariants. A
SHA-256 manifest binds the processed artifacts to the exact Besu, contract,
runner, dependency-lock, and experiment-configuration files used. The post-run
validator verifies the complete topology matrix, repetition totals, reserve
conservation, fault-threshold progression, below-quorum pause, block-production
recovery, pending-settlement commitment, and
the manifest hashes before producing compact manuscript tables. The
experiment evaluates a controlled single-host multi-process deployment; wider
deployment validation covers physical multi-host and institutional conditions.

## E12: optional IBM hardware spot-check

Six circuits with 1,024 shots each compare deterministic matched-basis
measurements and Breidbart distributions. The saved completed job ran on
`ibm_marrakesh`: the four matched-basis circuits produced 4,080 correct outcomes
in 4,096 shots (99.609%), and the two Breidbart circuits produced 1,724 expected
outcomes in 2,048 shots (84.180%). Saved job metrics report four QPU charge
seconds. This primitive check is separate from the local multi-recipient grid.

## E13: matched operational assurance and settlement on Besu

Q-Currency and a classical issuer-signed reservation use the same local
four-validator QBFT network, pre-funded 100,000-unit claims, and five eligible
recipients. Both select the same recipient within each pair after preparation
and sign recipient acceptance before submitting one redemption. The test uses
40 measured pairs and four warmup pairs at each of two added coordination
round trips (0 and 50 ms), with balanced execution order. Timing starts at
presentation; final settlement is observed at receipt. Both paths read the
committed claim and block time before signing. Q-Currency routes a masked
vector to the QPS; the classical path discloses the selected label to its
issuer service.

| Added round trip | Q-Currency acceptance | Classical acceptance | Q-Currency final settlement | Classical final settlement | Q-Currency acceptance to receipt |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0 ms | 125.1 ms | 117.0 ms | 0.982 s | 1.015 s | 0.854 s |
| 50 ms | 206.0 ms | 193.1 ms | 1.048 s | 1.005 s | 0.824 s |

All entries are medians; the last column is computed from the per-trial
intervals, not by subtracting the medians. The lead is relative to Q-Currency's
own receipt, not the classical certificate. Both paths preserved reserves
and enforced single redemption. See the [runner](besu/matched/README.md) and
[archived rows and summary](outputs/processed/besu_matched/matched-v6-balanced)
for conditions, p95s, and recorded checks.
