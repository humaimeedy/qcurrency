# Paper-to-code traceability

| Manuscript claim or artifact | Reproducible source |
|---|---|
| BB84 and Breidbart circuit calibration | `src/qcurrency_experiments/aer_calibration.py`; `outputs/raw/aer_calibration.json` |
| Honest, random, and Breidbart presentations; immutable Stage-I transcript; blind one-time Stage-II route; preparation/routing/evidence domain separation | `src/qcurrency_experiments/qt1.py`; `tests/test_qt1.py` |
| Model parameter `n_min` and honest-shortfall derivation | `src/qcurrency_experiments/qt1.py`; `configs/experiment.yaml` |
| Token-size and conflicting-presentation table | `src/qcurrency_experiments/simulation.py`; `outputs/processed/size_attack_sweep.csv` |
| Configurable \(2\leq J\leq256\), \(M=\lceil\log_2J\rceil\), one-byte labels/routing, and per-block verification | `src/qcurrency_experiments/qt1.py`; `src/qcurrency_experiments/api.py`; `tests/test_qt1.py`; `tests/test_api.py` |
| Multi-recipient \(J=\{2,3,5,7\}\) security and pairwise conflict grid | `src/qcurrency_experiments/simulation.py`; `outputs/processed/recipient_scaling_sweep.csv`; `outputs/processed/recipient_pair_sweep.csv` |
| Targeted adjacent-label attack and exact attack-specific finite-size calculation | `src/qcurrency_experiments/security_analysis.py`; `src/qcurrency_experiments/statistics.py`; `outputs/processed/targeted_adjacent_attack.csv`; `outputs/processed/analytic_adjacent_conflict.csv`; `outputs/figures/targeted_adjacent_security.pdf` |
| Reserve-lock duration, average encumbrance, opportunity cost, and quantum-state preparation sensitivity | `src/qcurrency_experiments/capacity_model.py`; `configs/experiment.yaml`; `outputs/processed/reserve_capacity_summary.json`; `outputs/processed/reserve_capacity_sensitivity.csv`; `tests/test_capacity_model.py` |
| Noise and loss results | `outputs/processed/noise_loss_sweep.csv` |
| Threshold trade-off | `outputs/processed/threshold_tradeoff.csv` |
| Wilson confidence intervals | `src/qcurrency_experiments/statistics.py` |
| Direct throughput | `src/qcurrency_experiments/benchmark.py`; `outputs/processed/direct_throughput.csv` |
| Multi-recipient preparation, transcript, and selected-recipient verification scaling | `src/qcurrency_experiments/benchmark.py`; `outputs/processed/recipient_resource_scaling.csv` |
| Controlled API latency | `src/qcurrency_experiments/api.py`; `outputs/processed/api_latency.csv` |
| Policy-bound local verification; wallet/QPS logical view separation; QPS input restricted to `(qid, c)`; token-specific recipients; one-time routing; privacy-leak, endpoint, regeneration, and tamper rejection | `src/qcurrency_experiments/api.py`; `tests/test_api.py` |
| Ordered one-byte recipient labels, label/address-bound certificate, per-block evidence counts, reserve invariant, timing, notice, and canonical redemption | `hardhat/contracts/QCurrencySettlement.sol` |
| Five-recipient mapping and one-of-five settlement, replay, label substitution, model thresholds, timing, revocation, reserve, and 256-recipient-limit tests | `hardhat/test/QCurrencySettlement.ts` |
| Gas counts | `hardhat/scripts/benchmark.ts`; `outputs/processed/hardhat_benchmark.json` |
| Connected five-recipient FastAPI-to-Hardhat run and four competing-label rejections | `hardhat/scripts/e2e-api.ts`; `outputs/processed/e2e_api_hardhat.json` |
| Four- and seven-validator Besu QBFT latency, throughput, and quorum-loss/recovery evaluation | `besu/run-experiments.ps1`; `besu/docker-compose.yml`; `hardhat/scripts/besu-benchmark.ts`; `hardhat/scripts/besu-throughput.ts`; `hardhat/scripts/besu-fault.ts`; `src/qcurrency_experiments/besu_evidence.py`; `outputs/processed/besu_experiment_manifest.json` |
| Recipient-local acceptance before settlement, with comparable median final settlement in the matched Besu test | `hardhat/matched/matched-assurance.ts`; `hardhat/matched/issuer-authorization.ts`; `hardhat/matched/contracts/ClassicalReservation.sol`; `besu/matched/verify-results.ps1`; `outputs/processed/besu_matched/matched-v6-balanced/` |
| Live two-stage localhost interface with deferred recipient selection and Hardhat settlement | `dashboard/app/page.tsx`; `dashboard/app/api/settlement/route.ts` |
| Protocol, performance, multi-recipient security, and scaling figures | `src/qcurrency_experiments/plots.py`; `outputs/figures` |
| IBM rehearsal and completed hardware spot-check | `src/qcurrency_experiments/ibm_rehearsal.py`; `src/qcurrency_experiments/ibm_hardware.py`; `outputs/processed/ibm_hardware.json` |
