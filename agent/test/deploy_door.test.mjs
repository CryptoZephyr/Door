import test from 'node:test';
import assert from 'node:assert/strict';
import { ethers } from 'ethers';
import { startMockRpc } from './mock_rpc.mjs';
import { loadArtifact, buildDeployRequest, predictDoorAddress, maxCostPros, activateSelector, deployDoor, main, DEFAULTS } from '../deploy_door.js';

const RELAYER = '0x29879768DE8D00EFFBEDF60bA681779434d5f798';
const artifact = loadArtifact();

test('committed artifact matches a fresh solc 0.8.24 compile (optimizer 200, Shanghai)', async (t) => {
  let compiled;
  try { compiled = loadArtifact({ compile: true }); } catch (e) { return t.skip(`solc unavailable: ${e.message}`); }
  assert.equal(compiled.creation, artifact.creation);
  assert.equal(compiled.runtime, artifact.runtime);
});

test('buildDeployRequest appends ABI-encoded constructor args to the creation code', () => {
  const req = buildDeployRequest({ artifact, relayer: RELAYER, bucketCap: 7n });
  const args = ethers.AbiCoder.defaultAbiCoder().encode(['address', 'uint256'], [RELAYER, 7n]);
  assert.equal(req.data, artifact.creation + args.slice(2));
  assert.equal(req.value, DEFAULTS.fundWei);
});

test('buildDeployRequest rejects bad input', () => {
  assert.throws(() => buildDeployRequest({ artifact }), /RELAYER is required/);
  assert.throws(() => buildDeployRequest({ artifact, relayer: 'nope' }), /not a valid address/);
  assert.throws(() => buildDeployRequest({ artifact, relayer: ethers.ZeroAddress }), /zero address/);
  assert.throws(() => buildDeployRequest({ artifact, relayer: RELAYER, bucketCap: 0n }), /at least 1/);
});

test('predictDoorAddress equals getCreateAddress, cost and selector helpers', () => {
  const d = ethers.Wallet.createRandom().address;
  assert.equal(predictDoorAddress(d, 3), ethers.getCreateAddress({ from: d, nonce: 3 }));
  const req = buildDeployRequest({ artifact, relayer: RELAYER, gasLimit: 500000n, maxFeePerGas: 10_000_000_000n });
  assert.equal(maxCostPros(req), '0.005');
  assert.equal(activateSelector(artifact.abi), '0x1c5a9d9c');
});

test('offline dry run needs no key and prints the predicted address', async () => {
  const lines = [];
  const d = ethers.Wallet.createRandom().address;
  const res = await main({ RELAYER, DEPLOYER_ADDRESS: d, OFFLINE: '1', DEPLOYER_NONCE: '4' }, (l) => lines.push(l));
  assert.equal(res.dryRun, true);
  assert.ok(lines.join('\n').includes(predictDoorAddress(d, 4)));
});

test('BROADCAST=1 without a key is refused', async () => {
  await assert.rejects(main({ RELAYER, BROADCAST: '1' }, () => {}), /PRIVATE_KEY_DEPLOYER/);
});

test('mock deploy: broadcast verifies, never prints the key, and sends one tx', async () => {
  const mock = await startMockRpc({ deployedRuntime: artifact.runtime });
  const wallet = ethers.Wallet.createRandom();
  mock.state.balances.set(wallet.address.toLowerCase(), 10n ** 17n);
  const lines = [];
  try {
    const res = await main({ RELAYER, RPC_URL: mock.url, PRIVATE_KEY_DEPLOYER: wallet.privateKey, BROADCAST: '1' }, (l) => lines.push(l));
    assert.equal(res.dryRun, false);
    assert.equal(res.door, predictDoorAddress(wallet.address, 0));
    assert.deepEqual(res.verified, { runtimeMatches: true, ownerOk: true, relayerOk: true });
    assert.equal(mock.state.rawTxs.length, 1);
    const printed = lines.join('\n');
    assert.ok(!printed.includes(wallet.privateKey));
    assert.ok(!printed.includes(wallet.privateKey.slice(2)));
  } finally { await mock.close(); }
});

test('mock deploy: dry run with a key sends nothing', async () => {
  const mock = await startMockRpc({ deployedRuntime: artifact.runtime });
  const wallet = ethers.Wallet.createRandom();
  try {
    const res = await main({ RELAYER, RPC_URL: mock.url, PRIVATE_KEY_DEPLOYER: wallet.privateKey }, () => {});
    assert.equal(res.dryRun, true);
    assert.equal(mock.state.rawTxs.length, 0);
  } finally { await mock.close(); }
});

test('deployDoor enforces the cost cap and the balance check before sending', async () => {
  const mock = await startMockRpc({ deployedRuntime: artifact.runtime });
  const provider = new ethers.JsonRpcProvider(mock.url, 688689, { staticNetwork: true });
  const wallet = ethers.Wallet.createRandom().connect(provider);
  const request = buildDeployRequest({ artifact, relayer: RELAYER });
  try {
    await assert.rejects(deployDoor({ provider, wallet, artifact, request, broadcast: true, maxCostLimitPros: '0.001' }), /above MAX_DEPLOY_COST_PROS/);
    await assert.rejects(deployDoor({ provider, wallet, artifact, request, broadcast: true }), /needs up to/);
    assert.equal(mock.state.rawTxs.length, 0);
  } finally { provider.destroy(); await mock.close(); }
});

test('deploy_door.js CLI with no deployer exits 1 with a clear message', async () => {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('node', [new URL('../deploy_door.js', import.meta.url).pathname], { env: { PATH: process.env.PATH, RELAYER, OFFLINE: '1' }, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /DEPLOYER_ADDRESS/);
});
