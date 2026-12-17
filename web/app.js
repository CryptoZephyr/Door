const TX = 'https://atlantic.pharosscan.xyz/tx/';
const ADDR = 'https://atlantic.pharosscan.xyz/address/';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (h) => (h ? `${h.slice(0, 6)}...${h.slice(-4)}` : 'n/a');
const txLink = (h) => (h ? `<a class="mono" href="${TX}${esc(h)}" target="_blank" rel="noreferrer">${short(h)}</a>` : '');
const lower = (a) => (a || '').toLowerCase();

function namer(addresses) {
  const names = {
    [lower(addresses.W)]: 'W, the relayer',
    [lower(addresses.agent)]: 'the agent',
    [lower(addresses.door)]: 'Door',
    [lower(addresses.targetedSponsor)]: 'TargetedSponsor',
    [lower(addresses.challengeSponsor)]: 'ChallengeSponsor',
    [lower(addresses.quotaProbeSender)]: 'wallet C',
  };
  return (a) => names[lower(a)] || (a && a.startsWith('0x') ? short(a) : a || 'n/a');
}

function facts(pairs) {
  const items = pairs.filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (!items.length) return '';
  return `<dl class="facts">${items.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}

function describe(row, ctx) {
  const who = ctx.who;
  switch (row.step) {
    case 'snapshot':
      return {
        cls: 'born', tag: 'born', title: 'A wallet with nothing in it',
        body: 'The agent starts at 0 PROS and nonce 0. On Pharos that means it cannot send anything, not even a sponsored transaction.',
        facts: [['balance', `${esc(row.agentBalanceWei)} wei`], ['nonce', esc(row.agentNonce)], ['activated', row.activated ? 'yes' : 'no']],
      };
    case 'fund-door':
      return {
        cls: 'work', tag: 'setup', title: 'The relayer tops up the door',
        body: 'W sends Door a few wei so it has dust to hand out. This is the only gas W pays in the run.',
        facts: [['tx', txLink(row.txHash)], ['block', esc(row.block)], ['paid by', esc(who(row.whoPaid))]],
      };
    case 'activate-preflight':
      return {
        cls: 'work', tag: 'preflight', title: 'Ask the sponsor first',
        body: 'Before broadcasting, the agent checks that TargetedSponsor will pay for the Door call.',
        facts: [['answer', row.approved ? 'approved' : 'refused']],
      };
    case 'activate':
      return {
        cls: 'door', tag: 'door opens', title: 'Door hands over 1 wei',
        body: 'Door.activate sends exactly 1 wei. The account now exists on chain, so it can sign sponsored 0x53 transactions.',
        facts: [['tx', txLink(row.txHash)], ['block', esc(row.block)], ['gas paid by', esc(who(row.whoPaid))], ['balance after', `${esc(row.agentBalanceWei)} wei`]],
      };
    case 'work-budget-check':
      return {
        cls: 'work', tag: 'budget', title: `The agent sets its own budget: ${esc(row.agentWorkBudget)} calls`,
        body: 'TargetedSponsor has no per-wallet quota to run out of, so the agent caps itself. This is the agent\'s limit, not the sponsor\'s.',
        facts: [],
      };
    case 'work': {
      const n = ctx.budget;
      const done = (row.index ?? 0) + 1;
      return {
        cls: 'work', tag: `work ${done} of ${n}`, title: 'A sponsored call goes through',
        body: 'The agent signs and sends a 0x53 transaction. The sponsor pays the gas and the agent still holds its 1 wei.',
        facts: [['tx', txLink(row.txHash)], ['block', esc(row.block)], ['gas paid by', esc(who(row.whoPaid))], ['balance', `${esc(row.agentBalanceWei)} wei`]],
        extra: `<div class="gauge" style="--n:${n}">${Array.from({ length: n }, (_, i) => `<i class="${i < done ? 'on' : ''}"></i>`).join('')}</div>
          <div class="gauge-label">agent work budget: ${done} of ${n} used</div>`,
      };
    }
    case 'out-of-quota-waiting':
      return {
        cls: 'stop', tag: 'quota empty', title: 'A quota sponsor says no',
        body: `The loop's last check asks ChallengeSponsor about wallet C, a sender with its quota used up. The read-only answer is ${esc(row.decisionName)}, with ${esc(row.remainingQuota)} left. The agent treats that as the end of the road and stops instead of paying its own way.`,
        facts: [['decision', esc(row.decisionName)], ['remaining', `${esc(row.remainingWei)} wei`]],
        extra: pair(row),
      };
    case 'limit-hit-stopped':
      return {
        cls: 'stop', tag: 'stopped', title: 'Clean stop',
        body: 'No retry, no fallback to self-paid gas. The agent ends the loop still holding 1 wei.',
        facts: [['balance', `${esc(row.agentBalanceWei)} wei`], ['relayer still', esc(who(row.relayer))], ['W total spend', `${Number(row.wCumulativePros).toFixed(6)} PROS`]],
      };
    case 'wallet-state':
      return {
        cls: 'work', tag: 'wallet check', title: row.fresh ? 'The wallet is fresh' : 'The wallet already exists',
        body: row.fresh
          ? 'Balance 0, nonce 0, and Door has not activated it. That is the state Door.activate needs, so the agent decides from the wallet itself, not from a gas estimate.'
          : 'The wallet already holds funds or has sent a transaction, so it does not need Door.',
        facts: [['balance', `${esc(row.balanceWei)} wei`], ['nonce', esc(row.nonce)], ['activated', row.activated ? 'yes' : 'no']],
      };
    case 'submit-before-activation': {
      if (row.dryRun) {
        return { cls: 'work', tag: 'submit test', title: 'The agent would test the gate first', body: 'In a live run it submits its signed first call before activation and expects the node to refuse it.', facts: [] };
      }
      const m = /errcode:\s*(\d+),\s*errmsg:\s*([A-Z_]+)/.exec(row.error || '');
      const later = (ctx.steps || []).find((s) => s.step === 'work' && s.txHash && lower(s.txHash) === lower(row.txHash));
      return {
        cls: 'work',
        tag: 'submit test',
        title: row.refused ? 'The network refuses its first call' : 'The node accepted it, which was not expected',
        body: row.refused
          ? 'The agent signs a sponsored call and submits it before it has been activated. The node says no: sender not activated. Nothing is mined and nothing is spent.'
          : 'The node accepted a call from a never-activated wallet, so the run stops here.',
        facts: [
          ['answer', esc(row.reason || 'accepted')],
          ['node error', m ? `errcode ${esc(m[1])} ${esc(m[2])}` : ''],
          ['mined', row.refused ? 'no' : 'yes'],
        ],
        extra: later && row.refused ? `<p class="aside">The same signed call, ${short(row.txHash)}, is mined later as work ${(later.index ?? 0) + 1}, once the wallet exists.</p>` : '',
      };
    }
    case 'preflight-after-activation':
      return {
        cls: 'work', tag: 'preflight', title: 'Ask the sponsor again',
        body: 'With the wallet now on chain, the agent checks once more that the sponsor will pay for its first call.',
        facts: [['answer', row.approved ? 'approved' : `refused${row.reason ? `: ${esc(row.reason)}` : ''}`]],
      };
    default:
      return { cls: 'work', tag: row.step, title: 'Step', body: '', facts: [['tx', txLink(row.txHash)]] };
  }
}

function payer(row, a) {
  const paid = lower(row.whoPaid);
  const isTx = row.txHash && paid && paid.startsWith('0x');
  if (!isTx) {
    return `<div class="payer none" aria-label="No transaction in this step"><span class="w">W <em>-</em></span><span class="s">Sponsor <em>-</em></span><span class="a">Agent <em>0</em></span></div><div class="payer-note">no tx in this step</div>`;
  }
  const w = paid === lower(a.W);
  const sp = paid === lower(a.targetedSponsor) || paid === lower(a.challengeSponsor);
  const fee = row.wSpentPros ? `${Number(row.wSpentPros).toFixed(6)}` : 'paid';
  return `<div class="payer" aria-label="Gas for this tx was paid by ${w ? 'W' : sp ? 'the sponsor' : 'another wallet'}">
    <span class="w${w ? ' paid' : ''}">W <em>${w ? fee : '0'}</em></span>
    <span class="s${sp ? ' paid' : ''}">Sponsor <em>${sp ? 'paid' : '0'}</em></span>
    <span class="a">Agent <em>0</em></span>
  </div>${w && row.wSpentPros ? '<div class="payer-note">W fee in PROS</div>' : ''}`;
}

function pair(row) {
  if (!row.onChainRefusalTx && !row.controlTx) return '';
  return `<div class="pair">
    ${row.onChainRefusalTx ? `<a class="no" href="${TX}${esc(row.onChainRefusalTx)}" target="_blank" rel="noreferrer"><b>Refused on chain</b><span>C, 0 quota, ${short(row.onChainRefusalTx)}</span></a>` : ''}
    ${row.controlTx ? `<a class="yes" href="${TX}${esc(row.controlTx)}" target="_blank" rel="noreferrer"><b>Control approved</b><span>B, same call, ${short(row.controlTx)}</span></a>` : ''}
  </div>`;
}

function render(run) {
  const a = run.addresses || {};
  const steps = run.steps || [];
  const who = namer(a);
  const budget = run.notes?.agentWorkBudget || 3;
  const works = steps.filter((s) => s.step === 'work' && s.status === 1);
  const sponsorPaid = steps.filter((s) => s.txHash && lower(s.whoPaid) === lower(a.targetedSponsor)).length;

  const snap = steps.find((s) => s.step === 'snapshot') || {};
  const act = steps.find((s) => s.step === 'activate') || {};
  const agentPaid = steps.filter((s) => s.txHash && lower(s.whoPaid) === lower(a.agent)).length;
  const birthPros = snap.agentBalanceWei !== undefined ? String(Number(snap.agentBalanceWei) / 1e18) : 'n/a';
  const tally = document.getElementById('tally');
  tally.removeAttribute('aria-busy');
  tally.innerHTML = [
    [birthPros, 'PROS at birth', 'zero'],
    [act.agentBalanceWei !== undefined ? `${act.agentBalanceWei} wei` : 'n/a', 'from Door', ''],
    [String(works.length), 'sponsored work calls', ''],
    [String(sponsorPaid), 'txs the sponsor paid for', ''],
    [String(agentPaid), 'txs the agent paid for', 'zero'],
  ].map(([b, s, c]) => `<div class="${c}"><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join('');

  document.getElementById('started').textContent = run.startedAt
    ? `run started ${new Date(run.startedAt).toISOString().replace('T', ' ').slice(0, 16)} UTC${run.notes?.broadcast ? ', live' : ', dry run'}`
    : '';

  const list = document.getElementById('steps');
  list.removeAttribute('aria-busy');
  list.innerHTML = steps.map((row, i) => {
    const d = describe(row, { who, budget, steps });
    const strip = payer(row, a);
    return `<li class="step ${d.cls}">
      <span class="dot">${i + 1}</span>
      <article class="card">
        <div class="card-top"><span class="tag">${esc(d.tag)}</span><h3>${d.title}</h3></div>
        ${d.body ? `<p>${d.body}</p>` : ''}
        ${facts(d.facts)}
        ${strip}
        ${d.extra || ''}
      </article>
    </li>`;
  }).join('');

  const cast = [
    ['Agent', a.agent, 'the wallet this page follows'],
    ['Door', a.door, 'sends 1 wei to fresh wallets, relayer-only'],
    ['W', a.W, 'the relayer that calls Door'],
    ['TargetedSponsor', a.targetedSponsor, 'pays gas for allowlisted targets'],
    ['ChallengeSponsor', a.challengeSponsor, 'per-wallet quota sponsor'],
    ['Wallet C', a.quotaProbeSender, 'a sender with 0 quota left'],
  ].filter(([, v]) => v);
  document.getElementById('cast').innerHTML = cast
    .map(([k, v, note]) => `<dt>${esc(k)}</dt><dd><a href="${ADDR}${esc(v)}" target="_blank" rel="noreferrer">${esc(v)}</a><small>${esc(note)}</small></dd>`)
    .join('');
}

async function load() {
  try {
    const res = await fetch('./data/latest.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    render(await res.json());
  } catch (err) {
    document.getElementById('steps').innerHTML = `<li class="error">The run log could not load (${esc(err.message)}). The run itself is unchanged on chain.<br /><button type="button" id="retry">Retry</button></li>`;
    document.getElementById('retry').addEventListener('click', load);
  }
}

document.getElementById('copy').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  try {
    await navigator.clipboard.writeText(document.getElementById('cmd').textContent);
    btn.textContent = 'Copied';
  } catch {
    btn.textContent = 'Select and copy';
  }
  setTimeout(() => { btn.textContent = 'Copy'; }, 1800);
});

load();
