const engine=require('./backend/services/zoeEngine');
const zoe=require('./backend/services/zoe');
const ctx=zoe.shapeContext({location:{display:'Miami, Florida',lat:25.76,lon:-80.19}});
const cases=[
 ['Generate a report from 08:00 to 16:00.',{start:8,end:16,duration:9}],
 ['Generate a report from 8am to 4pm',{start:8,end:16,duration:9}],
 ['Generate a report from 14:00 to 18:00',{start:14,end:18,duration:5}],
 ['make me a report between 14 and 18',{start:14,end:18,duration:5}],
 ['export a report from 6 to 11',{start:6,end:11,duration:6}],
 ['Generate a report.',null],
 ['Generate a report from 16:00 to 08:00',{start:8,end:16,duration:9}],
];
let bad=0;
for(const [m,exp] of cases){
  const r=engine.answer(m,ctx);
  const ga=(r.actions||[]).find(a=>a.name==='generate_report');
  const got=ga&&ga.args&&ga.args.window?ga.args.window:null;
  const ok=r.intent==='report'&&!!ga&&JSON.stringify(got)===JSON.stringify(exp);
  if(!ok)bad++;
  console.log(`${ok?'PASS':'FAIL'}  ${JSON.stringify(m)}  intent=${r.intent} window=${JSON.stringify(got)}${ok?'':' expected='+JSON.stringify(exp)}`);
}
console.log(bad===0?'engine window parsing: ALL PASS':`engine window parsing: ${bad} FAIL`);
// regression: a real temperature question must still route to temperature
for(const m of ['how hot is it right now','what is the temperature','show me °F']){
  const r=engine.answer(m,ctx);
  console.log(`${r.intent==='temperature'?'PASS':'FAIL'}  regression ${JSON.stringify(m)} -> intent=${r.intent}`);
}
