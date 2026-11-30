# Threat model

What Q-Day Live protects, who it defends against, what it shows and what it doesn't, and where it asks you to trust it. Every chain result referenced here is in [onchain-evidence.md](onchain-evidence.md) and can be re-checked with `npm run verify:evidence`.

## Assets

| Asset | Where it lives | Why it matters |
|---|---|---|
| **Account control** | The right to sign for a `qor1…` account: its classic secp256k1 key and, once registered, its ML-DSA-87 key | Whoever controls both locks controls the account, including who may change the second lock later |
| **Funds** | The account's `uqor` balance on Diana | On QoreChain a transfer needs both signatures once a key is registered, and classic-only transfers are refused even without one (`code 8`, "classical fallback is disabled") |
| **The survivor record** | `SurvivorRegistry` on Diana's EVM (`0x5052F70e70b69B88906A9C3870c0b5B06E87f29a`) | A public pointer to a visitor's hybrid-signed transaction. The proof is the native transaction; the record only points to it |

## Attackers

**1 · Classic-key thief, before Q-Day.** Has the classic key through ordinary means (a leaked seed, malware, a bad backup). On an account **with** a registered ML-DSA-87 key, the thief can't move funds (`code 20`) or swap the key (`code 234`). On an account **without** one, the thief can't move funds directly either, but can register their own ML-DSA-87 key with the classic signature alone (`code 0`), and the owner is then locked out. Act 2 shows both, on Diana.

**2 · Classic-key thief, after Q-Day.** The same thief, except the classic key came from a quantum computer running Shor's algorithm on a public key. The outcome is identical to attacker 1: the second lock decides. This is why the registration race matters before Q-Day, not after.

**3 · Quantum attacker on exposed public keys.** A public key appears on chain once an account signs. A large enough quantum computer could recover the classic private key from it. That gives attacker 2's position against every account that ever signed. ML-DSA-87 is designed to resist Shor's algorithm; it does not depend on the hardness that Shor breaks. Act 1 shows the classical shape of this attack on a deliberately tiny key.

**4 · A malicious or compromised Q-Day Live server.** The server holds the Act 2 thief keys and the SurvivorRegistry verifier key (see below). It can't forge Diana's replies to anyone who checks them independently: every hash is public, and `npm run verify:evidence` reads the chain directly. It could show a visitor a false result in the app, which is why every result links to the chain's own record.

## The registration race

Diana accepts exactly one message with the classic key alone: registering the first ML-DSA-87 key (`MsgRegisterPQCKeyV2`). After that, changing the key needs the registered key's own signature (`code 234`: "PQC key maintenance from a keyed account needs the hybrid signature").

So whoever registers first owns the second lock. For the owner, registering early (QoreX does it once) closes the door. For a thief with the classic key, registering first is a takeover. The recorded control run shows exactly this on a fresh account: transfer refused (code 8), thief's registration accepted (code 0, `A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07`), then the owner's transfer and re-registration refused (codes 20 and 234).

The wallet check can tell that a key is registered, not who registered it. Diana doesn't record whose key it is.

## What Q-Day Live demonstrates

- On Diana, an account with a registered ML-DSA-87 key refuses a classic-only key swap (code 234) and a classic-only transfer (code 20), live, at CheckTx.
- On Diana, an account without one accepts a classic-only key registration by whoever holds the classic key (code 0, one recorded run).
- A visitor's QoreX transaction carries a verified ML-DSA-87 layer (tier `pqc`), read back with QoreSign's `inspectTransaction`.
- On a toy curve, recovering a private key from a public key with a classical search, then forging accepted signatures.

## What it doesn't demonstrate

- **No real key was broken.** Act 1 is a local simulation on a 32-bit toy curve, broken with a classical shortcut (baby-step giant-step). Nobody can do that classically at real size; at real size it needs Shor's algorithm on a large quantum computer.
- **No quantum computer was used**, and nothing here shows when Q-Day will come.
- **QoreChain is not "unbreakable".** It requires a NIST post-quantum signature (ML-DSA-87, FIPS 204) that Shor's algorithm does not break. That is a claim about one known attack, not about every possible attack.
- **ML-DSA is young:** well studied, but with far less time in the field than elliptic curves. Implementation bugs, side channels and future cryptanalysis are out of scope.
- **The server-side checks prove a transaction's shape, not the visitor's intent or identity.**

## Trust in the Q-Day Live server

| Key | Held by | Can do | Can't do |
|---|---|---|---|
| Act 2 demo account's classic key | Server env (`ACT2_DEMO_PRIVATE_KEY`) | Play the thief: sign classic-only transfers and key swaps | Move the demo account's funds or swap its key: Diana refuses both |
| Act 2 thief's ML-DSA-87 recovery code | Server env (`ACT2_THIEF_RECOVERY_CODE`) | Supply the thief's key for the swap attempt | Nothing on its own. It is kept so the demo account would stay recoverable if Diana ever accepted the swap |
| SurvivorRegistry verifier key | Server env (`VERIFIER_PRIVATE_KEY`, `VERIFIER_PQC_RECOVERY_CODE`) | Open an EVM window (hybrid-signed) and record survivors | Record without the verifier role; change a visitor's native transaction |

Keys live only in the host's environment settings and git-ignored local files, never in the repo. The verifier is also the contract owner, so a stolen verifier key could write false survivor records or change the verifier. That is why the record is only a pointer: the evidence is the visitor's native hybrid transaction, which the server can't forge.

## The EVM lane

QoreChain gates every EVM transaction behind a hybrid-signed authorisation window (`MsgOpenEVMWindow`), but the EVM transaction itself carries a secp256k1 signature only. While a window is open, the account's classic key alone can send EVM transactions within the window's limits. The server opens its window only right before recording, with the block and transaction limits set in its config (`VERIFIER_WINDOW_BLOCKS`, `VERIFIER_WINDOW_TXS`). The wallet check flags an open window.

## Scope

Testnet only (Diana, `qorechain-diana`). Test QOR has no value. The threat model covers what Q-Day Live shows and runs, not QoreChain as a whole.
