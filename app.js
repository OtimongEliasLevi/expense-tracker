const API_URL = "http://localhost:5000/api";

const SESSION_KEY = "ledger_token";

const Store = {

  token(){
    return localStorage.getItem(SESSION_KEY);
  },

  setSession(token){
    localStorage.setItem(SESSION_KEY, token);
  },

  clearSession(){
    localStorage.removeItem(SESSION_KEY);
  },


  async register(user){

    const response = await fetch(`${API_URL}/auth/register`,{
      method:"POST",
      headers:{
        "Content-Type":"application/json"
      },
      body:JSON.stringify(user)
    });

    const data = await response.json();

    if(!response.ok){
      throw new Error(data.message || "Registration failed");
    }

    return data;
  },


  async login(email,password){

    const response = await fetch(`${API_URL}/auth/login`,{
      method:"POST",
      headers:{
        "Content-Type":"application/json"
      },
      body:JSON.stringify({
        email,
        password
      })
    });


    const data = await response.json();


    if(!response.ok){
      throw new Error(data.message || "Login failed");
    }


    return data;
  },


  async getMe(){

    const response = await fetch(`${API_URL}/auth/me`,{
      headers:{
        Authorization:`Bearer ${this.token()}`
      }
    });


    const data = await response.json();


    if(!response.ok){
      throw new Error("Session expired");
    }


    return data;

  }

};

/* ---------------------------------------------------------------
   App state
   --------------------------------------------------------------- */
let currentUser = null; // {name,email,password,currency,transactions}
let editingTxId = null;
let sortState = { key: "date", dir: "desc" };
let page = 1;
const PAGE_SIZE = 8;

/* ---------------------------------------------------------------
   Helpers
   --------------------------------------------------------------- */
function uid(){ return Math.random().toString(36).slice(2,10); }
function fmtMoney(n){
  const cur = currentUser?.currency || "$";
  const v = Number(n || 0);
  return `${cur}${v.toLocaleString(undefined,{minimumFractionDigits:2, maximumFractionDigits:2})}`;
}
function todayISO(){ return new Date().toISOString().slice(0,10); }
function monthKey(dateStr){ return dateStr.slice(0,7); }

function persist(){
  return;
}

/* ---------------------------------------------------------------
   AUTH
   --------------------------------------------------------------- */
const authScreen = document.getElementById("auth-screen");
const appEl = document.getElementById("app");

document.querySelectorAll(".auth-tab").forEach(tab=>{
  tab.addEventListener("click", ()=>{
    document.querySelectorAll(".auth-tab").forEach(t=>t.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById("login-form").classList.toggle("hidden", tab.dataset.tab!=="login");
    document.getElementById("register-form").classList.toggle("hidden", tab.dataset.tab!=="register");
  });
});

document.getElementById("register-form").addEventListener("submit", async e=>{
  e.preventDefault();
  const name = document.getElementById("register-name").value.trim();
  const email = document.getElementById("register-email").value.trim();
  const password = document.getElementById("register-password").value;
  const errEl = document.getElementById("register-error");
  errEl.textContent = "";
  if(password.length < 6){ errEl.textContent = "Password must be at least 6 characters."; return; }
  try{
    const data = await Store.register({
      name,
      email,
      password
    });

    Store.setSession(data.token);

    const user = await Store.getMe();

    boot(user);
  }catch(err){ 
    errEl.textContent = err.message; 
  }
});

document.getElementById("login-form").addEventListener("submit", async e=>{
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;
  const errEl = document.getElementById("login-error");
  errEl.textContent = "";
  try{
    const data = await Store.login(email,password);

    Store.setSession(data.token);

    const user = await Store.getMe();

    boot(user);
  }catch(err){
    errEl.textContent = err.message;
  }
});

document.getElementById("logout-btn").addEventListener("click", ()=>{
  Store.clearSession();
  currentUser = null;
  appEl.classList.add("hidden");
  authScreen.classList.remove("hidden");
});

function boot(user){
  currentUser = user;
  authScreen.classList.add("hidden");
  appEl.classList.remove("hidden");
  document.getElementById("user-name-label").textContent = user.name;
  document.getElementById("user-email-label").textContent = user.email;
  document.getElementById("user-avatar").textContent = user.name.charAt(0).toUpperCase();
  document.getElementById("settings-name").value = user.name;
  document.getElementById("settings-email").value = user.email;
  document.getElementById("settings-currency").value = user.currency || "$";
  populateCategoryFilter();
  document.getElementById("report-month").value = todayISO().slice(0,7);
  renderAll();
}

// Auto-login if a session already exists
(function initSession(){

  const token = Store.token();

  if(token){

    Store.getMe()
    .then(user=>{
      boot(user);
    })
    .catch(()=>{
      Store.clearSession();
    });

  }

})();

/* ---------------------------------------------------------------
   THEME
   --------------------------------------------------------------- */
const THEME_KEY = "ledger_theme";
function applyTheme(t){
  document.documentElement.setAttribute("data-theme", t);
  localStorage.setItem(THEME_KEY, t);
}
applyTheme(localStorage.getItem(THEME_KEY) || "light");
document.getElementById("theme-toggle").addEventListener("click", ()=>{
  const cur = document.documentElement.getAttribute("data-theme");
  applyTheme(cur === "dark" ? "light" : "dark");
  renderAll(); // chart colors depend on theme
});

/* ---------------------------------------------------------------
   NAVIGATION
   --------------------------------------------------------------- */
const viewTitles = {
  dashboard:"Dashboard", transactions:"Transactions", reports:"Monthly report",
  charts:"Charts", settings:"Settings"
};
document.querySelectorAll(".nav-item").forEach(btn=>{
  btn.addEventListener("click", ()=> switchView(btn.dataset.view));
});
document.querySelectorAll("[data-goto]").forEach(btn=>{
  btn.addEventListener("click", ()=> switchView(btn.dataset.goto));
});
function switchView(view){
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active", b.dataset.view===view));
  document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active", v.id===`view-${view}`));
  document.getElementById("view-title").textContent = viewTitles[view];
  if(view==="charts") renderCharts();
  if(view==="reports") renderReport();
  if(view==="transactions") renderTransactionsTable();
}
document.getElementById("view-date").textContent = new Date().toLocaleDateString(undefined,{weekday:"long", year:"numeric", month:"long", day:"numeric"});

/* ---------------------------------------------------------------
   MODAL — Add / edit transaction
   --------------------------------------------------------------- */
const modalBackdrop = document.getElementById("modal-backdrop");
const txForm = document.getElementById("transaction-form");
let currentTxType = "Expense";

function openModal(tx=null){
  editingTxId = tx ? tx.id : null;
  document.getElementById("modal-title").textContent = tx ? "Edit transaction" : "New transaction";
  document.getElementById("tx-error").textContent = "";
  currentTxType = tx ? tx.type : "Expense";
  setTypeToggle(currentTxType);
  document.getElementById("tx-id").value = tx?.id || "";
  document.getElementById("tx-title").value = tx?.title || "";
  document.getElementById("tx-amount").value = tx?.amount ?? "";
  document.getElementById("tx-date").value = tx?.date || todayISO();
  document.getElementById("tx-notes").value = tx?.notes || "";
  populateCategorySelect(currentTxType, tx?.category);
  modalBackdrop.classList.remove("hidden");
}
function closeModal(){ modalBackdrop.classList.add("hidden"); }

document.getElementById("add-transaction-btn").addEventListener("click", ()=> openModal());
document.getElementById("modal-close").addEventListener("click", closeModal);
document.getElementById("tx-cancel").addEventListener("click", closeModal);
modalBackdrop.addEventListener("click", e=>{ if(e.target === modalBackdrop) closeModal(); });

document.querySelectorAll(".type-opt").forEach(btn=>{
  btn.addEventListener("click", ()=>{
    currentTxType = btn.dataset.type;
    setTypeToggle(currentTxType);
    populateCategorySelect(currentTxType);
  });
});
function setTypeToggle(type){
  document.querySelectorAll(".type-opt").forEach(b=> b.classList.toggle("active", b.dataset.type===type));
}
function populateCategorySelect(type, selected){
  const sel = document.getElementById("tx-category");
  sel.innerHTML = "";
  CATEGORIES[type].forEach(c=>{
    const opt = document.createElement("option");
    opt.value = c; opt.textContent = c;
    if(c === selected) opt.selected = true;
    sel.appendChild(opt);
  });
}
function populateCategoryFilter(){
  const sel = document.getElementById("filter-category");
  sel.innerHTML = '<option value="all">All categories</option>';
  [...CATEGORIES.Income, ...CATEGORIES.Expense].forEach(c=>{
    const opt = document.createElement("option");
    opt.value = c; opt.textContent = c;
    sel.appendChild(opt);
  });
}

txForm.addEventListener("submit", async e=>{
  e.preventDefault();
  const title = document.getElementById("tx-title").value.trim();
  const amount = parseFloat(document.getElementById("tx-amount").value);
  const category = document.getElementById("tx-category").value;
  const date = document.getElementById("tx-date").value;
  const notes = document.getElementById("tx-notes").value.trim();
  const errEl = document.getElementById("tx-error");

  if(!(amount > 0)){ errEl.textContent = "Amount must be a positive number."; return; }
  if(!date){ errEl.textContent = "Please choose a date."; return; }

  try{

    const response = await fetch(`${API_URL}/transactions`,{
      method:"POST",
      headers:{
        "Content-Type":"application/json",
        Authorization:`Bearer ${Store.token()}`
      },
      body:JSON.stringify({
        title,
        amount,
        category,
        date,
        notes,
        type:currentTxType
      })
    });

    const data = await response.json();

    if(!response.ok){
      throw new Error(data.message || "Failed");
    }

    currentUser.transactions.push(data);

    closeModal();

    renderAll();

  }catch(err){

    errEl.textContent = err.message;

  }
});

/* ---------------------------------------------------------------
   DERIVED DATA
   --------------------------------------------------------------- */
function totals(list = currentUser.transactions){
  let income=0, expense=0;
  list.forEach(t=> t.type==="Income" ? income += t.amount : expense += t.amount);
  return {income, expense, balance: income-expense};
}
function thisMonthExpenses(){
  const mk = todayISO().slice(0,7);
  return currentUser.transactions
    .filter(t=> t.type==="Expense" && monthKey(t.date)===mk)
    .reduce((s,t)=> s+t.amount, 0);
}
function sortedByDate(list){
  return [...list].sort((a,b)=> a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/* ---------------------------------------------------------------
   RENDER — Dashboard
   --------------------------------------------------------------- */
function renderDashboard(){
  const t = totals();
  document.getElementById("stat-income").textContent = fmtMoney(t.income);
  document.getElementById("stat-expense").textContent = fmtMoney(t.expense);
  document.getElementById("stat-balance").textContent = fmtMoney(t.balance);
  document.getElementById("stat-month").textContent = fmtMoney(thisMonthExpenses());

  const recent = [...currentUser.transactions]
    .sort((a,b)=> b.date.localeCompare(a.date))
    .slice(0,6);
  const tbody = document.querySelector("#recent-table tbody");
  tbody.innerHTML = "";
  document.getElementById("recent-empty").classList.toggle("hidden", recent.length>0);
  recent.forEach(tx=>{
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="mono">${tx.date}</td>
      <td>${escapeHtml(tx.title)}</td>
      <td><span class="cat-pill">${tx.category}</span></td>
      <td class="right mono ${tx.type==="Income"?"amount-income":"amount-expense"}">
        ${tx.type==="Income"?"+":"−"}${fmtMoney(tx.amount)}
      </td>`;
    tbody.appendChild(tr);
  });

  renderMiniBarChart(t);
}

function escapeHtml(str){
  const d = document.createElement("div");
  d.textContent = str;
  return d.innerHTML;
}

/* ---------------------------------------------------------------
   RENDER — Transactions table (search / filter / sort / paginate)
   --------------------------------------------------------------- */
const filterEls = {
  search: document.getElementById("filter-search"),
  type: document.getElementById("filter-type"),
  category: document.getElementById("filter-category"),
  from: document.getElementById("filter-date-from"),
  to: document.getElementById("filter-date-to"),
  min: document.getElementById("filter-amount-min"),
  max: document.getElementById("filter-amount-max"),
};
Object.values(filterEls).forEach(el=> el.addEventListener("input", ()=>{ page=1; renderTransactionsTable(); }));
document.getElementById("filter-reset").addEventListener("click", ()=>{
  Object.values(filterEls).forEach(el=> el.value = el.tagName==="SELECT" ? el.options[0].value : "");
  page = 1;
  renderTransactionsTable();
});
document.querySelectorAll('[data-sort]').forEach(th=>{
  th.addEventListener("click", ()=>{
    const key = th.dataset.sort;
    sortState.dir = (sortState.key===key && sortState.dir==="asc") ? "desc" : "asc";
    sortState.key = key;
    renderTransactionsTable();
  });
});

function getFilteredTransactions(){
  return currentUser.transactions.filter(t=>{
    if(filterEls.search.value && !t.title.toLowerCase().includes(filterEls.search.value.toLowerCase())) return false;
    if(filterEls.type.value!=="all" && t.type!==filterEls.type.value) return false;
    if(filterEls.category.value!=="all" && t.category!==filterEls.category.value) return false;
    if(filterEls.from.value && t.date < filterEls.from.value) return false;
    if(filterEls.to.value && t.date > filterEls.to.value) return false;
    if(filterEls.min.value && t.amount < parseFloat(filterEls.min.value)) return false;
    if(filterEls.max.value && t.amount > parseFloat(filterEls.max.value)) return false;
    return true;
  });
}

function renderTransactionsTable(){
  let list = getFilteredTransactions();

  // running balance is computed against full chronological history first
  const runningMap = {};
  let bal = 0;
  sortedByDate(currentUser.transactions).forEach(t=>{
    bal += t.type==="Income" ? t.amount : -t.amount;
    runningMap[t.id] = bal;
  });

  list.sort((a,b)=>{
    let av=a[sortState.key], bv=b[sortState.key];
    if(sortState.key==="amount"){ av=a.amount; bv=b.amount; }
    if(av<bv) return sortState.dir==="asc"? -1:1;
    if(av>bv) return sortState.dir==="asc"? 1:-1;
    return 0;
  });

  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  page = Math.min(page, totalPages);
  const pageItems = list.slice((page-1)*PAGE_SIZE, page*PAGE_SIZE);

  const tbody = document.querySelector("#transactions-table tbody");
  tbody.innerHTML = "";
  document.getElementById("transactions-empty").classList.toggle("hidden", list.length>0);

  pageItems.forEach(tx=>{
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="mono">${tx.date}</td>
      <td>${escapeHtml(tx.title)}</td>
      <td><span class="cat-pill">${tx.category}</span></td>
      <td>${tx.type}</td>
      <td class="right mono ${tx.type==="Income"?"amount-income":"amount-expense"}">
        ${tx.type==="Income"?"+":"−"}${fmtMoney(tx.amount)}
      </td>
      <td class="right mono">${fmtMoney(runningMap[tx.id])}</td>
      <td>
        <div class="row-actions">
          <button class="icon-btn" data-edit="${tx.id}" title="Edit">✎</button>
          <button class="icon-btn" data-del="${tx.id}" title="Delete">🗑</button>
        </div>
      </td>`;
    tbody.appendChild(tr);
  });

  tbody.querySelectorAll("[data-edit]").forEach(b=>{
    b.addEventListener("click", ()=> openModal(currentUser.transactions.find(t=>t.id===b.dataset.edit)));
  });
  tbody.querySelectorAll("[data-del]").forEach(b=>{
    b.addEventListener("click", ()=>{
      if(confirm("Delete this transaction? This can't be undone.")){
        currentUser.transactions = currentUser.transactions.filter(t=>t.id!==b.dataset.del);
        persist();
        renderAll();
      }
    });
  });

  renderPagination(totalPages);
}

function renderPagination(totalPages){
  const el = document.getElementById("pagination");
  el.innerHTML = "";
  for(let i=1;i<=totalPages;i++){
    const b = document.createElement("button");
    b.textContent = i;
    b.classList.toggle("active", i===page);
    b.addEventListener("click", ()=>{ page=i; renderTransactionsTable(); });
    el.appendChild(b);
  }
}

document.getElementById("export-csv").addEventListener("click", ()=>{
  const rows = [["Date","Title","Category","Type","Amount"]];
  getFilteredTransactions().forEach(t=> rows.push([t.date,t.title,t.category,t.type,t.amount]));
  const csv = rows.map(r=> r.map(v=> `"${String(v).replace(/"/g,'""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], {type:"text/csv"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `transactions-${todayISO()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});

/* ---------------------------------------------------------------
   RENDER — Monthly report
   --------------------------------------------------------------- */
document.getElementById("report-month").addEventListener("change", renderReport);
function renderReport(){
  const mk = document.getElementById("report-month").value || todayISO().slice(0,7);
  const list = currentUser.transactions.filter(t=> monthKey(t.date)===mk);
  const t = totals(list);
  document.getElementById("report-income").textContent = fmtMoney(t.income);
  document.getElementById("report-expense").textContent = fmtMoney(t.expense);
  document.getElementById("report-savings").textContent = fmtMoney(t.income - t.expense);
  document.getElementById("report-rate").textContent = t.income>0 ? `${Math.round((t.expense/t.income)*100)}%` : "—";

  const byCat = {};
  list.filter(t=>t.type==="Expense").forEach(t=> byCat[t.category] = (byCat[t.category]||0) + t.amount);
  const tbody = document.querySelector("#report-category-table tbody");
  tbody.innerHTML = "";
  const entries = Object.entries(byCat).sort((a,b)=> b[1]-a[1]);
  entries.forEach(([cat, amt])=>{
    const tr = document.createElement("tr");
    tr.innerHTML = `<td><span class="cat-pill">${cat}</span></td><td class="right mono">${fmtMoney(amt)}</td><td class="right mono">${t.expense>0 ? Math.round((amt/t.expense)*100):0}%</td>`;
    tbody.appendChild(tr);
  });
  if(entries.length===0){
    tbody.innerHTML = `<tr><td colspan="3" class="empty-state">No expenses recorded for this month.</td></tr>`;
  }
}

/* ---------------------------------------------------------------
   CHARTS
   --------------------------------------------------------------- */
let miniBarChart, pieChart, barChart, lineChart;
function themeColors(){
  const dark = document.documentElement.getAttribute("data-theme")==="dark";
  return {
    grid: dark ? "#33423A" : "#DAD4C4",
    text: dark ? "#9CAA9E" : "#5B6B63",
    teal:"#4F8C7A", rust:"#B5473C", gold:"#C9A24B", forest:"#3E7C64"
  };
}

function renderMiniBarChart(t){
  const c = themeColors();
  const ctx = document.getElementById("chart-mini-bar");
  const data = {
    labels:["Income","Expense"],
    datasets:[{ data:[t.income, t.expense], backgroundColor:[c.teal, c.rust], borderRadius:6, maxBarThickness:70 }]
  };
  if(miniBarChart){ miniBarChart.data = data; miniBarChart.update(); return; }
  miniBarChart = new Chart(ctx, {
    type:"bar", data,
    options:{ plugins:{legend:{display:false}}, scales:{
      x:{grid:{display:false}, ticks:{color:c.text}},
      y:{grid:{color:c.grid}, ticks:{color:c.text}}
    }, responsive:true, maintainAspectRatio:true }
  });
}

function renderCharts(){
  const c = themeColors();
  const catTotals = {};
  currentUser.transactions.filter(t=>t.type==="Expense").forEach(t=>{
    catTotals[t.category] = (catTotals[t.category]||0) + t.amount;
  });
  const palette = ["#B5473C","#C9A24B","#4F8C7A","#3E7C64","#8C6A4F","#6A5ACD","#B08968","#7A9B76"];
  const pieCtx = document.getElementById("chart-pie");
  const pieData = {
    labels:Object.keys(catTotals),
    datasets:[{ data:Object.values(catTotals), backgroundColor:palette }]
  };
  if(pieChart) pieChart.destroy();
  pieChart = new Chart(pieCtx, {
    type:"doughnut", data:pieData,
    options:{ plugins:{legend:{position:"bottom", labels:{color:c.text}}} }
  });

  // last 6 months income vs expense
  const months = [];
  const now = new Date();
  for(let i=5;i>=0;i--){
    const d = new Date(now.getFullYear(), now.getMonth()-i, 1);
    months.push(d.toISOString().slice(0,7));
  }
  const incomeSeries = months.map(mk=> currentUser.transactions.filter(t=>t.type==="Income"&&monthKey(t.date)===mk).reduce((s,t)=>s+t.amount,0));
  const expenseSeries = months.map(mk=> currentUser.transactions.filter(t=>t.type==="Expense"&&monthKey(t.date)===mk).reduce((s,t)=>s+t.amount,0));
  const barCtx = document.getElementById("chart-bar");
  if(barChart) barChart.destroy();
  barChart = new Chart(barCtx, {
    type:"bar",
    data:{ labels:months, datasets:[
      {label:"Income", data:incomeSeries, backgroundColor:c.teal, borderRadius:5},
      {label:"Expense", data:expenseSeries, backgroundColor:c.rust, borderRadius:5}
    ]},
    options:{ plugins:{legend:{labels:{color:c.text}}}, scales:{
      x:{grid:{display:false}, ticks:{color:c.text}}, y:{grid:{color:c.grid}, ticks:{color:c.text}}
    }}
  });

  // balance over time (cumulative, chronological)
  const chron = sortedByDate(currentUser.transactions);
  let running = 0;
  const balPoints = chron.map(t=>{
    running += t.type==="Income" ? t.amount : -t.amount;
    return {x:t.date, y:Math.round(running*100)/100};
  });
  const lineCtx = document.getElementById("chart-line");
  if(lineChart) lineChart.destroy();
  lineChart = new Chart(lineCtx, {
    type:"line",
    data:{ labels:balPoints.map(p=>p.x), datasets:[{
      label:"Balance", data:balPoints.map(p=>p.y), borderColor:c.gold, backgroundColor:"rgba(201,162,75,0.15)",
      fill:true, tension:0.25, pointRadius:2
    }]},
    options:{ plugins:{legend:{display:false}}, scales:{
      x:{grid:{display:false}, ticks:{color:c.text, maxTicksLimit:8}}, y:{grid:{color:c.grid}, ticks:{color:c.text}}
    }}
  });
}

/* ---------------------------------------------------------------
   SETTINGS
   --------------------------------------------------------------- */
document.getElementById("profile-form").addEventListener("submit", e=>{
  e.preventDefault();
  const newEmail = document.getElementById("settings-email").value.trim();
  const oldEmail = currentUser.email;
  currentUser.name = document.getElementById("settings-name").value.trim();
  currentUser.email = newEmail;
  currentUser.currency = document.getElementById("settings-currency").value;

  const db = Store.readAllUsers();
  if(oldEmail.toLowerCase() !== newEmail.toLowerCase()){
    delete db[oldEmail.toLowerCase()];
  }
  db[newEmail.toLowerCase()] = currentUser;
  Store.writeAllUsers(db);
  Store.setSession(newEmail);

  document.getElementById("user-name-label").textContent = currentUser.name;
  document.getElementById("user-email-label").textContent = currentUser.email;
  document.getElementById("user-avatar").textContent = currentUser.name.charAt(0).toUpperCase();
  const saved = document.getElementById("profile-saved");
  saved.classList.remove("hidden");
  setTimeout(()=> saved.classList.add("hidden"), 2000);
  renderAll();
});

document.getElementById("clear-data-btn").addEventListener("click", ()=>{
  if(confirm("This will permanently delete every transaction for this account. Continue?")){
    currentUser.transactions = [];
    persist();
    renderAll();
  }
});

/* ---------------------------------------------------------------
   MASTER RENDER
   --------------------------------------------------------------- */
function renderAll(){
  renderDashboard();
  renderTransactionsTable();
  renderReport();
  if(document.getElementById("view-charts").classList.contains("active")) renderCharts();
}
