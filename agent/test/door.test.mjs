import test from 'node:test';
import assert from 'node:assert/strict';
import { ethers } from 'ethers';
import { startMockRpc } from './mock_rpc.mjs';
import { errorText, classifyPreflightError, estimateSponsored, getWalletState, activateViaRelayer, ensureActivated, REASON } from '../door.js';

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

test('classifyPreflightError maps known texts and falls back to ESTIMATE_REJECTED', () => {
  assert.equal(classifyPreflightError('quota exceeded for sender'), REASON.QUOTA);
  assert.equal(classifyPreflightError('something odd'), REASON.ESTIMATE_REJECTED);
});

test('estimateSponsored: fresh sender is refused with SENDER_NOT_ACTIVATED, funded sender is approved', async () => {
  const t = await setup();
  try {
    const fresh = ethers.Wallet.createRandom().address;
    const a = await estimateSponsored(t.provider, fresh, APP, '0x', SPONSOR);
    assert.equal(a.approved, false);
    assert.equal(a.reason, REASON.SENDER_NOT_ACTIVATED);
    const b = await estimateSponsored(t.provider, t.relayer.address, APP, '0x', SPONSOR);
    assert.equal(b.approved, true);
  } finally { await t.done(); }
});

test('ensureActivated: already approved never calls activate', async () => {
  let activated = 0;
  const r = await ensureActivated({
    provider: null, door: DOOR, user: ethers.ZeroAddress,
    preflight: async () => ({ approved: true }),
    activate: async () => { activated++; },
  });
  assert.equal(r.ready, true);
  assert.equal(r.activatedNow, false);
  assert.equal(activated, 0);
});

test('ensureActivated: a refusal other than SENDER_NOT_ACTIVATED stops without activating', async () => {
  let activated = 0;
  const r = await ensureActivated({
    provider: null, door: DOOR, user: ethers.ZeroAddress,
    preflight: async () => ({ approved: false, reason: REASON.QUOTA }),
    activate: async () => { activated++; },
  });
  assert.equal(r.ready, false);
  assert.equal(r.reason, REASON.QUOTA);
  assert.equal(activated, 0);
});

test('ensureActivated: fresh unactivated user is activated once, then preflighted again', async () => {
  const t = await setup();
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
    assert.deepEqual(rows, ['preflight-before-activation', 'preflight-after-activation']);
    assert.equal(await t.provider.send('eth_getBalance', [user, 'latest']), '0x1');
  } finally { await t.done(); }
});

test('ensureActivated: a wallet that already holds funds is not activated (the revert would cost the sponsor gas)', async () => {
  const t = await setup();
  try {
    const user = ethers.Wallet.createRandom().address;
    t.mock.state.balances.set(user.toLowerCase(), 5n);
    let activated = 0;
    const r = await ensureActivated({
      provider: t.provider, door: DOOR, user,
      preflight: async () => ({ approved: false, reason: REASON.SENDER_NOT_ACTIVATED }),
      activate: async () => { activated++; },
    });
    assert.equal(r.reason, REASON.NOT_FRESH);
    assert.equal(r.ready, false);
    assert.equal(activated, 0);
  } finally { await t.done(); }
});

test('ensureActivated: dry-run activation skips the second preflight', async () => {
  const t = await setup();
  try {
    const user = ethers.Wallet.createRandom().address;
    let preflights = 0;
    const r = await ensureActivated({
      provider: t.provider, door: DOOR, user,
      preflight: async () => { preflights++; return { approved: false, reason: REASON.SENDER_NOT_ACTIVATED }; },
      activate: (u) => activateViaRelayer({ provider: t.provider, door: DOOR, sponsor: SPONSOR, relayer: t.relayer, user: u, broadcast: false }),
    });
    assert.equal(r.dryRun, true);
    assert.equal(preflights, 1);
    assert.equal(t.mock.state.rawTxs.length, 0);
  } finally { await t.done(); }
});

test('ensureActivated: still refused after activation reports the second reason', async () => {
  const t = await setup();
  try {
    const user = ethers.Wallet.createRandom().address;
    let n = 0;
    const r = await ensureActivated({
      provider: t.provider, door: DOOR, user,
      preflight: async () => (n++ === 0 ? { approved: false, reason: REASON.SENDER_NOT_ACTIVATED } : { approved: false, reason: REASON.QUOTA }),
      activate: async () => ({ dryRun: false }),
    });
    assert.equal(r.ready, false);
    assert.equal(r.reason, REASON.QUOTA);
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
