import { test } from "node:test";
import assert from "node:assert/strict";
import { secp256k1 } from "@noble/curves/secp256k1";
import { keccak_256 } from "@noble/hashes/sha3";
import { TxRaw, TxBody, AuthInfo, SignDoc } from "cosmjs-types/cosmos/tx/v1beta1/tx";
import { SignMode } from "cosmjs-types/cosmos/tx/signing/v1beta1/signing";
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx";
import { PubKey } from "cosmjs-types/cosmos/crypto/secp256k1/keys";
import {
  addressFromPublicKey,
  classicKeyFromPrivate,
  forgeClassicOnlySend,
  MSG_SEND_TYPE_URL,
} from "../src/act2/attacker.js";

// Real pair read from Diana: /cosmos/auth/v1beta1/accounts/qor1akrult2udv80u6qmtr6wr5e0w74nchl6qh5q4h
const DEPLOYER_PUBKEY_B64 = "A9o+GAcAG5aS1M7rAge/JemFPFPSQ6GsLJJ79iMalaZd";
const DEPLOYER_ADDRESS = "qor1akrult2udv80u6qmtr6wr5e0w74nchl6qh5q4h";

const TEST_KEY = `0x${"11".repeat(32)}`; // test-only, not a real account

test("address derivation matches a real Diana account", () => {
  assert.equal(addressFromPublicKey(Buffer.from(DEPLOYER_PUBKEY_B64, "base64")), DEPLOYER_ADDRESS);
});

test("classicKeyFromPrivate derives a compressed pubkey and qor1 address", () => {
  const k = classicKeyFromPrivate(TEST_KEY);
  assert.match(k.publicKeyHex, /^0x0[23][0-9a-f]{64}$/);
  assert.match(k.address, /^qor1[02-9ac-hj-np-z]{38}$/);
});

test("forged MsgSend carries only the classic signature and it verifies", () => {
  const key = classicKeyFromPrivate(TEST_KEY);
  const attacker = DEPLOYER_ADDRESS;
  const { txBytes, summary } = forgeClassicOnlySend({
    key,
    chainId: "qorechain-diana",
    accountNumber: 42n,
    sequence: 7n,
    toAddress: attacker,
    amountUqor: "1",
    feeUqor: "20000",
    gasLimit: 200_000,
    memo: "QDAYLIVE v1 act2 classic-only test",
  });

  const raw = TxRaw.decode(txBytes);
  const body = TxBody.decode(raw.bodyBytes);
  const auth = AuthInfo.decode(raw.authInfoBytes);

  // The second lock is missing: no PQ extension anywhere.
  assert.equal(body.extensionOptions.length, 0);
  assert.equal(body.nonCriticalExtensionOptions.length, 0);
  assert.equal(summary.pqSignatureAttached, false);

  assert.equal(body.messages.length, 1);
  assert.equal(body.messages[0]!.typeUrl, MSG_SEND_TYPE_URL);
  const send = MsgSend.decode(body.messages[0]!.value);
  assert.equal(send.fromAddress, key.address);
  assert.equal(send.toAddress, attacker);
  assert.deepEqual(send.amount, [{ denom: "uqor", amount: "1" }]);
  assert.equal(body.memo, "QDAYLIVE v1 act2 classic-only test");

  const signer = auth.signerInfos[0]!;
  assert.equal(signer.publicKey!.typeUrl, "/cosmos.evm.crypto.v1.ethsecp256k1.PubKey");
  assert.equal(Buffer.from(PubKey.decode(signer.publicKey!.value).key).toString("hex"), key.publicKeyHex.slice(2));
  assert.equal(signer.modeInfo!.single!.mode, SignMode.SIGN_MODE_DIRECT);
  assert.equal(signer.sequence, 7n);
  assert.equal(auth.fee!.gasLimit, 200_000n);

  assert.equal(raw.signatures.length, 1);
  const signDoc = SignDoc.encode(
    SignDoc.fromPartial({
      bodyBytes: raw.bodyBytes,
      authInfoBytes: raw.authInfoBytes,
      chainId: "qorechain-diana",
      accountNumber: 42n,
    }),
  ).finish();
  const pub = Buffer.from(key.publicKeyHex.slice(2), "hex");
  assert.equal(secp256k1.verify(raw.signatures[0]!, keccak_256(signDoc), pub), true);
});
