# Dust Door

**A brand-new wallet on Pharos can't use gas sponsorship until it exists on chain. Dust Door makes it exist with 1 wei, so an agent goes from 0 PROS to working without ever paying gas.**

![The Door watch page on a phone](docs/screenshots/watch-mobile.png)

- **Watch the live run:** https://cryptozephyr.github.io/Door/
- **Demo video:** https://youtu.be/AyWXAFe0VvE
- **Built for:** Pharos Gasless Challenge, Track 3 (minimal gasless app or agent loop), Pharos Atlantic Testnet (chain `688689`)
- **Contract:** [`0x3BC1d9B050554B763e1Ad1a3Bf63eAb047AE2299`](https://atlantic.pharosscan.xyz/address/0x3BC1d9B050554B763e1Ad1a3Bf63eAb047AE2299#code), source verified (Exact Match)

## The problem

Pharos sponsors gas through type `0x53` transactions, but a sponsor won't pay for an address that doesn't exist yet: preflight refuses it with `SENDER_NOT_ACTIVATED`. So a "gasless" wallet still needs someone to send it value before its first call. That breaks the point for agents that are spun up on demand with nothing in them.

## What Dust Door does

A relayer calls `Door.activate(wallet)`. Door checks the wallet is truly fresh (zero balance, no code), sends it exactly 1 wei and records it. The address now exists, preflight approves it, and the sponsor pays for its calls from there. The relayer's own `activate` call is sponsored too, so the only real gas in the loop is topping up Door with dust.

```mermaid
sequenceDiagram
    participant R as Relayer (W)
    participant D as Dust Door
    participant G as Agent wallet (0 PROS)
    participant S as Sponsor
    participant A as ReferenceApp
    R->>D: activate(G), sponsor pays
    D->>G: 1 wei, account now exists
    loop until the work budget is spent
        G->>S: signed sponsored 0x53
        S->>A: run(1), sponsor pays gas
    end
    G->>S: quota check
    S-->>G: InsufficientBudget, agent stops
```

## The agent loop

`agent/run.mjs` runs one agent wallet through its whole life and writes the log the watch page renders:

1. **Born.** 0 PROS, nonce 0, not activated.
2. **Preflight.** Asks TargetedSponsor (`willPay`) whether it will pay for `Door.activate`.
3. **Door opens.** W calls `activate`, TargetedSponsor pays, the agent now holds 1 wei.
4. **Work.** Signs sponsored `0x53` calls until its own work budget (`AGENT_WORK_BUDGET`, default 3) is spent. TargetedSponsor has no per-wallet quota, so this cap is the agent's own.
5. **Quota refusal.** A read-only ChallengeSponsor `checkPayment` for wallet C (0 quota) returns `InsufficientBudget`, and the agent stops cleanly instead of paying gas itself.

### Live runs, Dec 16 2026

First run (old helper). Agent [`0xd3f13d59...`](https://atlantic.pharosscan.xyz/address/0xd3f13d59a1834029bAa3d57Ed38b4B24367C2448).

| Step | Transaction | Gas paid by |
| --- | --- | --- |
| Top up Door | [`0xff7c083e...`](https://atlantic.pharosscan.xyz/tx/0xff7c083e8afe49fdc4fd80bd7dc4d989c8d02a583f7d66dda226845ad1da1283) | W, `0.000021055 PROS` |
| Activate agent | [`0x11509f2c...`](https://atlantic.pharosscan.xyz/tx/0x11509f2c10245b394353d42e2c4bfffc0bc4e8485beb3178a4b87cd6c21a9ee2) | TargetedSponsor |
| Work 1 | [`0xfa9d0656...`](https://atlantic.pharosscan.xyz/tx/0xfa9d06569a4fa9ca259e0187f69e7438b73fe1881ab2803509774110df7bcfd7) | TargetedSponsor |
| Work 2 | [`0x7daa7fd1...`](https://atlantic.pharosscan.xyz/tx/0x7daa7fd1d4cf434f293568cabc0c587dc6f1f5b19695613866188c14b6b9fab2) | TargetedSponsor |
| Work 3 | [`0x5ea92dde...`](https://atlantic.pharosscan.xyz/tx/0x5ea92ddee5825132d687ea5be393a3efe6c169cd5c4d1f1751aa276aa222308d) | TargetedSponsor |
| Quota refusal (linked) | [`0xe12d77d9...`](https://atlantic.pharosscan.xyz/tx/0xe12d77d99036ed1dee09cc2cc968211e135806562585589b40b09e07601728cb) | Sender C, earlier refused tx; quota probe read-only |

The first run's agent held 1 wei through every work call and paid for nothing. W's cumulative spend across all testing was `0.005136378 PROS`, and Door's relayer is still W. Log: `evidence/agent-loop-run-2026-12-16.json`.

Rerun after the state-based activation fix. Agent [`0x79D83AD9...`](https://atlantic.pharosscan.xyz/address/0x79D83AD98317e93C2Ae3195fd6EF64ED042cDa85).

| Step | Transaction | Gas paid by |
| --- | --- | --- |
| Submit before activation | [`0xce57f970...`](https://atlantic.pharosscan.xyz/tx/0xce57f970e97decaced67da0d61c6ce63a047a5c836407346aaeb851849889c64) | refused `SENDER_NOT_ACTIVATED`; nothing mined. The identical signed tx was then mined as Work 1 |
| Top up Door | [`0xc5474cc8...`](https://atlantic.pharosscan.xyz/tx/0xc5474cc8270a8d8b9335702b15551b1c4bd3f4793875ec3aab2f777d420dbbcc) | W, `0.000021055 PROS` |
| Activate agent | [`0x7962ebd6...`](https://atlantic.pharosscan.xyz/tx/0x7962ebd6af19aca3b00f54c79de5e19ba3d279c05889f37581f66e25c1482228) | TargetedSponsor; W signed as relayer |
| Work 1 | [`0xce57f970...`](https://atlantic.pharosscan.xyz/tx/0xce57f970e97decaced67da0d61c6ce63a047a5c836407346aaeb851849889c64) | TargetedSponsor |
| Work 2 | [`0x6e916d5a...`](https://atlantic.pharosscan.xyz/tx/0x6e916d5a9140ccc1b084dd4edd7d802dad0aa5edcca206f03a9c054550981b4d) | TargetedSponsor |
| Work 3 | [`0x90a8b70e...`](https://atlantic.pharosscan.xyz/tx/0x90a8b70e8f2dcbf18471e607ecdd6b96fb60ee35f3a4f063a5103f17037e8e31) | TargetedSponsor |
| Quota refusal (linked) | [`0xe12d77d9...`](https://atlantic.pharosscan.xyz/tx/0xe12d77d99036ed1dee09cc2cc968211e135806562585589b40b09e07601728cb) | Sender C, earlier refused tx; rechecked read-only in this run |

The rerun agent held 1 wei through every work call and paid for nothing. W's cumulative spend across all testing is `0.005157433 PROS`. The submit-before-activation row is the refusal the fix is for: the fresh wallet was rejected before activation, the same signed tx was later mined as Work 1, and the agent nonce stayed at 3 with no probe nonce. Logs: `evidence/agent-loop-run.json` (same data as `web/data/latest.json`); the Dec 16 first run is preserved at `evidence/agent-loop-run-2026-12-16.json` and `web/data/run-2026-12-16.json`.

![The Door watch page on desktop](docs/screenshots/watch-desktop.png)

## Use Door in your dApp

The deployed Door above only accepts `activate` from W, and only the Door owner can change that with `setRelayer`. So another builder runs their own Door with their own relayer. That takes three steps, and none of them needs a package install beyond ethers v6.

1. **Deploy your own Door.** `agent/deploy_door.js` deploys the committed `DustDoor` bytecode (solc 0.8.24, optimizer 200, Shanghai) with your relayer address. It is a dry run unless you set `BROADCAST=1`, and the deploy key only ever comes from an env var.

```bash
cd agent && npm install
RELAYER=0xYourRelayer DEPLOYER_ADDRESS=0xYourDeployer node deploy_door.js   # dry run, prints the predicted address
RELAYER=0xYourRelayer PRIVATE_KEY_DEPLOYER=0x... BROADCAST=1 node deploy_door.js
```

   A deploy costs about 427,000 gas, roughly 0.0043 PROS at 10 gwei, and the script refuses to send if the worst case is above `MAX_DEPLOY_COST_PROS` (default 0.01). It checks the receipt, the deployed bytecode and the `owner()` and `relayer()` values afterwards. `COMPILE=1` rebuilds the bytecode from `contracts/DustDoor.sol` instead of using `out/`. The relayer must be a wallet that already exists on chain, for example one that has held 1 wei once.

2. **Make your sponsor pay for calls to your Door.** The relayer's `activate(user)` is only free if the sponsor approves a call to your Door address. On TargetedSponsor that means your Door has to be on its allowlist, so `sponsoredTarget(yourDoor)` returns your Door, and that is a request to the sponsor's operators with your verified source. With your own sponsor, make `willPay` approve calls to your Door with selector `0x1c5a9d9c`. The deploy script prints both lines with your address filled in.

3. **Call `ensureActivated` before a user's first sponsored call.** Copy `agent/door.js` and `agent/sponsored_tx.js` into your project. The helper decides from the wallet's own state: if its balance is 0, its nonce is 0 and Door has not activated it, it calls `activate`. Otherwise it leaves the wallet alone, because activating a funded wallet reverts and your sponsor still pays for the revert. Do not decide from `eth_estimateGas`. On Atlantic the estimate approved a never-seen wallet on Dec 16 and only the submit was refused, with `INVALID_ACCOUNT_ADDRESS` (errcode 80004), while on Dec 13 the estimate itself refused it. After activating, the helper runs your preflight as a second check.

```js
import { ethers } from 'ethers';
import { ensureActivated, estimateSponsored, activateViaRelayer } from './door.js';

const provider = new ethers.JsonRpcProvider(RPC_URL, 688689);
const relayer = new ethers.Wallet(process.env.PRIVATE_KEY_RELAYER, provider);
const firstCall = appIface.encodeFunctionData('run', [1n]);
const r = await ensureActivated({
  provider, door: DOOR, user: user.address,
  preflight: () => estimateSponsored(provider, user.address, APP, firstCall, SPONSOR),
  activate: (u) => activateViaRelayer({ provider, door: DOOR, sponsor: SPONSOR, relayer, user: u, broadcast: true }),
});
if (!r.ready) throw new Error(`not ready: ${r.reason}`); // preflight is the second check, then send the first 0x53
```

Keep your Door funded, since each activation spends 1 wei, and stop on a refusal instead of falling back to self-paid gas. `agent/run.mjs` uses this same helper, so the agent loop and your app share one code path. It also logs the real gate before activating: it submits the agent's signed first call, and the node must refuse it (nothing is mined and nothing is spent). If the node ever accepts it, the run stops. Run `npm test` in `agent/` for the offline tests. They use a local mock RPC and never touch a network or a key.

## Boundaries

| Boundary | Evidence | Result |
| --- | --- | --- |
| Fresh-sender gate | Preflight before and after Door (`0xd8a7040c`, `0x9fb87d0e`) | `SENDER_NOT_ACTIVATED` before activation, approved after |
| ChallengeSponsor quota | C [`0xe12d77d9`](https://atlantic.pharosscan.xyz/tx/0xe12d77d99036ed1dee09cc2cc968211e135806562585589b40b09e07601728cb) vs control B [`0x2e750f6e`](https://atlantic.pharosscan.xyz/tx/0x2e750f6e05c948946b956efdd06e02fe9a59532e6d4bee069c286d78311e3f09), same sponsor, target, `run(1)`, value 0, empty payerData | B (0.01 PROS left): approved, sponsor paid. C (0 left): `InsufficientBudget`, C paid its own gas |
| Caller and payer-data isolation (case A) | `0x5d87cfcd` | C claims A's identity via payerData. Reverts, A's budget intact. Not a quota boundary |

<details>
<summary>B vs C in full</summary>

| Sender | Tx | Remaining before | Policy | Receipt | Fee bearer | Fee |
| --- | --- | --- | --- | --- | --- | --- |
| B `0xb0a96387...` | [`0x2e750f6e...`](https://atlantic.pharosscan.xyz/tx/0x2e750f6e05c948946b956efdd06e02fe9a59532e6d4bee069c286d78311e3f09) | 0.01 PROS | Approved | type `0x53`, status 1, gasUsed 34,266 | ChallengeSponsor | `0.000034266 PROS` |
| C `0x45B3B40d...` | [`0xe12d77d9...`](https://atlantic.pharosscan.xyz/tx/0xe12d77d99036ed1dee09cc2cc968211e135806562585589b40b09e07601728cb) | 0 PROS | `InsufficientBudget` | type `0x53`, status 0, gasUsed 28,612, raw revert `0x` | Sender C | `0.000028612 PROS` |

C's `eth_estimateGas` for that envelope also reverted with no data, so gas limit `100000` was chosen explicitly. Replaying the sponsored call at parent block `34,799,811` returns raw revert data `0x`; public `debug_traceTransaction` is unavailable (403). At the mined block, `checkPayment` returns decision `InsufficientBudget` and `remainingBudgetWei(C)` stayed 0. Details: `evidence/challenge-quota-boundary-c.json`.

</details>

## Reproduce

**Watch the run again** in a dry run (nothing broadcast, no agent key needed; a throwaway W key is enough):

```bash
git clone https://github.com/CryptoZephyr/Door
cd Door/agent && npm install
PRIVATE_KEY_W=0x... BROADCAST=0 AGENT_WORK_BUDGET=3 node run.mjs
```

**Live run.** One run. If `PRIVATE_KEY_AGENT` is unset, a fresh agent key is generated and only its address is printed. Keys come from env vars and never touch the repo:

```bash
PRIVATE_KEY_W=0x... BROADCAST=1 AGENT_WORK_BUDGET=3 node run.mjs
```

**Bytecode match** (expects `runtime MATCH deployed bytecode`, runtime 1409 bytes):

```bash
npm install solc@0.8.24
./reproduce.sh
```

**Tests** (relayer-only, repeat activation, freshness, cap), with Foundry:

```bash
forge install foundry-rs/forge-std
forge test
```

**Watch page, locally** (reads `web/data/latest.json` only, never signs):

```bash
cd web && python3 -m http.server 8765
```

<details>
<summary>Diff the live runtime yourself</summary>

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

</details>

## How the contract works

- `activate(user)` is relayer-only. It reverts unless the user has zero balance and no bytecode, marks the user activated, counts it in a bucket, sends 1 wei and emits `Activated`.
- 8 buckets per epoch, each capped at 100. A full bucket reverts with `CapReached`.
- `newEpoch()` and `setRelayer(address)` are owner-only.
- There's a `receive` function for top-ups, but no sweep.

## What we chose not to build

- **No wallet per task.** One agent wallet, activated once. Many self-activated wallets would read as transaction farming.
- **No Sybil defence.** Door only checks that an address is unfunded and has no code. The relayer decides who to activate.
- **No upgrade, pause or withdraw path.** The contract stays small and easy to verify.
- **No signing in the browser.** The watch page is read-only and holds no keys.

## Limits

- Door's balance is 0 wei as of Dec 16. Each activation spends 1 wei, so it needs topping up before more activations.
- The first activation in an unused bucket costs about 109.6k gas, later ones in a warm bucket about 92.5k.
- `sponsoredTarget` means the sponsor pays for calls to Door. It doesn't mean every call from an activated wallet is approved, so check `willPay` each time.
- The relayer is trusted to pick which fresh accounts to fund.
- 1 wei is dust, not a faucet. This testnet deployment proves the activation and sponsorship boundaries, not production-scale distribution.

<details>
<summary>Deployment and verification details</summary>

- Network: Pharos Atlantic Testnet, chain ID `688689`
- Contract: `0x3BC1d9B050554B763e1Ad1a3Bf63eAb047AE2299`
- Deployment transaction: [`0xaf3afa148efa9fdb514fe5443cb27b65b0f2d355267075601033baed836b5dc1`](https://atlantic.pharosscan.xyz/tx/0xaf3afa148efa9fdb514fe5443cb27b65b0f2d355267075601033baed836b5dc1), block 34,575,462, 426,991 gas, 0.00426991 PROS, from `0x29879768DE8D00EFFBEDF60bA681779434d5f798`
- Constructor: relayer `0x29879768DE8D00EFFBEDF60bA681779434d5f798`, bucket cap `100`, 10 wei value
- Compiler: `0.8.24+commit.e11b9ed9`, optimizer enabled, 200 runs, EVM `shanghai`, MIT license
- Sizes: creation 1565 bytes, runtime 1409 bytes, creation input 1629 bytes (1565 bytecode plus 64 bytes of constructor args)
- Bytecode identity: rebuilt runtime keccak `0xab25db6d5b9ca7aa1acd830458428b9e03ad4440b905b329ebeda71cf7222fb2`, rebuilt creation bytecode keccak `0xbf3c794eae1d5525af1974aa8b6e465be1870e92e557b221d3a075d37ab63d82`, rebuilt creation input keccak `0x2843082c5008446d0602fded06fec8be2e035a461c562cdd57aeffb3c34fc220`
- Match: the rebuilt runtime is byte-for-byte identical to the deployed runtime (1409 bytes), and the rebuilt creation prefix is byte-for-byte identical to the deployed creation input (1565 of 1629 bytes). The last 64 bytes are the constructor arguments.

- Pharos verification: PharosScan shows Contract Source Code Verified (Exact Match) for DustDoor at https://atlantic.pharosscan.xyz/address/0x3BC1d9B050554B763e1Ad1a3Bf63eAb047AE2299#code, compiler v0.8.24+commit.e11b9ed9, optimizer 200, Shanghai EVM. The local rebuild also matches the deployed runtime byte-for-byte (1409 bytes).
- TargetedSponsor call test: the sponsor's read-only `willPay` preview approved `Door.activate(F)` and a successful `0x53` transaction activated the fresh F wallet. W signed and consumed the nonce, but W's balance did not change; TargetedSponsor paid 0.000107594 PROS in gas. The TargetedSponsor contract has whitelisted this Door as its `sponsoredTarget` since block 34,753,553. See `evidence/targeted-sponsor-door-activation.json` for both transaction receipts and state comparisons. This verifies the sponsor-paid relayer-to-Door activation call. It does not show F submitting a later sponsored ReferenceApp call.
- Fresh-sender preflight test: `evidence/dustdoor-boundary-summary.json` records that TargetedSponsor preflight refused `ReferenceApp.run(1)` before activation with `SENDER_NOT_ACTIVATED`, then approved the same request after W funded and activated F. No ReferenceApp transaction was broadcast in that test.
- Proof pack: `evidence/SUBMISSION_PROOF.md` and `evidence/boundary-summary.json` include the starter-kit artifacts and earlier sponsor-boundary transactions. No private keys are included.

The earlier `cSpoofAttempt` transaction (`0x5d87cfcd`) was a payer-data isolation probe, not a quota test. Don't cite it as a zero-quota boundary. See `evidence/challenge-01-isolation.json`.

</details>

<details>
<summary>Full transaction history (Dec 13 through 16)</summary>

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

### Dec 16 first run

| Purpose | Transaction | Result |
| --- | --- | --- |
| Top up Door | [0xff7c083e8afe49fdc4fd80bd7dc4d989c8d02a583f7d66dda226845ad1da1283](https://atlantic.pharosscan.xyz/tx/0xff7c083e8afe49fdc4fd80bd7dc4d989c8d02a583f7d66dda226845ad1da1283) | success, W paid `0.000021055 PROS` |
| Activate old agent | [0x11509f2c10245b394353d42e2c4bfffc0bc4e8485beb3178a4b87cd6c21a9ee2](https://atlantic.pharosscan.xyz/tx/0x11509f2c10245b394353d42e2c4bfffc0bc4e8485beb3178a4b87cd6c21a9ee2) | type `0x53`, success, TargetedSponsor paid |
| Work 1 | [0xfa9d06569a4fa9ca259e0187f69e7438b73fe1881ab2803509774110df7bcfd7](https://atlantic.pharosscan.xyz/tx/0xfa9d06569a4fa9ca259e0187f69e7438b73fe1881ab2803509774110df7bcfd7) | success, TargetedSponsor paid |
| Work 2 | [0x7daa7fd1d4cf434f293568cabc0c587dc6f1f5b19695613866188c14b6b9fab2](https://atlantic.pharosscan.xyz/tx/0x7daa7fd1d4cf434f293568cabc0c587dc6f1f5b19695613866188c14b6b9fab2) | success, TargetedSponsor paid |
| Work 3 | [0x5ea92ddee5825132d687ea5be393a3efe6c169cd5c4d1f1751aa276aa222308d](https://atlantic.pharosscan.xyz/tx/0x5ea92ddee5825132d687ea5be393a3efe6c169cd5c4d1f1751aa276aa222308d) | success, TargetedSponsor paid |

### Dec 16 agent-loop rerun

| Purpose | Transaction | Result |
| --- | --- | --- |
| Fund Door for a fresh agent | [0xc5474cc8270a8d8b9335702b15551b1c4bd3f4793875ec3aab2f777d420dbbcc](https://atlantic.pharosscan.xyz/tx/0xc5474cc8270a8d8b9335702b15551b1c4bd3f4793875ec3aab2f777d420dbbcc) | success, 21,055 gas, W paid `0.000021055 PROS` |
| Submit before activation (refused) | [0xce57f970e97decaced67da0d61c6ce63a047a5c836407346aaeb851849889c64](https://atlantic.pharosscan.xyz/tx/0xce57f970e97decaced67da0d61c6ce63a047a5c836407346aaeb851849889c64) | refused `SENDER_NOT_ACTIVATED`, nothing mined; the identical signed tx was later mined as Work 1 |
| Activate fresh agent | [0x7962ebd6af19aca3b00f54c79de5e19ba3d279c05889f37581f66e25c1482228](https://atlantic.pharosscan.xyz/tx/0x7962ebd6af19aca3b00f54c79de5e19ba3d279c05889f37581f66e25c1482228) | type `0x53`, success, 107,594 gas, TargetedSponsor paid, W signed as relayer |
| Work 1 | [0xce57f970e97decaced67da0d61c6ce63a047a5c836407346aaeb851849889c64](https://atlantic.pharosscan.xyz/tx/0xce57f970e97decaced67da0d61c6ce63a047a5c836407346aaeb851849889c64) | type `0x53`, success, 36,575 gas, TargetedSponsor paid |
| Work 2 | [0x6e916d5a9140ccc1b084dd4edd7d802dad0aa5edcca206f03a9c054550981b4d](https://atlantic.pharosscan.xyz/tx/0x6e916d5a9140ccc1b084dd4edd7d802dad0aa5edcca206f03a9c054550981b4d) | type `0x53`, success, 36,575 gas, TargetedSponsor paid |
| Work 3 | [0x90a8b70e8f2dcbf18471e607ecdd6b96fb60ee35f3a4f063a5103f17037e8e31](https://atlantic.pharosscan.xyz/tx/0x90a8b70e8f2dcbf18471e607ecdd6b96fb60ee35f3a4f063a5103f17037e8e31) | type `0x53`, success, 36,575 gas, TargetedSponsor paid |

The Dec 16 first run used the old helper. The rerun's submit-before-activation tx `0xce57f970...` was refused before activation, and its identical signed copy was later mined as Work 1, so that hash appears twice. The activate was signed by W as relayer and paid by TargetedSponsor; W's balance moved only on the fund-door. The rerun agent nonce is 3 and its balance is 1 wei.

## License

MIT.
