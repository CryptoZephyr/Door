# Dust Door

Dust Door is an Atlantic testnet spike that gives a fresh wallet 1 wei so it can submit its first sponsored `0x53` transaction. A relayer calls `Door.activate(user)`. The contract sends 1 wei once to each eligible address. The address then signs its own sponsored transaction through a sponsor.

The deployed contract proved that a contract-funded 1-wei account could send a sponsored `ReferenceApp.run(1)` call through TargetedSponsor. The contract itself is a spike, not a production faucet.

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

## Atlantic deployment

- Network: Pharos Atlantic Testnet, chain ID `688689`
- Contract: `0x3BC1d9B050554B763e1Ad1a3Bf63eAb047AE2299`
- Deployment transaction: [`0xaf3afa148efa9fdb514fe5443cb27b65b0f2d355267075601033baed836b5dc1`](https://atlantic.pharosscan.xyz/tx/0xaf3afa148efa9fdb514fe5443cb27b65b0f2d355267075601033baed836b5dc1)
- Constructor: relayer `0x29879768DE8D00EFFBEDF60bA681779434d5f798`, bucket cap `100`, 10 wei value
- Compiler: `0.8.24+commit.e11b9ed9`, optimizer enabled, 200 runs, EVM `shanghai` (the solc 0.8.24 default used for the deployment)
- Runtime bytecode: locally rebuilt runtime matched the on-chain runtime byte-for-byte, 1,409 bytes. Runtime hash: `0xab25db6d5b9ca7aa1acd830458428b9e03ad4440b905b329ebeda71cf7222fb2`.

## Spike transactions

Hashes below are from the Dec 13 Atlantic Dust Door spikes. Each link opens the PharosScan transaction page.

| Purpose | Transaction | Result |
| --- | --- | --- |
| Deploy Dust Door | [0xaf3afa148efa9fdb514fe5443cb27b65b0f2d355267075601033baed836b5dc1](https://atlantic.pharosscan.xyz/tx/0xaf3afa148efa9fdb514fe5443cb27b65b0f2d355267075601033baed836b5dc1) | success, 426,991 gas |
| First wallet activation | [0x921ee83b9d36dad7ba03d1181bed66132091a7e1fc5be6f3e34c01f80b0f0de1](https://atlantic.pharosscan.xyz/tx/0x921ee83b9d36dad7ba03d1181bed66132091a7e1fc5be6f3e34c01f80b0f0de1) | success, 109,632 gas |
| First sponsored `run(1)` | [0x65d8860362482932575dc4317b8a2d4a34aaff190c837a5914b5edc29773ce41](https://atlantic.pharosscan.xyz/tx/0x65d8860362482932575dc4317b8a2d4a34aaff190c837a5914b5edc29773ce41) | type `0x53`, success, 36,575 gas |
| Extra activation during recovery | [0xa4c64a381c3d611788f6bd6512eebf8cb61eec9b0bb199186432a22bc65f069d](https://atlantic.pharosscan.xyz/tx/0xa4c64a381c3d611788f6bd6512eebf8cb61eec9b0bb199186432a22bc65f069d) | success, 109,632 gas |
| Duplicate activation revert | [0xe6e7da138a2344729d9edc3e4836269b24781dd1652586212ca7f1d53c8ed1ba](https://atlantic.pharosscan.xyz/tx/0xe6e7da138a2344729d9edc3e4836269b24781dd1652586212ca7f1d53c8ed1ba) | reverted, 26,157 gas |
| `ReferenceApp.run(0)` self-paid revert | [0xeed1e73a8cfbdf47b9264d304cd9b2fd16fc59c44a43a77c3edc192ae4fd3fca](https://atlantic.pharosscan.xyz/tx/0xeed1e73a8cfbdf47b9264d304cd9b2fd16fc59c44a43a77c3edc192ae4fd3fca) | reverted, 21,480 gas |
| Replacement activation A | [0xd1b4abce4857e345b2b238b2de26e3beed0339e8c7df97ce1ddab28ca69db701](https://atlantic.pharosscan.xyz/tx/0xd1b4abce4857e345b2b238b2de26e3beed0339e8c7df97ce1ddab28ca69db701) | success, 92,532 gas |
| Sponsored `run(0)` revert, F3 | [0x9c41109be791fe7a5a40d8786606a8d55258e3bc52c68e29f043aa0ef7739faf](https://atlantic.pharosscan.xyz/tx/0x9c41109be791fe7a5a40d8786606a8d55258e3bc52c68e29f043aa0ef7739faf) | type `0x53`, reverted, 36,542 gas |
| Extra activation | [0x7ee68cfe5524f1811e157360136ad0db1ce8f372a8226ba7b7d66622e9158ece](https://atlantic.pharosscan.xyz/tx/0x7ee68cfe5524f1811e157360136ad0db1ce8f372a8226ba7b7d66622e9158ece) | success, 109,632 gas |
| Sponsored `Door.activate(F2)` | [0x67ee3a8d1febed723f0ed8e6854cfe08ef3efcb2313aaaec100e573cd166a5b2](https://atlantic.pharosscan.xyz/tx/0x67ee3a8d1febed723f0ed8e6854cfe08ef3efcb2313aaaec100e573cd166a5b2) | type `0x53`, success, 147,374 gas |
| F3 sponsored `run(0)` revert | [0xef8a1c7ccc2668100bf98101cc4a2c97402219401d9abfa515316e452538de32](https://atlantic.pharosscan.xyz/tx/0xef8a1c7ccc2668100bf98101cc4a2c97402219401d9abfa515316e452538de32) | type `0x53`, reverted, 36,542 gas |
| Set temporary relayer R | [0xc44be939b1ef7e5df77bef9df24db0938baa0f4f7b949e29302db8a0cc9b8d4e](https://atlantic.pharosscan.xyz/tx/0xc44be939b1ef7e5df77bef9df24db0938baa0f4f7b949e29302db8a0cc9b8d4e) | success, 28,905 gas |
| Restore relayer W | [0x38d0ab2e17f17cfd22f47e5f76c4cd1213ee867c2c380736f787a264e869b0cd](https://atlantic.pharosscan.xyz/tx/0x38d0ab2e17f17cfd22f47e5f76c4cd1213ee867c2c380736f787a264e869b0cd) | success, 28,893 gas |
| Replacement activation B | [0xa4ce92124768c97e105f14d47451707773ba233dd42f1d056b2490ada7bd6372](https://atlantic.pharosscan.xyz/tx/0xa4ce92124768c97e105f14d47451707773ba233dd42f1d056b2490ada7bd6372) | success, 92,532 gas |
| Replacement activation C | [0xa38762d7045586aeda9c4993e9949ab98343a86201439234be64f49551692f4a](https://atlantic.pharosscan.xyz/tx/0xa38762d7045586aeda9c4993e9949ab98343a86201439234be64f49551692f4a) | success, 109,632 gas |
| Replacement activation D | [0x5df277f01f5d91c51621e21047ecbfc47ff4b25c1bfa43da95bef1214801e123](https://atlantic.pharosscan.xyz/tx/0x5df277f01f5d91c51621e21047ecbfc47ff4b25c1bfa43da95bef1214801e123) | success, 92,520 gas |
| Replacement activation E | [0x329442dc26cb7c0a164a9cdcdb25b2e6a29ab64aa45d74213fd6d9dc90adc789](https://atlantic.pharosscan.xyz/tx/0x329442dc26cb7c0a164a9cdcdb25b2e6a29ab64aa45d74213fd6d9dc90adc789) | success, 109,632 gas |
| Extra activation | [0xd034e301396e4eadd0193844e36b7d1a47841b0e33d7f4d436db52e005c44db4](https://atlantic.pharosscan.xyz/tx/0xd034e301396e4eadd0193844e36b7d1a47841b0e33d7f4d436db52e005c44db4) | success, 109,632 gas |

## Limits and status

- This is a spike contract, not production-ready or audited.
- It pays exactly 1 wei per address and only checks that the address is currently unfunded and has no code. It does not establish Sybil resistance.
- `bucketUsed` is split across eight modulo buckets. The first activation in a previously unused bucket costs about 109.6k gas. Subsequent activations in an already warm bucket can cost about 92.5k gas.
- The contract was deployed with 10 wei. The original 1 wei activation and later spike tests used the balance. The contract currently holds 0 wei, so it cannot activate more wallets without funding it.

- The replacement-key recovery run diverged from plan and included unintended transactions. Its full audit was reported in the team room. Step 4 was not completed; no further transactions are planned under that test's spend cap.

## Build and verification

Compile the contract with Solidity `0.8.24`, optimizer enabled, 200 runs. Compare deployed runtime bytecode, not creation bytecode. Constructor arguments for the deployed instance were the relayer address and `100`.
