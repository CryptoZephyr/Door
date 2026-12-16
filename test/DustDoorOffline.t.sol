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

    function test_sendFailedReverts() public {
        DustDoor poor = new DustDoor{value: 0}(relayer, 2);
        address user = makeAddr("poor");
        vm.prank(relayer);
        vm.expectRevert(DustDoor.SendFailed.selector);
        poor.activate(user);
    }

    function test_codeHolderReverts() public {
        DustDoor codeHolder = new DustDoor(relayer, 1);
        vm.prank(relayer);
        vm.expectRevert(DustDoor.NotFresh.selector);
        door.activate(address(codeHolder));
    }

    function test_ownerOnlySettersAndRelayerRotation() public {
        address stranger = makeAddr("stranger");
        vm.prank(stranger);
        vm.expectRevert(DustDoor.NotOwner.selector);
        door.setRelayer(stranger);

        vm.prank(stranger);
        vm.expectRevert(DustDoor.NotOwner.selector);
        door.newEpoch();

        address newRelayer = makeAddr("newRelayer");
        vm.prank(address(this));
        door.setRelayer(newRelayer);

        address user = makeAddr("rotated");
        vm.prank(relayer);
        vm.expectRevert(DustDoor.NotRelayer.selector);
        door.activate(user);

        vm.prank(newRelayer);
        door.activate(user);
        assertEq(user.balance, 1 wei);
    }

    function test_epochRolloverResetsBucketCapacity() public {
        DustDoor cap1 = new DustDoor{value: 10 wei}(relayer, 1);
        address u0 = address(0x1000);
        address u1 = address(0x1008); // same bucket as u0 (mod 8)
        vm.prank(relayer);
        cap1.activate(u0);
        vm.prank(address(this));
        cap1.newEpoch();
        vm.prank(relayer);
        cap1.activate(u1);
        assertEq(cap1.epoch(), 1);
        assertEq(u1.balance, 1 wei);
    }
}
