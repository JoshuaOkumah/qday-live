import { useEffect, useRef, useState } from "react";
import { getQorexNative } from "@qorechain/qorex-types";
import { Dialogue } from "../components/Dialogue.js";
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
import { CHAIN_ID, INSTALL_LINKS, classify, connect, sendProtectedTx, waitForQorex, type WalletIssue } from "../lib/wallet.js";

type Stage = "checking" | "ready" | "connecting" | "connected" | "preparing" | "signing" | "verifying" | "result" | "issue";

type Issue = WalletIssue | { kind: "server"; code: string; detail: string };

const FAUCET = "https://dashboard.qorechain.io/faucet";

export const ACT3_CAPTION =
  "Real network, your own wallet. You send 1 uqor to yourself, so it comes straight back; only the small network fee is spent.";

const STORY: Record<Exclude<Stage, "issue">, string[]> = {
  checking: ["Looking for QoreX, QoreChain's wallet…"],
  ready: [
    "Your turn. Act 2 showed a wallet with two locks. Now give yours the same second lock.",
    "Connect QoreX and approve one transaction: 1 uqor to yourself. QoreX signs it twice, classic and post-quantum.",
    "Then our server reads it back from the chain and checks the second signature is really there.",
  ],
  connecting: ["Asking QoreX to connect. Check the QoreX window."],
  connected: ["Connected. One transaction: 1 uqor from you, to you, with a memo that ties it to this visit."],
  preparing: ["Getting a one-time memo for this visit from our server. If it was asleep, this can take up to a minute."],
  signing: ["Approve it in QoreX. QoreX adds the ML-DSA-87 signature, then sends it to Diana."],
  verifying: ["Sent. Now reading it back from Diana and checking every part. This can take a few seconds."],
  result: [],
};

const PROTECTED_STORY = [
  "Protected. Diana accepted your transaction with both signatures, and the post-quantum one checks out against your registered key.",
  "Every check on the right comes from the chain, not from us. Click the hash to see Diana's own record.",
  "Even someone who broke your classic key, as in Act 1, couldn't move your coins without the second one.",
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

export function Act3({ onRestart }: { onRestart: () => void }) {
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
    } catch (e) {
      fail(e);
    }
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

  const isProtected = stage === "result" && verify?.protected === true;
  const recorded = survivor?.recording.status === "recorded";
  const lines =
    stage === "issue" && issue
      ? issueCopy(issue).lines
      : stage === "result"
        ? isProtected
          ? PROTECTED_STORY
          : UNPROTECTED_STORY
        : STORY[stage as Exclude<Stage, "issue">];
  const storyKey = stage + (issue?.kind ?? "") + (isProtected ? "p" : "");

  return (
    <main className="act3">
      <h1 ref={headingRef} tabIndex={-1}>
        act 3 · protect yourself
      </h1>

      <div className="stage">
        <div className="vaults">
          <ItemSlot
            title="your wallet"
            variant="safe"
            badge={isProtected}
            status={
              <>
                <Pill tone="neutral">lock 1 · classic</Pill>
                <Pill tone={isProtected ? "lime" : "muted"}>{isProtected ? "lock 2 · verified" : "lock 2 · not checked yet"}</Pill>
              </>
            }
          >
            <PixelIcon name="lock-closed" tone={address ? "neutral" : "muted"} size={72} label="lock 1: classic key" />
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
          {ACT3_CAPTION}
        </p>
      </div>

      {isProtected && verify && (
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
        </section>
      )}

      <div className="act-grid">
        <div className="act-grid__story">
          {stage === "issue" && issue && <p className="issue-title">{issueCopy(issue).title}</p>}
          <Dialogue key={storyKey} lines={lines} />

          <div className="actions">
            {stage === "checking" && <PixelSpinner label="looking for qorex…" />}
            {stage === "ready" && (
              <Button variant="wallet" arrow onClick={doConnect}>
                connect qorex
              </Button>
            )}
            {stage === "connecting" && <PixelSpinner label="waiting for qorex…" />}
            {stage === "connected" && (
              <Button variant="primary" arrow onClick={doSend}>
                send 1 uqor to myself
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
              <Button variant="quiet" onClick={onRestart}>
                watch it again from act 1
              </Button>
            )}
            {stage === "issue" && issue && <IssueActions issue={issue} address={address} onConnect={doConnect} onSend={doSend} />}
          </div>
          {stage === "issue" && issue && "detail" in issue && issue.kind !== "server" && (
            <p className="mono muted error-detail">detail: {issue.detail}</p>
          )}
        </div>

        <div className="act-grid__proof">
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

          {/* A failing check is never hidden behind a toggle. */}
          {verify && !verify.protected && <ChecksPanel verify={verify} />}
          {verify?.protected && survivor && <RecordPanel survivor={survivor} registry={verify.registry} onRetry={doRetryRecording} />}
        </div>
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

function ChecksPanel({ verify }: { verify: Act3Verify }) {
  return (
    <Panel title="the chain's answer">
      <ul className="checks">
        {verify.checks.map((c) => (
          <li key={c.id} className={c.pass ? "check--pass" : "check--fail"}>
            <span className="check__mark" aria-hidden="true">
              {c.pass ? "✓" : "✗"}
            </span>
            <span className="check__label">
              {c.label}
              <span className="visually-hidden">{c.pass ? ": passed" : ": failed"}</span>
            </span>
            <span className="check__detail mono break-all">{c.detail}</span>
          </li>
        ))}
      </ul>
      <EvidenceBox network={`diana testnet · ${CHAIN_ID}`} response={verify.tx} txHash={verify.tx.txHash} txUrl={verify.txUrl}>
        <p className="evidence-meta">
          <Pill tone={verify.protected ? "lime" : "muted"}>{verify.protected ? "protected · all 6 checks passed" : "not protected"}</Pill>
        </p>
        <p className="mono muted evidence-note">Read back from Diana with inspectTransaction:</p>
      </EvidenceBox>
    </Panel>
  );
}

function RecordPanel({ survivor, registry, onRetry }: { survivor: Survivor; registry: string | null; onRetry: () => void }) {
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
            <dd className="mono break-all">{r.windowTxHash} <span className="muted">(hybrid-signed EVM window)</span></dd>
          </>
        )}
        <dt>your 0x</dt>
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
        Your protection doesn&rsquo;t depend on this record: the proof is your transaction above. The record is a public
        list on Diana&rsquo;s EVM lane, which is classic-only.
      </p>
    </Panel>
  );
}

