// TEMPORARY debug harness for report generation. Delete when done.
const { buildReport, getReport } = require('./backend/services/reports.js');

function t(name, ctx) {
  console.log('\n========== ' + name + ' ==========');
  try {
    const r = buildReport(ctx);
    const html = r.html || '';
    console.log('RESULT: OK  id=' + r.id + '  htmlLen=' + html.length);
    console.log('  "undefined" in html : ' + (html.match(/undefined/g) || []).length);
    console.log('  "NaN" in html       : ' + (html.match(/NaN/g) || []).length);
    console.log('  "[object Object]"   : ' + (html.match(/\[object Object\]/g) || []).length);
    console.log('  artifact retrievable: ' + !!getReport(r.id));
    console.log('  sections            : ' + (r.meta && r.meta.sections ? r.meta.sections.length : '?'));
    return r;
  } catch (e) {
    console.log('RESULT: *** FAILED ***');
    console.log('  error.name    = ' + e.name);
    console.log('  error.message = ' + e.message);
    console.log('  stack:');
    console.log(String(e.stack).split('\n').slice(0, 6).map(s => '    ' + s.trim()).join('\n'));
    return null;
  }
}

t('TEST A — empty context {}', {});
t('TEST B — minimal location only', { location: { display: 'Downtown Miami' } });
t('TEST C — location + stats', {
  location: { display: 'Downtown Miami', county: 'Miami-Dade', region: 'FL', latitude: 25.77, longitude: -80.19 },
  heatmap: { stats: { mean: 35, min: 30, max: 40 } },
  demo: true,
});
t('TEST D — with requestedWindow + hourly', {
  location: { display: 'Downtown Miami' },
  heatmap: { stats: { mean: 35, min: 30, max: 40 }, hourly: [{ hour: 8, value: 31 }, { hour: 12, value: 38 }, { hour: 16, value: 36 }] },
  environment: { current: { temperature: 33, humidity: 70, heatIndexC: 38, windSpeed: 8 } },
  alerts: [{ severity: 'Critical', type: 'Heat', location: 'Downtown', description: 'hot', recommendation: 'hydrate' }],
  assets: [{ name: 'Hospital', type: 'healthcare' }],
  recommendations: [{ priority: 'High', title: 'Shade', detail: 'add shade' }],
  requestedWindow: { start: 8, end: 16 },
  source: 'live',
});
