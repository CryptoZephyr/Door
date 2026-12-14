# DustDoor

A minimal allowlist faucet for Pharos Atlantic testnet. The owner deploys it with a relayer and a per-bucket cap. The relayer calls `activate(user)` and the contract sends each fresh address 1 wei once, so that address can then sign and send its own sponsored `0x53` transaction. The owner can advance epochs and rotate the relayer. This is a spike contract, not production software.

## How it works

- `activate(user)` can only be called by the relayer. It reverts unless the user has zero balance and no bytecode. It marks the user activated, increments the bucket counter, sends 1 wei, and emits `Activated`.
- There are 8 buckets per epoch. Each bucket has a cap of 100 at deployment. When a bucket is full, activation reverts with `CapReached`.
- `newEpoch()` advances the epoch. `setRelayer(address)` rotates the relayer. Both are owner-only.
- The contract has a `receive` function for accidental transfers, but no sweep function.

```mermaid
flowchart LR
  Owner[Owner] -->|deploy, setRelayer, newEpoch| Door[DustDoor]
  Relayer[Relayer] -->|activate user| Door
  Door -->|send 1 wei| User[New account]
  User -->|receive 1 wei| Door
  Door --- Store[(storage: activated, bucketUsed, epoch, bucketCap)]
```

## Deployment

- Network: Pharos Atlantic testnet, chain ID 688689.
- Contract: 0x3BC1d9B050554B763e1Ad1a3Bf63eAb047AE2299
- Creation tx: 0xaf3afa148efa9fdb514fe5443cb27b65b0f2d355267075601033baed836b5dc1, block 34,575,462, 426,991 gas, 0.00426991 PROS, from 0x29879768DE8D00EFFBEDF60ba681779434d5f798.
- Constructor args: relayer 0x29879768DE8D00EFFBEDF60ba681779434d5f798, bucketCap 100.
- Compiler: solc 0.8.24+commit.e11b9ed9, optimizer enabled, runs 200, EVM shanghai, MIT license.
- Sizes: creation 1565 bytes, runtime 1409 bytes, creation input 1629 bytes (1565 bytecode plus 64 bytes of constructor args).
- Bytecode identity: rebuilt runtime keccak 0xab25db6d5b9ca7aa1acd830458428b9e03ad4440b905b329ebeda71cf7222fb2, rebuilt creation bytecode keccak 0xbf3c794eae1d5525af1974aa8b6e465be1870e92e557b221d3a075d37ab63d82, rebuilt creation input keccak 0x2843082c5008446d0602fded06fec8be2e035a461c562cdd57aeffb3c34fc220.
- Match: the rebuilt runtime is byte-for-byte identical to the deployed runtime (1409 bytes), and the rebuilt creation prefix is byte-for-byte identical to the deployed creation input (1565 of 1629 bytes). The last 64 bytes are the constructor arguments.

## Dec 13 spike transactions

| Purpose | Tx hash | Block | Gas | Fee |
| :--- | :--- | ---: | ---: | ---: |
| Deploy | 0xaf3afa148efa9fdb514fe5443cb27b65b0f2d355267075601033baed836b5dc1 | 34,575,462 | 426,991 | 0.00426991 PROS |
| Activate F | 0x921ee83b9d36dad7ba03d1181bed66132091a7e1fc5be6f3e34c01f80b0f0de1 | 34,579,917 | 109,632 | 0.00109632 PROS |
| Activate (additional) | 0x329442dc26cb7c0a164a9cdcdb25b2e6a29ab64aa45d74213fd6d9dc90adc789 | 34,579,283 |  | 0.00010963 PROS |
| Activate (additional) | 0x5df277f01f5d91c51621e21047ecbfc47ff4b25c1bfa43da95bef1214801e123 | 34,579,191 |  | 0.00009252 PROS |
| Activate (additional) | 0xa38762d7045586aeda9c4993e9949ab98343a86201439234be64f49551692f4a | 34,579,150 |  | 0.00010963 PROS |
| Activate (additional) | 0xa4ce92124768c97e105f14d47451707773ba233dd42f1d056b2490ada7bd6372 | 34,578,725 |  | 0.00092532 PROS |
| Set relayer | 0x38d0ab2e17f17cfd22f47e5f76c4cd1213ee867c2c380736f787a264e869b0cd | 34,578,662 |  | 0.00028893 PROS |
| Activate (additional) | 0x67ee3a8d1febed723f0ed8e6854cfe08ef3efcb2313aaaec100e573cd166a5b2 | 34,575,537 |  | 0.00109632 PROS |
| Activate (additional) | 0xa4c64a381c3d611788f6bd6512eebf8cb61eec9b0bb199186432a22bc65f069d | 34,575,468 |  | 0.00109632 PROS |
| Sponsored 0x53 for F | 0x65d8860362482932575dc4317b8a2d4a34aaff190c837a5914b5edc29773ce41 | 34,575,543 | 36,575 |  |

## Dec 14 follow-up

| Purpose | Tx hash | Block | Gas | Fee |
| :--- | :--- | ---: | ---: | ---: |
| Activate F3 | 0xd034e301396e4eadd0193844e36b7d1a47841b0e33d7f4d436db52e005c44db4 | 34,579,917 | 109,632 | 0.00109632 PROS |
| Sponsored 0x53 for F3 (reverted) | 0xef8a1c7ccc2668100bf98101cc4a2c97402219401d9abfa515316e452538de32 | 34,591,755 | 36,542 |  |

Explorer base: https://atlantic.pharosscan.xyz/tx/

## Results and limits

- Activation gas was 109,632, about 17k more than a simple counter at roughly 92,500. The extra cost is the bucket increment and the 1 wei transfer.
- The Door held 0 wei at the time of writing. Every activation sent its 1 wei out, and the contract has no sweep function.
- The contract has no upgrade, pause, or withdraw path. The owner can rotate the relayer and advance epochs, but cannot rescue tokens sent to the contract.
- The relayer is trusted to activate fresh accounts. The contract enforces zero balance and no bytecode, but it does not judge whether an account is safe to fund.
- Buckets are modulo 8, so up to 8 accounts in one epoch share a bucket. The cap is per bucket, not per user.
- The 1 wei transfer is dust, not a monetary faucet. The spike is about the allowlist and relayer boundary, not value.

## Reproduce

```bash
npm install solc@0.8.24
./reproduce.sh
```

The script compiles with the optimizer enabled, runs 200, and EVM shanghai, then prints the creation and runtime sizes and compares the runtime with the deployed bytecode. Expected: creation 1565, runtime 1409, match true.

## Verification and proof pack

- Pharos verification: pharosscan shows Contract Source Code Verified (Exact Match) for DustDoor at https://atlantic.pharosscan.xyz/address/0x3BC1d9B050554B763e1Ad1a3Bf63eAb047AE2299#code, compiler v0.8.24+commit.e11b9ed9, optimizer 200, shanghai. The local rebuild also matches the deployed runtime byte-for-byte (1409 bytes).
- Proof pack: `evidence/SUBMISSION_PROOF.md` and `evidence/boundary-summary.json` were generated with the kit's `./lab proof-pack`. They cover 11 confirmed sponsor-boundary transactions with fees and explorer links. The evidence files include the wallet B control and the challenge 01/02 artifacts. No private keys are included.

## License

MIT.
