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

## Control: account with no PQC key

The same tx format from an address that has no account and no PQC key on Diana (nothing to spend) gets:

```
code 8 · codespace pqc · "account has no PQC key and classical fallback is disabled: classical fallback not allowed"
```
txhash `3976969E6110005E3ED73C9F6D257A806C17BEFFD57ADC85990168AE24DD00AF`. So the chain decodes our tx format, and its PQC check is what stops it.
