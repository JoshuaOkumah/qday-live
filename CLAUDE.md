# Q-Day Live — project guide for Claude Code

Read this whole file before doing anything. It is the plan, the rules and the design system for this repo. If something here conflicts with what you assume, this file wins. If something is missing or unclear, ask Joshua; do not guess.

## 1. What this is

**Q-Day Live** is Joshua's entry for the QoreChain "Build Before Q-Day" hackathon, **Quantum Pass track only**.

- Deadline: **2 December 2026, 23:59 UTC**. The repo becomes read-only after that.
- Builder: Joshua (solo, student, Windows + VS Code, also uses GitHub Codespaces).
- One-line pitch: *Watch a crypto wallet get broken, then watch QoreChain stop the same attack, then protect your own wallet in one click.*

**The problem.** Most crypto wallets are protected by one lock: a classic elliptic-curve signature. A large quantum computer running Shor's algorithm can recover a private key from its public key, and public keys are already visible on-chain. QoreChain adds a second lock (an ML-DSA-87 / Dilithium-5 post-quantum signature) to native transactions, but nobody can *see* a second lock, so "quantum-safe" sounds like a slogan.

**What we build.** A short, guided web experience in three acts that makes the threat and the protection visible, on real infrastructure, in about two minutes.

## 2. Quantum Pass requirements (all must be provable in the README)

1. Scaffold with **create-qorechain-dapp** (official templates: `fullstack-web` for the app, `hardhat` for the contract). The organisers detect the kits, so keep the template structure recognisable.
2. **Connect QoreX** (QoreChain's wallet).
3. **Deploy on testnet** (Diana).
4. Complete **at least one hybrid-signed transaction**.

Submission also needs: public GitHub repo, MIT licence, README, featured/cover image, a video of 3 minutes or less, and the testnet addresses used. Organisers check commits made during the event, so **commit small and often** with clear messages.

## 3. The three acts

### Act 1 · Break (runs locally in the browser, no wallet)

- Create a real elliptic-curve wallet on a **deliberately tiny textbook curve** (short Weierstrass, prime field of roughly 2^24–2^32, prime-order group). Show the curve parameters on screen.
- The wallet "holds" 100 demo coins in a **local simulated ledger** (clearly labelled as a simulation).
- On "attack": recover the private key from the public key using **baby-step giant-step** (or Pollard's rho), animating progress, then sign a forged transfer with the recovered key. The simulated ledger verifies the ECDSA signature, accepts it, and the balance drains to 0.
- Always visible caption: *"A laptop can only do this because the key is tiny. At real size this needs Shor's algorithm on a large quantum computer."*
- Use `BigInt`. No crypto libraries needed for the tiny curve; write it in `packages/ecc-lab` with full unit tests (point add/double, scalar mult, sign/verify, key recovery, forgery accepted, tampered signature rejected).

### Act 2 · Try it on QoreChain (real Diana testnet, no wallet needed by the visitor)

- A **demo account** on Diana has a registered ML-DSA-87 key. The server holds its classic secp256k1 key (env var, never committed) and plays the "attacker who already broke the classic key".
- The server builds a `MsgSend` (1 uqor to a fixed attacker address) signed **classically only** — no post-quantum signature attached — and broadcasts it to Diana.
- Show Diana's **exact response** (code, raw_log, txhash if any) in the evidence box. The refusal must come from the chain, never from our code.
- ✅ **Confirmed on Diana (27 Nov):** a classic-only `MsgSend` from an account with a registered PQC key is refused at CheckTx with `code 20 · codespace pqc · "account qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s has a registered PQC key and must include the hybrid signature extension (hybrid mode: required): hybrid PQC signature required"`, txhash `E5B544E4A1200D966DBC25B40DC40416BFD7617FFA159495618B125988431A22` (never in a block, no fee charged). Details in `docs/onchain-evidence.md`. The UI still shows whatever the chain really returns: **if it ever accepts one, show that honestly and tell Joshua immediately** — never fake a refusal.
- ✅ **Updated 29 Nov:** the headline Act 2 attack is now the **takeover**: the thief signs `MsgRegisterPQCKeyV2` (its own ML-DSA-87 key) with the classic key only; Diana refuses it on the protected account (`code 234 · pqc`), while the transfer refusal (code 20) sits in the details. The left vault shows one recorded control-group run where the same registration on an account with no key was accepted (code 0). Message: "without a second lock, the thief adds theirs; with one, they can't". On QoreChain the threat is the takeover, not a classic-key drain (Act 1's drain is the labelled toy wallet). The thief's key comes from `ACT2_THIEF_RECOVERY_CODE` (env only).
- Rate-limit Act 2 per visitor; cache the latest real result so judges never wait on a slow network, but label cached results with their time and hash.

### Act 3 · Protect yourself (real, needs QoreX)

- Visitor connects **QoreX** and approves one transaction: a `MsgSend` of 1 uqor to their own address, memo `QDAYLIVE v1 <sessionNonce>`, via `qorexSignAndBroadcast`. QoreX attaches the hybrid (classic + ML-DSA-87) signature.
- The server reads it back with `inspectTransaction` and only shows "protected" when `code === 0`, `pqLayer.present && pqLayer.verified`, tier is `pqc`, and the memo nonce matches the session.
- Then the server's verifier key records the survivor (address + txhash) in the `SurvivorRegistry` contract on Diana's EVM. If the recording fails, the act still succeeds but says "not yet recorded" with a retry — never claim "recorded" before the receipt.
- End screen: lime "survived q-day" badge, the tx hash linking to the chain record, and a share card (nice-to-have).

## 4. Tech facts (verified earlier — do not invent anything beyond these)

**Network (testnet "Diana")**

- Cosmos chain id `qorechain-diana`; EVM chain id `9800` (hex `0x2648`).
- REST `https://api-testnet.qore.host` · RPC `https://rpc-testnet.qore.host` · EVM `https://evm-testnet.qore.host`
- Denom `uqor`. Faucet: `https://dashboard.qorechain.io/faucet`. Address prefix `qor1…`.
- Native lane carries hybrid signatures (secp256k1 + ML-DSA-87). The EVM lane is classic-only.
- Every EVM tx needs the account's ML-DSA-87 key registered plus an open **EVM authorisation window**, opened by a hybrid-signed `MsgOpenEVMWindow`. The hardhat template's `scripts/window.ts` does this.

**`@qorechain/qorex-types` 0.1.0** (wallet access in the browser)

- `getQorexNative()` — returns the provider only if it exposes `getKey` and `signDirect`.
- `hasCapability(...)`.
- `qorexSignAndBroadcast({ chainId, messages: [{ typeUrl, value }], memo /* ≤256 bytes */, gasLimit })` → `{ txHash, code, height?, shield: "shielded" | "pending" | "downgraded" | "classical" }`.
- `window.qorex.evm.request({ method: "eth_chainId" })` → `0x2648` on testnet.
- Errors: `4001` user declined; `4100` not authorised (`pqc-key-missing`); a chain mismatch message contains "does not match the active network".
- **`signArbitrary` is present but refused in current builds — do not use it.**

**`@qorechain/qoresign` 0.2.0** (server-side verification)

- From `@qorechain/qoresign/network`: `inspectTransaction({ rest, chainId, txhash })` → `{ txhash, code, memo, signer: { address }, pqLayer: { present, verified, reason }, tier: "pqc" | "enrollment" | "shake" | "classical", height }`.
- Also `verifyMessageWithChain(...)` and offline helpers (`deriveClassicalKey`, `addressFromPublicKey`, `signMessage`, `verifyMessage`, `verifyHybridTx`).
- Encode `MsgSend` with `cosmjs-types`. **Do not import `@qorechain/sdk` into the web bundle** (it added 2.9 MB last time).

**Already on-chain (from Joshua's earlier work)**

- Deployer account: `qor1akrult2udv80u6qmtr6wr5e0w74nchl6qh5q4h` (has a registered ML-DSA-87 key). **Not** used for Act 2 (see section 14).
- Example hybrid tx (MsgOpenEVMWindow, `hybrid_mode: required`, verified): `9DD781F95686D29EB378DD03863507C7485534FBCDC5EB3BC18115474DE13280`.

**Prior code you may reuse:** `https://github.com/JoshuaOkumah/tracerun` (an earlier, abandoned Snake entry). Useful pieces: `apps/web/src/lib/wallet.ts` (QoreX connect, MsgSend via cosmjs-types, error classification), `apps/web/src/lib/api.ts` (retry on tx-not-found for ~45 s), `apps/server/src/chain.ts` (ChainAdapter around qoresign), `apps/server/src/app.ts` patterns (Express 5, cors allow-list, express-rate-limit, sessions with nonces), `contracts/` (Hardhat 3 + viem, verifier-only registry, tests). Copy and adapt; do not copy anything Snake-related.

## 5. Repo layout

```
qday-live/
  apps/web/          Vite + React + TypeScript (from create-qorechain-dapp fullstack-web)
  apps/server/       Express 5 API: sessions, Act 2 attacker, Act 3 verification, contract recording
  packages/ecc-lab/  tiny-curve ECC, BSGS key recovery, forgery (pure TS, BigInt, tested)
  contracts/         Hardhat 3 + viem (from create-qorechain-dapp hardhat): SurvivorRegistry.sol
  CLAUDE.md  README.md  LICENSE (MIT)  .gitignore  package.json (npm workspaces)
```

- Tests: `node:test` + `tsx` for packages and server; Hardhat tests for contracts; Playwright + axe-core for one end-to-end pass and accessibility.
- `.env` files are **never committed**. Provide `.env.example` for each app.
- Windows note: Joshua's laptop has Smart App Control, which blocked Hardhat's native binary ("An Application Control policy has blocked this file"). If you hit that, stop and tell him to run that part in GitHub Codespaces. **Never suggest turning off Smart App Control.**

### Server API (suggested)

- `GET /api/health`
- `POST /api/sessions` → `{ sessionId, nonce }`
- `POST /api/act2/attack` → the chain's real response for the classic-only broadcast (+ cached-result metadata)
- `POST /api/act3/verify` `{ sessionId, txHash }` → inspectTransaction result + recording status
- `GET /api/survivors` → count + recent (nice-to-have)

### Contract: `SurvivorRegistry.sol`

- `record(address survivorEvm, string qorAddress, bytes32 txHash)` — only the verifier can call; one record per txHash.
- `isRecorded(bytes32)`, `count()`, `setVerifier`, `transferOwnership`, an event per record.
- Deploy with Hardhat Ignition to Diana after opening the EVM window. **Ask Joshua before any deploy or any transaction that spends test QOR**, and print the address and tx hash for the README.

## 6. Honesty rules (non-negotiable)

- Never say we broke a real key. Act 1 breaks a tiny key with a classical shortcut, and the screen says so.
- Never call QoreChain "unbreakable". Say it requires a NIST post-quantum signature (ML-DSA-87) that Shor's algorithm does not break.
- Never fake a chain result. Every "rejected", "confirmed", "protected", "held" or "recorded" appears **only after** the real response, with its hash/link.
- State the limits in the README: the EVM lane is classic-only; ML-DSA-87 is young; Act 1 is a local simulation on a toy curve.
- No invented endpoints, wallet methods or package exports. If an API isn't listed above or in the installed package's types, check the types/docs first and tell Joshua what you found.

## 7. Design system: Retro Vault Arcade

**Idea:** it looks like a retro game inventory screen, so people want to try it, but everything that proves something is in plain, readable monospace. The core image is two vaults side by side: a classic wallet with one lock, and a QoreChain wallet with two.

**Colours** (CSS custom properties)

| Token | Hex | Use |
|---|---|---|
| `--bg` | `#090D0C` | page |
| `--surface` | `#151D19` | cards, pills, nav |
| `--slot-outer` / `--slot-inner` | `#3A423D` / `#4E5852` | bevelled item-slot frames |
| `--slot-safe-outer` / `--slot-safe-inner` | `#56613A` / `#6E7A47` | QoreChain slot frame |
| `--lime` | `#D6FF5F` | safe / held, main button, survived badge |
| `--orange` | `#FF704F` | broken / attack, drained balance, attacker steps |
| `--teal` | `#55D9C2` | chain evidence, tx links |
| `--text` / `--muted` | `#E8EEE9` / `#89978D` | body / captions |

Colour always matches meaning: lime is never used for an attack; orange is never used for safety.

**Type** (self-hosted via Fontsource)

- **Pixelify Sans**, lowercase: headings, buttons, nav, slot titles only.
- **IBM Plex Mono**: body, numbers, addresses, hashes, network responses. Anything a judge might verify is in this font.

**Components**

- **Item slot:** double bevelled frame (3px outer, 2px inner) holding pixel art. The QoreChain slot uses the olive frame and gets a round lime badge on top when it holds.
- **Pixel art:** only five pieces, inline SVG on a 12×14 grid with `shape-rendering="crispEdges"`: open lock, closed lock, key, coin, laurel badge.
- **Pills:** small rounded tags for status ("lock 1 · opened", "100 QOR · safe").
- **Evidence box:** teal-bordered monospace box: network name, the exact response, tx hash linking to the chain record.
- **Buttons:** chunky, with a darker 3–4px bottom edge so they look pressable. One lime primary button per screen; the wallet button is off-white. Exception: the landing page may repeat the lime **start** button (top and bottom) when the two are at least a full screen apart, so only one is ever on screen.
- **Act nav:** floating bottom bar "1 · break", "2 · try", "3 · protect", showing the current act.
- **Game frame (console):** every screen sits in one framed console with a header bar: pixel logo `q-day live` on the left; act counter (`act 1/3`) and a status pill on the right (`local simulation`, later `diana testnet`). The screen area has the dot grid.
- **Inventory cell:** the item slot, drawn as a square cell with a bevel inside the inner frame (light top-left, shade bottom-right). Art is large (~96px on laptop). Under the art, small **item cells** show a stack counter (coin `×100`); the counter bumps when it changes.
- **Dialogue box (story only):** RPG text box with a `guide` speaker tag, one line at a time. Rules: a **show all** button (remembered for the visit); keyboard next via the next button (Enter/Space) or → anywhere; actions on screen are never blocked by unread lines; **proof never goes in a dialogue box**. Keys, hashes, chain/ledger responses and curve parameters live in panels, never in the dialogue (see "Proof" under Copy & UX for what must stay visible).
- **Panel:** plain framed box with a small muted pixel title, used for proof (keys, ledger log, curve parameters, evidence).
- **Block progress:** 24-segment pixel bar for real progress only.
- **Key digits:** 8 hex tiles. While searching they show the real search bound; when found they lock in left to right.
- **Stage (phones):** the two cells plus the act caption stay pinned at the top while the user scrolls, in compact form, so the big moment is always on screen.
- **Dot grid:** 2px dots every 16px at 4% of `--text`, only inside the console screen. Must stay faint: every text colour keeps AA contrast on a dot (worst case `--muted` 5.97:1).
- **Notched corners:** every rectangular box (console, cells, item cells, panels, dialogue, evidence, buttons, nav, progress, digit tiles) uses the same 2-step pixel stair (`--notch`, 3px; 2px on small parts) via the shared `.px` / `.box` classes. Pills and the survived badge are the only round shapes. Focus rings on clipped elements are drawn inside the element.
- No gradients, glows, glassmorphism, 3D coins or generic "Web3" styling.

**Motion**

- Act 1: key digits tick in as the real recovery runs; the left shackle pops open only when recovery finishes; a subtle screen shake (±2px, ~0.3s) when the lock breaks; coins hop from the wallet cell to the attacker cell, only after the ledger accepted each transfer.
- Act 2: the second lock gives a short shake; the badge drops in only after Diana's real response arrives.
- Blinking (the "press start" ▶, the next ▶) is a soft fade, never a hard flash.
- Respect `prefers-reduced-motion`: shake, blinking, coin flights and digit lock-in are fully off (instant state changes instead).

**States (never fake)**

- Waiting: pixel spinner + "asking the network…" — never a result.
- Chain unreachable: grey slot, "network unavailable", link to recorded past evidence.
- QoreX missing → explain what QoreX is + install link. Wrong network → "switch QoreX to testnet (Settings → Use testnet)". Declined (4001) → calm retry. `pqc-key-missing` (4100) → explain the one-time key registration.

**Copy & UX**

- First screen: "watch a wallet get broken. then watch qorechain stop it." + one lime "start" button.
- Plain words first, technical *explanations* one tap away. One action per screen. Clear "next".
- **Proof: short form always visible, details one tap away.** Every result shows its short proof without a click: the real result line, the tx hash linking to the chain record, and a one-line summary (e.g. "6/6 checks passed", "recovered the tiny 32-bit key …"). The full detail (all checks, key tiles, ledger log, curve maths) may sit behind a labelled toggle ("show the maths", "show verification details"). **A failing check or an error is never hidden behind a toggle**, and Diana's raw reply in Act 2 stays visible.
- Mobile-first; works on a phone and a laptop. Keyboard accessible, visible focus, AA contrast, axe-clean.

## 8. Build plan

| Day | Goal |
|---|---|
| Fri 27 Nov | Scaffold repo, ecc-lab + Act 1 with tests, design tokens, UI polish pass. Clinic 16:30 UTC (Act 2 question). |
| Sat 28 Nov | Act 2 on Diana (adapter + real response). |
| Sun 29 Nov | Act 3 with QoreX + contract deploy + recording. |
| Mon 30 Nov | Go live (Vercel + Render), error states, mobile, accessibility. **Feature freeze at end of day.** |
| Tue 1 Dec | Polish, README, screenshots, cover image. |
| Wed 2 Dec | Video (≤3 min) and submit. |

**Must have:** Acts 1–3 working, live public link, mobile layout, clear errors, accessibility check, README, video.
**Nice to have:** survivors counter, share card.
**Cut:** accounts, databases beyond a JSON file, a second wallet, anything Snake.

## 9. README outline (judges read it in ~2 minutes)

1. Problem in two sentences. 2. One screenshot + live link. 3. How it works (three-acts diagram). 4. On-chain proof: contract address, deploy tx, example hybrid tx, example Act 2 response. 5. How to run it. 6. Honest limits, credits, and an AI-assistance note (built with help from Claude).

## 10. Hackathon rules of thumb (from an 18× international hackathon winner)

- **Polish beats features.** Three acts that feel finished beat five that feel rough. When short on time, cut scope, never quality.
- **Judge-friendly flow.** No signup, no account, no install to understand the point. Acts 1 and 2 work with zero setup; only Act 3 asks for QoreX, and explains it.
- **Clean error states everywhere.** No blank screens, raw stack traces or endless spinners. Every failure says what happened and what to do next.
- **Distinctive, not generic.** No default component-library look, no AI-template hero sections, no purple gradients. Follow section 7.
- **README with one great screenshot** at the top and a live link. Judges skim.
- **Build in public.** Joshua posts progress on X with #BuildBeforeQDay. At the end of each day, give him one screenshot-worthy moment and a two-line post draft.
- **Disclose AI assistance** honestly in the README.

## 11. Hosting (the live link judges click)

- **Web:** Vercel (static Vite build). **Server:** Render or Railway (Node, Express). Ask Joshua which accounts he has before choosing.
- Server secrets (demo account key, verifier key) live only in the host's environment settings.
- Free hosts sleep. Mitigate: the web app shows cached real evidence instantly while the server wakes, and `/api/health` is pinged before Act 2 starts.
- Go live on **30 Nov** at the latest, then test the live link on a phone and a laptop every day after.

## 12. Definition of done

**Each act is done when:**

- It works end to end on the live link, on a phone and a laptop.
- Every loading, empty, error and success state exists and is designed (not default text).
- Tests pass, axe reports 0 violations, and reduced motion works.
- Every claim on screen links to evidence (tx hash, contract address, curve parameters).

**Final polish checklist (30 Nov – 1 Dec)**

- [ ] First screen explains the app in one line; a stranger understands it in 10 seconds.
- [ ] Full run (all three acts) takes about 2 minutes.
- [ ] Consistent spacing, fonts and colours on every screen; no leftover template text, logos or console errors.
- [ ] Page title, favicon and social preview image (Open Graph) set.
- [ ] Works with a slow or offline network (cached evidence + clear notice).
- [ ] QoreX missing / wrong network / declined / key not registered each tested by hand.
- [ ] Lighthouse: performance and accessibility both 90+ on mobile.
- [ ] No secrets in the repo history (`git log -p` check) and `.env.example` files complete.

**Submission checklist (by 2 Dec, 23:59 UTC)**

- [ ] Public repo, MIT LICENSE, README following section 9.
- [ ] Featured/cover image (1200×630, the two vaults).
- [ ] Video ≤3 min: 0:00 problem · 0:20 Act 1 · 1:00 Act 2 with real hash · 1:50 Act 3 with QoreX · 2:40 why it matters + link.
- [ ] Testnet addresses listed: contract, deployer/verifier, demo account, example txs.
- [ ] Kits detected in My space (push, then "Check again").
- [ ] Submitted on the hackathon site before the deadline, with a few hours to spare.

**If we fall behind:** drop in this order: share card → survivors counter → contract recording in Act 3 (keep the deployed contract) → animations beyond the core lock/coin moments. Never drop: the honesty rules, error states, the live link, README or video.

## 13. How to work with Joshua

- Explain what you're about to do in a sentence, then do it. Keep explanations short and plain.
- Run tests after each change; don't leave the build red.
- Commit after each working step with a clear message.
- Ask before: deploying, spending test QOR, deleting files, adding big dependencies, or changing the design system.
- Never print, log or commit private keys or recovery codes. If Joshua pastes one, tell him to regenerate it.

## 14. Decisions (27 Nov)

- **Repo:** `https://github.com/JoshuaOkumah/qday-live` (public). Local working copy lives at `C:\dev\qday-live`, **not** in OneDrive (OneDrive locks `node_modules` and would upload `.env` secrets).
- **Hosting:** web on **Vercel**, server on **Render**.
- **EVM window:** the server reopens it **by itself, only right before recording** a survivor (never on a timer), so it spends test QOR only when needed. If reopening or recording fails, Act 3 still succeeds and says "not yet recorded" with a retry.
- **Act 2 demo account:** a **fresh, throwaway** account, not the deployer. Funded from the faucet; its ML-DSA-87 key registered once via the hardhat template's window script. Its classic key lives only in `apps/server/.env` (and Render's env settings). Joshua creates it; ask before any step that spends its QOR.
