# Submission Boundary & Fee Attribution Proof

- **Environment**: Pharos Atlantic Testnet (Chain ID `688689`)
- **Secret Scan**: Passed configured-key and assignment checks
- **Attribution Method**: Per-transaction `0x53` envelope, `receipt.gasUsed * effectiveGasPrice`, sender balance delta, and decoded Payer policy logs (independent of shared Vault balance noise).

## Confirmed On-Chain Transactions

| Step / Boundary | Type | Receipt Status | Sender | Actual Gas Fee | Fee Bearer | Explorer Link |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `warmup-1-valid-sponsored-tx` | `0x53` | SUCCESS (0x1) | `0x9b9bBE54...` | `0.000060527 PROS` | Payer (0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356) via SponsorRegistry | [0xe1fd26a90a...](https://atlantic.pharosscan.xyz/tx/0xe1fd26a90a54e7f12669edafd6874fbcdae7b95ef15c5c12ea42fe1f2e7cdb31) |
| `warmup-2-quota-reservation` | `0x53` | SUCCESS (0x1) | `0x9b9bBE54...` | `0.000043792 PROS` | Payer (0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356) via SponsorRegistry | [0x24448e2410...](https://atlantic.pharosscan.xyz/tx/0x24448e2410cda5bdf6edc45a7ca340ffaf9aeb89984275d8d585760b6179c475) |
| `send-slot-WARMUP` | `0x53` | REVERTED (0x0) | `0x9b9bBE54...` | `0.000034942 PROS` | Sender (0x9b9bBE54E3D2238E1BE1dBd720472a5EB970Aa4C) | [0x93fc0b1a55...](https://atlantic.pharosscan.xyz/tx/0x93fc0b1a55b64d29f9ab746f8a8256ee879076cb33701558ce9027e9f676e46b) |
| `send-slot-WARMUP` | `0x53` | SUCCESS (0x1) | `0x6F92DbCd...` | `0.000060527 PROS` | Payer (0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356) via SponsorRegistry | [0x0ea937e5c2...](https://atlantic.pharosscan.xyz/tx/0x0ea937e5c2199ed755d674cbbcff5caa896c432e95cf5d20bb9099b96cfc48dc) |
| `send-slot-WARMUP` | `0x53` | SUCCESS (0x1) | `0x6F92DbCd...` | `0.000041995 PROS` | Payer (0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356) via SponsorRegistry | [0xcf5292774c...](https://atlantic.pharosscan.xyz/tx/0xcf5292774c6679d0259bfe3ac319bf731fee89af56fbce5aab45d78705f41dac) |
| `send-slot-WARMUP` | `0x53` | SUCCESS (0x1) | `0x6F92DbCd...` | `0.000041995 PROS` | Payer (0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356) via SponsorRegistry | [0x69ed537a98...](https://atlantic.pharosscan.xyz/tx/0x69ed537a98c21e9a346967a77f96a5d38224ed4c5c206cb976194e1bf2ddb49d) |
| `01-identity-and-call-isolation/cSpoofAttempt` | `0x53` | REVERTED (0x0) | `0x45B3B40d...` | `0.000029108 PROS` | Sender (0x45B3B40dCa07b9677DA002213e6b22f5d70CE235) | [0x5d87cfcd47...](https://atlantic.pharosscan.xyz/tx/0x5d87cfcd47dab89a56dc8ad6c1c1f808a3db2b1cd1aa6cc548aa05c4e8d5104e) |
| `01-identity-and-call-isolation/aTamperAttempt` | `0x53` | REVERTED (0x0) | `0x29879768...` | `0.000027399 PROS` | Sender (0x29879768DE8D00EFFBEDF60bA681779434d5f798) | [0xe2dfc3b63b2c21725b56254cba00ab6f22a16a9d7531d239b09e69faed566634](https://atlantic.pharosscan.xyz/tx/0xe2dfc3b63b2c21725b56254cba00ab6f22a16a9d7531d239b09e69faed566634) |
| `01-identity-and-call-isolation/bControlAttempt` | `0x53` | SUCCESS (0x1) | `0xb0a96387...` | `0.000034266 PROS` | Payer (0xfa219F1493D5ee63cEbC266327E40F0A299D431B) via SponsorRegistry | [0x2e750f6e05...](https://atlantic.pharosscan.xyz/tx/0x2e750f6e05c948946b956efdd06e02fe9a59532e6d4bee069c286d78311e3f09) |
| `02-revert-and-ledger-forensics/aRevertStep` | `0x53` | REVERTED (0x0) | `0x29879768...` | `0.000034233 PROS` | Payer (0xfa219F1493D5ee63cEbC266327E40F0A299D431B) via SponsorRegistry | [0x360331d8378682b916dac087615945f169c661afda28ae8bb32a0017e679cad5](https://atlantic.pharosscan.xyz/tx/0x360331d8378682b916dac087615945f169c661afda28ae8bb32a0017e679cad5) |
| `02-revert-and-ledger-forensics/aDirectWillPayStep` | `0x2` | SUCCESS (0x1) | `0x29879768...` | `0.000029938 PROS` | Sender (0x29879768DE8D00EFFBEDF60bA681779434d5f798) | [0x9e301b1bf2...](https://atlantic.pharosscan.xyz/tx/0x9e301b1bf27fcb6a02631229c32cd7824f665b9e7be3abcb12489f70ec336c2d) |
| `dust-door-unactivated-sender-1wei-fund` | `0x2` | SUCCESS (0x1) | `0x29879768...` | `0.000021055 PROS` | Sender (W) | [0xd8a7040ccf9154f791a01666a718946d6a38bf4d759e9fb45171d3886c30d4cb](https://atlantic.pharosscan.xyz/tx/0xd8a7040ccf9154f791a01666a718946d6a38bf4d759e9fb45171d3886c30d4cb) |
| `dust-door-activate-fresh` | `0x2` | SUCCESS (0x1) | `0x29879768...` | `0.000092532 PROS` | Sender (W) | [0x9fb87d0e60f5...](https://atlantic.pharosscan.xyz/tx/0x9fb87d0e60f5ef0201ac66ef95917f6e9f2e023a6f04a6b6bf032b2e485353a0) |
| `targeted-sponsor-door-fund` | `0x2` | SUCCESS (0x1) | `0x29879768...` | `0.000021055 PROS` | Sender (W) | [0x3833e628572e...](https://atlantic.pharosscan.xyz/tx/0x3833e628572e44d1d75e2abfa9558b8deb0acd6b0cbfdddb5ca7a6ed9086fb6e) |
| `targeted-sponsor-door-activate` | `0x53` | SUCCESS (0x1) | `0x29879768...` | `0.000107594 PROS` | Payer (0x78e4F60a08118F57b63f063bAC296cC38a4adA66) via TargetedSponsor | [0xe63be763ead0...](https://atlantic.pharosscan.xyz/tx/0xe63be763ead08c0966601ce81351da139fc5a19783cb8540161d56f9d14e99f0) |
| `challenge-quota-boundary-c` | `0x53` | REVERTED (0x0), raw revert `0x` (empty) | `0x45B3B40d...` | `0.000028612 PROS` | Sender (0x45B3B40dCa07b9677DA002213e6b22f5d70CE235) | [0xe12d77d990...](https://atlantic.pharosscan.xyz/tx/0xe12d77d99036ed1dee09cc2cc968211e135806562585589b40b09e07601728cb) |
| `dec17-fund-door (gasUsed 21,055)` | `0x2` | SUCCESS (0x1) | `0x29879768...` | `0.000021055 PROS` | Sender (W) | [0xc5474cc8270a8d8b9335702b15551b1c4bd3f4793875ec3aab2f777d420dbbcc](https://atlantic.pharosscan.xyz/tx/0xc5474cc8270a8d8b9335702b15551b1c4bd3f4793875ec3aab2f777d420dbbcc) |
| `dec17-activate (gasUsed 107,594)` | `0x53` | SUCCESS (0x1) | `0x29879768...` | `0.000107594 PROS` | Payer (0x78e4F60a08118F57b63f063bAC296cC38a4adA66) via TargetedSponsor | [0x7962ebd6af19aca3b00f54c79de5e19ba3d279c05889f37581f66e25c1482228](https://atlantic.pharosscan.xyz/tx/0x7962ebd6af19aca3b00f54c79de5e19ba3d279c05889f37581f66e25c1482228) |
| `dec17-work-1 (gasUsed 36,575)` | `0x53` | SUCCESS (0x1) | `0x79D83AD9...` | `0.000036575 PROS` | Payer (0x78e4F60a08118F57b63f063bAC296cC38a4adA66) via TargetedSponsor | [0xce57f970e97decaced67da0d61c6ce63a047a5c836407346aaeb851849889c64](https://atlantic.pharosscan.xyz/tx/0xce57f970e97decaced67da0d61c6ce63a047a5c836407346aaeb851849889c64) |
| `dec17-work-2 (gasUsed 36,575)` | `0x53` | SUCCESS (0x1) | `0x79D83AD9...` | `0.000036575 PROS` | Payer (0x78e4F60a08118F57b63f063bAC296cC38a4adA66) via TargetedSponsor | [0x6e916d5a9140ccc1b084dd4edd7d802dad0aa5edcca206f03a9c054550981b4d](https://atlantic.pharosscan.xyz/tx/0x6e916d5a9140ccc1b084dd4edd7d802dad0aa5edcca206f03a9c054550981b4d) |
| `dec17-work-3 (gasUsed 36,575)` | `0x53` | SUCCESS (0x1) | `0x79D83AD9...` | `0.000036575 PROS` | Payer (0x78e4F60a08118F57b63f063bAC296cC38a4adA66) via TargetedSponsor | [0x90a8b70e8f2dcbf18471e607ecdd6b96fb60ee35f3a4f063a5103f17037e8e31](https://atlantic.pharosscan.xyz/tx/0x90a8b70e8f2dcbf18471e607ecdd6b96fb60ee35f3a4f063a5103f17037e8e31) |

## Boundaries

### Boundary 1: ChallengeSponsor quota (B vs C)

Same ChallengeSponsor (`0xfa219F14...`), same target (`ReferenceApp`), same calldata `run(1)`, value 0, empty payerData. Remaining quota differs.

| Sender | Tx | Remaining before | Policy | Receipt | Fee bearer | Fee |
| --- | --- | --- | --- | --- | --- | --- |
| B `0xb0a96387...` | [`0x2e750f6e...`](https://atlantic.pharosscan.xyz/tx/0x2e750f6e05c948946b956efdd06e02fe9a59532e6d4bee069c286d78311e3f09) | 0.01 PROS | Approved | type `0x53`, status 1, gasUsed 34,266 | ChallengeSponsor | `0.000034266 PROS` |
| C `0x45B3B40d...` | [`0xe12d77d9...`](https://atlantic.pharosscan.xyz/tx/0xe12d77d99036ed1dee09cc2cc968211e135806562585589b40b09e07601728cb) | 0 PROS | `InsufficientBudget` | type `0x53`, status 0, gasUsed 28,612, raw revert `0x` | Sender C | `0.000028612 PROS` |

C's gas estimate reverted with no data; gas limit `100000` was chosen explicitly. Parent-block sponsored replay also returns empty revert data `0x`. At the mined block, `checkPayment` returns `InsufficientBudget` (9) and `remainingBudgetWei(C)` stayed 0. See [`challenge-quota-boundary-c.json`](challenge-quota-boundary-c.json).

### Boundary 2: Fresh-sender activation gate

The Dec 17 agent run started with agent `0x79D83AD98317e93C2Ae3195fd6EF64ED042cDa85` at 0 wei, nonce 0, not activated. Its first signed call, a sponsored `ReferenceApp.run(1)`, was refused at submit with `SENDER_NOT_ACTIVATED` and errcode `80004`, errmsg `INVALID_ACCOUNT_ADDRESS`; nothing was mined. W then called `Door.activate(agent)` in tx `0x7962ebd6af19aca3b00f54c79de5e19ba3d279c05889f37581f66e25c1482228`, paid by TargetedSponsor. The identical signed transaction was mined as Work 1, `0xce57f970e97decaced67da0d61c6ce63a047a5c836407346aaeb851849889c64`, also paid by TargetedSponsor. Work 2 and Work 3, `0x6e916d5a9140ccc1b084dd4edd7d802dad0aa5edcca206f03a9c054550981b4d` and `0x90a8b70e8f2dcbf18471e607ecdd6b96fb60ee35f3a4f063a5103f17037e8e31`, were also sponsor-paid. The refused submit and Work 1 share hash `0xce57f970e97decaced67da0d61c6ce63a047a5c836407346aaeb851849889c64`.

Supporting evidence from Dec 13: the earlier fresh wallet was refused with `SENDER_NOT_ACTIVATED`, then approved the same request after W funded Door with 1 wei and activated it (`0xd8a7040c...`, `0x9fb87d0e...`). No sponsored `ReferenceApp` call was broadcast in that earlier test.

### Control

B's successful sponsored request, paid by ChallengeSponsor `0.000034266 PROS` (`0x2e750f6e...`).

The historical `cSpoofAttempt` receipt remains a reverted caller/payer-data isolation probe and is not counted as a quota boundary. For `0x93fc0b1a...`, the sender balance fell by exactly `gasUsed * effectiveGasPrice`, so the fee bearer is the sender.

## Fresh Unactivated Sender Boundary

- Fresh wallet: `0x7c342c02AAfFFF4eA6243DB352fd7Ea763aeD0F6`.
- Before activation, the local TargetedSponsor preflight for `ReferenceApp.run(1)` refused to sign or broadcast with `SENDER_NOT_ACTIVATED`.
- W sent 1 wei to Door, then called `Door.activate(fresh)`. Both transactions were type `0x2` and status 1. The activation delivered exactly 1 wei; the fresh wallet nonce remained 0, and Door returned to a 0-wei balance.
- Re-running the same preflight approved the request. Estimated gas was `48119`, planned gas limit `57743`, and upfront sponsor reserve `0.00057743 PROS`. The signed sponsored transaction was not broadcast.
- Relayer fees for this boundary were `0.000113587 PROS` actual. With prior spend of `0.004980681 PROS`, cumulative spend is `0.005094268000000001 PROS`, below the approved `0.0069 PROS` cap.
- Machine-readable receipt and decision details: [`dustdoor-boundary-fund.json`](dustdoor-boundary-fund.json), [`dustdoor-boundary-activation.json`](dustdoor-boundary-activation.json), and [`dustdoor-boundary-summary.json`](dustdoor-boundary-summary.json).

## TargetedSponsor-Paid Door Activation

- Fresh receiver F: `0x67b65A81A585564B365c79fc4F90ed3f6CC5b908`, initially 0 wei, nonce 0. TargetedSponsor's `willPay` preview was true for W calling `Door.activate(F)`. The guard passed a read-only simulation and estimated 136,026 gas.
- W first funded Door with 1 wei, type `0x2`, status 1, [tx `0x3833e628572e44d1d75e2abfa9558b8deb0acd6b0cbfdddb5ca7a6ed9086fb6e`](https://atlantic.pharosscan.xyz/tx/0x3833e628572e44d1d75e2abfa9558b8deb0acd6b0cbfdddb5ca7a6ed9086fb6e). Gas used 21,055, actual W fee `0.000021055 PROS` plus 1 wei value.
- TargetedSponsor then paid for W's type `0x53` call to `Door.activate(F)`, status 1, [tx `0xe63be763ead08c0966601ce81351da139fc5a19783cb8540161d56f9d14e99f0`](https://atlantic.pharosscan.xyz/tx/0xe63be763ead08c0966601ce81351da139fc5a19783cb8540161d56f9d14e99f0). Gas used 107,594; sponsor fee `0.000107594 PROS`. W's balance stayed unchanged across this sponsored transaction, though W's nonce advanced.
- After activation, F held 1 wei and its nonce remained 0. Door balance returned to 0; `Door.relayer()` remained W. W cumulative spend including the earlier boundary, this task and the Dec 17 agent-loop rerun is `0.005157433 PROS`, below the approved `0.0069 PROS` cap. No `ReferenceApp` transaction from F was sent.
- Complete transaction fields and before/after state: [`targeted-sponsor-door-activation.json`](targeted-sponsor-door-activation.json).

## Reproduction Commands

This Door repo only ships the contract, checked-in bytecode, and evidence. Sponsor challenge scripts (`./lab`, `npm run challenge:01/02`, `.env.example`) are not included here.

```bash
npm install solc@0.8.24
./reproduce.sh
```

Expected: creation 1565 bytes, runtime 1409 bytes, `runtime MATCH deployed bytecode`. To compare against live chain code, run the `eth_getCode` snippet in the README Reproduce section.