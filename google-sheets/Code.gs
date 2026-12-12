const HEADERS = {
  Staff: ['code','email','name','role','active'],
  Products: ['sku','barcode','name','category','price_cents','stock','reorder','kind'],
  Customers: ['id','created_at','name','email','phone'],
  Repairs: ['id','created_at','customer_id','device','device_id','issue','status'],
  Coverage: ['id','created_at','customer_id','product','device_id','receipt','expires','status'],
  Keys: ['id','created_at','customer_id','key_type','quantity','status'],
  Sales: ['id','created_at','staff_code','method','total_cents','paid_cents','change_cents','request_payload'],
  SaleItems: ['sale_id','sku','name','quantity','unit_cents'],
  StockMovements: ['sale_id','created_at','sku','quantity_delta','staff_code'],
};
const RECORDS = {customers:'Customers',repairs:'Repairs',coverage:'Coverage',keys:'Keys'};
const STATUSES = ['received','diagnosing','in_progress','waiting_parts','completed','collected','cancelled'];

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index').setTitle('Star Service Hub');
}

// Run from the bound spreadsheet's Apps Script editor before deployment.
function setupWorkbook_() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (!book) throw new Error('Open Apps Script from inside the intended workbook.');
  for (const [name, fields] of Object.entries(HEADERS)) {
    const sheet = book.getSheetByName(name) || book.insertSheet(name);
    if (sheet.getLastRow()) {
      verifyHeader_(sheet, fields);
      continue;
    }
    const header = sheet.getRange(1, 1, 1, fields.length);
    header.setValues([fields]).setBackground('#142b59').setFontColor('#ffffff').setFontWeight('bold');
    sheet.setFrozenRows(1);
    if (['Staff','Products','Customers','Repairs','Coverage','Keys'].includes(name)) {
      for (const [index, field] of fields.entries()) {
        if (['code','sku','barcode','phone','device_id','receipt','expires'].includes(field)) {
          sheet.getRange(2, index + 1, sheet.getMaxRows() - 1, 1).setNumberFormat('@');
        }
      }
    }
    sheet.autoResizeColumns(1, fields.length);
  }
  SpreadsheetApp.flush();
  PropertiesService.getScriptProperties().setProperty('BOOK_ID', book.getId());
}

function verifyHeader_(sheet, fields) {
  const actual = sheet.getRange(1, 1, 1, fields.length).getDisplayValues()[0];
  if (fields.some((field, index) => field !== actual[index])) {
    throw new Error('Unexpected headers in ' + sheet.getName() + '.');
  }
}

function read_(book, name) {
  const sheet = book.getSheetByName(name);
  if (!sheet) throw new Error('Missing workbook tab ' + name + '.');
  const fields = HEADERS[name];
  verifyHeader_(sheet, fields);
  const count = sheet.getLastRow() - 1;
  const rows = count ? sheet.getRange(2, 1, count, fields.length).getValues() : [];
  return {sheetId:sheet.getSheetId(), rows:rows.map((values,index)=>({
    ...Object.fromEntries(fields.map((field, column)=>[field, values[column] instanceof Date ? values[column].toISOString() : values[column]])),
    rowIndex:index+1,
  })).filter(row=>String(row[fields[0]]).trim())};
}

const LOGIN_ATTEMPT_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_FAILURE_LIMIT = 8;
const SESSION_SECONDS = 6 * 60 * 60;

function openSession_(book, code, properties, sessions) {
  const now = Date.now();
  const saved = JSON.parse(properties.getProperty('STAFF_LOGIN_FAILURES') || '{}');
  const attempt = Number(saved.until) > now ? saved : {count:0, until:now + LOGIN_ATTEMPT_WINDOW_MS};
  if (attempt.count >= LOGIN_FAILURE_LIMIT) {
    throw new Error('Too many incorrect staff IDs. Try again in a few minutes.');
  }
  let profile;
  try {
    profile = staff_(book, code);
  } catch (error) {
    if (String(error.message).startsWith('REJECTED:')) {
      attempt.count++;
      properties.setProperty('STAFF_LOGIN_FAILURES', JSON.stringify(attempt));
    }
    throw error;
  }
  const model = model_(book, profile);
  const session = Utilities.getUuid() + Utilities.getUuid();
  sessions.put('staff:' + session, code, SESSION_SECONDS);
  return {profile, model, session};
}

function staff_(book, code) {
  if (typeof code !== 'string' || !/^[0-9]{4}$/.test(code)) reject_('Enter a four-digit staff ID.');
  const rows = read_(book,'Staff').rows;
  const matches = rows.filter(row=>row.code===code);
  if (matches.length !== 1) reject_('Staff ID is unavailable.');
  const row = matches[0];
  if (!String(row.name).trim() || String(row.active).toLowerCase()!=='true' || !['owner','manager','staff'].includes(row.role)) {
    reject_('Staff ID is unavailable.');
  }
  // A short identifier on a shared checkout browser never grants owner access.
  return {name:String(row.name),code,role:'staff'};
}

function request(action, credential, payload) {
  const properties = PropertiesService.getScriptProperties();
  const sessions = CacheService.getScriptCache();
  const bookId = properties.getProperty('BOOK_ID');
  if (!bookId) throw new Error('Set up the workbook before opening the portal.');
  if (action !== 'open' && (typeof credential !== 'string' || !/^[0-9a-f-]{72}$/i.test(credential))) {
    throw new Error('Sign in with your staff ID first.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const book = SpreadsheetApp.openById(bookId);
    if (action === 'open') return openSession_(book, credential, properties, sessions);
    const key = 'staff:' + credential;
    if (action === 'close') {
      sessions.remove(key);
      return {};
    }
    const code = sessions.get(key);
    if (!code) throw new Error('Your session expired. Sign out and enter your staff ID again.');
    const profile = staff_(book, code);
    if (action==='sale') {
      const receipt=sale_(book, profile, payload);
      return {receipt,model:model_(book,profile)};
    }
    if (action==='record' || action==='status') {
      record_(book,action,payload);
      return {model:model_(book,profile)};
    }
    reject_('Unknown action.');
  } finally {
    lock.releaseLock();
  }
}

function model_(book, profile) {
  const clean = ({rowIndex, ...row}) => row;
  const model = {
    products:read_(book,'Products').rows.map(clean),
    sales:read_(book,'Sales').rows.filter(row=>profile.role!=='staff'||row.staff_code===profile.code).map(({request_payload,rowIndex,...row})=>row),
  };
  for (const [section, name] of Object.entries(RECORDS)) model[section]=read_(book,name).rows.map(clean);
  return model;
}

function reject_(message) {
  throw new Error('REJECTED: ' + message);
}

function text_(value, required=false) {
  if (typeof value!=='string' && value!==undefined) reject_('Invalid field value.');
  const result=(value||'').trim();
  if (result.length>200 || (required && !result)) reject_('Check the required fields.');
  return result;
}

function id_(value) {
  if (typeof value!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) reject_('Invalid record ID.');
  return value;
}

function integer_(value, lower, upper) {
  if (!Number.isSafeInteger(value)||value<lower||value>upper) reject_('Check the number entered.');
  return value;
}

function cells_(values) {
  return {values:values.map(value=>({userEnteredValue:typeof value==='number'?{numberValue:value}:{stringValue:String(value ?? '')}}))};
}
function append_(sheetId, values) {
  return {appendCells:{sheetId, rows:values.map(cells_),fields:'userEnteredValue'}};
}
function update_(sheetId, rowIndex, columnIndex, value) {
  return {updateCells:{start:{sheetId,rowIndex,columnIndex},rows:[cells_([value])],fields:'userEnteredValue'}};
}

function record_(book, action, payload) {
  if (!payload || !Object.prototype.hasOwnProperty.call(RECORDS,payload.section)) reject_('Invalid record type.');
  const {section, fields} = payload;
  const id=id_(payload.id);
  const table=read_(book,RECORDS[section]);
  const existing=table.rows.find(row=>row.id===id);
  let change;
  if (action==='status') {
    if (!['repairs','keys'].includes(section)||!existing||!STATUSES.includes(payload.status)) reject_('Invalid status update.');
    change=update_(table.sheetId,existing.rowIndex,HEADERS[RECORDS[section]].indexOf('status'),payload.status);
  } else {
    if (existing) return;
    if (!fields || typeof fields!=='object') reject_('Invalid record.');
    const values=[id,new Date().toISOString()];
    if (section==='customers') {
      const email=text_(fields.email);
      if (email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) reject_('Invalid email address.');
      values.push(text_(fields.name,true),email,text_(fields.phone));
    } else {
      const customer=id_(fields.customer_id);
      if (!read_(book,'Customers').rows.some(row=>row.id===customer)) reject_('Customer no longer exists.');
      values.push(customer);
      if (section==='repairs') values.push(text_(fields.device,true),text_(fields.device_id),text_(fields.issue,true),'received');
      if (section==='keys') values.push(text_(fields.key_type,true),integer_(Number(fields.quantity),1,1000),'received');
      if (section==='coverage') {
        const date=text_(fields.expires,true);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date) reject_('Invalid expiry date.');
        values.push(text_(fields.product,true),text_(fields.device_id),text_(fields.receipt),date,'active');
      }
    }
    change=append_(table.sheetId,[values]);
  }
  Sheets.Spreadsheets.batchUpdate({requests:[change]},book.getId());
}

function sale_(book, staff, payload) {
  if (!payload||!Array.isArray(payload.lines)||!payload.lines.length||payload.lines.length>100||!['cash','card'].includes(payload.method)) reject_('Invalid sale.');
  const id=id_(payload.id);
  const fingerprint=JSON.stringify([payload.method,payload.method==='cash'?payload.paid:payload.approved,payload.expectedTotal,payload.lines]);
  const sales=read_(book,'Sales');
  const items=read_(book,'SaleItems');
  const newer=sales.rows.find(row=>row.id===id);
  if (newer) {
    if (newer.staff_code!==staff.code || newer.request_payload!==fingerprint) reject_('This receipt ID already belongs to another checkout.');
    const {rowIndex,request_payload,...receipt}=newer;
    return {...receipt,lines:items.rows.filter(row=>row.sale_id===id).map(({sku,name,quantity,unit_cents})=>({sku,name,quantity,unit_cents}))};
  }
  const products=read_(book,'Products');
  const movements=read_(book,'StockMovements');
  const seen=new Set();
  const requests=[];
  const movementRows=[];
  const created_at=new Date().toISOString();
  const lines=payload.lines.map(entry=>{
    if (!entry || typeof entry.sku!=='string' || seen.has(entry.sku)) reject_('Duplicate or invalid product.');
    const product=products.rows.find(row=>row.sku===entry.sku);
    if (!product||!['product','service'].includes(product.kind)) reject_('Product unavailable.');
    seen.add(entry.sku);
    const quantity=integer_(entry.quantity,1,1000);
    const unit_cents=integer_(product.price_cents,0,100000000);
    if (product.kind==='product') {
      const remaining=integer_(product.stock,0,100000000)-quantity;
      if (remaining<0) reject_('Insufficient stock for '+product.name+'.');
      requests.push(update_(products.sheetId,product.rowIndex,HEADERS.Products.indexOf('stock'),remaining));
      movementRows.push([id,created_at,product.sku,-quantity,staff.code]);
    }
    return {sku:product.sku,name:product.name,quantity,unit_cents};
  });
  const subtotal=lines.reduce((sum,line)=>sum+line.quantity*line.unit_cents,0);
  const total_cents=payload.method==='cash' ? Math.round(subtotal/5)*5 : subtotal;
  if (total_cents<=0) reject_('The total must be greater than zero.');
  if (payload.expectedTotal!==total_cents) reject_('The price changed. Reconcile any terminal payment before starting a new sale.');
  const method=payload.method;
  if (method==='card'&&payload.approved!==true) reject_('Confirm approval on the separate EFTPOS terminal.');
  const paid_cents=method==='cash'?integer_(payload.paid,total_cents,999999999):total_cents;
  const change_cents=paid_cents-total_cents;
  requests.push(append_(sales.sheetId,[[id,created_at,staff.code,method,total_cents,paid_cents,change_cents,fingerprint]]));
  requests.push(append_(items.sheetId,lines.map(line=>[id,line.sku,line.name,line.quantity,line.unit_cents])));
  if (movementRows.length) requests.push(append_(movements.sheetId,movementRows));
  Sheets.Spreadsheets.batchUpdate({requests},book.getId());
  return {id,created_at,staff_code:staff.code,method,total_cents,paid_cents,change_cents,lines};
}
