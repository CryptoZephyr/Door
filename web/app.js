const explorer = 'https://atlantic.pharosscan.xyz/tx/';

function badgeFor(step) {
  if (step === 'snapshot') return ['born at 0 PROS', 'warn'];
  if (step === 'activate' || step === 'fund-door') return ['Door opens', 'ok'];
  if (step === 'work') return ['working', 'ok'];
  if (step === 'out-of-quota-waiting' || step === 'limit-hit-stopped') return ['limit hit / stopped', 'bad'];
  if (step === 'work-budget-check' || step === 'activate-preflight' || step === 'quota-check') {
    return ['preflight', 'warn'];
  }
  return [step, 'warn'];
}

function meterFor(run, step, index) {
  const max = run.notes?.agentWorkBudget || run.notes?.maxWorkCalls || 3;
  if (step === 'work') {
    const left = Math.max(0, max - (index + 1));
    return Math.round((left / max) * 100);
  }
  if (step === 'limit-hit-stopped' || step === 'out-of-quota-waiting') return 0;
  if (step === 'activate') return 100;
  return null;
}

function card(run, row) {
  const [label, kind] = badgeFor(row.step);
  const pct = meterFor(run, row.step, row.index ?? 0);
  const refusal = row.onChainRefusalTx || (row.step === 'limit-hit-stopped' ? row.txHash : null);
  const control = row.controlTx;
  const tx = refusal
    ? `<p>quota refusal: <a href="${explorer}${refusal}" target="_blank" rel="noreferrer">${refusal.slice(0, 12)}…</a></p>`
    : row.txHash
      ? `<p>tx: <a href="${explorer}${row.txHash}" target="_blank" rel="noreferrer">${row.txHash.slice(0, 12)}…</a></p>`
      : '';
  const controlHtml = control
    ? `<p>B control: <a href="${explorer}${control}" target="_blank" rel="noreferrer">${control.slice(0, 12)}…</a></p>`
    : '';
  const meter =
    pct === null
      ? ''
      : `<div class="meter" title="remaining agent work budget ${pct}%"><span style="width:${pct}%"></span></div>`;
  return `<article class="card">
    <div class="badge ${kind}">${label}</div>
    <h2>${row.step}${row.index !== undefined ? ` #${row.index}` : ''}</h2>
    <p>block: ${row.block ?? 'n/a'} · who paid: ${row.whoPaid ?? 'n/a'}</p>
    <p>agent balance wei: ${row.agentBalanceWei ?? 'n/a'}</p>
    <p>remaining quota: ${row.remainingQuota ?? 'n/a (TargetedSponsor has no per-sender quota)'}</p>
    ${row.decisionName ? `<p>decision: ${row.decisionName}</p>` : ''}
    ${tx}
    ${controlHtml}
    ${meter}
  </article>`;
}

async function load() {
  const res = await fetch('./data/latest.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`failed to load run log: ${res.status}`);
  return res.json();
}

const run = await load();
document.getElementById('meta').innerHTML = `
  <div><strong>agent</strong>: ${run.addresses?.agent || 'n/a'}</div>
  <div><strong>Door</strong>: ${run.addresses?.door || 'n/a'}</div>
  <div><strong>started</strong>: ${run.startedAt || 'n/a'}</div>
  <div><strong>broadcast</strong>: ${run.notes?.broadcast ? 'yes' : 'no (dry-run)'}</div>
  <div><strong>data source</strong>: local run log (not live wallet signing)</div>
`;
document.getElementById('cards').innerHTML = (run.steps || []).map((s) => card(run, s)).join('');
