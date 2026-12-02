// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {QoreTest} from "./mocks/QoreTest.sol";
import {TiraiLedger} from "../src/TiraiLedger.sol";

/// Drives the ledger with valid and forged calls from two meters and one stranger.
contract Handler is QoreTest {
    TiraiLedger public ledger;
    bytes[2] internal meterKeys;
    bytes[2] internal homeKeys;
    uint256 public goodCommits;
    uint256 public forgedAccepted;
    mapping(bytes32 => uint64) public lastSeen;
    uint64 public lastDayEver;

    constructor(TiraiLedger l) {
        ledger = l;
        for (uint256 i; i < 2; ++i) {
            meterKeys[i] = _pubkey(100 + i);
            homeKeys[i] = _pubkey(200 + i);
            bytes32 id = keccak256(meterKeys[i]);
            ledger.enrol(meterKeys[i], keccak256(homeKeys[i]), keys.sign(_pubkey(1), ledger.enrolMessage(id, keccak256(homeKeys[i]), ledger.enrolNonce())));
        }
    }

    function commit(uint256 which, uint64 day, bytes32 h, bool forge) external {
        which = which % 2;
        day = uint64(bound(day, 1, block.timestamp / 1 days));
        if (h == bytes32(0)) h = bytes32(uint256(1));
        bytes32 id = keccak256(meterKeys[which]);
        uint256 signer = forge ? 300 : 100 + which;
        bytes memory sig = keys.sign(_pubkey(signer), ledger.readingMessage(id, day, h));
        try ledger.commit(meterKeys[which], day, h, sig) {
            if (forge) forgedAccepted++;
            goodCommits++;
            lastSeen[id] = day;
        } catch {}
    }

    function warp(uint256 secs) external {
        vm.warp(block.timestamp + bound(secs, 0, 3 days));
    }

    function meterId(uint256 i) external view returns (bytes32) {
        return keccak256(meterKeys[i]);
    }
}

contract TiraiLedgerInvariantTest is QoreTest {
    TiraiLedger ledger;
    Handler handler;

    function setUp() public {
        _installMocks();
        vm.warp(1_764_633_600);
        address utility = address(0xA11CE);
        _giveKey(utility, 1);
        ledger = new TiraiLedger(utility);
        handler = new Handler(ledger);
        targetContract(address(handler));
    }

    function invariant_NoForgedReadingIsAccepted() public view {
        assertEq(handler.forgedAccepted(), 0);
    }

    function invariant_DayCountMatchesAcceptedCommits() public view {
        uint256 total;
        for (uint256 i; i < 2; ++i) {
            (,,, uint64 n,) = ledger.meters(handler.meterId(i));
            total += n;
        }
        assertEq(total, handler.goodCommits());
    }

    function invariant_LastDayIsTheLatestAccepted() public view {
        for (uint256 i; i < 2; ++i) {
            bytes32 id = handler.meterId(i);
            (, uint64 last,,,) = ledger.meters(id);
            assertEq(last, handler.lastSeen(id));
            assertLe(last, block.timestamp / 1 days);
        }
    }

    function invariant_EnrolmentsAreFixed() public view {
        assertEq(ledger.meterCount(), 2);
        assertEq(ledger.enrolNonce(), 2);
    }
}
