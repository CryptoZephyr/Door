import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ethers } from 'ethers';
import { startMockRpc } from './mock_rpc.mjs';

const DOOR = '0x3BC1d9B050554B763e1Ad1a3Bf63eAb047AE2299';
const SP = '0x78e4F60a08118F57b63f063bAC296cC38a4adA66';
const CH = '0xfa219F1493D5ee63cEbC266327E40F0A299D431B';
const REF = '0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983';
const RUN = new URL('../run.mjs', import.meta.url).pathname;

async function runAgent(broadcast, mockOpts = {}) {
  const W = ethers.Wallet.createRandom();
  const mock = await startMockRpc({ door: DOOR, relayer: W.address, sponsor: SP, challengeSponsor: CH, referenceApp: REF, ...mockOpts });
  mock.state.balances.set(W.address.toLowerCase(), 10n ** 16n);
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'doorrun-'));
  const env = {
    PATH: process.env.PATH, RUN_OUT_DIR: outDir, RPC_URL: mock.url,
    PRIVATE_KEY_W: W.privateKey, PRIVATE_KEY_AGENT: ethers.Wallet.createRandom().privateKey,
    AGENT_WORK_BUDGET: '2', ...(broadcast ? { BROADCAST: '1' } : {}),
  };
  const res = await new Promise((resolve) => {
    const c = spawn('node', [RUN], { env, cwd: path.dirname(RUN) });
    let stdout = '', stderr = '';
    c.stdout.on('data', (d) => (stdout += d));
    c.stderr.on('data', (d) => (stderr += d));
    const t = setTimeout(() => c.kill(), 120000);
    c.on('close', (code) => { clearTimeout(t); resolve({ code, stdout, stderr }); });
  });
  const steps = res.stdout.split('\n').filter((l) => l.startsWith('{"step"')).map((l) => JSON.parse(l).step);
  const raw = mock.state.rawTxs.length;
  const refused = mock.state.refusedSubmits ?? 0;
  await mock.close();
  fs.rmSync(outDir, { recursive: true, force: true });
  return { ...res, steps, raw, refused, secrets: [W.privateKey, env.PRIVATE_KEY_AGENT] };
}

test('run.mjs dry run: uses ensureActivated, sends nothing, leaks no key', async () => {
  const r = await runAgent(false);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.raw, 0);
  assert.ok(r.steps.includes('wallet-state'));
  assert.ok(r.steps.includes('submit-before-activation'));
  assert.equal(r.refused, 0); // dry run submits nothing, not even the probe
  assert.ok(!r.steps.includes('preflight-after-activation'));
  for (const k of r.secrets) assert.ok(!r.stdout.includes(k) && !r.stderr.includes(k));
});

test('run.mjs broadcast: activates once through the helper, then works', async () => {
  const r = await runAgent(true);
  assert.equal(r.code, 0, r.stderr);
  const s = r.steps;
  const order = ['wallet-state', 'submit-before-activation', 'fund-door', 'activate-preflight', 'activate', 'preflight-after-activation'];
  let at = -1;
  for (const step of order) { const i = s.indexOf(step); assert.ok(i > at, `${step} out of order in ${s.join(',')}`); at = i; }
  assert.equal(s.filter((x) => x === 'activate').length, 1);
  assert.equal(r.refused, 1); // the probe: refused at submit, never mined
  assert.equal(r.raw, 4); // fund-door, sponsored activate, 2 sponsored work txs
  for (const k of r.secrets) assert.ok(!r.stdout.includes(k) && !r.stderr.includes(k));
});

test('run.mjs stops and reports if the node accepts a tx from a never-activated agent', async () => {
  const r = await runAgent(true, { submitAcceptsFresh: true });
  assert.notEqual(r.code, 0);
  assert.match(r.stderr + r.stdout, /accepted a sponsored tx from a never-activated agent/);
  assert.ok(!r.steps.includes('activate'));
});
