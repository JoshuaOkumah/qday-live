# Threat model

What Q-Day Live defends, what it shows, which test or on-chain record covers each claim, and where the limits are. Every chain result referenced here is in [onchain-evidence.md](onchain-evidence.md), and anyone can re-check it with `npm run verify:evidence` (read-only, no keys).

**Assets:** account control (the classic secp256k1 key and, once registered, the ML-DSA-87 key of a `qor1…` account), the account's funds (`uqor`), and the survivor record in `SurvivorRegistry` on Diana's EVM (`0x5052F70e70b69B88906A9C3870c0b5B06E87f29a`), which is a public pointer to a visitor's hybrid transaction.

## Threats

| Threat | What Q-Day Live shows or does about it | Test or evidence | Limit |
|---|---|---|---|
| **Classic-key thief, before Q-Day** (key leaked by ordinary means) | Act 2, live: on an account with a registered ML-DSA-87 key, Diana refuses the thief's classic-only key swap (code 234) and transfer (code 20). Even without a key, classic-only transfers are refused (code 8). | Live run `AE88CD062CD174B635DFB42C1EAEE5D916763CF3368E749A4465C090A7A179EE` and earlier run `C7B6539C4FDDF71C35F1D853402F8C94AB66F2F7689D041EC11AD4A044E9F861` ([record](evidence/act2-takeover-refused-run.json)); `verify:evidence` check 5; `apps/server/test/act2.test.ts`; `e2e/acts.spec.ts` ("the badge appears only after Diana's refusal arrives") | Refused at CheckTx, so the refusals have no block record; the replies are kept verbatim. The thief is the Q-Day Live server, holding the demo account's classic key. |
| **Quantum attacker on exposed public keys** | Act 1 shows the shape of the attack: a private key recovered from a public key, then forged transfers accepted. The wallet check says whether an address's public key is on chain. | `packages/ecc-lab/test/ledger.test.ts` ("forgery: key recovered from the public address drains the wallet to 0"), `bsgs.test.ts`; `e2e/acts.spec.ts` (act 1); `e2e/wallet.spec.ts` | Act 1 is a local simulation on a 32-bit toy curve, broken with a classical shortcut (baby-step giant-step). No real key was broken and no quantum computer was used. At real size this needs Shor's algorithm on a large quantum computer. |
| **Registration race / takeover** | Diana accepts exactly one message with the classic key alone: the first ML-DSA-87 key registration. Act 2's left vault shows a real takeover of an account with no key; the right vault shows the same move refused on a protected account. The wallet check says "at risk" and offers "add your second lock". | Takeover `A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07` (code 0, block 10947277), then the owner refused (codes 20 and 234): [control run](evidence/act2-control-run.json); `verify:evidence` check 4 (classic-only, and the registered key is the thief's); `e2e/wallet.spec.ts` (at-risk verdict) | One recorded run, not repeated per visitor: it burns the account it runs on. Diana can't say who registered a key, so the wallet check can't either. |
| **Forged or tampered signature** | Act 3 shows "protected" only when QoreSign's `inspectTransaction` verifies the ML-DSA-87 layer against the signer's registered key (tier `pqc`). The evidence checker flips one byte of a real signature in memory and requires verification to fail. | `verify:evidence` check 1 and control ("tampered signature rejected"); `apps/server/test/act3.test.ts` ("each rule can fail on its own"); `packages/ecc-lab/test/ecdsa.test.ts`, `ledger.test.ts` (tampered signatures rejected on the toy curve) | Verification uses QoreSign and Diana's view of the registered key; a later key rotation would make an old layer read as unverified. |
| **Malicious or compromised Q-Day Live server** (it holds the verifier key and the Act 2 thief keys) | Every result links to Diana's own record, so nothing depends on trusting the server's word. `verify:evidence` reads the chain directly. The record is only a pointer: the proof is the visitor's native hybrid transaction, which the server can't forge. | `verify:evidence` (all checks); `contracts/test/SurvivorRegistry.ts` (only the verifier can record; one record per tx hash; only the owner rotates the verifier) | A compromised server could show a false result in the app, or write false survivor records with the verifier key. The verifier is also the contract owner. |
| **Replay of an old proof** | The memo must carry this visit's session nonce (`QDAYLIVE v1 <nonce>`), each session accepts one protected tx, and the contract records each tx hash once. | `apps/server/test/act3.test.ts` ("other session's memo" fails; "one protected tx per session"); `contracts/test/SurvivorRegistry.ts` ("records each tx hash only once") | Sessions live in server memory. The nonce binds a tx to a visit, not to a person's identity. |
| **EVM lane is classic-only** | QoreChain gates every EVM tx behind a hybrid-signed authorisation window (`MsgOpenEVMWindow`). The server opens its window only right before recording, with configured limits (`VERIFIER_WINDOW_BLOCKS`, `VERIFIER_WINDOW_TXS`). The wallet check flags an open window. | Hybrid window tx `A560A3A82A9549250E7E86D4D14848AD36B5684E303E7CD20E11D0BD02071DF3` (tier `pqc`); `e2e/acts.spec.ts` ("act 2 details state the EVM window limit honestly"); `e2e/wallet.spec.ts` | While a window is open, the classic key alone can send EVM transactions within its limits. The survivor record lives on this lane. |
| **ML-DSA is young** | Uses ML-DSA-87 (FIPS 204), which Shor's algorithm does not break, and says so without calling anything "unbreakable". | README "Honest limits" | Well studied, but with far less time in the field than elliptic curves. Implementation bugs, side channels and future cryptanalysis are out of scope. |
| **Testnet only** | Everything runs on Diana (`qorechain-diana`, EVM chain id 9800). | `verify:evidence` preflight checks the chain ids | Test QOR has no value. Mainnet behaviour may differ. |

## Keys the Q-Day Live server holds

| Key | Where | Can do | Can't do |
|---|---|---|---|
| Act 2 demo account's classic key | Server env (`ACT2_DEMO_PRIVATE_KEY`) | Play the thief: sign classic-only transfers and key swaps | Move the demo account's funds or swap its key: Diana refuses both |
| Act 2 thief's ML-DSA-87 recovery code | Server env (`ACT2_THIEF_RECOVERY_CODE`) | Supply the thief's key for the swap attempt | Nothing on its own; it is kept so the demo account would stay recoverable if Diana ever accepted the swap |
| SurvivorRegistry verifier key | Server env (`VERIFIER_PRIVATE_KEY`, `VERIFIER_PQC_RECOVERY_CODE`) | Open a hybrid-signed EVM window and record survivors | Change a visitor's native hybrid transaction |

Keys live only in the host's environment settings and git-ignored local files, never in the repo.

## What Q-Day Live doesn't show

- That any real key was broken, or when Q-Day will come.
- That QoreChain is "unbreakable": only that it requires an ML-DSA-87 signature, which Shor's algorithm does not break.
- Anything about a visitor's identity or intent: the server checks a transaction's shape and signatures.
- Anything about QoreChain beyond what Q-Day Live sends and reads on Diana.
