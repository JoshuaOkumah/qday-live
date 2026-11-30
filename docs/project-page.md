# Project page text (build.qorechain.io/p/q-day-live)

Ready to paste. Every hash and address below comes from [docs/onchain-evidence.md](onchain-evidence.md) and [docs/evidence/](evidence), and each was re-checked on Diana on 30 Nov 2026.

---

## Description

Q-Day Live makes the quantum threat to crypto wallets visible in three short acts. Act 1 runs in your browser: a wallet on a deliberately tiny elliptic curve gets its private key recovered from its public key, and forged transfers drain a labelled simulated ledger. A laptop can only do this because the key is tiny; at real size it needs Shor's algorithm on a large quantum computer. Act 2 takes the same thief to QoreChain's Diana testnet, and finds that the real threat there is a takeover, not a drain: on an account with no post-quantum key, Diana accepted the thief's own ML-DSA-87 key registration signed with the classic key alone (code 0, `A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07`), while on an account with a registered key the same swap is refused live (code 234, codespace pqc). Without a second lock, the thief adds theirs; with one, they can't. In Act 3 you connect QoreX and sign one 1 uqor transfer to yourself; the server checks it with QoreSign and records you in a SurvivorRegistry contract on Diana's EVM (`0x5052F70e70b69B88906A9C3870c0b5B06E87f29a`). The first real run: `F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD` (hybrid ML-DSA-87, signed in QoreX).

Live: https://qday-live.vercel.app · Code: https://github.com/JoshuaOkumah/qday-live

---

## How it's made

**Architecture.** I built Q-Day Live as an npm-workspaces monorepo scaffolded with create-qorechain-dapp 0.14.0: `apps/web` (Vite + React + TypeScript, from the `fullstack-web` template, on Vercel), `apps/server` (Express 5 on Render), `packages/ecc-lab` (tiny-curve ECDSA and baby-step giant-step key recovery in pure TypeScript with BigInt), and `contracts` (Hardhat 3 + viem, from the `hardhat` template; `SurvivorRegistry.sol` deployed with Hardhat Ignition).

**QoreChain kits used** (from the package.json files):
- `@qorechain/qorex-types` (web): connect QoreX and sign with `qorexSignAndBroadcast`.
- `@qorechain/qoresign` (server, card pages): `inspectTransaction` to check the ML-DSA-87 layer, its verification and the `pqc` tier before saying "protected".
- `@qorechain/sdk` (server, contract scripts): builds the Act 2 classic-only messages (`MsgSend`, `MsgRegisterPQCKeyV2` with proof of possession), opens EVM windows (`openEvmWindowMsg`) and signs the hybrid transactions.
- `@qorechain/evm` (server, contract scripts): `evmWindowStatus` and `evmWindowCost`, used before each SurvivorRegistry record.

**Network features used.** Hybrid native signatures (secp256k1 + ML-DSA-87) via QoreX; PQC key registration (`MsgRegisterPQCKeyV2`) and the `pqc` module's CheckTx refusals (codes 8, 20 and 234), shown verbatim; PQC account and EVM-window queries on Diana's REST API (also behind the "is my wallet protected?" check); the EVM authorisation window (hybrid-signed `MsgOpenEVMWindow`, opened only right before a record); and a Solidity contract on Diana's EVM (chain id 9800).

**What was hard.** Showing a refusal honestly: I made sure the app never says "refused" or "protected" until Diana's real reply arrives, and the raw reply stays on screen. The other surprise was the finding itself: I set out to show the chain blocking a classic-key drain, then found that registration is the one message Diana accepts with the classic key alone, so the real risk is a race to register the second lock. I rebuilt Act 2 around that.

**Honest limits.** Act 1 breaks a 32-bit toy key with a classical shortcut; I didn't break a real key. QoreChain isn't "unbreakable"; it requires ML-DSA-87, which Shor's algorithm doesn't break, and ML-DSA is young. The EVM lane is classic-only behind a hybrid-signed window. Act 2's thief is my own server holding the classic keys, and the control group is one recorded run. Testnet only.

**AI use.** I designed and directed the project, and used Claude (chat and Claude Code) as my assistant and coder: it wrote code, tests and docs to my instructions, and I reviewed every change. Every chain result is Diana's own reply. Details: https://github.com/JoshuaOkumah/qday-live/blob/main/AI_USAGE.md

---

## Evidence

Diana testnet (`qorechain-diana`, EVM chain id 9800).

- Act 3 · hybrid-signed self-transfer (hybrid ML-DSA-87, signed in QoreX), block 10858954: `F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD` · https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD
- SurvivorRegistry contract (Diana EVM): `0x5052F70e70b69B88906A9C3870c0b5B06E87f29a`
- SurvivorRegistry deploy tx (EVM, block 10857956): `0x8c9865dfed401fafab6abb7b3562060dac7f949bcb10fd33da48b3d65d990fc5`
- Survivor record for the Act 3 tx (EVM, block 10858961): `0x5e305a5fcbf6a65785db2a01f89b0f035a22d908304b0836000444a2129af8b5`
- Act 2 · takeover accepted on an account with no PQC key (recorded control run, code 0), block 10947277: `A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07` · https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07
- Act 2 · key swap refused on a keyed account (code 234, codespace pqc, refused before any block): `AE88CD062CD174B635DFB42C1EAEE5D916763CF3368E749A4465C090A7A179EE`
- Every live Act 2 run gets a new hash. An earlier refusal of the same swap, `C7B6539C4FDDF71C35F1D853402F8C94AB66F2F7689D041EC11AD4A044E9F861`, is in the README's proof table. Both are in https://github.com/JoshuaOkumah/qday-live/blob/main/docs/onchain-evidence.md

---

## Testnet addresses (one per line)

```
qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s
qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt
qor1weadd6hmg9ckkjqrrd5ccva5lvszh35qcj9ech
qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3
qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv
```

1. Act 2 demo account (protected; ML-DSA-87 registered).
2. Act 2 control account (no key, taken over in the recorded run).
3. SurvivorRegistry deployer = verifier (server-held).
4. Act 3 visitor wallet (my QoreX wallet, first real run). It's already public in the evidence doc; drop it if you'd rather not list it.
5. Act 2 attacker (receive-only).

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
| EVM / smart contract deploy | ✅ | SurvivorRegistry on chain id 9800 |
| EVM authorisation window | ✅ | `openEvmWindowMsg` before each record |
| Diana testnet | ✅ | everything |
| ⚠️ Anything else (e.g. AI-agent kits, bridges, staking, other wallets, mainnet) | ❌ | not used; don't tick |
