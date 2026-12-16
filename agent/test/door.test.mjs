import test from 'node:test';
import assert from 'node:assert/strict';
import { ethers } from 'ethers';
import { startMockRpc } from './mock_rpc.mjs';
import { errorText, classifyPreflightError, estimateSponsored, getWalletState, activateViaRelayer, ensureActivated, probeSubmitBeforeActivation, REASON } from '../door.js';

const DOOR = '0x3BC1d9B050554B763e1Ad1a3Bf63eAb047AE2299';
const SPONSOR = '0x78e4F60a08118F57b63f063bAC296cC38a4adA66';
const APP = '0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983';

async function setup(opts = {}) {
  const relayer = ethers.Wallet.createRandom();
  const mock = await startMockRpc({ door: DOOR, relayer: relayer.address, sponsor: SPONSOR, referenceApp: APP, ...opts });
  mock.state.balances.set(relayer.address.toLowerCase(), 10n ** 16n);
  const provider = new ethers.JsonRpcProvider(mock.url, 688689, { staticNetwork: true });
  return { relayer: relayer.connect(provider), provider, mock, done: async () => { provider.destroy(); await mock.close(); } };
}

test('errorText finds the node message inside ethers-wrapped errors', () => {
  const e = new Error('missing revert data');
  e.info = { error: { message: 'execution failed: SENDER_NOT_ACTIVATED' } };
  assert.match(errorText(e), /SENDER_NOT_ACTIVATED/);
  assert.equal(classifyPreflightError(errorText(e)), REASON.SENDER_NOT_ACTIVATED);
});

test('INVALID_ACCOUNT_ADDRESS and errcode 80004 classify as SENDER_NOT_ACTIVATED', () => {
  assert.equal(classifyPreflightError('INVALID_ACCOUNT_ADDRESS'), REASON.SENDER_NOT_ACTIVATED);
  assert.equal(classifyPreflightError('rpc error errcode 80004'), REASON.SENDER_NOT_ACTIVATED);
  const e = new Error('could not coalesce error');
  e.error = { message: 'INVALID_ACCOUNT_ADDRESS (errcode 80004)' };
  assert.equal(classifyPreflightError(errorText(e)), REASON.SENDER_NOT_ACTIVATED);
});

test('classifyPreflightError maps known texts and falls back to ESTIMATE_REJECTED', () => {
  assert.equal(classifyPreflightError('quota exceeded for sender'), REASON.QUOTA);
  assert.equal(classifyPreflightError('something odd'), REASON.ESTIMATE_REJECTED);
});

test('estimateSponsored: current node approves a fresh sender, the older node refused it', async () => {
  const cur = await setup();
  try {
    const fresh = ethers.Wallet.createRandom().address;
    assert.equal((await estimateSponsored(cur.provider, fresh, APP, '0x', SPONSOR)).approved, true);
  } finally { await cur.done(); }
  const t = await setup({ estimateRefusesFresh: true });
  try {
    const fresh = ethers.Wallet.createRandom().address;
    const a = await estimateSponsored(t.provider, fresh, APP, '0x', SPONSOR);
    assert.equal(a.approved, false);
    assert.equal(a.reason, REASON.SENDER_NOT_ACTIVATED);
    const b = await estimateSponsored(t.provider, t.relayer.address, APP, '0x', SPONSOR);
    assert.equal(b.approved, true);
  } finally { await t.done(); }
});

test('ensureActivated: a fresh wallet is activated even though the estimate approves it (the Dec 16 node)', async () => {
  const t = await setup(); // estimate approves everything, submit refuses unactivated senders
  try {
    const user = ethers.Wallet.createRandom().address;
    const rows = [];
    let calls = 0;
    const r = await ensureActivated({
      provider: t.provider, door: DOOR, user,
      preflight: () => estimateSponsored(t.provider, user, APP, '0x', SPONSOR),
      activate: async (u) => { calls++; return activateViaRelayer({ provider: t.provider, door: DOOR, sponsor: SPONSOR, relayer: t.relayer, user: u, broadcast: true }); },
      log: (row) => rows.push(row.step),
    });
    assert.equal(calls, 1);
    assert.equal(r.ready, true);
    assert.equal(r.activatedNow, true);
    assert.deepEqual(rows, ['wallet-state', 'preflight-after-activation']);
    assert.equal(await t.provider.send('eth_getBalance', [user, 'latest']), '0x1');
  } finally { await t.done(); }
});

test('ensureActivated: a fresh wallet is also activated when the older node refuses the estimate', async () => {
  const t = await setup({ estimateRefusesFresh: true });
  try {
    const user = ethers.Wallet.createRandom().address;
    let calls = 0;
    const r = await ensureActivated({
      provider: t.provider, door: DOOR, user,
      preflight: () => estimateSponsored(t.provider, user, APP, '0x', SPONSOR),
      activate: async (u) => { calls++; return activateViaRelayer({ provider: t.provider, door: DOOR, sponsor: SPONSOR, relayer: t.relayer, user: u, broadcast: true }); },
    });
    assert.equal(calls, 1);
    assert.equal(r.ready, true);
  } finally { await t.done(); }
});

test('ensureActivated: an activated wallet is never activated again', async () => {
  const t = await setup();
  try {
    const user = ethers.Wallet.createRandom().address;
    t.mock.state.activated.add(user.toLowerCase());
    t.mock.state.balances.set(user.toLowerCase(), 1n);
    let calls = 0;
    const r = await ensureActivated({
      provider: t.provider, door: DOOR, user,
      preflight: async () => ({ approved: true }),
      activate: async () => { calls++; },
    });
    assert.equal(calls, 0);
    assert.equal(r.ready, true);
    assert.equal(r.activatedNow, false);
  } finally { await t.done(); }
});

test('ensureActivated: a wallet funded by someone else is not activated (the revert would cost the sponsor gas)', async () => {
  const t = await setup();
  try {
    const user = ethers.Wallet.createRandom().address;
    t.mock.state.balances.set(user.toLowerCase(), 5n);
    let calls = 0;
    const r = await ensureActivated({
      provider: t.provider, door: DOOR, user,
      preflight: async () => ({ approved: false, reason: REASON.QUOTA }),
      activate: async () => { calls++; },
    });
    assert.equal(calls, 0);
    assert.equal(r.ready, false);
    assert.equal(r.reason, REASON.QUOTA);
  } finally { await t.done(); }
});

test('ensureActivated: dry-run activation sends nothing and skips the check', async () => {
  const t = await setup();
  try {
    const user = ethers.Wallet.createRandom().address;
    let preflights = 0;
    const r = await ensureActivated({
      provider: t.provider, door: DOOR, user,
      preflight: async () => { preflights++; return { approved: true }; },
      activate: (u) => activateViaRelayer({ provider: t.provider, door: DOOR, sponsor: SPONSOR, relayer: t.relayer, user: u, broadcast: false }),
    });
    assert.equal(r.dryRun, true);
    assert.equal(r.ready, false);
    assert.equal(preflights, 0);
    assert.equal(t.mock.state.rawTxs.length, 0);
  } finally { await t.done(); }
});

test('ensureActivated: still refused after activation reports the reason', async () => {
  const t = await setup();
  try {
    const user = ethers.Wallet.createRandom().address;
    const r = await ensureActivated({
      provider: t.provider, door: DOOR, user,
      preflight: async () => ({ approved: false, reason: REASON.QUOTA }),
      activate: async () => ({ dryRun: false }),
    });
    assert.equal(r.ready, false);
    assert.equal(r.reason, REASON.QUOTA);
  } finally { await t.done(); }
});

test('probeSubmitBeforeActivation: the node refuses a never-activated sender, nothing is mined', async () => {
  const t = await setup();
  try {
    const agent = ethers.Wallet.createRandom();
    const fields = { chainId: 688689n, nonce: 0n, maxPriorityFeePerGas: 0n, maxFeePerGas: 10_000_000_000n, gasLimit: 100000n, to: APP, value: 0n, data: '0x', payer: SPONSOR, payerData: '0x', accessList: [] };
    const p = await probeSubmitBeforeActivation(t.provider, agent, fields);
    assert.equal(p.refused, true);
    assert.equal(p.reason, REASON.SENDER_NOT_ACTIVATED);
    assert.match(p.error, /80004/);
    assert.equal(t.mock.state.rawTxs.length, 0);
    assert.equal(t.mock.state.receipts.size, 0);
  } finally { await t.done(); }
});

test('probeSubmitBeforeActivation: reports an unexpected acceptance instead of hiding it', async () => {
  const t = await setup();
  try {
    const agent = ethers.Wallet.createRandom();
    t.mock.state.balances.set(agent.address.toLowerCase(), 1n); // already exists, so the node accepts
    const fields = { chainId: 688689n, nonce: 0n, maxPriorityFeePerGas: 0n, maxFeePerGas: 10_000_000_000n, gasLimit: 100000n, to: APP, value: 0n, data: '0x', payer: SPONSOR, payerData: '0x', accessList: [] };
    const p = await probeSubmitBeforeActivation(t.provider, agent, fields);
    assert.equal(p.refused, false);
    assert.ok(p.hash);
  } finally { await t.done(); }
});

test('activateViaRelayer broadcast: funds an empty Door, then the agent ends with 1 wei and is activated', async () => {
  const t = await setup({ doorBalance: 0n });
  try {
    const user = ethers.Wallet.createRandom().address;
    const rows = [];
    const res = await activateViaRelayer({ provider: t.provider, door: DOOR, sponsor: SPONSOR, relayer: t.relayer, user, broadcast: true, log: (r) => rows.push(r.step) });
    assert.equal(res.dryRun, false);
    assert.deepEqual(rows, ['fund-door', 'activate-preflight', 'activate']);
    const s = await getWalletState(t.provider, DOOR, user);
    assert.equal(s.balance, 1n);
    assert.equal(s.activated, true);
    assert.equal(s.fresh, false);
    assert.equal(t.mock.state.rawTxs.length, 2);
  } finally { await t.done(); }
});

test('activateViaRelayer dry run sends nothing', async () => {
  const t = await setup();
  try {
    const user = ethers.Wallet.createRandom().address;
    const res = await activateViaRelayer({ provider: t.provider, door: DOOR, sponsor: SPONSOR, relayer: t.relayer, user, broadcast: false });
    assert.equal(res.dryRun, true);
    assert.equal(t.mock.state.rawTxs.length, 0);
  } finally { await t.done(); }
});

test('activateViaRelayer refuses to send when the sponsor will not pay', async () => {
  const t = await setup({ doorBalance: 1n, willPayApproves: false });
  try {
    const user = ethers.Wallet.createRandom().address;
    await assert.rejects(
      activateViaRelayer({ provider: t.provider, door: DOOR, sponsor: SPONSOR, relayer: t.relayer, user, broadcast: true }),
      /willPay false/
    );
    assert.equal(t.mock.state.rawTxs.length, 0);
  } finally { await t.done(); }
});
