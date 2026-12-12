"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import matchedBesu from "../../outputs/processed/besu_matched/matched-v6-balanced/summary.json";

const seconds = (ms: number) => (ms / 1000).toFixed(3);

type ApiStatus = "checking" | "online" | "offline";

type VerificationResult = {
  recipient: number;
  recipient_count: number;
  route_width: number;
  token_size: number;
  total_quantum_states: number;
  detected_count: number;
  check_count: number;
  minimum_check_count: number;
  error_count: number;
  error_rate: number;
  minimum_block_detected_count: number;
  minimum_block_check_count: number;
  maximum_block_error_rate: number;
  maximum_block_error_ppm: number;
  block_error_rates: number[];
  detection_pass: boolean;
  check_set_pass: boolean;
  accepted: boolean;
  verification_microseconds: number;
  evidence_hash: string;
};

type PreparedRun = {
  token_id: string;
  preparation_commitment: string;
  token_size: number;
  recipient_count: number;
  route_width: number;
  total_quantum_states: number;
  gamma_detection: number;
  gamma_error: number;
  minimum_check_count: number;
  eligible_recipients: number[];
};

type RecipientBinding = {
  label: number;
  participant_index: number;
  address: string;
};

type SettlementResult = {
  execution_environment: string;
  chain_id: string;
  contract_address: string;
  participant_count: number;
  issuer_address: string;
  holder_index: number;
  holder_address: string;
  selected_recipient: number;
  selected_recipient_participant_index: number;
  selected_recipient_address: string;
  recipient_bindings: RecipientBinding[];
  recipient_count: number;
  rejected_alternative_labels: number[];
  all_alternatives_rejected: boolean;
  final_state: number;
  final_state_name: string;
  total_reserve: string;
  accounted_reserve: string;
  reserve_invariant_holds: boolean;
  selected_recipient_balance: string;
  issuer_available_reserve: string;
  issuer_encumbered_reserve: string;
  token_value: string;
  transaction_hashes: Record<string, string>;
  gas: Record<string, string>;
};

type PreparedSettlement = {
  session_id: string;
  execution_environment: string;
  chain_id: string;
  contract_address: string;
  state: number;
  state_name: string;
  recipient_count: number;
  route_width: number;
  token_size_per_block: number;
  total_quantum_states: number;
  participant_count: number;
  reserve_locked: string;
  total_reserve: string;
  issuer_address: string;
  holder_index: number;
  holder_address: string;
  recipient_bindings: RecipientBinding[];
  issuer_available_reserve: string;
  issuer_encumbered_reserve: string;
  transaction_hashes: Record<string, string>;
  gas: Record<string, string>;
};

type LiveRun = {
  tokenId: string;
  preparationCommitment: string;
  routingVector: number;
  routingCommitment: string;
  presentationId: string;
  evidenceHash: string;
  verification: VerificationResult;
  settlement: SettlementResult | null;
};

type EventRow = {
  label: string;
  detail: string;
  state: "complete" | "active" | "waiting" | "rejected";
};

const API_BASE = "http://127.0.0.1:8765";
const DEFAULT_MINIMUM_CHECK_COUNTS: Record<number, number> = {
  128: 33,
  512: 162,
  2048: 707,
  8192: 2951,
};

const verifiedRun = {
  recipientCount: 5,
  routeWidth: 3,
  totalStates: 6144,
  selectedRecipientLabel: 3,
  rejectedAlternativeCount: 4,
  detectedCount: 5576,
  minimumBlockDetectedCount: 1846,
  checkCount: 2797,
  minimumCheckCount: 707,
  minimumBlockCheckCount: 889,
  errorCount: 51,
  errorRate: 0.018233821952091527,
  maximumBlockErrorRate: 0.024261603375527425,
  createGas: 546654,
  activateGas: 41212,
  redeemGas: 113489,
  totalReserve: 1000000,
  tokenValue: 100000,
  ibmBackend: "ibm_marrakesh",
  ibmShots: 6144,
  ibmQpuSeconds: 4,
  ibmMatchedCorrectRate: 0.99609375,
  ibmBreidbartCorrectRate: 0.841796875,
};

const workflow = [
  {
    number: "01",
    title: "Reserve locked",
    detail: "Issuer collateral is recorded on the permissioned ledger.",
  },
  {
    number: "02",
    title: "Q-token prepared",
    detail: "M independent BB84 blocks and one preparation commitment are generated.",
  },
  {
    number: "03",
    title: "One-time route selected",
    detail: "After preparation, the wallet derives one blind routing byte; the QPS records it once.",
  },
  {
    number: "04",
    title: "Local presentation",
    detail: "The stored measurement evidence is presented to the selected recipient.",
  },
  {
    number: "05",
    title: "Evidence verified",
    detail: "The recipient checks detection and error thresholds locally.",
  },
  {
    number: "06",
    title: "Certificate signed",
    detail: "Accepted evidence is bound to an EIP-712 certificate.",
  },
  {
    number: "07",
    title: "Ledger redeemed",
    detail: "The contract transfers the reserved value exactly once.",
  },
];

function shortHash(value?: string) {
  if (!value) return "—";
  if (value.length < 22) return value;
  return `${value.slice(0, 12)}…${value.slice(-8)}`;
}

function percent(value: number, digits = 2) {
  return `${(value * 100).toFixed(digits)}%`;
}

export default function Home() {
  const [apiStatus, setApiStatus] = useState<ApiStatus>("checking");
  const [running, setRunning] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [preparedRun, setPreparedRun] = useState<PreparedRun | null>(null);
  const [preparedSettlement, setPreparedSettlement] =
    useState<PreparedSettlement | null>(null);
  const [run, setRun] = useState<LiveRun | null>(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState("honest");
  const [profile, setProfile] = useState("moderate");
  const [tokenSize, setTokenSize] = useState(2048);
  const [detection, setDetection] = useState(0.9);
  const [participantCount, setParticipantCount] = useState(5);
  const [recipient, setRecipient] = useState<number | null>(null);
  const [holderIndex, setHolderIndex] = useState<number | null>(null);
  const [recipientParticipantIndices, setRecipientParticipantIndices] =
    useState<number[]>([]);
  const recipientCount = recipientParticipantIndices.length;
  const [gammaDetection, setGammaDetection] = useState(0.75);
  const [gammaError, setGammaError] = useState(0.08);
  const [minimumCheckCount, setMinimumCheckCount] = useState(707);

  const checkApi = useCallback(async () => {
    setApiStatus("checking");
    try {
      const response = await fetch(`${API_BASE}/health`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error("API did not return a healthy status.");
      setApiStatus("online");
      return true;
    } catch {
      setApiStatus("offline");
      return false;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/health`, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("API did not return a healthy status.");
        if (!cancelled) setApiStatus("online");
      })
      .catch(() => {
        if (!cancelled) setApiStatus("offline");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const events = useMemo<EventRow[]>(() => {
    const preparedRecipientBinding =
      recipient === null
        ? undefined
        : preparedSettlement?.recipient_bindings.find(
            (binding) => binding.label === recipient,
          );
    const runRecipientBinding = preparedSettlement?.recipient_bindings.find(
      (binding) => binding.label === run?.verification.recipient,
    );
    if (!run) {
      return workflow.map((item, index) => ({
        label: item.title,
        detail:
          running && activeStep === index
            ? "Executing now"
            : preparedRun && index === 0
              ? `${Number(preparedSettlement?.reserve_locked ?? 0).toLocaleString()} units encumbered on local Hardhat`
              : preparedRun && index === 1
                ? `Participant ${(preparedSettlement?.holder_index ?? 0) + 1} is the holder; ${preparedRun.recipient_count} recipients; M=${preparedRun.route_width}; ${preparedRun.total_quantum_states.toLocaleString()} total states`
                : preparedRun && index === 2
                  ? recipient === null
                    ? "Choose one eligible recipient node; preparation is already fixed"
                    : `Participant ${(preparedRecipientBinding?.participant_index ?? recipient) + 1} (protocol label 0x${recipient
                        .toString(16)
                        .padStart(2, "0")}) selected after preparation`
                  : "Waiting for a live run",
        state:
          running && activeStep === index
            ? "active"
            : preparedRun && index <= 1
              ? "complete"
              : "waiting",
      }));
    }
    const accepted = run.verification.accepted;
    return [
      {
        label: "Reserve locked",
        detail: run.settlement
          ? `${Number(run.settlement.token_value).toLocaleString()} units settled; reserve invariant holds`
          : "Reserve remains encumbered because local evidence was rejected",
        state: "complete",
      },
      {
        label: "Q-token prepared",
        detail: `P=${preparedSettlement?.participant_count ?? "—"}; holder Participant ${(preparedSettlement?.holder_index ?? 0) + 1}; J=${run.verification.recipient_count}; M=${run.verification.route_width}; ${run.verification.total_quantum_states.toLocaleString()} states`,
        state: "complete",
      },
      {
        label: "One-time route selected",
        detail: `Participant ${(runRecipientBinding?.participant_index ?? run.verification.recipient) + 1} (protocol label 0x${run.verification.recipient
          .toString(16)
          .padStart(2, "0")}); commitment ${shortHash(run.routingCommitment)}`,
        state: "complete",
      },
      {
        label: "Local presentation",
        detail: shortHash(run.presentationId),
        state: "complete",
      },
      {
        label: "Evidence verified",
        detail: accepted
          ? `${percent(run.verification.error_rate)} QBER — accepted`
          : `${percent(run.verification.error_rate)} QBER — rejected`,
        state: accepted ? "complete" : "rejected",
      },
      {
        label: "Certificate signed",
        detail: run.settlement
          ? `Recipient label ${run.verification.recipient} signed the live EIP-712 certificate`
          : "Not issued for rejected evidence",
        state: run.settlement ? "complete" : "waiting",
      },
      {
        label: "Ledger redeemed",
        detail: run.settlement
          ? `${run.settlement.final_state_name}; ${run.settlement.rejected_alternative_labels.length} alternative recipient claim(s) rejected`
          : "No state transition",
        state: run.settlement ? "complete" : "waiting",
      },
    ];
  }, [run, running, activeStep, preparedRun, preparedSettlement, recipient]);

  async function prepareToken() {
    const selectedHolderIndex = holderIndex;
    const selectedRecipientParticipants = [...recipientParticipantIndices].sort(
      (left, right) => left - right,
    );
    if (selectedHolderIndex === null) {
      setError("Select one transfer initiator before preparation.");
      return;
    }
    if (selectedRecipientParticipants.length < 2) {
      setError("Select at least two eligible recipients before preparation.");
      return;
    }
    setRunning(true);
    setPreparedRun(null);
    setPreparedSettlement(null);
    setRun(null);
    setError("");
    setActiveStep(0);

    try {
      const healthy = apiStatus === "online" || (await checkApi());
      if (!healthy) {
        throw new Error(
          "The local experiment service is offline. Start FastAPI, then check the connection again.",
        );
      }

      setActiveStep(1);
      const prepareResponse = await fetch(`${API_BASE}/prepare`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token_size: tokenSize,
          detection_probability: detection,
          gamma_detection: gammaDetection,
          gamma_error: gammaError,
          minimum_check_count: minimumCheckCount,
          eligible_recipients: Array.from(
            { length: recipientCount },
            (_, label) => label,
          ),
          profile,
          mode,
          seed: 4355592,
        }),
      });
      if (!prepareResponse.ok) {
        throw new Error(`Preparation failed (${prepareResponse.status}).`);
      }
      const prepared: PreparedRun = await prepareResponse.json();

      setActiveStep(0);
      const settlementResponse = await fetch("/api/settlement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "prepare",
          participant_count: participantCount,
          holder_index: selectedHolderIndex,
          recipient_indices: selectedRecipientParticipants,
          prepared,
        }),
      });
      if (!settlementResponse.ok) {
        const body = await settlementResponse.json().catch(() => ({}));
        throw new Error(
          body.error ?? `Hardhat token creation failed (${settlementResponse.status}).`,
        );
      }
      const settlement: PreparedSettlement = await settlementResponse.json();
      setPreparedRun(prepared);
      setPreparedSettlement(settlement);
      setRecipient(null);
      setActiveStep(2);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The Q-token could not be prepared.",
      );
    } finally {
      setRunning(false);
    }
  }

  async function completeProtocol() {
    const selectedRecipient = recipient;
    if (!preparedRun || !preparedSettlement || selectedRecipient === null) {
      return;
    }
    setRunning(true);
    setRun(null);
    setError("");
    try {
      setActiveStep(2);
      const presentResponse = await fetch(`${API_BASE}/present`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token_id: preparedRun.token_id,
          intended_recipient: selectedRecipient,
        }),
      });
      if (!presentResponse.ok) {
        throw new Error(`Presentation failed (${presentResponse.status}).`);
      }
      const presented = await presentResponse.json();

      const routeResponse = await fetch(`${API_BASE}/route`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token_id: preparedRun.token_id,
          routing_vector: presented.routing_vector,
        }),
      });
      if (!routeResponse.ok) {
        throw new Error(`Blind routing failed (${routeResponse.status}).`);
      }
      const routed = await routeResponse.json();

      setActiveStep(4);
      const verifyResponse = await fetch(`${API_BASE}/verify/local`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          presentation_id: presented.presentation_id,
          recipient: selectedRecipient,
        }),
      });
      if (!verifyResponse.ok) {
        throw new Error(`Verification failed (${verifyResponse.status}).`);
      }
      const verification: VerificationResult = await verifyResponse.json();

      let settlement: SettlementResult | null = null;
      if (verification.accepted) {
        setActiveStep(5);
        const settlementResponse = await fetch("/api/settlement", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "redeem",
            session_id: preparedSettlement.session_id,
            selected_recipient: selectedRecipient,
            verification,
          }),
        });
        if (!settlementResponse.ok) {
          const body = await settlementResponse.json().catch(() => ({}));
          throw new Error(
            body.error ?? `Canonical settlement failed (${settlementResponse.status}).`,
          );
        }
        settlement = await settlementResponse.json();
      }
      setActiveStep(verification.accepted ? 6 : 4);
      setRun({
        tokenId: preparedRun.token_id,
        preparationCommitment: preparedRun.preparation_commitment,
        routingVector: presented.routing_vector,
        routingCommitment: routed.routing_commitment,
        presentationId: presented.presentation_id,
        evidenceHash: verification.evidence_hash,
        verification,
        settlement,
      });
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The live run could not be completed.",
      );
    } finally {
      setRunning(false);
    }
  }

  function resetProtocol() {
    setPreparedRun(null);
    setPreparedSettlement(null);
    setRun(null);
    setError("");
    setActiveStep(0);
    setRecipient(null);
    setHolderIndex(null);
    setRecipientParticipantIndices([]);
  }

  return (
    <main>
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Q-Currency dashboard home">
          <span className="brand-mark" aria-hidden="true">
            Q
          </span>
          <span>
            <strong>Q-Currency</strong>
            <small>Protocol observatory</small>
          </span>
        </a>
        <nav aria-label="Dashboard sections">
          <a href="#protocol">Protocol</a>
          <a href="#runner">Live runner</a>
          <a href="#evidence">Evidence</a>
        </nav>
        <div className={`api-pill ${apiStatus}`}>
          <span aria-hidden="true" />
          {apiStatus === "online"
            ? "Local API online"
            : apiStatus === "offline"
              ? "Local API offline"
              : "Checking API"}
        </div>
      </header>

      <section className="hero" id="top">
        <div className="hero-copy">
          <p className="eyebrow">Reserve-backed quantum payment prototype</p>
          <h1>
            One token.
            <br />
            <em>Two layers of proof.</em>
          </h1>
          <p className="hero-lede">
            Q-Currency combines recipient-local quantum evidence for the transfer
            moment with a permissioned ledger for reserve conservation, policy,
            and final redemption.
          </p>
          <div className="hero-actions">
            <a className="primary-button" href="#runner">
              Run the protocol
              <span aria-hidden="true">→</span>
            </a>
            <a className="text-link" href="#evidence">
              Inspect verified evidence
            </a>
          </div>
          <div className="truth-row">
            <span>Aer calibrated</span>
            <span>FastAPI connected</span>
            <span>Hardhat verified</span>
            <span>IBM QPU complete</span>
          </div>
        </div>

        <div className="hero-visual" aria-label="Q-Currency system overview">
          <div className="visual-orbit orbit-one" />
          <div className="visual-orbit orbit-two" />
          <div className="visual-core">
            <span className="core-kicker">Q-token</span>
            <strong>2048</strong>
            <small>prepared quantum states</small>
          </div>
          <div className="orbit-card card-reserve">
            <span>Reserve</span>
            <strong>1,000,000</strong>
            <small>invariant holds</small>
          </div>
          <div className="orbit-card card-local">
            <span>Local check</span>
            <strong>1.87%</strong>
            <small>verified QBER</small>
          </div>
          <div className="orbit-card card-ledger">
            <span>Ledger state</span>
            <strong>REDEEMED</strong>
            <small>one canonical outcome</small>
          </div>
        </div>
      </section>

      <section className="protocol-section" id="protocol">
        <div className="section-heading">
          <div>
            <p className="eyebrow">System lifecycle</p>
            <h2>From locked reserve to final redemption</h2>
          </div>
          <p>
            The quantum layer does not replace blockchain consensus. It adds
            locally verifiable, recipient-specific transfer evidence before the
            ledger records the final outcome.
          </p>
        </div>

        <div className="workflow-grid">
          {workflow.map((item, index) => (
            <article className="workflow-card" key={item.number}>
              <div className="workflow-topline">
                <span>{item.number}</span>
                {index < workflow.length - 1 && <i aria-hidden="true">→</i>}
              </div>
              <h3>{item.title}</h3>
              <p>{item.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="runner-section" id="runner">
        <div className="runner-intro">
          <p className="eyebrow">Interactive experiment</p>
          <h2>Run one real QT1 simulation</h2>
          <p>
            The browser connects the local FastAPI quantum workflow to a live
            Solidity deployment on the local Hardhat node. Token identifiers,
            evidence, signatures, transactions, and rejection results come from
            the executable prototype rather than from interface fixtures.
          </p>
        </div>

        <div className="experiment-scope">
          <div>
            <span>Pre-established experimental state</span>
            <p>
              Wallet identities and reserve funding are advance setup
              activities. The runner provisions a user-defined participant
              pool, from which one holder and a separate recipient set are
              selected before quantum preparation.
            </p>
          </div>
          <dl>
            <div>
              <dt>Reserve provider</dt>
              <dd>Issuer account</dd>
            </div>
            <div>
              <dt>Participant pool</dt>
              <dd>User-defined pool P</dd>
            </div>
            <div>
              <dt>Initial reserve</dt>
              <dd>1,000,000 units</dd>
            </div>
            <div>
              <dt>Q-Token value</dt>
              <dd>100,000 units</dd>
            </div>
            <div>
              <dt>Recipient policy</dt>
              <dd>2 ≤ J ≤ min(P−1, 256)</dd>
            </div>
            <div>
              <dt>Session model</dt>
              <dd>Fresh contract per run</dd>
            </div>
          </dl>
          <p>
            The issuer funds the claim. The selected holder receives and
            measures the prepared states, retains the evidence, and later
            selects one recipient from the separate J-recipient policy.
          </p>
        </div>

        <div className="runner-grid">
          <form
            className="control-panel"
            onSubmit={(event) => {
              event.preventDefault();
              if (preparedRun) {
                void completeProtocol();
              } else {
                void prepareToken();
              }
            }}
          >
            <div className="panel-heading">
              <span className="panel-index">A</span>
              <div>
                <h3>Protocol controls</h3>
                <p>Reproducible seed: 4,355,592</p>
              </div>
            </div>

            <div className="field-grid">
              <label>
                Candidate participant wallets in this experiment (P)
                <input
                  type="number"
                  min="3"
                  max="257"
                  step="1"
                  value={participantCount}
                  disabled={Boolean(preparedRun) || running}
                  onChange={(e) => {
                    const count = Math.max(
                      3,
                      Math.min(257, Number(e.target.value)),
                    );
                    setParticipantCount(count);
                    setHolderIndex(null);
                    setRecipientParticipantIndices([]);
                    setRecipient(null);
                  }}
                />
              </label>

              <label>
                Transfer initiator / holder (selected before preparation)
                <select
                  value={holderIndex ?? ""}
                  disabled={Boolean(preparedRun) || running}
                  onChange={(e) => {
                    const selected =
                      e.target.value === "" ? null : Number(e.target.value);
                    setHolderIndex(selected);
                    setRecipientParticipantIndices((current) =>
                      selected === null
                        ? []
                        : current.filter(
                            (participantIndex) =>
                              participantIndex !== selected,
                          ),
                    );
                  }}
                >
                  <option value="" disabled>
                    Choose a holder account…
                  </option>
                  {Array.from(
                    { length: participantCount },
                    (_, participantIndex) => (
                    <option
                      value={participantIndex}
                      key={participantIndex}
                    >
                      Participant {participantIndex + 1}
                    </option>
                    ),
                  )}
                </select>
              </label>

              <label>
                Presentation strategy
                <select
                  value={mode}
                  disabled={Boolean(preparedRun) || running}
                  onChange={(e) => setMode(e.target.value)}
                >
                  <option value="honest">Honest holder</option>
                  <option value="breidbart">Breidbart attack</option>
                  <option value="random">Random evidence</option>
                </select>
              </label>

              <label>
                Aer profile
                <select
                  value={profile}
                  disabled={Boolean(preparedRun) || running}
                  onChange={(e) => setProfile(e.target.value)}
                >
                  <option value="ideal">Ideal</option>
                  <option value="moderate">Moderate noise</option>
                  <option value="stressed">Stressed noise</option>
                </select>
              </label>

              <label>
                Token size
                <select
                  value={tokenSize}
                  disabled={Boolean(preparedRun) || running}
                  onChange={(e) => {
                    const size = Number(e.target.value);
                    setTokenSize(size);
                    setMinimumCheckCount(DEFAULT_MINIMUM_CHECK_COUNTS[size]);
                  }}
                >
                  <option value={128}>128 states</option>
                  <option value={512}>512 states</option>
                  <option value={2048}>2,048 states</option>
                  <option value={8192}>8,192 states</option>
                </select>
              </label>

            </div>

            {holderIndex !== null && !preparedRun && (
              <div className="participant-recipient-panel">
                <div>
                  <span>Eligible recipients for this Q-Token</span>
                  <strong>
                    J={recipientCount} selected; choose 2–
                    {Math.min(participantCount - 1, 256)}
                  </strong>
                </div>
                <p>
                  Select an ordered token-specific set from the participants
                  other than Participant {holderIndex + 1}, the holder.
                </p>
                <div className="participant-actions">
                  <button
                    type="button"
                    onClick={() =>
                      setRecipientParticipantIndices(
                        Array.from(
                          { length: participantCount },
                          (_, participantIndex) => participantIndex,
                        ).filter(
                          (participantIndex) =>
                            participantIndex !== holderIndex,
                        ),
                      )
                    }
                  >
                    Select all remaining
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecipientParticipantIndices([])}
                  >
                    Clear selection
                  </button>
                </div>
                <div className="participant-checklist">
                  {Array.from(
                    { length: participantCount },
                    (_, participantIndex) =>
                      participantIndex === holderIndex ? null : (
                        <label key={participantIndex}>
                          <input
                            type="checkbox"
                            checked={recipientParticipantIndices.includes(
                              participantIndex,
                            )}
                            disabled={running}
                            onChange={(e) =>
                              setRecipientParticipantIndices((current) =>
                                e.target.checked
                                  ? [...current, participantIndex].sort(
                                      (left, right) => left - right,
                                    )
                                  : current.filter(
                                      (candidate) =>
                                        candidate !== participantIndex,
                                    ),
                              )
                            }
                          />
                          <span>Participant {participantIndex + 1}</span>
                        </label>
                      ),
                  )}
                </div>
              </div>
            )}

            <p>
              {preparedRun
                ? `Preparation is bound to Participant ${preparedSettlement ? preparedSettlement.holder_index + 1 : holderIndex !== null ? holderIndex + 1 : "—"} as holder and fixed for J=${preparedRun.recipient_count}, M=${preparedRun.route_width}, and ${preparedRun.total_quantum_states.toLocaleString()} total quantum states.`
                : `Choose a participant pool, one holder, and at least two recipients before preparation. The post-preparation choice is limited to that fixed recipient set.`}
            </p>

            <label className="range-field">
              <span>
                Detection probability
                <strong>{percent(detection, 0)}</strong>
              </span>
              <input
                type="range"
                min="0.25"
                max="1"
                step="0.05"
                value={detection}
                disabled={Boolean(preparedRun) || running}
                onChange={(e) => setDetection(Number(e.target.value))}
              />
            </label>

            <div className="threshold-grid">
              <label>
                Detection threshold
                <input
                  type="number"
                  min="0"
                  max="1"
                  step="0.01"
                  value={gammaDetection}
                  disabled={Boolean(preparedRun) || running}
                  onChange={(e) => setGammaDetection(Number(e.target.value))}
                />
              </label>
              <label>
                Error threshold
                <input
                  type="number"
                  min="0"
                  max="1"
                  step="0.01"
                  value={gammaError}
                  disabled={Boolean(preparedRun) || running}
                  onChange={(e) => setGammaError(Number(e.target.value))}
                />
              </label>
              <label>
                Minimum check set
                <input
                  type="number"
                  min="1"
                  max={tokenSize}
                  step="1"
                  value={minimumCheckCount}
                  disabled={Boolean(preparedRun) || running}
                  onChange={(e) => setMinimumCheckCount(Number(e.target.value))}
                />
              </label>
            </div>

            {preparedRun && !run && (
              <div className="recipient-selection-panel">
                <span>Post-preparation recipient selection</span>
                <label>
                  Select one eligible recipient node
                  <select
                    value={recipient ?? ""}
                    disabled={running}
                    onChange={(e) =>
                      setRecipient(
                        e.target.value === "" ? null : Number(e.target.value),
                      )
                    }
                  >
                    <option value="" disabled>
                      Choose a recipient node…
                    </option>
                    {preparedSettlement?.recipient_bindings.map((binding) => (
                        <option value={binding.label} key={binding.label}>
                          Participant {binding.participant_index + 1} —
                          protocol label 0x
                          {binding.label.toString(16).padStart(2, "0")}
                        </option>
                      ))}
                  </select>
                </label>
                <p>
                  The eligible set is fixed. Choose exactly one node for the
                  one-time route and local verification.
                </p>
              </div>
            )}

            <button
              className="run-button"
              type="submit"
              disabled={
                running ||
                Boolean(run) ||
                (!preparedRun &&
                  (holderIndex === null || recipientCount < 2)) ||
                (Boolean(preparedRun) && recipient === null)
              }
            >
              <span>
                {running
                  ? "Executing live protocol…"
                  : preparedRun
                    ? recipient === null
                      ? "Choose a recipient to continue"
                      : "Route, verify, and settle"
                    : holderIndex === null
                      ? "Choose a holder to prepare"
                      : recipientCount < 2
                        ? "Select at least two recipients"
                        : "Prepare and lock Q-token"}
              </span>
              <b aria-hidden="true">{running ? "•••" : "→"}</b>
            </button>

            {(preparedRun || run) && (
              <button
                className="connection-button"
                type="button"
                disabled={running}
                onClick={resetProtocol}
              >
                Start a new token
              </button>
            )}

            <button
              className="connection-button"
              type="button"
              onClick={() => void checkApi()}
            >
              Check local API connection
            </button>

            {error && (
              <div className="error-message" role="alert">
                <strong>Live run unavailable</strong>
                <span>{error}</span>
                <code>
                  Start FastAPI on port 8765 and Hardhat on port 8545.
                </code>
              </div>
            )}
          </form>

          <div className="result-panel" aria-live="polite">
            <div className="panel-heading">
              <span className="panel-index amber">B</span>
              <div>
                <h3>Execution trace</h3>
                <p>
                  {run
                    ? "Live FastAPI and Hardhat result"
                    : preparedRun
                      ? "Q-token READY; select a recipient"
                      : "Awaiting a live protocol run"}
                </p>
              </div>
            </div>

            <div className="event-list">
              {events.map((event, index) => (
                <div className={`event-row ${event.state}`} key={event.label}>
                  <div className="event-rail">
                    <span>
                      {event.state === "complete"
                        ? "✓"
                        : event.state === "rejected"
                          ? "×"
                          : index + 1}
                    </span>
                    {index < events.length - 1 && <i />}
                  </div>
                  <div>
                    <h4>{event.label}</h4>
                    <p>{event.detail}</p>
                  </div>
                </div>
              ))}
            </div>

            {run && (
              <div
                className={`decision-card ${
                  run.verification.accepted ? "accepted" : "rejected"
                }`}
              >
                <div>
                  <span>Local decision</span>
                  <strong>
                    {run.verification.accepted ? "ACCEPTED" : "REJECTED"}
                  </strong>
                </div>
                <dl>
                  <div>
                    <dt>Detected</dt>
                    <dd>{run.verification.detected_count.toLocaleString()}</dd>
                  </div>
                  <div>
                    <dt>Checked positions</dt>
                    <dd>
                      {run.verification.check_count.toLocaleString()} total;{" "}
                      {run.verification.minimum_check_count.toLocaleString()}{" "}
                      min/block
                    </dd>
                  </div>
                  <div>
                    <dt>Bit mismatches</dt>
                    <dd>{run.verification.error_count.toLocaleString()}</dd>
                  </div>
                  <div>
                    <dt>Aggregate mismatch rate</dt>
                    <dd>{percent(run.verification.error_rate)}</dd>
                  </div>
                  <div>
                    <dt>Worst-block QBER</dt>
                    <dd>
                      {percent(run.verification.maximum_block_error_rate)}
                    </dd>
                  </div>
                  <div>
                    <dt>Conflict events</dt>
                    <dd>Not evaluated—single presentation</dd>
                  </div>
                  <div>
                    <dt>Recipient policy</dt>
                    <dd>
                      J={run.verification.recipient_count}; M=
                      {run.verification.route_width}
                    </dd>
                  </div>
                  <div>
                    <dt>Selected recipient</dt>
                    <dd>
                      Participant{" "}
                      {(preparedSettlement?.recipient_bindings.find(
                        (binding) =>
                          binding.label === run.verification.recipient,
                      )?.participant_index ?? run.verification.recipient) + 1}{" "}
                      (protocol label 0x
                      {run.verification.recipient
                        .toString(16)
                        .padStart(2, "0")}
                      )
                    </dd>
                  </div>
                  <div>
                    <dt>Quantum states</dt>
                    <dd>
                      {run.verification.total_quantum_states.toLocaleString()} (
                      {run.verification.token_size.toLocaleString()} per block)
                    </dd>
                  </div>
                </dl>
                <div className="hash-list">
                  <span>
                    Token ID <code>{shortHash(run.tokenId)}</code>
                  </span>
                  <span>
                    Evidence <code>{shortHash(run.evidenceHash)}</code>
                  </span>
                </div>
                {run.settlement && (
                  <div className="hash-list">
                    <span>
                      Contract{" "}
                      <code>{shortHash(run.settlement.contract_address)}</code>
                    </span>
                    <span>
                      Redemption{" "}
                      <code>
                        {shortHash(run.settlement.transaction_hashes.redeem)}
                      </code>
                    </span>
                    <span>
                      Alternatives rejected{" "}
                      <code>
                        {run.settlement.rejected_alternative_labels.length}/
                        {run.settlement.recipient_count - 1}
                      </code>
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="reserve-section">
        <div className="reserve-copy">
          <p className="eyebrow">Canonical settlement</p>
          <h2>The contract keeps the money story exact.</h2>
          <p>
            The Q-token supplies transfer evidence. The Solidity contract still
            controls eligibility, reserve encumbrance, replay protection, error
            policy, redemption, release, and revocation.
          </p>
          <div className="contract-tags">
            <span>AccessControl</span>
            <span>EIP-712</span>
            <span>Nonce replay guard</span>
            <span>Reserve invariant</span>
          </div>
        </div>
        <div className="reserve-ledger">
          <div className="ledger-header">
            <span>
              {run?.settlement
                ? "Live canonical settlement"
                : preparedSettlement
                  ? "Live reserve encumbrance"
                  : "Awaiting local Hardhat execution"}
            </span>
            <b>
              {run?.settlement
                ? "Invariant holds"
                : preparedSettlement
                  ? "Token READY"
                  : "No fixture data"}
            </b>
          </div>
          <div className="actor-grid">
            <div>
              <span>Reserve sender / issuer</span>
              <code>
                {preparedSettlement
                  ? shortHash(
                      run?.settlement?.issuer_address ??
                        preparedSettlement.issuer_address,
                    )
                  : "Provisioned at setup"}
              </code>
              <small>Funds and encumbers the reserve-backed claim</small>
            </div>
            <div>
              <span>Q-Token holder</span>
              <code>
                {preparedSettlement
                  ? shortHash(
                      run?.settlement?.holder_address ??
                        preparedSettlement.holder_address,
                    )
                  : holderIndex === null
                    ? "Selected before preparation"
                    : `Participant ${holderIndex + 1}`}
              </code>
              <small>Presents evidence and selects one recipient</small>
            </div>
            <div>
              <span>Selected recipient</span>
              <code>
                {run?.settlement
                  ? shortHash(run.settlement.selected_recipient_address)
                  : recipient === null
                    ? "Selected after preparation"
                    : `Participant ${
                        (preparedSettlement?.recipient_bindings.find(
                          (binding) => binding.label === recipient,
                        )?.participant_index ?? recipient) + 1
                      }; label 0x${recipient
                        .toString(16)
                        .padStart(2, "0")}`}
              </code>
              <small>Verifies locally and receives the entitlement</small>
            </div>
          </div>
          <div className="reserve-total">
            <span>Total reserve</span>
            <strong>
              {Number(
                run?.settlement?.total_reserve ??
                  preparedSettlement?.total_reserve ??
                  0,
              ).toLocaleString()}
            </strong>
            <small>
              {run?.settlement
                ? `accounted reserve = ${Number(run.settlement.accounted_reserve).toLocaleString()}`
                : "generated when the local token is prepared"}
            </small>
          </div>
          <div className="balance-flow">
            <div>
              <span>
                {run?.settlement
                  ? "Issuer available"
                  : preparedSettlement
                    ? "Issuer available / encumbered"
                    : "Encumbered"}
              </span>
              <strong>
                {run?.settlement
                  ? Number(
                      run.settlement.issuer_available_reserve,
                    ).toLocaleString()
                  : preparedSettlement
                    ? `${Number(
                        preparedSettlement.issuer_available_reserve,
                      ).toLocaleString()} / ${Number(
                        preparedSettlement.issuer_encumbered_reserve,
                      ).toLocaleString()}`
                    : "0"}
              </strong>
            </div>
            <i aria-hidden="true">→</i>
            <div className="recipient-balance">
              <span>Recipient available</span>
              <strong>
                {Number(
                  run?.settlement?.selected_recipient_balance ?? 0,
                ).toLocaleString()}
              </strong>
            </div>
          </div>
          <p>
            {run?.settlement
              ? `Participant ${run.settlement.selected_recipient_participant_index + 1}, using protocol label ${run.settlement.selected_recipient}, received the ${Number(run.settlement.token_value).toLocaleString()}-unit token. All ${run.settlement.rejected_alternative_labels.length} alternative label claims were rejected after the canonical redemption.`
              : preparedSettlement
                ? `The local contract is ${preparedSettlement.state_name}. Its ordered policy contains ${preparedSettlement.recipient_count} possible recipients; selection remains open until Stage II.`
                : "Prepare a token to deploy the contract, deposit reserve, bind the ordered recipient policy, and activate the Q-token."}
          </p>
          <div className="session-boundary">
            <strong>Experimental session boundary</strong>
            <span>
              Every live run uses a fresh contract and a newly provisioned
              1,000,000-unit reserve, so its balances begin from the same
              controlled state.
            </span>
            <span>
              In a persistent deployment, each 100,000-unit issuance reduces
              the same issuer&apos;s available reserve by 100,000; two
              issuances leave 800,000 available. If a request exceeds the
              available reserve, the contract stops token creation with
              <code> insufficient reserve</code> and preserves the existing
              reserve state.
            </span>
          </div>
        </div>
      </section>

      <section className="evidence-section" id="evidence">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Stored manuscript evidence</p>
            <h2>Experimental results reported in the paper</h2>
          </div>
          <p>
            Every value and plot below comes from saved experiment outputs
            reported in the accompanying paper. Live runs above demonstrate
            individual executions and do not overwrite this stored evidence.
            The IBM result is a primitive-level hardware spot-check rather than
            an end-to-end S-token experiment.
          </p>
        </div>

        <div className="metric-grid">
          <article>
            <span>Honest acceptance</span>
            <strong>4,000 / 4,000</strong>
            <p>Every tested J at N = 2,048, moderate noise</p>
          </article>
          <article>
            <span>Observed conflicting-acceptance events</span>
            <strong>0 / 4,000</strong>
            <p>Every tested J at N = 2,048, Breidbart strategy</p>
          </article>
          <article>
            <span>Local verification</span>
            <strong>0.894 ms</strong>
            <p>Median direct J = 2 decision at N = 2,048</p>
          </article>
          <article>
            <span>API verification</span>
            <strong>11.079 ms</strong>
            <p>Median local endpoint latency after routing, 500 calls</p>
          </article>
          <article>
            <span>IBM hardware</span>
            <strong>6,144 shots</strong>
            <p>{verifiedRun.ibmBackend}; {verifiedRun.ibmQpuSeconds} QPU charge seconds</p>
          </article>
        </div>

        <div className="chart-grid">
          <figure>
            <div className="figure-label">
              <span>Protocol robustness</span>
              <b>Simulation output</b>
            </div>
            <img
              src="/protocol_evaluation.png"
              alt="Protocol evaluation plots showing honest acceptance, attack rejection, and noise and loss behavior"
            />
            <figcaption>
              Honest correctness, conflicting-presentation resistance, and
              sensitivity to noise and loss.
            </figcaption>
          </figure>
          <figure>
            <div className="figure-label">
              <span>System performance</span>
              <b>Measured locally</b>
            </div>
            <img
              src="/system_performance.png"
              alt="System performance plots showing verification throughput and local versus online latency"
            />
            <figcaption>
              Direct verification throughput and API latency under controlled
              network delay.
            </figcaption>
          </figure>
          <figure>
            <div className="figure-label">
              <span>Recipient-set security</span>
              <b>J = 2, 3, 5, 7</b>
            </div>
            <img
              src="/multi_recipient_security.png"
              alt="Honest and adversarial acceptance results across two, three, five, and seven possible recipients"
            />
            <figcaption>
              Honest acceptance and conflicting-presentation observations across
              the tested recipient counts and per-block state counts.
            </figcaption>
          </figure>
          <figure>
            <div className="figure-label">
              <span>Recipient-set resources</span>
              <b>M = ceiling(log2 J)</b>
            </div>
            <img
              src="/multi_recipient_scaling.png"
              alt="Prepared state counts and preparation and verification timings across recipient policies at 2,048 states per block"
            />
            <figcaption>
              Prepared states, preparation time, and local verification time
              at 2,048 states per block.
            </figcaption>
          </figure>
        </div>

        <div className="evidence-table-wrap">
          <table aria-describedby="besu-evidence-note">
            <caption>Matched Besu comparison (archived)</caption>
            <thead>
              <tr>
                <th scope="col">Added round trip (ms)</th>
                <th scope="col">Q-Currency acceptance (ms)</th>
                <th scope="col">Classical acceptance (ms)</th>
                <th scope="col">Q-Currency final settlement (s)</th>
                <th scope="col">Classical final settlement (s)</th>
                <th scope="col">Q-Currency acceptance to receipt (s)</th>
              </tr>
            </thead>
            <tbody>
              {matchedBesu.groups.map(({ rttMs, qcurrency, classical }) => (
                <tr key={rttMs}>
                  <td>{rttMs}</td>
                  <td>{qcurrency.certificateMs.median.toFixed(1)}</td>
                  <td>{classical.certificateMs.median.toFixed(1)}</td>
                  <td>{seconds(qcurrency.totalMs.median)}</td>
                  <td>{seconds(classical.totalMs.median)}</td>
                  <td>{seconds(qcurrency.certificateToReceiptMs.median)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="evidence-table-note" id="besu-evidence-note">
            Medians from {matchedBesu.reps} matched pairs per setting on a local{" "}
            {matchedBesu.validatorCount}-validator QBFT network. Both paths
            start timing after advance preparation, at presentation. Acceptance
            is recipient signing; final settlement is the observed redemption
            receipt. Q-Currency provided operational assurance before settlement,
            with comparable median final settlement times in the two measured
            settings. The issuer-signed comparison also provided an early
            acceptance statement.
          </p>
        </div>

        <div className="evidence-table-wrap">
          <table>
            <caption>End-to-end proof chain</caption>
            <thead>
              <tr>
                <th>Layer</th>
                <th>Executed artifact</th>
                <th>Verified outcome</th>
                <th>Scope</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Quantum simulation</td>
                <td>Qiskit Aer + QT1 implementation</td>
                <td>
                  J = {verifiedRun.recipientCount}, M = {verifiedRun.routeWidth},{" "}
                  {verifiedRun.totalStates.toLocaleString()} states;{" "}
                  {verifiedRun.detectedCount.toLocaleString()} detected;{" "}
                  {verifiedRun.errorCount} bit mismatches; aggregate mismatch rate{" "}
                  {percent(verifiedRun.errorRate)}; worst-block QBER{" "}
                  {percent(verifiedRun.maximumBlockErrorRate)}
                </td>
                <td>Local stochastic simulation</td>
              </tr>
              <tr>
                <td>Service</td>
                <td>FastAPI prepare / present / route / verify</td>
                <td>
                  Deferred choice of label {verifiedRun.selectedRecipientLabel};
                  all-block local decision; minimum block counts{" "}
                  {verifiedRun.minimumBlockDetectedCount.toLocaleString()} detected
                  and {verifiedRun.minimumBlockCheckCount.toLocaleString()} checked
                  against {verifiedRun.minimumCheckCount}
                </td>
                <td>Saved run; repeatable through this dashboard</td>
              </tr>
              <tr>
                <td>Settlement</td>
                <td>QCurrencySettlement.sol</td>
                <td>
                  REDEEMED; reserve invariant holds; {verifiedRun.redeemGas.toLocaleString()}{" "}
                  gas in the saved five-recipient end-to-end run; all{" "}
                  {verifiedRun.rejectedAlternativeCount} alternative labels rejected
                </td>
                <td>Saved local Hardhat run</td>
              </tr>
              <tr>
                <td>Quantum hardware</td>
                <td>Six depth-two circuits on {verifiedRun.ibmBackend}</td>
                <td>
                  {percent(verifiedRun.ibmMatchedCorrectRate, 3)} matched-basis
                  correctness; {percent(verifiedRun.ibmBreidbartCorrectRate, 3)}{" "}
                  Breidbart correctness
                </td>
                <td>
                  {verifiedRun.ibmShots.toLocaleString()} shots;{" "}
                  {verifiedRun.ibmQpuSeconds} QPU charge seconds
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="boundary-section">
        <div>
          <span className="boundary-number">01</span>
          <h3>Live in the dashboard</h3>
          <p>
            Multi-recipient QT1 preparation, deferred selection, blind routing,
            local verification, certificate signing, canonical redemption, and
            competing-label rejection through FastAPI and Hardhat.
          </p>
        </div>
        <div>
          <span className="boundary-number">02</span>
          <h3>Reproducible saved evidence</h3>
          <p>
            Parameter sweeps, performance distributions, contract tests, the
            matched Besu comparison, and the limited IBM primitive run are
            backed by saved experiment artifacts.
          </p>
        </div>
        <div>
          <span className="boundary-number pending">03</span>
          <h3>Still future evidence</h3>
          <p>
            Multi-site deployment, physically separate recipients, production
            scale, and a complete hardware S-token remain future evidence.
          </p>
        </div>
      </section>

      <footer>
        <div className="brand footer-brand">
          <span className="brand-mark" aria-hidden="true">
            Q
          </span>
          <span>
            <strong>Q-Currency</strong>
            <small>Research prototype dashboard</small>
          </span>
        </div>
        <p>
          Practical quantum transfer evidence + permissioned reserve settlement.
        </p>
        <a href="#top">Back to top ↑</a>
      </footer>
    </main>
  );
}
