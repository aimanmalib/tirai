// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {Pqc} from "./lib/Pqc.sol";

/// @title TiraiLedger
/// @notice The public record for sealed smart-meter readings. It never sees a reading: it keeps the hash of each sealed
/// day, proves which meter signed it, and logs which auditor a household let in, for which days and until when.
///
/// - A meter is enrolled by the utility: the utility's ML-DSA-87 account key (read from the chain's key registry with
///   pqcKeyStatus) signs the hashes of the meter's device key and the household's key.
/// - Each sealed day is committed with the meter's ML-DSA-87 signature over the envelope hash, checked with pqcVerify.
///   Days only move forward, so a signed day cannot be replayed or reordered.
/// - The household, and only the household, grants an auditor a range of days until an expiry, and can revoke it.
///   Auditors must hold a possession-proven ML-DSA-87 key, the precondition for a registered encryption key.
///
/// Every signed message starts with a domain tag and carries the chain id and this contract's address. There is no
/// owner, no upgrade and no payable function.
contract TiraiLedger {
    struct Meter {
        bytes32 householdKeyHash;
        uint64 lastDay;
        uint64 enrolledAt;
        uint64 dayCount;
        uint64 consentNonce;
    }

    struct Grant {
        bytes32 meterId;
        address auditor;
        uint64 fromDay;
        uint64 toDay;
        uint64 expiresAt;
        bool revoked;
        bytes32 envelopeHash;
    }

    /// The utility every meter here reports to. Its keys are read from the chain on every enrolment.
    address public immutable utility;
    /// Days are counted from the Unix epoch (UTC). A meter may not commit a day after the current one.
    uint256 public constant DAY = 1 days;
    /// The longest consent a household can give in one grant.
    uint64 public constant MAX_GRANT = 30 days;

    uint256 public enrolNonce;
    uint256 public meterCount;
    mapping(bytes32 meterId => Meter) public meters;
    /// meterId => day => keccak256 of the sealed envelope (the QoreSeal bytes).
    mapping(bytes32 meterId => mapping(uint64 day => bytes32)) public readings;
    Grant[] internal _grants;

    event Enrolled(bytes32 indexed meterId, bytes32 householdKeyHash, uint256 nonce);
    event Committed(bytes32 indexed meterId, uint64 indexed day, bytes32 envelopeHash);
    event Granted(uint256 indexed grantId, bytes32 indexed meterId, address indexed auditor, uint64 fromDay, uint64 toDay, uint64 expiresAt, bytes32 envelopeHash);
    event Revoked(uint256 indexed grantId);

    error UtilityNotQuantumReady();
    error AlreadyEnrolled(bytes32 meterId);
    error UnknownMeter(bytes32 meterId);
    error DayNotAfterLast(uint64 day, uint64 lastDay);
    error DayInFuture(uint64 day);
    error EmptyEnvelope();
    error NotHousehold();
    error AuditorNotQuantumReady(address auditor);
    error BadRange();
    error BadExpiry();
    error UnknownGrant(uint256 grantId);
    error AlreadyRevoked(uint256 grantId);

    constructor(address utility_) {
        if (!Pqc.isQuantumReady(utility_)) revert UtilityNotQuantumReady();
        utility = utility_;
    }

    // ---------------------------------------------------------------- messages (signed off chain)

    function enrolMessage(bytes32 meterId, bytes32 householdKeyHash, uint256 nonce) public view returns (bytes memory) {
        return abi.encodePacked("Tirai:enrol:v1", block.chainid, address(this), nonce, meterId, householdKeyHash);
    }

    function readingMessage(bytes32 meterId, uint64 day, bytes32 envelopeHash) public view returns (bytes memory) {
        return abi.encodePacked("Tirai:reading:v1", block.chainid, address(this), meterId, day, envelopeHash);
    }

    function grantMessage(
        bytes32 meterId,
        address auditor,
        uint64 fromDay,
        uint64 toDay,
        uint64 expiresAt,
        bytes32 envelopeHash,
        uint64 nonce
    ) public view returns (bytes memory) {
        return abi.encodePacked(
            "Tirai:grant:v1", block.chainid, address(this), meterId, auditor, fromDay, toDay, expiresAt, envelopeHash, nonce
        );
    }

    function revokeMessage(uint256 grantId, uint64 nonce) public view returns (bytes memory) {
        return abi.encodePacked("Tirai:revoke:v1", block.chainid, address(this), grantId, nonce);
    }

    // ---------------------------------------------------------------- writes (anyone may relay)

    /// The utility binds a meter's device key and its household's key. `meterId` is keccak256 of the meter key.
    function enrol(bytes calldata meterKey, bytes32 householdKeyHash, bytes calldata utilitySig)
        external
        returns (bytes32 meterId)
    {
        if (meterKey.length != Pqc.PUBKEY_LENGTH) revert Pqc.BadKeyLength(meterKey.length);
        meterId = keccak256(meterKey);
        if (meters[meterId].enrolledAt != 0) revert AlreadyEnrolled(meterId);
        uint256 nonce = enrolNonce++;
        Pqc.requireSignature(utility, enrolMessage(meterId, householdKeyHash, nonce), utilitySig);
        meters[meterId] = Meter(householdKeyHash, 0, uint64(block.timestamp), 0, 0);
        ++meterCount;
        emit Enrolled(meterId, householdKeyHash, nonce);
    }

    /// Record the hash of one sealed day, signed by the enrolled meter.
    function commit(bytes calldata meterKey, uint64 day, bytes32 envelopeHash, bytes calldata meterSig) external {
        bytes32 meterId = keccak256(meterKey);
        Meter storage m = meters[meterId];
        if (m.enrolledAt == 0) revert UnknownMeter(meterId);
        if (envelopeHash == bytes32(0)) revert EmptyEnvelope();
        if (day <= m.lastDay) revert DayNotAfterLast(day, m.lastDay);
        if (day > block.timestamp / DAY) revert DayInFuture(day);
        Pqc.requireKeySignature(meterKey, readingMessage(meterId, day, envelopeHash), meterSig);
        m.lastDay = day;
        ++m.dayCount;
        readings[meterId][day] = envelopeHash;
        emit Committed(meterId, day, envelopeHash);
    }

    /// The household lets `auditor` read days `fromDay`..`toDay` until `expiresAt`. `envelopeHash` is the hash of the
    /// envelope the household sealed to the auditor for that range.
    function grant(
        bytes calldata householdKey,
        bytes32 meterId,
        address auditor,
        uint64 fromDay,
        uint64 toDay,
        uint64 expiresAt,
        bytes32 envelopeHash,
        bytes calldata householdSig
    ) external returns (uint256 grantId) {
        Meter storage m = meters[meterId];
        if (m.enrolledAt == 0) revert UnknownMeter(meterId);
        if (keccak256(householdKey) != m.householdKeyHash) revert NotHousehold();
        if (fromDay > toDay || toDay > m.lastDay) revert BadRange();
        if (expiresAt <= block.timestamp || expiresAt > block.timestamp + MAX_GRANT) revert BadExpiry();
        if (envelopeHash == bytes32(0)) revert EmptyEnvelope();
        if (!Pqc.isQuantumReady(auditor)) revert AuditorNotQuantumReady(auditor);
        uint64 nonce = m.consentNonce++;
        Pqc.requireKeySignature(
            householdKey, grantMessage(meterId, auditor, fromDay, toDay, expiresAt, envelopeHash, nonce), householdSig
        );
        grantId = _grants.length;
        _grants.push(Grant(meterId, auditor, fromDay, toDay, expiresAt, false, envelopeHash));
        emit Granted(grantId, meterId, auditor, fromDay, toDay, expiresAt, envelopeHash);
    }

    /// The household withdraws a grant before it expires.
    function revoke(bytes calldata householdKey, uint256 grantId, bytes calldata householdSig) external {
        if (grantId >= _grants.length) revert UnknownGrant(grantId);
        Grant storage g = _grants[grantId];
        Meter storage m = meters[g.meterId];
        if (keccak256(householdKey) != m.householdKeyHash) revert NotHousehold();
        if (g.revoked) revert AlreadyRevoked(grantId);
        uint64 nonce = m.consentNonce++;
        Pqc.requireKeySignature(householdKey, revokeMessage(grantId, nonce), householdSig);
        g.revoked = true;
        emit Revoked(grantId);
    }

    // ---------------------------------------------------------------- reads

    function grantCount() external view returns (uint256) {
        return _grants.length;
    }

    function grants(uint256 grantId) external view returns (Grant memory) {
        if (grantId >= _grants.length) revert UnknownGrant(grantId);
        return _grants[grantId];
    }

    /// True while the grant is neither revoked nor expired.
    function grantLive(uint256 grantId) external view returns (bool) {
        if (grantId >= _grants.length) revert UnknownGrant(grantId);
        Grant storage g = _grants[grantId];
        return !g.revoked && block.timestamp < g.expiresAt;
    }

    function isQuantumReady(address account) external view returns (bool) {
        return Pqc.isQuantumReady(account);
    }
}
