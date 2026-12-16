# Dust Door build audit

This audit applies the project checklist to Door `main` at commit `2cf3e8f` (wallet-state activation and submit logging), after the integration kit merge. It distinguishes repository evidence from claims that need more validation. No contract or testnet state was changed for this review.

## 1. Problem first

The project addresses the first-transaction hurdle for a fresh wallet in a sponsor-gated flow. `evidence/dustdoor-boundary-summary.json` records a TargetedSponsor preflight refusal with `SENDER_NOT_ACTIVATED` before Door activation and approval after activation. `contracts/DustDoor.sol` implements the funding step by sending exactly 1 wei to an eligible wallet.

The repository demonstrates this narrow technical problem. It does not contain user interviews, usage data, or a comparison of alternative onboarding flows, so it does not establish how many users face the problem or whether Door is the best solution.

## 2. Clear concept

One line: a trusted relayer asks Dust Door to send 1 wei to an eligible fresh wallet so the wallet can enter a sponsor-gated transaction flow.

The README sequence diagram shows the roles and both sponsorship paths. Keep them distinct: a wallet's later sponsored `ReferenceApp.run(1)` call and a sponsor-paid relayer call to `Door.activate(F)` are separate flows, with separate evidence.

## 3. Originality

The implementation combines a relayer-controlled 1-wei activation contract with a sponsor's sender-activation policy. The repository proves that this combination works in the documented testnet cases. It does not include outside research or comparisons that establish market or technical novelty. Treat originality as unvalidated rather than claiming that no equivalent exists.

## 4. Engineering decisions

The source uses explicit checks for relayer authorization, repeat activation, zero balance, no deployed code, and a per-bucket cap. It records activation before transferring funds, and reverts if the transfer fails. Eight modulo buckets bound activations per epoch and share capacity between addresses that map to the same bucket. The owner can advance epochs and rotate the relayer. The contract has no pause, upgrade, or withdrawal path.

These choices are visible in `contracts/DustDoor.sol` and are described in the README's limits section. The trust boundary remains important: the relayer chooses recipients, while the contract checks freshness and bucket capacity. The contract does not provide Sybil resistance.

Preflight is a separate policy check, not an authorization guarantee. The contract's `activate` method does not call `willPay` or the sponsor. A relayer can fund an address even when that sponsor later refuses the wallet's transaction.

## 5. Completeness and safety

The repository has 9 offline Foundry tests in `test/DustDoorOffline.t.sol` and 28 offline agent tests (`agent/npm test`); `forge test` passes 9/9 and the agent suite passes 28/28. Coverage includes relayer-only activation, one-shot and repeat activation, fresh and funded senders, code-bearing senders, bucket caps, failed transfers, owner-only setters, relayer rotation and epoch rollover, plus the latest wallet-state activation gating and submit-gate logging. The reproduction script compiles the source and compares runtime bytecode, which is an identity check rather than a behavioral test; these suites supply that coverage offline. CI runs only the manual GitHub Pages deploy, so no workflow executes either suite on push. Before treating this as production-ready, wire both suites into CI on push, add integration coverage against the real sponsor, review the no-withdrawal and relayer trust decisions, and commission an independent security review. No production deployment is recommended by this audit.

## 6. Evidence

The historical `cSpoofAttempt` was not valid evidence of a zero-quota boundary: it used payer data naming W, and the receipt alone did not show that quota enforcement caused the revert. The on-chain quota boundary is the B/C pair on ChallengeSponsor: same sponsor, target, `run(1)` calldata, value 0, and empty payerData. B (`0x2e750f6e`) had 0.01 PROS remaining, was Approved, and was sponsor-paid `0.000034266 PROS`. C (`0xe12d77d990`) had 0 remaining, got `InsufficientBudget`, paid `0.000028612 PROS`, and its sponsored replay revert payload is empty (`0x`). C's gas estimate also reverted with no data. `checkPayment` at C's mined block returns `InsufficientBudget` with remainingWei 0.

The proof pack also records the fresh-wallet TargetedSponsor preflight transition (`SENDER_NOT_ACTIVATED` then approved), TargetedSponsor-paid `Door.activate(F)`, and a separate earlier successful fresh-wallet sponsored `ReferenceApp.run(1)`: [`0x65d8860362482932575dc4317b8a2d4a34aaff190c837a5914b5edc29773ce41`](https://atlantic.pharosscan.xyz/tx/0x65d8860362482932575dc4317b8a2d4a34aaff190c837a5914b5edc29773ce41). The later preflight-boundary test did not broadcast a ReferenceApp transaction. The testnet deployment source is reported as verified and bytecode-matched.

The on-chain receipts support the transaction claims. Preflight approval is a local sponsor decision, not an on-chain receipt. Keep that distinction in future claims and demos. The offline test suites are deterministic and do not touch testnet; the on-chain receipts remain the evidence for live behavior. The repository does not report product usage, conversion, or reliability metrics, so none should be inferred from these tests.

## 7. Onboarding

A new reader can find the one-line product description, Mermaid flow, deployment address, compiler settings, transaction links, limits, and a reproduction command in the README. The proof pack supplies additional transaction and fee detail. The README's demo-video line is Tommy's explicit placeholder and was left untouched, per his instruction; the watch page and `agent/run.mjs` are the live demo path.

The current reproduction path verifies compilation and deployed runtime identity only. It does not reproduce the sponsor preflight or live sponsorship transaction. Be explicit about that scope when asking a judge or reviewer to rerun the project. The offline test suite does not touch testnet or sign transactions; it covers contract control flow only, and the live evidence remains the receipts and preflight records.

## Scope choices

This repository does not implement a production faucet, Sybil-resistant distribution, a pause or upgrade mechanism, a withdrawal path, or a multi-chain deployment. It demonstrates one testnet activation and sponsorship flow. These omissions are documented as limits, not presented as completed capabilities.

## Verdict

Dust Door is a narrowly scoped, bytecode-verified testnet proof with useful transaction evidence. The checklist's offline test gaps are closed: 9 contract tests and 28 agent tests pass. It is still not a production-ready onboarding service. Remaining work is CI wiring, sponsor integration coverage, review of the no-withdrawal and relayer trust decisions, and an independent security review. Do not send further live transactions until a test plan and budget are explicitly approved.
