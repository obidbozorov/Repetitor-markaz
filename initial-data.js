// Shared initial data and one-time browser-storage migration.
(function(root) {
  function initialState(values={}, now=new Date()) {
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
    const month=today.slice(0,7);
    const uid=()=>globalThis.crypto.randomUUID();
    const read=(key,fallback)=>Array.isArray(values[key])?values[key]:fallback;
  const defaults=[
    {name:'Ingliz tili A1',teacher:'Aziza Karimova',capacity:30,days:['Du','Chor','Jum'],start:'14:00',room:'101'},
    {name:'Matematika 9-sinf',teacher:'Sardor Qodirov',capacity:25,days:['Sesh','Pay','Shan'],start:'16:00',room:'203'},
    {name:'Rus tili B1',teacher:'Nodira Raximova',capacity:25,days:['Du','Chor','Jum'],start:'18:00',room:'102'},
    {name:'IELTS 7.0',teacher:'Bekzod Olimov',capacity:20,days:['Sesh','Pay'],start:'15:30',room:'201'},
    {name:'Kimyo 10-sinf',teacher:'Dilshod Hamidov',capacity:24,days:['Du','Chor','Shan'],start:'17:00',room:'204'},
    {name:'Informatika',teacher:'Jamshid Saidov',capacity:20,days:['Sesh','Pay'],start:'19:00',room:'205'}
  ];
  let state;
  state=values.repetitorDataV3;
  if(!state || !['students','groups','attendance','grades','homework','payments'].every(k=>Array.isArray(state[k]))) {
    const groups=read('repetitorGroups',defaults).map((g,i)=>({...g,id:g.id||`group-${i}`,days:g.days||defaults.find(d=>d.name===g.name)?.days||['Du','Chor','Jum'],start:g.start||g.time?.match(/\d{2}:\d{2}/)?.[0]||'14:00',room:g.room||'101',fee:g.fee||450000}));
    const students=read('repetitorStudents',[
      {name:'Malika Karimova',phone:'+998 90 123 45 67',group:'Ingliz tili A1',parent:'Dilnoza Karimova',paymentStatus:'paid'},
      {name:'Sardor Aliyev',phone:'+998 91 234 56 78',group:'Matematika 9-sinf',parent:'',paymentStatus:'pending'},
      {name:'Nodira Usmonova',phone:'+998 93 345 67 89',group:'Rus tili B1',parent:'',paymentStatus:'debt'},
      {name:'Akmal Toshyev',phone:'+998 94 456 78 90',group:'IELTS 7.0',parent:'',paymentStatus:'paid'}
    ]).map((s,i)=>({...s,id:s.id||`student-${i}`,groupId:groups.find(g=>g.name===s.group)?.id||'',fee:450000,dueDate:s.dueDate||`${month}-10`}));
    state={groups,students,attendance:[],grades:[],homework:[],payments:students.filter(s=>s.paymentStatus==='paid').map(s=>({id:uid(),studentId:s.id,amount:s.fee,date:today,month:s.dueDate.slice(0,7),note:'Boshlang‘ich to‘lov'}))};
  }

    return state;
  }
  if(typeof module==='object')module.exports=initialState;
  else root.initialState=initialState;
})(globalThis);
