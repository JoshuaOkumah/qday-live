import { useEffect, useRef, useState } from "react";
import { Dialogue } from "../components/Dialogue.js";
import { PixelIcon } from "../components/PixelIcon.js";
import { Button, EvidenceBox, ItemSlot, Panel, Pill, PixelSpinner, type PillTone } from "../components/ui.js";
import { act2Attack, act2Latest, ApiError, pingHealth, type Act2Run } from "../lib/api.js";
import { useFocusOnMount } from "../lib/focus.js";
import { qorify } from "../lib/format.js";
import { Term } from "../components/Term.js";
import { recordedAct2Run } from "../data/act2-recorded.js";
import { CONTROL_RECORDED_ON, CONTROL_RUN } from "../data/act2-control-recorded.js";
import { useReducedMotion } from "../lib/motion.js";

type Stage = "idle" | "sending" | "result" | "error";

/** What a real Diana result means for the screen. Derived only from the server's fields. */
type Outcome = "held" | "refused-other" | "accepted" | "pending";

function outcomeOf(run: Act2Run): Outcome {
  const r = run.result;
  if (r.verdict === "refused") return r.pqRelated ? "held" : "refused-other";
  return r.verdict;
}

/** Permanent record of real Act 2 runs, for when the network or our server is down. */
const EVIDENCE_URL = "https://github.com/JoshuaOkumah/qday-live/blob/main/docs/onchain-evidence.md";
const CONTROL_EVIDENCE_URL = "https://github.com/JoshuaOkumah/qday-live/blob/main/docs/evidence/act2-control-run.json";

export const ACT2_CAPTION =
  "Real network: QoreChain's Diana testnet. The attacker really holds both classic keys. Left: one recorded run. Right: live. Only the chain decides.";

const STORY: Record<Stage | Outcome, string[]> = {
  idle: [
    "Same attack, real network: QoreChain's Diana testnet. Two accounts, and the attacker has the classic key to both.",
    "Lock 1 is a classic key, like the one you just watched break. Lock 2 is a post-quantum key (ML-DSA-87). Shor's algorithm doesn't break it.",
    "The right account registered its lock 2 on the chain. The left one never did.",
    "The attacker tries to move 0.000001 QOR (the smallest unit) with lock 1 only. Diana decides, not us.",
  ],
  sending: ["Signed with the classic key only, and sent to Diana. Waiting for the network's answer."],
  result: [],
  error: [],
  held: [
    "Right: Diana refused it. The classic signature was valid, but the chain wanted the second, post-quantum one.",
    "Left: Diana refused that transfer too. But then the attacker registered their own post-quantum key on it, signed with just the classic key, and the chain accepted it. Now the real owner is locked out.",
    "So lock 2 protects you once it's registered, and whoever registers it first owns it. Next: register yours.",
  ],
  "refused-other": [
    "Diana refused it, but its reply doesn't mention the post-quantum check, so this run doesn't prove the second lock.",
    "The exact reply is in the evidence box. Try again in a minute.",
  ],
  accepted: [
    "Diana accepted the classic-only transfer. That isn't what we expected, and we won't pretend otherwise.",
    "The exact reply and the chain record are in the evidence box.",
  ],
  pending: [
    "Diana took the transfer for processing, but it isn't in a block yet. We won't guess the outcome; the hash is below.",
  ],
};

/** Payoff first: the result line that leads the screen, set only by Diana's real answer. */
const PAYOFF: Record<Outcome, [string, string]> = {
  held: ["qorechain refused it.", "Here's exactly what the network said."],
  "refused-other": ["qorechain refused it, but not for the post-quantum reason.", "Here's exactly what the network said."],
  accepted: ["qorechain accepted it.", "We didn't expect that. Here's exactly what the network said."],
  pending: ["sent. not in a block yet.", "Here's exactly what the network said so far."],
};

const ERROR_COPY: Record<string, string> = {
  "network-unavailable": "Diana didn't answer, so there is no new result. Below is the last real result we recorded, if any.",
  "server-unreachable": "Our server didn't answer. Free servers sleep; it may take up to a minute to wake. Try again shortly.",
  "rate-limited": "One attack per visitor every so often, so the demo account isn't flooded. Try again in a minute.",
  "not-configured": "The demo account isn't set up on this server yet, so nothing was sent.",
  "demo-account-missing": "The demo account doesn't exist on Diana yet, so nothing was sent.",
  "pqc-key-missing": "The demo account has no post-quantum key registered, so the test would prove nothing. Nothing was sent.",
  "demo-account-unfunded": "The demo account is out of test QOR, so nothing was sent.",
  internal: "Something went wrong on our side. Nothing was claimed. Try again.",
};

export function Act2({ onNext, onDone }: { onNext: () => void; onDone?: () => void }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const reducedMotion = useReducedMotion();
  const lock2Ref = useRef<HTMLSpanElement>(null);

  const [stage, setStage] = useState<Stage>("idle");
  const [run, setRun] = useState<Act2Run | null>(null);
  const [recorded, setRecorded] = useState<Act2Run | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [announcement, setAnnouncement] = useState("");
  /** The answer is taking long: almost always our free server waking up. */
  const [slow, setSlow] = useState(false);

  // Wake the server and fetch the last real result while the visitor reads.
  useEffect(() => {
    let live = true;
    void pingHealth();
    void act2Latest().then((l) => live && l && setRecorded(l));
    return () => {
      live = false;
    };
  }, []);

  async function attack() {
    setStage("sending");
    setError(null);
    setAnnouncement("Sending the classic-only transfer to Diana. Asking the network.");
    setSlow(false);
    const slowTimer = setTimeout(() => {
      setSlow(true);
      setAnnouncement("Our server is waking up. This can take up to a minute.");
    }, 6000);
    try {
      const r = await act2Attack();
      setRun(r);
      setRecorded(r);
      setStage("result");
      onDone?.();
      const o = outcomeOf(r);
      if (o === "held") {
        const el = lock2Ref.current;
        if (el && !reducedMotion) {
          el.classList.remove("lock--shake");
          void el.offsetWidth;
          el.classList.add("lock--shake");
        }
      }
      setAnnouncement(
        {
          held: "Diana refused the transfer. Lock 2 held.",
          "refused-other": "Diana refused the transfer, for a reason not related to the post-quantum check.",
          accepted: "Diana accepted the classic-only transfer.",
          pending: "Diana accepted the transfer for processing. It is not in a block yet.",
        }[o],
      );
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError("internal", String(e));
      setError(err);
      if (err.lastKnown) setRecorded(err.lastKnown);
      setStage("error");
      setAnnouncement(ERROR_COPY[err.code] ?? err.message);
    } finally {
      clearTimeout(slowTimer);
      setSlow(false);
    }
  }

  const outcome = stage === "result" && run ? outcomeOf(run) : null;
  const unavailable = stage === "error" && (error?.code === "network-unavailable" || error?.code === "server-unreachable");
  // While the server wakes (or if it can't be reached), show a real past run, labelled as such.
  const fallback = (stage === "sending" && slow) || stage === "error" ? recordedAct2Run() : null;
  const shown = run ?? recorded ?? fallback;
  const storyKey = outcome ?? stage;
  const storyLines = stage === "error" ? [ERROR_COPY[error?.code ?? "internal"] ?? "Something went wrong."] : STORY[storyKey];

  // The left vault shows one recorded run, revealed when the visitor starts the attack.
  const controlShown = stage !== "idle";

  const lock2: { icon: "lock-closed" | "lock-open"; tone: "lime" | "orange" | "neutral" | "muted"; pill: string; pillTone: PillTone } =
    outcome === "held"
      ? { icon: "lock-closed", tone: "lime", pill: "lock 2 · held", pillTone: "lime" }
      : outcome === "accepted"
        ? { icon: "lock-open", tone: "orange", pill: "lock 2 · bypassed", pillTone: "orange" }
        : { icon: "lock-closed", tone: unavailable ? "muted" : "neutral", pill: unavailable ? "network unavailable" : "lock 2 · untested", pillTone: "muted" };

  return (
    <main className="act2">
      <h1 ref={headingRef} tabIndex={-1}>
        act 2 · try it on qorechain
      </h1>

      <div className="stage">
        <div className="vaults">
          <ItemSlot
            title="no second lock"
            status={
              <>
                <Pill tone="orange">lock 1 · key stolen</Pill>
                <Pill tone={controlShown ? "orange" : "muted"}>{controlShown ? "lock 2 · thief's key" : "lock 2 · none registered"}</Pill>
              </>
            }
            items={controlShown ? <Pill tone="muted">recorded run · {CONTROL_RECORDED_ON.toLowerCase()}</Pill> : undefined}
          >
            <PixelIcon name="lock-open" tone="orange" size={72} label="lock 1: classic key, stolen" />
            {controlShown ? (
              <PixelIcon name="lock-closed" tone="orange" size={72} label="lock 2: the thief's own post-quantum key" />
            ) : (
              <PixelIcon name="lock-open" tone="muted" size={72} label="lock 2: none registered" />
            )}
          </ItemSlot>

          <ItemSlot
            title="qorechain wallet"
            variant="safe"
            badge={outcome === "held"}
            dimmed={unavailable}
            status={
              <>
                <Pill tone="orange">lock 1 · key stolen</Pill>
                <Pill tone={lock2.pillTone}>{lock2.pill}</Pill>
              </>
            }
          >
            <PixelIcon name="lock-open" tone={unavailable ? "muted" : "orange"} size={72} label="lock 1: classic key, stolen" />
            <span ref={lock2Ref} className="lock" onAnimationEnd={(e) => e.currentTarget.classList.remove("lock--shake")}>
              <PixelIcon name={lock2.icon} tone={lock2.tone} size={72} label={`lock 2: post-quantum key, ${lock2.pill.replace("lock 2 · ", "")}`} />
            </span>
          </ItemSlot>
        </div>
        <p className="caption" role="note">
          {ACT2_CAPTION}
        </p>
      </div>

      {outcome && run && (
        <section className={`payoff payoff--${outcome}`} aria-labelledby="act2-payoff">
          <h2 id="act2-payoff" className="payoff__title">
            {PAYOFF[outcome][0]}
          </h2>
          <p className="payoff__sub">{PAYOFF[outcome][1]}</p>
          <ChainEvidence run={run} live />
          <p className="payoff__sub payoff__control">
            Left, recorded on {CONTROL_RECORDED_ON}: no second lock registered, so the thief registered their own and the
            owner is locked out. Its replies are below.
          </p>
        </section>
      )}

      <div className="act-grid">
        <div className="act-grid__story">
          <Dialogue key={storyKey + (error?.code ?? "")} lines={storyLines} />

          <div className="actions">
            {stage === "idle" && (
              <Button variant="attack" arrow onClick={attack}>
                attack: send with lock 1 only
              </Button>
            )}
            {stage === "sending" && <PixelSpinner label={slow ? "waking our server… up to a minute" : "asking the network…"} />}
            {stage === "result" && (
              <>
                <Button variant="primary" arrow onClick={onNext}>
                  next: protect yourself
                </Button>
                <Button variant="quiet" onClick={attack}>
                  run again
                </Button>
              </>
            )}
            {stage === "error" && (
              <>
                <Button variant="attack" onClick={attack}>
                  try again
                </Button>
                <Button variant="quiet" onClick={onNext}>
                  skip to act 3
                </Button>
              </>
            )}
          </div>
          {stage === "sending" && slow && (
            <p className="mono muted error-detail" role="status">
              Our free server sleeps when nobody is using it, and it is waking up now. Meanwhile, Diana&rsquo;s reply from
              an earlier real run is shown with the evidence, labelled with its date.
            </p>
          )}
          {stage === "error" && error && <p className="mono muted error-detail">error: {error.code} · {error.message}</p>}
        </div>

        <div className="act-grid__proof">
          {stage === "error" && (
            <Panel title="recorded evidence">
              <p className="panel-empty">
                No new result this time. Earlier real runs, with Diana&rsquo;s verbatim replies and links to check them,
                are recorded here:{" "}
                <a className="mono break-all" href={EVIDENCE_URL} target="_blank" rel="noreferrer">
                  docs/onchain-evidence.md
                </a>
              </p>
            </Panel>
          )}
          {shown ? (
            <>
              {!(outcome && shown === run) && <ChainEvidence run={shown} live={run !== null && shown === run} />}
              <SentPanel run={shown} />
              <DemoAccountPanel run={shown} />
            </>
          ) : (
            <Panel title="diana's answer">
              <p className="muted panel-empty">
                {stage === "sending" ? "asking the network…" : "Nothing sent yet. Diana's exact reply will appear here."}
              </p>
            </Panel>
          )}
          {controlShown && <ControlPanel />}
        </div>
      </div>

      <details className="tech">
        <summary>how this test works</summary>
        <p>
          Our server holds the demo account&rsquo;s classic secp256k1 key and plays the attacker. It builds a normal{" "}
          <code>MsgSend</code> of 0.000001 QOR (1 uqor, the smallest unit), signs it the way QoreChain&rsquo;s own SDK does (eth_secp256k1, SIGN_MODE_DIRECT),
          but leaves out the <code>PQCHybridSignature</code> extension that carries the ML-DSA-87 signature. Then it
          broadcasts the bytes to Diana and shows you the reply unchanged.
        </p>
        <p>
          The demo account has an ML-DSA-87 key registered on chain (linked on the right), so the only thing missing is
          the post-quantum signature. If Diana accepted the transfer, this screen would say so.
        </p>
        <p>
          The left account is a control group: a fresh throwaway account that never registered a post-quantum key. In one
          recorded run our server, holding only its classic key, sent the same transfer (refused: classical fallback is
          disabled), then registered its own ML-DSA-87 key on it (accepted, because registration is the one message the
          chain takes with the classic key alone). After that the owner&rsquo;s transfer and their own registration were
          refused. That run burned the account, so it isn&rsquo;t repeated for each visitor.
        </p>
        <p className="honest-note">
          One honest limit: QoreChain&rsquo;s EVM side still accepts the classic key while an <Term name="EVM window" /> is
          open, so keep windows short. This test uses the native lane, where both signatures are always required.
        </p>
      </details>

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </main>
  );
}

function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

const utc = (iso: string) => iso.replace("T", " ").slice(0, 19) + " UTC";

function ChainEvidence({ run, live }: { run: Act2Run; live: boolean }) {
  const r = run.result;
  const o = outcomeOf(run);
  const verdict: Record<Outcome, [string, PillTone]> = {
    held: ["refused by diana · post-quantum check", "lime"],
    "refused-other": ["refused by diana · other reason", "muted"],
    accepted: ["accepted by diana", "orange"],
    pending: ["sent · not in a block yet", "muted"],
  };
  const fresh = live && !run.cached;
  return (
    <Panel title="diana's answer">
      <EvidenceBox
        network={`${r.network.name} · ${r.network.chainId}`}
        response={r.included ? { broadcast: r.response, block: r.included } : r.response}
        txHash={r.included?.txhash ?? (r.response.txhash || undefined)}
        txUrl={r.txUrl ?? undefined}
      >
        <p className="evidence-meta">
          <Pill tone={verdict[o][1]}>{verdict[o][0]}</Pill>
          <Pill tone={fresh ? "teal" : "muted"}>
            {fresh ? "live · just now" : `${live ? "recent real result" : "last recorded run"} · ${ago(run.ageMs)}`}
          </Pill>
        </p>
        <p className="mono muted evidence-note">
          {utc(r.ranAt)} · code {r.response.code}
          {r.response.codespace ? ` · codespace ${r.response.codespace}` : ""}
        </p>
      </EvidenceBox>
      {!r.included && r.response.txhash && (
        <p className="muted evidence-foot">
          This hash belongs to the bytes we sent. Diana refused them before they reached a block, so there is no chain record
          to link to; the reply above is the record.
        </p>
      )}
    </Panel>
  );
}

function SentPanel({ run }: { run: Act2Run }) {
  const s = run.result.sent;
  return (
    <Panel title="what the attacker sent">
      <dl className="kv">
        <dt>message</dt>
        <dd className="mono">{s.message}</dd>
        <dt>from</dt>
        <dd className="mono break-all">{s.from}</dd>
        <dt>to</dt>
        <dd className="mono break-all">{s.to} <span className="muted">(attacker)</span></dd>
        <dt>amount</dt>
        <dd className="mono">{qorify(s.amount)}</dd>
        <dt>signatures</dt>
        <dd className="mono">{s.signatures}</dd>
        <dt>pq signature</dt>
        <dd className="mono orange">{s.pqSignatureAttached ? "attached" : "not attached"}</dd>
        <dt>memo</dt>
        <dd className="mono break-all">{s.memo}</dd>
      </dl>
    </Panel>
  );
}

function DemoAccountPanel({ run }: { run: Act2Run }) {
  const { demo, network } = run.result;
  const rest = network.rest.replace(/\/+$/, "");
  const k = demo.pqcKey;
  return (
    <Panel title="the demo account">
      <dl className="kv">
        <dt>address</dt>
        <dd className="mono break-all">
          <a href={`${rest}/cosmos/auth/v1beta1/accounts/${demo.address}`} target="_blank" rel="noreferrer">
            {demo.address}
          </a>
        </dd>
        <dt>lock 2 key</dt>
        <dd className="mono">
          {k.registered ? "registered on chain" : "not registered"}
          {k.algorithm ? ` · ${k.algorithm}` : ""}
          {k.algorithm === "dilithium5" && (
            <>
              {" ("}
              <Term name="ML-DSA-87" />)
            </>
          )}
          {k.keyType ? ` · ${k.keyType}` : ""}
          {k.sinceHeight ? ` · since block ${k.sinceHeight}` : ""}
        </dd>
        <dt>check it</dt>
        <dd className="mono break-all">
          <a href={`${rest}/qorechain/pqc/v1/account/${demo.address}`} target="_blank" rel="noreferrer">
            /qorechain/pqc/v1/account/…
          </a>
        </dd>
      </dl>
    </Panel>
  );
}

function ControlPanel() {
  const c = CONTROL_RUN;
  const rest = c.network.rest.replace(/\/+$/, "");
  const net = `${c.network.name} · ${c.network.chainId}`;
  const takeoverHash = c.takeover.response.txhash;
  return (
    <Panel title="no second lock · recorded run">
      <p className="evidence-meta">
        <Pill tone="muted">recorded run · {utc(c.ranAt)}</Pill>
      </p>
      <p className="control-summary">Transfer refused, but the thief added their own lock, and the owner is locked out.</p>
      <ol className="control-steps">
        <li>
          <p className="control-step__head">
            <Pill tone="muted">1 · refused</Pill> the same classic-only transfer of 0.000001 QOR
          </p>
          <EvidenceBox network={net} response={c.attack.response} txHash={c.attack.response.txhash} />
        </li>
        <li>
          <p className="control-step__head">
            <Pill tone="orange">2 · accepted</Pill> the thief registers their own <Term name="ML-DSA-87" /> key, signed with
            the classic key only
          </p>
          <EvidenceBox
            network={net}
            response={{ broadcast: c.takeover.response, block: c.takeover.included }}
            txHash={takeoverHash}
            txUrl={`${rest}/cosmos/tx/v1beta1/txs/${takeoverHash}`}
          />
        </li>
        <li>
          <p className="control-step__head">
            <Pill tone="orange">3 · locked out</Pill> the owner tries to send with their classic key
          </p>
          <EvidenceBox network={net} response={c.ownerSend.response} txHash={c.ownerSend.response.txhash} />
        </li>
        <li>
          <p className="control-step__head">
            <Pill tone="orange">4 · locked out</Pill> the owner tries to register their own key
          </p>
          <EvidenceBox network={net} response={c.ownerRegister.response} txHash={c.ownerRegister.response.txhash} />
        </li>
      </ol>
      <dl className="kv">
        <dt>account</dt>
        <dd className="mono break-all">{c.account}</dd>
        <dt>its lock 2 now</dt>
        <dd className="mono break-all">
          <a href={`${rest}/qorechain/pqc/v1/account/${c.account}`} target="_blank" rel="noreferrer">
            the thief&rsquo;s key, since block {c.keyAfter.createdAtHeight}
          </a>
        </dd>
      </dl>
      <p className="muted evidence-foot">
        Steps 1, 3 and 4 were refused before any block, so only step 2 has a chain page. Full record:{" "}
        <a className="mono break-all" href={CONTROL_EVIDENCE_URL} target="_blank" rel="noreferrer">
          docs/evidence/act2-control-run.json
        </a>
      </p>
    </Panel>
  );
}
