import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { checkWallet, WalletCheckError, type RawReply, type WalletCheck as Result } from "../lib/api.js";
import { Term } from "./Term.js";
import { Button, EvidenceBox, Panel, Pill, PixelSpinner } from "./ui.js";

/** Quick client-side shape check; the server does the full bech32 checksum. */
const QOR_ADDRESS = /^qor1[02-9ac-hj-np-z]{38}$/;

const ERROR_COPY: Record<string, string> = {
  "bad-address": "That isn't a qor1 account address. Check for a typo: it starts with qor1 and is 42 characters long.",
  "network-unavailable": "Diana didn't answer, so there's no result. Nothing was guessed. Try again in a minute.",
  "server-unreachable": "Our server didn't answer. Free servers sleep when idle; it can take up to a minute to wake. Try again.",
  "rate-limited": "That's a lot of checks in a minute. Wait a moment and try again.",
  "not-configured": "The wallet check isn't set up on this server.",
  internal: "Something went wrong on our side. Nothing was claimed. Try again.",
};

const short = (a: string) => `${a.slice(0, 10)}…${a.slice(-4)}`;
const utc = (iso: string) => iso.replace("T", " ").slice(0, 19) + " UTC";

/**
 * "Is my wallet protected?" for any qor1 address: three plain answers read from
 * Diana through our server (read-only, nothing is signed), raw replies one tap away.
 */
export function WalletCheck({
  initialAddress,
  onProtect,
  protectHint,
  headingLevel = 2,
}: {
  initialAddress?: string | null;
  /** Where "not protected" sends people (the landing page links to Act 3). */
  onProtect?: () => void;
  /** Shown instead of the button when there's nowhere to send them (Act 3 itself). */
  protectHint?: string;
  headingLevel?: 2 | 3;
}) {
  const id = useId();
  const [address, setAddress] = useState(initialAddress ?? "");
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // A newly connected wallet fills the box, unless the visitor already typed something.
  useEffect(() => {
    if (initialAddress) setAddress((a) => a || initialAddress);
  }, [initialAddress]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const a = address.trim();
    setResult(null);
    if (!QOR_ADDRESS.test(a)) {
      setError({ code: "bad-address", message: "not a qor1 address" });
      setAnnouncement(ERROR_COPY["bad-address"]!);
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    setAnnouncement("Asking Diana about this address.");
    const slowTimer = setTimeout(() => setSlow(true), 6000);
    try {
      const r = await checkWallet(a);
      setResult(r);
      setAnnouncement(r.protected ? "Result: a post-quantum key is registered for this address." : "Result: no post-quantum key is registered for this address.");
    } catch (err) {
      const e2 = err instanceof WalletCheckError ? err : new WalletCheckError("internal", String(err));
      setError({ code: e2.code, message: e2.message });
      setAnnouncement(ERROR_COPY[e2.code] ?? e2.message);
    } finally {
      clearTimeout(slowTimer);
      setSlow(false);
      setBusy(false);
    }
  }

  const H = headingLevel === 2 ? "h2" : "h3";
  const invalid = error?.code === "bad-address";
  return (
    <section className="walletcheck" aria-labelledby={`${id}-title`}>
      <H id={`${id}-title`}>is my wallet protected?</H>
      <p className="walletcheck__lead">
        Paste any qor1 address. We read three things about it from Diana testnet. Nothing is signed and no wallet is needed.
      </p>
      <form className="walletcheck__form" onSubmit={submit} noValidate>
        <label htmlFor={`${id}-addr`} className="walletcheck__label">
          qor1 address
        </label>
        <div className="walletcheck__row">
          <input
            ref={inputRef}
            id={`${id}-addr`}
            className="walletcheck__input px mono"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="qor1…"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `${id}-err` : undefined}
          />
          <Button type="submit" variant="wallet" disabled={busy}>
            check
          </Button>
        </div>
      </form>

      {busy && (
        <div className="walletcheck__wait">
          <PixelSpinner label={slow ? "waking our server… up to a minute" : "asking the network…"} />
        </div>
      )}
      {error && (
        <p id={`${id}-err`} className="walletcheck__error mono">
          {ERROR_COPY[error.code] ?? error.message}
          {error.code !== "bad-address" && <span className="muted"> ({error.code}: {error.message})</span>}
        </p>
      )}
      {result && <Answers r={result} onProtect={onProtect} protectHint={protectHint} />}

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </section>
  );
}

function Answers({ r, onProtect, protectHint }: { r: Result; onProtect?: () => void; protectHint?: string }) {
  const pk = r.publicKey;
  const pq = r.pqcKey;
  const w = r.evmWindow;
  return (
    <Panel title={`diana's answer · ${short(r.address)}`} className="walletcheck__result">
      <p className={`walletcheck__verdict ${r.protected ? "lime" : "orange"}`}>
        {r.protected ? "second lock registered." : "no second lock registered yet."}
      </p>
      <ol className="walletcheck__answers">
        <li>
          <span className="walletcheck__q">public key exposed on chain?</span>
          {pk.exposed ? (
            <>
              <Pill tone="orange">yes</Pill>
              <span className="walletcheck__a">It&rsquo;s in the account record, because this address has signed before. A large quantum computer could work back from it to the classic key.</span>
            </>
          ) : pk.accountOnChain ? (
            <>
              <Pill tone="muted">not yet</Pill>
              <span className="walletcheck__a">The account exists but hasn&rsquo;t signed anything, so its public key isn&rsquo;t on chain. It will be after the first transaction.</span>
            </>
          ) : (
            <>
              <Pill tone="muted">no</Pill>
              <span className="walletcheck__a">Diana has never seen this address.</span>
            </>
          )}
        </li>
        <li>
          <span className="walletcheck__q">post-quantum key registered?</span>
          {pq.registered ? (
            <>
              <Pill tone="lime">yes</Pill>
              <span className="walletcheck__a">
                {pq.algorithm === "dilithium5" ? <Term name="ML-DSA-87" /> : pq.algorithm ?? "a PQC key"}
                {pq.sinceHeight ? `, since block ${pq.sinceHeight}` : ""}. Proof of possession:{" "}
                {pq.possessionProven === null ? "not reported" : pq.possessionProven ? "proven" : "not proven"}. Every transfer now needs this key too.
              </span>
            </>
          ) : (
            <>
              <Pill tone="orange">no</Pill>
              <span className="walletcheck__a">Transfers still need a post-quantum signature, but anyone holding the classic key could register their own key first and lock the owner out (act 2 shows it).</span>
            </>
          )}
        </li>
        <li>
          <span className="walletcheck__q">evm window open now?</span>
          {w.open ? (
            <>
              <Pill tone="orange">yes</Pill>
              <span className="walletcheck__a">
                While it&rsquo;s open, the EVM side accepts the classic key alone
                {w.remainingBlocks ? `: ${w.remainingBlocks} blocks` : ""}
                {w.remainingTxs ? `, ${w.remainingTxs} transactions left` : ""}. Keep windows short.
              </span>
            </>
          ) : (
            <>
              <Pill tone="muted">no</Pill>
              <span className="walletcheck__a">The EVM side won&rsquo;t take a classic-only transaction from this account right now.</span>
            </>
          )}
        </li>
      </ol>
      {pq.registered && (
        <p className="muted walletcheck__note">
          Diana can&rsquo;t say whose key it is. If you registered it with QoreX, it&rsquo;s yours; if not, someone else may have
          registered first.
        </p>
      )}
      {!r.protected &&
        (onProtect ? (
          <Button variant="quiet" arrow onClick={onProtect}>
            protect a wallet in act 3
          </Button>
        ) : protectHint ? (
          <p className="walletcheck__note">{protectHint}</p>
        ) : null)}
      <details className="walletcheck__raw">
        <summary>show raw responses</summary>
        <RawBox label="account" reply={r.raw.account} net={`${r.network.name} · ${r.network.chainId}`} />
        <RawBox label="post-quantum key" reply={r.raw.pqcKey} net={`${r.network.name} · ${r.network.chainId}`} />
        <RawBox label="evm window" reply={r.raw.evmWindow} net={`${r.network.name} · ${r.network.chainId}`} />
      </details>
      <p className="muted evidence-foot">checked {utc(r.checkedAt)} · read-only, nothing signed</p>
    </Panel>
  );
}

function RawBox({ label, reply, net }: { label: string; reply: RawReply; net: string }) {
  return (
    <div className="walletcheck__rawitem">
      <p className="walletcheck__rawhead mono">
        {label} · HTTP {reply.status} ·{" "}
        <a className="break-all" href={reply.url} target="_blank" rel="noreferrer">
          {reply.url.replace(/^https?:\/\//, "")}
        </a>
      </p>
      <EvidenceBox network={net} response={reply.body as object} />
    </div>
  );
}
