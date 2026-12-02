# Project page text (build.qorechain.io/p/q-day-live)

Ready to paste. Every hash and address below comes from [docs/onchain-evidence.md](onchain-evidence.md) and [docs/evidence/](evidence), and each was re-checked on Diana on 1 Dec 2026 with `npm run verify:evidence`. Every link was opened and works. Diana's EVM has no explorer page that shows these hashes, so EVM items link to the README's RPC read commands.

---

## Description

Q-Day Live is a two-minute web app where you watch a crypto wallet get broken by a quantum-style attack, then watch QoreChain's real testnet stop the same thief, and finally protect your own wallet with QoreX.

Q-Day Live doesn't just describe the takeover risk: Diana accepted a real takeover in a recorded control run ([A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07)) and refused the same move on a protected account (code 234).

### The problem

Every wallet has a private key only you hold and a public key that anyone can see on the blockchain. Today no computer can work backwards from the public key to the private one. Q-Day is the day a quantum computer becomes powerful enough to do it. Nobody knows when that day comes, but every public key already on-chain will still be there. QoreChain's answer is a second lock: a post-quantum signature (ML-DSA-87) on every transfer. But a lock you can't see is a lock you have to take on trust. Q-Day Live lets you see it work.

### What it does

1 · Break: in your browser, a wallet with a deliberately tiny key is cracked from its public key in seconds, and forged transfers drain it (a labelled simulation; at real key size this is a quantum computer's job).

2 · Try: the same thief goes to QoreChain's Diana testnet. On an account with no second lock, the thief registers their own post-quantum key using only the stolen classic key, and the chain accepts it: the real owner is locked out. On an account that already has its second lock, the same move is refused (code 234). Every reply on screen is the chain's own.

3 · Protect: connect QoreX and send yourself a tiny test payment, signed both the classic and the post-quantum way. The app checks it six ways against the chain. Then you sign your survivor record in QoreX with your post-quantum key, and the SurvivorRegistryV2 contract verifies that signature itself, on chain, through QoreChain's PQC precompiles. The contract checks your post-quantum signature itself, so my server can't fake it.

Plus a read-only "is my wallet protected?" check for any qor1 address, in the app and as a CLI (`npm run check:wallets`) that exits 1 when an account is at risk, so teams can watch treasury accounts in CI. No sign-up, and no wallet needed until Act 3.

### Why it matters

I set out to show QoreChain blocking a drain. Instead I found that on QoreChain the real Q-Day risk is a takeover: whoever registers the second lock first owns the account. Q-Day Live turns that into something anyone can see in two minutes, and shows how to get there first.

### Quantum Pass requirements, on Diana testnet

· Built with create-qorechain-dapp, the QoreChain SDK, QoreSign and QoreX

· QoreX connected: Act 3 is signed in QoreX

· Hybrid ML-DSA-87 transaction: [F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD)

· Contract deployed: SurvivorRegistryV2 [0xAC961C0097815F871a3EeA809C4d190e659d5824](https://github.com/JoshuaOkumah/qday-live#on-chain-evidence-at-a-glance), which verifies the survivor's ML-DSA-87 signature on chain (pqcKeyStatus + pqcVerify); first record [0x054a53726925660500257ec8d946cbba3e7a3ff463eb1ab7c0e04667df69a33b](https://github.com/JoshuaOkumah/qday-live#on-chain-evidence-at-a-glance) for hybrid tx [3B465CBFCACAB2A9A425B2A8B050F8A589EC854FD606A6FB0F2B6236BF4ACE08](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/3B465CBFCACAB2A9A425B2A8B050F8A589EC854FD606A6FB0F2B6236BF4ACE08). V1 SurvivorRegistry [0x5052F70e70b69B88906A9C3870c0b5B06E87f29a](https://github.com/JoshuaOkumah/qday-live#on-chain-evidence-at-a-glance) stays as the historical record.

· Takeover accepted (code 0): [A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07)

· Swap refused (code 234): [AE88CD062CD174B635DFB42C1EAEE5D916763CF3368E749A4465C090A7A179EE](https://github.com/JoshuaOkumah/qday-live/blob/main/docs/evidence/act2-swap-refused-run.json)

Try it: https://qday-live.vercel.app · Video (2:32): https://youtu.be/BOPaZ8oQlkQ · Code: https://github.com/JoshuaOkumah/qday-live

---

## How it's made

**Architecture.** I built Q-Day Live as an npm-workspaces monorepo scaffolded with create-qorechain-dapp 0.14.0: `apps/web` (Vite + React + TypeScript, from the `fullstack-web` template, on Vercel), `apps/server` (Express 5 on Render; it relays and pays gas, it never decides a V2 result), `packages/ecc-lab` (tiny-curve ECDSA and baby-step giant-step key recovery in pure TypeScript with BigInt), `packages/wallet-check` (the wallet verdicts, shared by the web app, the server and the CLI), and `contracts` (Hardhat 3 + viem, from the `hardhat` template; `SurvivorRegistryV2.sol` and V1 `SurvivorRegistry.sol`, deployed with Hardhat Ignition).

**On-chain verification (V2).** `SurvivorRegistryV2.recordSurvivor(account, nativeTxHash, signature)` reads the account's registered key from the `pqcKeyStatus` precompile (0x0A02) and requires ML-DSA-87, rebuilds the signed bytes itself in QoreSign's message-signing-v1 format (tag, EVM chain id, its own address, the account, the account's nonce, the native tx hash), and requires `pqcVerify` (0x0A01) to return true. No owner or verifier role; anyone can relay. QoreX signs the record with `signArbitrary`. Tested with mock precompiles (valid, tampered, wrong account, replay, unregistered, wrong algorithm) and read-only against Diana's real precompiles; before deploying I proved it at zero cost with an eth_call contract-creation probe.

**QoreChain kits used** (from the package.json files):
- `@qorechain/qorex-types` (web): connect QoreX and sign with `qorexSignAndBroadcast`.
- `@qorechain/qoresign` (server, card pages): `inspectTransaction` to check the ML-DSA-87 layer, its verification and the `pqc` tier before saying "protected".
- `@qorechain/sdk` (server, contract scripts): builds the Act 2 classic-only messages (`MsgSend`, `MsgRegisterPQCKeyV2` with proof of possession), opens EVM windows (`openEvmWindowMsg`) and signs the hybrid transactions.
- `@qorechain/evm` (server, contract scripts): `evmWindowStatus` and `evmWindowCost`, used before each SurvivorRegistry record.

**Network features used.** Hybrid native signatures (secp256k1 + ML-DSA-87) via QoreX; PQC key registration (`MsgRegisterPQCKeyV2`) and the `pqc` module's CheckTx refusals (codes 8, 20 and 234), shown verbatim; PQC account and EVM-window queries on Diana's REST API (also behind the "is my wallet protected?" check); the EVM authorisation window (hybrid-signed `MsgOpenEVMWindow`, opened only right before a record); Solidity contracts on Diana's EVM (chain id 9800); and the PQC precompiles pqcKeyStatus (0x0A02) and pqcVerify (0x0A01), called from SurvivorRegistryV2.

**Check my evidence yourself.** No wallet, keys or sign-up: a read-only script re-checks every hash above against Diana's public REST API and EVM RPC, including controls that flip one byte of real ML-DSA-87 signatures (the Act 3 transaction's and my V2 survivor record's) and must be rejected:

```
git clone https://github.com/JoshuaOkumah/qday-live && cd qday-live && npm ci && npm run verify:evidence
```

**Use it as a tool.** The wallet check also runs from the terminal or CI, read-only and keyless, with the same verdicts as the web app: `npm run check:wallets -- qor1… qor1…` (or `--file accounts.txt`, `--json`). It exits 1 if any account is at risk, so teams can watch treasury or ops accounts daily: https://github.com/JoshuaOkumah/qday-live/blob/main/docs/ci-wallet-check.md

**What was hard.** Showing a refusal honestly: I made sure the app never says "refused" or "protected" until Diana's real reply arrives, and the raw reply stays on screen. The other surprise was the finding itself: I set out to show the chain blocking a classic-key drain, then found that registration is the one message Diana accepts with the classic key alone, so the real risk is a race to register the second lock. I rebuilt Act 2 around that.

**Honest limits.** Act 1 breaks a 32-bit toy key with a classical shortcut; I didn't break a real key. QoreChain isn't "unbreakable"; it requires ML-DSA-87, which Shor's algorithm doesn't break, and ML-DSA is young. The EVM lane is classic-only behind a hybrid-signed window; V2's trust comes from the survivor's ML-DSA-87 signature the contract verifies, not from the EVM transaction that carries it. V2 proves the account's registered key signed; Diana can't say who registered that key. Act 2's thief is my own server holding the classic keys, and the control group is one recorded run. Testnet only. My full threat model: https://github.com/JoshuaOkumah/qday-live/blob/main/docs/THREAT_MODEL.md

**AI use.** I designed and directed the project, and used Claude (chat and Claude Code) as my assistant and coder: it wrote code, tests and docs to my instructions, and I reviewed every change. Every chain result is Diana's own reply. Details: https://github.com/JoshuaOkumah/qday-live/blob/main/AI_USAGE.md

---

## Evidence

Diana testnet (`qorechain-diana`, EVM chain id 9800). Re-check all of it with `npm run verify:evidence`.

- Act 3 · hybrid-signed self-transfer (hybrid ML-DSA-87, signed in QoreX), block 10858954: [F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD)
- SurvivorRegistryV2 contract (Diana EVM, verifies the survivor's ML-DSA-87 signature on chain): [0xAC961C0097815F871a3EeA809C4d190e659d5824](https://github.com/JoshuaOkumah/qday-live#on-chain-evidence-at-a-glance) (RPC `eth_getCode`)
- SurvivorRegistryV2 deploy tx (EVM, block 11107972): [0xe383ed0ca7556f91aeb0eb18b85e53ea565b10388646030735f410026176e0d4](https://github.com/JoshuaOkumah/qday-live#on-chain-evidence-at-a-glance) (RPC `eth_getTransactionReceipt`)
- Act 3 · V2 run, hybrid self-transfer in QoreX, block 11108287: [3B465CBFCACAB2A9A425B2A8B050F8A589EC854FD606A6FB0F2B6236BF4ACE08](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/3B465CBFCACAB2A9A425B2A8B050F8A589EC854FD606A6FB0F2B6236BF4ACE08)
- Act 3 · V2 record, signed by the survivor in QoreX and verified by the contract (block 11108312): [0x054a53726925660500257ec8d946cbba3e7a3ff463eb1ab7c0e04667df69a33b](https://github.com/JoshuaOkumah/qday-live#on-chain-evidence-at-a-glance) (RPC `eth_getTransactionReceipt`)
- V1 SurvivorRegistry contract (Diana EVM): [0x5052F70e70b69B88906A9C3870c0b5B06E87f29a](https://github.com/JoshuaOkumah/qday-live#on-chain-evidence-at-a-glance) (RPC `eth_getCode`)
- SurvivorRegistry deploy tx (EVM, block 10857956): [0x8c9865dfed401fafab6abb7b3562060dac7f949bcb10fd33da48b3d65d990fc5](https://github.com/JoshuaOkumah/qday-live#on-chain-evidence-at-a-glance) (RPC `eth_getTransactionReceipt`)
- Survivor record for the Act 3 tx (EVM, block 10858961): [0x5e305a5fcbf6a65785db2a01f89b0f035a22d908304b0836000444a2129af8b5](https://github.com/JoshuaOkumah/qday-live#on-chain-evidence-at-a-glance) (RPC `eth_getTransactionReceipt`)
- Act 2 · takeover accepted on an account with no PQC key (recorded control run, code 0), block 10947277: [A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07)
- Act 2 · key swap refused on a keyed account (code 234, codespace pqc, refused before any block, so the link is the saved reply): [AE88CD062CD174B635DFB42C1EAEE5D916763CF3368E749A4465C090A7A179EE](https://github.com/JoshuaOkumah/qday-live/blob/main/docs/evidence/act2-swap-refused-run.json)
- Every live Act 2 run gets a new hash. An earlier refusal of the same swap, [C7B6539C4FDDF71C35F1D853402F8C94AB66F2F7689D041EC11AD4A044E9F861](https://github.com/JoshuaOkumah/qday-live/blob/main/docs/evidence/act2-takeover-refused-run.json), is in the README's proof table. Both are in https://github.com/JoshuaOkumah/qday-live/blob/main/docs/onchain-evidence.md

---

## Testnet addresses (one per line)

```
qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s
qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt
qor1weadd6hmg9ckkjqrrd5ccva5lvszh35qcj9ech
qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3
qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv
```

1. Act 2 demo account (protected; ML-DSA-87 registered): [PQC key](https://api-testnet.qore.host/qorechain/pqc/v1/account/qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s)
2. Act 2 control account (no key, taken over in the recorded run): [PQC key, the thief's](https://api-testnet.qore.host/qorechain/pqc/v1/account/qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt)
3. SurvivorRegistry deployer = verifier (server-held): [PQC key](https://api-testnet.qore.host/qorechain/pqc/v1/account/qor1weadd6hmg9ckkjqrrd5ccva5lvszh35qcj9ech)
4. Act 3 visitor wallet (my QoreX wallet, first real run): [PQC key](https://api-testnet.qore.host/qorechain/pqc/v1/account/qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3). It's already public in the evidence doc; drop it if you'd rather not list it.
5. Act 2 attacker (receive-only, never signed): [balance](https://api-testnet.qore.host/cosmos/bank/v1beta1/balances/qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv)

---

## Boxes to tick

Based only on what the code and package.json files import or call. The site's exact box labels weren't available to check, so match these by meaning.

| Box | Tick? | Why |
|---|---|---|
| create-qorechain-dapp / scaffold | ✅ | `fullstack-web` (apps/web) and `hardhat` (contracts), 0.14.0 |
| QoreX / `@qorechain/qorex-types` | ✅ | Act 3 connect + `qorexSignAndBroadcast` (apps/web/src/lib/wallet.ts) |
| QoreSign / `@qorechain/qoresign` | ✅ | `inspectTransaction` (apps/server/src/act3, apps/web/api) |
| `@qorechain/sdk` | ✅ | server Act 2 attacker, Act 3 recorder, contracts/scripts/window.ts. Listed in apps/web too, but not imported there. |
| `@qorechain/evm` | ✅ | `evmWindowStatus`, `evmWindowCost` (server recorder, window script) |
| Hybrid / post-quantum signatures (ML-DSA-87) | ✅ | QoreX txs, server's hybrid `MsgOpenEVMWindow`, demo funding tx |
| PQC key registration | ✅ | `MsgRegisterPQCKeyV2` (Act 2 swap attempt, control run) |
| EVM / smart contract deploy | ✅ | SurvivorRegistryV2 and V1 SurvivorRegistry on chain id 9800 |
| Solidity PQC signature check (pqcVerify, 0x0A01) | ✅ | `SurvivorRegistryV2.recordSurvivor` calls it; live and used by a real record (`0x054a5372…a33b`) |
| Solidity PQC key status (pqcKeyStatus, 0x0A02) | ✅ | `SurvivorRegistryV2.recordSurvivor` calls it; same record |
| QoreX message signing (signArbitrary) | ✅ if listed | the V2 survivor record is signed with it |
| EVM authorisation window | ✅ | `openEvmWindowMsg` before each record |
| Diana testnet | ✅ | everything |
| ⚠️ Anything else (e.g. AI-agent kits, bridges, staking, other wallets, mainnet) | ❌ | not used; don't tick |
