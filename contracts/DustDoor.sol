// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract DustDoor {
    error NotRelayer(); error AlreadyActivated(); error NotFresh();
    error CapReached(); error SendFailed(); error NotOwner();

    uint256 public constant DUST = 1;
    uint256 public constant BUCKETS = 8;
    address public owner;
    address public relayer;
    uint256 public epoch;
    uint256 public bucketCap;
    mapping(address => bool) public activated;
    mapping(uint256 => uint256) public bucketUsed;
    event Activated(address indexed user, uint256 indexed epoch);

    constructor(address relayer_, uint256 bucketCap_) payable {
        owner = msg.sender; relayer = relayer_; bucketCap = bucketCap_;
    }
    receive() external payable {}

    function activate(address user) external {
        if (msg.sender != relayer) revert NotRelayer();
        if (activated[user]) revert AlreadyActivated();
        if (user.balance != 0 || user.code.length != 0) revert NotFresh();
        uint256 key = epoch * BUCKETS + (uint160(user) % BUCKETS);
        if (bucketUsed[key] >= bucketCap) revert CapReached();
        activated[user] = true;
        bucketUsed[key] += 1;
        (bool ok, ) = user.call{value: DUST}("");
        if (!ok) revert SendFailed();
        emit Activated(user, epoch);
    }

    function newEpoch() external { if (msg.sender != owner) revert NotOwner(); epoch += 1; }
    function setRelayer(address r) external { if (msg.sender != owner) revert NotOwner(); relayer = r; }
}
