const today = new Date();
const uzMonths = ["yanvar","fevral","mart","aprel","may","iyun","iyul","avgust","sentyabr","oktyabr","noyabr","dekabr"];
document.getElementById("dateLabel").textContent = `${today.getDate()}-${uzMonths[today.getMonth()]}, ${today.getFullYear()}`;
document.getElementById("attendanceDate").textContent = `${today.getDate()}-${uzMonths[today.getMonth()]}, ${today.getFullYear()}`;

function readSession(){
  try {
    return JSON.parse(localStorage.getItem("repetitorSession") || sessionStorage.getItem("repetitorSession") || "null");
  } catch (e) { return null; }
}
const session = readSession();
if(!session || !session.role){ location.replace("login.html"); }

let currentRole = (session && session.role) || "admin";
const roleLabels = {admin:"Administrator",teacher:"O‘qituvchi",student:"O‘quvchi",parent:"Ota-ona"};
const roleProfiles = {
  admin:{name:"Aziza Karimova",initials:"AK"},
  teacher:{name:"Sardor Qodirov",initials:"SQ"},
  student:{name:"Malika Karimova",initials:"MK"},
  parent:{name:"Dilnoza Karimova",initials:"DK"}
};
const rolePermissions = {
  admin:["dashboard","schedule","students","groups","attendance","payments","grades","homework"],
  teacher:["dashboard","schedule","students","groups","attendance","grades","homework"],
  student:["dashboard","schedule","attendance","grades","homework"],
  parent:["dashboard","schedule","attendance","grades","payments","homework"]
};

let students = JSON.parse(localStorage.getItem("repetitorStudents")) || [
  {name:"Malika Karimova",phone:"+998 90 123 45 67",group:"Ingliz tili A1",parent:"Dilnoza Karimova",paymentStatus:"paid",dueDate:"2026-11-10",color:"#e7ecff",text:"#6178b6"},
  {name:"Sardor Aliyev",phone:"+998 91 234 56 78",group:"Matematika 9-sinf",parent:"",paymentStatus:"pending",dueDate:"2026-11-25",color:"#fff0df",text:"#b27b4b"},
  {name:"Nodira Usmonova",phone:"+998 93 345 67 89",group:"Rus tili B1",parent:"",paymentStatus:"debt",dueDate:"2026-11-05",color:"#e9f5ee",text:"#4e9572"},
  {name:"Akmal Toshyev",phone:"+998 94 456 78 90",group:"IELTS 7.0",parent:"",paymentStatus:"paid",dueDate:"2026-11-12",color:"#f1eaff",text:"#8068ad"}
];

function initials(name){ return name.split(" ").map(x=>x[0]).slice(0,2).join("").toUpperCase();}
function save(){ localStorage.setItem("repetitorStudents",JSON.stringify(students)); }
function esc(s){ const d=document.createElement("div"); d.textContent=s; return d.innerHTML; }

function visibleStudents(){
  if(currentRole==="student") return students.filter(s=>s.name==="Malika Karimova");
  if(currentRole==="parent") return students.filter(s=>s.parent==="Dilnoza Karimova");
  return students;
}

function renderStudents(){
  const shown=visibleStudents();
  document.getElementById("studentCount").textContent = currentRole==="student"||currentRole==="parent" ? shown.length : 244 + students.length;
  document.getElementById("studentList").innerHTML = shown.slice(0,4).map((s,i)=>`
    <div class="student-row"><div class="student-avatar" style="background:${s.color||["#e7ecff","#fff0df","#e9f5ee","#f1eaff"][i%4]};color:${s.text||"#6178b6"}">${initials(s.name)}</div><div class="student-info"><strong>${esc(s.name)}</strong><span>${esc(s.group)}</span></div><strong>${i%2?"Yangi":"Faol"}</strong><b>✓</b></div>`).join("");
  document.getElementById("allStudents").innerHTML = shown.map((s,i)=>`
    <tr><td><div class="table-name"><div class="student-avatar" style="background:${s.color||["#e7ecff","#fff0df","#e9f5ee","#f1eaff"][i%4]};color:${s.text||"#6178b6"}">${initials(s.name)}</div><strong>${esc(s.name)}</strong></div></td><td>${esc(s.group)}</td><td>${esc(s.phone)}</td><td><span class="status active">Faol</span></td><td><button class="row-action">⋮</button></td></tr>`).join("");
}

let groups=JSON.parse(localStorage.getItem("repetitorGroups")) || [
  {name:"Ingliz tili A1",teacher:"Aziza Karimova",students:24,capacity:30,color:"#6861d8",time:"Du, Chor, Jum • 14:00"},
  {name:"Matematika 9-sinf",teacher:"Sardor Qodirov",students:18,capacity:25,color:"#ee8d60",time:"Sesh, Pay, Shan • 16:00"},
  {name:"Rus tili B1",teacher:"Nodira Raximova",students:21,capacity:25,color:"#45a576",time:"Du, Chor, Jum • 18:00"},
  {name:"IELTS 7.0",teacher:"Bekzod Olimov",students:16,capacity:20,color:"#5d82cc",time:"Sesh, Pay • 15:30"},
  {name:"Kimyo 10-sinf",teacher:"Dilshod Hamidov",students:20,capacity:24,color:"#a16bd1",time:"Du, Chor, Shan • 17:00"},
  {name:"Informatika",teacher:"Jamshid Saidov",students:15,capacity:20,color:"#4faeb5",time:"Sesh, Pay • 19:00"}
];
function renderGroups(){
  document.getElementById("groupGrid").innerHTML=groups.map(g=>`<article class="group-card"><div class="group-card-head"><h3>${g.name}</h3><span class="status active">Faol</span></div><p>${g.teacher}</p><div class="progress"><i style="width:${g.students/g.capacity*100}%;background:${g.color}"></i></div><div class="group-meta"><span>${g.students}/${g.capacity} o‘quvchi</span><span>${g.time}</span></div></article>`).join("");
}

function renderAttendance(){
  document.getElementById("attendanceTable").innerHTML=visibleStudents().map((s,i)=>{
    const controls=currentRole==="teacher"
      ? `<div class="attendance-toggle"><button class="selected present" data-index="${i}" data-status="present">Keldi</button><button data-index="${i}" data-status="absent">Kelmadi</button></div>`
      : `<span class="status ${i%4===2?"debt":"active"}">${i%4===2?"Kelmadi":"Keldi"}</span>`;
    return `<tr><td><div class="table-name"><div class="student-avatar" style="background:${s.color||"#e7ecff"};color:${s.text||"#6178b6"}">${initials(s.name)}</div><strong>${esc(s.name)}</strong></div></td><td>${esc(s.group)}</td><td>${controls}</td></tr>`;
  }).join("");
}

function renderPayments(){
  const todayKey=today.toISOString().slice(0,10);
  const shown=visibleStudents();
  const overdueCount=shown.filter(s=>s.paymentStatus!=="paid" && s.dueDate && s.dueDate<todayKey).length;
  document.getElementById("overdueSummary").textContent=`Muddati o‘tganlar: ${overdueCount} ta`;
  document.getElementById("paymentsTable").innerHTML=shown.map((s,i)=>{
    const isOverdue=s.paymentStatus!=="paid" && s.dueDate && s.dueDate<todayKey;
    const st=isOverdue?"debt":(s.paymentStatus||"pending");
    const labels={paid:"To‘landi",pending:"Kutilmoqda",debt:"Muddati o‘tgan"};
    return `<tr><td><div class="table-name"><div class="student-avatar" style="background:${s.color||"#e7ecff"};color:${s.text||"#6178b6"}">${initials(s.name)}</div><strong>${esc(s.name)}</strong></div></td><td>${esc(s.group)}</td><td><strong>${st==="paid"?"450 000":"450 000"} so‘m</strong></td><td>${esc(s.dueDate||"—")}</td><td><span class="status ${st}">${labels[st]}</span></td></tr>`;
  }).join("");
}
function renderGrades(){
  const grades=[["5, 5, 4, 5","4.75"],["4, 5, 4, 4","4.25"],["5, 5, 5, 4","4.75"],["5, 4, 5, 5","4.75"]];
  document.getElementById("gradesTable").innerHTML=visibleStudents().map((s,i)=>`<tr><td><div class="table-name"><div class="student-avatar" style="background:${s.color||"#e7ecff"};color:${s.text||"#6178b6"}">${initials(s.name)}</div><strong>${esc(s.name)}</strong></div></td><td>${i%2?"Matematika":"Ingliz tili"}</td><td><strong>${grades[i%4][0]}</strong></td><td><span class="status active">${grades[i%4][1]}</span></td></tr>`).join("");
}

function renderSchedule(){
  const schedule=[
    ["Dushanba","14:00 - 15:30","Ingliz tili A1","101-xona","Aziza Karimova"],
    ["Seshanba","16:00 - 17:30","Matematika 9-sinf","203-xona","Sardor Qodirov"],
    ["Chorshanba","18:00 - 19:30","Rus tili B1","102-xona","Nodira Raximova"],
    ["Payshanba","15:30 - 17:00","IELTS 7.0","201-xona","Bekzod Olimov"],
    ["Juma","17:00 - 18:30","Kimyo 10-sinf","204-xona","Dilshod Hamidov"]
  ];
  const own=schedule.filter(row=>{
    if(currentRole==="student"||currentRole==="parent") return row[2]==="Ingliz tili A1";
    return true;
  });
  document.getElementById("scheduleTable").innerHTML=own.map(row=>`<tr>${row.map(cell=>`<td>${cell}</td>`).join("")}</tr>`).join("");
}

function renderHomework(){
  const homework=[
    ["Ingliz tili A1","Ingliz tili","Unit 5 mashqlarini bajarish","25-noyabr","Bajarildi"],
    ["Matematika 9-sinf","Matematika","Teorema bo‘yicha 10 ta misol","24-noyabr","Bajarilmagan"],
    ["Rus tili B1","Rus tili","So‘zlashuv dialogini yozish","26-noyabr","Bajarilmoqda"],
    ["IELTS 7.0","Ingliz tili","Writing Task 1 tayyorlash","27-noyabr","Bajarilmagan"]
  ];
  const own=homework.filter(row=>{
    if(currentRole==="student"||currentRole==="parent") return row[0]==="Ingliz tili A1";
    return true;
  });
  document.getElementById("homeworkTable").innerHTML=own.map((row,i)=>{
    const status=i===0?"paid":i===2?"pending":"debt";
    const label=row[4];
    return `<tr><td><strong>${row[0]}</strong></td><td>${row[1]}</td><td>${row[2]}</td><td>${row[3]}</td><td><span class="status ${status}">${label}</span></td></tr>`;
  }).join("");
}

function applyRole(role){
  currentRole=role;
  localStorage.setItem("repetitorRole",role);
  const profile=session && session.role===role ? session : roleProfiles[role];
  document.getElementById("profileName").textContent=profile.name;
  document.querySelector(".avatar").textContent=profile.initials;
  document.getElementById("roleLabel").textContent=roleLabels[role];

  const allowed=rolePermissions[role];
  document.querySelectorAll(".nav-item[data-page]").forEach(button=>{
    button.classList.toggle("hidden",!allowed.includes(button.dataset.page));
  });

  document.getElementById("addStudentBtn").classList.toggle("hidden",role!=="admin");
  document.getElementById("saveAttendance").classList.toggle("hidden",role!=="teacher");
  document.getElementById("addPaymentBtn").classList.toggle("hidden",role!=="admin");
  document.getElementById("addHomeworkBtn").classList.toggle("hidden",role!=="teacher");
  document.getElementById("addGradeBtn").classList.toggle("hidden",role!=="teacher");
  document.querySelectorAll(".quick-actions [data-action]").forEach(button=>{
    button.classList.toggle("hidden",!allowed.includes(button.dataset.action));
  });

  renderStudents();
  renderAttendance();
  renderPayments();
  renderGrades();
  renderSchedule();
  renderHomework();
  showPage("dashboard");
}

function showPage(page){
  document.querySelectorAll(".simple-page,.content").forEach(el=>el.classList.add("hidden"));
  document.querySelectorAll(".nav-item").forEach(el=>el.classList.remove("active"));
  const names={dashboard:"Bosh sahifa",schedule:"Dars jadvali",students:"O‘quvchilar",groups:"Guruhlar",attendance:"Davomat",payments:"To‘lovlar",grades:"Baholar",homework:"Uyga vazifa"};
  document.getElementById(page==="dashboard"?"dashboardPage":page+"Page").classList.remove("hidden");
  const nav=document.querySelector(`.nav-item[data-page="${page}"]`);
  if(nav) nav.classList.add("active");
  document.getElementById("pageTitle").textContent=names[page];
}

document.querySelectorAll(".nav-item[data-page]").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.page)));
document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.go)));
document.getElementById("quickAttendance").addEventListener("click",()=>showPage("attendance"));
document.querySelectorAll(".quick-actions [data-action]").forEach(button=>{
  button.addEventListener("click",()=>showPage(button.dataset.action));
});

const modal=document.getElementById("studentModal");
document.getElementById("addStudentBtn").addEventListener("click",()=>{
  if(currentRole==="admin") modal.classList.remove("hidden");
});
document.querySelectorAll(".close-modal").forEach(b=>b.addEventListener("click",()=>modal.classList.add("hidden")));
modal.addEventListener("click",e=>{if(e.target===modal)modal.classList.add("hidden")});
document.getElementById("studentForm").addEventListener("submit",e=>{
  e.preventDefault();
  const fd=new FormData(e.target);
  const groupName=fd.get("group");
  const group=groups.find(g=>g.name===groupName);
  if(group && group.students>=group.capacity){
    showToast(`${groupName} guruhi to‘la (${group.capacity}/${group.capacity})`);
    return;
  }
  students.unshift({
    name:fd.get("name"),phone:fd.get("phone"),group:groupName,parent:"",
    paymentStatus:"pending",dueDate:"2026-11-25",color:"#e7ecff",text:"#6178b6"
  });
  if(group) group.students+=1;
  save();
  localStorage.setItem("repetitorGroups",JSON.stringify(groups));
  renderStudents();renderGroups();renderAttendance();renderPayments();renderGrades();modal.classList.add("hidden");e.target.reset();
  showToast("Yangi o‘quvchi qo‘shildi");
});
document.getElementById("studentSearch").addEventListener("input",e=>{
  const q=e.target.value.toLowerCase();
  document.querySelectorAll("#allStudents tr").forEach((row,i)=>{row.style.display=students[i].name.toLowerCase().includes(q)||students[i].group.toLowerCase().includes(q)?"":"none"});
});
document.getElementById("attendanceTable").addEventListener("click",e=>{
  if(currentRole!=="teacher") return;
  if(!e.target.matches(".attendance-toggle button"))return;
  const wrap=e.target.parentElement;wrap.querySelectorAll("button").forEach(b=>b.className="");e.target.className=`selected ${e.target.dataset.status}`;
});
document.getElementById("saveAttendance").addEventListener("click",()=>showToast("Davomat saqlandi"));
function showToast(text){const t=document.getElementById("toast");t.textContent=text;t.classList.remove("hidden");setTimeout(()=>t.classList.add("hidden"),2200)}

document.getElementById("logoutBtn").addEventListener("click",()=>{
  if(!confirm("Tizimdan chiqmoqchimisiz?")) return;
  try {
    localStorage.removeItem("repetitorSession");
    sessionStorage.removeItem("repetitorSession");
  } catch (e) {}
  location.replace("login.html");
});
document.getElementById("addPaymentBtn").addEventListener("click",()=>showToast("Yangi to‘lovni qayd etish oynasi"));
document.getElementById("addHomeworkBtn").addEventListener("click",()=>showToast("Uyga vazifa qo‘shish oynasi"));
document.getElementById("addGradeBtn").addEventListener("click",()=>showToast("Baho qo‘yish oynasi"));

renderStudents();renderGroups();renderAttendance();renderPayments();renderGrades();renderSchedule();renderHomework();
applyRole(currentRole);
