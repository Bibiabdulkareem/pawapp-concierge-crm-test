import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
let pass=0,fail=0;
async function test(name,fn){try{await fn();pass++;console.log('PASS '+name)}catch(e){fail++;console.error('FAIL '+name+': '+e.message)}}
for(const file of ['app.js','live/app.js']){
  const src=read(file);
  const helpers=src.match(/    function normalizePetType\(v\)\{[\s\S]*?\n    function smartExistingFor/)[0].replace(/\n    function smartExistingFor$/,'');
  const guard=src.match(/    const smartOriginalNewCaseSave=window\.saveCase;[\s\S]*?\n    \};/)[0];
  const adminGuard=src.match(/    const showPageBeforeAdmin=window\.showPage;[\s\S]*?\n    \};/)[0];
  const existing={id:101,client_name:'Fixture owner',client_phone:'0096500000001',provider_id:'p1',service_name:'Fixture service',service_date:'2026-12-16',pet_type:'cat',workflow_status:'new_request'};
  const link={case_id:101,pet_id:'pet1'},pet={id:'pet1',pet_name:'Mimi'};
  async function scenario({fields={},rows=[existing],links=[link],pets=[pet],answers=[],failTable='',loaded=[],twice=false}={}){
    const values={cClient:'Fixture owner',cPhone:'00000001',cProvider:'p1',cService:'Fixture service',cPetType:'cat',cBreed:'',pawPetBookingName:'Mimi',pawPetBookingSelect:'pet1',cDate:'2026-12-16',smartSaveCaseBtn:'',...fields};
    const nodes=Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value,disabled:false}]));
    let saves=0;const alerts=[],prompts=[],queries=[];
    const db={cases:loaded};
    const window={saveCase:async()=>{saves++},PAWAPP_AUTH:{client:{from(table){
      queries.push(table);
      const result=()=>({data:table==='test_cases'?rows:table==='test_pet_case_links'?links:pets,error:table===failTable?Error('synthetic read failure'):null});
      const q={select(){return q},like(col,pattern){queries.push(pattern);return q},order(){return q},limit(){return Promise.resolve(result())},in(){return Promise.resolve(result())}};
      return q;
    }}}};
    const ctx={window,db,document:{getElementById:id=>nodes[id]},alert:m=>alerts.push(m),confirm:m=>{prompts.push(m);return answers.length?answers.shift():false},console:{error(){}},Date};
    vm.runInNewContext(helpers+'\n'+guard,ctx);
    if(twice){await Promise.all([window.saveCase(),window.saveCase()])}else await window.saveCase();
    assert.equal(nodes.smartSaveCaseBtn.disabled,false,'save button remains disabled');
    return {saves,alerts,prompts,queries,nodes};
  }
  await test(file+' exact duplicate blocked',async()=>assert.equal((await scenario()).saves,0));
  await test(file+' same selected pet ID remains duplicate even if name edited',async()=>assert.equal((await scenario({fields:{pawPetBookingName:'Renamed Mimi'}})).saves,0));
  await test(file+' distinct selected pet ID allowed',async()=>assert.equal((await scenario({fields:{pawPetBookingSelect:'pet2',pawPetBookingName:'Mimi'}})).saves,1));
  await test(file+' another service allowed',async()=>assert.equal((await scenario({fields:{cService:'Other service'}})).saves,1));
  await test(file+' different provider allowed',async()=>assert.equal((await scenario({fields:{cProvider:'p2'}})).saves,1));
  await test(file+' cancelled prior case not counted',async()=>assert.equal((await scenario({rows:[{...existing,workflow_status:'cancelled'}]})).saves,1));
  await test(file+' near date declined',async()=>assert.equal((await scenario({fields:{cDate:'2026-12-17'},answers:[false]})).saves,0));
  await test(file+' near date accepted',async()=>assert.equal((await scenario({fields:{cDate:'2026-12-17'},answers:[true]})).saves,1));
  await test(file+' previously registered name reused',async()=>{const r=await scenario({fields:{cClient:'Alternate name',cService:'Other service'},answers:[true]});assert.equal(r.saves,1);assert.equal(r.nodes.cClient.value,'Fixture owner')});
  await test(file+' Arabic digit phone normalized for lookup',async()=>{const r=await scenario({fields:{cPhone:'٠٠٠٠٠٠٠١'}});assert.ok(r.queries.includes('%00000001'),'normalized lookup missing');assert.equal(r.saves,0)});
  await test(file+' Persian digit phone normalized and passed to save',async()=>{const r=await scenario({fields:{cPhone:'۰۰۰۰۰۰۰۱',cService:'Other service'}});assert.equal(r.saves,1);assert.ok(r.queries.includes('%00000001'));assert.equal(r.nodes.cPhone.value,'00000001')});
  await test(file+' Latin international prefix normalized',async()=>{const r=await scenario({fields:{cPhone:'+965 0000 0001'}});assert.ok(r.queries.includes('%00000001'));assert.equal(r.saves,0)});
  await test(file+' failed read prevents save',async()=>assert.equal((await scenario({failTable:'test_cases'})).saves,0));
  await test(file+' failed link read prevents save',async()=>assert.equal((await scenario({failTable:'test_pet_case_links'})).saves,0));
  await test(file+' concurrent duplicate submission calls original once',async()=>assert.equal((await scenario({rows:[],twice:true})).saves,1));
  await test(file+' known exact duplicate cannot be bypassed by newer unidentified case',async()=>{const r=await scenario({fields:{pawPetBookingSelect:''},rows:[{...existing,id:102},existing],answers:[true,true]});assert.equal(r.saves,0)});
  await test(file+' operations direct admin route blocked',async()=>{let pages=[],notes=[];const window={showPage:id=>pages.push(id),pawIsAdmin:()=>false,renderAdminAccess(){throw Error('unauthorized render')}};vm.runInNewContext(adminGuard,{window,toast:m=>notes.push(m)});await window.showPage('admin');assert.equal(pages.length,0);assert.equal(notes.length,1);await window.showPage('cases');assert.deepEqual(pages,['cases'])});
  await test(file+' admin direct admin route allowed',async()=>{let pages=[],rendered=0;const window={showPage:id=>pages.push(id),pawIsAdmin:()=>true,renderAdminAccess(){rendered++}};vm.runInNewContext(adminGuard,{window,toast(){throw Error('unexpected denial')}});await window.showPage('admin');assert.deepEqual(pages,['admin']);assert.equal(rendered,1)});
}
console.log('BOOKING/ROUTE: '+pass+' passed, '+fail+' failed');
process.exitCode=fail?1:0;
