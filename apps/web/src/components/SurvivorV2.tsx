import { useEffect, useState } from "react";
import { ApiError, getV2Status, prepareV2, recordV2, type V2Outcome, type V2Prepared } from "../lib/api.js";
import { classify, signSurvivorRecord, WalletError, type WalletIssue } from "../lib/wallet.js";
import { Term } from "./Term.js";
import { Button, Panel, Pill, PixelSpinner } from "./ui.js";

const EVM_RPC_NOTE = "Diana's EVM has no explorer page for this yet; anyone can read the receipt with eth_getTransactionReceipt on https://evm-testnet.qore.host.";

type State =
  | { at: "idle" }
  | { at: "preparing" }
  | { at: "signing"; prepared: V2Prepared }
  | { at: "relaying"; prepared: V2Prepared }
  | { at: "done"; prepared: V2Prepared; outcome: V2Outcome }
  | { at: "wallet-issue"; prepared?: V2Prepared; issue: WalletIssue }
  | { at: "server-issue"; prepared?: V2Prepared; code: string; message: string };

const WALLET_COPY: Partial<Record<WalletIssue["kind"], string>> = {
  declined: "You declined in QoreX, so nothing was signed. Try again whenever you're ready.",
  "no-message-signing":
    "Your QoreX build doesn't offer message signing (signArbitrary) yet, so this step can't run. Your protection and the V1 record above still stand.",
  "not-installed": "QoreX isn't available on this page any more. Reopen it in QoreX and try again.",
};

/**
 * V2 (feature flag on the server): the survivor signs their own record with their ML-DSA-87 key,
 * and SurvivorRegistryV2 verifies that signature on chain. Shown only when the server relays V2;
 * otherwise nothing renders and V1 stays the live path.
 */
export function SurvivorV2({ sessionId, address }: { sessionId: string; address: string }) {
  const [enabled, setEnabled] = useState(false);
  const [state, setState] = useState<State>({ at: "idle" });

  useEffect(() => {
    let live = true;
    void getV2Status().then((s) => live && setEnabled(s.configured));
    return () => {
      live = false;
    };
  }, []);

  if (!enabled) return null;

  async function run() {
    let prepared: V2Prepared | undefined;
    try {
      setState({ at: "preparing" });
      prepared = await prepareV2(sessionId);
      setState({ at: "signing", prepared });
      const sig = await signSurvivorRecord(address, prepared.message);
      setState({ at: "relaying", prepared });
      const outcome = await recordV2(sessionId, sig);
      setState({ at: "done", prepared, outcome });
    } catch (e) {
      if (e instanceof ApiError) setState({ at: "server-issue", prepared, code: e.code, message: e.message });
      else setState({ at: "wallet-issue", prepared, issue: e instanceof WalletError ? e.issue : classify(e) });
    }
  }

  const prepared = "prepared" in state ? state.prepared : undefined;
  const busy = state.at === "preparing" || state.at === "signing" || state.at === "relaying";

  return (
    <Panel title="v2 · survivor record the contract checks" className="v2">
      <p className="v2__why">
        The contract checks your post-quantum signature itself, so our server can&rsquo;t fake it.
      </p>

      {state.at === "done" ? (
        <Outcome outcome={state.outcome} prepared={state.prepared} />
      ) : (
        <>
          <p className="v2__lead">
            One more QoreX prompt: sign your survivor record with your <Term name="ML-DSA-87" /> key. It&rsquo;s a message, not a
            transaction, so it costs you nothing. Our server only relays it and pays the gas; SurvivorRegistryV2 reads your
            registered key from the chain and verifies the signature itself.
          </p>
          {busy ? (
            <PixelSpinner
              label={state.at === "signing" ? "waiting for QoreX…" : state.at === "relaying" ? "asking the contract…" : "reading the record text from the contract…"}
            />
          ) : (
            <Button variant="wallet" arrow onClick={run}>
              {state.at === "idle" ? "sign your survivor record" : "try again"}
            </Button>
          )}
        </>
      )}

      {state.at === "wallet-issue" && (
        <p className="v2__issue mono" role="alert">
          {WALLET_COPY[state.issue.kind] ?? ("detail" in state.issue ? state.issue.detail : state.issue.kind)}
        </p>
      )}
      {state.at === "server-issue" && (
        <p className="v2__issue mono" role="alert">
          {state.code === "busy"
            ? "The V1 record for this transaction is still being written. Try again in a few seconds."
            : state.code === "server-unreachable"
              ? "Our server didn't answer. Nothing was recorded. Try again in a moment."
              : `Nothing was recorded: ${state.message}`}
          <span className="muted"> ({state.code})</span>
        </p>
      )}

      {prepared && (
        <details className="v2__signed">
          <summary>what you sign</summary>
          <p className="mono break-all v2__msg">{prepared.message}</p>
          <p className="muted">
            QoreX signs <span className="mono">qorechain-msg-v1|{prepared.chainId}|</span> followed by this text. The contract rebuilds the
            same bytes from its own address, your account, your nonce and this transaction, so a signature can&rsquo;t be reused.
          </p>
        </details>
      )}
    </Panel>
  );
}

function Outcome({ outcome, prepared }: { outcome: V2Outcome; prepared: V2Prepared }) {
  if (outcome.status === "refused") {
    return (
      <div className="v2__result">
        <p>
          <Pill tone="orange">refused by the contract</Pill>
        </p>
        <p className="mono" role="alert">
          SurvivorRegistryV2 said <strong>{outcome.error}</strong>
          {outcome.args.length ? `(${outcome.args.join(", ")})` : ""}. It was checked with a simulated call, so nothing was sent and
          nothing was recorded.
        </p>
      </div>
    );
  }
  if (outcome.status === "already-recorded") {
    return (
      <p className="mono">
        <Pill tone="lime">already recorded</Pill> SurvivorRegistryV2 already has a verified record for this transaction.
      </p>
    );
  }
  return (
    <div className="v2__result">
      <p>
        <Pill tone="lime">verified on chain by the contract</Pill>
      </p>
      <dl className="kv">
        <dt>v2 record tx</dt>
        <dd className="mono break-all">{outcome.evmTxHash}</dd>
        <dt>block</dt>
        <dd className="mono">{outcome.blockNumber}</dd>
        <dt>contract</dt>
        <dd className="mono break-all">{outcome.contract}</dd>
        <dt>for tx</dt>
        <dd className="mono break-all">{prepared.nativeTxHash}</dd>
        <dt>account</dt>
        <dd className="mono break-all">
          {prepared.qorAddress} <span className="muted">= {outcome.event.account}</span>
        </dd>
        <dt>nonce · survivor no.</dt>
        <dd className="mono">
          {outcome.event.nonce} · {outcome.event.index}
        </dd>
      </dl>
      <p className="muted evidence-foot">{EVM_RPC_NOTE}</p>
    </div>
  );
}
