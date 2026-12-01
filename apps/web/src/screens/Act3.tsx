import { useEffect, useRef, useState } from "react";
import { getQorexNative } from "@qorechain/qorex-types";
import { Dialogue } from "../components/Dialogue.js";
import { SurvivorCard } from "../components/SurvivorCard.js";
import { SurvivorV2 } from "../components/SurvivorV2.js";
import { WalletCheck } from "../components/WalletCheck.js";
import { SurvivorCount } from "../components/SurvivorCount.js";
import { PixelIcon } from "../components/PixelIcon.js";
import { Button, EvidenceBox, ItemSlot, Panel, Pill, PixelSpinner, type PillTone } from "../components/ui.js";
import {
  Act3ApiError,
  createAct3Session,
  getSurvivor,
  retrySurvivor,
  verifyAct3,
  type Act3Session,
  type Act3Verify,
  type Survivor,
} from "../lib/api.js";
import { useFocusOnMount } from "../lib/focus.js";
import { qorify } from "../lib/format.js";
import { Term, withTerms } from "../components/Term.js";
import { RECORDED_ACT3, REPLAY_STEPS } from "../data/act3-recorded.js";
import { sleep, useReducedMotion } from "../lib/motion.js";
import { CHAIN_ID, INSTALL_LINKS, classify, connect, sendProtectedTx, waitForQorex, type WalletIssue } from "../lib/wallet.js";

type Stage = "checking" | "ready" | "connecting" | "connected" | "preparing" | "signing" | "verifying" | "result" | "issue";

type Issue = WalletIssue | { kind: "server"; code: string; detail: string };

const FAUCET = "https://dashboard.qorechain.io/faucet";

export const ACT3_REPLAY_CAPTION =
  "Recorded run from 27 Nov 2026: real transactions on Diana, replayed here. Nothing is being sent right now.";

export const ACT3_CAPTION =
  "Real network, your own wallet. You send 0.000001 QOR to yourself, so it comes straight back; only the small network fee is spent.";

const STORY: Record<Exclude<Stage, "issue">, string[]> = {
  checking: ["Looking for QoreX, QoreChain's wallet…"],
  ready: [
    "Your turn. Act 2 showed a wallet with two locks. Now give yours the same second lock.",
    "Connect QoreX and approve one transaction: 0.000001 QOR to yourself. QoreX signs it twice, classic and post-quantum.",
    "Then our server reads it back from the chain and checks the second signature is really there.",
  ],
  connecting: ["Asking QoreX to connect. Check the QoreX window."],
  connected: ["Connected. One transaction: 0.000001 QOR from you, to you, with a memo that ties it to this visit."],
  preparing: ["Getting a one-time memo for this visit from our server. If it was asleep, this can take up to a minute."],
  signing: ["Approve it in QoreX. QoreX adds the ML-DSA-87 signature, then sends it to Diana."],
  verifying: ["Sent. Now reading it back from Diana and checking every part. This can take a few seconds."],
  result: [],
};

const REPLAY_STORY = [
  "This is a recorded run: a real QoreX wallet sending a real transaction on Diana, on the day we built this.",
  "Nothing here is happening live right now. Every hash links to the chain, so you can check it yourself.",
  "To protect your own wallet, go back to the live act and connect QoreX.",
];

const PROTECTED_STORY = [
  "Protected. Diana accepted your transaction with both signatures, and the post-quantum one checks out against your registered key.",
  "Every check on the right comes from the chain, not from us. Click the hash to see Diana's own record.",
  "Even someone who broke your classic key, as in Act 1, couldn't swap in their own second lock or send anything without yours.",
];
const UNPROTECTED_STORY = [
  "Diana has your transaction, but not every check passed, so we won't call it protected. The failing check is marked on the right.",
];

function issueCopy(issue: Issue): { title: string; lines: string[] } {
  switch (issue.kind) {
    case "not-installed":
      return {
        title: "QoreX not found",
        lines: [
          "QoreX is QoreChain's wallet. It adds the second, post-quantum signature to every transaction you send.",
          "Install it, create a wallet, switch it to testnet, get test QOR from the faucet, then come back. On a phone, open this page inside the QoreX app.",
        ],
      };
    case "outdated":
      return { title: "QoreX needs an update", lines: ["This QoreX build can't send transactions for a site yet. Update QoreX, then reload this page."] };
    case "wrong-network":
      return { title: "Wrong network", lines: ["Switch QoreX to testnet (Settings → Use testnet), then try again. Sites can't switch it for you."] };
    case "declined":
      return { title: "Declined", lines: ["You declined in QoreX, so nothing was sent. Try again whenever you're ready."] };
    case "pqc-key-missing":
      return {
        title: "Post-quantum key not registered yet",
        lines: [
          "Your wallet hasn't registered its ML-DSA-87 key on the chain yet. QoreX does this once, from inside the wallet.",
          "Open QoreX and follow its prompt to register your post-quantum key (it needs a little test QOR from the faucet), then try again.",
        ],
      };
    case "tx-failed":
      return {
        title: "Diana rejected the transaction",
        lines: [`Diana answered with code ${issue.code}. Most often that means no test QOR for the fee. Get some from the faucet, then try again.`],
      };
    case "server":
      return issue.code === "session-expired"
        ? { title: "Session expired", lines: ["This visit's session timed out. Start again; nothing was lost."] }
        : issue.code === "server-unreachable"
          ? { title: "Our server is waking up", lines: ["Free servers sleep. Wait a moment and try again. Your transaction, if you sent one, is safe on the chain."] }
          : { title: "Couldn't check the transaction", lines: [issue.detail] };
    case "no-message-signing":
      return {
        title: "This QoreX can't sign messages yet",
        lines: ["Your QoreX build doesn't offer message signing (signArbitrary), so the V2 record can't be signed. Your protection and the V1 record above still stand."],
      };
    case "unknown":
      return { title: "Wallet error", lines: [issue.detail] };
  }
}

const RECORDING_COPY: Record<Survivor["recording"]["status"], [string, PillTone]> = {
  "not-configured": ["not yet recorded", "muted"],
  pending: ["recording queued…", "muted"],
  recording: ["recording on diana evm…", "muted"],
  recorded: ["recorded", "lime"],
  failed: ["not yet recorded", "muted"],
};

export function Act3({
  onRestart,
  onRecordedMode,
  onDone,
}: {
  onRestart: () => void;
  onRecordedMode?: (on: boolean) => void;
  onDone?: () => void;
}) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [stage, setStage] = useState<Stage>("checking");
  const [issue, setIssue] = useState<Issue | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [session, setSession] = useState<Act3Session | null>(null);
  const [sentHash, setSentHash] = useState<string | null>(null);
  const [verify, setVerify] = useState<Act3Verify | null>(null);
  const [survivor, setSurvivor] = useState<Survivor | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const pollStarted = useRef(0);
  const [showDetails, setShowDetails] = useState(false);
  const reducedMotion = useReducedMotion();
  /** "watch a recorded run": null = live act; otherwise how many replay steps are shown. */
  const [replay, setReplay] = useState<number | null>(null);
  const before = useRef<{ stage: Stage; issue: Issue | null } | null>(null);
  useEffect(() => {
    onRecordedMode?.(replay !== null);
  }, [replay !== null]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onRecordedMode?.(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let live = true;
    void waitForQorex().then((found) => {
      if (!live) return;
      if (found) setStage("ready");
      else {
        setIssue({ kind: "not-installed" });
        setStage("issue");
      }
    });
    return () => {
      live = false;
    };
  }, []);

  // Follow the recording until it settles (max ~3 minutes).
  useEffect(() => {
    if (!survivor || !["pending", "recording"].includes(survivor.recording.status)) return;
    if (!pollStarted.current) pollStarted.current = Date.now();
    if (Date.now() - pollStarted.current > 180_000) return;
    const id = setTimeout(() => {
      getSurvivor(survivor.txHash)
        .then((s) => {
          setSurvivor(s);
          if (s.recording.status === "recorded") setAnnouncement("Your survivor record is on Diana's EVM.");
        })
        .catch(() => setSurvivor({ ...survivor })); // keep polling
    }, 3000);
    return () => clearTimeout(id);
  }, [survivor]);

  function fail(e: unknown) {
    const i: Issue = e instanceof Act3ApiError ? { kind: "server", code: e.code, detail: e.message } : classify(e);
    setIssue(i);
    setStage("issue");
    setAnnouncement(issueCopy(i).title);
  }

  async function doConnect() {
    setIssue(null);
    setStage("connecting");
    try {
      const a = await connect();
      setAddress(a);
      setStage("connected");
      setAnnouncement(`Connected: ${a}`);
    } catch (e) {
      fail(e);
    }
  }

  async function doSend() {
    if (!address) return;
    setIssue(null);
    try {
      // A fresh session per attempt: its nonce goes into the memo.
      setStage("preparing");
      const s = session && Date.parse(session.expiresAt) > Date.now() + 60_000 ? session : await createAct3Session();
      setSession(s);
      setStage("signing");
      const sent = await sendProtectedTx(address, s.memo);
      setSentHash(sent.txHash);
      setStage("verifying");
      setAnnouncement("Transaction sent. Checking it on the chain.");
      const v = await verifyAct3(s.sessionId, sent.txHash);
      setVerify(v);
      setSurvivor(v.survivor);
      setStage("result");
      setAnnouncement(v.protected ? "Protected. Every check passed." : "Not every check passed.");
      if (v.protected) onDone?.();
    } catch (e) {
      fail(e);
    }
  }

  /** Start Act 3 over in place: new session (new memo nonce), no old result; stays connected if it was. */
  function resetAct3() {
    setVerify(null);
    setSurvivor(null);
    setSession(null);
    setSentHash(null);
    setShowDetails(false);
    setIssue(null);
    pollStarted.current = 0;
    setStage(address ? "connected" : "ready");
    setAnnouncement("Act 3 reset. Ready for a new transaction.");
    headingRef.current?.focus();
  }

  async function startReplay() {
    before.current = { stage, issue };
    setIssue(null);
    setShowDetails(false);
    setReplay(0);
    setAnnouncement(`Replaying a recorded run from ${RECORDED_ACT3.recordedOn}.`);
    for (let i = 1; i <= REPLAY_STEPS.length; i++) {
      if (!reducedMotion) await sleep(650);
      setReplay(i);
    }
    setVerify(RECORDED_ACT3.verify);
    setSurvivor(RECORDED_ACT3.verify.survivor);
    setStage("result");
    setAnnouncement("Recorded run: all 6 checks passed, and the wallet was recorded on chain.");
  }

  function exitReplay() {
    const b = before.current;
    setReplay(null);
    setVerify(null);
    setSurvivor(null);
    setShowDetails(false);
    setIssue(b?.issue ?? null);
    setStage(b?.stage ?? "ready");
    setAnnouncement("Back to the live act.");
  }

  async function doRetryRecording() {
    if (!survivor) return;
    try {
      pollStarted.current = Date.now();
      setSurvivor(await retrySurvivor(survivor.txHash));
    } catch (e) {
      fail(e);
    }
  }

  const replaying = replay !== null;
  const isProtected = stage === "result" && verify?.protected === true;
  const recorded = survivor?.recording.status === "recorded";
  const lines = replaying
    ? REPLAY_STORY
    : stage === "issue" && issue
      ? issueCopy(issue).lines
      : stage === "result"
        ? isProtected
          ? PROTECTED_STORY
          : UNPROTECTED_STORY
        : STORY[stage as Exclude<Stage, "issue">];
  const storyKey = (replaying ? "replay" : "") + stage + (issue?.kind ?? "") + (isProtected ? "p" : "");

  return (
    <main className="act3">
      <h1 ref={headingRef} tabIndex={-1}>
        act 3 · protect yourself
      </h1>

      <div className="stage">
        <div className="vaults">
          <ItemSlot
            title={replaying ? "recorded wallet" : "your wallet"}
            variant="safe"
            badge={isProtected}
            status={
              <>
                <Pill tone="neutral">lock 1 · classic</Pill>
                <Pill tone={isProtected ? "lime" : "muted"}>{isProtected ? "lock 2 · verified" : "lock 2 · not checked yet"}</Pill>
              </>
            }
          >
            <PixelIcon name="lock-closed" tone={address || replaying ? "neutral" : "muted"} size={72} label="lock 1: classic key" />
            <PixelIcon
              name="lock-closed"
              tone={isProtected ? "lime" : "muted"}
              size={72}
              label={isProtected ? "lock 2: post-quantum signature verified" : "lock 2: not checked yet"}
            />
          </ItemSlot>

          <ItemSlot
            title="survivor record"
            status={
              survivor ? (
                <Pill tone={RECORDING_COPY[survivor.recording.status][1]}>{RECORDING_COPY[survivor.recording.status][0]}</Pill>
              ) : (
                <Pill tone="muted">nothing yet</Pill>
              )
            }
          >
            <PixelIcon name="badge" tone={recorded ? "lime" : "muted"} size={96} label={recorded ? "survivor recorded" : "no record yet"} />
          </ItemSlot>
        </div>
        <p className="caption" role="note">
          {replaying ? ACT3_REPLAY_CAPTION : ACT3_CAPTION}
        </p>
      </div>

      {replaying && (
        <section className="payoff payoff--recorded" aria-labelledby="act3-replay">
          <h2 id="act3-replay" className="payoff__title payoff__title--badge">
            <Pill tone="teal">recorded run · {RECORDED_ACT3.recordedOn}</Pill>
            {isProtected ? "this wallet survived q-day" : "replaying a real run…"}
          </h2>
          <ol className="replay mono" aria-label="what happened in this run">
            {REPLAY_STEPS.map((step, i) => (
              <li key={step} className={i < (replay ?? 0) ? "replay--done" : ""}>
                <span className="replay__mark" aria-hidden="true">
                  {i < (replay ?? 0) ? "✓" : "·"}
                </span>
                {withTerms(qorify(step))}
              </li>
            ))}
          </ol>
          {isProtected && verify && (
            <>
              <p className="payoff__sub">
                Check it on the chain: transaction{" "}
                <a className="mono break-all" href={verify.txUrl} target="_blank" rel="noreferrer">
                  {verify.tx.txHash.slice(0, 8)}…{verify.tx.txHash.slice(-6)}
                </a>
                {" "}· <Term name="EVM window" />{" "}
                <a className="mono break-all" href={RECORDED_ACT3.windowTxUrl} target="_blank" rel="noreferrer">
                  A560A3A8…071DF3
                </a>
              </p>
              <button
                type="button"
                className="maths-toggle px"
                aria-expanded={showDetails}
                aria-controls="act3-replay-details"
                onClick={() => setShowDetails((v) => !v)}
              >
                {showDetails ? "hide verification details" : "show verification details"}
              </button>
              <div id="act3-replay-details" hidden={!showDetails}>
                <ChecksPanel verify={verify} recorded />
              </div>
              <SurvivorCard txHash={verify.tx.txHash} qorAddress={verify.tx.signer ?? ""} recordedOn={RECORDED_ACT3.recordedOn} />
            </>
          )}
        </section>
      )}

      {!replaying && isProtected && verify && (
        <section className="payoff payoff--held" aria-labelledby="act3-payoff">
          <h2 id="act3-payoff" className="payoff__title payoff__title--badge">
            <span className="survived" aria-hidden="true">
              <PixelIcon name="badge" tone="dark" size={22} />
              survived q-day
            </span>
            your wallet survives q-day
          </h2>
          <p className="payoff__sub">
            All 6 checks passed on Diana&rsquo;s own record of your transaction:{" "}
            <a className="mono break-all" href={verify.txUrl} target="_blank" rel="noreferrer">
              {verify.tx.txHash.slice(0, 8)}…{verify.tx.txHash.slice(-6)}
            </a>
            {survivor?.recording.status === "recorded" ? " · recorded on chain" : ""}
          </p>
          <button
            type="button"
            className="maths-toggle px"
            aria-expanded={showDetails}
            aria-controls="act3-details"
            onClick={() => setShowDetails((v) => !v)}
          >
            {showDetails ? "hide verification details" : "show verification details"}
          </button>
          <div id="act3-details" hidden={!showDetails}>
            <ChecksPanel verify={verify} />
          </div>
          <SurvivorCard txHash={verify.tx.txHash} qorAddress={verify.tx.signer ?? survivor?.qorAddress ?? ""} />
        </section>
      )}

      <div className="act-grid">
        <div className="act-grid__story">
          {!replaying && stage === "issue" && issue && <p className="issue-title">{issueCopy(issue).title}</p>}
          <Dialogue key={storyKey} lines={lines} />

          <div className="actions">
            {replaying ? (
              <Button variant="quiet" onClick={exitReplay}>
                back to the live act
              </Button>
            ) : (
            <>
            {stage === "checking" && <PixelSpinner label="looking for qorex…" />}
            {stage === "ready" && (
              <Button variant="wallet" arrow onClick={doConnect}>
                connect qorex
              </Button>
            )}
            {stage === "connecting" && <PixelSpinner label="waiting for qorex…" />}
            {stage === "connected" && (
              <Button variant="primary" arrow onClick={doSend}>
                send 0.000001 QOR to myself
              </Button>
            )}
            {stage === "preparing" && <PixelSpinner label="preparing… (waking our server if it was asleep)" />}
            {stage === "signing" && <PixelSpinner label="waiting for your approval in qorex…" />}
            {stage === "verifying" && <PixelSpinner label="asking the network…" />}
            {stage === "result" && !isProtected && (
              <Button variant="primary" onClick={doSend}>
                try again
              </Button>
            )}
            {stage === "result" && isProtected && (
              <>
                <Button variant="wallet" onClick={resetAct3}>
                  try again
                </Button>
                <Button variant="quiet" onClick={onRestart}>
                  watch it again from act 1
                </Button>
              </>
            )}
            {stage === "issue" && issue && <IssueActions issue={issue} address={address} onConnect={doConnect} onSend={doSend} />}
            {(stage === "ready" || stage === "issue") && (
              <Button variant="quiet" onClick={startReplay}>
                watch a recorded run
              </Button>
            )}
            </>
            )}
          </div>
          {!replaying && stage === "issue" && issue && "detail" in issue && issue.kind !== "server" && (
            <p className="mono muted error-detail">detail: {issue.detail}</p>
          )}
        </div>

        <div className="act-grid__proof">
          {replaying ? (
            <Panel title="recorded run">
              <dl className="kv">
                <dt>when</dt>
                <dd className="mono">{RECORDED_ACT3.recordedOn} · live site · QoreX on testnet</dd>
                <dt>wallet</dt>
                <dd className="mono break-all">{RECORDED_ACT3.verify.tx.signer}</dd>
                <dt>memo</dt>
                <dd className="mono break-all">{RECORDED_ACT3.memo}</dd>
                <dt>tx</dt>
                <dd className="mono break-all">
                  <a href={RECORDED_ACT3.verify.txUrl} target="_blank" rel="noreferrer">
                    {RECORDED_ACT3.verify.tx.txHash}
                  </a>
                </dd>
              </dl>
            </Panel>
          ) : (
          <Panel title="qorex connection">
            <dl className="kv">
              <dt>wallet</dt>
              <dd className="mono">{getQorexNative() ? "QoreX found" : stage === "checking" ? "looking…" : "QoreX not found"}</dd>
              <dt>network</dt>
              <dd className="mono">diana testnet · {CHAIN_ID}</dd>
              <dt>address</dt>
              <dd className="mono break-all">{address ?? "not connected"}</dd>
              {session && (
                <>
                  <dt>memo</dt>
                  <dd className="mono break-all">{session.memo}</dd>
                </>
              )}
              {sentHash && (
                <>
                  <dt>sent tx</dt>
                  <dd className="mono break-all">{sentHash}</dd>
                </>
              )}
            </dl>
          </Panel>
          )}

          {/* A failing check is never hidden behind a toggle. */}
          {verify && !verify.protected && <ChecksPanel verify={verify} />}
          {verify?.protected && survivor && <RecordPanel survivor={survivor} registry={verify.registry} onRetry={doRetryRecording} recorded={replaying} />}
          {verify?.protected && survivor && session && address && !replaying && <SurvivorV2 sessionId={session.sessionId} address={address} />}
        </div>
      </div>

      <div className="act3-walletcheck">
        <WalletCheck
          initialAddress={address}
          protectHint="To add one: open QoreX and follow its prompt to register your post-quantum key (it does this once, from inside the wallet), then use the steps above."
        />
      </div>

      <details className="tech">
        <summary>how this check works</summary>
        <p>
          QoreX builds your transaction, signs it with your classic secp256k1 key and your ML-DSA-87 (FIPS 204) key, and
          broadcasts it with <code>signAndBroadcast</code>. Our server then reads it back from Diana with QoreSign&rsquo;s{" "}
          <code>inspectTransaction</code> and checks six things, all shown on the right.
        </p>
        <p>
          If they all pass, the server&rsquo;s verifier key writes your address and the transaction hash to the
          SurvivorRegistry contract on Diana&rsquo;s EVM lane. That lane is classic-only, so the record is a public
          pointer to the proof, not the proof itself: the proof is your transaction.
        </p>
      </details>

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </main>
  );
}

function IssueActions({ issue, address, onConnect, onSend }: { issue: Issue; address: string | null; onConnect: () => void; onSend: () => void }) {
  if (issue.kind === "not-installed") {
    return (
      <ul className="install-links">
        <li><a className="btn px btn--wallet btn--small" href={INSTALL_LINKS.chrome} target="_blank" rel="noreferrer">chrome / brave / edge</a></li>
        <li><a className="btn px btn--quiet btn--small" href={INSTALL_LINKS.firefox} target="_blank" rel="noreferrer">firefox</a></li>
        <li><a className="btn px btn--quiet btn--small" href={INSTALL_LINKS.safari} target="_blank" rel="noreferrer">safari (mac)</a></li>
        <li><a className="btn px btn--quiet btn--small" href={INSTALL_LINKS.ios} target="_blank" rel="noreferrer">iphone</a></li>
        <li><a className="btn px btn--quiet btn--small" href={INSTALL_LINKS.android} target="_blank" rel="noreferrer">android</a></li>
      </ul>
    );
  }
  const retry = address && issue.kind !== "wrong-network" && issue.kind !== "outdated" ? onSend : onConnect;
  return (
    <>
      <Button variant="wallet" onClick={retry}>
        try again
      </Button>
      {(issue.kind === "tx-failed" || issue.kind === "pqc-key-missing") && (
        <a className="btn px btn--quiet" href={FAUCET} target="_blank" rel="noreferrer">
          testnet faucet
        </a>
      )}
    </>
  );
}

function ChecksPanel({ verify, recorded }: { verify: Act3Verify; recorded?: boolean }) {
  return (
    <Panel title="the chain's answer">
      <ul className="checks">
        {verify.checks.map((c) => (
          <li key={c.id} className={c.pass ? "check--pass" : "check--fail"}>
            <span className="check__mark" aria-hidden="true">
              {c.pass ? "✓" : "✗"}
            </span>
            <span className="check__label">
              {withTerms(qorify(c.label))}
              <span className="visually-hidden">{c.pass ? ": passed" : ": failed"}</span>
            </span>
            <span className="check__detail mono break-all">{withTerms(qorify(c.detail))}</span>
          </li>
        ))}
      </ul>
      <EvidenceBox network={`diana testnet · ${CHAIN_ID}`} response={verify.tx} txHash={verify.tx.txHash} txUrl={verify.txUrl}>
        <p className="evidence-meta">
          <Pill tone={verify.protected ? "lime" : "muted"}>{verify.protected ? "protected · all 6 checks passed" : "not protected"}</Pill>
          {recorded && <Pill tone="teal">recorded run · {RECORDED_ACT3.recordedOn}</Pill>}
        </p>
        <p className="mono muted evidence-note">
          {recorded ? `Read back from Diana with inspectTransaction on ${RECORDED_ACT3.recordedOn}:` : "Read back from Diana with inspectTransaction:"}
        </p>
      </EvidenceBox>
    </Panel>
  );
}

function RecordPanel({ survivor, registry, onRetry, recorded }: { survivor: Survivor; registry: string | null; onRetry: () => void; recorded?: boolean }) {
  const r = survivor.recording;
  return (
    <Panel title="survivor registry · diana evm">
      <dl className="kv">
        <dt>contract</dt>
        <dd className="mono break-all">{registry ?? "not set up on this server yet"}</dd>
        <dt>status</dt>
        <dd className="mono">
          {r.status === "recorded"
            ? r.alreadyRecorded
              ? "recorded (the registry already had this tx)"
              : "recorded"
            : r.status === "not-configured"
              ? "not yet recorded · recording isn't set up on this server yet"
              : r.status === "failed"
                ? "not yet recorded · the last attempt failed"
                : r.status === "recording"
                  ? "recording…"
                  : "queued"}
        </dd>
        {r.evmTxHash && (
          <>
            <dt>record tx</dt>
            <dd className="mono break-all">{r.evmTxHash}</dd>
          </>
        )}
        {r.windowTxHash && (
          <>
            <dt>window tx</dt>
            <dd className="mono break-all">{r.windowTxHash} <span className="muted">(hybrid-signed <Term name="EVM window" />)</span></dd>
          </>
        )}
        <dt>{recorded ? "wallet 0x" : "your 0x"}</dt>
        <dd className="mono break-all">{survivor.evmAddress}</dd>
      </dl>
      {r.status === "failed" && (
        <>
          {r.error && <p className="mono muted error-detail">reason: {r.error}</p>}
          <Button variant="quiet" small onClick={onRetry}>
            retry recording
          </Button>
        </>
      )}
      {r.status === "recorded" && <SurvivorCount refreshKey={1} />}
      <p className="muted evidence-foot">
        {recorded ? "This wallet’s" : "Your"} protection doesn&rsquo;t depend on this record: the proof is the transaction above. The record is a public
        list on Diana&rsquo;s EVM lane, which is classic-only.
      </p>
    </Panel>
  );
}

