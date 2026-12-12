'use strict';

const live = Boolean(window.google?.script?.run);
const $ = (id) => document.getElementById(id);
const workspace = $('workspace');
const money = (cents) => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(cents / 100);
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const statusText = (value) => String(value).replaceAll('_', ' ');
const sydneyDate = new Intl.DateTimeFormat('sv-SE', {timeZone:'Australia/Sydney', year:'numeric', month:'2-digit', day:'2-digit'});
const statuses = ['received', 'diagnosing', 'in_progress', 'waiting_parts', 'completed', 'collected', 'cancelled'];
const pages = {
  home: ['Store overview', 'Sales, repairs and stock at a glance'],
  checkout: ['Checkout', 'Find products and take cash or record an EFTPOS payment'],
  repairs: ['Repair orders', 'Create jobs, find devices and update progress'],
  customers: ['Customers', 'Find and add customer details'],
  coverage: ['Coverage & warranties', 'Register products and look up existing coverage'],
  keys: ['Key cutting', 'Record jobs and track pickup'],
  stock: ['Inventory', 'Find products by name, SKU or barcode'],
  sales: ['Sales history', 'Look up receipts and review store sales'],
};
const demoProducts = [
  {sku:'CASE', barcode:'1000001', name:'Phone case', category:'Accessories', price_cents:2495, stock:6, reorder:2, kind:'product'},
  {sku:'CABLE', barcode:'1000002', name:'USB-C cable', category:'Accessories', price_cents:1995, stock:2, reorder:2, kind:'product'},
  {sku:'KEY', barcode:'', name:'Standard key cut', category:'Services', price_cents:1200, stock:0, reorder:0, kind:'service'},
  {sku:'GLASS', barcode:'1000003', name:'Screen protector', category:'Accessories', price_cents:2995, stock:10, reorder:3, kind:'product'},
];
const blank = () => ({products:structuredClone(demoProducts), customers:[], repairs:[], coverage:[], keys:[], sales:[]});
let model = blank();
let profile, staffCode, receipt, pendingSale;
let page = 'home';
let cart = new Map();
let busy = false;

const shopKeyStorage = 'star-service.checkout-access.v1';
let shopKey;
if (live) {
  try { shopKey = localStorage.getItem(shopKeyStorage); }
  catch { shopKey = null; }
  const unlock = $('shop-access');
  unlock.hidden = false;
  unlock.open = !shopKey;
  $('forget-shop').addEventListener('click', () => {
    shopKey = null;
    try { localStorage.removeItem(shopKeyStorage); } catch {}
    $('shop-key').value = '';
    unlock.open = true;
    $('shop-key').focus();
  });
}

$('connection').textContent = live ? 'Google Sheets workspace' : 'Demo · sample data only';
$('login-help').textContent = live ? 'Enter your four-digit staff ID. The owner sets up this browser before its first sale.' : 'Try 1001 for the demo owner or 1002 for the demo cashier. Demo records reset on reload.';
document.querySelectorAll('nav button').forEach((button) => { button.disabled = true; });

function message(text = '', error = false) {
  $('notice').textContent = text;
  $('notice').hidden = !text;
  $('notice').classList.toggle('error', error);
}

function rpc(...args) {
  return new Promise((resolve, reject) => {
    google.script.run.withSuccessHandler(resolve).withFailureHandler(reject).request(...args);
  });
}

function parseCash(value) {
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(value.trim());
  return match ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) : null;
}

async function getData(action, payload = {}) {
  if (live) return rpc(action, staffCode, payload, shopKey);
  if (action === 'open') {
    const names = {'1001':'Demo owner','1002':'Demo cashier'};
    if (!names[staffCode]) throw new Error('Use sample code 1001 or 1002.');
    return {profile:{name:names[staffCode], code:staffCode, role:staffCode === '1001' ? 'owner' : 'staff'}, model};
  }
  if (action === 'sale') {
    const previous = model.sales.find((sale) => sale.id === payload.id);
    if (previous) return {receipt:previous, model};
    const lines = payload.lines.map(({sku, quantity}) => {
      const product = model.products.find((candidate) => candidate.sku === sku);
      if (product.kind === 'product' && quantity > product.stock) throw new Error('Insufficient stock.');
      return {sku, quantity, name:product.name, unit_cents:product.price_cents};
    });
    for (const {sku, quantity} of lines) {
      const product = model.products.find((candidate) => candidate.sku === sku);
      if (product.kind === 'product') product.stock -= quantity;
    }
    const total = saleTotal(payload.method, lines.reduce((sum, line) => sum + line.quantity * line.unit_cents, 0));
    const sale = {id:payload.id, created_at:new Date().toISOString(), total_cents:total, paid_cents:payload.method === 'cash' ? payload.paid : total, change_cents:payload.method === 'cash' ? payload.paid - total : 0, method:payload.method, staff_code:staffCode, lines};
    model.sales.push(sale);
    return {receipt:sale, model};
  }
  const entries = model[payload.section];
  if (action === 'status') {
    entries.find((entry) => entry.id === payload.id).status = payload.status;
  } else {
    entries.push({...payload.fields, id:payload.id, created_at:new Date().toISOString(), status:payload.section === 'coverage' ? 'active' : 'received'});
  }
  return {model};
}

function newId() {
  return crypto.randomUUID();
}

async function perform(button, operation) {
  if (busy) return;
  busy = true;
  button.disabled = true;
  message();
  try { await operation(); }
  catch (error) { message(error.message || 'Could not complete the request. Try again.', true); }
  finally { busy = false; if (button.id === "finish" && button.isConnected) refreshPayment(); else button.disabled = false; }
}

$('login-form').addEventListener('submit', (event) => {
  event.preventDefault();
  perform(event.submitter, async () => {
    staffCode = $('staff-code').value;
    if (live && $('shop-key').value.trim()) shopKey = $('shop-key').value.trim();
    const data = await getData('open');
    if (live) {
      try { localStorage.setItem(shopKeyStorage, shopKey); }
      catch { /* Keep the key for this tab if browser storage is unavailable. */ }
      $('shop-key').value = '';
      $('shop-access').open = false;
    }
    profile = data.profile;
    model = data.model;
    $('staff').textContent = profile.name + ' · ' + profile.code;
    $('signout').hidden = false;
    $('login').hidden = true;
    workspace.hidden = false;
    document.querySelectorAll('nav button').forEach((button) => { button.disabled = false; });
    show('home');
  });
});
$('signout').addEventListener('click', () => {
  if (!live) { location.reload(); return; }
  if (busy || pendingSale) {
    message('Finish or retry the current sale before signing out.', true);
    return;
  }
  profile = staffCode = receipt = undefined;
  cart.clear();
  model = blank();
  workspace.replaceChildren();
  workspace.hidden = true;
  $('staff').textContent = '';
  $('signout').hidden = true;
  $('login-form').reset();
  $('login').hidden = false;
  document.querySelectorAll('nav button').forEach((button) => { button.disabled = true; });
  message();
  $('staff-code').focus();
});

function show(next) {
  if (busy && next !== 'home') return;
  page = next;
  document.querySelectorAll('nav button').forEach((button) => {
    button.classList.toggle('active', button.dataset.page === page);
    if (button.dataset.page === page) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  });
  render();
}

function render() {
  const [title, description] = pages[page];
  workspace.innerHTML = '<header class="banner"><div><h1>' + title + '</h1><p>' + description + '</p></div>' + (page === 'home' ? '<button data-page="checkout">Start a sale →</button>' : '') + '</header><div id="view"></div>';
  if (page === 'home') {
    const day = (value) => new Date(value).toLocaleDateString('en-AU', {timeZone:'Australia/Sydney'});
    const sales = model.sales.filter((sale) => day(sale.created_at) === day(Date.now()));
    const open = model.repairs.filter((repair) => !['collected','cancelled'].includes(repair.status)).length;
    const low = model.products.filter((p) => p.kind === 'product' && p.stock <= p.reorder).length;
    $('view').innerHTML = '<div class="metrics">' + [['Today’s sales',money(sales.reduce((sum,sale)=>sum+sale.total_cents,0))],['Open repair orders',open],['Low-stock products',low]].map(([label,value])=>'<article class="panel metric"><p>'+label+'</p><strong>'+value+'</strong></article>').join('') + '</div><h2>Shop shortcuts</h2><div class="tiles">' + ['repairs','customers','coverage','keys','stock','sales'].map((key)=>'<button class="tile" data-page="'+key+'"><strong>'+pages[key][0]+'</strong><span>'+pages[key][1]+'</span></button>').join('') + '</div>';
  } else if (page === 'checkout') renderCheckout();
  else if (['stock','sales'].includes(page)) renderReadOnly();
  else renderRecords();
}

function listRows(records, format) {
  return records.length ? records.map((record) => '<li>'+format(record)+'</li>').join('') : '<li><p>No matching records.</p></li>';
}

function searchable(records, keys, format) {
  const update = () => {
    const query = $('search').value.trim().toLowerCase();
    const filtered = records.filter((record) => keys.some((key) => String(record[key] ?? '').toLowerCase().includes(query)));
    $('results').innerHTML = listRows(filtered, format);
  };
  $('search').addEventListener('input', update);
  update();
}

function renderReadOnly() {
  const stock = page === 'stock';
  $('view').innerHTML = '<section class="panel"><label for="search">'+(stock?'Product, SKU or barcode':'Receipt, payment method or staff code')+'</label><input id="search" type="search"><ul class="rows" id="results"></ul></section>';
  const entries = stock ? model.products : [...model.sales].reverse();
  searchable(entries, stock ? ['name','sku','barcode'] : ['id','method','staff_code'], record => stock
    ? '<div class="row"><div><strong>'+escapeHtml(record.name)+'</strong><small>'+escapeHtml(record.sku)+' · '+escapeHtml(record.category)+'</small></div><div>'+money(record.price_cents)+' <span class="pill">'+(record.kind === 'service'?'Service':escapeHtml(record.stock)+' in stock')+'</span></div></div>'
    : '<div class="row"><div><strong>'+escapeHtml(record.id)+'</strong><small>'+escapeHtml(record.created_at)+' · Staff '+escapeHtml(record.staff_code)+'</small></div><div>'+money(record.total_cents)+' <span class="pill">'+escapeHtml(record.method)+'</span></div></div>');
}

const recordForms = {
  customers: {heading:'Add customer', fields:[['name','Name','text',true],['email','Email','email'],['phone','Phone','tel']]},
  repairs: {heading:'New repair order',fields:[['customer_id','Customer','customer',true],['device','Device','text',true],['device_id','Serial or IMEI','text'],['issue','Reported issue','text',true]]},
  coverage: {heading:'Register coverage',fields:[['customer_id','Customer','customer',true],['product','Product or plan','text',true],['device_id','Serial or IMEI','text'],['receipt','Receipt number','text'],['expires','Expiry date','date',true]]},
  keys: {heading:'New key cutting job',fields:[['customer_id','Customer','customer',true],['key_type','Key type','text',true],['quantity','Quantity','number',true]]},
};

function renderRecords() {
  const section = page;
  const definition = recordForms[section];
  const records = model[section].map(row=>({...row, customer:model.customers.find(c=>c.id===row.customer_id)?.name ?? ''})).reverse();
  const fields = definition.fields.map(([name,label,type,required]) => '<div><label for="field-'+name+'">'+label+'</label>'+(type==='customer'
    ? '<select id="field-'+name+'" name="'+name+'" required><option value="">Select a customer</option>'+model.customers.map(c=>'<option value="'+escapeHtml(c.id)+'">'+escapeHtml(c.name)+'</option>').join('')+'</select>'
    : '<input id="field-'+name+'" name="'+name+'" type="'+type+'" '+(type==='number'?'min="1" max="1000"':'maxlength="200"')+(required?' required':'')+'>')+'</div>').join('');
  $('view').innerHTML = '<div class="split"><section class="panel"><label for="search">Search records</label><input type="search" id="search"><ul id="results" class="rows"></ul></section><form class="panel" id="record"><h2>'+definition.heading+'</h2><div class="form-grid">'+fields+'<div class="wide"><button class="primary">Save record</button></div></div></form></div>';
  searchable(records, ['id','name','email','phone','customer','device','device_id','product','receipt','key_type','status'], (row) => {
    const name = row.name || row.device || row.product || row.key_type;
    const details = [row.customer,row.email,row.phone,row.device_id,row.issue,row.receipt,row.expires,row.quantity && 'Qty '+row.quantity].filter(Boolean).map(escapeHtml).join(' · ');
    const actions = ['repairs','keys'].includes(section) ? '<select aria-label="Update status for '+escapeHtml(name)+'" data-status="'+escapeHtml(row.id)+'">'+statuses.map(s=>'<option value="'+s+'"'+(s===row.status?' selected':'')+'>'+statusText(s)+'</option>').join('')+'</select>' : section === 'coverage' ? '<span class="pill">'+(row.expires < sydneyDate.format(new Date())?'Expired':'Active')+'</span>' : '';
    return '<div class="row"><div><strong>'+escapeHtml(name)+'</strong><small>'+details+'</small></div><div>'+actions+'</div></div>';
  });
  $('record').addEventListener('submit', event=>{
    event.preventDefault();
    const form = event.currentTarget;
    perform(event.submitter, async()=>{
      form.dataset.requestId ||= newId();
      const data = await getData('record', {section, id:form.dataset.requestId, fields:Object.fromEntries(new FormData(form))});
      model = data.model;
      render();
      message('Record saved.');
    });
  });
  $('results').addEventListener('change', event=>{
    const control = event.target;
    if (!control.dataset.status) return;
    perform(control,async()=>{
      const data=await getData('status',{section,id:control.dataset.status,status:control.value});
      model=data.model;
      render();
      message('Status updated.');
    });
  });
}

function renderCheckout() {
  if (receipt) {
    const subtotal = receipt.lines.reduce((sum,line)=>sum+line.quantity*line.unit_cents,0);
    const rounding = subtotal!==receipt.total_cents ? '<p>Cash rounding '+money(receipt.total_cents-subtotal)+'</p>' : '';
    const received = receipt.method === 'cash' ? '<p>Cash received '+money(receipt.paid_cents)+' · Change '+money(receipt.change_cents)+'</p>' : '';
    $('view').innerHTML = '<section class="panel"><h2>Sale recorded</h2><p>Receipt '+escapeHtml(receipt.id)+' · Staff '+escapeHtml(receipt.staff_code)+'</p><ul class="rows">'+listRows(receipt.lines,line=>'<div class="row"><span>'+line.quantity+' × '+escapeHtml(line.name)+'</span><strong>'+money(line.quantity*line.unit_cents)+'</strong></div>')+'</ul><div class="cart-total"><span>Total paid by '+escapeHtml(receipt.method)+'</span><strong>'+money(receipt.total_cents)+'</strong></div>'+rounding+received+'<div class="receipt-actions"><button data-action="print">Print receipt</button><button class="primary" data-action="new">Start another sale</button></div></section>';
    return;
  }
  $('view').innerHTML = '<div class="split"><section class="panel catalog"><form class="toolbar" id="scan"><label for="search">Scan or search</label><input id="search" type="search" placeholder="Name, SKU or barcode"><button>Add scan</button></form><ul class="rows" id="results"></ul></section><form class="panel" id="cart"><h2>Current sale</h2><ul class="rows" id="cart-lines"></ul><div class="cart-total"><span>Total</span><strong id="total"></strong></div><fieldset><legend>Payment method</legend><label><input type="radio" name="method" value="cash" checked> Cash</label><label><input type="radio" name="method" value="card"> Card</label></fieldset><label id="cash-label">Cash received (AUD)<input id="cash" inputmode="decimal" autocomplete="off"></label><label id="card-label" hidden><input id="approval" type="checkbox"> '+(live?'Payment approved on EFTPOS terminal':'Simulate EFTPOS approval')+'</label><p id="change" aria-live="polite"></p><button id="finish" class="primary" type="submit">Record sale</button></form></div>';
  searchable(model.products,['name','sku','barcode'],p=>'<div class="row"><div><strong>'+escapeHtml(p.name)+'</strong><small>'+escapeHtml(p.sku)+' · '+escapeHtml(p.category)+'</small></div><div class="end"><span>'+money(p.price_cents)+'</span><button data-add="'+escapeHtml(p.sku)+'" '+(p.kind==='product'&&p.stock===0?'disabled':'')+'>Add</button></div></div>');
  $('scan').addEventListener('submit',event=>{
    event.preventDefault();
    const term=$('search').value.trim().toLowerCase();
    const item=model.products.find(p=>term && [p.sku,p.barcode].some(v=>String(v).toLowerCase()===term));
    if (!item) { message('Scan a barcode or choose a product from the list.',true); return; }
    updateCart(item.sku,1);
    $('search').value='';
    $('search').dispatchEvent(new Event('input'));
  });
  $('cart').addEventListener('input', refreshPayment);
  $('cart').addEventListener('submit',event=>{
    event.preventDefault();
    perform(event.submitter,async()=>{
      const method=new FormData($('cart')).get('method');
      const payload=pendingSale ?? {id:newId(),method,expectedTotal:saleTotal(method,cartTotal()),paid:parseCash($('cash').value),approved:$('approval').checked,lines:[...cart].map(([sku,quantity])=>({sku,quantity}))};
      pendingSale=payload;
      try {
        const data=await getData('sale',payload);
        receipt=data.receipt;
        model=data.model;
        cart.clear();
        pendingSale=null;
        render();
      } catch(error) {
        if (String(error.message).includes('REJECTED:')) pendingSale=null;
        throw error;
      } finally {
        if ($('finish')) {
          refreshPayment();
          $('finish').textContent=pendingSale?'Retry same sale':'Record sale';
        }
      }
    });
  });
  updateCartView();
  $('finish').textContent=pendingSale?'Retry same sale':'Record sale';
}

function cartTotal() {
  return [...cart].reduce((sum,[sku,qty])=>sum+model.products.find(p=>p.sku===sku).price_cents*qty,0);
}

function saleTotal(method, subtotal) {
  return method === 'cash' ? Math.round(subtotal / 5) * 5 : subtotal;
}

function refreshPayment() {
  const cash=new FormData($('cart')).get('method')==='cash';
  const paid=parseCash($('cash').value);
  const total=saleTotal(cash ? 'cash' : 'card', cartTotal());
  $('cash-label').hidden=!cash;
  $('card-label').hidden=cash;
  const rounding=total-cartTotal();
  $('total').textContent=money(total);
  $('total').title=rounding ? 'Includes cash rounding of '+money(rounding) : '';
  $('change').textContent=cash&&paid!==null&&total>0?(paid>=total?'Change ':'Still due ')+money(Math.abs(paid-total)):'';
  $('finish').disabled=!pendingSale && (!total || (cash ? paid===null || paid<total : !$('approval').checked));
  if (pendingSale) $('change').textContent='The previous result is uncertain. Retry the same sale before changing the cart or taking another payment.';
}

function updateCartView() {
  $('cart-lines').innerHTML=listRows([...cart],([sku,qty])=>{
    const p=model.products.find(product=>product.sku===sku);
    return '<div class="row"><span>'+qty+' × '+escapeHtml(p.name)+'</span><span>'+money(p.price_cents*qty)+'</span><button type="button" data-remove="'+escapeHtml(sku)+'">Remove one</button></div>';
  });
  refreshPayment();
}

function updateCart(sku, delta) {
  if (busy || pendingSale) return;
  const p=model.products.find(product=>product.sku===sku);
  const next=(cart.get(sku)||0)+delta;
  if (p.kind==='product' && next>p.stock) { message('No more stock available for '+p.name+'.',true); return; }
  if (next>0) cart.set(sku,next);
  else cart.delete(sku);
  $('approval').checked=false;
  message();
  updateCartView();
}

document.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if (!button || !profile) return;
  const {page:next,add,remove,action}=button.dataset;
  if (next) { message(); show(next); }
  if (add) updateCart(add,1);
  if (remove) updateCart(remove,-1);
  if (action==='print') window.print();
  if (action==='new') { receipt=null; render(); }
});
