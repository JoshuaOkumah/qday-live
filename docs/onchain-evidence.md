# On-chain evidence (Diana testnet, `qorechain-diana`)

Everything here can be checked on the public REST API `https://api-testnet.qore.host`.

## Act 2 demo account

A fresh, throwaway account (not the deployer). Its classic key lives only in the server's environment.

| | |
|---|---|
| address | `qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s` |
| ML-DSA-87 key | registered: `dilithium5`, key type `hybrid`, possession proven, since block 10855188 ([check](https://api-testnet.qore.host/qorechain/pqc/v1/account/qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s)) |
| registration tx | [`12E15667836B23C3EDAFCCE5E5EFCF23591B2DAF37EA103D1D8B16FEACC382A7`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/12E15667836B23C3EDAFCCE5E5EFCF23591B2DAF37EA103D1D8B16FEACC382A7) (code 0, block 10855188) |
| attacker (receive-only) | `qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv` |

## First live Act 2 attack (27 Nov 2026, 14:56 UTC)

A `MsgSend` of 1 uqor from the demo account to the attacker, signed with the classic secp256k1 key only (no `PQCHybridSignature` extension), broadcast with `BROADCAST_MODE_SYNC`. Diana's reply, verbatim:

```json
{
  "code": 20,
  "codespace": "pqc",
  "raw_log": "account qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s has a registered PQC key and must include the hybrid signature extension (hybrid mode: required): hybrid PQC signature required",
  "txhash": "E5B544E4A1200D966DBC25B40DC40416BFD7617FFA159495618B125988431A22",
  "height": "0"
}
```

Refused at CheckTx, so the tx never reached a block (no chain record for that hash, no fee charged). Afterwards the demo balance was unchanged at 99,900,000 uqor and the attacker's balance was 0.

## Live link run (27 Nov 2026, through https://qday-live.vercel.app)

Same attack, sent from the deployed server (Render) when a visitor pressed the button on the live site:

```
code 20 · codespace pqc · txhash C5EDA45112C797BCBC0BF888E94A1D7DE4EC6F095E58D2CAB17E2803179EE3EB
"account qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s has a registered PQC key and must include the hybrid signature extension (hybrid mode: required): hybrid PQC signature required"
```

## README screenshot run (29 Nov 2026, 15:11:53 UTC)

`docs/screenshot-act2.png` is a live run on https://qday-live.vercel.app after the takeover change (the floating act nav was hidden for the screenshot only). Right vault: the thief's classic-signed key swap on the protected demo account. Diana: `code 234 · codespace pqc · "account qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s has a registered PQC key; register and migrate need its hybrid signature: PQC key maintenance from a keyed account needs the hybrid signature"`, txhash `AE88CD062CD174B635DFB42C1EAEE5D916763CF3368E749A4465C090A7A179EE` (refused before any block). Left vault: the recorded control-group takeover below. The previous screenshot (28 Nov, transfer refusal, txhash `466DE0265FFCA543CFEE0377CE17B410F60385A27DBF65C8AA9F6366762346F5`) showed the old Act 2.

## Control: account with no PQC key

The same tx format from an address that has no account and no PQC key on Diana (nothing to spend) gets:

```
code 8 · codespace pqc · "account has no PQC key and classical fallback is disabled: classical fallback not allowed"
```
txhash `3976969E6110005E3ED73C9F6D257A806C17BEFFD57ADC85990168AE24DD00AF`. So the chain decodes our tx format, and its PQC check is what stops it.

## Control group with takeover (29 Nov 2026, 03:36 UTC) — Act 2 left vault

Made with [`apps/server/scripts/act2-control.ts`](../apps/server/scripts/act2-control.ts) (`keygen` → `fund` → `run`); the full machine record, every reply verbatim, is [`docs/evidence/act2-control-run.json`](evidence/act2-control-run.json). A **fresh throwaway account with no PQC key**; our server holds only its classic key, exactly like the Act 2 attacker. Keys stayed in git-ignored files; the attacker's and owner's ML-DSA-87 keys were generated in memory and discarded.

| | |
|---|---|
| control account | `qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt` (account number 20758) |
| funded from the Act 2 demo account (hybrid) | [`1262F2CDFC06F4C127CC2EA8184FA06A88EED7FC9283A126E54FCA7EEDD37DFD`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/1262F2CDFC06F4C127CC2EA8184FA06A88EED7FC9283A126E54FCA7EEDD37DFD), 500,000 uqor, block 10947269 |

| step | what was sent (classic secp256k1 signature only) | Diana's reply |
|---|---|---|
| 1 · attack | `MsgSend` 1 uqor to the attacker `qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv` | **refused at CheckTx**: `code 8 · pqc · "account has no PQC key and classical fallback is disabled: classical fallback not allowed"` · txhash `D445579DBFC6B300E796C8717A93599B9508F39FCF8B47FB599CCFD00DCAE1F2` (no block) |
| 2 · takeover | `MsgRegisterPQCKeyV2` with the **attacker's own** new ML-DSA-87 key (+ proof of possession) | **accepted**: code 0, block 10947277 · [`A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07). The account's PQC key is now the attacker's: [`found: true`, `dilithium5`, since block 10947277](https://api-testnet.qore.host/qorechain/pqc/v1/account/qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt) |
| 3 · owner sends | `MsgSend` 1 uqor to self | **refused at CheckTx**: `code 20 · pqc · "account qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt has a registered PQC key and must include the hybrid signature extension (hybrid mode: required): hybrid PQC signature required"` · `01DBD35D13F686AA593182EBA4B3E97E839EC58E19B39939063BD8C012133F12` |
| 4 · owner re-registers | `MsgRegisterPQCKeyV2` with the owner's own new key | **refused at CheckTx**: `code 234 · pqc · "account qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt has a registered PQC key; register and migrate need its hybrid signature: PQC key maintenance from a keyed account needs the hybrid signature"` · `E27B02BBBD84332E3C45E8F4555EC4C8D3F074EB733FE2A6E5FF2FEA327C3232` |

What it shows: Diana refuses classic-only transfers even from accounts without a PQC key, but **registration is the one message it accepts with the classic key alone**. So whoever holds the classic key and registers first owns the second lock; afterwards the owner can neither move funds nor register their own key (rotation and migration need the registered key's signature). Cost: 0.1 QOR funding fee + 0.1 QOR registration fee; refusals at CheckTx charged nothing. The remaining 0.4 test QOR is locked in the burned account. Act 2 shows this run as a labelled recorded run (one run, not repeated per visitor).

## Takeover attempt on the protected account (29 Nov 2026, 04:26 UTC) — Act 2 right vault, live

Since 29 Nov, each live Act 2 run sends two classic-only transactions from the demo account (record: [`docs/evidence/act2-takeover-refused-run.json`](evidence/act2-takeover-refused-run.json)):

| step | what was sent (classic secp256k1 signature only) | Diana's reply |
|---|---|---|
| 1 · key swap (headline) | `MsgRegisterPQCKeyV2` with the thief's own ML-DSA-87 key (+ proof of possession), 7,545 bytes | **refused at CheckTx**: `code 234 · pqc · "account qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s has a registered PQC key; register and migrate need its hybrid signature: PQC key maintenance from a keyed account needs the hybrid signature"` · txhash `C7B6539C4FDDF71C35F1D853402F8C94AB66F2F7689D041EC11AD4A044E9F861` |
| 2 · transfer (details) | `MsgSend` 1 uqor to the attacker | **refused at CheckTx**: `code 20 · pqc · "…hybrid PQC signature required"` · txhash `311ECB9808B21247035431876BB8820ED2ABDBFD91DB56DDA1204CB37DE01703` |

Demo balance 99,100,000 uqor before and after (refusals cost nothing); its ML-DSA-87 key unchanged (since block 10855188). Compare the control group above: the same key registration on an account with no key was accepted.

## SurvivorRegistry (Act 3)

| | |
|---|---|
| contract (Diana EVM, chain id 9800) | `0x5052F70e70b69B88906A9C3870c0b5B06E87f29a` |
| deploy tx (EVM) | `0x8c9865dfed401fafab6abb7b3562060dac7f949bcb10fd33da48b3d65d990fc5` |
| deployer = owner = verifier | `qor1weadd6hmg9ckkjqrrd5ccva5lvszh35qcj9ech` / `0x767Ad6EaFB41716b48031b698C33b4Fb202Bc680` (throwaway, server-held) |
| verifier ML-DSA-87 key registration | [`B11BCCCFEF2FBBF6C80F7638D8294628E7CA861C92C3D731A79C1E521EC936AF`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/B11BCCCFEF2FBBF6C80F7638D8294628E7CA861C92C3D731A79C1E521EC936AF) |
| EVM window for the deploy (hybrid-signed `MsgOpenEVMWindow`) | [`0650EA1119EBA08A6B60A1178D7E697BD06F1C4E5D7B1DC3D1EFE511213ABF35`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/0650EA1119EBA08A6B60A1178D7E697BD06F1C4E5D7B1DC3D1EFE511213ABF35) |

### Pipeline test (server-side, not a QoreX run)

Before going live, the Act 3 server pipeline was tested end to end on Diana with a hybrid tx signed by the Act 2 demo account through `@qorechain/sdk` (standing in for QoreX):

- hybrid self-send `MsgSend` 1 uqor, memo `QDAYLIVE v1 b9adecd7141175df`: [`5719D440F5FB2148222E13411531F61090E1C820CAAEEEB6AFF0F853B623AF88`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/5719D440F5FB2148222E13411531F61090E1C820CAAEEEB6AFF0F853B623AF88) (block 10858027)
- server checks: included ✓ · PQ layer present ✓ · ML-DSA-87 verified ✓ · tier pqc ✓ · memo ✓ · 1 uqor self-send ✓
- recorded: EVM tx `0xa33a9d6cd14909e361d951ffb7cad0adbc2441cd3db7b36af62ae292480a25d7` (status success, block 10858035); `count()` = 1, `getSurvivor(txHash)` returns `qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s`.

Repeated against the live server (Render), same method:

- hybrid tx [`17BBE0A5D1F763737E9200BE1855EF51635879E1033E271BBC19F0161A24F427`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/17BBE0A5D1F763737E9200BE1855EF51635879E1033E271BBC19F0161A24F427) (block 10858137), all six checks ✓
- recorded: EVM tx `0xa3cf3e775a6a78a85a617c02a20b1d077a2c7ff55c429b6c5198798617e70672`

### First real QoreX run (27 Nov 2026, live site)

A visitor (Joshua) ran Act 3 on https://qday-live.vercel.app with QoreX on testnet:

| | |
|---|---|
| visitor | `qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3` / `0xB13B68f851Bc7d8212dFfC6bd51eF31D0A17E418` |
| hybrid tx (QoreX `signAndBroadcast`) | [`F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD), block 10858954, `MsgSend` 1 uqor to self, memo `QDAYLIVE v1 9b1a5526410ee446` |
| `inspectTransaction` | code 0 · tier `pqc` · ML-DSA-87 layer present and verified (sign-bytes v2) |
| EVM window opened by the server just before recording | [`A560A3A82A9549250E7E86D4D14848AD36B5684E303E7CD20E11D0BD02071DF3`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/A560A3A82A9549250E7E86D4D14848AD36B5684E303E7CD20E11D0BD02071DF3) (hybrid, tier `pqc`) |
| SurvivorRegistry record | EVM tx `0x5e305a5fcbf6a65785db2a01f89b0f035a22d908304b0836000444a2129af8b5` (success, block 10858961); `getSurvivor` returns the visitor; `count()` = 3 (2 pipeline tests + this run) |

## SurvivorRegistryV2 (Act 3): the contract verifies the survivor's signature

V2 records a survivor only when the account's own ML-DSA-87 key signed the record. The contract reads the account's registered key from the `pqcKeyStatus` precompile (`0x…0a02`, must be ML-DSA-87), rebuilds the signed bytes itself in QoreSign's message-signing-v1 format (`"qorechain-msg-v1|qorechain-diana|"` + `QDAYLIVE-SURVIVOR-V2|evm-chain:9800|contract:…|account:…|nonce:…|native-tx:…`), and requires the `pqcVerify` precompile (`0x…0a01`) to return true. No owner or verifier role; anyone may relay. V1 above is unchanged.

| | |
|---|---|
| contract (Diana EVM, chain id 9800) | `0xAC961C0097815F871a3EeA809C4d190e659d5824` (code equals the repo's compiled artifact) |
| deploy tx (EVM) | `0xe383ed0ca7556f91aeb0eb18b85e53ea565b10388646030735f410026176e0d4` (status 1, block 11107972, 1,119,117 gas), [Ignition record](../contracts/ignition/deployments/survivor-registry-v2-diana) |
| EVM window for the deploy (hybrid-signed `MsgOpenEVMWindow`) | [`A7B638452192235B0C5EED53EB34604A727A6B7C150B8745B61CDAEBAD220EBC`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/A7B638452192235B0C5EED53EB34604A727A6B7C150B8745B61CDAEBAD220EBC) |
| deployer = relayer | `qor1weadd6hmg9ckkjqrrd5ccva5lvszh35qcj9ech` / `0x767Ad6EaFB41716b48031b698C33b4Fb202Bc680` (pays gas only; no role in the contract) |

Before the deploy, the contract was run against Diana's real precompiles at zero cost (`contracts/scripts/v2-live-probe.ts`, eth_call contract creation, no state overrides): its bytes equal QoreSign's `messagePqSignBytes`; a real ML-DSA-87 signature records; one flipped byte, another account's key and an unregistered account revert (`InvalidSignature`, `InvalidSignature`, `KeyNotRegistered`).

### First real V2 run (1 Dec 2026, live site, QoreX from the Play Store)

| | |
|---|---|
| visitor | `qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3` / `0xB13B68f851Bc7d8212dFfC6bd51eF31D0A17E418` |
| hybrid tx (QoreX `signAndBroadcast`) | [`3B465CBFCACAB2A9A425B2A8B050F8A589EC854FD606A6FB0F2B6236BF4ACE08`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/3B465CBFCACAB2A9A425B2A8B050F8A589EC854FD606A6FB0F2B6236BF4ACE08), block 11108287, `MsgSend` 1 uqor to self, memo `QDAYLIVE v1 d90e425dd7219cba`; `inspectTransaction`: code 0 · tier `pqc` · ML-DSA-87 present and verified (sign-bytes v2) |
| V1 record (server-written) | EVM tx `0x1192775f73f9f1da7a785cad72295ce6b359e105db62f54bc835f2656a0818fa` |
| **V2 record** (signed by the visitor in QoreX with `signArbitrary`, relayed) | EVM tx `0x054a53726925660500257ec8d946cbba3e7a3ff463eb1ab7c0e04667df69a33b`, status 1, block 11108312, to V2 |
| the contract's event | `SurvivorVerified(account 0xB13B68f851Bc7d8212dFfC6bd51eF31D0A17E418, nativeTxHash 0x3b465cbf…ace08, nonce 0, index 1, pqPubkeyHash 0x55e2482b3c1d3a73503e317cc78820c598121132196ea9ca7d5991bb077248a9)`; the key hash equals keccak256 of the key `pqcKeyStatus` returns for the visitor |

Machine record: [`docs/evidence/act3-v2-qorex-run.json`](evidence/act3-v2-qorex-run.json). `npm run verify:evidence` re-checks all of it (checks 7 and 8) and re-runs the visitor's real recorded signature through `pqcVerify`: true, and false with one byte flipped.

Test QOR spent for V2 (from the relayer): 0.1 QOR window fee + about 0.126 QOR deploy gas + about 0.041 QOR record gas (367,445 gas at 112.5 gwei); the V1 record for the same run is the normal V1 cost.

