const test=require("node:test"),assert=require("node:assert/strict");
const intent=require("./app/natural-intent"), {Listener}=require("./app/wake");
const now=new Date(2026,0,3,1,0);
for(const [phrase,hour,min,day] of [
  ["kal subah saat baje",7,0,4],["सुबह सात बजे",7,0,3],
  ["शाम ६ बजे",18,0,3],["raat 10 baje",22,0,3],
  ["saadhe saat",7,30,3],["paune aath",7,45,3],["15 minute baad",1,15,3],
  ["tomorrow morning at seven",7,0,4]
])test(phrase,()=>{const at=intent.alarmTime(phrase,now); assert.deepEqual([at.getHours(),at.getMinutes(),at.getDate()],[hour,min,day]);});
test("misheard YouTube cannot execute without a clear follow-up",()=>{
 const raw="hey lex open you door";
 assert.match(intent.hearingCheck(raw,"alex"),/Say open YouTube/);
 assert.equal(new Listener().hear(raw),undefined);
 for(const negative of ["hey lex","open you door","hey alex do not open youtube","hey alex open my door","hey alex open youtube"]){
   assert.equal(intent.hearingCheck(negative,"alex"),undefined);
 }
 assert.equal(intent.hearingCheck(raw,"ani"),undefined);
});
test("15 seconds only",()=>{const l=new Listener();l.hear("hey alex",500);assert.equal(l.until,15500);assert.equal(l.hear("open notepad",15501),undefined)});
test("song clarification",()=>assert.equal(intent.speechText("गाना लगा दे"),"gaana laga de"));
test("don't perform negated commands",()=>assert.equal(intent.route("notepad mat kholo"),undefined));
test("alarm survives restart and cancellation",t=>{
 const fs=require("node:fs"),p=require("node:path"),store=require("./app/alarm-store");
 const dir=fs.mkdtempSync(p.join(require("node:os").tmpdir(),"alarm-"));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=p.join(dir,"alarms.json");
 const a=store(file,assert.fail),saved=a.add(new Date(Date.now()+60000));a.close();
 const b=store(file,assert.fail);assert.deepEqual(b.list(),[saved]);assert.ok(b.remove(saved.id));b.close();
 const c=store(file,assert.fail);assert.equal(c.list().length,0);c.close();
});