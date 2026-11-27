// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title SurvivorRegistry
/// @notice Public record of wallets that sent a hybrid-signed (secp256k1 + ML-DSA-87)
///         transaction on QoreChain's native lane, as checked by the Q-Day Live server.
/// @dev    Only the verifier (the server's key) can write. A record here means:
///         "the verifier read native tx `txHash` back from the chain and saw a verified
///         ML-DSA-87 layer, signed by `qorAddress`". Anyone can re-check that tx.
///         This contract does not verify signatures itself, and the EVM lane it lives
///         on is classic-only.
contract SurvivorRegistry {
    struct Survivor {
        address survivorEvm; // 0x form of the same 20-byte account
        string qorAddress; // qor1... signer of the native tx
        uint64 recordedAt; // block timestamp
    }

    address public owner;
    address public verifier;

    uint256 private _count;
    /// @dev One record per native transaction hash.
    mapping(bytes32 => Survivor) private survivors;

    event SurvivorRecorded(bytes32 indexed txHash, address indexed survivorEvm, string qorAddress, uint256 index);
    event VerifierChanged(address indexed previous, address indexed current);
    event OwnershipTransferred(address indexed previous, address indexed current);

    error NotOwner();
    error NotVerifier();
    error ZeroAddress();
    error EmptyField();
    error AlreadyRecorded(bytes32 txHash);
    error UnknownSurvivor(bytes32 txHash);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyVerifier() {
        if (msg.sender != verifier) revert NotVerifier();
        _;
    }

    constructor(address initialVerifier) {
        if (initialVerifier == address(0)) revert ZeroAddress();
        owner = msg.sender;
        verifier = initialVerifier;
        emit OwnershipTransferred(address(0), msg.sender);
        emit VerifierChanged(address(0), initialVerifier);
    }

    /// @notice Record a survivor. One record per native tx hash.
    function record(address survivorEvm, string calldata qorAddress, bytes32 txHash) external onlyVerifier {
        if (survivorEvm == address(0)) revert ZeroAddress();
        if (txHash == bytes32(0) || bytes(qorAddress).length == 0) revert EmptyField();
        if (survivors[txHash].recordedAt != 0) revert AlreadyRecorded(txHash);

        survivors[txHash] = Survivor({survivorEvm: survivorEvm, qorAddress: qorAddress, recordedAt: uint64(block.timestamp)});
        unchecked {
            _count += 1;
        }
        emit SurvivorRecorded(txHash, survivorEvm, qorAddress, _count);
    }

    function isRecorded(bytes32 txHash) external view returns (bool) {
        return survivors[txHash].recordedAt != 0;
    }

    /// @notice Read a record. Reverts if there is none.
    function getSurvivor(bytes32 txHash) external view returns (Survivor memory) {
        Survivor memory s = survivors[txHash];
        if (s.recordedAt == 0) revert UnknownSurvivor(txHash);
        return s;
    }

    function count() external view returns (uint256) {
        return _count;
    }

    function setVerifier(address next) external onlyOwner {
        if (next == address(0)) revert ZeroAddress();
        emit VerifierChanged(verifier, next);
        verifier = next;
    }

    function transferOwnership(address next) external onlyOwner {
        if (next == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, next);
        owner = next;
    }
}
