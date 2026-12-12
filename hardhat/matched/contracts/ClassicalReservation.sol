// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

contract ClassicalReservation is EIP712 {
    string private constant AUTHORIZATION_TYPE =
        "Authorization(bytes32 id,address holder,uint8 label,address recipient,uint128 value,bytes32 policyHash,uint64 validUntil)";
    bytes32 private constant AUTHORIZATION_TYPEHASH = keccak256(bytes(AUTHORIZATION_TYPE));
    bytes32 private constant ACCEPTANCE_TYPEHASH =
        keccak256("Acceptance(bytes32 authorizationHash,uint64 presentedAt)");
    uint64 private constant REVOCATION_NOTICE = 30;

    struct Claim {
        address holder;
        uint128 value;
        bytes32 policyHash;
        uint64 activatedAt;
        uint64 presentationCutoff;
        uint64 submissionCutoff;
        uint64 submissionWindow;
        bool open;
    }

    struct Authorization {
        bytes32 id;
        address holder;
        uint8 label;
        address recipient;
        uint128 value;
        bytes32 policyHash;
        uint64 validUntil;
    }

    address public immutable issuer;
    mapping(bytes32 => Claim) public claims;
    mapping(bytes32 => mapping(uint8 => address)) public recipientAt;
    mapping(address => uint256) public availableReserve;
    uint256 public encumberedReserve;
    uint256 public totalAvailableReserve;
    uint256 public totalReserve;

    event Reserved(bytes32 indexed id, uint128 value);
    event Redeemed(bytes32 indexed id, address indexed recipient, bytes32 authorizationHash);
    event Released(bytes32 indexed id);
    event RevocationScheduled(bytes32 indexed id, uint64 effectiveAt);

    modifier onlyIssuer() {
        require(msg.sender == issuer, "only issuer");
        _;
    }

    constructor(address authorizedIssuer) EIP712("ClassicalReservation", "1") {
        require(authorizedIssuer != address(0), "zero issuer");
        issuer = authorizedIssuer;
    }

    function depositReserve() external payable onlyIssuer {
        require(msg.value > 0, "zero deposit");
        availableReserve[issuer] += msg.value;
        totalAvailableReserve += msg.value;
        totalReserve += msg.value;
    }

    function reserve(
        bytes32 id,
        address holder,
        uint128 value,
        bytes32 policyHash,
        uint64 expiresAt,
        uint64 submissionWindow,
        address[] calldata eligible
    ) external onlyIssuer {
        require(id != bytes32(0) && claims[id].holder == address(0), "invalid or used id");
        require(holder != address(0) && value > 0 && policyHash != bytes32(0), "invalid claim");
        require(expiresAt > block.timestamp && submissionWindow > 0, "invalid window");
        require(eligible.length >= 2 && eligible.length <= 256, "invalid recipient count");
        require(availableReserve[issuer] >= value, "insufficient reserve");
        for (uint256 i = 0; i < eligible.length; ++i) {
            require(eligible[i] != address(0), "zero recipient");
            for (uint256 j = 0; j < i; ++j) {
                require(eligible[i] != eligible[j], "duplicate recipient");
            }
            recipientAt[id][uint8(i)] = eligible[i];
        }
        claims[id] = Claim(
            holder, value, policyHash, uint64(block.timestamp), expiresAt,
            expiresAt + submissionWindow, submissionWindow, true
        );
        availableReserve[issuer] -= value;
        totalAvailableReserve -= value;
        encumberedReserve += value;
        emit Reserved(id, value);
    }

    function redeem(
        Authorization calldata authorization,
        bytes calldata issuerSignature,
        uint64 presentedAt,
        bytes calldata recipientSignature
    ) external {
        Claim storage claim = claims[authorization.id];
        require(claim.open, "claim closed");
        require(
            claim.holder == authorization.holder && claim.value == authorization.value
                && claim.policyHash == authorization.policyHash,
            "claim mismatch"
        );
        require(
            authorization.recipient != address(0)
                && recipientAt[authorization.id][authorization.label] == authorization.recipient,
            "recipient mismatch"
        );
        require(
            presentedAt >= claim.activatedAt && presentedAt <= claim.presentationCutoff
                && presentedAt <= block.timestamp,
            "presentation outside valid window"
        );
        require(
            block.timestamp <= claim.submissionCutoff && block.timestamp <= authorization.validUntil,
            "submission window closed"
        );
        bytes32 authorizationHash = keccak256(abi.encode(AUTHORIZATION_TYPEHASH, authorization));
        require(
            ECDSA.recover(_hashTypedDataV4(authorizationHash), issuerSignature) == issuer,
            "invalid issuer signature"
        );
        bytes32 acceptanceHash = keccak256(abi.encode(ACCEPTANCE_TYPEHASH, authorizationHash, presentedAt));
        require(
            ECDSA.recover(_hashTypedDataV4(acceptanceHash), recipientSignature) == authorization.recipient,
            "invalid recipient signature"
        );
        claim.open = false;
        encumberedReserve -= claim.value;
        totalAvailableReserve += claim.value;
        availableReserve[authorization.recipient] += claim.value;
        emit Redeemed(authorization.id, authorization.recipient, authorizationHash);
    }

    function revoke(bytes32 id, uint64 effectiveAt) external onlyIssuer {
        Claim storage claim = claims[id];
        require(claim.open && block.timestamp <= claim.presentationCutoff, "claim closed");
        require(
            uint256(effectiveAt) >= block.timestamp + REVOCATION_NOTICE
                && effectiveAt <= claim.presentationCutoff,
            "invalid notice"
        );
        claim.presentationCutoff = effectiveAt;
        claim.submissionCutoff = effectiveAt + claim.submissionWindow;
        emit RevocationScheduled(id, effectiveAt);
    }

    function release(bytes32 id) external {
        Claim storage claim = claims[id];
        require(claim.open && block.timestamp > claim.submissionCutoff, "claim still redeemable");
        claim.open = false;
        encumberedReserve -= claim.value;
        totalAvailableReserve += claim.value;
        availableReserve[issuer] += claim.value;
        emit Released(id);
    }

    function accountedReserve() external view returns (uint256) {
        return totalAvailableReserve + encumberedReserve;
    }
}
