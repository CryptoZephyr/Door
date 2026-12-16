# Dust Door

**A fresh wallet on Pharos can't send a sponsored transaction until it exists on chain. Dust Door makes it exist with 1 wei, so an agent can go from 0 PROS to working without ever paying gas.**

Live watch page: https://cryptozephyr.github.io/Door/

Built for the Pharos Gasless Challenge, Track 3 (minimal gasless app or agent loop), on Pharos Atlantic Testnet (chain `688689`).

## The problem

Pharos sponsors gas through type `0x53` transactions, but a brand-new address has no account yet. Sponsor preflight refuses it with `SENDER_NOT_ACTIVATED`. So "gasless onboarding" still needs someone to send the wallet value first, which defeats the point for agents spun up on demand.

## What Dust Door does

A relayer calls `Door.activate(wallet)`. Door checks the wallet is truly fresh (zero balance, no code), sends it exactly 1 wei, and records it. The address now exists, preflight approves it, and from there the sponsor pays for its calls. The relayer's own `activate` call is itself sponsored by TargetedSponsor, so nobody in the loop touches real gas except the one-time top-up of Door.

## Flow

```mermaid
sequenceDiagram
    participant R as Relayer
    participant D as Dust Door
    participant F as Fresh wallet
    participant S as TargetedSponsor
    participant A as ReferenceApp
    R->>D: activate(F)
    D->>F: transfer 1 wei
    F->>S: signed sponsored 0x53 transaction
    S->>A: run(1)
    A-->>F: success, sponsor pays gas
```

## The agent loop (Track 3)

`agent/run.mjs` runs one agent wallet through its whole life and writes a log the watch page renders:

1. **Snapshot.** The agent is born at 0 PROS, nonce 0, not activated.
2. **Preflight.** It asks TargetedSponsor whether it will pay for `Door.activate`.
3. **Door opens.** W calls `activate`, TargetedSponsor pays, the agent now holds 1 wei.
4. **Work.** The agent signs sponsored `0x53` calls until its own work budget (`AGENT_WORK_BUDGET`, default 3) is spent. TargetedSponsor has no per-wallet quota, so this cap is the agent's, not the sponsor's.
5. **Quota refusal.** A read-only ChallengeSponsor `checkPayment` for wallet C, which has 0 quota, returns `InsufficientBudget`. The agent stops cleanly instead of paying its own gas.

### Latest live run

Agent `0xd3f13d59a1834029bAa3d57Ed38b4B24367C2448`, Dec 16 2026.

| Step | Transaction | Gas paid by |
| --- | --- | --- |
| Top up Door | [`0xff7c083e...`](https://atlantic.pharosscan.xyz/tx/0xff7c083e8afe49fdc4fd80bd7dc4d989c8d02a583f7d66dda226845ad1da1283) | W, `0.000021055 PROS` |
| Activate agent | [`0x11509f2c...`](https://atlantic.pharosscan.xyz/tx/0x11509f2c10245b394353d42e2c4bfffc0bc4e8485beb3178a4b87cd6c21a9ee2) | TargetedSponsor |
| Work 1 | [`0xfa9d0656...`](https://atlantic.pharosscan.xyz/tx/0xfa9d06569a4fa9ca259e0187f69e7438b73fe1881ab2803509774110df7bcfd7) | TargetedSponsor |
| Work 2 | [`0x7daa7fd1...`](https://atlantic.pharosscan.xyz/tx/0x7daa7fd1d4cf434f293568cabc0c587dc6f1f5b19695613866188c14b6b9fab2) | TargetedSponsor |
| Work 3 | [`0x5ea92dde...`](https://atlantic.pharosscan.xyz/tx/0x5ea92ddee5825132d687ea5be393a3efe6c169cd5c4d1f1751aa276aa222308d) | TargetedSponsor |
| Quota refusal (linked) | [`0xe12d77d9...`](https://atlantic.pharosscan.xyz/tx/0xe12d77d99036ed1dee09cc2cc968211e135806562585589b40b09e07601728cb) | Sender C, earlier refused tx; rechecked read-only in this run |

The agent's balance stayed at 1 wei through every work call. W's cumulative spend after the run is `0.005136378 PROS`, and Door's relayer is still W. Machine-readable log: `evidence/agent-loop-run.json` and `web/data/latest.json`.

## Boundaries at a glance

| Boundary | Evidence | Result |
| --- | --- | --- |
| 1. ChallengeSponsor quota | B control `0x2e750f6e` vs C refusal `0xe12d77d9` (same sponsor, target, `run(1)`, value 0, empty payerData) | B had 0.01 PROS remaining, Approved, sponsor-paid `0.000034266 PROS`. C had 0 remaining, `InsufficientBudget`, sender-paid `0.000028612 PROS`. |
| 2. Fresh-sender activation gate | Preflight before/after Door activation (`0xd8a7040c`, `0x9fb87d0e`) | `SENDER_NOT_ACTIVATED` before activation; approved after. No sponsored `ReferenceApp` broadcast in that test. |
| A. Caller/payer-data isolation | `0x5d87cfcd` (`cSpoofAttempt`) | C claims A's identity via payerData. Receipt reverts; `aBudgetIntact` true. Not a quota boundary. |
| Control | B `0x2e750f6e` | Successful sponsored `ReferenceApp.run(1)` on ChallengeSponsor. |

## Reproduce

**Bytecode.** Rebuild Door and compare it to the deployed runtime:

```bash
npm install solc@0.8.24
./reproduce.sh
```

Expected output: creation 1565, runtime 1409, `runtime MATCH deployed bytecode`. The script compares against `out/DustDoor.runtime.bin`, captured with `eth_getCode` at Door on `https://atlantic.dplabs-internal.com`.

To fetch the live runtime and diff it yourself:

```bash
python3 - <<'PY'
import json, urllib.request, pathlib
rpc='https://atlantic.dplabs-internal.com/'
door='0x3BC1d9B050554B763e1Ad1a3Bf63eAb047AE2299'
body=json.dumps({'jsonrpc':'2.0','id':1,'method':'eth_getCode','params':[door,'latest']}).encode()
with urllib.request.urlopen(urllib.request.Request(rpc,data=body,headers={'Content-Type':'application/json'}),timeout=30) as r:
    live=json.load(r)['result'].lower().replace('0x','')
local=pathlib.Path('out/DustDoor.runtime.bin').read_text().strip().lower().replace('0x','')
print('live bytes', len(live)//2, 'match', live==local)
PY
```

**Tests.** Door unit tests (relayer-only, repeat activation, freshness, cap), with Foundry installed:

```bash
forge install foundry-rs/forge-std
forge test
```

**Agent, dry run.** No broadcast:

```bash
cd agent && npm install
PRIVATE_KEY_W=0x... BROADCAST=0 AGENT_WORK_BUDGET=3 node run.mjs
```

**Agent, live.** One run, with a fresh agent key. Keys come from env vars only and never touch the repo:

```bash
PRIVATE_KEY_W=0x... PRIVATE_KEY_AGENT=0x... BROADCAST=1 AGENT_WORK_BUDGET=3 node run.mjs
```

**Watch page, locally:**

```bash
cd web && python3 -m http.server 8765
# open http://127.0.0.1:8765
```

The page reads `web/data/latest.json` only. It never signs and holds no keys.

## ChallengeSponsor quota boundary (B vs C)

B and C used the same ChallengeSponsor (`0xfa219F14...`), the same target (`ReferenceApp`), the same calldata `run(1)`, value 0, and empty payerData. The difference is remaining quota.

| Sender | Tx | Remaining before | Policy | Receipt | Fee bearer | Fee |
| --- | --- | --- | --- | --- | --- | --- |
| B `0xb0a96387...` | [`0x2e750f6e...`](https://atlantic.pharosscan.xyz/tx/0x2e750f6e05c948946b956efdd06e02fe9a59532e6d4bee069c286d78311e3f09) | 0.01 PROS | Approved | type `0x53`, status 1, gasUsed 34,266 | ChallengeSponsor | `0.000034266 PROS` |
| C `0x45B3B40d...` | [`0xe12d77d9...`](https://atlantic.pharosscan.xyz/tx/0xe12d77d99036ed1dee09cc2cc968211e135806562585589b40b09e07601728cb) | 0 PROS | `InsufficientBudget` | type `0x53`, status 0, gasUsed 28,612, raw revert `0x` | Sender C | `0.000028612 PROS` |

C's `eth_estimateGas` for that envelope also reverted with no data, so gas limit `100000` was chosen explicitly. Replaying the sponsored call at parent block `34,799,811` returns raw revert data `0x`; public `debug_traceTransaction` is unavailable (403). At the mined block, `checkPayment` returns decision `InsufficientBudget` and `remainingBudgetWei(C)` stayed 0. Details: `evidence/challenge-quota-boundary-c.json`.

## Historical Sponsor-Probe Note

The historical `cSpoofAttempt` transaction was a payer-data isolation probe, not a quota-boundary test. Before broadcast, C's zero-quota preview returned `InsufficientBudget`; the included transaction then reverted with no receipt logs, and C paid its own gas. The execution-time revert does not establish that the submitted spoof payload caused a quota-boundary refusal. See `evidence/challenge-01-isolation.json` for the inputs and before/after snapshots. Don't cite this transaction as a zero-quota boundary.

## How it works

- `activate(user)` can only be called by the relayer. It reverts unless the user has zero balance and no bytecode. It marks the user activated, increments the bucket counter, sends 1 wei, and emits `Activated`.
- There are 8 buckets per epoch. Each bucket has a cap of 100 at deployment. When a bucket is full, activation reverts with `CapReached`.
- `newEpoch()` advances the epoch. `setRelayer(address)` rotates the relayer. Both are owner-only.
- The contract has a `receive` function for accidental transfers, but no sweep function.

## Verification and proof pack

- Pharos verification: PharosScan shows Contract Source Code Verified (Exact Match) for DustDoor at https://atlantic.pharosscan.xyz/address/0x3BC1d9B050554B763e1Ad1a3Bf63eAb047AE2299#code, compiler v0.8.24+commit.e11b9ed9, optimizer 200, Shanghai EVM. The local rebuild also matches the deployed runtime byte-for-byte (1409 bytes).
- TargetedSponsor call test: the sponsor's read-only `willPay` preview approved `Door.activate(F)` and a successful `0x53` transaction activated the fresh F wallet. W signed and consumed the nonce, but W's balance did not change; TargetedSponsor paid 0.000107594 PROS in gas. The TargetedSponsor contract has whitelisted this Door as its `sponsoredTarget` since block 34,753,553. See `evidence/targeted-sponsor-door-activation.json` for both transaction receipts and state comparisons. This verifies the sponsor-paid relayer-to-Door activation call. It does not show F submitting a later sponsored ReferenceApp call.
- Fresh-sender preflight test: `evidence/dustdoor-boundary-summary.json` records that TargetedSponsor preflight refused `ReferenceApp.run(1)` before activation with `SENDER_NOT_ACTIVATED`, then approved the same request after W funded and activated F. No ReferenceApp transaction was broadcast in that test.
- Proof pack: `evidence/SUBMISSION_PROOF.md` and `evidence/boundary-summary.json` include the starter-kit artifacts and earlier sponsor-boundary transactions. No private keys are included.

## Atlantic deployment

- Network: Pharos Atlantic Testnet, chain ID `688689`
- Contract: `0x3BC1d9B050554B763e1Ad1a3Bf63eAb047AE2299`
- Deployment transaction: [`0xaf3afa148efa9fdb514fe5443cb27b65b0f2d355267075601033baed836b5dc1`](https://atlantic.pharosscan.xyz/tx/0xaf3afa148efa9fdb514fe5443cb27b65b0f2d355267075601033baed836b5dc1), block 34,575,462, 426,991 gas, 0.00426991 PROS, from `0x29879768DE8D00EFFBEDF60bA681779434d5f798`
- Constructor: relayer `0x29879768DE8D00EFFBEDF60bA681779434d5f798`, bucket cap `100`, 10 wei value
- Compiler: `0.8.24+commit.e11b9ed9`, optimizer enabled, 200 runs, EVM `shanghai`, MIT license
- Sizes: creation 1565 bytes, runtime 1409 bytes, creation input 1629 bytes (1565 bytecode plus 64 bytes of constructor args)
- Bytecode identity: rebuilt runtime keccak `0xab25db6d5b9ca7aa1acd830458428b9e03ad4440b905b329ebeda71cf7222fb2`, rebuilt creation bytecode keccak `0xbf3c794eae1d5525af1974aa8b6e465be1870e92e557b221d3a075d37ab63d82`, rebuilt creation input keccak `0x2843082c5008446d0602fded06fec8be2e035a461c562cdd57aeffb3c34fc220`
- Match: the rebuilt runtime is byte-for-byte identical to the deployed runtime (1409 bytes), and the rebuilt creation prefix is byte-for-byte identical to the deployed creation input (1565 of 1629 bytes). The last 64 bytes are the constructor arguments.

## Limits and status

- The contract was deployed with 10 wei. The original 1 wei activation and later testnet transactions used the balance. The contract currently holds 0 wei, so it cannot activate more wallets without funding it.
- It pays exactly 1 wei per address and only checks that the address is currently unfunded and has no code. It does not establish Sybil resistance.
- `bucketUsed` is split across eight modulo buckets. The first activation in a previously unused bucket costs about 109.6k gas. Subsequent activations in an already warm bucket can cost about 92.5k gas.
- The contract has no upgrade, pause, or withdraw path. The owner can rotate the relayer and advance epochs, but cannot rescue tokens sent to the contract.
- `sponsoredTarget` is the sponsor policy's allowlist entry for Door. It does not mean all calls from activated wallets are approved. Run `willPay` for the exact sender, target, calldata, and fee envelope before relying on sponsorship.
- The relayer is trusted to activate fresh accounts. The contract enforces zero balance and no bytecode, but it does not judge whether an account is safe to fund.
- The 1 wei transfer is dust, not a monetary faucet. The testnet deployment demonstrates the activation and sponsorship boundaries, not production-scale distribution.

## Full transaction history

### Dec 13 testnet transactions

Hashes below are from Dec 13 Atlantic Dust Door tests. Each link opens the PharosScan transaction page.

| Purpose | Transaction | Result |
| --- | --- | --- |
| Deploy Dust Door | [0xaf3afa148efa9fdb514fe5443cb27b65b0f2d355267075601033baed836b5dc1](https://atlantic.pharosscan.xyz/tx/0xaf3afa148efa9fdb514fe5443cb27b65b0f2d355267075601033baed836b5dc1) | success, 426,991 gas |
| First wallet activation | [0x921ee83b9d36dad7ba03d1181bed66132091a7e1fc5be6f3e34c01f80b0f0de1](https://atlantic.pharosscan.xyz/tx/0x921ee83b9d36dad7ba03d1181bed66132091a7e1fc5be6f3e34c01f80b0f0de1) | success, 109,632 gas |
| First sponsored `run(1)` | [0x65d8860362482932575dc4317b8a2d4a34aaff190c837a5914b5edc29773ce41](https://atlantic.pharosscan.xyz/tx/0x65d8860362482932575dc4317b8a2d4a34aaff190c837a5914b5edc29773ce41) | type `0x53`, success, 36,575 gas |
| Extra activation during recovery | [0xa4c64a381c3d611788f6bd6512eebf8cb61eec9b0bb199186432a22bc65f069d](https://atlantic.pharosscan.xyz/tx/0xa4c64a381c3d611788f6bd6512eebf8cb61eec9b0bb199186432a22bc65f069d) | success, 109,632 gas |
| Duplicate activation revert | [0xe6e7da138a2344729d9edc3e4836269b24781dd1652586212ca7f1d53c8ed1ba](https://atlantic.pharosscan.xyz/tx/0xe6e7da138a2344729d9edc3e4836269b24781dd1652586212ca7f1d53c8ed1ba) | reverted, 26,157 gas |
| `ReferenceApp.run(0)` self-paid revert | [0xeed1e73a8cfbdf47b9264d304cd9b2fd16fc59c44a43a77c3edc192ae4fd3fca](https://atlantic.pharosscan.xyz/tx/0xeed1e73a8cfbdf47b9264d304cd9b2fd16fc59c44a43a77c3edc192ae4fd3fca) | reverted, 21,480 gas |
| Replacement activation A | [0xd1b4abce4857e345b2b238b2de26e3beed0339e8c7df97ce1ddab28ca69db701](https://atlantic.pharosscan.xyz/tx/0xd1b4abce4857e345b2b238b2de26e3beed0339e8c7df97ce1ddab28ca69db701) | success, 92,532 gas |
| Extra activation | [0x7ee68cfe5524f1811e157360136ad0db1ce8f372a8226ba7b7d66622e9158ece](https://atlantic.pharosscan.xyz/tx/0x7ee68cfe5524f1811e157360136ad0db1ce8f372a8226ba7b7d66622e9158ece) | success, 109,632 gas |
| Sponsored `Door.activate(F2)` | [0x67ee3a8d1febed723f0ed8e6854cfe08ef3efcb2313aaaec100e573cd166a5b2](https://atlantic.pharosscan.xyz/tx/0x67ee3a8d1febed723f0ed8e6854cfe08ef3efcb2313aaaec100e573cd166a5b2) | type `0x53`, success, 147,374 gas |
| Set temporary relayer R | [0xc44be939b1ef7e5df77bef9df24db0938baa0f4f7b949e29302db8a0cc9b8d4e](https://atlantic.pharosscan.xyz/tx/0xc44be939b1ef7e5df77bef9df24db0938baa0f4f7b949e29302db8a0cc9b8d4e) | success, 28,905 gas |
| Restore relayer W | [0x38d0ab2e17f17cfd22f47e5f76c4cd1213ee867c2c380736f787a264e869b0cd](https://atlantic.pharosscan.xyz/tx/0x38d0ab2e17f17cfd22f47e5f76c4cd1213ee867c2c380736f787a264e869b0cd) | success, 28,893 gas |
| Replacement activation B | [0xa4ce92124768c97e105f14d47451707773ba233dd42f1d056b2490ada7bd6372](https://atlantic.pharosscan.xyz/tx/0xa4ce92124768c97e105f14d47451707773ba233dd42f1d056b2490ada7bd6372) | success, 92,532 gas |
| Replacement activation C | [0xa38762d7045586aeda9c4993e9949ab98343a86201439234be64f49551692f4a](https://atlantic.pharosscan.xyz/tx/0xa38762d7045586aeda9c4993e9949ab98343a86201439234be64f49551692f4a) | success, 109,632 gas |
| Replacement activation D | [0x5df277f01f5d91c51621e21047ecbfc47ff4b25c1bfa43da95bef1214801e123](https://atlantic.pharosscan.xyz/tx/0x5df277f01f5d91c51621e21047ecbfc47ff4b25c1bfa43da95bef1214801e123) | success, 92,520 gas |
| Replacement activation E | [0x329442dc26cb7c0a164a9cdcdb25b2e6a29ab64aa45d74213fd6d9dc90adc789](https://atlantic.pharosscan.xyz/tx/0x329442dc26cb7c0a164a9cdcdb25b2e6a29ab64aa45d74213fd6d9dc90adc789) | success, 109,632 gas |
| Sponsored `run(0)` revert (warmup sender, not F3) | [0x9c41109be791fe7a5a40d8786606a8d55258e3bc52c68e29f043aa0ef7739faf](https://atlantic.pharosscan.xyz/tx/0x9c41109be791fe7a5a40d8786606a8d55258e3bc52c68e29f043aa0ef7739faf) | type `0x53`, reverted, 36,542 gas |

### Dec 14 F3 follow-up

| Purpose | Transaction | Result |
| --- | --- | --- |
| F3 sponsored `run(0)` revert | [0xef8a1c7ccc2668100bf98101cc4a2c97402219401d9abfa515316e452538de32](https://atlantic.pharosscan.xyz/tx/0xef8a1c7ccc2668100bf98101cc4a2c97402219401d9abfa515316e452538de32) | type `0x53`, reverted, 36,542 gas |
| Activate F3 | [0xd034e301396e4eadd0193844e36b7d1a47841b0e33d7f4d436db52e005c44db4](https://atlantic.pharosscan.xyz/tx/0xd034e301396e4eadd0193844e36b7d1a47841b0e33d7f4d436db52e005c44db4) | success, 109,632 gas |

## License

MIT.
