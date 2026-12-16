#!/usr/bin/env node
/**
 * Door Track 3 agent loop.
 *
 * Env:
 *   PRIVATE_KEY_W   - Door owner/relayer (pays Door funding only when needed)
 *   PRIVATE_KEY_AGENT - optional; if unset a fresh agent key is generated and printed (address only)
 *   RPC_URL         - default https://atlantic.dplabs-internal.com
 *   DOOR            - default 0x3BC1d9B050554B763e1Ad1a3Bf63eAb047AE2299
 *   TARGETED_SPONSOR - default 0x78e4F60a08118F57b63f063bAC296cC38a4adA66
 *   REFERENCE_APP   - default 0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983
 *   BROADCAST=1     - actually send txs (otherwise dry-run / offline preview)
 *   AGENT_WORK_BUDGET / MAX_WORK_CALLS - default 3 (agent work budget; TargetedSponsor has no per-sender quota)
 *   W_SPEND_CAP_PROS - default 0.0069 cumulative for W
 *   W_PRIOR_SPEND_PROS - default 0.005115323000000002
 */
import { ethers } from 'ethers';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { signSponsoredTransaction } from './sponsored_tx.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RUNS = path.join(__dirname, 'runs');

const CFG = {
  rpcUrl: process.env.RPC_URL || 'https://atlantic.dplabs-internal.com',
  chainId: 688689n,
  door: ethers.getAddress(process.env.DOOR || '0x3BC1d9B050554B763e1Ad1a3Bf63eAb047AE2299'),
  targetedSponsor: ethers.getAddress(
    process.env.TARGETED_SPONSOR || '0x78e4F60a08118F57b63f063bAC296cC38a4adA66'
  ),
  referenceApp: ethers.getAddress(
    process.env.REFERENCE_APP || '0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983'
  ),
  broadcast: process.env.BROADCAST === '1',
  maxWorkCalls: Number(process.env.AGENT_WORK_BUDGET || process.env.MAX_WORK_CALLS || 3),
  challengeSponsor: ethers.getAddress(
    process.env.CHALLENGE_SPONSOR || '0xfa219F1493D5ee63cEbC266327E40F0A299D431B'
  ),
  quotaProbeSender: ethers.getAddress(
    process.env.QUOTA_PROBE_SENDER || '0x45B3B40dCa07b9677DA002213e6b22f5d70CE235'
  ),
  wSpendCapPros: Number(process.env.W_SPEND_CAP_PROS || '0.0069'),
  wPriorSpendPros: Number(process.env.W_PRIOR_SPEND_PROS || '0.005115323000000002'),
};

const doorAbi = [
  'function activate(address user)',
  'function relayer() view returns (address)',
  'function activated(address) view returns (bool)',
];
const appIface = new ethers.Interface(['function run(uint256 input)']);
const sponsorAbi = [
  'function sponsoredTarget(address) view returns (address)',
  'function willPay((uint256 chainId, address sender, uint64 nonce, uint64 gasLimit, uint256 maxFeePerGas, uint256 effectivePriorityFeePerGas, (address to, uint256 value, bytes data)[] calls, bytes payerData) ctx) returns (bool)',
];

function jsonSafe(value) {
  return JSON.parse(
    JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))
  );
}

function logLine(run, row) {
  const safe = jsonSafe(row);
  run.steps.push(safe);
  console.log(JSON.stringify(safe));
}

async function waitReceipt(provider, hash, timeoutMs = 120000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const r = await provider.getTransactionReceipt(hash);
    if (r) return r;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`timeout waiting for ${hash}`);
}

async function feeFields(provider) {
  const maxFeePerGas = 10_000_000_000n;
  const maxPriorityFeePerGas = 0n;
  return { maxFeePerGas, maxPriorityFeePerGas };
}

async function estimateSponsored(provider, from, to, data, payer, gasLimitHint = 100000n) {
  try {
    const est = await provider.send('eth_estimateGas', [
      {
        from,
        to,
        data,
        value: '0x0',
        payer,
        payerData: '0x',
        maxFeePerGas: '0x2540be400',
        maxPriorityFeePerGas: '0x0',
        type: '0x53',
      },
    ]);
    return { ok: true, approved: true, estimatedGas: BigInt(est).toString() };
  } catch (e) {
    const msg = e.shortMessage || e.message || String(e);
    const reason = /SENDER_NOT_ACTIVATED/i.test(msg)
      ? 'SENDER_NOT_ACTIVATED'
      : /quota|budget|InsufficientBudget/i.test(msg)
        ? 'QUOTA'
        : 'ESTIMATE_REJECTED';
    return { ok: false, approved: false, error: msg, reason };
  }
}

async function willPay(provider, sponsor, ctx, stateOverrides = null) {
  const i = new ethers.Interface(sponsorAbi);
  const data = i.encodeFunctionData('willPay', [ctx]);
  const tx = {
    to: sponsor,
    from: ctx.sender,
    data,
    gasPrice: '0x3b9aca00',
  };
  try {
    const raw = stateOverrides
      ? await provider.send('eth_call', [tx, 'latest', stateOverrides])
      : await provider.call({ ...tx, gasPrice: 1_000_000_000n });
    return { ok: true, approved: i.decodeFunctionResult('willPay', raw)[0] === true };
  } catch (e) {
    return { ok: false, approved: false, error: e.shortMessage || e.message };
  }
}

async function sendType2(wallet, tx) {
  const sent = await wallet.sendTransaction(tx);
  const receipt = await sent.wait();
  return { hash: sent.hash, receipt };
}

async function sendSponsored(provider, wallet, fields) {
  const signed = signSponsoredTransaction(wallet, fields);
  if (!CFG.broadcast) {
    return { hash: signed.hash, receipt: null, raw: signed.raw, dryRun: true };
  }
  const hash = await provider.send('eth_sendRawTransaction', [signed.raw]);
  const receipt = await waitReceipt(provider, hash);
  return { hash, receipt, dryRun: false };
}

async function main() {
  if (!process.env.PRIVATE_KEY_W) {
    throw new Error('PRIVATE_KEY_W is required');
  }
  await mkdir(RUNS, { recursive: true });
  const provider = new ethers.JsonRpcProvider(CFG.rpcUrl, Number(CFG.chainId));
  const w = new ethers.Wallet(process.env.PRIVATE_KEY_W, provider);
  const agent =
    process.env.PRIVATE_KEY_AGENT
      ? new ethers.Wallet(process.env.PRIVATE_KEY_AGENT, provider)
      : ethers.Wallet.createRandom().connect(provider);

  const door = new ethers.Contract(CFG.door, doorAbi, provider);
  const run = {
    startedAt: new Date().toISOString(),
    network: { chainId: Number(CFG.chainId), rpcUrl: CFG.rpcUrl },
    addresses: {
      door: CFG.door,
      targetedSponsor: CFG.targetedSponsor,
      referenceApp: CFG.referenceApp,
      W: w.address,
      agent: agent.address,
    },
    notes: {
      targetedSponsorQuota:
        'TargetedSponsor has no remainingBudgetWei(address). It allowlists destinations and gates unactivated senders. AGENT_WORK_BUDGET is an agent work budget, not a sponsor quota.',
      broadcast: CFG.broadcast,
      agentWorkBudget: CFG.maxWorkCalls,
    },
    spend: {
      wPriorPros: CFG.wPriorSpendPros,
      wCapPros: CFG.wSpendCapPros,
      wNewPros: 0,
    },
    steps: [],
  };

  // Snapshot
  const agentBal = await provider.getBalance(agent.address);
  const agentNonce = await provider.getTransactionCount(agent.address);
  const activated = await door.activated(agent.address);
  const doorBal = await provider.getBalance(CFG.door);
  const relayer = await door.relayer();
  const sponsored = await new ethers.Contract(CFG.targetedSponsor, sponsorAbi, provider).sponsoredTarget(
    CFG.door
  );

  logLine(run, {
    step: 'snapshot',
    agent: agent.address,
    agentBalanceWei: agentBal.toString(),
    agentNonce,
    activated,
    doorBalanceWei: doorBal.toString(),
    relayer,
    sponsoredTargetDoor: sponsored,
    generatedAgentKey: !process.env.PRIVATE_KEY_AGENT,
  });

  const needsActivation = !(agentBal !== 0n || agentNonce !== 0 || activated);
  if (!needsActivation) {
    if (!(process.env.ALLOW_EXISTING_AGENT === '1' && activated && agentBal >= 1n)) {
      throw new Error('agent must start fresh: balance 0, nonce 0, not activated');
    }
    logLine(run, {
      step: 'resume-existing-agent',
      note: 'ALLOW_EXISTING_AGENT=1: skipping birth/activation and continuing work loop',
    });
  }
  if (ethers.getAddress(relayer) !== w.address) {
    throw new Error(`Door.relayer is ${relayer}, expected W ${w.address}`);
  }
  if (ethers.getAddress(sponsored) !== CFG.door) {
    throw new Error('Door is not TargetedSponsor.sponsoredTarget');
  }

  // Cap check for W funding step
  const fundMaxPros = 0.00035; // gasLimit 35k * 10 gwei
  if (needsActivation && CFG.wPriorSpendPros + fundMaxPros > CFG.wSpendCapPros) {
    throw new Error('W spend cap would be exceeded by Door funding');
  }

  if (needsActivation) {
  // Ensure Door has 1 wei
  if (doorBal < 1n) {
    const fees = await feeFields(provider);
    const txReq = {
      to: CFG.door,
      value: 1n,
      gasLimit: 35_000n,
      ...fees,
      type: 2,
    };
    if (!CFG.broadcast) {
      logLine(run, { step: 'fund-door', dryRun: true, planned: txReq });
    } else {
      const before = await provider.getBalance(w.address);
      const { hash, receipt } = await sendType2(w, txReq);
      const after = await provider.getBalance(w.address);
      const spent = Number(ethers.formatEther(before - after));
      run.spend.wNewPros += spent;
      logLine(run, {
        step: 'fund-door',
        txHash: hash,
        block: receipt.blockNumber,
        status: receipt.status,
        whoPaid: w.address,
        agentBalanceWei: (await provider.getBalance(agent.address)).toString(),
        wSpentPros: spent,
      });
    }
  }

  // Activate agent via sponsored Door.activate
  {
    const fees = await feeFields(provider);
    const data = door.interface.encodeFunctionData('activate', [agent.address]);
    const nonce = await provider.getTransactionCount(w.address);
    const gasLimit = 140_000n;
    const ctx = {
      chainId: CFG.chainId,
      sender: w.address,
      nonce: BigInt(nonce),
      gasLimit,
      maxFeePerGas: fees.maxFeePerGas,
      effectivePriorityFeePerGas: fees.maxPriorityFeePerGas,
      calls: [{ to: CFG.door, value: 0n, data }],
      payerData: '0x',
    };
    const preview = await willPay(provider, CFG.targetedSponsor, ctx, {
      [CFG.door]: { balance: '0x1' },
    });
    logLine(run, { step: 'activate-preflight', ...preview });
    if (!preview.approved) throw new Error('willPay false for Door.activate');

    const result = await sendSponsored(provider, w, {
      chainId: CFG.chainId,
      nonce: BigInt(nonce),
      maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
      maxFeePerGas: fees.maxFeePerGas,
      gasLimit,
      to: CFG.door,
      value: 0n,
      data,
      payer: CFG.targetedSponsor,
      payerData: '0x',
      accessList: [],
    });
    if (CFG.broadcast) {
      logLine(run, {
        step: 'activate',
        txHash: result.hash,
        block: result.receipt.blockNumber,
        status: result.receipt.status,
        whoPaid: CFG.targetedSponsor,
        agentBalanceWei: (await provider.getBalance(agent.address)).toString(),
        remainingQuota: null,
      });
      if (result.receipt.status !== 1) throw new Error('activate failed');
      if ((await provider.getBalance(agent.address)) !== 1n) throw new Error('agent not funded with 1 wei');
    } else {
      logLine(run, { step: 'activate', dryRun: true, txHash: result.hash });
    }
  }
  } // end needsActivation

  // Agent work-budget guard (not a sponsor quota)
  if (CFG.maxWorkCalls > 10) {
    throw new Error('AGENT_WORK_BUDGET > 10 looks like transaction farming; refusing');
  }
  logLine(run, {
    step: 'work-budget-check',
    remainingQuota: null,
    note: 'TargetedSponsor has no per-sender quota. AGENT_WORK_BUDGET is the agent work budget only.',
    agentWorkBudget: CFG.maxWorkCalls,
  });

  // Work loop
  for (let i = 0; i < CFG.maxWorkCalls; i++) {
    const fees = await feeFields(provider);
    const data = appIface.encodeFunctionData('run', [1n]);
    const nonce = await provider.getTransactionCount(agent.address);
    const gasLimit = 100_000n;
    const preview = await estimateSponsored(
      provider,
      agent.address,
      CFG.referenceApp,
      data,
      CFG.targetedSponsor
    );
    if (!preview.approved) {
      const stopStep = preview.reason === 'QUOTA' ? 'out-of-quota-waiting' : 'preflight-rejected';
      logLine(run, {
        step: stopStep,
        index: i,
        ...preview,
        agentBalanceWei: (await provider.getBalance(agent.address)).toString(),
        remainingQuota: null,
      });
      break;
    }
    const result = await sendSponsored(provider, agent, {
      chainId: CFG.chainId,
      nonce: BigInt(nonce),
      maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
      maxFeePerGas: fees.maxFeePerGas,
      gasLimit,
      to: CFG.referenceApp,
      value: 0n,
      data,
      payer: CFG.targetedSponsor,
      payerData: '0x',
      accessList: [],
    });
    if (!CFG.broadcast) {
      logLine(run, { step: 'work', index: i, dryRun: true, txHash: result.hash, whoPaid: CFG.targetedSponsor });
      continue;
    }
    logLine(run, {
      step: 'work',
      index: i,
      txHash: result.hash,
      block: result.receipt.blockNumber,
      status: result.receipt.status,
      whoPaid: result.receipt.status === 1 ? CFG.targetedSponsor : agent.address,
      agentBalanceWei: (await provider.getBalance(agent.address)).toString(),
      remainingQuota: null,
    });
    if (result.receipt.status !== 1) throw new Error(`work call ${i} reverted`);
  }

  // Real sponsor-quota exhaustion probe (ChallengeSponsor / sender C). Read-only.
  {
    const Decision = [
      'Approved',
      'Paused',
      'WrongChain',
      'SenderMismatch',
      'NotSingleCall',
      'WrongTarget',
      'NonZeroValue',
      'WrongSelector',
      'GasLimitTooHigh',
      'InsufficientBudget',
    ];
    const challengeIface = new ethers.Interface([
      'function checkPayment((uint256 chainId, address sender, uint64 nonce, uint64 gasLimit, uint256 maxFeePerGas, uint256 effectivePriorityFeePerGas, (address to, uint256 value, bytes data)[] calls, bytes payerData) ctx) view returns (uint8 decision, uint256 reserveWei, uint256 remainingWei)',
      'function remainingBudgetWei(address) view returns (uint256)',
    ]);
    const data = appIface.encodeFunctionData('run', [1n]);
    const nonce = await provider.getTransactionCount(CFG.quotaProbeSender);
    const ctx = {
      chainId: CFG.chainId,
      sender: CFG.quotaProbeSender,
      nonce: BigInt(nonce),
      gasLimit: 100_000n,
      maxFeePerGas: 10_000_000_000n,
      effectivePriorityFeePerGas: 0n,
      calls: [{ to: CFG.referenceApp, value: 0n, data }],
      payerData: '0x',
    };
    const checkRaw = await provider.call({
      to: CFG.challengeSponsor,
      data: challengeIface.encodeFunctionData('checkPayment', [ctx]),
    });
    const [decision, reserveWei, remainingWei] = challengeIface.decodeFunctionResult(
      'checkPayment',
      checkRaw
    );
    const remRaw = await provider.call({
      to: CFG.challengeSponsor,
      data: challengeIface.encodeFunctionData('remainingBudgetWei', [CFG.quotaProbeSender]),
    });
    const remainingBudgetWei = challengeIface.decodeFunctionResult('remainingBudgetWei', remRaw)[0];
    const decisionName = Decision[Number(decision)] || `decision-${decision}`;
    logLine(run, {
      step: 'out-of-quota-waiting',
      sponsor: CFG.challengeSponsor,
      sender: CFG.quotaProbeSender,
      decision: Number(decision),
      decisionName,
      reserveWei: reserveWei.toString(),
      remainingWei: remainingWei.toString(),
      remainingBudgetWei: remainingBudgetWei.toString(),
      remainingQuota: remainingBudgetWei.toString(),
      onChainRefusalTx: '0xe12d77d99036ed1dee09cc2cc968211e135806562585589b40b09e07601728cb',
      controlTx: '0x2e750f6e05c948946b956efdd06e02fe9a59532e6d4bee069c286d78311e3f09',
      note: 'Read-only ChallengeSponsor checkPayment for C. No new transaction sent. Linked existing on-chain refusal and B control.',
      agentBalanceWei: (await provider.getBalance(agent.address)).toString(),
    });
    if (decisionName !== 'InsufficientBudget' || remainingBudgetWei !== 0n) {
      throw new Error(
        `expected ChallengeSponsor InsufficientBudget with 0 remaining for C, got ${decisionName} remaining=${remainingBudgetWei}`
      );
    }
  }

  // Final stop card
  logLine(run, {
    step: 'limit-hit-stopped',
    reason: 'ChallengeSponsor quota exhausted for probe sender C (InsufficientBudget, remaining 0). Agent work budget is separate.',
    whoPaid: 'n/a (read-only preflight)',
    txHash: '0xe12d77d99036ed1dee09cc2cc968211e135806562585589b40b09e07601728cb',
    controlTx: '0x2e750f6e05c948946b956efdd06e02fe9a59532e6d4bee069c286d78311e3f09',
    remainingQuota: '0',
    agentBalanceWei: (await provider.getBalance(agent.address)).toString(),
    relayer: await door.relayer(),
    wNewPros: run.spend.wNewPros,
    wCumulativePros: CFG.wPriorSpendPros + run.spend.wNewPros,
  });

  const outPath = path.join(RUNS, `run-${Date.now()}.json`);
  const latest = path.join(RUNS, 'latest.json');
  const text = JSON.stringify(jsonSafe(run), null, 2);
  await writeFile(outPath, text);
  await writeFile(latest, text);
  // web-facing copy
  await mkdir(path.join(__dirname, '..', 'web', 'data'), { recursive: true });
  await writeFile(path.join(__dirname, '..', 'web', 'data', 'latest.json'), text);
  console.log(JSON.stringify({ saved: outPath, latest, agent: agent.address, broadcast: CFG.broadcast }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
