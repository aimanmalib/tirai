// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockPqc} from "./MockPqc.sol";

/// Base test: installs the post-quantum mocks at the precompile addresses. Adapted from Mentari's QoreTest
/// (github.com/aimanmalib/mentari, Apache-2.0) without the bridge.
abstract contract QoreTest is Test {
    address internal constant VERIFY_ADDR = 0x0000000000000000000000000000000000000a01;
    address internal constant KEYS_ADDR = 0x0000000000000000000000000000000000000a02;

    MockPqc internal keys = MockPqc(KEYS_ADDR);

    function _installMocks() internal {
        address pqc = address(new MockPqc());
        vm.etch(VERIFY_ADDR, pqc.code);
        vm.etch(KEYS_ADDR, pqc.code);
    }

    /// A deterministic 2592-byte "public key" for `seed`.
    function _pubkey(uint256 seed) internal pure returns (bytes memory k) {
        k = new bytes(2592);
        for (uint256 i; i < 2592; i += 32) {
            bytes32 w = keccak256(abi.encode(seed, i));
            for (uint256 j; j < 32 && i + j < 2592; ++j) {
                k[i + j] = w[j];
            }
        }
    }

    function _giveKey(address account, uint256 seed) internal returns (bytes memory pubkey) {
        pubkey = _pubkey(seed);
        keys.setKey(account, true, 1, pubkey, true);
    }

    function _sign(uint256 seed, bytes memory message) internal view returns (bytes memory) {
        return keys.sign(_pubkey(seed), message);
    }
}
