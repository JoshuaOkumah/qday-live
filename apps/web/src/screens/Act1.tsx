import { useEffect, useRef, useState } from "react";
import {
  TOY_CURVE as C,
  SimulatedLedger,
  addressOf,
  generateKeyPair,
  publicKeyFromAddress,
  recoverPrivateKeyAsync,
  signTransfer,
  type BsgsProgress,
  type SubmitResult,
} from "@qday/ecc-lab";
import { PixelIcon } from "../components/PixelIcon.js";
import { Button, EvidenceBox, ItemSlot, Pill } from "../components/ui.js";
import { useFocusOnMount } from "../lib/focus.js";
import { hex, num } from "../lib/format.js";
import { nextFrame, sleep, useReducedMotion } from "../lib/motion.js";

const START_BALANCE = 100;
const COIN_VALUE = 10; // one coin icon = 10 demo coins
const FORGED_TRANSFERS = 5;
const FORGED_AMOUNT = START_BALANCE / FORGED_TRANSFERS;

type Stage = "empty" | "ready" | "recovering" | "recovered" | "draining" | "drained" | "error";

interface Wallet {
  privateKey: bigint;
  address: string;
  attackerAddress: string;
}

interface Recovered {
  privateKey: bigint;
  babySteps: number;
  giantSteps: number;
  computeMs: number;
}

interface LogRow {
  label: string;
  amount: number;
  result: SubmitResult;
}

export const ACT1_CAPTION =
  "A laptop can only do this because the key is tiny. At real size this needs Shor's algorithm on a large quantum computer.";

export function Act1({ onNext }: { onNext: () => void }) {
  const reducedMotion = useReducedMotion();
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const ledgerRef = useRef<SimulatedLedger | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [stage, setStage] = useState<Stage>("empty");
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [progress, setProgress] = useState<BsgsProgress | null>(null);
  const [recovered, setRecovered] = useState<Recovered | null>(null);
  const [log, setLog] = useState<LogRow[]>([]);
  const [balance, setBalance] = useState(0);
  const [attackerBalance, setAttackerBalance] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  function createWallet() {
    abortRef.current?.abort();
    const owner = generateKeyPair(C);
    const attacker = generateKeyPair(C);
    const address = addressOf(C, owner.publicKey);
    const ledger = new SimulatedLedger(C);
    ledger.credit(address, START_BALANCE);
    ledgerRef.current = ledger;
    setWallet({ privateKey: owner.privateKey, address, attackerAddress: addressOf(C, attacker.publicKey) });
    setBalance(ledger.balanceOf(address));
    setAttackerBalance(0);
    setProgress(null);
    setRecovered(null);
    setLog([]);
    setError(null);
    setStage("ready");
    setAnnouncement(`Wallet created with ${START_BALANCE} demo coins.`);
  }

  async function recoverKey() {
    if (!wallet) return;
    const ac = new AbortController();
    abortRef.current = ac;
    setStage("recovering");
    setAnnouncement("Attack started. Recovering the private key from the public address.");
    try {
      // The attacker starts from the public address only.
      const publicKey = publicKeyFromAddress(C, wallet.address);
      const result = await recoverPrivateKeyAsync(C, publicKey, setProgress, {
        signal: ac.signal,
        // Paced one chunk per animation frame so you can watch it. The compute time shown is real.
        progressEvery: reducedMotion ? 16384 : 512,
        pause: reducedMotion ? undefined : nextFrame,
      });
      setRecovered(result);
      setStage("recovered");
      setAnnouncement(`Private key recovered: ${hex(result.privateKey)}.`);
    } catch (e) {
      if (ac.signal.aborted) return;
      setError(e instanceof Error ? e.message : String(e));
      setStage("error");
    }
  }

  async function drain() {
    const ledger = ledgerRef.current;
    if (!wallet || !recovered || !ledger) return;
    const ac = new AbortController();
    abortRef.current = ac;
    setStage("draining");
    const rows: LogRow[] = [];
    const push = (row: LogRow) => {
      rows.push(row);
      setLog([...rows]);
      setBalance(ledger.balanceOf(wallet.address));
      setAttackerBalance(ledger.balanceOf(wallet.attackerAddress));
    };
    const pace = () => (reducedMotion ? Promise.resolve() : sleep(550));

    // Control check: the ledger really verifies signatures — a tampered one is refused.
    const probe = await signTransfer(
      C,
      { from: wallet.address, to: wallet.attackerAddress, amount: FORGED_AMOUNT, nonce: ledger.nonceOf(wallet.address) },
      recovered.privateKey,
    );
    const tampered = { ...probe, signature: { r: probe.signature.r, s: (probe.signature.s % (C.n - 1n)) + 1n } };
    push({ label: "control: same transfer, tampered signature", amount: FORGED_AMOUNT, result: await ledger.submit(tampered) });
    await pace();

    for (let i = 1; i <= FORGED_TRANSFERS; i++) {
      if (ac.signal.aborted) return;
      const signed = await signTransfer(
        C,
        { from: wallet.address, to: wallet.attackerAddress, amount: FORGED_AMOUNT, nonce: ledger.nonceOf(wallet.address) },
        recovered.privateKey,
      );
      const result = await ledger.submit(signed);
      push({ label: `forged transfer ${i} of ${FORGED_TRANSFERS}`, amount: FORGED_AMOUNT, result });
      setAnnouncement(`Forged transfer ${i}: ${result.accepted ? "accepted" : `rejected, ${result.reason}`}.`);
      await pace();
    }
    setStage("drained");
    setAnnouncement(`Wallet balance is now ${ledger.balanceOf(wallet.address)}. Every forged transfer was accepted.`);
  }

  const lockOpen = recovered !== null;
  const coins = Math.round(balance / COIN_VALUE);
  const lastResult = log.at(-1)?.result;

  return (
    <main className="page act1">
      <h1 ref={headingRef} tabIndex={-1}>
        act 1 · break a wallet
      </h1>

      <p className="caption" role="note">
        {ACT1_CAPTION}
      </p>

      <div className="vaults">
        <ItemSlot
          title="classic wallet"
          status={
            wallet ? (
              <>
                <Pill tone={lockOpen ? "orange" : "neutral"}>lock 1 · {lockOpen ? "opened" : "closed"}</Pill>
                <Pill tone={balance === 0 && log.length > 0 ? "orange" : "neutral"}>
                  {balance} coins{balance === 0 && log.length > 0 ? " · drained" : ""}
                </Pill>
              </>
            ) : (
              <Pill tone="muted">no wallet yet</Pill>
            )
          }
        >
          <span className={`lock ${lockOpen ? "lock--popped" : ""}`}>
            <PixelIcon
              name={lockOpen ? "lock-open" : "lock-closed"}
              tone={lockOpen ? "orange" : wallet ? "neutral" : "muted"}
              size={56}
              label={lockOpen ? "lock opened" : "lock closed"}
            />
          </span>
          {wallet && (
            <span className="coins" aria-label={`${balance} demo coins`}>
              {Array.from({ length: coins }, (_, i) => (
                <PixelIcon key={i} name="coin" tone="neutral" size={18} />
              ))}
            </span>
          )}
        </ItemSlot>

        <ItemSlot
          title="attacker"
          status={
            <>
              <Pill tone={recovered ? "orange" : "muted"}>{recovered ? "has your private key" : "has your address"}</Pill>
              {attackerBalance > 0 && <Pill tone="orange">{attackerBalance} coins taken</Pill>}
            </>
          }
        >
          <PixelIcon name="key" tone={recovered ? "orange" : "muted"} size={56} label={recovered ? "stolen key" : "no key yet"} />
        </ItemSlot>
      </div>

      <section className="step" aria-labelledby="step-title">
        {stage === "empty" && (
          <>
            <h2 id="step-title">make a wallet</h2>
            <p>
              We&rsquo;ll create a real elliptic-curve wallet in your browser, on a deliberately tiny curve. It gets{" "}
              {START_BALANCE} demo coins on a <strong>simulated</strong> ledger (no real money, no network).
            </p>
            <div className="actions">
              <Button variant="primary" onClick={createWallet}>
                create wallet
              </Button>
            </div>
          </>
        )}

        {wallet && stage !== "empty" && (
          <dl className="kv">
            <dt>your address</dt>
            <dd className="mono">{wallet.address} <span className="muted">(public: anyone can see it)</span></dd>
            <dt>your private key</dt>
            <dd className="mono">
              {recovered ? hex(wallet.privateKey) : "hidden · only you have it"}
            </dd>
          </dl>
        )}

        {stage === "ready" && (
          <>
            <h2 id="step-title">the attacker sees your address</h2>
            <p>
              On this curve your address <em>is</em> your public key. The attacker copies it and works backwards to your
              private key.
            </p>
            <div className="actions">
              <Button variant="attack" onClick={recoverKey}>
                attack: recover the key
              </Button>
            </div>
          </>
        )}

        {stage === "recovering" && <RecoveryProgress progress={progress} />}

        {(stage === "recovered" || stage === "draining" || stage === "drained") && recovered && (
          <>
            <h2 id="step-title">{stage === "recovered" ? "key recovered" : stage === "drained" ? "wallet drained" : "draining…"}</h2>
            <dl className="kv">
              <dt>recovered key</dt>
              <dd className="mono key-found">{hex(recovered.privateKey)}</dd>
              <dt>matches yours?</dt>
              <dd className="mono">{recovered.privateKey === wallet?.privateKey ? "yes, exactly" : "no"}</dd>
              <dt>real compute time</dt>
              <dd className="mono">
                {num(Math.round(recovered.computeMs))} ms · {num(recovered.babySteps)} baby steps +{" "}
                {num(recovered.giantSteps)} giant steps
              </dd>
            </dl>
          </>
        )}

        {stage === "recovered" && (
          <>
            <p>With the key, the attacker can sign transfers that look exactly like yours.</p>
            <div className="actions">
              <Button variant="attack" onClick={drain}>
                sign forged transfers
              </Button>
            </div>
          </>
        )}

        {(stage === "draining" || stage === "drained") && (
          <>
            <ol className="txlog">
              {log.map((row, i) => (
                <li key={i} className={row.result.accepted ? "txlog--accepted" : "txlog--rejected"}>
                  <span>{row.label}</span>
                  <span>{row.amount} coins → attacker</span>
                  <Pill tone={row.result.accepted ? "orange" : "muted"}>
                    ledger: {row.result.accepted ? `accepted · tx ${row.result.txId}` : `rejected · ${row.result.reason}`}
                  </Pill>
                </li>
              ))}
            </ol>
            {lastResult && (
              <EvidenceBox network="local simulation (in your browser)" simulated response={lastResult}>
                <p className="muted">Exact response from the simulated ledger for the last transfer:</p>
              </EvidenceBox>
            )}
          </>
        )}

        {stage === "drained" && (
          <>
            <p>
              The ledger accepted every forged transfer because each carried a valid signature for your key. It refused the
              tampered one, so it <em>is</em> checking. It just can&rsquo;t tell you apart from someone holding your key.
            </p>
            <div className="actions">
              <Button variant="primary" onClick={onNext}>
                next: try it on qorechain
              </Button>
              <Button variant="quiet" onClick={createWallet}>
                run again
              </Button>
            </div>
          </>
        )}

        {stage === "error" && (
          <>
            <h2 id="step-title">the attack stopped</h2>
            <p>
              Something went wrong in your browser while recovering the key, so there is no result to show. Nothing was
              sent anywhere. Make a new wallet and try again.
            </p>
            <details>
              <summary>error details</summary>
              <p className="mono">{error}</p>
            </details>
            <div className="actions">
              <Button variant="primary" onClick={createWallet}>
                make a new wallet
              </Button>
            </div>
          </>
        )}
      </section>

      <details className="tech">
        <summary>the maths (technical)</summary>
        <dl className="kv">
          <dt>curve</dt>
          <dd className="mono">y² = x³ − 3x + {C.b.toString()} over F_p ({C.name})</dd>
          <dt>p</dt>
          <dd className="mono">{C.p.toString()} (2³² − 5)</dd>
          <dt>a, b</dt>
          <dd className="mono">−3, {C.b.toString()}</dd>
          <dt>G</dt>
          <dd className="mono">({C.G.x.toString()}, {C.G.y.toString()})</dd>
          <dt>n = order of G</dt>
          <dd className="mono">{C.n.toString()} (prime, 32 bits, cofactor {C.h.toString()})</dd>
        </dl>
        <p>
          Signatures are standard ECDSA over SHA-256. The attack is baby-step giant-step: store j·G for j &lt; m = ⌈√n⌉
          (65,536 points), then step Q − i·(m·G) until it hits the table. That gives d = i·m + j in about 2√n group
          operations.
        </p>
        <p>
          Real wallets use secp256k1, where n ≈ 2²⁵⁶. The same classical method would need about 2¹²⁸ steps, which is
          far beyond any classical computer. Shor&rsquo;s algorithm on a large, fault-tolerant quantum computer could
          solve it efficiently. That machine doesn&rsquo;t exist yet; the threat is that it might.
        </p>
      </details>

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </main>
  );
}

function RecoveryProgress({ progress }: { progress: BsgsProgress | null }) {
  const m = progress && progress.phase !== "found" ? progress.total : 65536;
  const worstCase = 2 * m;
  let done = 0;
  let label = "starting…";
  let searchedBelow = 0n;
  if (progress?.phase === "baby") {
    done = progress.done;
    label = `step 1 · building a table of ${num(progress.total)} baby steps (j·G)`;
  } else if (progress?.phase === "giant") {
    done = progress.total + progress.done;
    searchedBelow = progress.searchedBelow;
    label = `step 2 · giant steps: checking Q − i·(m·G) against the table`;
  }
  const pct = Math.min(100, Math.round((done / worstCase) * 100));
  return (
    <>
      <h2 id="step-title">recovering the private key…</h2>
      <p className="muted">{label}</p>
      <div
        className="bar"
        role="progressbar"
        aria-label="key recovery work done (worst case)"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <span style={{ width: `${pct}%` }} />
      </div>
      <dl className="kv">
        <dt>keys ruled out</dt>
        <dd className="mono ticker" aria-hidden="true">
          {hex(0n)} – {hex(searchedBelow)}
        </dd>
        <dt>of all keys</dt>
        <dd className="mono">{((Number(searchedBelow) / Number(C.n)) * 100).toFixed(1)}%</dd>
      </dl>
    </>
  );
}
