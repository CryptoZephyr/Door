#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Deploy your own Door: a Door with your relayer set, so your dApp can activate fresh wallets.
//
//   RELAYER=0x... DEPLOYER_ADDRESS=0x... node agent/deploy_door.js          dry run, no key needed
//   RELAYER=0x... PRIVATE_KEY_DEPLOYER=0x... BROADCAST=1 node agent/deploy_door.js   deploys
//
// Env:
//   RELAYER               required. The wallet that will call activate(user). It must itself be an
//                         activated wallet (hold at least 1 wei once) to send sponsored transactions.
//   PRIVATE_KEY_DEPLOYER  only for BROADCAST=1. Read from the environment, never printed or stored.
//   DEPLOYER_ADDRESS      dry run only, when you do not want to supply a key.
//   BROADCAST=1           actually send the deployment. Without it nothing is sent.
//   RPC_URL               default https://atlantic.dplabs-internal.com
//   OFFLINE=1             dry run without any RPC call (nonce from DEPLOYER_NONCE, default 0)
//   BUCKET_CAP            activations allowed per bucket per epoch, default 100
//   FUND_WEI              wei sent to Door at deploy time, default 10 (each activation spends 1 wei)
//   GAS_LIMIT             default 520000 (a deployment used 426,991 gas on Atlantic)
//   MAX_FEE_PER_GAS       default 10 gwei
//   MAX_DEPLOY_COST_PROS  refuse to send if gasLimit x maxFee is above this, default 0.01
//   TARGETED_SPONSOR      default 0x78e4F60a08118F57b63f063bAC296cC38a4adA66 (allowlist check only)
//   COMPILE=1             compile contracts/DustDoor.sol with solc 0.8.24 (needs `npm install` in the
//                         repo root) instead of using the committed out/ artifacts. They are identical.
import { ethers } from 'ethers';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DOOR_ABI, isSponsoredTarget } from './door.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.join(HERE, '..');

export const DEFAULTS = Object.freeze({
  rpcUrl: 'https://atlantic.dplabs-internal.com',
  chainId: 688689n,
  bucketCap: 100n,
  fundWei: 10n,
  gasLimit: 520_000n,
  maxFeePerGas: 10_000_000_000n,
  maxCostPros: '0.01',
  targetedSponsor: '0x78e4F60a08118F57b63f063bAC296cC38a4adA66',
});

const strip = (h) => h.toLowerCase().replace(/^0x/, '').trim();

/**
 * Loads Door's creation bytecode, runtime bytecode and ABI.
 * Default: the committed out/ artifacts (reproduce.sh checks they match the source).
 * compile=true: build contracts/DustDoor.sol with solc 0.8.24, optimizer 200, Shanghai, the same
 * settings as reproduce.sh.
 */
export function loadArtifact({ compile = false } = {}) {
  if (!compile) {
    return {
      source: 'out/',
      abi: JSON.parse(readFileSync(path.join(REPO_ROOT, 'out', 'DustDoor.abi.json'), 'utf8')),
      creation: '0x' + strip(readFileSync(path.join(REPO_ROOT, 'out', 'DustDoor.bin'), 'utf8')),
      runtime: '0x' + strip(readFileSync(path.join(REPO_ROOT, 'out', 'DustDoor.runtime.bin'), 'utf8')),
    };
  }
  const solc = createRequire(path.join(REPO_ROOT, 'package.json'))('solc');
  const source = readFileSync(path.join(REPO_ROOT, 'contracts', 'DustDoor.sol'), 'utf8');
  const output = JSON.parse(
    solc.compile(
      JSON.stringify({
        language: 'Solidity',
        sources: { 'DustDoor.sol': { content: source } },
        settings: {
          optimizer: { enabled: true, runs: 200 },
          evmVersion: 'shanghai',
          outputSelection: { 'DustDoor.sol': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } },
        },
      })
    )
  );
  const errors = (output.errors || []).filter((e) => e.severity === 'error');
  if (errors.length) throw new Error(errors.map((e) => e.formattedMessage).join('\n'));
  const c = output.contracts['DustDoor.sol'].DustDoor;
  return {
    source: `solc ${solc.version()}`,
    abi: c.abi,
    creation: '0x' + strip(c.evm.bytecode.object),
    runtime: '0x' + strip(c.evm.deployedBytecode.object),
  };
}

/**
 * Builds the type 2 deployment request for Door(relayer, bucketCap), sending fundWei to it.
 * Throws on an invalid relayer or cap so a bad deployment is caught before any gas is spent.
 */
export function buildDeployRequest({
  artifact,
  relayer,
  bucketCap = DEFAULTS.bucketCap,
  fundWei = DEFAULTS.fundWei,
  gasLimit = DEFAULTS.gasLimit,
  maxFeePerGas = DEFAULTS.maxFeePerGas,
  chainId = DEFAULTS.chainId,
}) {
  if (!relayer) throw new Error('RELAYER is required: the wallet that will call Door.activate');
  let relayerAddress;
  try {
    relayerAddress = ethers.getAddress(relayer);
  } catch {
    throw new Error(`RELAYER is not a valid address: ${relayer}`);
  }
  if (relayerAddress === ethers.ZeroAddress) throw new Error('RELAYER must not be the zero address');
  if (BigInt(bucketCap) < 1n) throw new Error('BUCKET_CAP must be at least 1');
  if (BigInt(fundWei) < 0n) throw new Error('FUND_WEI must not be negative');

  const args = ethers.AbiCoder.defaultAbiCoder().encode(['address', 'uint256'], [relayerAddress, BigInt(bucketCap)]);
  return {
    type: 2,
    chainId: BigInt(chainId),
    data: artifact.creation + args.slice(2),
    value: BigInt(fundWei),
    gasLimit: BigInt(gasLimit),
    maxFeePerGas: BigInt(maxFeePerGas),
    maxPriorityFeePerGas: 0n,
    relayer: relayerAddress,
    bucketCap: BigInt(bucketCap),
  };
}

/** The address Door will get, from the deployer and its next nonce. */
export function predictDoorAddress(deployer, nonce) {
  return ethers.getCreateAddress({ from: ethers.getAddress(deployer), nonce: Number(nonce) });
}

/** Worst-case gas fee in PROS (gas limit x max fee per gas), as a string. Funding is extra. */
export function maxCostPros(req) {
  return ethers.formatEther(req.gasLimit * req.maxFeePerGas);
}

/** The line a builder gives their sponsor, from the ABI: the selector of Door.activate. */
export function activateSelector(abi = DOOR_ABI) {
  return new ethers.Interface(abi).getFunction('activate').selector;
}

/**
 * Sends the deployment (only when broadcast is true) and checks the result: receipt status,
 * runtime bytecode equals the artifact, and owner() and relayer() read back as expected.
 * Never logs the wallet's key.
 */
export async function deployDoor({ provider, wallet, artifact, request, broadcast = false, maxCostLimitPros = DEFAULTS.maxCostPros }) {
  const nonce = await provider.getTransactionCount(wallet.address, 'latest');
  const predicted = predictDoorAddress(wallet.address, nonce);
  const costPros = maxCostPros(request);
  const plan = { deployer: wallet.address, nonce, predictedDoor: predicted, maxCostPros: costPros, request };
  if (!broadcast) return { dryRun: true, ...plan };

  if (Number(costPros) > Number(maxCostLimitPros)) {
    throw new Error(`worst-case cost ${costPros} PROS is above MAX_DEPLOY_COST_PROS ${maxCostLimitPros}`);
  }
  const balance = await provider.getBalance(wallet.address);
  const need = request.gasLimit * request.maxFeePerGas + request.value;
  if (balance < need) {
    throw new Error(`deployer holds ${ethers.formatEther(balance)} PROS, needs up to ${ethers.formatEther(need)} PROS`);
  }

  const { relayer: _r, bucketCap: _b, ...txFields } = request;
  const sent = await wallet.sendTransaction(txFields);
  const receipt = await sent.wait();
  if (receipt.status !== 1) throw new Error(`deployment reverted: ${sent.hash}`);
  const door = receipt.contractAddress;
  if (!door || ethers.getAddress(door) !== predicted) {
    throw new Error(`deployed at ${door}, expected ${predicted}`);
  }

  const code = await provider.getCode(door);
  const runtimeMatches = strip(code) === strip(artifact.runtime);
  const c = new ethers.Contract(door, DOOR_ABI, provider);
  const [owner, relayer] = await Promise.all([c.owner(), c.relayer()]);
  const ownerOk = ethers.getAddress(owner) === wallet.address;
  const relayerOk = ethers.getAddress(relayer) === request.relayer;
  if (!runtimeMatches || !ownerOk || !relayerOk) {
    throw new Error(`deployment verification failed: runtimeMatches=${runtimeMatches} ownerOk=${ownerOk} relayerOk=${relayerOk}`);
  }
  return {
    dryRun: false,
    ...plan,
    door: ethers.getAddress(door),
    txHash: sent.hash,
    gasUsed: receipt.gasUsed.toString(),
    verified: { runtimeMatches, ownerOk, relayerOk },
  };
}

function nextSteps({ door, relayer, sponsor, selector, deployed }) {
  const target = door ?? '<your Door address>';
  return [
    'Next steps:',
    `  1. Verify Door's source on the explorer so reviewers can read it (contracts/DustDoor.sol, solc 0.8.24, optimizer 200, Shanghai).`,
    `  2. Get a sponsor to pay for calls to Door. Door is a plain contract: the relayer's activate(user) call is only free if the sponsor's willPay approves ${target}.`,
    `     TargetedSponsor ${sponsor}: your Door must be allowlisted so sponsoredTarget(${target}) returns it (see the sponsor's allowlist request process).`,
    `     Your own sponsor: have willPay approve calls to ${target} with selector ${selector} (activate(address)).`,
    `  3. Make sure ${relayer} is an activated wallet: it must have held funds once, for example 1 wei sent from any funded wallet.`,
    `  4. Point your app at the new Door: set DOOR=${target} and use ensureActivated() from agent/door.js.`,
    deployed ? '' : '  (Dry run: nothing was sent. Re-run with PRIVATE_KEY_DEPLOYER and BROADCAST=1 to deploy.)',
  ].filter(Boolean);
}

export async function main(env = process.env, out = console.log) {
  const compile = env.COMPILE === '1' || process.argv.includes('--compile');
  const broadcast = env.BROADCAST === '1';
  const offline = env.OFFLINE === '1';
  const rpcUrl = env.RPC_URL || DEFAULTS.rpcUrl;
  const sponsor = ethers.getAddress(env.TARGETED_SPONSOR || DEFAULTS.targetedSponsor);

  const artifact = loadArtifact({ compile });
  const request = buildDeployRequest({
    artifact,
    relayer: env.RELAYER,
    bucketCap: env.BUCKET_CAP ? BigInt(env.BUCKET_CAP) : DEFAULTS.bucketCap,
    fundWei: env.FUND_WEI ? BigInt(env.FUND_WEI) : DEFAULTS.fundWei,
    gasLimit: env.GAS_LIMIT ? BigInt(env.GAS_LIMIT) : DEFAULTS.gasLimit,
    maxFeePerGas: env.MAX_FEE_PER_GAS ? BigInt(env.MAX_FEE_PER_GAS) : DEFAULTS.maxFeePerGas,
  });

  if (broadcast && !env.PRIVATE_KEY_DEPLOYER) {
    throw new Error('BROADCAST=1 needs PRIVATE_KEY_DEPLOYER in the environment');
  }
  if (broadcast && offline) throw new Error('BROADCAST=1 cannot be combined with OFFLINE=1');

  const selector = activateSelector(artifact.abi);
  out(`Door artifact: ${artifact.source}, creation ${(artifact.creation.length - 2) / 2} bytes`);
  out(`Relayer ${request.relayer}, bucket cap ${request.bucketCap}, funded with ${request.value} wei at deploy`);

  const printPlan = ({ deployer, nonce, door, note }) => {
    out(`${note} Deployer ${deployer}, nonce ${nonce}`);
    out(`Predicted Door address: ${door}`);
    out(`Gas limit ${request.gasLimit}, worst-case gas fee ${maxCostPros(request)} PROS, plus ${request.value} wei of funding`);
    nextSteps({ door, relayer: request.relayer, sponsor, selector, deployed: false }).forEach((l) => out(l));
  };

  if (offline) {
    const deployer = env.PRIVATE_KEY_DEPLOYER
      ? new ethers.Wallet(env.PRIVATE_KEY_DEPLOYER).address
      : env.DEPLOYER_ADDRESS && ethers.getAddress(env.DEPLOYER_ADDRESS);
    if (!deployer) throw new Error('OFFLINE=1 needs DEPLOYER_ADDRESS');
    const nonce = Number(env.DEPLOYER_NONCE || 0);
    printPlan({ deployer, nonce, door: predictDoorAddress(deployer, nonce), note: 'Dry run (offline).' });
    return { dryRun: true, offline: true, request };
  }

  const provider = new ethers.JsonRpcProvider(rpcUrl, Number(DEFAULTS.chainId));
  if (!env.PRIVATE_KEY_DEPLOYER) {
    if (!env.DEPLOYER_ADDRESS) throw new Error('set DEPLOYER_ADDRESS for a dry run, or PRIVATE_KEY_DEPLOYER to deploy');
    const deployer = ethers.getAddress(env.DEPLOYER_ADDRESS);
    const nonce = await provider.getTransactionCount(deployer, 'latest');
    printPlan({ deployer, nonce, door: predictDoorAddress(deployer, nonce), note: 'Dry run.' });
    return { dryRun: true, request };
  }

  const wallet = new ethers.Wallet(env.PRIVATE_KEY_DEPLOYER, provider);
  const result = await deployDoor({
    provider,
    wallet,
    artifact,
    request,
    broadcast,
    maxCostLimitPros: env.MAX_DEPLOY_COST_PROS || DEFAULTS.maxCostPros,
  });
  if (result.dryRun) {
    printPlan({ deployer: result.deployer, nonce: result.nonce, door: result.predictedDoor, note: 'Dry run.' });
    return result;
  }

  out(`Deployed Door at ${result.door} (tx ${result.txHash}, gas used ${result.gasUsed})`);
  out(`Verified: runtime bytecode matches, owner is the deployer, relayer is ${request.relayer}`);
  let allowlisted = false;
  try {
    allowlisted = await isSponsoredTarget(provider, sponsor, result.door);
  } catch {
    allowlisted = false;
  }
  out(`TargetedSponsor ${sponsor} lists this Door as a sponsored target: ${allowlisted ? 'yes' : 'not yet'}`);
  nextSteps({ door: result.door, relayer: request.relayer, sponsor, selector, deployed: true }).forEach((l) => out(l));
  return { ...result, allowlisted };
}

const invoked = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invoked) {
  main().catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  });
}
