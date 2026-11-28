'use strict';
/* POS Sparepart Motor — Versi PHP: data tersimpan di server (SQLite) lewat api.php */
const $=s=>document.querySelector(s);
const rp=n=>'Rp '+(Number(n)||0).toLocaleString('id-ID');
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const today=()=>new Date().toISOString().slice(0,10);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function defaultDB(){return{auth:null,settings:{storeName:'Toko Sparepart Motor',address:'',phone:'',footer:'Terima kasih sudah berbelanja!',logo:'',paper:58,autoPrint:false,printMethod:'system'},products:[],transactions:[],kasbon:[]};}
let DB=defaultDB();
async function api(action,data){const opt={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data||{})};const r=await fetch('api.php?action='+action,opt);let j=null;try{j=await r.json();}catch(e){}if(!j||!j.ok)throw new Error((j&&j.error)||('HTTP '+r.status));return j;}
async function apiGet(action,params){const q=new URLSearchParams(params||{}).toString();const r=await fetch('api.php?action='+action+(q?'&'+q:''));let j=null;try{j=await r.json();}catch(e){}if(!j||!j.ok)throw new Error((j&&j.error)||('HTTP '+r.status));return j;}
function save(){/* Versi PHP: setiap perubahan disimpan langsung ke server lewat api.php */}
async function bootstrap(){const j=await apiGet('bootstrap');DB.settings={...defaultDB().settings,...(j.settings||{})};DB.products=j.products||[];DB.transactions=j.transactions||[];DB.kasbon=j.kasbon||[];DB.auth={username:j.username};}
let view='dashboard', cart=[], kasirQuery='', reportRange={from:today(),to:today()}, txFilter={from:'',to:'',q:''};

function kasbonStatus(k){const sisa=k.amount-(k.paid||0);if(sisa<=0)return{lunas:true,label:'Lunas',cls:'green',sisa:0};if((k.paid||0)>0)return{lunas:false,label:'Sebagian',cls:'gray',sisa};return{lunas:false,label:'Belum Bayar',cls:'red',sisa};}
function download(name,content,type){const b=content instanceof Blob?content:new Blob([content],{type:type||'text/plain;charset=utf-8'});
  if(window.AndroidSave){const r=new FileReader();r.onload=()=>{window.AndroidSave.saveFile(name,String(r.result).split(',')[1]||'');};r.readAsDataURL(b);return;}
  const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);}
function toCSV(rows){return rows.map(r=>r.map(v=>{v=String(v??'');return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}).join(',')).join('\n');}

/* ---------- AUTH ---------- */
function renderAuth(mode){
  $('#app').innerHTML=`<div class="auth-wrap"><div class="auth-card">
  <h1 style="text-align:center">🏍️ POS Sparepart Motor</h1>
  <p class="small" style="text-align:center">${mode==='setup'?'Buat akun pemilik untuk pertama kali':'Masuk dengan username & kata sandi'}</p>
  <label>Username</label><input id="a-user" autocomplete="username" placeholder="mis. pemilik">
  <label>Kata Sandi</label><input id="a-pass" type="password" autocomplete="${mode==='setup'?'new-password':'current-password'}">
  ${mode==='setup'?'<label>Ulangi Kata Sandi</label><input id="a-pass2" type="password">':''}
  <div style="height:14px"></div>
  <button class="primary" style="width:100%" id="a-btn">${mode==='setup'?'Buat Akun & Masuk':'Masuk'}</button>
  <p id="a-err" style="color:#dc2626;font-size:13px"></p></div></div>`;
  $('#a-btn').onclick=async()=>{
    const u=$('#a-user').value.trim().toLowerCase(),p=$('#a-pass').value,err=$('#a-err');
    if(u.length<3){err.textContent='Username minimal 3 karakter.';return;}
    if(!/^[a-z0-9._-]+$/.test(u)){err.textContent='Username hanya boleh huruf, angka, titik, _ atau -.';return;}
    if(p.length<4){err.textContent='Kata sandi minimal 4 karakter.';return;}
    try{
      if(mode==='setup'){
        if(p!==$('#a-pass2').value){err.textContent='Ulangi kata sandi tidak sama.';return;}
        await api('setup',{username:u,password:p});
      }else{
        await api('login',{username:u,password:p});
      }
      await bootstrap();renderApp();
    }catch(e){err.textContent=e.message;}
  };
}

/* ---------- SHELL ---------- */
const MENUS=[['dashboard','📊 Dashboard'],['kasir','🧾 Kasir'],['produk','📦 Produk'],['transaksi','🕘 Transaksi'],['laporan','📈 Laporan'],['kasbon','📒 Kasbon'],['pengaturan','⚙️ Pengaturan']];
function renderApp(){
  const s=DB.settings;
  $('#app').innerHTML=`<div class="shell"><aside class="sidebar">
    <div class="logo">${s.logo?`<img src="${s.logo}" alt="">`:'<span style="font-size:28px">🏍️</span>'}<div><b>${esc(s.storeName)}</b><div class="small" style="color:#9ca3af">${esc(DB.auth?DB.auth.username:'')}</div></div></div>
    <nav>${MENUS.map(([k,l])=>`<button data-v="${k}" class="${view===k?'active':''}">${l}</button>`).join('')}</nav>
    <div style="flex:1"></div><button class="logout ghost" id="btn-logout" style="color:#e5e7eb;border-color:#4b5563">Keluar</button></aside>
    <main class="main" id="main"></main></div>`;
  document.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>{view=b.dataset.v;renderApp();});
  $('#btn-logout').onclick=async()=>{try{await api('logout',{});}catch(e){}location.reload();};
  ({dashboard:viewDashboard,kasir:viewKasir,produk:viewProduk,transaksi:viewTransaksi,laporan:viewLaporan,kasbon:viewKasbon,pengaturan:viewPengaturan})[view]();
}
function modal(html){$('#modal-root').innerHTML=`<div class="modal-bg" id="mbg"><div class="modal">${html}</div></div>`;$('#mbg').onclick=e=>{if(e.target.id==='mbg')closeModal();};}
function closeModal(){$('#modal-root').innerHTML='';}

/* ---------- DASHBOARD ---------- */
function viewDashboard(){
  const t=DB.transactions.filter(x=>x.date.slice(0,10)===today());
  const omzet=t.reduce((a,x)=>a+x.total,0);
  const profit=t.reduce((a,x)=>a+x.items.reduce((b,i)=>b+(i.sell-i.cost)*i.qty,0)- (x.discount||0),0);
  const sisaKasbon=DB.kasbon.reduce((a,k)=>a+kasbonStatus(k).sisa,0);
  $('#main').innerHTML=`<h1>Dashboard</h1>
  <div class="row">
    <div class="stat"><span class="small">Penjualan Hari Ini</span><b>${rp(omzet)}</b><span class="small">${t.length} transaksi</span></div>
    <div class="stat"><span class="small">Laba Kotor Hari Ini</span><b>${rp(profit)}</b></div>
    <div class="stat"><span class="small">Total Produk</span><b>${DB.products.length}</b><span class="small">Stok menipis (≤3): ${DB.products.filter(p=>p.stock<=3).length}</span></div>
    <div class="stat"><span class="small">Sisa Kasbon</span><b>${rp(sisaKasbon)}</b><span class="small">${DB.kasbon.filter(k=>!kasbonStatus(k).lunas).length} catatan aktif</span></div>
  </div>
  <div class="card"><h2>Transaksi Terakhir</h2>${t.length?`<table><tr><th>Invoice</th><th>Item</th><th>Total</th><th>Metode</th></tr>${t.slice(-8).reverse().map(x=>`<tr><td>${esc(x.invoice)}</td><td>${x.items.reduce((a,i)=>a+i.qty,0)}</td><td>${rp(x.total)}</td><td>${esc(x.paymentMethod)}</td></tr>`).join('')}</table>`:'<p class="small">Belum ada transaksi hari ini.</p>'}</div>`;
}

/* ---------- KASIR ---------- */
function cartTotal(){const sub=cart.reduce((a,i)=>a+i.sell*i.qty,0);const disc=Math.min(Number($('#k-disc')?.value)||0,sub);return{sub,disc,total:sub-disc};}
function viewKasir(){
  const q=kasirQuery.toLowerCase();
  const list=DB.products.filter(p=>!q||p.name.toLowerCase().includes(q)||(p.code||'').toLowerCase().includes(q)||(p.category||'').toLowerCase().includes(q));
  $('#main').innerHTML=`<h1>Kasir</h1><div class="kasir-layout">
  <div><div class="card"><label style="margin-top:0">Cari sparepart</label><input id="k-q" value="${esc(kasirQuery)}" placeholder="Nama, kode, atau kategori...">
  <div style="height:10px"></div><button class="primary" id="k-manual">+ Produk Manual</button>
  <span class="small"> untuk barang yang belum ada di data produk</span></div>
  <div class="grid">${list.map(p=>`<div class="prod-item" data-add="${p.id}"><b>${esc(p.name)}</b><div class="small">${esc(p.code||'')} • ${esc(p.category||'')} • Stok ${p.stock}</div><b style="color:#d97706">${rp(p.sell)}</b></div>`).join('')||'<p class="small">Tidak ada produk cocok.</p>'}</div></div>
  <div class="card"><h2>Keranjang</h2><div id="k-cart"></div>
  <label>Diskon (Rp)</label><input id="k-disc" type="number" min="0" value="0">
  <label>Metode Pembayaran</label><select id="k-pay"><option>Tunai</option><option>Transfer</option><option>QRIS</option><option>Kasbon</option></select>
  <label>Nama Pelanggan (wajib bila Kasbon)</label><input id="k-cust" placeholder="Nama pelanggan">
  <label>Uang Diterima (Rp)</label><input id="k-paid" type="number" min="0" value="0">
  <div class="row" style="margin-top:8px">${[20000,50000,100000].map(v=>`<button class="ghost" data-quick="${v}">${rp(v)}</button>`).join('')}<button class="ghost" data-quick="pas">Uang Pas</button></div>
  <div id="k-sum" style="margin:12px 0"></div>
  <button class="primary" style="width:100%" id="k-checkout">Bayar Sekarang</button></div></div>`;
  $('#k-q').oninput=e=>{kasirQuery=e.target.value;const pos=e.target.selectionStart;viewKasir();const el=$('#k-q');el.focus();el.setSelectionRange(pos,pos);};
  document.querySelectorAll('[data-add]').forEach(el=>el.onclick=()=>{const p=DB.products.find(x=>x.id===el.dataset.add);if(!p)return;if(p.stock<=0){alert('Stok habis.');return;}const ex=cart.find(i=>i.productId===p.id);if(ex){if(ex.qty>=p.stock){alert('Jumlah melebihi stok.');return;}ex.qty++;}else cart.push({productId:p.id,name:p.name,sell:p.sell,cost:p.cost,qty:1,manual:false});renderCart();});
  $('#k-manual').onclick=manualForm;
  document.querySelectorAll('[data-quick]').forEach(b=>b.onclick=()=>{const{total}=cartTotal();$('#k-paid').value=b.dataset.quick==='pas'?total:b.dataset.quick;renderCart();});
  $('#k-disc').oninput=renderCart;$('#k-paid').oninput=renderCart;$('#k-pay').onchange=renderCart;
  $('#k-checkout').onclick=checkout;renderCart();
}
function renderCart(){
  const box=$('#k-cart');if(!box)return;
  box.innerHTML=cart.length?cart.map((i,idx)=>`<div style="border-bottom:1px solid #eee;padding:8px 0"><b>${esc(i.name)}</b> ${i.manual?'<span class="badge">Manual</span>':''}
  <div class="row" style="align-items:center;margin-top:4px"><input type="number" min="1" value="${i.qty}" data-qty="${idx}" style="max-width:70px">
  <input type="number" min="0" value="${i.sell}" data-price="${idx}"><span>${rp(i.sell*i.qty)}</span><button class="danger" data-del="${idx}">✕</button></div></div>`).join(''):'<p class="small">Keranjang kosong.</p>';
  box.querySelectorAll('[data-qty]').forEach(el=>el.onchange=()=>{const i=cart[+el.dataset.qty];let v=Math.max(1,Number(el.value)||1);if(!i.manual){const p=DB.products.find(x=>x.id===i.productId);if(p&&v>p.stock){v=p.stock;alert('Jumlah disesuaikan dengan stok.');}}i.qty=v;renderCart();});
  box.querySelectorAll('[data-price]').forEach(el=>el.onchange=()=>{cart[+el.dataset.price].sell=Math.max(0,Number(el.value)||0);renderCart();});
  box.querySelectorAll('[data-del]').forEach(el=>el.onclick=()=>{cart.splice(+el.dataset.del,1);renderCart();});
  const{sub,disc,total}=cartTotal();const paid=Number($('#k-paid')?.value)||0;
  $('#k-sum').innerHTML=`<div>Subtotal: <b>${rp(sub)}</b></div><div>Diskon: <b>− ${rp(disc)}</b></div><div style="font-size:17px">Total: <b>${rp(total)}</b></div><div>Kembalian: <b>${rp(Math.max(0,paid-total))}</b></div>`;
}
function manualForm(){
  modal(`<h2>+ Produk Manual</h2><p class="small">Barang belum ada di data produk, tapi sudah terjual.</p>
  <label>Nama Barang</label><input id="m-name"><label>Harga Jual (Rp)</label><input id="m-sell" type="number" min="0">
  <label>Harga Modal (Rp, opsional)</label><input id="m-cost" type="number" min="0" value="0"><label>Jumlah</label><input id="m-qty" type="number" min="1" value="1">
  <label style="font-weight:400"><input type="checkbox" id="m-save" checked style="width:auto"> Simpan juga ke Data Produk (stok 0)</label>
  <div class="row" style="margin-top:14px"><button class="primary" id="m-add">Tambah ke Keranjang</button><button class="ghost" onclick="closeModal()">Batal</button></div>`);
  $('#m-add').onclick=()=>{const name=$('#m-name').value.trim(),sell=Number($('#m-sell').value)||0,cost=Number($('#m-cost').value)||0,qty=Math.max(1,Number($('#m-qty').value)||1);
    if(!name){alert('Nama barang wajib diisi.');return;}
    if(sell<=0){alert('Harga jual harus lebih dari 0.');return;}
    cart.push({productId:null,name,sell,cost,qty,manual:true,saveToCatalog:$('#m-save').checked});closeModal();renderCart();};
}
async function checkout(){
  if(!cart.length){alert('Keranjang masih kosong.');return;}
  const{sub,disc,total}=cartTotal();const method=$('#k-pay').value;const cust=$('#k-cust').value.trim();
  const paid=method==='Kasbon'?0:(Number($('#k-paid').value)||0);
  if(method==='Kasbon'&&!cust){alert('Nama pelanggan wajib diisi untuk kasbon.');return;}
  if(method!=='Kasbon'&&paid<total){alert('Uang diterima kurang dari total.');return;}
  try{
    const j=await api('transaction_create',{items:cart.map(i=>({productId:i.productId,name:i.name,sell:i.sell,cost:i.cost,qty:i.qty,manual:i.manual,saveToCatalog:!!i.saveToCatalog})),discount:disc,paymentMethod:method,paid:paid,customer:cust});
    DB.products=j.products;DB.kasbon=j.kasbon;DB.transactions.push(j.transaction);
    cart=[];kasirQuery='';viewKasir();showReceipt(j.transaction,true);
  }catch(e){alert('Transaksi gagal: '+e.message);}
}

/* ---------- STRUK ---------- */
function receiptText(tx){const s=DB.settings;const L=[];L.push(s.storeName);if(s.address)L.push(s.address);if(s.phone)L.push('Telp: '+s.phone);L.push('--------------------------------');L.push(tx.invoice);L.push(new Date(tx.date).toLocaleString('id-ID'));if(tx.customer)L.push('Pelanggan: '+tx.customer);L.push('--------------------------------');tx.items.forEach(i=>{L.push(i.name+(i.manual?' (Manual)':''));L.push(`  ${i.qty} x ${rp(i.sell)} = ${rp(i.sell*i.qty)}`);});L.push('--------------------------------');L.push('Subtotal : '+rp(tx.subtotal));if(tx.discount)L.push('Diskon   : -'+rp(tx.discount));L.push('TOTAL    : '+rp(tx.total));L.push('Metode   : '+tx.paymentMethod);if(tx.paymentMethod!=='Kasbon'){L.push('Bayar    : '+rp(tx.paid));L.push('Kembali  : '+rp(tx.change));}L.push('');L.push(s.footer);return L.join('\n');}
function buildReceiptHtml(tx,paper){const s=DB.settings;const w=paper||s.paper;const rows=tx.items.map(i=>`<tr><td>${esc(i.name)}${i.manual?' (Manual)':''}<br>${i.qty} x ${rp(i.sell)}</td><td style="text-align:right">${rp(i.sell*i.qty)}</td></tr>`).join('');
 return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page{size:${w}mm auto;margin:0}body{width:${w}mm;margin:0;padding:2mm;font-family:monospace;font-size:${w===58?11:12}px}table{width:100%;border-collapse:collapse}td{vertical-align:top;padding:1px 0}.c{text-align:center}.r{text-align:right}hr{border:0;border-top:1px dashed #000}</style></head><body>
 ${s.logo?`<div class="c"><img src="${s.logo}" style="max-width:60%;max-height:20mm"></div>`:''}<div class="c"><b>${esc(s.storeName)}</b>${s.address?`<br>${esc(s.address)}`:''}${s.phone?`<br>Telp: ${esc(s.phone)}`:''}</div><hr>
 ${esc(tx.invoice)}<br>${new Date(tx.date).toLocaleString('id-ID')}${tx.customer?`<br>Pelanggan: ${esc(tx.customer)}`:''}<hr>
 <table>${rows}</table><hr><table><tr><td>Subtotal</td><td class="r">${rp(tx.subtotal)}</td></tr>${tx.discount?`<tr><td>Diskon</td><td class="r">-${rp(tx.discount)}</td></tr>`:''}<tr><td><b>TOTAL</b></td><td class="r"><b>${rp(tx.total)}</b></td></tr><tr><td>Metode</td><td class="r">${esc(tx.paymentMethod)}</td></tr>${tx.paymentMethod!=='Kasbon'?`<tr><td>Bayar</td><td class="r">${rp(tx.paid)}</td></tr><tr><td>Kembali</td><td class="r">${rp(tx.change)}</td></tr>`:''}</table><hr><div class="c">${esc(s.footer)}</div></body></html>`;}
function printReceiptSystem(tx){if(window.AndroidPrint){window.AndroidPrint.printHtml(buildReceiptHtml(tx));return;}const ifr=document.createElement('iframe');ifr.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0';document.body.appendChild(ifr);const d=ifr.contentWindow.document;d.open();d.write(buildReceiptHtml(tx));d.close();ifr.contentWindow.focus();setTimeout(()=>{ifr.contentWindow.print();setTimeout(()=>ifr.remove(),1000);},350);}
let btDevice=null,btChar=null;
async function printReceiptBluetooth(tx){
  if(!navigator.bluetooth){alert('Web Bluetooth tidak tersedia di browser ini. Gunakan metode Printer Sistem/Epson.');printReceiptSystem(tx);return;}
  try{
    if(!btChar||!btDevice||!btDevice.gatt.connected){
      btDevice=await navigator.bluetooth.requestDevice({acceptAllDevices:true,optionalServices:[0x18f0,0xff00,'0000ff00-0000-1000-8000-00805f9b34fb','000018f0-0000-1000-8000-00805f9b34fb','49535343-fe7d-4ae5-8fa9-9fafd205e455']});
      const server=await btDevice.gatt.connect();
      let svc=null;for(const u of[0x18f0,0xff00,'0000ff00-0000-1000-8000-00805f9b34fb','000018f0-0000-1000-8000-00805f9b34fb','49535343-fe7d-4ae5-8fa9-9fafd205e455']){try{svc=await server.getPrimaryService(u);break;}catch(e){}}
      if(!svc)throw new Error('Layanan cetak printer tidak ditemukan');
      const chars=await svc.getCharacteristics();btChar=chars.find(c=>c.properties.write||c.properties.writeWithoutResponse);if(!btChar)throw new Error('Karakteristik tulis printer tidak ditemukan');
    }
    const enc=new TextEncoder();const w=DB.settings.paper===58?32:48;const lines=receiptText(tx).split('\n').map(l=>l.slice(0,w));
    let bytes=[0x1b,0x40];const body=enc.encode(lines.join('\n')+'\n\n\n');bytes=bytes.concat(Array.from(body),[0x1d,0x56,0x00]);
    for(let i=0;i<bytes.length;i+=180){await btChar.writeValue(new Uint8Array(bytes.slice(i,i+180)));}
    alert('Struk terkirim ke printer Bluetooth.');
  }catch(e){alert('Cetak Bluetooth gagal: '+e.message+'\nDialihkan ke cetak sistem.');printReceiptSystem(tx);}
}
function doPrint(tx){if(DB.settings.printMethod==='bluetooth')printReceiptBluetooth(tx);else printReceiptSystem(tx);}
function showReceipt(tx,isNew){
  modal(`<h2>Struk Penjualan</h2><pre style="white-space:pre-wrap;font-size:12px;background:#f9fafb;padding:10px;border-radius:8px">${esc(receiptText(tx))}</pre>
  <div class="row"><button class="primary" id="r-print">🖨️ Cetak Struk (${DB.settings.paper}mm)</button><button class="ghost" id="r-txt">Unduh .txt</button><button class="ghost" onclick="closeModal()">Tutup</button></div>
  <p class="small">Metode cetak saat ini: ${DB.settings.printMethod==='bluetooth'?'Bluetooth':'Printer Sistem/Epson'} — ubah di Pengaturan.</p>`);
  $('#r-print').onclick=()=>doPrint(tx);
  $('#r-txt').onclick=()=>download(tx.invoice+'.txt',receiptText(tx));
  if(isNew&&DB.settings.autoPrint)setTimeout(()=>doPrint(tx),400);
}

/* ---------- PRODUK ---------- */
function viewProduk(){
  $('#main').innerHTML=`<h1>Data Produk / Sparepart</h1>
  <div class="card"><div class="row">
    <button class="primary" id="p-add">+ Tambah Produk</button>
    <button class="ghost" id="p-template">⬇️ Template Excel</button>
    <label class="ghost" style="text-align:center;border:1px solid #d1d5db;border-radius:8px;padding:9px;margin:0;cursor:pointer">⬆️ Import Excel/CSV<input type="file" id="p-import" accept=".xlsx,.xls,.csv" hidden></label>
    <button class="ghost" id="p-export">Export CSV</button></div>
    <label>Cari produk</label><input id="p-q" placeholder="Nama, kode, kategori, merk..."></div>
  <div class="card" style="overflow:auto"><table id="p-table"></table></div>`;
  const renderT=()=>{const q=($('#p-q').value||'').toLowerCase();const list=DB.products.filter(p=>!q||[p.name,p.code,p.category,p.brand].join(' ').toLowerCase().includes(q));
    $('#p-table').innerHTML=`<tr><th>Kode</th><th>Nama</th><th>Kategori</th><th>Merk</th><th>Modal</th><th>Jual</th><th>Stok</th><th>Satuan</th><th></th></tr>`+list.map(p=>`<tr><td>${esc(p.code)}</td><td><b>${esc(p.name)}</b></td><td>${esc(p.category)}</td><td>${esc(p.brand)}</td><td>${rp(p.cost)}</td><td>${rp(p.sell)}</td><td>${p.stock<=3?'<span class="badge red">'+p.stock+'</span>':p.stock}</td><td>${esc(p.unit||'pcs')}</td><td><button class="ghost" data-edit="${p.id}">Ubah</button> <button class="danger" data-delp="${p.id}">Hapus</button></td></tr>`).join('');;
    document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>productForm(DB.products.find(x=>x.id===b.dataset.edit)));
    document.querySelectorAll('[data-delp]').forEach(b=>b.onclick=async()=>{if(!confirm('Hapus produk ini?'))return;try{await api('product_delete',{id:b.dataset.delp});DB.products=DB.products.filter(x=>x.id!==b.dataset.delp);renderT();}catch(e){alert('Hapus gagal: '+e.message);}});};
  $('#p-q').oninput=renderT;renderT();
  $('#p-add').onclick=()=>productForm(null);
  $('#p-template').onclick=()=>{const ws=XLSX.utils.aoa_to_sheet([['Kode','Nama Sparepart','Kategori','Merk','Harga Beli','Harga Jual','Stok','Satuan'],['KMP-001','Kampas Rem Depan','Rem','Honda',25000,40000,10,'pcs'],['OLI-001','Oli Mesin MPX1 0.8L','Oli','Honda',38000,50000,12,'botol'],['BSL-001','Busi NGK','Pengapian','NGK',15000,25000,20,'pcs']]);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Sparepart');const arr=XLSX.write(wb,{bookType:'xlsx',type:'array'});download('template-import-sparepart.xlsx',new Blob([arr],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));};
  $('#p-export').onclick=()=>{download('produk-sparepart.csv','\ufeff'+toCSV([['Kode','Nama Sparepart','Kategori','Merk','Harga Beli','Harga Jual','Stok','Satuan'],...DB.products.map(p=>[p.code,p.name,p.category,p.brand,p.cost,p.sell,p.stock,p.unit||'pcs'])]),'text/csv');};
  $('#p-import').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const buf=await f.arrayBuffer();const wb=XLSX.read(buf);const ws=wb.Sheets[wb.SheetNames[0]];const rows=XLSX.utils.sheet_to_json(ws,{defval:''});
    const dataRows=[];rows.slice(0,2000).forEach(r=>{const g=k=>{const key=Object.keys(r).find(x=>x.trim().toLowerCase()===k.toLowerCase());return key?r[key]:'';};const name=String(g('Nama Sparepart')||g('Nama')||'').trim();if(!name)return;dataRows.push({code:String(g('Kode')||'').trim(),name,category:String(g('Kategori')||''),brand:String(g('Merk')||''),cost:Number(g('Harga Beli'))||0,sell:Number(g('Harga Jual'))||0,stock:Number(g('Stok'))||0,unit:String(g('Satuan')||'pcs')});});
    const j=await api('products_import',{rows:dataRows});DB.products=j.products;alert(`Import selesai: ${j.added} produk baru, ${j.updated} diperbarui.`);renderT();}catch(err){alert('Import gagal: '+err.message);}};

}
function productForm(p){
  modal(`<h2>${p?'Ubah':'Tambah'} Produk</h2>
  <div class="row"><div><label>Kode</label><input id="f-code" value="${esc(p?.code||'')}"></div><div><label>Satuan</label><input id="f-unit" value="${esc(p?.unit||'pcs')}"></div></div>
  <label>Nama Sparepart</label><input id="f-name" value="${esc(p?.name||'')}">
  <div class="row"><div><label>Kategori</label><input id="f-cat" value="${esc(p?.category||'')}"></div><div><label>Merk</label><input id="f-brand" value="${esc(p?.brand||'')}"></div></div>
  <div class="row"><div><label>Harga Modal (Rp)</label><input id="f-cost" type="number" min="0" value="${p?.cost??0}"></div><div><label>Harga Jual (Rp)</label><input id="f-sell" type="number" min="0" value="${p?.sell??0}"></div><div><label>Stok</label><input id="f-stock" type="number" value="${p?.stock??0}"></div></div>
  <div class="row" style="margin-top:14px"><button class="primary" id="f-save">Simpan</button><button class="ghost" onclick="closeModal()">Batal</button></div>`);
  $('#f-save').onclick=async()=>{const name=$('#f-name').value.trim();if(!name){alert('Nama wajib diisi.');return;}
    const data={code:$('#f-code').value.trim(),name,category:$('#f-cat').value.trim(),brand:$('#f-brand').value.trim(),cost:Number($('#f-cost').value)||0,sell:Number($('#f-sell').value)||0,stock:Number($('#f-stock').value)||0,unit:$('#f-unit').value.trim()||'pcs'};
    try{const j=await api(p?'product_update':'product_create',p?{...data,id:p.id}:data);
      if(p){const i=DB.products.findIndex(x=>x.id===p.id);if(i>=0)DB.products[i]=j.product;}else DB.products.push(j.product);
      closeModal();viewProduk();}catch(e){alert('Simpan gagal: '+e.message);}};
}

/* ---------- TRANSAKSI ---------- */
function viewTransaksi(){
  $('#main').innerHTML=`<h1>Riwayat Transaksi</h1><div class="card"><div class="row">
  <div><label style="margin-top:0">Dari Tanggal</label><input type="date" id="t-from" value="${txFilter.from}"></div>
  <div><label style="margin-top:0">Sampai Tanggal</label><input type="date" id="t-to" value="${txFilter.to}"></div>
  <div><label style="margin-top:0">Cari Invoice / Pelanggan</label><input id="t-q" value="${esc(txFilter.q)}"></div></div></div>
  <div class="card" style="overflow:auto"><table id="t-table"></table></div>`;
  const renderT=()=>{txFilter={from:$('#t-from').value,to:$('#t-to').value,q:$('#t-q').value};
    const list=DB.transactions.filter(x=>(!txFilter.from||x.date.slice(0,10)>=txFilter.from)&&(!txFilter.to||x.date.slice(0,10)<=txFilter.to)&&(!txFilter.q||x.invoice.toLowerCase().includes(txFilter.q.toLowerCase())||(x.customer||'').toLowerCase().includes(txFilter.q.toLowerCase()))).slice().reverse();
    $('#t-table').innerHTML=`<tr><th>Tanggal</th><th>Invoice</th><th>Pelanggan</th><th>Item</th><th>Total</th><th>Metode</th><th></th></tr>`+list.map(x=>`<tr><td>${new Date(x.date).toLocaleString('id-ID')}</td><td>${esc(x.invoice)}</td><td>${esc(x.customer||'-')}</td><td>${x.items.reduce((a,i)=>a+i.qty,0)}</td><td>${rp(x.total)}</td><td>${esc(x.paymentMethod)}</td><td><button class="ghost" data-det="${x.id}">Detail</button> <button class="danger" data-delt="${x.id}">Hapus</button></td></tr>`).join('');;
    document.querySelectorAll('[data-det]').forEach(b=>b.onclick=()=>showReceipt(DB.transactions.find(x=>x.id===b.dataset.det),false));
    document.querySelectorAll('[data-delt]').forEach(b=>b.onclick=async()=>{const x=DB.transactions.find(t=>t.id===b.dataset.delt);if(!x||!confirm('Hapus transaksi ini? Stok produk katalog akan dikembalikan.'))return;try{const j=await api('transaction_delete',{id:x.id});DB.products=j.products;DB.transactions=DB.transactions.filter(t=>t.id!==x.id);renderT();}catch(e){alert('Hapus gagal: '+e.message);}});};
  ['t-from','t-to','t-q'].forEach(id=>$('#'+id).oninput=renderT);renderT();
}

/* ---------- LAPORAN ---------- */
function viewLaporan(){
  $('#main').innerHTML=`<h1>Laporan Penjualan</h1><div class="card"><div class="row">
  <div><label style="margin-top:0">Periode Cepat</label><select id="l-preset"><option value="hari">Hari Ini</option><option value="7">7 Hari</option><option value="bulan">Bulan Ini</option><option value="30">30 Hari</option><option value="bebas">Tanggal Bebas</option></select></div>
  <div><label style="margin-top:0">Dari</label><input type="date" id="l-from" value="${reportRange.from}"></div>
  <div><label style="margin-top:0">Sampai</label><input type="date" id="l-to" value="${reportRange.to}"></div>
  <button class="ghost" id="l-export">Export Laporan CSV</button></div></div><div id="l-body"></div>`;
  const renderL=async()=>{reportRange={from:$('#l-from').value,to:$('#l-to').value};
    try{const j=await apiGet('report',{from:reportRange.from,to:reportRange.to});
    const omzet=j.total,profit=j.profit,txs=j.transactions,top=j.top,days=j.perDay;const max=Math.max(1,...days.map(d=>d.total));
    $('#l-body').innerHTML=`<div class="row"><div class="stat"><span class="small">Total Penjualan</span><b>${rp(omzet)}</b></div><div class="stat"><span class="small">Laba Kotor</span><b>${rp(profit)}</b></div><div class="stat"><span class="small">Jumlah Transaksi</span><b>${j.count}</b></div></div>
    <div class="card"><h2>Penjualan per Hari</h2>${days.length?days.map(d=>`<div class="bar-row"><span style="width:82px">${d.date}</span><div class="bar" style="height:${Math.max(6,Math.round(d.total/max*60))}px"></div><span>${rp(d.total)}</span></div>`).join(''):'<p class="small">Tidak ada data pada periode ini.</p>'}</div>
    <div class="card"><h2>Sparepart Terlaris</h2><table><tr><th>Produk</th><th>Terjual</th><th>Nilai</th></tr>${top.map(v=>`<tr><td>${esc(v.name)}</td><td>${v.qty}</td><td>${rp(v.total)}</td></tr>`).join('')||'<tr><td colspan="3">Tidak ada data.</td></tr>'}</table></div>`;
    $('#l-export').onclick=()=>{download('laporan-penjualan.csv','\ufeff'+toCSV([['Tanggal','Invoice','Pelanggan','Metode','Total'],...txs.map(x=>[x.date,x.invoice,x.customer||'',x.paymentMethod,x.total])]),'text/csv');};
    }catch(e){$('#l-body').innerHTML='<p class="small">Gagal memuat laporan: '+esc(e.message)+'</p>';}};
  $('#l-preset').onchange=e=>{const v=e.target.value;const now=new Date();const iso=d=>d.toISOString().slice(0,10);
    if(v==='hari'){reportRange={from:today(),to:today()};}
    if(v==='7'){const d=new Date(now);d.setDate(d.getDate()-6);reportRange={from:iso(d),to:today()};}
    if(v==='30'){const d=new Date(now);d.setDate(d.getDate()-29);reportRange={from:iso(d),to:today()};}
    if(v==='bulan'){reportRange={from:iso(new Date(now.getFullYear(),now.getMonth(),1)),to:today()};}
    $('#l-from').value=reportRange.from;$('#l-to').value=reportRange.to;renderL();};
  $('#l-from').oninput=renderL;$('#l-to').oninput=renderL;renderL();
}

/* ---------- KASBON ---------- */
function viewKasbon(){
  $('#main').innerHTML=`<h1>Catatan Kasbon</h1><div class="card"><button class="primary" id="kb-add">+ Tambah Kasbon Manual</button>
  <span class="small"> Kasbon dari transaksi Kasir (metode Kasbon) tercatat otomatis.</span></div>
  <div class="card" style="overflow:auto"><table><tr><th>Pelanggan</th><th>Tanggal</th><th>Jatuh Tempo</th><th>Jumlah</th><th>Terbayar</th><th>Sisa</th><th>Status</th><th></th></tr>
  ${DB.kasbon.map(k=>{const st=kasbonStatus(k);const overdue=!st.lunas&&k.due&&k.due<today();return`<tr><td><b>${esc(k.customer)}</b><div class="small">${esc(k.note||'')}</div></td><td>${esc(k.date)}</td><td>${overdue?'<span class="badge red">Lewat: '+esc(k.due)+'</span>':esc(k.due||'-')}</td><td>${rp(k.amount)}</td><td>${rp(k.paid||0)}</td><td><b>${rp(st.sisa)}</b></td><td><span class="badge ${st.cls}">${st.label}</span></td><td>${st.lunas?'':'<button class="primary" data-pay="'+k.id+'">Bayar/Cicil</button>'} <button class="danger" data-delkb="${k.id}">Hapus</button></td></tr>`;}).join('')||'<tr><td colspan="8">Belum ada catatan kasbon.</td></tr>'}</table></div>`;
  $('#kb-add').onclick=()=>{modal(`<h2>Tambah Kasbon</h2><label>Nama Pelanggan</label><input id="kb-name"><label>Telepon</label><input id="kb-phone"><label>Jumlah Kasbon (Rp)</label><input id="kb-amt" type="number" min="0"><label>Tanggal</label><input id="kb-date" type="date" value="${today()}"><label>Jatuh Tempo</label><input id="kb-due" type="date"><label>Catatan</label><input id="kb-note">
  <div class="row" style="margin-top:14px"><button class="primary" id="kb-save">Simpan</button><button class="ghost" onclick="closeModal()">Batal</button></div>`);
    $('#kb-save').onclick=async()=>{const c=$('#kb-name').value.trim(),a=Number($('#kb-amt').value)||0;if(!c||a<=0){alert('Nama dan jumlah (>0) wajib diisi.');return;}try{const j=await api('kasbon_create',{customer:c,phone:$('#kb-phone').value.trim(),amount:a,date:$('#kb-date').value||today(),due:$('#kb-due').value,note:$('#kb-note').value.trim()});DB.kasbon=j.kasbon_list;closeModal();viewKasbon();}catch(e){alert('Simpan gagal: '+e.message);}};};
  document.querySelectorAll('[data-pay]').forEach(b=>b.onclick=()=>{const k=DB.kasbon.find(x=>x.id===b.dataset.pay);const st=kasbonStatus(k);
    modal(`<h2>Bayar Kasbon — ${esc(k.customer)}</h2><p>Sisa hutang: <b>${rp(st.sisa)}</b></p><label>Jumlah Bayar (Rp)</label><input id="pay-amt" type="number" min="0" value="${st.sisa}">
    <div class="row" style="margin-top:14px"><button class="primary" id="pay-save">Simpan Pembayaran</button><button class="ghost" onclick="closeModal()">Batal</button></div>
    ${k.payments&&k.payments.length?'<h2 style="margin-top:16px">Riwayat Pembayaran</h2>'+k.payments.map(p=>`<div class="small">${esc(p.date)} — ${rp(p.amount)}</div>`).join(''):''}`);
    $('#pay-save').onclick=async()=>{const a=Number($('#pay-amt').value)||0;if(a<=0){alert('Jumlah bayar harus lebih dari 0.');return;}try{const j=await api('kasbon_pay',{id:k.id,amount:a});DB.kasbon=j.kasbon_list;closeModal();viewKasbon();}catch(e){alert('Simpan gagal: '+e.message);}};});
  document.querySelectorAll('[data-delkb]').forEach(b=>b.onclick=async()=>{if(!confirm('Hapus catatan kasbon ini?'))return;try{await api('kasbon_delete',{id:b.dataset.delkb});DB.kasbon=DB.kasbon.filter(x=>x.id!==b.dataset.delkb);viewKasbon();}catch(e){alert('Hapus gagal: '+e.message);}});
}

/* ---------- PENGATURAN ---------- */
function viewPengaturan(){
  const s=DB.settings;
  $('#main').innerHTML=`<h1>Pengaturan</h1>
  <div class="card"><h2>Identitas Toko & Logo</h2>
  <label>Nama Toko</label><input id="s-name" value="${esc(s.storeName)}">
  <label>Alamat</label><input id="s-addr" value="${esc(s.address)}">
  <label>Telepon</label><input id="s-phone" value="${esc(s.phone)}">
  <label>Catatan Kaki Struk</label><input id="s-footer" value="${esc(s.footer)}">
  <label>Logo Toko (tampil di struk)</label>${s.logo?`<img src="${s.logo}" style="max-height:70px;background:#fff;border:1px solid #eee;border-radius:8px;padding:4px"><br>`:''}<input type="file" id="s-logo" accept="image/*">
  <div style="height:10px"></div><button class="primary" id="s-save">Simpan Pengaturan Toko</button></div>
  <div class="card"><h2>Printer & Cetak Struk</h2>
  <label>Ukuran Kertas Default</label><select id="s-paper"><option value="58" ${s.paper==58?'selected':''}>58mm</option><option value="80" ${s.paper==80?'selected':''}>80mm</option></select>
  <label>Metode Cetak</label><select id="s-method"><option value="system" ${s.printMethod==='system'?'selected':''}>Printer Sistem / Epson (dialog cetak)</option><option value="bluetooth" ${s.printMethod==='bluetooth'?'selected':''}>Bluetooth Thermal (Web Bluetooth, bila tersedia)</option></select>
  <label style="font-weight:400"><input type="checkbox" id="s-auto" ${s.autoPrint?'checked':''} style="width:auto"> Cetak struk otomatis setelah transaksi Kasir selesai</label>
  <div style="height:10px"></div><button class="primary" id="s-psave">Simpan Pengaturan Printer</button>
  <button class="ghost" id="s-test">Cetak Tes</button>
  <p class="small">Metode Sistem/Epson mencetak lewat dialog cetak perangkat dengan ukuran halaman persis sesuai kertas. Metode Bluetooth mengirim ESC/POS langsung dan butuh Chrome/Android/Windows dengan Web Bluetooth; bila tidak tersedia, aplikasi mengarahkan ke metode sistem.</p></div>
  <div class="card"><h2>Akun Login</h2><p class="small">Username saat ini: <b>${esc(DB.auth.username)}</b></p>
  <label>Username Baru</label><input id="s-user" value="${esc(DB.auth.username)}">
  <label>Kata Sandi Saat Ini (wajib untuk mengubah)</label><input id="s-curpass" type="password">
  <label>Kata Sandi Baru (kosongkan bila tidak diubah)</label><input id="s-newpass" type="password">
  <div style="height:10px"></div><button class="primary" id="s-accsave">Simpan Akun</button></div>
  <div class="card"><h2>Backup & Pulihkan Data</h2>
  <p class="small">Backup mengunduh seluruh data versi PHP ini (produk, transaksi, kasbon, pengaturan, akun) ke satu file .json. Simpan file itu di tempat aman.</p>
  <div class="row"><button class="primary" id="s-backup">⬇️ Backup Data ke File</button>
  <label class="ghost" style="text-align:center;border:1px solid #d1d5db;border-radius:8px;padding:9px;margin:0;cursor:pointer">⬆️ Pulihkan dari File Backup<input type="file" id="s-restore" accept=".json,application/json" hidden></label></div></div>
  <div class="card"><h2>Tentang Versi Ini</h2><p class="small">POS Sparepart Motor versi PHP (online): data tersimpan di server/hosting, jadi HP dan laptop yang membuka alamat yang sama melihat data yang sama. Lakukan backup berkala dari menu ini.</p></div>`;
  $('#s-logo').onchange=e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=async()=>{try{const j=await api('settings_update',{settings:{logo:r.result}});DB.settings=j.settings;viewPengaturan();alert('Logo tersimpan.');}catch(err){alert('Logo gagal disimpan: '+err.message);}};r.readAsDataURL(f);};
  $('#s-save').onclick=async()=>{try{const j=await api('settings_update',{settings:{storeName:$('#s-name').value.trim()||DB.settings.storeName,address:$('#s-addr').value,phone:$('#s-phone').value,footer:$('#s-footer').value}});DB.settings=j.settings;renderApp();alert('Pengaturan toko tersimpan.');}catch(e){alert('Simpan gagal: '+e.message);}};
  $('#s-psave').onclick=async()=>{try{const j=await api('settings_update',{settings:{paper:Number($('#s-paper').value),printMethod:$('#s-method').value,autoPrint:$('#s-auto').checked}});DB.settings=j.settings;alert('Pengaturan printer tersimpan.');}catch(e){alert('Simpan gagal: '+e.message);}};
  $('#s-test').onclick=()=>{DB.settings.paper=Number($('#s-paper').value);DB.settings.printMethod=$('#s-method').value;const sample={id:'test',invoice:'STRUK-TES',date:new Date().toISOString(),items:[{name:'Contoh Sparepart (Struk Tes)',qty:1,sell:10000,cost:0,manual:false}],subtotal:10000,discount:0,total:10000,paymentMethod:'Tunai',paid:10000,change:0,customer:''};doPrint(sample);};
  $('#s-accsave').onclick=async()=>{const cur=$('#s-curpass').value;const nu=$('#s-user').value.trim().toLowerCase();if(nu.length<3||!/^[a-z0-9._-]+$/.test(nu)){alert('Username minimal 3 karakter (huruf, angka, titik, _ atau -).');return;}
    try{const j=await api('change_account',{currentPassword:cur,newUsername:nu,newPassword:$('#s-newpass').value});DB.auth.username=j.username;alert('Akun tersimpan.');renderApp();}catch(e){alert(e.message);}};
  $('#s-backup').onclick=async()=>{try{const j=await apiGet('backup');download('backup-pos-sparepart-'+today()+'.json',JSON.stringify(j.backup,null,2),'application/json');}catch(e){alert('Backup gagal: '+e.message);}};
  $('#s-restore').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const d=JSON.parse(await f.text());if(!d||!Array.isArray(d.products)||!Array.isArray(d.transactions)||!Array.isArray(d.kasbon))throw new Error('Format file tidak dikenal (harus backup dari versi PHP ini)');
    if(!confirm('Pulihkan data dari file ini? Data saat ini akan DIGANTI.'))return;await api('restore',{data:d});await bootstrap();alert('Data berhasil dipulihkan.');renderApp();}catch(err){alert('Pulihkan gagal: '+err.message);}};
}

/* ---------- BOOT ---------- */
window.closeModal=closeModal;
(async()=>{try{const st=await apiGet('status');if(!st.configured){renderAuth('setup');return;}if(st.logged_in){await bootstrap();renderApp();}else renderAuth('login');}catch(e){$('#app').innerHTML='<div class="auth-wrap"><div class="auth-card"><h1>🏍️ POS Sparepart Motor</h1><p style="color:#dc2626">Tidak bisa terhubung ke server (api.php): '+esc(e.message)+'</p></div></div>';}})();
