// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {DustDoor} from "../contracts/DustDoor.sol";

contract DustDoorOfflineTest is Test {
    DustDoor internal door;
    address internal relayer = makeAddr("relayer");

    function setUp() public {
        door = new DustDoor{value: 10 wei}(relayer, 2);
    }

    function test_relayerOnly() public {
        address stranger = makeAddr("stranger");
        address user = makeAddr("user");
        vm.prank(stranger);
        vm.expectRevert(DustDoor.NotRelayer.selector);
        door.activate(user);
    }

    function test_activateFreshOnce() public {
        address user = makeAddr("fresh");
        uint256 beforeDoor = address(door).balance;
        vm.prank(relayer);
        door.activate(user);
        assertEq(user.balance, 1 wei);
        assertTrue(door.activated(user));
        assertEq(address(door).balance, beforeDoor - 1);
    }

    function test_repeatActivationReverts() public {
        address user = makeAddr("once");
        vm.prank(relayer);
        door.activate(user);
        vm.prank(relayer);
        vm.expectRevert(DustDoor.AlreadyActivated.selector);
        door.activate(user);
    }

    function test_notFreshReverts() public {
        address user = makeAddr("funded");
        vm.deal(user, 1 wei);
        vm.prank(relayer);
        vm.expectRevert(DustDoor.NotFresh.selector);
        door.activate(user);
    }

    function test_capReached() public {
        // bucketCap = 2; addresses congruent mod 8 share a bucket.
        address u0 = address(uint160(8));
        address u1 = address(uint160(16));
        address u2 = address(uint160(24));
        vm.deal(address(door), 10 wei);
        vm.prank(relayer);
        door.activate(u0);
        vm.prank(relayer);
        door.activate(u1);
        vm.prank(relayer);
        vm.expectRevert(DustDoor.CapReached.selector);
        door.activate(u2);
    }
}
