// SPDX-License-Identifier: MIT
// Door client helpers: the one code path for "make this wallet ready for its first sponsored tx".
//
//   ensureActivated  preflight -> activate only on SENDER_NOT_ACTIVATED -> preflight again
//   activateViaRelayer  the relayer sends a sponsored Door.activate(user)
//   estimateSponsored / willPay  read-only preflight against the node and the sponsor
//
// Depends only on ethers v6 and ./sponsored_tx.js. Nothing here reads or stores private keys:
// callers pass in wallet objects they built themselves.
import { ethers } from 'ethers';
import { signSponsoredTransaction } from './sponsored_tx.js';

export const DOOR_ABI = [
  'function activate(address user)',
  'function relayer() view returns (address)',
  'function owner() view returns (address)',
  'function activated(address) view returns (bool)',
];

export const SPONSOR_ABI = [
  'function sponsoredTarget(address) view returns (address)',
  'function willPay((uint256 chainId, address sender, uint64 nonce, uint64 gasLimit, uint256 maxFeePerGas, uint256 effectivePriorityFeePerGas, (address to, uint256 value, bytes data)[] calls, bytes payerData) ctx) returns (bool)',
];

export const REASON = Object.freeze({
  SENDER_NOT_ACTIVATED: 'SENDER_NOT_ACTIVATED',
  QUOTA: 'QUOTA',
  ESTIMATE_REJECTED: 'ESTIMATE_REJECTED',
  NOT_FRESH: 'NOT_FRESH',
});

// Same fee envelope the Door agent has used on Atlantic: 10 gwei cap, no tip.
export const DEFAULT_FEES = Object.freeze({
  maxFeePerGas: 10_000_000_000n,
  maxPriorityFeePerGas: 0n,
});

/**
 * Collects every text field an ethers or JSON-RPC error may carry. ethers rewrites node errors
 * (for example into "missing revert data"), so the node's own message often lives only in
 * e.info.error.message. Looking at all of them keeps SENDER_NOT_ACTIVATED from being lost.
 */
export function errorText(e) {
  if (e === null || e === undefined) return '';
  if (typeof e === 'string') return e;
  const parts = [
    e.shortMessage,
    e.message,
    e.reason,
    e.info?.error?.message,
    e.info?.error?.data,
    e.error?.message,
    e.error?.data,
    e.data,
  ];
  return parts.filter((p) => typeof p === 'string' && p.length > 0).join(' | ');
}

// The node has gated a never-seen sender in two places. On Dec 13 eth_estimateGas answered
// SENDER_NOT_ACTIVATED. By Dec 16 the estimate approved and only submit refused, with
// INVALID_ACCOUNT_ADDRESS (errcode 80004). Both mean the same thing.
const NOT_ACTIVATED_RE = /SENDER_NOT_ACTIVATED|INVALID_ACCOUNT_ADDRESS|\b80004\b/i;

/** Maps a preflight error text to a stable reason code. */
export function classifyPreflightError(text) {
  if (NOT_ACTIVATED_RE.test(text)) return REASON.SENDER_NOT_ACTIVATED;
  if (/quota|budget|InsufficientBudget/i.test(text)) return REASON.QUOTA;
  return REASON.ESTIMATE_REJECTED;
}

/**
 * Preflight for a sponsored call: asks the node to estimate a type 0x53 transaction.
 * Returns { ok, approved, estimatedGas } or { ok:false, approved:false, error, reason }.
 */
export async function estimateSponsored(provider, from, to, data, payer, opts = {}) {
  const maxFeePerGas = opts.maxFeePerGas ?? DEFAULT_FEES.maxFeePerGas;
  try {
    const est = await provider.send('eth_estimateGas', [
      {
        from,
        to,
        data,
        value: '0x0',
        payer,
        payerData: '0x',
        maxFeePerGas: `0x${BigInt(maxFeePerGas).toString(16)}`,
        maxPriorityFeePerGas: '0x0',
        type: '0x53',
      },
    ]);
    return { ok: true, approved: true, estimatedGas: BigInt(est).toString() };
  } catch (e) {
    const msg = errorText(e) || String(e);
    return { ok: false, approved: false, error: msg, reason: classifyPreflightError(msg) };
  }
}

/** Read-only call of the sponsor's willPay for a payment context. */
export async function willPay(provider, sponsor, ctx, stateOverrides = null) {
  const i = new ethers.Interface(SPONSOR_ABI);
  const data = i.encodeFunctionData('willPay', [ctx]);
  const tx = { to: sponsor, from: ctx.sender, data, gasPrice: '0x3b9aca00' };
  try {
    const raw = stateOverrides
      ? await provider.send('eth_call', [tx, 'latest', stateOverrides])
      : await provider.call({ ...tx, gasPrice: 1_000_000_000n });
    return { ok: true, approved: i.decodeFunctionResult('willPay', raw)[0] === true };
  } catch (e) {
    return { ok: false, approved: false, error: errorText(e) };
  }
}

/** True when the sponsor lists `door` as a sponsored target (the allowlist). */
export async function isSponsoredTarget(provider, sponsor, door) {
  const c = new ethers.Contract(sponsor, SPONSOR_ABI, provider);
  const t = await c.sponsoredTarget(door);
  return ethers.getAddress(t) === ethers.getAddress(door);
}

// ethers caches identical reads for about 250 ms, so a balance read right after another one can be
// stale. Activation checks read state straight from the node instead.
async function balanceOf(provider, address) {
  if (typeof provider.send === 'function') {
    return BigInt(await provider.send('eth_getBalance', [address, 'latest']));
  }
  return provider.getBalance(address);
}

async function nonceOf(provider, address) {
  if (typeof provider.send === 'function') {
    return Number(BigInt(await provider.send('eth_getTransactionCount', [address, 'latest'])));
  }
  return provider.getTransactionCount(address);
}

export async function waitReceipt(provider, hash, timeoutMs = 120000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const r = await provider.getTransactionReceipt(hash);
    if (r) return r;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(`timeout waiting for ${hash}`);
}

/** Signs a type 0x53 transaction and, only when broadcast is true, sends it and waits. */
export async function sendSponsored(provider, wallet, fields, { broadcast = false } = {}) {
  const signed = signSponsoredTransaction(wallet, fields);
  if (!broadcast) {
    return { hash: signed.hash, receipt: null, raw: signed.raw, dryRun: true };
  }
  const hash = await provider.send('eth_sendRawTransaction', [signed.raw]);
  const receipt = await waitReceipt(provider, hash);
  return { hash, receipt, dryRun: false };
}

/**
 * Wallet state as Door sees it. A wallet is "fresh" when Door.activate can succeed for it:
 * no balance, never sent a transaction, and not already activated. Calling activate on a
 * wallet that is not fresh reverts and the sponsor still pays for the revert.
 */
export async function getWalletState(provider, door, user) {
  const doorContract = new ethers.Contract(door, DOOR_ABI, provider);
  const [balance, nonce, activated] = await Promise.all([
    balanceOf(provider, user),
    nonceOf(provider, user),
    doorContract.activated(user),
  ]);
  return { balance, nonce, activated, fresh: balance === 0n && nonce === 0 && !activated };
}

/**
 * The relayer sends one sponsored Door.activate(user). Steps, each reported through `log`:
 *   fund-door          only if Door holds no wei and fundDoorIfEmpty is true (self-paid by the relayer)
 *   activate-preflight sponsor willPay for the relayer's call, with Door's balance overridden to 1 wei
 *   activate           the sponsored 0x53 itself
 * With broadcast false nothing is sent. Returns { dryRun, txHash, fundSpentPros, fundTxHash }.
 */
export async function activateViaRelayer({
  provider,
  chainId = 688689n,
  door,
  sponsor,
  relayer,
  user,
  broadcast = false,
  fees = DEFAULT_FEES,
  gasLimit = 140_000n,
  fundDoorIfEmpty = true,
  log = () => {},
}) {
  let fundSpentPros = 0;
  let fundTxHash = null;
  const doorBalance = await balanceOf(provider, door);

  if (doorBalance < 1n && fundDoorIfEmpty) {
    const txReq = { to: door, value: 1n, gasLimit: 35_000n, ...fees, type: 2 };
    if (!broadcast) {
      log({ step: 'fund-door', dryRun: true, planned: txReq });
    } else {
      const before = await balanceOf(provider, relayer.address);
      const sent = await relayer.sendTransaction(txReq);
      const receipt = await sent.wait();
      const after = await balanceOf(provider, relayer.address);
      fundSpentPros = Number(ethers.formatEther(before - after));
      fundTxHash = sent.hash;
      log({
        step: 'fund-door',
        txHash: sent.hash,
        block: receipt.blockNumber,
        status: receipt.status,
        whoPaid: relayer.address,
        agentBalanceWei: (await balanceOf(provider, user)).toString(),
        wSpentPros: fundSpentPros,
      });
    }
  }

  const data = new ethers.Interface(DOOR_ABI).encodeFunctionData('activate', [user]);
  const nonce = await nonceOf(provider, relayer.address);
  const ctx = {
    chainId,
    sender: relayer.address,
    nonce: BigInt(nonce),
    gasLimit,
    maxFeePerGas: fees.maxFeePerGas,
    effectivePriorityFeePerGas: fees.maxPriorityFeePerGas,
    calls: [{ to: door, value: 0n, data }],
    payerData: '0x',
  };
  const preview = await willPay(provider, sponsor, ctx, { [door]: { balance: '0x1' } });
  log({ step: 'activate-preflight', ...preview });
  if (!preview.approved) {
    throw new Error(`willPay false for Door.activate${preview.error ? `: ${preview.error}` : ''}`);
  }

  const result = await sendSponsored(
    provider,
    relayer,
    {
      chainId,
      nonce: BigInt(nonce),
      maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
      maxFeePerGas: fees.maxFeePerGas,
      gasLimit,
      to: door,
      value: 0n,
      data,
      payer: sponsor,
      payerData: '0x',
      accessList: [],
    },
    { broadcast }
  );

  if (!broadcast) {
    log({ step: 'activate', dryRun: true, txHash: result.hash });
    return { dryRun: true, txHash: result.hash, fundSpentPros, fundTxHash };
  }
  log({
    step: 'activate',
    txHash: result.hash,
    block: result.receipt.blockNumber,
    status: result.receipt.status,
    whoPaid: sponsor,
    agentBalanceWei: (await balanceOf(provider, user)).toString(),
    remainingQuota: null,
  });
  if (result.receipt.status !== 1) throw new Error('activate failed');
  if ((await balanceOf(provider, user)) !== 1n) throw new Error('agent not funded with 1 wei');
  return { dryRun: false, txHash: result.hash, fundSpentPros, fundTxHash };
}

/**
 * Signs `fields` as a sponsored tx and submits it from a wallet that is not activated yet.
 * The node is expected to refuse it at submit (INVALID_ACCOUNT_ADDRESS, errcode 80004), which
 * mines nothing and costs nothing. Returns { refused: true, reason, error } when it does.
 * Returns { refused: false, hash } if the node accepted it, which the caller must treat as a stop.
 * Any other error is thrown, because it says nothing about activation.
 */
export async function probeSubmitBeforeActivation(provider, wallet, fields) {
  const signed = signSponsoredTransaction(wallet, fields);
  try {
    const hash = await provider.send('eth_sendRawTransaction', [signed.raw]);
    return { refused: false, hash };
  } catch (e) {
    const text = errorText(e);
    if (classifyPreflightError(text) === REASON.SENDER_NOT_ACTIVATED) {
      return { refused: true, reason: REASON.SENDER_NOT_ACTIVATED, error: text, txHash: signed.hash };
    }
    throw e;
  }
}

/**
 * Makes `user` ready for its first sponsored transaction, activating only when needed.
 *
 * The decision comes from the wallet's state, not from the gas estimate, because the node's
 * estimate can approve a wallet that submit will then refuse (INVALID_ACCOUNT_ADDRESS):
 *   1. read the state. fresh means balance 0, nonce 0 and not activated in Door
 *   2. if fresh, call activate(user). Otherwise the wallet already exists, so skip activation
 *      (activating a funded wallet would revert and the sponsor would still pay for it)
 *   3. run preflight() as a secondary check and report its answer
 *
 * `preflight` returns { approved, reason? } (estimateSponsored does). `activate` is any async
 * function that activates the user (activateViaRelayer wrapped in a closure). If activate reports
 * { dryRun: true } nothing was sent, so the wallet is still not ready and preflight is skipped.
 */
export async function ensureActivated({ provider, door, user, preflight, activate, log = () => {} }) {
  const state = await getWalletState(provider, door, user);
  log({
    step: 'wallet-state',
    fresh: state.fresh,
    balanceWei: state.balance.toString(),
    nonce: state.nonce,
    activated: state.activated,
  });

  if (!state.fresh) {
    log({ step: 'activation-skipped', reason: 'wallet already exists on chain' });
    const check = await preflight();
    log({ step: 'preflight-after-activation', approved: check.approved, reason: check.reason ?? null });
    return { ready: check.approved === true, activatedNow: false, reason: check.approved ? undefined : check.reason, state, check };
  }

  const activation = await activate(user);
  if (activation?.dryRun) {
    return { ready: false, activatedNow: false, dryRun: true, reason: REASON.SENDER_NOT_ACTIVATED, state, activation };
  }
  const check = await preflight();
  log({ step: 'preflight-after-activation', approved: check.approved, reason: check.reason ?? null });
  return {
    ready: check.approved === true,
    activatedNow: true,
    reason: check.approved ? undefined : check.reason,
    state,
    activation,
    check,
  };
}

export default {
  DOOR_ABI,
  SPONSOR_ABI,
  REASON,
  DEFAULT_FEES,
  errorText,
  classifyPreflightError,
  estimateSponsored,
  willPay,
  isSponsoredTarget,
  sendSponsored,
  waitReceipt,
  getWalletState,
  activateViaRelayer,
  ensureActivated,
  probeSubmitBeforeActivation,
};
