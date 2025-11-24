const state={token:null,page:1,limit:20,filters:{},pollId:null}
const qs=(o)=>Object.entries(o).filter(([_,v])=>v!==undefined&&v!==null&&v!=='').map(([k,v])=>`${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')
const api=async(path,opts={})=>{const headers={'Content-Type':'application/json'};if(state.token)headers.Authorization=`Bearer ${state.token}`;const res=await fetch(`/api${path}`,{...opts,headers});if(!res.ok)throw new Error(await res.text());return res.json()}
const select=(s)=>document.querySelector(s)
const show=(el,visible)=>{el.hidden=!visible}
let APP_TZ='America/Sao_Paulo'
let APP_FORMAT='DD/MM/YYYY HH:mm'
const fmtDate=(s)=>{if(!s)return'';const d=new Date(s);const parts=new Intl.DateTimeFormat('en-GB',{timeZone:APP_TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(d);const get=(t)=>parts.find(p=>p.type===t)?.value||'';const dd=get('day'),mm=get('month'),yy=get('year'),hh=get('hour'),mi=get('minute');if(APP_FORMAT.includes('YYYY-MM-DD'))return `${yy}-${mm}-${dd} ${hh}:${mi}`;return `${dd}/${mm}/${yy} ${hh}:${mi}`}
const isValidDateStr=(str)=>/^\d{4}-\d{2}-\d{2}$/.test(String(str||''))
const addMonths=(y,m,d,months)=>{const t=new Date(Date.UTC(y,m-1,d||1));t.setUTCMonth(t.getUTCMonth()+months);const yy=t.getUTCFullYear();const mm=String(t.getUTCMonth()+1).padStart(2,'0');const lastDay=new Date(Date.UTC(yy,t.getUTCMonth()+1,0)).getUTCDate();const dd=String(Math.min(d||1,lastDay)).padStart(2,'0');return `${yy}-${mm}-${dd}`}
const nextChargeDate=(purchase_date,plan)=>{if(!purchase_date||!isValidDateStr(purchase_date))return null;const [y,m,d]=purchase_date.split('-').map(n=>parseInt(n,10));const months=plan==='trimestral'?3:plan==='anual'?12:1;return addMonths(y,m,d,months)}

const adminUser=select('#adminUser')
const logoutBtn=select('#logoutBtn')
const authSection=select('#authSection')
const registerCard=select('#registerCard')
const loginCard=select('#loginCard')
const registerForm=select('#registerForm')
const loginForm=select('#loginForm')
const registerStatus=select('#registerStatus')
const loginStatus=select('#loginStatus')
const dashboard=select('#dashboard')
const fromDate=select('#fromDate')
const toDate=select('#toDate')
const filterButton=select('#filterButton')
const filterCampaign=select('#filterCampaign')
const filterPageUrl=select('#filterPageUrl')
const filterUserId=select('#filterUserId')
const applyFilters=select('#applyFilters')
const exportCsv=select('#exportCsv')
const eventsBody=select('#eventsBody')
const prevPage=select('#prevPage')
const nextPage=select('#nextPage')
const pageInfo=select('#pageInfo')
const searchEvents=select('#searchEvents')
const limitSelect=select('#limitSelect')
const createUserForm=select('#createUserForm')
const createUserStatus=select('#createUserStatus')
const usersBody=select('#usersBody')
const createClientForm=select('#createClientForm')
const createClientStatus=select('#createClientStatus')
const clientsBody=select('#clientsBody')
const searchClients=select('#searchClients')
const exportClientsCsv=select('#exportClientsCsv')
const metricClicks=select('#mTotalClicks')
const metricUsers=select('#mTotalUsers')
const metricPurchases=select('#mTotalPurchases')
const metricActive=select('#mActiveSubs')
let refreshTimer=null
let productsChart

let buttonsChart,dailyChart
const css=getComputedStyle(document.documentElement)
const THEME={
  primary:(css.getPropertyValue('--primary')||'#22c55e').trim(),
  accent:(css.getPropertyValue('--accent')||'#00e676').trim(),
  text:(css.getPropertyValue('--text')||'#e8ecf1').trim(),
  muted:(css.getPropertyValue('--muted')||'#a8b0bf').trim(),
  grid:'rgba(255,255,255,.08)'
}
if(window.Chart){
  Chart.defaults.color=THEME.text
  Chart.defaults.font.family='Poppins,system-ui,Segoe UI,Roboto,Arial'
  Chart.defaults.plugins.legend.labels.color=THEME.muted
}
const rgba=(hex,a=1)=>{const m=hex.replace('#','');if(m.length===3){const r=parseInt(m[0]+m[0],16),g=parseInt(m[1]+m[1],16),b=parseInt(m[2]+m[2],16);return `rgba(${r},${g},${b},${a})`}const r=parseInt(m.slice(0,2),16),g=parseInt(m.slice(2,4),16),b=parseInt(m.slice(4,6),16);return `rgba(${r},${g},${b},${a})`}
const series=[THEME.primary,THEME.accent,rgba(THEME.primary,.85),rgba(THEME.accent,.85),rgba(THEME.primary,.7),rgba(THEME.accent,.7),rgba(THEME.primary,.55),rgba(THEME.accent,.55),'#4ade80','#34d399','#10b981','#059669']

const loadStatus=async()=>{
  try{
    const cfgRes=await fetch('/api/config').catch(()=>null)
    if(cfgRes&&cfgRes.ok){const cfg=await cfgRes.json();if(cfg&&cfg.timezone)APP_TZ=cfg.timezone;if(cfg&&cfg.format)APP_FORMAT=cfg.format}
    const st=await api('/auth/status')
    show(registerCard,!st.hasUser)
    show(loginCard,st.hasUser)
    show(authSection,true)
  }catch(e){registerStatus.textContent='Erro de conexão'}
}

registerForm.addEventListener('submit',async(e)=>{
  e.preventDefault()
  registerStatus.textContent=''
  const data={username:e.target.username.value,email:e.target.email.value||null,password:e.target.password.value}
  try{await api('/auth/register',{method:'POST',body:JSON.stringify(data)});registerStatus.classList.remove('status--err');registerStatus.classList.add('status--ok');registerStatus.textContent='Criado. Faça login.';show(registerCard,false);show(loginCard,true)}catch(err){registerStatus.classList.remove('status--ok');registerStatus.classList.add('status--err');registerStatus.textContent='Falha ao criar'}
})

loginForm.addEventListener('submit',async(e)=>{
  e.preventDefault()
  loginStatus.textContent=''
  const data={username:e.target.username.value,password:e.target.password.value}
  try{const r=await api('/auth/login',{method:'POST',body:JSON.stringify(data)});state.token=r.token;localStorage.setItem('admin_token',state.token);adminUser.textContent=r.user.username;show(authSection,false);show(dashboard,true);logoutBtn.hidden=false;await loadAll();startRealtime();bindSiteControls();if(!refreshTimer){refreshTimer=setInterval(()=>{loadAll()},15000)} }catch(err){loginStatus.classList.remove('status--ok');loginStatus.classList.add('status--err');loginStatus.textContent='Credenciais inválidas'}
})

logoutBtn.addEventListener('click',()=>{state.token=null;localStorage.removeItem('admin_token');if(refreshTimer){clearInterval(refreshTimer);refreshTimer=null}location.reload()})

const buildFilters=()=>{
  const f={}
  if(fromDate.value)f.from=fromDate.value
  if(toDate.value)f.to=toDate.value
  if(filterButton.value)f.button_id=filterButton.value
  if(filterPageUrl.value)f.page_url=filterPageUrl.value
  if(filterUserId&&filterUserId.value)f.clicked_user_id=filterUserId.value
  if(filterCampaign.value)f.campaign=filterCampaign.value
  state.filters=f
}

applyFilters.addEventListener('click',async()=>{const fFrom=fromDate&&fromDate.value;const fTo=toDate&&toDate.value; if(fFrom&&fTo&&new Date(fFrom)>new Date(fTo)){const tmp=fromDate.value;fromDate.value=toDate.value;toDate.value=tmp} buildFilters();state.page=1;await loadAll()})
exportCsv.addEventListener('click',async()=>{
  buildFilters()
  const q=qs(state.filters)
  const url=`/api/events/export${q?`?${q}`:''}`
  const headers={}
  if(state.token)headers.Authorization=`Bearer ${state.token}`
  const res=await fetch(url,{headers})
  const blob=await res.blob()
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  const f=state.filters||{}
  const now=new Date()
  const ts=`${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`
  const fname=`events_${f.from||'all'}_${f.to||'all'}_${f.page_url||'all'}_${f.button_id||'all'}_${f.campaign||'all'}_${f.clicked_user_id||'all'}_${ts}`.replace(/\s+/g,'_')+`.csv`
  a.download=fname
  a.click()
})
prevPage.addEventListener('click',async()=>{if(state.page>1){state.page--;await loadAll()}})
nextPage.addEventListener('click',async()=>{state.page++;await loadAll()})

createUserForm.addEventListener('submit',async(e)=>{
  e.preventDefault()
  createUserStatus.textContent=''
  const data={username:e.target.username.value,email:e.target.email.value||null,password:e.target.password.value,role:e.target.role.value,purchase_date:e.target.purchase_date.value||null}
  if(data.purchase_date&& !isValidDateStr(data.purchase_date)){createUserStatus.classList.remove('status--ok');createUserStatus.classList.add('status--err');createUserStatus.textContent='Data inválida';return}
  try{
    await api('/users',{method:'POST',body:JSON.stringify(data)})
    createUserStatus.classList.remove('status--err')
    createUserStatus.classList.add('status--ok')
    createUserStatus.textContent='Usuário criado'
    e.target.reset()
    await loadUsers()
  }catch(err){
    createUserStatus.classList.remove('status--ok')
    createUserStatus.classList.add('status--err')
    createUserStatus.textContent='Falha ao criar'
  }
})

const renderEvents=(items,total)=>{
  eventsBody.innerHTML=''
  const term=(searchEvents&&searchEvents.value||'').toLowerCase()
  const filtered=items.filter(i=>{
    if(!term)return true
    const s=[i.button_id,i.page_url,i.campaign,JSON.stringify(i.extra_data||{})].join(' ').toLowerCase()
    return s.includes(term)
  })
  filtered.forEach(i=>{
    const tr=document.createElement('tr')
    const ex=i.extra_data||{}
    const hora=ex.ts?fmtDate(ex.ts):''
    const user=ex.visitor_id||ex.user_id||''
    const disp=ex.device_type||''
    const lang=ex.language||''
    const ref=ex.referrer||''
    const vp=((ex.viewport_w||'')+'x'+(ex.viewport_h||''))
    const ua=ex.ua||''
    const titulo=i.button_id||i.page_url||''
    const status=i.action_code||''
    tr.innerHTML=`<td>${titulo}</td><td>${fmtDate(i.created_at)}</td><td>${status}</td><td>${i.id}</td><td>${i.page_url||''}</td><td>${i.campaign||''}</td><td>${user}</td><td>${hora}</td><td>${disp}</td><td>${lang}</td><td>${ref}</td><td>${vp}</td><td>${ua}</td>`
    eventsBody.appendChild(tr)
  })
  pageInfo.textContent=`Página ${state.page}`
}

const renderUsers=(items)=>{
  usersBody.innerHTML=''
  items.forEach(u=>{
    const tr=document.createElement('tr')
    const compra=u.purchase_date?fmtDate(u.purchase_date):''
    tr.innerHTML=`<td>${u.username||''}</td><td>${u.email||''}</td><td>${u.role}</td><td>${compra}</td><td>${fmtDate(u.created_at)}</td><td><button class="btn btn--ghost" data-user-id="${u.id}">Remover</button></td>`
    usersBody.appendChild(tr)
  })
  usersBody.querySelectorAll('button[data-user-id]').forEach(btn=>{
    btn.addEventListener('click',async()=>{
      const id=btn.getAttribute('data-user-id')
      try{await api(`/users/${id}`,{method:'DELETE'});await loadUsers()}catch(e){}
    })
  })
}

const renderButtonsChart=(data)=>{
  const labels=data.map(d=>d.button_id||'')
  const values=data.map(d=>d.count)
  const ctx=document.getElementById('buttonsChart')
  if(buttonsChart)buttonsChart.destroy()
  buttonsChart=new Chart(ctx,{
    type:'bar',
    data:{
      labels:labels,
      datasets:[{
        label:'Cliques',
        data:values,
        backgroundColor:rgba(THEME.primary,.85),
        hoverBackgroundColor:rgba(THEME.accent,.85),
        borderRadius:8,
        maxBarThickness:28
      }]
    },
    options:{
      responsive:true,
      plugins:{
        legend:{display:false},
        tooltip:{callbacks:{label:(c)=>'Cliques: '+c.parsed.y}}
      },
      scales:{
        x:{grid:{color:THEME.grid},ticks:{color:THEME.muted}},
        y:{grid:{color:THEME.grid},ticks:{color:THEME.muted}}
      }
    }
  })
}

const renderProductsChart=(items)=>{
  const labels=items.map(i=>i.plan||'')
  const values=items.map(i=>i.count||0)
  const ctx=document.getElementById('productsChart')
  if(productsChart)productsChart.destroy()
  const total=values.reduce((a,b)=>a+b,0)
  const colors=values.map((_,idx)=>series[idx%series.length])
  productsChart=new Chart(ctx,{type:'pie',data:{labels:labels,datasets:[{data:values,backgroundColor:colors,borderColor:rgba(THEME.text,.12),borderWidth:1}]} ,options:{responsive:true,plugins:{legend:{display:true,position:'bottom',labels:{color:THEME.text}},tooltip:{callbacks:{label:(ctx)=>{const val=ctx.parsed;const pct=total?Math.round((val/total)*1000)/10:0;return `${ctx.label}: ${val} (${pct}%)`}}}}}})
}

const renderDailyChart=(data)=>{
  const labels=data.map(d=>d.day)
  const values=data.map(d=>d.count)
  const ctx=document.getElementById('dailyChart')
  if(dailyChart)dailyChart.destroy()
  dailyChart=new Chart(ctx,{
    type:'line',
    data:{
      labels:labels,
      datasets:[{
        label:'Cliques',
        data:values,
        borderColor:THEME.primary,
        backgroundColor:rgba(THEME.accent,.25),
        pointRadius:3,
        fill:true
      }]
    },
    options:{
      responsive:true,
      plugins:{legend:{display:false}},
      scales:{
        x:{grid:{color:THEME.grid},ticks:{color:THEME.muted}},
        y:{grid:{color:THEME.grid},ticks:{color:THEME.muted}}
      }
    }
  })
}

const loadAll=async()=>{
  const sButtons=await api('/stats/buttons')
  renderButtonsChart(sButtons.items)
  const sDaily=await api('/stats/daily')
  renderDailyChart(sDaily.items)
  const totals=await api(`/stats/summary?${qs({from:state.filters&&state.filters.from,to:state.filters&&state.filters.to})}`)
  if(metricClicks)metricClicks.textContent=totals.total_clicks||0
  if(metricUsers)metricUsers.textContent=totals.total_users||0
  if(metricPurchases)metricPurchases.textContent=totals.total_purchases||0
  if(metricActive)metricActive.textContent=totals.active_subscriptions||0
  const k1=select('#kpiClicks'),k2=select('#kpiUsers'),k3=select('#kpiPurchases'),k4=select('#kpiActive')
  if(k1)k1.textContent=totals.total_clicks||0
  if(k2)k2.textContent=totals.total_users||0
  if(k3)k3.textContent=totals.total_purchases||0
  if(k4)k4.textContent=totals.active_subscriptions||0
  const prod=await api(`/stats/products?${qs({from:state.filters&&state.filters.from,to:state.filters&&state.filters.to})}`)
  renderProductsChart(prod.items||[])
  const q={...state.filters,page:state.page,limit:state.limit}
  const ev=await api(`/events?${qs(q)}`)
  renderEvents(ev.items,ev.total)
}

const loadUsers=async()=>{
  const users=await api('/users')
  renderUsers(users.items)
}

const renderClients=(items)=>{
  clientsBody.innerHTML=''
  items.forEach(c=>{
    const tr=document.createElement('tr')
    const compra=c.purchase_date?fmtDate(c.purchase_date):''
    const prox=c.next_charge_date?fmtDate(c.next_charge_date):''
    tr.innerHTML=`<td>${c.name||''}</td><td>${c.email||''}</td><td>${c.plan||''}</td><td>${c.status||''}</td><td>${compra}</td><td>${prox}</td><td><button class="btn btn--primary" data-edit-id="${c.id}">Editar</button> <button class="btn btn--ghost" data-client-id="${c.id}">Remover</button></td>`
    clientsBody.appendChild(tr)
  })
  clientsBody.querySelectorAll('button[data-edit-id]').forEach(btn=>{
    btn.addEventListener('click',()=>{
      const id=btn.getAttribute('data-edit-id')
      const row=btn.closest('tr')
      const cells=row.querySelectorAll('td')
      const name=cells[0].textContent
      const email=cells[1].textContent
      const plan=cells[2].textContent
      const status=cells[3].textContent
      const purchase=cells[4].textContent
      const next=cells[5].textContent
      row.innerHTML=`<td><input value="${name}"></td><td><input value="${email}"></td><td><select><option value="mensal">mensal</option><option value="trimestral">trimestral</option><option value="anual">anual</option></select></td><td><select><option value="ativo">ativo</option><option value="pendente">pendente</option><option value="cancelado">cancelado</option></select></td><td><input type="date" value=""></td><td><input type="date" value=""></td><td><button class="btn btn--primary" data-save-id="${id}">Salvar</button> <button class="btn btn--ghost" data-cancel-id="${id}">Cancelar</button></td>`
      const selects=row.querySelectorAll('select')
      selects[0].value=plan||'mensal'
      selects[1].value=status||'ativo'
      const saveBtn=row.querySelector('button[data-save-id]')
      const cancelBtn=row.querySelector('button[data-cancel-id]')
      saveBtn.addEventListener('click',async()=>{
        const inputs=row.querySelectorAll('input')
        const newName=inputs[0].value
        const newEmail=inputs[1].value
        const newPlan=selects[0].value
        const pd=inputs[2].value||null
        if(pd&& !isValidDateStr(pd)){return}
        const ncd=(inputs[3].value)||nextChargeDate(pd,newPlan)
        const newStatus=selects[1].value
        const body={name:newName,email:newEmail,plan:newPlan,purchase_date:pd,next_charge_date:ncd,status:newStatus}
        try{await api(`/clients/${id}`,{method:'PUT',body:JSON.stringify(body)});await loadClients()}catch(e){}
      })
      cancelBtn.addEventListener('click',()=>{loadClients()})
    })
  })
  clientsBody.querySelectorAll('button[data-client-id]').forEach(btn=>{
    btn.addEventListener('click',async()=>{
      const id=btn.getAttribute('data-client-id')
      try{await api(`/clients/${id}`,{method:'DELETE'});await loadClients()}catch(e){}
    })
  })
}

const loadClients=async()=>{
  const qParam=searchClients&&searchClients.value?`?${qs({q:searchClients.value})}`:''
  const res=await api(`/clients${qParam}`)
  renderClients(res.items)
}

const tryAutoLogin=async()=>{
  const t=localStorage.getItem('admin_token')
  if(!t){await loadStatus();return}
  state.token=t
  try{const test=await api('/stats/buttons');adminUser.textContent='Conectado';show(authSection,false);show(dashboard,true);logoutBtn.hidden=false;renderButtonsChart(test.items);const sDaily=await api('/stats/daily');renderDailyChart(sDaily.items);await loadUsers();await loadClients();const ev=await api(`/events?${qs({page:state.page,limit:state.limit})}`);renderEvents(ev.items,ev.total);startRealtime();bindSiteControls();if(!refreshTimer){refreshTimer=setInterval(()=>{loadAll()},15000)}}catch(e){localStorage.removeItem('admin_token');await loadStatus()}
}

searchEvents&&searchEvents.addEventListener('input',()=>{const q={...state.filters,page:state.page,limit:state.limit};api(`/events?${qs(q)}`).then(ev=>renderEvents(ev.items,ev.total)).catch(()=>{})})
limitSelect&&limitSelect.addEventListener('change',()=>{state.limit=parseInt(limitSelect.value,10)||20;state.page=1;loadAll()})

tryAutoLogin()
document.addEventListener('DOMContentLoaded',()=>{if(state.token)loadUsers()})
if(createClientForm){
  createClientForm.addEventListener('submit',async(e)=>{
    e.preventDefault()
    createClientStatus.textContent=''
    const plan=e.target.plan.value
    const pd=e.target.purchase_date.value||null
    if(pd&& !isValidDateStr(pd)){createClientStatus.classList.remove('status--ok');createClientStatus.classList.add('status--err');createClientStatus.textContent='Data inválida';return}
    const ncd=(e.target.next_charge_date&&e.target.next_charge_date.value)||nextChargeDate(pd,plan)
    const data={name:e.target.name.value,email:e.target.email.value,phone:e.target.phone.value,plan:plan,purchase_date:pd,status:e.target.status.value,notes:e.target.notes.value,next_charge_date:ncd}
    try{await api('/clients',{method:'POST',body:JSON.stringify(data)});createClientStatus.classList.remove('status--err');createClientStatus.classList.add('status--ok');createClientStatus.textContent='Cliente criado';e.target.reset();await loadClients()}catch(err){createClientStatus.classList.remove('status--ok');createClientStatus.classList.add('status--err');createClientStatus.textContent='Falha ao criar'}
  })
}

searchClients&&searchClients.addEventListener('input',()=>{loadClients()})
exportClientsCsv&&exportClientsCsv.addEventListener('click',async()=>{
  const res=await api(`/clients?${qs({q:searchClients&&searchClients.value||'' , limit:200})}`)
  const rows=res.items||[]
  const header=['nome','email','telefone','plano','status','compra','proxima','observacoes']
  const esc=(v)=>{const s=v==null?'':String(v);return '"'+s.replace(/"/g,'""')+'"'}
  const csv=[header.join(','),...rows.map(r=>[esc(r.name),esc(r.email),esc(r.phone),esc(r.plan),esc(r.status),esc(r.purchase_date),esc(r.next_charge_date),esc(r.notes)].join(','))].join('\n')
  const blob=new Blob([csv],{type:'text/csv;charset=utf-8'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  const term=(searchClients&&searchClients.value||'').trim().replace(/\s+/g,'_')||'all'
  const now=new Date()
  const ts=`${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`
  a.download=`clientes_${term}_${ts}.csv`
  a.click()
})

const eventsCard=document.querySelector('.events-card')
const toggleEventsView=document.getElementById('toggleEventsView')
let eventsCollapsed=true
const applyEventsCollapsed=()=>{
  if(!eventsCard||!toggleEventsView)return
  eventsCard.classList.toggle('card--collapsed',eventsCollapsed)
  toggleEventsView.textContent=eventsCollapsed?'Expandir':'Recolher'
  toggleEventsView.setAttribute('aria-expanded',String(!eventsCollapsed))
}
applyEventsCollapsed()
toggleEventsView&&toggleEventsView.addEventListener('click',()=>{eventsCollapsed=!eventsCollapsed;applyEventsCollapsed()})

function startRealtime(){
  try{
    const es=new EventSource(`/api/events/stream?token=${encodeURIComponent(state.token||'')}`)
    es.addEventListener('event',(ev)=>{
      try{
        const d=JSON.parse(ev.data)
        const k1=select('#kpiClicks'),m1=metricClicks
        const isClick=(d.action_code==='click'||d.button_id)
        if(isClick&&k1){const cur=parseInt(k1.textContent||'0',10)||0;const val=cur+1;k1.textContent=String(val);if(m1)m1.textContent=String(val)}
      }catch{}
    })
  }catch{}
}

function bindSiteControls(){
  const form=select('#siteControlForm')
  const statusEl=select('#siteControlStatus')
  if(form){
    form.addEventListener('submit',async(e)=>{
      e.preventDefault()
      const fd=new FormData(form)
      const action=String(fd.get('action')||'')
      const selector=String(fd.get('selector')||'')
      const valueRaw=fd.get('value')
      const attrsRaw=fd.get('attrs')
      let value=valueRaw
      if(action==='toggle_visibility'){
        value=/^(true|1|on|yes)$/i.test(String(valueRaw||''))
      }
      let attrs=null
      if(attrsRaw){try{attrs=JSON.parse(String(attrsRaw))}catch{}}
      try{
        const url=`/api/live/broadcast?token=${encodeURIComponent(state.token||'')}`
        const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,selector,value,attrs})})
        if(!res.ok)throw new Error('bad')
        statusEl&&statusEl.classList.remove('status--err')
        statusEl&&statusEl.classList.add('status--ok')
        statusEl&&(statusEl.textContent='Enviado')
      }catch(err){
        statusEl&&statusEl.classList.remove('status--ok')
        statusEl&&statusEl.classList.add('status--err')
        statusEl&&(statusEl.textContent='Falha ao enviar')
      }
    })
  }
  const heroBtn=select('#quickHeroTitle')
  heroBtn&&heroBtn.addEventListener('click',async()=>{
    const url=`/api/live/broadcast?token=${encodeURIComponent(state.token||'')}`
    await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'update_text',selector:'.hero__title',value:'Assista tudo com estabilidade e qualidade'})})
  })
  const headerCta=select('#quickHeaderCta')
  headerCta&&headerCta.addEventListener('click',async()=>{
    const url=`/api/live/broadcast?token=${encodeURIComponent(state.token||'')}`
    await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'update_text',selector:'.header__cta',value:'Teste Grátis'})})
  })
  const toggleBlog=select('#toggleBlog')
  let blogShown=true
  toggleBlog&&toggleBlog.addEventListener('click',async()=>{
    blogShown=!blogShown
    const url=`/api/live/broadcast?token=${encodeURIComponent(state.token||'')}`
    await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'toggle_visibility',selector:'#blog',value:blogShown})})
  })
}
