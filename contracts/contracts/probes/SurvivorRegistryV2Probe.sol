// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {SurvivorRegistryV2} from "../SurvivorRegistryV2.sol";

/// @title SurvivorRegistryV2Probe
/// @notice Read-only test harness, never deployed. Run its creation code with a plain eth_call
///         (no state overrides) to exercise SurvivorRegistryV2 against the chain's real PQC
///         precompiles without spending anything. The constructor creates a V2 instance and
///         returns, as the call's result:
///         - mode 0: the exact bytes the account must sign for that instance (its signBytes);
///         - mode 1: abi.encode(bool recorded, bytes revertData, uint256 count, uint64 nextNonce)
///           after trying recordSurvivor(account, nativeTxHash, signature).
contract SurvivorRegistryV2Probe {
    constructor(string memory cosmosChainId, uint8 mode, address account, bytes32 nativeTxHash, bytes memory signature) {
        SurvivorRegistryV2 reg = new SurvivorRegistryV2(cosmosChainId);
        bytes memory out;
        if (mode == 0) {
            out = reg.signBytes(account, nativeTxHash);
        } else {
            try reg.recordSurvivor(account, nativeTxHash, signature) {
                out = abi.encode(true, bytes(""), reg.count(), reg.nonces(account));
            } catch (bytes memory err) {
                out = abi.encode(false, err, reg.count(), reg.nonces(account));
            }
        }
        assembly {
            return(add(out, 32), mload(out))
        }
    }
}
