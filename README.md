# Q-Day Live

[![CI](https://github.com/JoshuaOkumah/qday-live/actions/workflows/ci.yml/badge.svg)](https://github.com/JoshuaOkumah/qday-live/actions/workflows/ci.yml) [![Live check](https://github.com/JoshuaOkumah/qday-live/actions/workflows/live-check.yml/badge.svg)](https://github.com/JoshuaOkumah/qday-live/actions/workflows/live-check.yml)

![Q-Day Live: a classic wallet with its one lock broken, next to a QoreChain wallet whose second, post-quantum lock holds](docs/cover.png)

**Watch a crypto wallet get broken. Then watch QoreChain stop the thief. Then protect your own wallet in one click.**

Q-Day Live doesn't just describe the takeover risk: Diana accepted a real takeover in a recorded control run ([`A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07)) and refused the same move on a protected account (code 234).

**Live: [https://qday-live.vercel.app](https://qday-live.vercel.app)** · about 2 minutes · Acts 1 and 2 need no wallet

**Demo video (2:32): [https://youtu.be/BOPaZ8oQlkQ](https://youtu.be/BOPaZ8oQlkQ)**

<a href="https://youtu.be/BOPaZ8oQlkQ"><img src="https://i.ytimg.com/vi/BOPaZ8oQlkQ/maxresdefault.jpg" alt="Watch the Q-Day Live demo video on YouTube (2:32)" width="640"></a>

QoreChain "Build Before Q-Day" hackathon · **Quantum Pass** track · built by Joshua Okumah, a student at **FUTO** (Federal University of Technology, Owerri)

## On-chain evidence at a glance

Diana testnet (`qorechain-diana`, EVM chain id 9800). Native transactions and accounts link to Diana's public REST API. No working Diana EVM explorer page was found for these hashes, so EVM items come with an RPC read command below the table.

| What | Full hash / address |
|---|---|
| **Act 3 · hybrid-signed self-transfer** (ML-DSA-87 + classic, signed in QoreX), block 10858954 | [`F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD) |
| **SurvivorRegistry** on Diana EVM (chain id 9800) | `0x5052F70e70b69B88906A9C3870c0b5B06E87f29a` (RPC: `eth_getCode`, below) |
| SurvivorRegistry deploy tx (EVM, block 10857956) | `0x8c9865dfed401fafab6abb7b3562060dac7f949bcb10fd33da48b3d65d990fc5` (RPC: receipt, below) |
| Survivor record for the Act 3 tx (EVM, block 10858961) | `0x5e305a5fcbf6a65785db2a01f89b0f035a22d908304b0836000444a2129af8b5` (RPC: receipt, below) |
| **SurvivorRegistryV2** on Diana EVM: verifies the survivor's own ML-DSA-87 signature on chain (pqcKeyStatus 0x0A02 + pqcVerify 0x0A01), block 11107972 | `0xAC961C0097815F871a3EeA809C4d190e659d5824` (RPC: `eth_getCode`, below) |
| SurvivorRegistryV2 deploy tx (EVM) | `0xe383ed0ca7556f91aeb0eb18b85e53ea565b10388646030735f410026176e0d4` (RPC: receipt, below) |
| **Act 3 · V2 run:** hybrid self-transfer in QoreX, block 11108287 | [`3B465CBFCACAB2A9A425B2A8B050F8A589EC854FD606A6FB0F2B6236BF4ACE08`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/3B465CBFCACAB2A9A425B2A8B050F8A589EC854FD606A6FB0F2B6236BF4ACE08) |
| **Act 3 · V2 record**, verified by the contract: the survivor signed it in QoreX with their ML-DSA-87 key, block 11108312 | `0x054a53726925660500257ec8d946cbba3e7a3ff463eb1ab7c0e04667df69a33b` (RPC: receipt, below) |
| **Act 2 · takeover accepted** on an account with no PQC key (recorded control run, code 0), block 10947277 | [`A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07) |
| **Act 2 · key swap refused** on a keyed account (code 234, codespace `pqc`; refused before any block, so there is no chain record) | [`AE88CD062CD174B635DFB42C1EAEE5D916763CF3368E749A4465C090A7A179EE`](docs/evidence/act2-swap-refused-run.json) (saved reply) |

EVM read commands (any machine with `curl`):

```sh
# SurvivorRegistry has code
curl -s -X POST https://evm-testnet.qore.host -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"eth_getCode","params":["0x5052F70e70b69B88906A9C3870c0b5B06E87f29a","latest"]}'
# deploy tx receipt: status 0x1, contractAddress 0x5052…
curl -s -X POST https://evm-testnet.qore.host -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"eth_getTransactionReceipt","params":["0x8c9865dfed401fafab6abb7b3562060dac7f949bcb10fd33da48b3d65d990fc5"]}'
# survivor record receipt: status 0x1, to 0x5052…
curl -s -X POST https://evm-testnet.qore.host -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"eth_getTransactionReceipt","params":["0x5e305a5fcbf6a65785db2a01f89b0f035a22d908304b0836000444a2129af8b5"]}'
# V2 has code
curl -s -X POST https://evm-testnet.qore.host -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"eth_getCode","params":["0xAC961C0097815F871a3EeA809C4d190e659d5824","latest"]}'
# V2 deploy receipt: status 0x1, contractAddress 0xac961c00…
curl -s -X POST https://evm-testnet.qore.host -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"eth_getTransactionReceipt","params":["0xe383ed0ca7556f91aeb0eb18b85e53ea565b10388646030735f410026176e0d4"]}'
# V2 record receipt: status 0x1, a SurvivorVerified log naming 0xb13b68f8… (qor1kyak37…)
curl -s -X POST https://evm-testnet.qore.host -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"eth_getTransactionReceipt","params":["0x054a53726925660500257ec8d946cbba3e7a3ff463eb1ab7c0e04667df69a33b"]}'
```

Every live Act 2 run sends a new transaction, so every refusal has its own hash. The proof table below and the app's recorded fallback use an earlier run, [`C7B6539C4FDDF71C35F1D853402F8C94AB66F2F7689D041EC11AD4A044E9F861`](docs/evidence/act2-takeover-refused-run.json) (29 Nov, 04:26 UTC); the screenshot is a later live run, `AE88CD06…` (29 Nov, 15:11 UTC). Both are real, with the same code 234 refusal, and both are in [docs/onchain-evidence.md](docs/onchain-evidence.md).

### Check our evidence yourself

No wallet, no keys, no `.env`: the checker only reads Diana's public REST API and EVM RPC, and takes every expected value from [`docs/evidence/`](docs/evidence) and the Hardhat Ignition record. It exits 0 only if every check passes, and includes controls that flip one byte of a real ML-DSA-87 signature in memory (the Act 3 hybrid tx's, and the survivor's V2 record signature) and require it to be rejected.

```sh
git clone https://github.com/JoshuaOkumah/qday-live && cd qday-live && npm ci && npm run verify:evidence
```

Real output, run on 2026-12-01 (21:06 UTC):

```
Q-Day Live · evidence check (read-only)
network: qorechain-diana · REST https://api-testnet.qore.host · EVM https://evm-testnet.qore.host (chain id 9800)
expected values: docs/evidence/*.json and contracts/ignition/deployments/{chain-9800,survivor-registry-v2-diana}

PASS     1   Act 3 hybrid tx F699BE1B…0EDD (QoreSign inspectTransaction)
             ✓ code 0
             ✓ in block 10858954
             ✓ ML-DSA-87 layer present
             ✓ algorithm ML-DSA-87
             ✓ layer verified against the signer's registered key
             ✓ tier pqc
             ✓ signer qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3
PASS     2   SurvivorRegistry 0x5052F70e70b69B88906A9C3870c0b5B06E87f29a
             ✓ contract code exists (2269 bytes, eth_getCode)
PASS     3a  deploy tx 0x8c9865…0fc5
             ✓ receipt found
             ✓ status success
             ✓ block 10857956
             ✓ created the SurvivorRegistry address
PASS     3b  survivor record tx 0x5e305a…f8b5
             ✓ receipt found
             ✓ status success
             ✓ block 10858961
             ✓ sent to SurvivorRegistry
PASS     4   Act 2 takeover A2E3C34E…1E07 on qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt
             ✓ found on Diana
             ✓ code 0 (accepted)
             ✓ in block 10947277
             ✓ MsgRegisterPQCKeyV2
             ✓ signed classic-only (one secp256k1 signature, no ML-DSA-87 layer)
             ✓ account qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt
             ✓ registered key is the thief's (starts c1848676ab928bff, as recorded)
RECORDED 5   Act 2 key swap refused AE88CD06…79EE
             RECORDED · refused before any block, code 234, see docs/evidence/act2-swap-refused-run.json
             ✓ saved reply: code 234
             ✓ codespace pqc
             ✓ height 0 (refused at CheckTx)
             "account qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s has a registered PQC key; register and migrate need its hybrid signature: PQC key maintenance from a keyed account needs the hybrid signature"
PASS     6   demo account qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s
             ✓ ML-DSA-87 key registered now (live)
             ✓ algorithm ML-DSA-87
             key type hybrid · proof of possession proven

PASS     control control: one byte of the Act 3 ML-DSA-87 signature flipped in memory
             control: tampered signature rejected ✓ (invalid_signature)

SurvivorRegistryV2 (the contract verifies the survivor's own ML-DSA-87 signature)

PASS     7   SurvivorRegistryV2 0xAC961C0097815F871a3EeA809C4d190e659d5824
             ✓ contract code exists (4777 bytes)
             ✓ code equals the compiled artifact in the repo
             ✓ wired to Diana's PQC precompiles 0x…0a01 / 0x…0a02
             ✓ deploy tx 0xe383ed…e0d4 succeeded in block 11107972
PASS     8   V2 record 0x054a53…a33b for qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3
             ✓ receipt: success in block 11108312, sent to V2
             ✓ the contract's SurvivorVerified event names 0xB13B68f851Bc7d8212dFfC6bd51eF31D0A17E418 (= qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3)
             ✓ event: native tx 3B465CBF…CE08, nonce 0, survivor no. 1
             ✓ the contract's stored record matches
             ✓ the key that verified is the account's registered ML-DSA-87 key (pqcKeyStatus, live)
             ✓ native tx 3B465CBF…CE08: code 0, block 11108287, tier pqc, ML-DSA-87 verified (QoreSign)

PASS     control control: one byte of the recorded V2 ML-DSA-87 signature flipped in memory
             ✓ pqcVerify (0x…0a01) accepts the real recorded signature over the contract's own bytes (4627 B signature)
             ✓ pqcVerify rejects it with one byte flipped
             ✓ recordSurvivor simulated with the tampered signature: reverts AlreadyRecorded (the contract refuses a recorded tx before it checks the signature)
             control: tampered signature rejected ✓

ALL CHECKS PASSED · 11/11 · checked 2026-12-01T21:06:18.146Z
```

It also runs daily in the [Live check](.github/workflows/live-check.yml) workflow.

---

## The problem

Most crypto wallets are protected by one lock: an elliptic-curve signature. A large quantum computer running Shor's algorithm could recover a private key from its public key, and public keys are already visible on-chain. QoreChain adds a second lock (an ML-DSA-87 post-quantum signature), but nobody can *see* a second lock, so "quantum-safe" sounds like a slogan. Q-Day Live makes both the threat and the protection visible, on real infrastructure.

![Act 2 on the live site: without a second lock the thief adds theirs; with one, Diana refuses the classic-signed key swap](docs/screenshot-act2.png)

## How it works: three acts

```mermaid
flowchart LR
  A["<b>1 · break</b><br/>in your browser<br/>tiny curve, real ECDSA<br/>key recovered, toy wallet drained"] --> B["<b>2 · try</b><br/>Diana testnet<br/>thief has the classic key<br/>no second lock: thief adds theirs<br/>second lock: swap refused"]
  B --> C["<b>3 · protect</b><br/>your QoreX wallet<br/>hybrid-signed 1 uqor to yourself<br/>6 checks, then you sign your record<br/>the contract verifies it on chain"]
```

| Act | What happens | What is real |
|---|---|---|
| **1 · break** | A wallet is created on a deliberately tiny textbook curve (32-bit prime order). The attacker recovers the private key from the public address with baby-step giant-step, then signs forged transfers; the simulated ledger verifies each ECDSA signature, accepts them, and the balance drains to 0 (a tampered signature is refused as a control). | Real ECDSA maths and a real key-recovery search, all local. The ledger is a labelled simulation. The screen always says: *a laptop can only do this because the key is tiny; at real size it needs Shor's algorithm.* |
| **2 · try** | On QoreChain a transfer needs a post-quantum signature too, so the classic key alone can't move funds (Diana refuses it). The real threat is a **takeover**: whoever holds the classic key registers their own ML-DSA-87 key first. Two vaults, same thief (the server, holding both classic keys). Right: an account with a registered ML-DSA-87 key; the thief tries to swap in their own key with the classic signature only, then tries a transfer. Left (control group): an account that never registered a key. | Right, live: Diana's reply verbatim, `code 234 · pqc · "…register and migrate need its hybrid signature"` for the key swap, and `code 20 · pqc · "hybrid PQC signature required"` for the transfer (in the details). Left: one real recorded run (29 Nov), every reply verbatim: transfer refused (code 8), the thief's key registration accepted (code 0), the owner's send and re-registration refused (codes 20 and 234). Without a second lock, the thief adds theirs; with one, they can't. |
| **3 · protect** | You connect QoreX and approve one `MsgSend` of 1 uqor to yourself. QoreX adds the ML-DSA-87 signature. The server reads the tx back with QoreSign's `inspectTransaction` and shows "protected" only if all six checks pass. Then you **sign your survivor record** in QoreX with your ML-DSA-87 key, and **`SurvivorRegistryV2` verifies that signature itself, on chain**: it reads your registered key from the `pqcKeyStatus` precompile (0x0A02), rebuilds the signed bytes itself (tag, chain id, contract, your account, your nonce, the tx hash) and requires `pqcVerify` (0x0A01) to return true. The server only relays and pays gas; no owner or verifier role can write a V2 record. | Your real hybrid transaction and a real contract-verified record. "Verified on chain by the contract" appears only from the contract's own event in a successful receipt. V1's server-written record (`SurvivorRegistry`) still runs alongside as the historical record. |

The six Act 3 checks: in a block with code 0 · ML-DSA-87 layer present · verified against your registered key · security tier `pqc` · memo carries this visit's nonce · exactly 1 uqor from you to you.

**Is my wallet protected?** On the landing page and in Act 3, paste any `qor1` address and get three plain answers read from Diana (through the server, because Diana's REST API sends no CORS headers; read-only, nothing signed): is its public key exposed on chain, is a post-quantum key registered (with proof of possession when Diana reports it), and is an EVM window open right now. The raw replies are one tap away; not protected links to Act 3.

## On-chain proof (Diana testnet, `qorechain-diana` / EVM 9800)

| What | Value |
|---|---|
| **SurvivorRegistry** contract | `0x5052F70e70b69B88906A9C3870c0b5B06E87f29a` (RPC: `eth_getCode`, [commands above](#on-chain-evidence-at-a-glance)) |
| Contract deploy tx (EVM) | `0x8c9865dfed401fafab6abb7b3562060dac7f949bcb10fd33da48b3d65d990fc5` (RPC: receipt, [commands above](#on-chain-evidence-at-a-glance)) |
| Deployer = verifier (server) | [`qor1weadd6hmg9ckkjqrrd5ccva5lvszh35qcj9ech`](https://api-testnet.qore.host/qorechain/pqc/v1/account/qor1weadd6hmg9ckkjqrrd5ccva5lvszh35qcj9ech) · `0x767Ad6EaFB41716b48031b698C33b4Fb202Bc680` (same key; RPC: `eth_getTransactionCount`) |
| **Hybrid-signed tx via QoreX** (Act 3, first real visitor run) | [`F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD): tier `pqc`, ML-DSA-87 verified |
| Its survivor record (EVM) | `0x5e305a5fcbf6a65785db2a01f89b0f035a22d908304b0836000444a2129af8b5` (RPC: receipt, [commands above](#on-chain-evidence-at-a-glance)) |
| EVM window the server opened just before recording (hybrid) | [`A560A3A82A9549250E7E86D4D14848AD36B5684E303E7CD20E11D0BD02071DF3`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/A560A3A82A9549250E7E86D4D14848AD36B5684E303E7CD20E11D0BD02071DF3) |
| Act 2 demo account (ML-DSA-87 registered) | [`qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s`](https://api-testnet.qore.host/qorechain/pqc/v1/account/qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s) |
| Act 2 takeover attempt on the protected account (classic-signed key swap) | `code 234 · codespace pqc · PQC key maintenance from a keyed account needs the hybrid signature` · txhash [`C7B6539C4FDDF71C35F1D853402F8C94AB66F2F7689D041EC11AD4A044E9F861`](docs/evidence/act2-takeover-refused-run.json) (refused before any block; link is the saved reply) |
| Act 2 classic-only transfer, Diana's answer | `code 20 · codespace pqc · hybrid PQC signature required` · txhash [`E5B544E4A1200D966DBC25B40DC40416BFD7617FFA159495618B125988431A22`](docs/onchain-evidence.md#first-live-act-2-attack-27-nov-2026-1456-utc) (refused before any block; link is the saved reply) |
| Act 2 control group: thief registers their own key with the classic key only | [`A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07) on [`qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt`](https://api-testnet.qore.host/qorechain/pqc/v1/account/qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt) (code 0); the owner is then refused (codes 20, 234). [Full run](docs/evidence/act2-control-run.json) |

Every hash, address and verbatim response, with how each was produced: **[docs/onchain-evidence.md](docs/onchain-evidence.md)**.

### Quantum Pass requirements

| Requirement | Where |
|---|---|
| Scaffolded with **create-qorechain-dapp** | `apps/web` from the `fullstack-web` template, `contracts` from the `hardhat` template (0.14.0); [folders, commit and command](#scaffolded-with-create-qorechain-dapp) |
| **Connect QoreX** | Act 3: `@qorechain/qorex-types` (`getKey`, `qorexSignAndBroadcast`), [`apps/web/src/lib/wallet.ts`](apps/web/src/lib/wallet.ts) |
| **Deploy on testnet** | `SurvivorRegistryV2` (contract-verified, [deployment record](contracts/ignition/deployments/survivor-registry-v2-diana)) and V1 `SurvivorRegistry` ([deployment record](contracts/ignition/deployments/chain-9800)) on Diana, each deployed with Hardhat Ignition after a hybrid-signed EVM window |
| **Hybrid-signed transaction** | `F699BE1B…` and `3B465CBF…` above (QoreX), plus every EVM window the server opens; and an ML-DSA-87 message signature from QoreX verified on chain by V2 |

### Scaffolded with create-qorechain-dapp

Both starters were generated with `create-qorechain-dapp` 0.14.0 and kept in their own folders with their structure:

| Folder | Template | What it does here |
|---|---|---|
| [`apps/web`](apps/web) | `fullstack-web` | The web app: connects QoreX and sends the hybrid-signed transaction in Act 3 ([`src/lib/wallet.ts`](apps/web/src/lib/wallet.ts)) |
| [`contracts`](contracts) | `hardhat` | `SurvivorRegistry.sol`, its tests, the Ignition deploy, and the template's EVM-window helper ([`scripts/window.ts`](contracts/scripts/window.ts)) |

The generated output, unmodified, is commit [`bc67573`](https://github.com/JoshuaOkumah/qday-live/commit/bc67573) ("scaffold apps/web (fullstack-web) and contracts (hardhat) with create-qorechain-dapp 0.14.0", network preset `testnet`). The full command line wasn't saved; with the CLI's documented flags, it is:

```sh
npx create-qorechain-dapp@0.14.0 apps/web --template fullstack-web --network testnet
npx create-qorechain-dapp@0.14.0 contracts --template hardhat --network testnet
```

A scaffolder doesn't stay in the dependency files, so the hackathon page lists this kit as "Declared" (its FAQ says jurors check it by hand).

## Use it as a tool

The wallet check also runs from the terminal or CI: read-only, keyless, no server needed (it asks Diana's public REST API directly), with the same verdict wording as the web app (shared code in [`packages/wallet-check`](packages/wallet-check)).

```sh
npm run check:wallets -- qor1… qor1…          # one line per account, then a summary
npm run check:wallets -- --file accounts.txt   # one address per line
npm run check:wallets -- --json qor1…          # for scripts
```

Exit code **1 if any account is at risk**, so it can gate CI or a daily job: see [docs/ci-wallet-check.md](docs/ci-wallet-check.md) for a ready-to-copy GitHub Actions workflow.

Real run on Diana (1 Dec 2026), the Act 2 accounts and the first Act 3 wallet:

```
PROTECTED   qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s
            protected: this account has its own second lock (ML-DSA-87).
            key since block 10855188 · proof of possession proven
PROTECTED   qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt
            protected: this account has its own second lock (ML-DSA-87).
            key since block 10947277 · proof of possession proven
UNKNOWN     qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv
            unknown: Diana has no record of this address, so there’s nothing to judge yet.
PROTECTED   qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3
            protected: this account has its own second lock (ML-DSA-87).
            key since block 10842706 · proof of possession proven

4 checked · 3 protected · 0 at risk · 0 not signed yet · 1 unknown · 0 not checked
note: Diana can’t say whose key it is. If you registered it with QoreX, it’s yours; if not, someone else may have registered first.
exit 0: nothing at risk
```

The second account shows why that note is always printed: it is Act 2's control account, and the key it reads as "protected" is **the thief's**, registered with the stolen classic key in the recorded takeover. A registered key means the race is over, not that you won it.

## Run it yourself

Needs Node 20.11+.

```sh
npm install
npm test                 # ecc-lab (25) + wallet-check CLI (9) + server (63) + survivor-card (14) unit tests
npm run check:wallets -- qor1…   # read-only wallet check from the terminal (exit 1 if any account is at risk)
npm run verify:evidence  # read-only re-check of the on-chain evidence on Diana (no keys needed)
npm run test:contracts   # SurvivorRegistry V1 + V2 (Hardhat, mock precompiles) and V2 read-only against Diana's real precompiles
npm run test:e2e         # Playwright + axe on laptop and phone sizes (50)
npm run test:live        # short check of the live site, API and Diana (also runs daily in GitHub Actions)
npm run dev              # web on http://localhost:5173
npm run dev:server       # API on http://localhost:8787 (copy apps/server/.env.example to .env)
```

Act 1 works with no server. Act 2 needs a demo account with a registered ML-DSA-87 key; Act 3 recording needs a verifier account and the registry address. Every variable is described in [`apps/server/.env.example`](apps/server/.env.example). Keys live only in local `.env` files and the host's environment settings, never in the repo.

```
apps/web/          Vite + React + TypeScript (create-qorechain-dapp fullstack-web)
apps/server/       Express 5: Act 2 attacker, Act 3 verification + recording, survivors counter
packages/ecc-lab/  tiny-curve ECDSA, baby-step giant-step key recovery, simulated ledger (pure TS, BigInt)
contracts/         Hardhat 3 + viem (create-qorechain-dapp hardhat): SurvivorRegistry.sol
```

Hosting: web on Vercel, API on Render's free plan (it sleeps when idle; the app wakes it on the first screen and falls back to the recorded evidence if the network is down).

## Honest limits

- **Act 1 is a local simulation on a toy curve.** It breaks a 32-bit key with a classical shortcut. I did not break a real key, and nobody can do that classically at real size.
- **QoreChain is not "unbreakable".** It requires a NIST post-quantum signature (ML-DSA-87, FIPS 204) that Shor's algorithm does not break. ML-DSA is young: well studied, but with far less time in the field than elliptic curves.
- **The EVM lane is classic-only.** QoreChain gates every EVM transaction behind a hybrid-signed authorisation window, but the EVM transaction itself carries a secp256k1 signature. The V2 record's *transaction* is sent by my relayer under that rule; what makes it trustworthy is the survivor's ML-DSA-87 signature inside it, which the contract verifies through the PQC precompiles.
- **What I trust my server for, and what I no longer do.** V1 records (`SurvivorRegistry`) are written by my server's verifier key, so they are only as honest as my server. V2 records can't be written without the survivor's own ML-DSA-87 signature: my server relays and pays gas, nothing more. V1 stays as the historical record, and its first-run evidence (`F699BE1B…`) is unchanged.
- **V2 checks a signature, not the native lane.** The contract verifies that the account's registered ML-DSA-87 key signed "I survived with native tx X". It doesn't read the native tx itself; my server's six checks and `verify:evidence` do that, against Diana's REST API.
- **Act 2's thief is my server.** It holds the demo account's classic key to simulate "the classic key has been broken". The refusals are Diana's. The thief's ML-DSA-87 key for the swap attempt comes from a recovery code kept in the server's env, so the demo account would stay recoverable if Diana ever accepted it.
- **Act 2's left vault is one recorded run** (29 Nov 2026), not live: the takeover permanently burns the account it runs on. Every reply in it is Diana's, verbatim, and the takeover tx is on chain. The script that made it is in the repo.
- **A registered key isn't proof it's yours.** The wallet check can tell that a post-quantum key is registered, not who registered it; Act 2's control group shows why that matters. Register yours (QoreX does it once) before anyone else can.
- The survivors counter reads `SurvivorRegistry` events and leaves out my own test account; it counts wallets, not people.
- Testnet only (Diana). Test QOR has no value.

Who could attack what, what Q-Day Live shows and doesn't, and where it asks you to trust my server: **[docs/THREAT_MODEL.md](docs/THREAT_MODEL.md)**.

## Credits

- QoreChain: Diana testnet, `create-qorechain-dapp`, `@qorechain/sdk`, `@qorechain/evm`, `@qorechain/qorex-types`, `@qorechain/qoresign`, QoreX.
- Fonts: Pixelify Sans and IBM Plex Mono (via Fontsource). Pixel art drawn for this project.
- Designed and directed by me; **Claude (Anthropic)** was my assistant and coder, writing code and tests to my instructions and review. Every chain result shown in the app and in this README comes from the real network. What I did, how I used AI, and how I checked the claims: **[AI_USAGE.md](AI_USAGE.md)**.

MIT licensed. See [LICENSE](LICENSE).
