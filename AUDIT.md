# Dust Door build audit

This audit applies the project checklist to the repository at commit `763612c1db9f92b8635a8ba0447c5af6a08a992c`. It distinguishes repository evidence from claims that need more validation. No contract or testnet state was changed for this review.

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

The repository contains source, compiler artifacts, a reproduction script, transaction receipts, and a written limits section. The README records a byte-for-byte match between the rebuilt and deployed runtime. The source is still a testnet proof, not an audited production faucet.

There is no checked-in runtime unit-test suite or CI workflow. `npm test --if-present` therefore does not exercise contract behavior. The reproduction script compiles the source and compares runtime bytecode, which is a useful identity check but not a substitute for tests of access control, freshness, cap boundaries, failed transfers, epoch changes, and relayer rotation.

Before treating this as production-ready, add offline behavioral tests for those cases, review the no-withdrawal and relayer trust decisions, and commission an independent security review. No production deployment is recommended by this audit.

## 6. Evidence

The historical `cSpoofAttempt` was not valid evidence of a zero-quota boundary: it used payer data naming W, and the receipt alone did not show that quota enforcement caused the revert. A later clean call from C, `0xe12d77d990...` at block `34,799,812`, is the on-chain quota boundary. Preflight and `checkPayment` at that block both return `InsufficientBudget` with remainingWei 0, the receipt is type `0x53` status 0 with C paying `0.000028612 PROS`, and `remainingBudgetWei(C)` stayed 0. The transaction's own revert payload is empty (`0x`) on a parent-block replay, so the quota cause is carried by the policy read and fee attribution, not by a decoded custom error.

The proof pack records successful and reverted transactions, fee attribution, a B successful control, and the fresh-wallet TargetedSponsor preflight transition. A separate earlier transaction confirms a fresh wallet's sponsored `ReferenceApp.run(1)` call succeeded: [`0x65d8860362482932575dc4317b8a2d4a34aaff190c837a5914b5edc29773ce41`](https://atlantic.pharosscan.xyz/tx/0x65d8860362482932575dc4317b8a2d4a34aaff190c837a5914b5edc29773ce41), type `0x53`, status 1, 36,575 gas. The README's later fresh-wallet preflight test did not broadcast a ReferenceApp transaction. That is accurate and distinct from this earlier successful `run(1)` transaction. The testnet deployment source is reported as verified and bytecode-matched.

The on-chain receipts support the transaction claims. Preflight approval is a local sponsor decision, not an on-chain receipt. Keep that distinction in future claims and demos. The repository does not report product usage, conversion, or reliability metrics, so none should be inferred from these tests.

## 7. Onboarding

A new reader can find the one-line product description, Mermaid flow, deployment address, compiler settings, transaction links, limits, and a reproduction command in the README. The proof pack supplies additional transaction and fee detail.

The current reproduction path verifies compilation and deployed runtime identity only. It does not reproduce the sponsor preflight or live sponsorship transaction. Be explicit about that scope when asking a judge or reviewer to rerun the project.

## Scope choices

This repository does not implement a production faucet, Sybil-resistant distribution, a pause or upgrade mechanism, a withdrawal path, or a multi-chain deployment. It demonstrates one testnet activation and sponsorship flow. These omissions are documented as limits, not presented as completed capabilities.

## Verdict

Dust Door is a narrowly scoped, bytecode-verified testnet proof with useful transaction evidence. It is not a production-ready onboarding service. Before treating this as production-ready, add offline behavioral tests for relayer authorization, repeat activation, freshness, cap boundaries, failed transfers, epoch changes, and relayer rotation, then obtain independent security review. Do not send further live transactions until a test plan and budget are explicitly approved.
