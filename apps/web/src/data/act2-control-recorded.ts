/**
 * Act 2 control group: ONE real run on Diana, 29 Nov 2026 (docs/evidence/act2-control-run.json,
 * made by apps/server/scripts/act2-control.ts). A fresh throwaway account with NO registered
 * ML-DSA-87 key; the attacker holds its classic key. Every value is Diana's verbatim reply or
 * what was sent. Shown only labelled as a recorded run; the run burned the account, so it is
 * not repeated per visitor.
 */
export const CONTROL_RUN = {
  "ranAt": "2026-11-29T03:36:54.304Z",
  "network": {
    "name": "diana testnet",
    "chainId": "qorechain-diana",
    "rest": "https://api-testnet.qore.host"
  },
  "account": "qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt",
  "attacker": "qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv",
  "attack": {
    "sent": {
      "message": "/cosmos.bank.v1beta1.MsgSend",
      "from": "qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt",
      "to": "qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv",
      "amount": "1 uqor",
      "memo": "QDAYLIVE act2 control: classic-only attack",
      "signatures": "classic secp256k1 only",
      "pqSignatureAttached": false
    },
    "response": {
      "code": 8,
      "codespace": "pqc",
      "raw_log": "account has no PQC key and classical fallback is disabled: classical fallback not allowed",
      "txhash": "D445579DBFC6B300E796C8717A93599B9508F39FCF8B47FB599CCFD00DCAE1F2",
      "height": "0"
    }
  },
  "takeover": {
    "sent": {
      "message": "/qorechain.pqc.v1.MsgRegisterPQCKeyV2",
      "signatures": "classic secp256k1 only",
      "attackerPqcPublicKeyPrefix": "c1848676ab928bff"
    },
    "response": {
      "code": 0,
      "codespace": "",
      "raw_log": "",
      "txhash": "A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07",
      "height": "0"
    },
    "included": {
      "code": 0,
      "codespace": "",
      "raw_log": "",
      "txhash": "A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07",
      "height": "10947277"
    }
  },
  "keyAfter": {
    "found": true,
    "algorithmName": "dilithium5",
    "keyType": "hybrid",
    "createdAtHeight": "10947277"
  },
  "ownerSend": {
    "sent": {
      "message": "/cosmos.bank.v1beta1.MsgSend",
      "from": "qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt",
      "to": "qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt",
      "amount": "1 uqor",
      "memo": "QDAYLIVE act2 control: owner tries to send",
      "signatures": "classic secp256k1 only",
      "pqSignatureAttached": false
    },
    "response": {
      "code": 20,
      "codespace": "pqc",
      "raw_log": "account qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt has a registered PQC key and must include the hybrid signature extension (hybrid mode: required): hybrid PQC signature required",
      "txhash": "01DBD35D13F686AA593182EBA4B3E97E839EC58E19B39939063BD8C012133F12",
      "height": "0"
    }
  },
  "ownerRegister": {
    "sent": {
      "message": "/qorechain.pqc.v1.MsgRegisterPQCKeyV2",
      "signatures": "classic secp256k1 only"
    },
    "response": {
      "code": 234,
      "codespace": "pqc",
      "raw_log": "account qor1atnfqsjwtdyegjqe4dnuu3k39qdrztmr2lurjt has a registered PQC key; register and migrate need its hybrid signature: PQC key maintenance from a keyed account needs the hybrid signature",
      "txhash": "E27B02BBBD84332E3C45E8F4555EC4C8D3F074EB733FE2A6E5FF2FEA327C3232",
      "height": "0"
    }
  }
} as const;

export const CONTROL_RECORDED_ON = "29 Nov 2026";
