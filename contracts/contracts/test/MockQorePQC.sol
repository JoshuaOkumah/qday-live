// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice TEST ONLY. Stand-in for QoreChain's PQC precompiles on Hardhat's simulated network.
///         Tests place its runtime code at 0x0A01 (pqcVerify) and 0x0A02 (pqcKeyStatus).
///         A "signature" is valid when it equals keccak256(pubkey ++ message): bound to the key
///         and to every byte of the message, like a real signature, but trivial to make in tests.
contract MockQorePQC {
    struct Key {
        bool registered;
        uint8 algorithmId;
        bytes pubkey;
    }

    mapping(address => Key) private keys;

    function setKey(address account, bool registered, uint8 algorithmId, bytes calldata pubkey) external {
        keys[account] = Key(registered, algorithmId, pubkey);
    }

    function pqcKeyStatus(address account) external view returns (bool registered, uint8 algorithmId, bytes memory pubkey) {
        Key storage k = keys[account];
        return (k.registered, k.algorithmId, k.pubkey);
    }

    function pqcVerify(bytes calldata pubkey, bytes calldata signature, bytes calldata message) external pure returns (bool) {
        return keccak256(signature) == keccak256(abi.encodePacked(keccak256(abi.encodePacked(pubkey, message))));
    }
}
