// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice QoreChain's PQC precompiles (active on the diana testnet).
interface IQorePQC {
    function pqcVerify(bytes calldata pubkey, bytes calldata signature, bytes calldata message) external view returns (bool valid);

    function pqcKeyStatus(address account) external view returns (bool registered, uint8 algorithmId, bytes memory pubkey);
}

/// @title SurvivorRegistryV2
/// @notice Records a Q-Day Live survivor only when the account's own ML-DSA-87 key signed
///         the record. The contract checks that signature itself, on chain:
///         1. it reads the account's registered post-quantum key from the pqcKeyStatus
///            precompile (0x0A02) and requires an ML-DSA-87 key;
///         2. it rebuilds the signed bytes itself, with domain separation (tag, EVM chain id,
///            this contract, account, the account's nonce, the native tx hash), in QoreSign's
///            message-signing-v1 format: "qorechain-msg-v1|" + cosmosChainId + "|" + message;
///         3. it calls the pqcVerify precompile (0x0A01) and requires true.
/// @dev    Anyone may submit (a relayer pays gas), but nobody can record a survivor without
///         that account's ML-DSA-87 signature. There is no owner and no verifier role.
///         The native tx hash is what the account signed it sent; this contract does not read
///         the native lane, so anyone can re-check that tx on Diana's REST API.
contract SurvivorRegistryV2 {
    /// @notice QoreChain PQC precompiles. Fixed: a deployer can't point them elsewhere.
    address public constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;
    address public constant PQC_KEY_STATUS = 0x0000000000000000000000000000000000000a02;
    /// @notice Algorithm id of ML-DSA-87 (Dilithium-5) in QoreChain's PQC module.
    uint8 public constant ML_DSA_87 = 1;
    /// @notice Domain tag at the start of every signed record.
    string public constant TAG = "QDAYLIVE-SURVIVOR-V2";
    /// @notice QoreSign message-signing-v1 domain (what QoreX's signArbitrary prepends).
    string public constant MESSAGE_DOMAIN = "qorechain-msg-v1|";

    /// @notice Cosmos chain id the wallet signs under (e.g. "qorechain-diana").
    string public cosmosChainId;

    struct Survivor {
        address account; // 0x form of the same 20-byte account as its qor1 address
        uint64 nonce; // the account's nonce the signature was made for
        uint64 recordedAt; // block timestamp
        uint64 blockNumber;
        bytes32 pqPubkeyHash; // keccak256 of the ML-DSA-87 key that verified
    }

    /// @notice Next nonce each account must sign for; bumps on every record (no replay).
    mapping(address => uint64) public nonces;
    mapping(bytes32 => Survivor) private survivors;
    uint256 private _count;

    event SurvivorVerified(
        address indexed account,
        bytes32 indexed nativeTxHash,
        uint64 nonce,
        uint256 index,
        bytes32 pqPubkeyHash
    );

    error EmptyField();
    error AlreadyRecorded(bytes32 nativeTxHash);
    error KeyNotRegistered(address account);
    error NotMlDsa87(uint8 algorithmId);
    error InvalidSignature();
    error UnknownSurvivor(bytes32 nativeTxHash);

    constructor(string memory cosmosChainId_) {
        if (bytes(cosmosChainId_).length == 0) revert EmptyField();
        cosmosChainId = cosmosChainId_;
    }

    /// @notice The readable record the account signs for its current nonce (QoreX shows this text).
    function message(address account, bytes32 nativeTxHash) public view returns (string memory) {
        return messageAt(account, nativeTxHash, nonces[account]);
    }

    function messageAt(address account, bytes32 nativeTxHash, uint64 nonce) public view returns (string memory) {
        return string.concat(
            TAG,
            "|evm-chain:",
            _dec(block.chainid),
            "|contract:",
            _hexAddr(address(this)),
            "|account:",
            _hexAddr(account),
            "|nonce:",
            _dec(nonce),
            "|native-tx:",
            _hexUpper(nativeTxHash)
        );
    }

    /// @notice The exact bytes the ML-DSA-87 key signs (QoreSign message-signing-v1).
    function signBytes(address account, bytes32 nativeTxHash) public view returns (bytes memory) {
        return bytes.concat(bytes(MESSAGE_DOMAIN), bytes(cosmosChainId), "|", bytes(message(account, nativeTxHash)));
    }

    /// @notice Record `account` as a survivor of native tx `nativeTxHash`. Reverts unless
    ///         `signature` is the account's own ML-DSA-87 signature over {signBytes}.
    function recordSurvivor(address account, bytes32 nativeTxHash, bytes calldata signature) external {
        if (account == address(0) || nativeTxHash == bytes32(0) || signature.length == 0) revert EmptyField();
        if (survivors[nativeTxHash].recordedAt != 0) revert AlreadyRecorded(nativeTxHash);

        (bool registered, uint8 algorithmId, bytes memory pubkey) = IQorePQC(PQC_KEY_STATUS).pqcKeyStatus(account);
        if (!registered) revert KeyNotRegistered(account);
        if (algorithmId != ML_DSA_87) revert NotMlDsa87(algorithmId);

        if (!IQorePQC(PQC_VERIFY).pqcVerify(pubkey, signature, signBytes(account, nativeTxHash))) revert InvalidSignature();

        uint64 nonce = nonces[account];
        bytes32 pkHash = keccak256(pubkey);
        survivors[nativeTxHash] = Survivor({
            account: account,
            nonce: nonce,
            recordedAt: uint64(block.timestamp),
            blockNumber: uint64(block.number),
            pqPubkeyHash: pkHash
        });
        unchecked {
            nonces[account] = nonce + 1;
            _count += 1;
        }
        emit SurvivorVerified(account, nativeTxHash, nonce, _count, pkHash);
    }

    function isRecorded(bytes32 nativeTxHash) external view returns (bool) {
        return survivors[nativeTxHash].recordedAt != 0;
    }

    function getSurvivor(bytes32 nativeTxHash) external view returns (Survivor memory) {
        Survivor memory s = survivors[nativeTxHash];
        if (s.recordedAt == 0) revert UnknownSurvivor(nativeTxHash);
        return s;
    }

    function count() external view returns (uint256) {
        return _count;
    }

    // ---- formatting -------------------------------------------------------------------

    bytes16 private constant LOWER = "0123456789abcdef";
    bytes16 private constant UPPER = "0123456789ABCDEF";

    function _dec(uint256 v) private pure returns (string memory) {
        if (v == 0) return "0";
        uint256 len;
        for (uint256 t = v; t != 0; t /= 10) len++;
        bytes memory out = new bytes(len);
        for (; v != 0; v /= 10) out[--len] = bytes1(uint8(48 + (v % 10)));
        return string(out);
    }

    /// @dev "0x" + 40 lowercase hex digits.
    function _hexAddr(address a) private pure returns (string memory) {
        bytes20 b = bytes20(a);
        bytes memory out = new bytes(42);
        out[0] = "0";
        out[1] = "x";
        for (uint256 i = 0; i < 20; i++) {
            out[2 + i * 2] = LOWER[uint8(b[i]) >> 4];
            out[3 + i * 2] = LOWER[uint8(b[i]) & 0x0f];
        }
        return string(out);
    }

    /// @dev 64 uppercase hex digits, no prefix (how native tx hashes are written).
    function _hexUpper(bytes32 h) private pure returns (string memory) {
        bytes memory out = new bytes(64);
        for (uint256 i = 0; i < 32; i++) {
            out[i * 2] = UPPER[uint8(h[i]) >> 4];
            out[i * 2 + 1] = UPPER[uint8(h[i]) & 0x0f];
        }
        return string(out);
    }
}
