'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
assert.equal(process.env.GITHUB_REPOSITORY,'Bibiabdulkareem/pawapp-concierge-crm-test');
assert.equal(process.env.GITHUB_REF_NAME,'test/release-preparation-20261224');
const out=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP,'pawapp-release-')),files=[];
function add(name,bytes){const p=path.join(out,name);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,bytes,{flag:'wx'});files.push({path:name,sha256:crypto.createHash('sha256').update(bytes).digest('hex')})}
const assembly=require('./crm-live-assembly.cjs').build();
assert.equal(Object.keys(assembly).length,10);
for(const [name,source] of Object.entries(assembly))add('live/'+name,source);
const stages=[['01-public-content.sql','website-public-content-v1'],['02a-role-auth.sql','website-role-auth-v1'],['02b-editor-workspace.sql','website-editor-workspace-v1'],['03-website-intake.sql','website-intake-v1'],['04-website-finance.sql','website-finance-v1'],['02c-backup-auth.sql','backup-auth-v1']];
for(const [name] of stages)add('database/'+name,fs.readFileSync(path.join(__dirname,name)));
for(const [name,list] of [['website-live-intake',['index.ts']],['dr-paw-live',['index.ts','provider.mjs','route.mjs']]])for(const f of list)add('edge/'+name+'/'+f,fs.readFileSync(path.join(__dirname,name,f)));
fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({status:'review-only-not-deployed',sourceCommit:process.env.GITHUB_SHA,liveBaselineTree:'c97a517501f8ce5d86ad92c2a19c2c34d6a729c7',websiteCommit:'237acf0f3f2734ed62aeb49338123531f10cef75',migrationOrder:stages,files,excluded:['TEST records/credentials','Pet ID historical API activation','campaign QA-only report','DNS change'],gates:['exact LIVE authorization','verified recovery','approved initial public content','hosted integration tests','production config','remove TEST banner from actual LIVE build']},null,2));
fs.appendFileSync(process.env.GITHUB_OUTPUT,'directory='+out+'\n');
console.log('Packaged '+files.length+' review files; no deployment or database access.');
