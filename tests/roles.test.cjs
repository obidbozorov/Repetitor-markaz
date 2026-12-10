const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../server.cjs');
const { skip, testDatabase, dropTestDatabase } = require('./db.cjs');
const initialState = require('../initial-data.js');
const { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const names = { admin:'Aziza Karimova', teacher:'Sardor Qodirov', student:'Malika Karimova', parent:'Dilnoza Karimova' };

async function app(t, role='admin', state, legacy) {
  const database=testDatabase();
  const {server,store}=createApp(database);
  await store.write(state || initialState({},new Date('2026-11-30T07:00:00Z')));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const username={admin:'admin',teacher:'ustoz',student:'oquvchi',parent:'otaona'}[role];
  const response=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password:username+'123'})});
  const cookie=response.headers.get('set-cookie').split(';')[0];
  const dom = new JSDOM(html, { url:base+'/', runScripts:'outside-only' });
  t.after(async () => {dom.window.close();await new Promise(resolve=>server.close(resolve));await dropTestDatabase(database);});
  const w = dom.window, d = w.document, pending=new Set();
  let saved=!!state;
  w.fetch=(url,options={})=>{
    const request=(async()=>{
      const response=await fetch(base+url,{...options,headers:{...options.headers,Cookie:cookie}});
      const data=await response.json();
      if(response.ok && ['PUT','POST'].includes(options.method))saved=true;
      return {ok:response.ok,status:response.status,json:async()=>data};
    })();
    pending.add(request);request.then(()=>pending.delete(request),()=>pending.delete(request));return request;
  };
  async function settle(){await Promise.all([...pending]);await new Promise(resolve=>setImmediate(resolve));}
  w.initialState=values=>initialState(values,new Date('2026-11-30T07:00:00Z'));
  w.structuredClone = structuredClone;
  w.Date = class extends Date { constructor(...args) { super(...(args.length ? args : ['2026-11-30T07:00:00Z'])); } };
  w.confirm = () => true;
  w.HTMLDialogElement.prototype.showModal = function () { this.open=true; };
  w.HTMLDialogElement.prototype.close = function () { this.open=false; };
  if(legacy) for(const [k,v] of Object.entries(legacy)) w.localStorage.setItem(k, JSON.stringify(v));
  w.eval(script);await w.appReady;
  const $ = selector => { const el=d.querySelector(selector); assert.ok(el, selector); return el; };
  return {
    w,d,$,async click(selector){$(selector).click();await settle();},
    change(selector,value) { const el=$(selector); if(el.type==='checkbox')el.checked=value;else el.value=value;el.dispatchEvent(new w.Event('change',{bubbles:true})); },
    async submit(values) { for(const [key,value] of Object.entries(values)) $(`[name="${key}"]`).value=value;$('#editForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await settle(); },
    state:async()=>saved?store.read():null,
    text:selector=>$(selector).textContent
  };
}

test('administrator creates groups, assigns students, enforces capacity and escapes text', { skip }, async t => {
  const a=await app(t);
  await a.click('#addGroupBtn');
  await a.submit({name:'Sinov <b>guruhi</b>',teacher:names.teacher,capacity:1,fee:500000,days:'Sesh,Pay',start:'10:00',room:'301'});
  const group=(await a.state()).groups.at(-1);
  assert.equal(group.capacity,1);assert.equal(a.$('#groupGrid').querySelector('b'),null);
  await a.click('[data-assign="student-0"]');await a.submit({groupId:group.id});
  assert.equal((await a.state()).students[0].groupId,group.id);
  await a.click('[data-assign="student-1"]');await a.submit({groupId:group.id});
  assert.match(a.text('#dialogError'),/to‘la/);
  assert.equal((await a.state()).students[1].groupId,'group-1');
  await a.click('#cancelEdit');await a.click('#addStudentBtn');
  await a.submit({name:'Yangi O‘quvchi',phone:'+998 90 000 00 00',parent:'',groupId:'group-1',dueDate:'2026-12-10'});
  assert.equal((await a.state()).students.at(-1).name,'Yangi O‘quvchi');
  const reloaded=await app(t,'admin',(await a.state()));assert.match(reloaded.text('#allStudents'),/Yangi O‘quvchi/);
});

test('teacher writes attendance per lesson, grades and homework; family sees only its records', { skip }, async t => {
  const admin=await app(t);await admin.click('[data-assign="student-0"]');await admin.submit({groupId:'group-1'});
  const teacher=await app(t,'teacher',(await admin.state()));
  assert.equal(teacher.$('#lessonGroup').options.length,1);
  assert.doesNotMatch(teacher.text('#allStudents'),/Akmal|Nodira/);
  await teacher.click('[data-page="attendance"]');await teacher.click('#saveAttendance');
  assert.match(teacher.text('#toast'),/Har bir/);
  await teacher.click('[data-student="student-0"] [data-status="present"]');
  await teacher.click('[data-student="student-1"] [data-status="absent"]');await teacher.click('#saveAttendance');
  assert.equal((await teacher.state()).attendance.length,2);
  teacher.change('#lessonTime','17:00');await teacher.click('[data-student="student-0"] [data-status="absent"]');await teacher.click('[data-student="student-1"] [data-status="present"]');await teacher.click('#saveAttendance');
  assert.equal((await teacher.state()).attendance.length,4);
  teacher.change('#lessonTime','16:00');assert.ok(teacher.$('[data-student="student-0"] [data-status="present"]').classList.contains('selected'));
  await teacher.click('#addGradeBtn');await teacher.submit({studentId:'student-0',date:'2026-11-30',time:'16:00',value:'5',note:'Algebra'});
  await teacher.click('#addGradeBtn');await teacher.submit({studentId:'student-0',date:'2026-11-30',time:'16:00',value:'4',note:'Algebra'});
  assert.equal((await teacher.state()).grades.length,1);assert.equal((await teacher.state()).grades[0].value,4);
  await teacher.click('#addHomeworkBtn');await teacher.submit({groupId:'group-1',text:'10 ta misol\nYechimini yozing.',dueDate:'2026-12-01'});
  assert.equal((await teacher.state()).homework.length,1);
  for(const role of ['student','parent']) {
    const family=await app(t,role,(await teacher.state()));
    assert.match(family.text('#gradesTable'),/Algebra/);assert.doesNotMatch(family.text('#attendanceHistory'),/Sardor Aliyev/);
    assert.match(family.text('#homeworkTable'),/10 ta misol/);assert.doesNotMatch(family.text('#scheduleTable'),/Ingliz|Rus tili/);
    assert.equal(family.$('#attendanceTable').querySelector('button'),null);
    assert.ok(family.$('#addGradeBtn').classList.contains('hidden'));
  }
});

test('partial payments, debt filtering, overpayment and persistence', { skip }, async t => {
  const a=await app(t);await a.click('#addPaymentBtn');
  await a.submit({studentId:'student-1',month:'2026-11',amount:100000,date:'2026-11-30',note:''});
  assert.equal((await a.state()).payments.at(-1).amount,100000);
  const row=[...a.d.querySelectorAll('#paymentsTable tr')].find(r=>r.textContent.includes('Sardor'));
  assert.match(row.textContent.replace(/\s/g,''),/350000/);
  a.change('#debtOnly',true);assert.doesNotMatch(a.text('#paymentsTable'),/Malika|Akmal/);
  await a.click('#addPaymentBtn');await a.submit({studentId:'student-1',month:'2026-11',amount:350001,date:'2026-11-30',note:''});
  assert.match(a.text('#dialogError'),/Qolgan to‘lov/);assert.equal((await a.state()).payments.length,3);
  await a.submit({amount:350000});assert.equal((await a.state()).payments.length,4);assert.doesNotMatch(a.text('#paymentsTable'),/Sardor/);
  const reloaded=await app(t,'admin',(await a.state()));assert.match(reloaded.text('#paymentHistory'),/Sardor/);
  const parent=await app(t,'parent',(await a.state()));assert.match(parent.text('#paymentsTable'),/Malika/);assert.doesNotMatch(parent.text('#paymentsTable'),/Sardor|Nodira|Akmal/);
  a.change('#paymentMonth','2026-12');assert.equal(a.$('#paymentHistory').querySelectorAll('tr').length,1);assert.match(a.text('#paymentHistory'),/topilmadi/);
});

test('hidden actions and forbidden navigation cannot mutate records for read-only roles', { skip }, async t => {
  for(const role of ['student','parent','teacher']) {
    const a=await app(t,role);
    for(const id of ['addStudentBtn','addGroupBtn','addPaymentBtn'])await a.click('#'+id);
    assert.equal(a.$('#editDialog').open,false);assert.equal((await a.state()),null);
    if(role!=='teacher') {
      await a.click('#addGradeBtn');await a.click('#addHomeworkBtn');await a.click('#saveAttendance');
      assert.equal((await a.state()),null);assert.equal(a.$('#editDialog').open,false);
    }
    await a.click('[data-page="students"]');
    if(role!=='teacher')assert.ok(a.$('#studentsPage').classList.contains('hidden'));
    if(role!=='parent') {await a.click('[data-page="payments"]');assert.ok(a.$('#paymentsPage').classList.contains('hidden'));assert.equal(a.text('#paymentsTable'),'');}
  }
});

test('server failure does not claim success or change visible data', { skip }, async t => {
  const a=await app(t);await a.click('#addGroupBtn');
  a.w.fetch=async()=>{throw new Error('Server unavailable');};
  await a.submit({name:'Unsaved group',teacher:names.teacher,capacity:20,fee:450000,days:'Du,Chor,Jum',start:'10:00',room:'302'});
  assert.match(a.text('#toast'),/Saqlanmadi/);assert.doesNotMatch(a.text('#groupGrid'),/Unsaved/);assert.equal(a.$('#editDialog').open,true);
});

test('blank text, invalid grades and future attendance are rejected', { skip }, async t => {
  const a=await app(t,'teacher');await a.click('#addGradeBtn');
  await a.submit({studentId:'student-1',date:'2026-11-30',time:'16:00',value:6,note:'Algebra'});assert.equal((await a.state()),null);
  await a.submit({value:4,note:'  '});assert.match(a.text('#dialogError'),/bo‘sh/);assert.equal((await a.state()),null);
  await a.click('#cancelEdit');a.change('#lessonDate','2026-12-01');await a.click('[data-status="present"]');await a.click('#saveAttendance');
  assert.match(a.text('#toast'),/to‘g‘ri/);assert.equal((await a.state()),null);
});

test('unsaved attendance is protected when navigating away', { skip }, async t => {
  const a=await app(t,'teacher');await a.click('[data-page="attendance"]');await a.click('[data-status="present"]');
  a.w.confirm=()=>false;await a.click('[data-page="grades"]');assert.ok(!a.$('#attendancePage').classList.contains('hidden'));
  a.w.confirm=()=>true;await a.click('[data-page="grades"]');assert.ok(!a.$('#gradesPage').classList.contains('hidden'));
  await a.click('[data-page="attendance"]');assert.equal(a.$('#attendanceTable').querySelector('.selected'),null);
});

test('legacy records are retained and migrated on the first write', { skip }, async t => {
  const legacy={repetitorStudents:[{name:'Old student',phone:'123',parent:'',group:'Old group',paymentStatus:'paid',dueDate:'2026-10-10'}],repetitorGroups:[{name:'Old group',teacher:names.teacher,capacity:20,time:'Sesh, Pay • 12:00'}]};
  const a=await app(t,'admin',null,legacy);await a.click('#addStudentBtn');
  await a.submit({name:'New student',phone:'456',parent:'',groupId:'group-0',dueDate:'2026-11-30'});
  assert.equal((await a.state()).students.length,2);assert.equal((await a.state()).groups[0].start,'12:00');assert.equal((await a.state()).payments[0].month,'2026-10');
  assert.equal(JSON.parse(a.w.localStorage.getItem('repetitorStudents'))[0].name,'Old student');
});

test('administrator approves and edits accounts on the users page; other roles do not see it', { skip }, async t => {
  const a=await app(t);await a.click('[data-page="users"]');
  assert.ok(!a.$('#usersPage').classList.contains('hidden'));assert.match(a.text('#usersTable'),/ustoz/);
  assert.equal(a.$('#usersTable').querySelector('[data-user-delete="admin"]'),null);
  await a.click('[data-user-edit="ustoz"]');await a.submit({email:'ustoz@gmail.com'});
  assert.equal(a.$('#editDialog').open,false);assert.match(a.text('#usersTable'),/ustoz@gmail\.com/);
  await a.click('[data-user-edit="admin"]');assert.ok(a.$('#dialogFields select[name="role"]').disabled);
  for(const role of ['teacher','student','parent']) {
    const other=await app(t,role);
    assert.ok(other.$('[data-page="users"]').classList.contains('hidden'));assert.equal(other.text('#usersTable'),'');
  }
});
