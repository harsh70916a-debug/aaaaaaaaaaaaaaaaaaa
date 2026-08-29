// Temporary runtime verification harness for the report pipeline. Delete after use.
const http = require('http');
const fs = require('fs');

function req(method, path, body, hdrs) {
  return new Promise((res, rej) => {
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const h = Object.assign(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}, hdrs || {});
    const r = http.request({ host: '127.0.0.1', port: 3000, method, path, headers: h }, (rs) => {
      let b = '';
      rs.setEncoding('utf8');
      rs.on('data', (c) => { b += c; });
      rs.on('end', () => res({ status: rs.statusCode, type: rs.headers['content-type'] || '', body: b }));
    });
    r.on('error', rej);
    if (data) r.write(data);
    r.end();
  });
}

let fails = 0;
const P = (n, ok, extra) => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${extra ? '\n        ' + extra : ''}`);
};

(async () => {
  // ---------- 5. all live/context data collected first ----------
  let r = await req('GET', '/api/context');
  const ctx = JSON.parse(r.body);
  const eh = ctx.environment && ctx.environment.hourly;
  P('5   context collected before build',
    r.status === 200 && !!ctx.location && !!ctx.heatmap && !!ctx.environment && Array.isArray(ctx.assets),
    `bytes=${r.body.length} location=${ctx.location.display} assets=${ctx.assets.length} alerts=${ctx.alerts.length} recs=${ctx.recommendations.length}\n        environment.hourly shape=${Array.isArray(eh) ? 'array' : 'object of arrays: ' + Object.keys(eh || {}).join(',')}`);

  async function gen(win) {
    const c = JSON.parse(JSON.stringify(ctx));
    if (win) c.requestedWindow = win;
    const rr = await req('POST', '/api/reports/generate', { context: c });
    let jj = null;
    try { jj = JSON.parse(rr.body); } catch { /* non-json */ }
    return { status: rr.status, raw: rr.body, j: jj };
  }
  const A = await gen({ start: 0, end: 23 });
  const B = await gen({ start: 8, end: 16 });
  const C = await gen({ start: 14, end: 18 });

  // ---------- 12. artifact generated ----------
  P('12  report artifact generated (3 windows)',
    [A, B, C].every((x) => x.status === 200 && x.j && x.j.id && x.j.meta && x.j.html && x.j.html.length > 5000),
    [A, B, C].map((x, i) => `win${i}: status=${x.status} id=${x.j && x.j.id} htmlLen=${x.j && x.j.html.length}`).join('\n        '));
  if (A.status !== 200) { console.log(A.raw.slice(0, 600)); process.exit(1); }

  // ---------- 9. window actually changes calculations ----------
  const ds = (x) => x.j.meta.datasetSummary;
  const rects = (x) => (x.j.html.match(/<rect/g) || []).length;
  const svgs = (x) => (x.j.html.match(/<svg/g) || []).length;
  P('9   selected window changes calculations + charts',
    ds(A).sampleCount === 24 && ds(B).sampleCount === 9 && ds(C).sampleCount === 5
    && ds(A).window !== ds(B).window && ds(B).window !== ds(C).window
    && rects(A) !== rects(B) && rects(B) !== rects(C) && A.j.html !== B.j.html,
    `A ${ds(A).window} n=${ds(A).sampleCount} rects=${rects(A)} | B ${ds(B).window} n=${ds(B).sampleCount} rects=${rects(B)} | C ${ds(C).window} n=${ds(C).sampleCount} rects=${rects(C)}`);

  // ---------- 10. charts + sections contain real calculated data ----------
  const nums = (h) => (h.match(/>\s*-?\d+\.?\d*\s*(°F|°C|%)/g) || []).length;
  P('10  charts and sections hold real calculated values',
    svgs(A) === 4 && svgs(B) === 4 && svgs(C) === 4 && rects(A) > 0 && nums(A.j.html) > 20,
    `svg=${svgs(A)}/${svgs(B)}/${svgs(C)}  bars=${rects(A)}  unit-tagged numbers=${nums(A.j.html)}`);

  // ---------- 6/7/11. missing detected, shown Unavailable, nothing fabricated ----------
  const bad = () => ['undefined', 'NaN', '[object Object]'].filter((x) => A.j.html.includes(x));
  const un = (A.j.html.match(/Unavailable|Insufficient data/g) || []).length;
  P('6/7 missing values detected and labelled, not fabricated',
    bad().length === 0,
    `placeholders="Unavailable|Insufficient data" x${un}  datasetSummary={available:${ds(A).available},derived:${ds(A).derived},unavailable:${ds(A).unavailable}}  forbidden tokens=[${bad().join(',')}]`);

  const bare = await req('POST', '/api/reports/generate', { context: { location: { display: 'Nowhere, FL' } } });
  const bj = JSON.parse(bare.body);
  const bun = (bj.html.match(/Unavailable|Insufficient data/g) || []).length;
  const bnum = bj.html.match(/\d+\.\d°[FC]/g) || [];
  P('11  data-less context invents nothing',
    bare.status === 200 && bun > 0 && bnum.length === 0,
    `status=${bare.status} placeholders=${bun} fabricated temperature readings=${bnum.length}${bnum.length ? ' -> ' + bnum.slice(0, 5).join(',') : ''}`);

  // ---------- 8. unit correctness ----------
  const envr = await req('GET', '/api/environment');
  const cur = (JSON.parse(envr.body).current) || {};
  const mMean = /Mean[^0-9\-]{0,40}(-?\d+\.\d)°F/.exec(B.j.html);
  const mRange = /Range[^0-9\-]{0,40}(-?\d+\.\d)°F/.exec(B.j.html);
  const hrs = ctx.environment.hourly.temperature.slice(8, 17);
  const meanC = hrs.reduce((a, b) => a + b, 0) / hrs.length;
  const expMeanF = meanC * 9 / 5 + 32;
  const expRangeF = (Math.max(...hrs) - Math.min(...hrs)) * 9 / 5; // delta: ratio only, NO +32
  const gotMean = mMean ? Number(mMean[1]) : null;
  const gotRange = mRange ? Number(mRange[1]) : null;
  P('8a  absolute temperature uses C->F with +32 offset',
    gotMean != null && Math.abs(gotMean - expMeanF) < 0.25,
    `report mean=${gotMean}°F  independently derived=${expMeanF.toFixed(1)}°F (from °C mean ${meanC.toFixed(2)})`);
  P('8b  delta/range converted by ratio only, NOT as an absolute temp',
    gotRange != null && Math.abs(gotRange - expRangeF) < 0.25 && Math.abs(gotRange - (expRangeF + 32)) > 1,
    `report range=${gotRange}°F  correct=${expRangeF.toFixed(1)}°F  wrong-if-+32-applied=${(expRangeF + 32).toFixed(1)}°F`);
  P('8c  humidity / heat index / wet bulb read from their own fields',
    /\d{1,3}%/.test(B.j.html) && /Heat Index/i.test(B.j.html) && /Wet Bulb/i.test(B.j.html),
    `context current fields: temperatureC=${cur.temperatureC != null} heatIndexC=${cur.heatIndexC != null} humidity=${cur.humidity != null} wetBulbC=${cur.wetBulbC != null}`);
  const hotHours = ctx.environment.hourly.temperature.filter((c) => (c * 9 / 5 + 32) >= 90).length;
  const mAbove = /(\d+)\s*(?:h|hours?)[^<]{0,40}(?:above|>=?)\s*90/i.exec(A.j.html) || /above 90[^0-9]{0,40}(\d+)/i.exec(A.j.html);
  P('8d  90°F threshold compares °F to °F',
    mAbove ? Number(mAbove[1]) === hotHours : null,
    `report states ${mAbove ? mAbove[1] + ' h' : '(threshold line not found - inconclusive)'}; independently ${hotHours} of 24 hours are >= 90°F`);

  // ---------- 14. artifact retrievable / openable ----------
  const g = await req('GET', `/api/reports/${B.j.id}`, null, { Accept: 'text/html' });
  P('14  generated report opens from its library URL',
    g.status === 200 && /text\/html/.test(g.type) && g.body === B.j.html,
    `GET /api/reports/${B.j.id} -> ${g.status} ${g.type} len=${g.body.length} byte-identical-to-generated=${g.body === B.j.html}`);
  const g404 = await req('GET', '/api/reports/no-such-id', null, { Accept: 'text/html' });
  P('14b unknown id 404s instead of faking a report', g404.status === 404, `status=${g404.status}`);

  // ---------- dev diagnostics envelope ----------
  const bad1 = await req('POST', '/api/reports/generate', {});
  const b1 = JSON.parse(bad1.body);
  P('    failure names its stage (dev diagnostics)',
    bad1.status === 400 && b1.ok === false && !!b1.error.stage && !!b1.error.requestId,
    `status=${bad1.status} code=${b1.error.code} stage=${b1.error.stage} requestId=${b1.error.requestId}`);

  // ---------- 15/16. Zoe uses the SAME pipeline + passes the window ----------
  async function zoe(msg) {
    const rr = await req('POST', '/api/zoe', { message: msg, context: ctx });
    let jj = null;
    try { jj = JSON.parse(rr.body); } catch { /* non-json */ }
    return { status: rr.status, j: jj, ga: ((jj && jj.actions) || []).find((a) => a.name === 'generate_report') };
  }
  const z1 = await zoe('Generate a report from 08:00 to 16:00.');
  const w1 = z1.ga && z1.ga.args && z1.ga.args.window;
  P('15/16 Zoe -> generate_report with window {8,16,9}',
    z1.status === 200 && !!w1 && w1.start === 8 && w1.end === 16 && w1.duration === 9,
    `mode=${z1.j.mode} actions=[${(z1.j.actions || []).map((a) => a.name).join(',')}] window=${JSON.stringify(w1)}\n        message="${String(z1.j.message || '').slice(0, 120)}"`);
  const z2 = await zoe('Generate a report.');
  P('16b Zoe without a window emits none (screen selection stays in control)',
    !!z2.ga && !(z2.ga.args && z2.ga.args.window),
    `mode=${z2.j.mode} args=${JSON.stringify(z2.ga && z2.ga.args)}`);
  if (w1) {
    const viaZoe = await gen(w1);
    P('15b Zoe window through the SAME endpoint == direct call',
      viaZoe.status === 200 && viaZoe.j.meta.datasetSummary.window === B.j.meta.datasetSummary.window && viaZoe.j.meta.datasetSummary.sampleCount === 9,
      `zoe-window: ${viaZoe.j.meta.datasetSummary.window} n=${viaZoe.j.meta.datasetSummary.sampleCount}  |  direct: ${B.j.meta.datasetSummary.window} n=${B.j.meta.datasetSummary.sampleCount}`);
  }
  const clientGen = fs.readFileSync('public/app/api.js', 'utf8').match(/reports\/generate/g) || [];
  const serverGen = fs.readFileSync('backend/api.js', 'utf8').match(/reports\/generate/g) || [];
  const buildFns = fs.readFileSync('backend/services/reports.js', 'utf8').match(/function buildReport/g) || [];
  P('15c exactly one report implementation (no duplicate)',
    clientGen.length === 1 && serverGen.length === 1 && buildFns.length === 1,
    `client fetch sites=${clientGen.length} server route refs=${serverGen.length} buildReport definitions=${buildFns.length}`);

  // ---------- 17. untouched production systems still answer ----------
  const eps = ['/api/health', '/api/status/fortyguard', '/api/geo/places', '/api/context/grid',
    '/api/context/layer?layer=temperature', '/api/environment',
    '/api/routes?fromId=miami-downtown&toId=miami-beach&mode=driving', '/api/geo/search?q=miami'];
  const out = [];
  let any5xx = false;
  for (const p of eps) {
    const rr = await req('GET', p);
    out.push(`${p.split('?')[0]}=${rr.status}`);
    if (rr.status >= 500) any5xx = true;
  }
  P('17  untouched subsystems still respond (no 5xx)', !any5xx, out.join('  '));

  // ---------- security ----------
  const secrets = [];
  for (const f of ['heatapi.txt', 'gemini.txt']) {
    try { const v = fs.readFileSync(f, 'utf8').trim(); if (v.length >= 12) secrets.push([f, v]); } catch { /* absent */ }
  }
  const surfaces = [A.j.html, B.j.html, JSON.stringify(A.j.meta), (await req('GET', '/api/health')).body, z1.j.message || ''];
  const leaks = [];
  for (const [n, v] of secrets) for (const s of surfaces) if (String(s).includes(v)) leaks.push(n);
  P('    no credential material in any report, meta, health or Zoe reply',
    leaks.length === 0,
    secrets.length ? `compared against ${secrets.length} on-disk credential file(s): ${leaks.length ? 'LEAKED ' + leaks.join(',') : 'clean'}` : 'no credential files present');

  console.log(`\n${fails === 0 ? 'ALL RUNTIME CHECKS PASS' : fails + ' RUNTIME CHECK(S) FAILED'}`);
})().catch((e) => { console.log('HARNESS ERROR', e.stack); process.exit(1); });
