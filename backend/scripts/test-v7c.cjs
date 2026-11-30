// Unit checks for V7C; no live services or credentials needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
const root = path.join(__dirname, '..', 'src', 'security');
class BadRequestException extends Error {}
function load(name) {
  const source = fs.readFileSync(path.join(root, name + '.ts'), 'utf8');
  const result = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true });
  assert.equal((result.diagnostics ?? []).filter(d=>d.category===ts.DiagnosticCategory.Error).length, 0);
  const mod = {exports:{}};
  vm.runInThisContext('(function(require,module,exports){'+result.outputText+'\n})')((n)=>n==='@nestjs/common'?{BadRequestException}:require(n),mod,mod.exports);
  return mod.exports;
}
const a = load('audio-validation'), c = load('callback-validation'), p = load('protection');
let count=0;
function test(name, fn){ fn(); count++; console.log('PASS '+name); }
test('valid/invalid secret',()=>{assert(p.secretMatches('abc','abc'));assert(!p.secretMatches('abc','abd'));assert(!p.secretMatches('', ''));assert(!p.secretMatches('abc', ['abc']));});
test('WAV signature',()=>{assert(a.matchesAudioHeader('.wav',Buffer.from('RIFF0000WAVE0000')));assert(!a.matchesAudioHeader('.wav',Buffer.from('RIFF0000AVI 0000')));});
test('MP3 signature',()=>{assert(a.matchesAudioHeader('.mp3',Buffer.from('ID3000000000000')));assert(!a.matchesAudioHeader('.mp3',Buffer.from('<html>not audio</html>')));});
test('format allowlist',()=>{assert.equal(a.audioExtension('voice.MP3'),'.mp3');assert.throws(()=>a.audioExtension('voice.html'));assert.throws(()=>a.audioExtension('voice.mp3.exe'));});
test('upload fields',()=>{assert.deepEqual(a.validateUploadFields({customerName:' Test ',flows:['summary','lead','lead']}),{customerName:'Test',phone:undefined,flows:['summary','lead']});assert.throws(()=>a.validateUploadFields({flows:[]}));assert.throws(()=>a.validateUploadFields({flows:['unknown']}));assert.throws(()=>a.validateUploadFields({phone:{}}));assert.throws(()=>a.validateUploadFields({customerName:'x'.repeat(201)}));});
const summary={transcript:'Xin chào',language:'vi',summary:'Test',sentiment:'neutral',keywords:['test'],action_items:[{task:'Gọi lại',owner:null,due_date:'2026-12-01'}]};
test('summary callback',()=>{assert.deepEqual(c.validateCallback('summary',summary),summary);assert.throws(()=>c.validateCallback('summary',{}));assert.throws(()=>c.validateCallback('summary',{...summary, action_items:[{task:'Test',owner:null,due_date:'2026-02-30'}]}));});
const lead={name:null,phone:null,interest:null,score:0,notes:'Không có lời thoại'};
test('lead callback',()=>{assert.deepEqual(c.validateCallback('lead',{...lead,extra:true}),lead);assert.throws(()=>c.validateCallback('lead',{...lead,score:101}));assert.throws(()=>c.validateCallback('lead',{...lead,score:'10'}));});
const complaint={is_complaint:false,title:'',category:'khac',priority:'low',escalate:false,description:'Không có khiếu nại'};
test('complaint callback',()=>{assert.deepEqual(c.validateCallback('complaint',complaint),complaint);assert.throws(()=>c.validateCallback('complaint',{...complaint,is_complaint:'false'}));});
const quality={score_total:0,criteria:[],forbidden_words_found:[],customer_sentiment:'neutral',summary:'Không có lời thoại'};
test('quality callback',()=>{assert.deepEqual(c.validateCallback('quality',quality),quality);assert.throws(()=>c.validateCallback('quality',{...quality,score_total:1}));});
test('failure callback',()=>{assert.equal(c.failureMessage({error:'AI_INVALID_JSON'}),'AI_INVALID_JSON');assert.throws(()=>c.failureMessage(null));assert.throws(()=>c.failureMessage({error:{}}));});
test('rate limit and reset',()=>{let time=100000,passed=0,blocked=0; const rate=p.createRateLimiter(()=>time);const req={method:'POST',path:'/calls',ip:'test',socket:{}};const res={setHeader(){},status(n){assert.equal(n,429);return this;},json(){blocked++;}};for(let i=0;i<21;i++)rate(req,res,()=>passed++);assert.equal(passed,20);assert.equal(blocked,1);time+=60001;rate(req,res,()=>passed++);assert.equal(passed,21);});
console.log(`${count} test groups passed`);
