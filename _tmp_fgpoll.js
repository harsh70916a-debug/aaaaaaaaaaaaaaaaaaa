// Temporary probe: poll an existing FortyGuard activity to completion (or give up).
// Determines whether the job is merely slow or never finishes. No credentials logged.
const { credentials } = require('./backend/config');

const BASE_URL = process.env.FORTYGUARD_BASE_URL || 'https://api.fortyguard.com';
const ID = process.argv[2];
const MAX_MS = Number(process.argv[3] || 600000);

const t0 = Date.now();
const ts = () => `+${((Date.now() - t0) / 1000).toFixed(0)}s`;

(async () => {
  if (!ID) { console.log('usage: node _tmp_fgpoll.js <activityId> [maxMs]'); return; }
  const key = credentials.getFortyguardKey();
  if (!key) { console.log('NO CREDENTIAL'); return; }
  console.log(`${ts()} polling activity ${ID} for up to ${Math.round(MAX_MS / 1000)}s`);

  let last = '';
  let n = 0;
  while (Date.now() - t0 < MAX_MS) {
    n++;
    let res, text;
    try {
      res = await fetch(`${BASE_URL}/v1/status/${encodeURIComponent(ID)}`, {
        headers: { 'api-key': key, Accept: 'application/json' },
      });
      text = await res.text();
    } catch (err) {
      console.log(`${ts()} FETCH ERROR ${err.message}`);
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
    let body = null;
    try { body = JSON.parse(text); } catch { body = null; }
    const d = (body && body.data) || {};
    const status = String(d.status || 'unknown').toLowerCase();
    if (status !== last) {
      console.log(`${ts()} poll#${n} HTTP ${res.status} status="${status}" dataKeys=[${Object.keys(d).join(',')}]`);
      last = status;
    } else if (n % 12 === 0) {
      console.log(`${ts()} poll#${n} still "${status}"`);
    }
    if (status === 'completed' || status === 'succeeded') {
      const r = d.result || {};
      console.log(`${ts()} *** COMPLETED after ${((Date.now() - t0) / 1000).toFixed(0)}s ***`);
      console.log(`${ts()} result keys=[${Object.keys(r).join(',')}]`);
      console.log(`${ts()} result sample=${JSON.stringify(r).slice(0, 1500)}`);
      return;
    }
    if (status === 'failed' || status === 'error') {
      console.log(`${ts()} *** JOB FAILED *** ${JSON.stringify(body).slice(0, 600)}`);
      return;
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.log(`${ts()} GAVE UP — still "${last}" after ${Math.round(MAX_MS / 1000)}s`);
})();
