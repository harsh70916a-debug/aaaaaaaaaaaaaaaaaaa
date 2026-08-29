// Temporary live FortyGuard probe. Logs job creation + every poll tick. Delete after use.
// Never prints credential material.
const geo = require('./backend/services/geo');
const fg = require('./backend/services/fortyguard');

const t0 = Date.now();
const ts = () => `+${((Date.now() - t0) / 1000).toFixed(1)}s`;

(async () => {
  const place = geo.placeById('miami-downtown');
  const polygon = geo.buildAoi(place, { maxSideKm: 9 });
  console.log(`${ts()} SUBMIT /v1/heatmap  place=${place.display}  analytic_type=tcm  granularity=100  filter_type=3`);

  let ticks = 0;
  try {
    const raw = await fg.createHeatmap({
      polygon,
      analyticType: 'tcm',
      filterType: 3,
      granularity: 100,
      threshold: 30,
      direction: 'above',
      options: {
        pollIntervalMs: 3000,
        timeoutMs: 240000,
        onTick: (status, data) => {
          ticks++;
          const keys = data && typeof data === 'object' ? Object.keys(data).join(',') : String(data);
          console.log(`${ts()} TICK #${ticks} status="${status}" dataKeys=[${keys}]` +
            (data && data.message ? ` message="${data.message}"` : ''));
        },
      },
    });
    console.log(`${ts()} RESOLVED status=${raw.status} activityId=${raw.activityId}`);
    const r = raw.result || {};
    console.log(`${ts()} RESULT keys=[${Object.keys(r).join(',')}]`);
    console.log(`${ts()} RESULT sample=${JSON.stringify(r).slice(0, 1200)}`);
  } catch (err) {
    console.log(`${ts()} THREW name=${err.name} statusCode=${err.statusCode} message="${err.message}"`);
    if (err.details) console.log(`${ts()} DETAILS=${JSON.stringify(err.details).slice(0, 800)}`);
  }
})();
