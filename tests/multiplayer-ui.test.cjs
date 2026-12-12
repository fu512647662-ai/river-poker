const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../src/multiplayer.js'),F=require('../src/preflop.js');
const source=file=>fs.readFileSync(require.resolve(file),'utf8');
const config={players:6,stack:20,open:2.5,reraise:3,isolate:4,seed:20260913};
function result(seed=config.seed){return {version:2,model:'multiplayer-preflop-showdown',players:6,config:{...config,seed},iterations:60000,focusPasses:90000,elapsedMs:1000,accuracy:null,node:{position:'BTN',actor:3,path:'000',history:[],actions:[{type:'fold',label:'弃牌'},{type:'raise',to:2.5,label:'加注至 2.5 bb'},{type:'raise',to:20,label:'全下 20 bb'}],children:[null,'0001','0002'],samples:512,rows:F.classes.map(hand=>({hand,combos:F.combos(hand).length,frequencies:[.1,.6,.3],ev:[0,0,0],stderr:[0,.1,.1],ess:150,updates:200,averages:200,trained:true}))}};}
function ui(r){const db={events:[{id:'keep'}],autoMultiCharts:{6:{config:{...config},position:3,scene:'first',opponent:0,budget:'standard',hand:'JTs',result:r,path:'000'}}},workers=[];
  const context={RiverMultiplayer:M,RiverPreflop:F,document:{getElementById:()=>({textContent:'worker',innerHTML:''}),querySelector:()=>null},URL:{createObjectURL:()=>'',revokeObjectURL:()=>{}},Blob:class{},Worker:class{constructor(){workers.push(this);}postMessage(x){this.request=x;}terminate(){this.terminated=true;}}};context.window=context;vm.runInNewContext(source('../src/multi-chart-ui.js'),context);
  const api=context.RiverMultiChartUI.create({getData:()=>db,getPlayers:()=>6,setPlayers:()=>{},save:()=>{},render:()=>{},escape:x=>String(x),showDialog:()=>{}});return {api,db,workers};
}
test('old charts are withheld by default, while explicit raw view and comparison preserve practice records',()=>{
  const r=result();r.version=1;const {api,db}=ui(r),html=api.html();assert.match(html,/旧版结果需要重新计算/);assert.equal((html.match(/class="chart-cell[^\"]*multi-pending/g)||[]).length,169);assert.match(html,/灰色表示待验证，不表示弃牌/);
  api.handleInput({dataset:{multiSetting:'showRaw'},checked:true});assert.match(api.html(),/background:linear-gradient/);assert.match(api.html(),/var\(--chart-jam\)/);
  api.handleClick({dataset:{multi:'compare'}});assert.match(api.html(),/同时|相同位置与行动线/);assert.match(api.html(),/data-multi-hand="JTo"/);assert.deepEqual(db.events,[{id:'keep'}]);
});
test('stability masking distinguishes single previews from three independent repeats',()=>{
  const runs=[result(1),result(2),result(3)],r=runs[0];r.validation=M.compareRuns(runs.slice(0,1));let view=ui(r);assert.equal((view.api.html().match(/class="chart-cell[^\"]*multi-pending/g)||[]).length,169);
  r.validation=M.compareRuns(runs);view=ui(r);assert.equal((view.api.html().match(/class="chart-cell[^\"]*multi-pending/g)||[]).length,0);assert.match(view.api.html(),/169 \/ 169 格复算差异较小/);
});
test('cancel after a preview keeps it pending; changing budget retains the selected action path',()=>{
  const {api,db,workers}=ui(result());api.handleClick({dataset:{multi:'run'}});const preview=result();preview.validation=M.compareRuns([preview]);workers[0].onmessage({data:{type:'preview',result:preview}});api.handleClick({dataset:{multi:'cancel'}});
  assert(workers[0].terminated);assert.equal(db.autoMultiCharts[6].result,preview);assert.equal(preview.validation.counts.unverified,169);
  api.handleInput({dataset:{multiSetting:'budget'},value:'deep'});assert.equal(db.autoMultiCharts[6].path,'000');assert.equal(db.autoMultiCharts[6].result,preview);
});
test('worker creates three independent engines, previews safely, and continues the same three histories',()=>{
  const engines=[],messages=[];const context={performance,RiverMultiplayer:{compareRuns:M.compareRuns,create(c){const state={config:c,iterations:0,passes:0};engines.push(state);return {step(k){state.iterations+=k;},focus(path,k){state.passes+=k;return state.passes;},stateAt(){},scenePath(){return '000';},inspect(){return result(c.seed).node;},metadata(){return {...result(c.seed),node:undefined,config:c,iterations:state.iterations};}};}},self:{postMessage:m=>messages.push(m)}};
  vm.runInNewContext(source('../src/multiplayer-worker.js'),context);
  const request={config,position:3,scene:'first',budget:'standard'};context.self.onmessage({data:{...request,type:'solve'}});
  assert.equal(engines.length,3);assert.equal(new Set(engines.map(x=>x.config.seed)).size,3);assert.deepEqual(messages.filter(m=>m.type==='preview').map(m=>m.result.validation.independent),[1,2]);assert.equal(messages.at(-1).result.validation.independent,3);
  context.self.onmessage({data:{...request,type:'inspect',path:'000'}});assert.equal(engines.length,3);assert(engines.every(x=>x.passes===180000&&x.iterations===60000));assert.equal(messages.at(-1).type,'result');
});
