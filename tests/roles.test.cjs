const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const names = { admin:'Aziza Karimova', teacher:'Sardor Qodirov', student:'Malika Karimova', parent:'Dilnoza Karimova' };

function app(t, role='admin', state, legacy) {
  const dom = new JSDOM(html, { url:'http://localhost/', runScripts:'outside-only' });
  t.after(() => dom.window.close());
  const w = dom.window, d = w.document;
  w.structuredClone = structuredClone;
  w.Date = class extends Date { constructor(...args) { super(...(args.length ? args : ['2026-11-30T07:00:00Z'])); } };
  w.confirm = () => true;
  w.HTMLDialogElement.prototype.showModal = function () { this.open=true; };
  w.HTMLDialogElement.prototype.close = function () { this.open=false; };
  w.localStorage.setItem('repetitorSession', JSON.stringify({role, name:names[role]}));
  if(state) w.localStorage.setItem('repetitorDataV3', JSON.stringify(state));
  if(legacy) for(const [k,v] of Object.entries(legacy)) w.localStorage.setItem(k, JSON.stringify(v));
  w.eval(script);
  const $ = selector => { const el=d.querySelector(selector); assert.ok(el, selector); return el; };
  return {
    w,d,$,click:selector=>$(selector).click(),
    change(selector,value) { const el=$(selector); if(el.type==='checkbox')el.checked=value;else el.value=value;el.dispatchEvent(new w.Event('change',{bubbles:true})); },
    submit(values) { for(const [key,value] of Object.entries(values)) $(`[name="${key}"]`).value=value;$('#editForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})); },
    state:()=>JSON.parse(w.localStorage.getItem('repetitorDataV3')),
    text:selector=>$(selector).textContent
  };
}

test('administrator creates groups, assigns students, enforces capacity and escapes text', t => {
  const a=app(t);
  a.click('#addGroupBtn');
  a.submit({name:'Sinov <b>guruhi</b>',teacher:names.teacher,capacity:1,fee:500000,days:'Sesh,Pay',start:'10:00',room:'301'});
  const group=a.state().groups.at(-1);
  assert.equal(group.capacity,1);assert.equal(a.$('#groupGrid').querySelector('b'),null);
  a.click('[data-assign="student-0"]');a.submit({groupId:group.id});
  assert.equal(a.state().students[0].groupId,group.id);
  a.click('[data-assign="student-1"]');a.submit({groupId:group.id});
  assert.match(a.text('#dialogError'),/to‘la/);
  assert.equal(a.state().students[1].groupId,'group-1');
  a.click('#cancelEdit');a.click('#addStudentBtn');
  a.submit({name:'Yangi O‘quvchi',phone:'+998 90 000 00 00',parent:'',groupId:'group-1',dueDate:'2026-12-10'});
  assert.equal(a.state().students.at(-1).name,'Yangi O‘quvchi');
  const reloaded=app(t,'admin',a.state());assert.match(reloaded.text('#allStudents'),/Yangi O‘quvchi/);
});

test('teacher writes attendance per lesson, grades and homework; family sees only its records', t => {
  const admin=app(t);admin.click('[data-assign="student-0"]');admin.submit({groupId:'group-1'});
  const teacher=app(t,'teacher',admin.state());
  assert.equal(teacher.$('#lessonGroup').options.length,1);
  assert.doesNotMatch(teacher.text('#allStudents'),/Akmal|Nodira/);
  teacher.click('[data-page="attendance"]');teacher.click('#saveAttendance');
  assert.match(teacher.text('#toast'),/Har bir/);
  teacher.click('[data-student="student-0"] [data-status="present"]');
  teacher.click('[data-student="student-1"] [data-status="absent"]');teacher.click('#saveAttendance');
  assert.equal(teacher.state().attendance.length,2);
  teacher.change('#lessonTime','17:00');teacher.click('[data-student="student-0"] [data-status="absent"]');teacher.click('[data-student="student-1"] [data-status="present"]');teacher.click('#saveAttendance');
  assert.equal(teacher.state().attendance.length,4);
  teacher.change('#lessonTime','16:00');assert.ok(teacher.$('[data-student="student-0"] [data-status="present"]').classList.contains('selected'));
  teacher.click('#addGradeBtn');teacher.submit({studentId:'student-0',date:'2026-11-30',time:'16:00',value:'5',note:'Algebra'});
  teacher.click('#addGradeBtn');teacher.submit({studentId:'student-0',date:'2026-11-30',time:'16:00',value:'4',note:'Algebra'});
  assert.equal(teacher.state().grades.length,1);assert.equal(teacher.state().grades[0].value,4);
  teacher.click('#addHomeworkBtn');teacher.submit({groupId:'group-1',text:'10 ta misol\nYechimini yozing.',dueDate:'2026-12-01'});
  assert.equal(teacher.state().homework.length,1);
  for(const role of ['student','parent']) {
    const family=app(t,role,teacher.state());
    assert.match(family.text('#gradesTable'),/Algebra/);assert.doesNotMatch(family.text('#attendanceHistory'),/Sardor Aliyev/);
    assert.match(family.text('#homeworkTable'),/10 ta misol/);assert.doesNotMatch(family.text('#scheduleTable'),/Ingliz|Rus tili/);
    assert.equal(family.$('#attendanceTable').querySelector('button'),null);
    assert.ok(family.$('#addGradeBtn').classList.contains('hidden'));
  }
});

test('partial payments, debt filtering, overpayment and persistence', t => {
  const a=app(t);a.click('#addPaymentBtn');
  a.submit({studentId:'student-1',month:'2026-11',amount:100000,date:'2026-11-30',note:''});
  assert.equal(a.state().payments.at(-1).amount,100000);
  const row=[...a.d.querySelectorAll('#paymentsTable tr')].find(r=>r.textContent.includes('Sardor'));
  assert.match(row.textContent.replace(/\s/g,''),/350000/);
  a.change('#debtOnly',true);assert.doesNotMatch(a.text('#paymentsTable'),/Malika|Akmal/);
  a.click('#addPaymentBtn');a.submit({studentId:'student-1',month:'2026-11',amount:350001,date:'2026-11-30',note:''});
  assert.match(a.text('#dialogError'),/Qolgan to‘lov/);assert.equal(a.state().payments.length,3);
  a.submit({amount:350000});assert.equal(a.state().payments.length,4);assert.doesNotMatch(a.text('#paymentsTable'),/Sardor/);
  const reloaded=app(t,'admin',a.state());assert.match(reloaded.text('#paymentHistory'),/Sardor/);
  const parent=app(t,'parent',a.state());assert.match(parent.text('#paymentsTable'),/Malika/);assert.doesNotMatch(parent.text('#paymentsTable'),/Sardor|Nodira|Akmal/);
  a.change('#paymentMonth','2026-12');assert.equal(a.$('#paymentHistory').querySelectorAll('tr').length,1);assert.match(a.text('#paymentHistory'),/topilmadi/);
});

test('hidden actions and forbidden navigation cannot mutate records for read-only roles', t => {
  for(const role of ['student','parent','teacher']) {
    const a=app(t,role);
    for(const id of ['addStudentBtn','addGroupBtn','addPaymentBtn'])a.click('#'+id);
    assert.equal(a.$('#editDialog').open,false);assert.equal(a.state(),null);
    if(role!=='teacher') {
      a.click('#addGradeBtn');a.click('#addHomeworkBtn');a.click('#saveAttendance');
      assert.equal(a.state(),null);assert.equal(a.$('#editDialog').open,false);
    }
    a.click('[data-page="students"]');
    if(role!=='teacher')assert.ok(a.$('#studentsPage').classList.contains('hidden'));
    if(role!=='parent') {a.click('[data-page="payments"]');assert.ok(a.$('#paymentsPage').classList.contains('hidden'));assert.equal(a.text('#paymentsTable'),'');}
  }
});

test('storage failure does not claim success or change visible data', t => {
  const a=app(t);a.click('#addGroupBtn');
  a.w.Storage.prototype.setItem=()=>{throw new Error('quota');};
  a.submit({name:'Unsaved group',teacher:names.teacher,capacity:20,fee:450000,days:'Du,Chor,Jum',start:'10:00',room:'302'});
  assert.match(a.text('#toast'),/Saqlanmadi/);assert.doesNotMatch(a.text('#groupGrid'),/Unsaved/);assert.equal(a.$('#editDialog').open,true);
});

test('blank text, invalid grades and future attendance are rejected', t => {
  const a=app(t,'teacher');a.click('#addGradeBtn');
  a.submit({studentId:'student-1',date:'2026-11-30',time:'16:00',value:6,note:'Algebra'});assert.equal(a.state(),null);
  a.submit({value:4,note:'  '});assert.match(a.text('#dialogError'),/bo‘sh/);assert.equal(a.state(),null);
  a.click('#cancelEdit');a.change('#lessonDate','2026-12-01');a.click('[data-status="present"]');a.click('#saveAttendance');
  assert.match(a.text('#toast'),/to‘g‘ri/);assert.equal(a.state(),null);
});

test('unsaved attendance is protected when navigating away', t => {
  const a=app(t,'teacher');a.click('[data-page="attendance"]');a.click('[data-status="present"]');
  a.w.confirm=()=>false;a.click('[data-page="grades"]');assert.ok(!a.$('#attendancePage').classList.contains('hidden'));
  a.w.confirm=()=>true;a.click('[data-page="grades"]');assert.ok(!a.$('#gradesPage').classList.contains('hidden'));
  a.click('[data-page="attendance"]');assert.equal(a.$('#attendanceTable').querySelector('.selected'),null);
});

test('legacy records are retained and migrated on the first write', t => {
  const legacy={repetitorStudents:[{name:'Old student',phone:'123',parent:'',group:'Old group',paymentStatus:'paid',dueDate:'2026-10-10'}],repetitorGroups:[{name:'Old group',teacher:names.teacher,capacity:20,time:'Sesh, Pay • 12:00'}]};
  const a=app(t,'admin',null,legacy);a.click('#addStudentBtn');
  a.submit({name:'New student',phone:'456',parent:'',groupId:'group-0',dueDate:'2026-11-30'});
  assert.equal(a.state().students.length,2);assert.equal(a.state().groups[0].start,'12:00');assert.equal(a.state().payments[0].month,'2026-10');
  assert.equal(JSON.parse(a.w.localStorage.getItem('repetitorStudents'))[0].name,'Old student');
});
