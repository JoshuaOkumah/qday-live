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

## README screenshot run (28 Nov 2026, 18:02:05 UTC)

`docs/screenshot-act2.png` is a live run on https://qday-live.vercel.app after the UI clarity pass (the floating act nav was hidden for the screenshot only). Diana: `code 20 · codespace pqc`, same raw_log as above, txhash `466DE0265FFCA543CFEE0377CE17B410F60385A27DBF65C8AA9F6366762346F5`.

## Control: account with no PQC key

The same tx format from an address that has no account and no PQC key on Diana (nothing to spend) gets:

```
code 8 · codespace pqc · "account has no PQC key and classical fallback is disabled: classical fallback not allowed"
```
txhash `3976969E6110005E3ED73C9F6D257A806C17BEFFD57ADC85990168AE24DD00AF`. So the chain decodes our tx format, and its PQC check is what stops it.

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
