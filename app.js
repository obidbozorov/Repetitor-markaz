window.appReady=(async () => {
  'use strict';
  const $ = id => document.getElementById(id);
  const roles = {admin:'Administrator',teacher:'O‘qituvchi',student:'O‘quvchi',parent:'Ota-ona'};
  const permissions = {
    admin:['dashboard','schedule','students','groups','attendance','payments','grades','homework','users'],
    teacher:['dashboard','schedule','students','groups','attendance','grades','homework'],
    student:['dashboard','schedule','attendance','grades','homework'],
    parent:['dashboard','schedule','attendance','grades','payments','homework']
  };
  async function api(path, options={}) {
    let response;
    try { response=await fetch(path,{credentials:'same-origin',...options,headers:{'Content-Type':'application/json',...options.headers}}); }
    catch { throw new Error('Server bilan aloqa yo‘q. Loyiha papkasida npm start buyrug‘ini bajaring va http://localhost:3000 manzilini oching.'); }
    let data;
    try { data=await response.json(); }
    catch { throw new Error('Bu manzilda tizim API serveri ishlamayapti. Loyiha papkasida npm start buyrug‘ini bajaring va http://localhost:3000 manzilini oching.'); }
    if(response.status===401){location.replace('login.html');throw new Error('Tizimga qayta kiring.');}
    if(!response.ok)throw new Error(data.error || 'Server bilan aloqa bajarilmadi.');
    return data;
  }
  const session=await api('/api/session');
  const role=session.role;
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const month=today.slice(0,7);
  const uid=()=>crypto.randomUUID();
  const esc=value=>String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=n=>Number(n).toLocaleString('uz-UZ')+' so‘m';
  const initials=name=>name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('');
  const empty=cols=>`<tr><td colspan="${cols}" class="empty-state">Ma’lumot topilmadi</td></tr>`;
  let {state,revision}=await api('/api/state');
  if(role==='admin' && revision===0) {
    const legacy={};
    try {
      for(const key of ['repetitorDataV3','repetitorGroups','repetitorStudents']) {
        const raw=localStorage.getItem(key);
        if(raw!==null)legacy[key]=JSON.parse(raw);
      }
    } catch { throw new Error('Avvalgi brauzer ma’lumotlarini o‘qib bo‘lmadi. Ular o‘chirilmagan.'); }
    if(Object.keys(legacy).length) {
      const imported=await api('/api/import',{method:'POST',body:JSON.stringify({state:initialState(legacy),revision})});
      state=imported.state;revision=imported.revision;
    }
  }
  // Accounts (administrator only): registration requests wait here for approval.
  let users=role==='admin'?(await api('/api/users')).users:[];
  let saving=false;
  async function commit(change) {
    if(saving)return false;
    const next=structuredClone(state);change(next);saving=true;
    const controls=[...document.querySelectorAll('button,input,select,textarea')].map(el=>[el,el.disabled]);
    controls.forEach(([el])=>el.disabled=true);
    try {
      const saved=await api('/api/state',{method:'PUT',body:JSON.stringify({state:next,revision})});
      state=saved.state;revision=saved.revision;return true;
    } catch(error) { showToast('Saqlanmadi. '+error.message);return false; }
    finally { saving=false;controls.forEach(([el,disabled])=>el.disabled=disabled); }
  }
  function ownStudents() {
    if(role==='student')return state.students.filter(s=>session.studentId?s.id===session.studentId:s.name===session.name);
    if(role==='parent')return state.students.filter(s=>s.parent===session.name);
    if(role==='teacher')return state.students.filter(s=>state.groups.some(g=>g.id===s.groupId && g.teacher===session.name));
    return state.students;
  }
  function ownGroups() {
    if(role==='admin')return state.groups;
    if(role==='teacher')return state.groups.filter(g=>g.teacher===session.name);
    return state.groups.filter(g=>ownStudents().some(s=>s.groupId===g.id));
  }
  const groupName=id=>state.groups.find(g=>g.id===id)?.name||'Guruhsiz';
  const studentName=id=>state.students.find(s=>s.id===id)?.name||'O‘quvchi';
  const canTeach=id=>role==='teacher' && ownGroups().some(g=>g.id===id);
  const studentCell=s=>`<div class="table-name"><div class="student-avatar">${esc(initials(s.name))}</div><strong>${esc(s.name)}</strong></div>`;
  const options=items=>items.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
  function bill(s,period=$('paymentMonth').value) {
    const paid=state.payments.filter(p=>p.studentId===s.id && p.month===period).reduce((sum,p)=>sum+p.amount,0);
    const fee=Number(s.fee)||450000, due=s.dueDate?.startsWith(period)?s.dueDate:`${period}-10`, balance=Math.max(0,fee-paid);
    return {paid,fee,balance,due,status:!balance?'paid':due<today?'debt':'pending'};
  }
  const statusLabel={paid:'To‘landi',pending:'Kutilmoqda',debt:'Qarzdor'};
  $('dateLabel').textContent=new Intl.DateTimeFormat('uz-UZ',{timeZone:'Asia/Tashkent',day:'numeric',month:'long',year:'numeric'}).format(new Date());
  $('lessonDate').value=today;$('lessonDate').max=today;$('lessonTime').value='14:00';$('paymentMonth').value=month;
  $('profileName').textContent=session.name;$('roleLabel').textContent=roles[role];document.querySelector('.avatar').textContent=initials(session.name);
  document.querySelectorAll('[data-admin]').forEach(el=>el.classList.toggle('hidden',role!=='admin'));
  document.querySelectorAll('[data-teacher]').forEach(el=>el.classList.toggle('hidden',role!=='teacher'));
  document.querySelectorAll('[data-page]').forEach(el=>{el.classList.toggle('hidden',!permissions[role].includes(el.dataset.page));el.addEventListener('click',()=>showPage(el.dataset.page));});
  function showPage(page) {
    if(!permissions[role].includes(page))return;
    if(attendanceDirty && page!=='attendance') {
      if(!confirm('Saqlanmagan davomat bekor qilinsinmi?'))return;
      renderAttendance();
    }
    document.querySelectorAll('main > .content').forEach(el=>el.classList.toggle('hidden',el.id!==page+'Page'));
    document.querySelectorAll('.nav-item[data-page]').forEach(el=>el.classList.toggle('active',el.dataset.page===page));
    $('pageTitle').textContent={dashboard:'Bosh sahifa',students:'O‘quvchilar',groups:'Guruhlar',schedule:'Dars jadvali',attendance:'Davomat',grades:'Baholar',payments:'To‘lovlar',homework:'Uyga vazifa',users:'Foydalanuvchilar'}[page];
  }
  function renderDashboard() {
    const students=ownStudents(), ids=new Set(students.map(s=>s.id)), attendance=state.attendance.filter(a=>ids.has(a.studentId));
    const average=attendance.length?Math.round(100*attendance.filter(a=>a.status==='present').length/attendance.length)+'%':'—';
    const cards=[['O‘quvchilar',students.length],['Guruhlar',ownGroups().length],['Davomat',average]];
    cards.push(permissions[role].includes('payments')?['To‘lanmagan summa',money(students.reduce((sum,s)=>sum+bill(s,month).balance,0))]:['Baholar',state.grades.filter(g=>ids.has(g.studentId)).length]);
    $('statsGrid').innerHTML=cards.map(([label,value])=>`<article class="stat-card"><div><span>${label}</span><strong>${value}</strong></div></article>`).join('');
    $('welcomeText').textContent={admin:'Guruhlar, o‘quvchilar va to‘lovlarni boshqaring.',teacher:'O‘z guruhlaringiz uchun davomat, baholar va uyga vazifalarni kiriting.',student:'Dars jadvalingiz, davomatingiz va baholaringizni kuzating.',parent:'Farzandingizning davomati, baholari va to‘lov holatini kuzating.'}[role];
    $('studentList').innerHTML=students.map(s=>`<div class="student-row">${studentCell(s)}<span>${esc(groupName(s.groupId))}</span></div>`).join('')||'<p class="empty-state">Biriktirilgan o‘quvchi yo‘q</p>';
    const actions={admin:[['groups','Guruhlar'],['students','O‘quvchilar'],['payments','To‘lovlar va qarzdorlar']],teacher:[['attendance','Davomat olish'],['grades','Baho qo‘yish'],['homework','Uyga vazifa yozish']],student:[['schedule','Dars jadvali'],['attendance','Davomatim'],['grades','Baholarim']],parent:[['attendance','Farzandim davomati'],['grades','Farzandim baholari'],['payments','To‘lov holati']]}[role];
    $('quickActions').innerHTML=actions.map(([page,label])=>`<button data-go="${page}"><span class="quick-icon purple">${page==='grades'?'☆':'▦'}</span><strong>${label}</strong></button>`).join('');
  }
  function renderStudents() {
    const q=$('studentSearch').value.trim().toLocaleLowerCase();
    $('allStudents').innerHTML=ownStudents().filter(s=>(s.name+' '+groupName(s.groupId)).toLocaleLowerCase().includes(q)).map(s=>`<tr><td>${studentCell(s)}</td><td>${esc(groupName(s.groupId))}</td><td>${esc(s.phone)}</td><td>${esc(s.parent||'—')}</td><td>${role==='admin'?`<button class="text-button" data-assign="${esc(s.id)}">Guruhga biriktirish</button>`:'—'}</td></tr>`).join('')||empty(5);
  }
  function renderGroups() {
    $('groupGrid').innerHTML=ownGroups().map(g=>{
      const count=state.students.filter(s=>s.groupId===g.id).length;
      return `<article class="group-card"><div class="group-card-head"><h3>${esc(g.name)}</h3><span class="status active">Faol</span></div><p>${esc(g.teacher)}</p><div class="progress"><i style="width:${Math.min(100,count/g.capacity*100)}%"></i></div><div class="group-meta"><span>${count}/${g.capacity} o‘quvchi</span><span>${esc(g.days.join(', '))} · ${esc(g.start)}</span></div><p>${esc(g.room)}-xona · ${money(g.fee)}</p></article>`;
    }).join('')||'<p class="empty-state">Guruhlar mavjud emas</p>';
  }
  let attendanceDirty=false;
  const lesson=()=>({groupId:$('lessonGroup').value,date:$('lessonDate').value,time:$('lessonTime').value});
  const sameLesson=(a,b)=>a.groupId===b.groupId && a.date===b.date && a.time===b.time;
  function renderLessonGroups() {
    const selected=$('lessonGroup').value;$('lessonGroup').innerHTML=options(ownGroups());
    if(ownGroups().some(g=>g.id===selected))$('lessonGroup').value=selected;
    else $('lessonTime').value=ownGroups()[0]?.start||'14:00';
  }
  function renderAttendance() {
    const selected=lesson();
    $('attendanceTable').innerHTML=ownStudents().filter(s=>s.groupId===selected.groupId).map(s=>{
      const status=state.attendance.find(a=>a.studentId===s.id && sameLesson(a,selected))?.status;
      const controls=canTeach(selected.groupId)?`<div class="attendance-toggle" data-student="${esc(s.id)}">${[['present','Keldi'],['absent','Kelmadi']].map(([value,label])=>`<button type="button" data-status="${value}" aria-pressed="${status===value}" class="${status===value?'selected '+value:''}">${label}</button>`).join('')}</div>`:`<span class="status ${status==='present'?'paid':status==='absent'?'debt':'pending'}">${status==='present'?'Keldi':status==='absent'?'Kelmadi':'Belgilanmagan'}</span>`;
      return `<tr><td>${studentCell(s)}</td><td>${esc(groupName(s.groupId))}</td><td>${controls}</td></tr>`;
    }).join('')||empty(3);
    attendanceDirty=false;$('attendanceHint').textContent='Darsni sana, guruh va boshlanish vaqti bo‘yicha tanlang.';
    const ids=new Set(ownStudents().map(s=>s.id));
    $('attendanceHistory').innerHTML=state.attendance.filter(a=>ids.has(a.studentId) && (role!=='teacher' || canTeach(a.groupId))).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time)).map(a=>`<tr><td>${esc(a.date)} · ${esc(a.time)}</td><td>${esc(studentName(a.studentId))}</td><td>${esc(groupName(a.groupId))}</td><td><span class="status ${a.status==='present'?'paid':'debt'}">${a.status==='present'?'Keldi':'Kelmadi'}</span></td></tr>`).join('')||empty(4);
  }
  function renderGrades() {
    const ids=new Set(ownStudents().map(s=>s.id)), rows=state.grades.filter(g=>ids.has(g.studentId) && (role!=='teacher' || canTeach(g.groupId))).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
    $('gradesTable').innerHTML=rows.map(g=>`<tr><td>${esc(g.date)} · ${esc(g.time)}</td><td>${esc(studentName(g.studentId))}</td><td>${esc(groupName(g.groupId))}</td><td><span class="status active">${g.value}</span></td><td>${esc(g.note)}</td></tr>`).join('')||empty(5);
    $('gradeSummary').textContent=rows.length?`${rows.length} ta baho · O‘rtacha: ${(rows.reduce((sum,g)=>sum+g.value,0)/rows.length).toFixed(2)}`:'Hali baho kiritilmagan';
  }
  function renderSchedule() {
    const names={Du:'Dushanba',Sesh:'Seshanba',Chor:'Chorshanba',Pay:'Payshanba',Jum:'Juma',Shan:'Shanba',Yak:'Yakshanba'};
    const rows=Object.keys(names).flatMap(day=>ownGroups().filter(g=>g.days.includes(day)).map(g=>[names[day],g.start,g.name,g.room+'-xona',g.teacher]));
    $('scheduleTable').innerHTML=rows.map(row=>`<tr>${row.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')||empty(5);
  }
  function renderHomework() {
    const ids=new Set(ownGroups().map(g=>g.id));
    $('homeworkTable').innerHTML=state.homework.filter(h=>ids.has(h.groupId)).sort((a,b)=>b.created.localeCompare(a.created)).map(h=>`<tr><td>${esc(groupName(h.groupId))}</td><td class="multiline">${esc(h.text)}</td><td>${esc(h.dueDate)}</td><td>${esc(h.teacher)}</td></tr>`).join('')||empty(4);
  }
  function renderPayments() {
    if(!permissions[role].includes('payments')){$('paymentsTable').innerHTML='';return;}
    const students=ownStudents();
    $('overdueSummary').textContent=`${$('paymentMonth').value} · To‘lanmagan: ${money(students.reduce((sum,s)=>sum+bill(s).balance,0))} · Qarzdorlar: ${students.filter(s=>bill(s).status==='debt').length} ta`;
    $('paymentsTable').innerHTML=students.filter(s=>!$('debtOnly').checked || bill(s).status==='debt').map(s=>{const b=bill(s);return `<tr><td>${studentCell(s)}</td><td>${money(b.fee)}</td><td>${money(b.paid)}</td><td>${money(b.balance)}</td><td>${esc(b.due)}</td><td><span class="status ${b.status}">${statusLabel[b.status]}</span></td></tr>`;}).join('')||empty(6);
    const ids=new Set(students.map(s=>s.id));
    $('paymentHistory').innerHTML=state.payments.filter(p=>ids.has(p.studentId) && p.month===$('paymentMonth').value).slice().reverse().map(p=>`<tr><td>${esc(p.date)}</td><td>${esc(studentName(p.studentId))}</td><td>${money(p.amount)}</td><td>${esc(p.note||'—')}</td></tr>`).join('')||empty(4);
  }
  const statusNames={active:'Faol',pending:'Kutilmoqda'};
  function renderUsers() {
    if(role!=='admin'){$('usersTable').innerHTML='';return;}
    const pending=users.filter(u=>u.status==='pending').length;
    $('usersSummary').textContent=`${users.length} ta foydalanuvchi${pending?` · ${pending} ta so‘rov tasdiqlanishini kutmoqda`:''}`;
    $('usersTable').innerHTML=users.map(u=>`<tr><td>${studentCell(u)}</td><td>${esc(u.username)}</td><td>${esc(u.email||'—')}</td><td>${esc(roles[u.role]||u.role)}</td><td><span class="status ${u.status==='active'?'paid':'pending'}">${statusNames[u.status]||esc(u.status)}</span></td><td>${u.status==='pending'?`<button class="text-button" data-user-edit="${esc(u.username)}" data-approve>Tasdiqlash</button> `:''}<button class="text-button" data-user-edit="${esc(u.username)}">Tahrirlash</button>${u.username!==session.username?` <button class="text-button danger-text" data-user-delete="${esc(u.username)}">O‘chirish</button>`:''}</td></tr>`).join('')||empty(6);
  }
  function renderAll(){renderDashboard();renderStudents();renderGroups();renderLessonGroups();renderAttendance();renderGrades();renderSchedule();renderHomework();renderPayments();renderUsers();}
  function showToast(text){$('toast').textContent=text;$('toast').classList.remove('hidden');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>$('toast').classList.add('hidden'),3500);}
  let onSubmit,focusReturn;
  const dialog=$('editDialog');
  const field=(label,control)=>`<label>${label}${control}</label>`;
  const input=(name,type='text',value='',attrs='')=>`<input name="${name}" type="${type}" value="${esc(value)}" required ${attrs}>`;
  const select=(name,items)=>`<select name="${name}" required>${options(items)}</select>`;
  function openForm(title,fields,submit){focusReturn=document.activeElement;$('dialogTitle').textContent=title;$('dialogFields').innerHTML=fields;$('dialogError').textContent='';onSubmit=submit;dialog.showModal();$('dialogFields').querySelector('input,select,textarea')?.focus();}
  function fail(message){$('dialogError').textContent=message;return false;}
  $('editForm').addEventListener('submit',async event=>{
    event.preventDefault();if(!$('editForm').reportValidity())return;
    if([...$('dialogFields').querySelectorAll('[required]')].some(el=>!el.value.trim()))return void fail('Majburiy maydonlarni bo‘sh qoldirmang.');
    if(await onSubmit?.(Object.fromEntries(new FormData(event.target)))){dialog.close();renderAll();showToast('Ma’lumot saqlandi');}
  });
  $('cancelEdit').addEventListener('click',()=>dialog.close());$('closeEdit').addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>focusReturn?.focus());
  $('addGroupBtn').addEventListener('click',()=>{
    if(role!=='admin')return;
    openForm('Yangi guruh',field('Guruh nomi',input('name'))+field('O‘qituvchi',input('teacher'))+field('Sig‘imi',input('capacity','number','20','min="1" max="100" step="1"'))+field('Oylik to‘lov (so‘m)',input('fee','number','450000','min="1" step="1"'))+field('Dars kunlari','<select name="days"><option value="Du,Chor,Jum">Dushanba, chorshanba, juma</option><option value="Sesh,Pay,Shan">Seshanba, payshanba, shanba</option><option value="Sesh,Pay">Seshanba, payshanba</option><option value="Shan,Yak">Shanba, yakshanba</option></select>')+field('Boshlanish vaqti',input('start','time','14:00'))+field('Xona',input('room','text','101')),d=>{
      if(role!=='admin')return false;
      if(state.groups.some(g=>g.name.toLocaleLowerCase()===d.name.trim().toLocaleLowerCase()))return fail('Bu nomdagi guruh mavjud.');
      return commit(s=>s.groups.push({id:uid(),name:d.name.trim(),teacher:d.teacher.trim(),capacity:Number(d.capacity),fee:Number(d.fee),days:d.days.split(','),start:d.start,room:d.room.trim()}));
    });
  });
  $('addStudentBtn').addEventListener('click',()=>{
    if(role!=='admin')return;if(!state.groups.length)return showToast('Avval guruh yarating.');
    openForm('Yangi o‘quvchi',field('Ism familiya',input('name'))+field('Telefon',input('phone','tel'))+field('Ota-ona (ixtiyoriy)','<input name="parent">')+field('Guruh',select('groupId',state.groups))+field('To‘lov muddati',input('dueDate','date',today)),d=>{
      if(role!=='admin')return false;const g=state.groups.find(g=>g.id===d.groupId);
      if(!g || state.students.filter(s=>s.groupId===g.id).length>=g.capacity)return fail('Tanlangan guruh to‘la. Boshqa guruhni tanlang.');
      return commit(s=>s.students.push({id:uid(),name:d.name.trim(),phone:d.phone.trim(),parent:d.parent.trim(),groupId:g.id,fee:g.fee,dueDate:d.dueDate}));
    });
  });
  $('allStudents').addEventListener('click',e=>{
    const button=e.target.closest('[data-assign]');if(!button || role!=='admin')return;
    const student=state.students.find(s=>s.id===button.dataset.assign);
    openForm('Guruhga biriktirish',`<p>${esc(student.name)}</p>`+field('Guruh',select('groupId',state.groups)),d=>{
      if(role!=='admin')return false;const group=state.groups.find(g=>g.id===d.groupId);
      if(!group || (student.groupId!==group.id && state.students.filter(s=>s.groupId===group.id).length>=group.capacity))return fail('Tanlangan guruh to‘la.');
      return commit(s=>{const record=s.students.find(x=>x.id===student.id);record.groupId=group.id;});
    });
    $('dialogFields').querySelector('select').value=student.groupId;
  });
  $('studentSearch').addEventListener('input',renderStudents);
  $('quickActions').addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b)showPage(b.dataset.go);});
  let previousLesson=lesson();
  ['lessonGroup','lessonDate','lessonTime'].forEach(id=>$(id).addEventListener('change',()=>{
    if(attendanceDirty && !confirm('Saqlanmagan davomat bekor qilinsinmi?')){$('lessonGroup').value=previousLesson.groupId;$('lessonDate').value=previousLesson.date;$('lessonTime').value=previousLesson.time;return;}
    if(id==='lessonGroup')$('lessonTime').value=ownGroups().find(g=>g.id===$('lessonGroup').value)?.start||'14:00';
    previousLesson=lesson();renderAttendance();
  }));
  $('attendanceTable').addEventListener('click',e=>{
    const b=e.target.closest('[data-status]');if(!b || !canTeach(lesson().groupId))return;
    b.parentElement.querySelectorAll('button').forEach(el=>{el.className=el===b?'selected '+el.dataset.status:'';el.setAttribute('aria-pressed',String(el===b));});
    attendanceDirty=true;$('attendanceHint').textContent='O‘zgarishlar saqlanmagan. Saqlash tugmasini bosing.';
  });
  $('saveAttendance').addEventListener('click',async ()=>{
    const selected=lesson();if(!canTeach(selected.groupId))return;
    if(!selected.date || selected.date>today || !selected.time)return showToast('Dars sanasi va vaqtini to‘g‘ri kiriting.');
    const toggles=[...$('attendanceTable').querySelectorAll('[data-student]')];
    if(!toggles.length || toggles.some(el=>!el.querySelector('.selected')))return showToast('Har bir o‘quvchining davomatini belgilang.');
    if(await commit(s=>toggles.forEach(el=>{const record={...selected,studentId:el.dataset.student,status:el.querySelector('.selected').dataset.status};const index=s.attendance.findIndex(a=>a.studentId===record.studentId && sameLesson(a,record));if(index<0)s.attendance.push(record);else s.attendance[index]=record;}))){renderAttendance();renderDashboard();showToast('Davomat saqlandi');}
  });
  window.addEventListener('beforeunload',e=>{if(attendanceDirty || saving){e.preventDefault();e.returnValue='';}});
  $('addGradeBtn').addEventListener('click',()=>{
    if(role!=='teacher')return;if(!ownStudents().length)return showToast('Guruhingizga o‘quvchi biriktirilmagan.');
    openForm('Dars uchun baho',field('O‘quvchi',select('studentId',ownStudents()))+field('Dars sanasi',input('date','date',today,`max="${today}"`))+field('Dars boshlanish vaqti',input('time','time',ownGroups()[0]?.start||'14:00'))+field('Baho (1–5)',input('value','number','5','min="1" max="5" step="1"'))+field('Mavzu',input('note')),d=>{
      const student=ownStudents().find(s=>s.id===d.studentId), value=Number(d.value);
      if(!student || !canTeach(student.groupId) || !Number.isInteger(value) || value<1 || value>5 || d.date>today)return fail('Baho yoki dars ma’lumotlarini tekshiring.');
      const record={studentId:student.id,groupId:student.groupId,date:d.date,time:d.time,value,note:d.note.trim()};
      return commit(s=>{const i=s.grades.findIndex(g=>g.studentId===student.id && sameLesson(g,record));if(i<0)s.grades.push(record);else s.grades[i]=record;});
    });
    $('dialogFields').querySelector('[name="studentId"]').addEventListener('change',e=>{const s=ownStudents().find(s=>s.id===e.target.value);$('dialogFields').querySelector('[name="time"]').value=state.groups.find(g=>g.id===s.groupId).start;});
  });
  $('addHomeworkBtn').addEventListener('click',()=>{
    if(role!=='teacher')return;if(!ownGroups().length)return showToast('Sizga guruh biriktirilmagan.');
    openForm('Uyga vazifa yozish',field('Guruh',select('groupId',ownGroups()))+field('Vazifa','<textarea name="text" rows="5" required maxlength="3000"></textarea>')+field('Topshirish muddati',input('dueDate','date',today,`min="${today}"`)),d=>{
      if(!canTeach(d.groupId) || d.dueDate<today)return fail('Guruh va topshirish muddatini tekshiring.');
      return commit(s=>s.homework.push({id:uid(),groupId:d.groupId,text:d.text.trim(),dueDate:d.dueDate,teacher:session.name,created:new Date().toISOString()}));
    });
  });
  $('addPaymentBtn').addEventListener('click',()=>{
    if(role!=='admin')return;if(!state.students.length)return showToast('Avval o‘quvchi qo‘shing.');
    openForm('To‘lov qayd etish',field('O‘quvchi',select('studentId',state.students))+field('Qaysi oy uchun',input('month','month',$('paymentMonth').value))+field('Summa (so‘m)',input('amount','number','','min="1" step="1"'))+field('To‘lov sanasi',input('date','date',today,`max="${today}"`))+field('Izoh (ixtiyoriy)','<input name="note" maxlength="200">'),d=>{
      if(role!=='admin')return false;const student=state.students.find(s=>s.id===d.studentId),amount=Number(d.amount);
      if(!student || !Number.isSafeInteger(amount) || amount<=0 || d.date>today)return fail('Summa va sanani tekshiring.');
      const balance=bill(student,d.month).balance;if(amount>balance)return fail(`Qolgan to‘lov: ${money(balance)}. Shu summagacha kiriting.`);
      return commit(s=>s.payments.push({id:uid(),studentId:d.studentId,month:d.month,amount,date:d.date,note:d.note.trim()}));
    });
  });
  $('usersTable').addEventListener('click',async e=>{
    if(role!=='admin')return;
    const del=e.target.closest('[data-user-delete]');
    if(del) {
      const account=users.find(u=>u.username===del.dataset.userDelete);
      if(!account || !confirm(`${account.name} (${account.username}) o‘chirilsinmi?`))return;
      try {users=(await api('/api/users/delete',{method:'POST',body:JSON.stringify({username:account.username})})).users;renderUsers();showToast('Foydalanuvchi o‘chirildi');}
      catch(error){showToast(error.message);}
      return;
    }
    const edit=e.target.closest('[data-user-edit]');if(!edit)return;
    const account=users.find(u=>u.username===edit.dataset.userEdit);if(!account)return;
    const self=account.username===session.username;
    const choice=(name,items,value)=>`<select name="${name}" required ${self?'disabled':''}>${Object.entries(items).map(([k,label])=>`<option value="${k}" ${k===value?'selected':''}>${label}</option>`).join('')}</select>`;
    openForm(edit.hasAttribute('data-approve')?'So‘rovni tasdiqlash':'Foydalanuvchini tahrirlash',
      `<p>Login: <strong>${esc(account.username)}</strong></p>`+field('Ism familiya',input('name','text',account.name,'maxlength="100"'))
      +'<p class="form-hint">O‘quvchi va ota-ona o‘z yozuvlarini shu ism orqali ko‘radi: ism o‘quvchi (yoki ota-ona) yozuvidagi ism bilan aynan bir xil bo‘lsin. O‘qituvchi uchun guruhdagi o‘qituvchi ismi bilan.</p>'
      +field('Rol',choice('role',roles,account.role))+field('Holat',choice('status',statusNames,edit.hasAttribute('data-approve')?'active':account.status))
      +field('Google e-pochta (ixtiyoriy)',`<input name="email" type="email" maxlength="254" value="${esc(account.email||'')}">`),async d=>{
        try {users=(await api('/api/users',{method:'PUT',body:JSON.stringify({username:account.username,name:d.name,role:self?'admin':d.role,status:self?'active':d.status,email:d.email})})).users;return true;}
        catch(error){return fail(error.message);}
      });
  });
  ['paymentMonth','debtOnly'].forEach(id=>$(id).addEventListener('change',()=>{if(!$('paymentMonth').value)$('paymentMonth').value=month;renderPayments();}));
  $('logoutBtn').addEventListener('click',async ()=>{
    if(saving || (attendanceDirty && !confirm('Davomat saqlanmagan. Tizimdan chiqilsinmi?')))return;
    try {await api('/api/logout',{method:'POST',body:'{}'});attendanceDirty=false;location.replace('login.html');}
    catch(error){showToast(error.message);}
  });
  renderAll();previousLesson=lesson();showPage('dashboard');
})().catch(error=>{
  const message=document.createElement('p');message.setAttribute('role','alert');
  message.textContent='Tizim yuklanmadi. '+(location.protocol==='file:' ? 'npm start orqali serverni ishga tushiring va http://localhost:3000 manzilini oching.' : error.message+' Sahifani yangilab qayta urinib ko‘ring.');
  document.querySelector('main').replaceChildren(message);
  const link=document.createElement('a');link.href='http://localhost:3000';link.textContent='Tizimni localhost:3000 orqali ochish';
  document.querySelector('main').append(link);
});
