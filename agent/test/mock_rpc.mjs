// Minimal in-process JSON-RPC mock of the Pharos Atlantic calls the Door agent makes.
// Offline only: it never touches a real network, wallet or key.
import http from 'node:http';
import { ethers } from 'ethers';
import { decodeSponsoredTransaction } from '../sponsored_tx.js';

const doorIface = new ethers.Interface([
  'function activate(address user)',
  'function relayer() view returns (address)',
  'function owner() view returns (address)',
  'function activated(address) view returns (bool)',
]);
const sponsorIface = new ethers.Interface([
  'function sponsoredTarget(address) view returns (address)',
  'function willPay((uint256 chainId, address sender, uint64 nonce, uint64 gasLimit, uint256 maxFeePerGas, uint256 effectivePriorityFeePerGas, (address to, uint256 value, bytes data)[] calls, bytes payerData) ctx) returns (bool)',
]);
const challengeIface = new ethers.Interface([
  'function checkPayment((uint256 chainId, address sender, uint64 nonce, uint64 gasLimit, uint256 maxFeePerGas, uint256 effectivePriorityFeePerGas, (address to, uint256 value, bytes data)[] calls, bytes payerData) ctx) view returns (uint8 decision, uint256 reserveWei, uint256 remainingWei)',
  'function remainingBudgetWei(address) view returns (uint256)',
]);

const hex = (n) => '0x' + BigInt(n).toString(16);
const lc = (a) => a.toLowerCase();

export async function startMockRpc({ door, relayer, sponsor, challengeSponsor, referenceApp, doorBalance = 0n, sponsoredTargetIsDoor = true, willPayApproves = true, deployedRuntime = '0x', estimateRefusesFresh = false, submitAcceptsFresh = false } = {}) {
  const state = {
    balances: new Map(),
    nonces: new Map(),
    activated: new Set(),
    receipts: new Map(),
    block: 1000,
    calls: [], // every JSON-RPC method seen, in order
    rawTxs: [],
    created: new Map(), // contracts made by deployment txs: address -> { owner, relayer, bucketCap }
  };
  const bal = (a) => state.balances.get(lc(a)) ?? 0n;
  const nonce = (a) => state.nonces.get(lc(a)) ?? 0;
  if (door) state.balances.set(lc(door), doorBalance);
  const needsActivation = (a) => bal(a) === 0n && nonce(a) === 0 && !state.activated.has(lc(a));

  function mine(hash, status = 1, contractAddress = null) {
    state.block += 1;
    state.receipts.set(hash, {
      transactionHash: hash, blockNumber: hex(state.block), blockHash: ethers.id('b' + state.block),
      transactionIndex: '0x0', status: hex(status), gasUsed: '0x5208', cumulativeGasUsed: '0x5208',
      effectiveGasPrice: '0x3b9aca00', logs: [], logsBloom: '0x' + '00'.repeat(256), type: '0x2',
      from: ethers.ZeroAddress, to: ethers.ZeroAddress, contractAddress,
    });
  }

  function handle(method, params) {
    state.calls.push(method);
    switch (method) {
      case 'eth_chainId': return '0xa8231';
      case 'net_version': return '688689';
      case 'eth_blockNumber': return hex(state.block);
      case 'eth_getBalance': return hex(bal(params[0]));
      case 'eth_getTransactionCount': return hex(nonce(params[0]));
      case 'eth_getCode': return state.created.has(lc(params[0])) ? deployedRuntime : '0x';
      case 'eth_gasPrice': return '0x3b9aca00';
      case 'eth_maxPriorityFeePerGas': return '0x0';
      case 'eth_getBlockByNumber': return { number: hex(state.block), hash: ethers.id('blk'), parentHash: ethers.id('p'), timestamp: hex(1_765_000_000), baseFeePerGas: '0x3b9aca00', gasLimit: '0x1c9c380', gasUsed: '0x0', miner: ethers.ZeroAddress, extraData: '0x', transactions: [], nonce: '0x0000000000000000', difficulty: '0x0', sha3Uncles: ethers.ZeroHash, stateRoot: ethers.ZeroHash, receiptsRoot: ethers.ZeroHash, transactionsRoot: ethers.ZeroHash, logsBloom: '0x' + '00'.repeat(256), mixHash: ethers.ZeroHash, size: '0x1' };
      case 'eth_estimateGas': {
        const tx = params[0];
        if (estimateRefusesFresh && tx.type === '0x53' && needsActivation(tx.from)) {
          const err = new Error('execution failed: SENDER_NOT_ACTIVATED');
          err.rpcCode = -32000;
          throw err;
        }
        return '0x8ca0';
      }
      case 'eth_call': {
        const { to, data } = params[0];
        const sel = data.slice(0, 10);
        const made = state.created.get(lc(to));
        if (made) {
          if (sel === doorIface.getFunction('owner').selector) return doorIface.encodeFunctionResult('owner', [made.owner]);
          if (sel === doorIface.getFunction('relayer').selector) return doorIface.encodeFunctionResult('relayer', [made.relayer]);
        }
        if (door && lc(to) === lc(door)) {
          if (sel === doorIface.getFunction('relayer').selector) return doorIface.encodeFunctionResult('relayer', [relayer]);
          if (sel === doorIface.getFunction('activated').selector) {
            const [u] = doorIface.decodeFunctionData('activated', data);
            return doorIface.encodeFunctionResult('activated', [state.activated.has(lc(u))]);
          }
        }
        if (sponsor && lc(to) === lc(sponsor)) {
          if (sel === sponsorIface.getFunction('sponsoredTarget').selector) {
            const [t] = sponsorIface.decodeFunctionData('sponsoredTarget', data);
            return sponsorIface.encodeFunctionResult('sponsoredTarget', [sponsoredTargetIsDoor && lc(t) === lc(door) ? t : ethers.ZeroAddress]);
          }
          if (sel === sponsorIface.getFunction('willPay').selector) return sponsorIface.encodeFunctionResult('willPay', [willPayApproves]);
        }
        if (challengeSponsor && lc(to) === lc(challengeSponsor)) {
          if (sel === challengeIface.getFunction('checkPayment').selector) return challengeIface.encodeFunctionResult('checkPayment', [9, 100n, 0n]);
          if (sel === challengeIface.getFunction('remainingBudgetWei').selector) return challengeIface.encodeFunctionResult('remainingBudgetWei', [0n]);
        }
        throw new Error(`mock: unhandled eth_call to ${to} ${sel}`);
      }
      case 'eth_sendRawTransaction': {
        const raw = params[0];
        state.rawTxs.push(raw);
        if (raw.startsWith('0x53')) {
          const d = decodeSponsoredTransaction(raw);
          // Real node behavior on Dec 16: estimate approves, submit refuses a never-seen sender.
          if (!submitAcceptsFresh && needsActivation(d.sender)) {
            const err = new Error('INVALID_ACCOUNT_ADDRESS (errcode 80004)');
            err.rpcCode = -32000;
            state.rawTxs.pop();
            state.refusedSubmits = (state.refusedSubmits ?? 0) + 1;
            throw err;
          }
          state.nonces.set(lc(d.sender), nonce(d.sender) + 1);
          if (d.to && lc(d.to) === lc(door) && d.data.slice(0, 10) === doorIface.getFunction('activate').selector) {
            const [user] = doorIface.decodeFunctionData('activate', d.data);
            state.balances.set(lc(user), bal(user) + 1n);
            state.balances.set(lc(door), bal(door) - 1n);
            state.activated.add(lc(user));
          }
          mine(d.hash);
          return d.hash;
        }
        const tx = ethers.Transaction.from(raw);
        state.balances.set(lc(tx.from), bal(tx.from) - tx.value);
        let createdAt = null;
        if (tx.to) {
          state.balances.set(lc(tx.to), bal(tx.to) + tx.value);
        } else {
          createdAt = ethers.getCreateAddress({ from: tx.from, nonce: tx.nonce });
          const args = tx.data.slice(-128); // constructor(address relayer_, uint256 bucketCap_)
          state.created.set(lc(createdAt), {
            owner: tx.from,
            relayer: ethers.getAddress('0x' + args.slice(24, 64)),
            bucketCap: BigInt('0x' + args.slice(64)),
          });
          state.balances.set(lc(createdAt), tx.value);
        }
        state.nonces.set(lc(tx.from), nonce(tx.from) + 1);
        mine(tx.hash, 1, createdAt);
        return tx.hash;
      }
      case 'eth_getTransactionReceipt': return state.receipts.get(params[0]) ?? null;
      default: throw new Error(`mock: unhandled method ${method}`);
    }
  }

  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const one = (r) => {
        try { return { jsonrpc: '2.0', id: r.id, result: handle(r.method, r.params || []) }; }
        catch (e) { return { jsonrpc: '2.0', id: r.id, error: { code: e.rpcCode ?? -32000, message: e.message } }; }
      };
      const parsed = JSON.parse(body);
      const out = Array.isArray(parsed) ? parsed.map(one) : one(parsed);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(out));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  return { url, state, close: () => new Promise((r) => server.close(r)) };
}
