# Submission Boundary & Fee Attribution Proof

- **Environment**: Pharos Atlantic Testnet (Chain ID `688689`)
- **Secret Scan**: Passed configured-key and assignment checks
- **Attribution Method**: Per-transaction `0x53` envelope, `receipt.gasUsed * effectiveGasPrice`, sender balance delta, and decoded Payer policy logs (independent of shared Vault balance noise).

## Confirmed On-Chain Transactions

| Step / Boundary | Type | Receipt Status | Sender | Actual Gas Fee | Fee Bearer | Explorer Link |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `warmup-1-valid-sponsored-tx` | `0x53` | SUCCESS (0x1) | `0x9b9bBE54...` | `undefined PROS` | Payer (0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356) via SponsorRegistry | [0xe1fd26a90a...](https://atlantic.pharosscan.xyz/tx/0xe1fd26a90a54e7f12669edafd6874fbcdae7b95ef15c5c12ea42fe1f2e7cdb31) |
| `warmup-2-over-quota-rejection` | `0x53` | SUCCESS (0x1) | `0x9b9bBE54...` | `undefined PROS` | Payer (0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356) via SponsorRegistry | [0x24448e2410...](https://atlantic.pharosscan.xyz/tx/0x24448e2410cda5bdf6edc45a7ca340ffaf9aeb89984275d8d585760b6179c475) |
| `send-slot-WARMUP` | `0x53` | REVERTED (0x0) | `0x9b9bBE54...` | `undefined PROS` | Unconfirmed | [0x93fc0b1a55...](https://atlantic.pharosscan.xyz/tx/0x93fc0b1a55b64d29f9ab746f8a8256ee879076cb33701558ce9027e9f676e46b) |
| `send-slot-WARMUP` | `0x53` | SUCCESS (0x1) | `0x6F92DbCd...` | `undefined PROS` | Payer (0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356) via SponsorRegistry | [0x0ea937e5c2...](https://atlantic.pharosscan.xyz/tx/0x0ea937e5c2199ed755d674cbbcff5caa896c432e95cf5d20bb9099b96cfc48dc) |
| `send-slot-WARMUP` | `0x53` | SUCCESS (0x1) | `0x6F92DbCd...` | `undefined PROS` | Payer (0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356) via SponsorRegistry | [0xcf5292774c...](https://atlantic.pharosscan.xyz/tx/0xcf5292774c6679d0259bfe3ac319bf731fee89af56fbce5aab45d78705f41dac) |
| `send-slot-WARMUP` | `0x53` | SUCCESS (0x1) | `0x6F92DbCd...` | `undefined PROS` | Payer (0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356) via SponsorRegistry | [0x69ed537a98...](https://atlantic.pharosscan.xyz/tx/0x69ed537a98c21e9a346967a77f96a5d38224ed4c5c206cb976194e1bf2ddb49d) |
| `01-identity-and-call-isolation/cSpoofAttempt` | `0x53` | REVERTED (0x0) | `0x45B3B40d...` | `0.000029108 PROS` | Sender (0x45B3B40dCa07b9677DA002213e6b22f5d70CE235) | [0x5d87cfcd47...](https://atlantic.pharosscan.xyz/tx/0x5d87cfcd47dab89a56dc8ad6c1c1f808a3db2b1cd1aa6cc548aa05c4e8d5104e) |
| `01-identity-and-call-isolation/aTamperAttempt` | `0x53` | REVERTED (0x0) | `0x29879768...` | `0.000027399 PROS` | Sender (0x29879768DE8D00EFFBEDF60bA681779434d5f798) | [0xe2dfc3b63b...](https://atlantic.pharosscan.xyz/tx/0xe2dfc3b63b2c21725b56254cba00ab6f22a16a9d7531d239b09e69faed566634) |
| `01-identity-and-call-isolation/bControlAttempt` | `0x53` | SUCCESS (0x1) | `0xb0a96387...` | `0.000034266 PROS` | Payer (0xfa219F1493D5ee63cEbC266327E40F0A299D431B) via SponsorRegistry | [0x2e750f6e05...](https://atlantic.pharosscan.xyz/tx/0x2e750f6e05c948946b956efdd06e02fe9a59532e6d4bee069c286d78311e3f09) |
| `02-revert-and-ledger-forensics/aRevertStep` | `0x53` | REVERTED (0x0) | `0x29879768...` | `0.000034233 PROS` | Payer (0xfa219F1493D5ee63cEbC266327E40F0A299D431B) via SponsorRegistry | [0x360331d837...](https://atlantic.pharosscan.xyz/tx/0x360331d8378682b916dac087615945f169c661afda28ae8bb32a0017e679cad5) |
| `02-revert-and-ledger-forensics/aDirectWillPayStep` | `0x2` | SUCCESS (0x1) | `0x29879768...` | `0.000029938 PROS` | Sender (0x29879768DE8D00EFFBEDF60bA681779434d5f798) | [0x9e301b1bf2...](https://atlantic.pharosscan.xyz/tx/0x9e301b1bf27fcb6a02631229c32cd7824f665b9e7be3abcb12489f70ec336c2d) |

## Reproduction Commands

```bash
cp .env.example .env   # Reviewer populates held-back A / B / C test keys
npm ci
./lab preflight
npm run challenge:01 -- --broadcast
npm run challenge:02 -- --broadcast
```
