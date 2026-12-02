// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {QoreTest} from "./mocks/QoreTest.sol";
import {TiraiLedger} from "../src/TiraiLedger.sol";
import {Pqc} from "../src/lib/Pqc.sol";

contract TiraiLedgerTest is QoreTest {
    uint256 constant UTILITY_SEED = 1;
    uint256 constant METER_SEED = 2;
    uint256 constant HOME_SEED = 3;
    uint256 constant AUDITOR_SEED = 4;
    address utility = address(0xA11CE);
    address auditor = address(0xA0D17);
    TiraiLedger ledger;
    bytes meterKey;
    bytes homeKey;
    bytes32 meterId;
    uint64 today;

    function setUp() public {
        _installMocks();
        vm.warp(1_764_633_600 + 12 hours); // 2 Dec 2025 12:00 UTC
        today = uint64(block.timestamp / 1 days);
        _giveKey(utility, UTILITY_SEED);
        _giveKey(auditor, AUDITOR_SEED);
        ledger = new TiraiLedger(utility);
        meterKey = _pubkey(METER_SEED);
        homeKey = _pubkey(HOME_SEED);
        meterId = keccak256(meterKey);
    }

    function _enrol() internal {
        bytes memory sig = _sign(UTILITY_SEED, ledger.enrolMessage(meterId, keccak256(homeKey), ledger.enrolNonce()));
        ledger.enrol(meterKey, keccak256(homeKey), sig);
    }

    function _commit(uint64 day, bytes32 h) internal {
        ledger.commit(meterKey, day, h, _sign(METER_SEED, ledger.readingMessage(meterId, day, h)));
    }

    function _grant(uint64 fromDay, uint64 toDay, uint64 expiresAt) internal returns (uint256) {
        (,,,, uint64 nonce) = ledger.meters(meterId);
        bytes32 h = keccak256("audit envelope");
        bytes memory msg_ = ledger.grantMessage(meterId, auditor, fromDay, toDay, expiresAt, h, nonce);
        return ledger.grant(homeKey, meterId, auditor, fromDay, toDay, expiresAt, h, _sign(HOME_SEED, msg_));
    }

    // ------------------------------------------------------------ constructor

    function test_RefusesUtilityWithoutKey() public {
        vm.expectRevert(TiraiLedger.UtilityNotQuantumReady.selector);
        new TiraiLedger(address(0xBEEF));
    }

    function test_RefusesUtilityWithUnprovenKey() public {
        keys.setKey(address(0xBEEF), true, 1, _pubkey(9), false);
        vm.expectRevert(TiraiLedger.UtilityNotQuantumReady.selector);
        new TiraiLedger(address(0xBEEF));
    }

    // ------------------------------------------------------------ enrol

    function test_EnrolStoresMeter() public {
        _enrol();
        (bytes32 hk,, uint64 at,,) = ledger.meters(meterId);
        assertEq(hk, keccak256(homeKey));
        assertEq(at, block.timestamp);
        assertEq(ledger.meterCount(), 1);
        assertEq(ledger.enrolNonce(), 1);
    }

    function test_EnrolRefusesSignatureFromOtherKey() public {
        bytes memory sig = _sign(METER_SEED, ledger.enrolMessage(meterId, keccak256(homeKey), 0));
        vm.expectRevert(abi.encodeWithSelector(Pqc.BadSignature.selector, utility));
        ledger.enrol(meterKey, keccak256(homeKey), sig);
    }

    function test_EnrolRefusesSwappedHousehold() public {
        bytes memory sig = _sign(UTILITY_SEED, ledger.enrolMessage(meterId, keccak256(homeKey), 0));
        vm.expectRevert(abi.encodeWithSelector(Pqc.BadSignature.selector, utility));
        ledger.enrol(meterKey, keccak256("attacker home"), sig);
    }

    function test_EnrolTwiceRefused() public {
        _enrol();
        bytes memory sig = _sign(UTILITY_SEED, ledger.enrolMessage(meterId, keccak256(homeKey), 1));
        vm.expectRevert(abi.encodeWithSelector(TiraiLedger.AlreadyEnrolled.selector, meterId));
        ledger.enrol(meterKey, keccak256(homeKey), sig);
    }

    function test_EnrolRefusesShortKey() public {
        vm.expectRevert(abi.encodeWithSelector(Pqc.BadKeyLength.selector, 100));
        ledger.enrol(new bytes(100), keccak256(homeKey), new bytes(4627));
    }

    function test_EnrolSignatureIsBoundToNonce() public {
        // A signature made for nonce 1 cannot enrol at nonce 0.
        bytes memory sig = _sign(UTILITY_SEED, ledger.enrolMessage(meterId, keccak256(homeKey), 1));
        vm.expectRevert(abi.encodeWithSelector(Pqc.BadSignature.selector, utility));
        ledger.enrol(meterKey, keccak256(homeKey), sig);
    }

    function test_EnrolSignatureIsBoundToContract() public {
        TiraiLedger other = new TiraiLedger(utility);
        bytes memory sig = _sign(UTILITY_SEED, other.enrolMessage(meterId, keccak256(homeKey), 0));
        vm.expectRevert(abi.encodeWithSelector(Pqc.BadSignature.selector, utility));
        ledger.enrol(meterKey, keccak256(homeKey), sig);
    }

    function test_EnrolFollowsUtilityKeyRotation() public {
        _giveKey(utility, 77); // the utility rotated its ML-DSA-87 key on chain
        bytes memory sig = _sign(UTILITY_SEED, ledger.enrolMessage(meterId, keccak256(homeKey), 0));
        vm.expectRevert(abi.encodeWithSelector(Pqc.BadSignature.selector, utility));
        ledger.enrol(meterKey, keccak256(homeKey), sig);
        ledger.enrol(meterKey, keccak256(homeKey), _sign(77, ledger.enrolMessage(meterId, keccak256(homeKey), 0)));
    }

    // ------------------------------------------------------------ commit

    function test_CommitStoresHash() public {
        _enrol();
        _commit(today - 1, keccak256("day"));
        assertEq(ledger.readings(meterId, today - 1), keccak256("day"));
        (, uint64 last,, uint64 n,) = ledger.meters(meterId);
        assertEq(last, today - 1);
        assertEq(n, 1);
    }

    function test_CommitRefusesUnknownMeter() public {
        vm.expectRevert(abi.encodeWithSelector(TiraiLedger.UnknownMeter.selector, meterId));
        ledger.commit(meterKey, today, keccak256("x"), new bytes(4627));
    }

    function test_CommitRefusesForgedSignature() public {
        _enrol();
        bytes32 h = keccak256("day");
        bytes memory sig = _sign(HOME_SEED, ledger.readingMessage(meterId, today, h));
        vm.expectRevert(Pqc.BadKeySignature.selector);
        ledger.commit(meterKey, today, h, sig);
    }

    function test_CommitRefusesSwappedEnvelope() public {
        _enrol();
        bytes memory sig = _sign(METER_SEED, ledger.readingMessage(meterId, today, keccak256("real")));
        vm.expectRevert(Pqc.BadKeySignature.selector);
        ledger.commit(meterKey, today, keccak256("fake"), sig);
    }

    function test_CommitRefusesReplay() public {
        _enrol();
        bytes32 h = keccak256("day");
        bytes memory sig = _sign(METER_SEED, ledger.readingMessage(meterId, today, h));
        ledger.commit(meterKey, today, h, sig);
        vm.expectRevert(abi.encodeWithSelector(TiraiLedger.DayNotAfterLast.selector, today, today));
        ledger.commit(meterKey, today, h, sig);
    }

    function test_CommitRefusesEarlierDay() public {
        _enrol();
        _commit(today, keccak256("a"));
        vm.expectRevert(abi.encodeWithSelector(TiraiLedger.DayNotAfterLast.selector, today - 1, today));
        ledger.commit(meterKey, today - 1, keccak256("b"), new bytes(4627));
    }

    function test_CommitRefusesFutureDay() public {
        _enrol();
        vm.expectRevert(abi.encodeWithSelector(TiraiLedger.DayInFuture.selector, today + 1));
        ledger.commit(meterKey, today + 1, keccak256("a"), new bytes(4627));
    }

    function test_CommitRefusesEmptyHash() public {
        _enrol();
        vm.expectRevert(TiraiLedger.EmptyEnvelope.selector);
        ledger.commit(meterKey, today, bytes32(0), new bytes(4627));
    }

    function test_CommitRefusesShortSignature() public {
        _enrol();
        vm.expectRevert(abi.encodeWithSelector(Pqc.BadSignatureLength.selector, 10));
        ledger.commit(meterKey, today, keccak256("a"), new bytes(10));
    }

    function test_CommitNamesInactivePrecompile() public {
        _enrol();
        vm.etch(VERIFY_ADDR, "");
        vm.expectRevert(Pqc.PqcUnavailable.selector);
        ledger.commit(meterKey, today, keccak256("a"), new bytes(4627));
    }

    // ------------------------------------------------------------ grant and revoke

    function _twoDays() internal {
        _enrol();
        _commit(today - 1, keccak256("d1"));
        _commit(today, keccak256("d2"));
    }

    function test_GrantRecordsConsent() public {
        _twoDays();
        uint256 id = _grant(today - 1, today, uint64(block.timestamp + 1 days));
        TiraiLedger.Grant memory g = ledger.grants(id);
        assertEq(g.auditor, auditor);
        assertEq(g.fromDay, today - 1);
        assertEq(g.toDay, today);
        assertTrue(ledger.grantLive(id));
        vm.warp(block.timestamp + 1 days);
        assertFalse(ledger.grantLive(id), "expired");
    }

    function test_GrantRefusesMeterKeyAsHousehold() public {
        _twoDays();
        uint64 exp = uint64(block.timestamp + 1 days);
        bytes32 h = keccak256("audit envelope");
        bytes memory sig = _sign(METER_SEED, ledger.grantMessage(meterId, auditor, today, today, exp, h, 0));
        vm.expectRevert(TiraiLedger.NotHousehold.selector);
        ledger.grant(meterKey, meterId, auditor, today, today, exp, h, sig);
    }

    function test_GrantRefusesForgedSignature() public {
        _twoDays();
        uint64 exp = uint64(block.timestamp + 1 days);
        bytes32 h = keccak256("audit envelope");
        bytes memory sig = _sign(METER_SEED, ledger.grantMessage(meterId, auditor, today, today, exp, h, 0));
        vm.expectRevert(Pqc.BadKeySignature.selector);
        ledger.grant(homeKey, meterId, auditor, today, today, exp, h, sig);
    }

    function test_GrantRefusesOtherAuditorThanSigned() public {
        _twoDays();
        address other = address(0xE7E);
        _giveKey(other, 55);
        uint64 exp = uint64(block.timestamp + 1 days);
        bytes32 h = keccak256("audit envelope");
        bytes memory sig = _sign(HOME_SEED, ledger.grantMessage(meterId, auditor, today, today, exp, h, 0));
        vm.expectRevert(Pqc.BadKeySignature.selector);
        ledger.grant(homeKey, meterId, other, today, today, exp, h, sig);
    }

    function test_GrantRefusesAuditorWithoutKey() public {
        _twoDays();
        address eve = address(0xE7E);
        vm.expectRevert(abi.encodeWithSelector(TiraiLedger.AuditorNotQuantumReady.selector, eve));
        ledger.grant(homeKey, meterId, eve, today, today, uint64(block.timestamp + 1 days), keccak256("e"), new bytes(4627));
    }

    function test_GrantRefusesRangeBeyondCommitted() public {
        _twoDays();
        vm.expectRevert(TiraiLedger.BadRange.selector);
        ledger.grant(homeKey, meterId, auditor, today, today + 1, uint64(block.timestamp + 1 days), keccak256("e"), new bytes(4627));
        vm.expectRevert(TiraiLedger.BadRange.selector);
        ledger.grant(homeKey, meterId, auditor, today, today - 1, uint64(block.timestamp + 1 days), keccak256("e"), new bytes(4627));
    }

    function test_GrantRefusesBadExpiry() public {
        _twoDays();
        vm.expectRevert(TiraiLedger.BadExpiry.selector);
        ledger.grant(homeKey, meterId, auditor, today, today, uint64(block.timestamp), keccak256("e"), new bytes(4627));
        vm.expectRevert(TiraiLedger.BadExpiry.selector);
        ledger.grant(homeKey, meterId, auditor, today, today, uint64(block.timestamp + 31 days), keccak256("e"), new bytes(4627));
    }

    function test_GrantSignatureCannotBeReplayed() public {
        _twoDays();
        uint64 exp = uint64(block.timestamp + 1 days);
        bytes32 h = keccak256("audit envelope");
        bytes memory sig = _sign(HOME_SEED, ledger.grantMessage(meterId, auditor, today, today, exp, h, 0));
        ledger.grant(homeKey, meterId, auditor, today, today, exp, h, sig);
        vm.expectRevert(Pqc.BadKeySignature.selector);
        ledger.grant(homeKey, meterId, auditor, today, today, exp, h, sig);
    }

    function test_RevokeEndsGrant() public {
        _twoDays();
        uint256 id = _grant(today, today, uint64(block.timestamp + 1 days));
        bytes memory sig = _sign(HOME_SEED, ledger.revokeMessage(id, 1));
        ledger.revoke(homeKey, id, sig);
        assertFalse(ledger.grantLive(id));
        assertTrue(ledger.grants(id).revoked);
        vm.expectRevert(abi.encodeWithSelector(TiraiLedger.AlreadyRevoked.selector, id));
        ledger.revoke(homeKey, id, sig);
    }

    function test_RevokeRefusesStranger() public {
        _twoDays();
        uint256 id = _grant(today, today, uint64(block.timestamp + 1 days));
        bytes memory sig = _sign(METER_SEED, ledger.revokeMessage(id, 1));
        vm.expectRevert(TiraiLedger.NotHousehold.selector);
        ledger.revoke(meterKey, id, sig);
    }

    function test_RevokeUnknownGrant() public {
        vm.expectRevert(abi.encodeWithSelector(TiraiLedger.UnknownGrant.selector, 5));
        ledger.revoke(homeKey, 5, new bytes(4627));
    }

    // ------------------------------------------------------------ fuzz

    function testFuzz_OnlyTheSignedHashCommits(bytes32 signedHash, bytes32 sentHash, uint64 back) public {
        vm.assume(signedHash != bytes32(0) && sentHash != bytes32(0));
        back = uint64(bound(back, 0, 1000));
        _enrol();
        uint64 day = today - back;
        bytes memory sig = _sign(METER_SEED, ledger.readingMessage(meterId, day, signedHash));
        if (signedHash != sentHash) vm.expectRevert(Pqc.BadKeySignature.selector);
        ledger.commit(meterKey, day, sentHash, sig);
    }

    function testFuzz_DaysOnlyMoveForward(uint64[8] memory steps) public {
        _enrol();
        uint64 last;
        for (uint256 i; i < steps.length; ++i) {
            uint64 day = uint64(bound(steps[i], 1, today));
            bytes32 h = keccak256(abi.encode(i));
            bytes memory sig = _sign(METER_SEED, ledger.readingMessage(meterId, day, h));
            if (day <= last) {
                vm.expectRevert(abi.encodeWithSelector(TiraiLedger.DayNotAfterLast.selector, day, last));
                ledger.commit(meterKey, day, h, sig);
            } else {
                ledger.commit(meterKey, day, h, sig);
                last = day;
            }
        }
        (, uint64 stored,,,) = ledger.meters(meterId);
        assertEq(stored, last);
    }

    function testFuzz_GrantExpiryWindow(uint64 ahead) public {
        _twoDays();
        ahead = uint64(bound(ahead, 0, 60 days));
        uint64 exp = uint64(block.timestamp) + ahead;
        bytes32 h = keccak256("audit envelope");
        bytes memory sig = _sign(HOME_SEED, ledger.grantMessage(meterId, auditor, today, today, exp, h, 0));
        if (ahead == 0 || ahead > 30 days) vm.expectRevert(TiraiLedger.BadExpiry.selector);
        ledger.grant(homeKey, meterId, auditor, today, today, exp, h, sig);
    }
}
