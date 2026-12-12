/** Server-rendered PC panel. It only works from the PC itself (loopback). */
export function panelHtml(hostName: string, version: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>PC ANYWHERE · ${escapeHtml(hostName)}</title>
<style>
:root{color-scheme:dark;--bg:#07090c;--card:#11151b;--line:#1e252e;--txt:#e8eef7;--dim:#8b98a9;--acc:#4da3ff;--ok:#3ddc97}
*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:
radial-gradient(900px 500px at 12% -10%,#12314f 0%,transparent 60%),
radial-gradient(900px 600px at 100% 0%,#1a1030 0%,transparent 55%),var(--bg);color:var(--txt);min-height:100vh;padding:28px}
.wrap{max-width:1080px;margin:0 auto}
header{display:flex;align-items:center;gap:14px;margin-bottom:22px}
.logo{width:44px;height:44px;border-radius:13px;background:linear-gradient(145deg,#4da3ff,#7b5cff 55%,#ff5c8a);
display:grid;place-items:center;font-weight:800;letter-spacing:-1px;color:#04070c;font-size:17px}
h1{font-size:20px;margin:0;letter-spacing:-.3px}
.sub{color:var(--dim);font-size:13px}
.grid{display:grid;grid-template-columns:1.15fr .85fr;gap:18px}
.card{background:linear-gradient(180deg,#141a22,#0f141a);border:1px solid var(--line);border-radius:18px;padding:20px}
.qr{display:grid;place-items:center;gap:14px}
.qr img{width:260px;height:260px;border-radius:16px;background:#fff;padding:8px}
.code{font:600 26px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:3px}
.pill{display:inline-flex;align-items:center;gap:7px;font-size:12px;color:var(--dim);border:1px solid var(--line);border-radius:999px;padding:5px 11px}
.dot{width:8px;height:8px;border-radius:50%;background:var(--ok);box-shadow:0 0 12px var(--ok)}
.dot.off{background:#ff6b6b;box-shadow:0 0 12px #ff6b6b}
button{font:inherit;border-radius:11px;border:1px solid var(--line);background:#1a222c;color:var(--txt);padding:10px 14px;cursor:pointer}
button.primary{background:linear-gradient(180deg,#4da3ff,#2f7fe0);border-color:#2f7fe0;color:#04121f;font-weight:600}
button:hover{filter:brightness(1.08)}
.row{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}
.kv{display:grid;grid-template-columns:130px 1fr;gap:8px 12px;font-size:14px}
.kv div:nth-child(odd){color:var(--dim)}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;word-break:break-all}
ul{margin:0;padding-left:18px;color:var(--dim);font-size:13.5px;line-height:1.65}
.tag{font-size:11px;color:#9fd0ff;background:#12283f;border:1px solid #1d3d5c;border-radius:6px;padding:2px 7px}
h2{font-size:15px;margin:0 0 14px;letter-spacing:-.2px}
footer{color:var(--dim);font-size:12px;margin-top:22px;text-align:center}
@media(max-width:820px){.grid{grid-template-columns:1fr}}
</style></head>
<body><div class="wrap">
<header>
  <div class="logo">PCA</div>
  <div style="flex:1">
    <h1>PC ANYWHERE <span class="tag">HOST</span></h1>
    <div class="sub">${escapeHtml(hostName)} · v${escapeHtml(version)}</div>
  </div>
  <div class="pill" id="state"><span class="dot" id="dot"></span><span id="stateText">checking</span></div>
</header>

<div class="grid">
  <div class="card">
    <h2>Pair your iPhone</h2>
    <div class="qr">
      <div class="code" id="code">------</div>
      <div class="sub" id="expiry">Create a code to begin</div>
      <div class="sub">The QR code is in the Phone link card below.</div>
    </div>
    <div class="row">
      <button class="primary" id="newPair">New pairing code</button>
      <button id="copy">Copy link</button>
      <button id="openViewer">Open viewer</button>
    </div>
    <p class="sub" style="margin-top:14px;line-height:1.6">
      Scan the code with the iPhone Camera app. It opens PC ANYWHERE in Safari.
      Then use Share → Add to Home Screen once.
    </p>
  </div>

  <div class="card">
    <h2>This PC</h2>
    <div class="kv" id="facts"></div>
    <div class="row">
      <button id="restartStream">Restart stream</button>
      <button id="tailscale">Tailscale status</button>
      <button id="refresh">Refresh</button>
    </div>
    <h2 style="margin-top:20px">Connection paths</h2>
    <div class="mono" id="urls"></div>
    <h2 style="margin-top:20px">Updates</h2>
    <div id="update-line" style="line-height:2">Reading the newest version…</div>
    <div class="row"><button id="checkUpdates">Check for updates</button></div>
  </div>
</div>

<div class="card" style="margin-top:18px" id="phone-card">
  <h2>Phone link</h2>
  <div style="display:flex;gap:20px;flex-wrap:wrap;align-items:flex-start">
    <img id="phoneQr" alt="QR code for the phone link" style="width:210px;height:210px;border-radius:14px;background:#fff;padding:7px"/>
    <div style="flex:1;min-width:230px">
      <div class="sub">Address for the phone</div>
      <div class="mono" id="phoneAddress" style="font-size:14px">Reading…</div>
      <div class="sub" id="phoneReason" style="margin:8px 0 12px;line-height:1.6"></div>
      <div class="sub">Pairing code</div>
      <div class="code" id="phoneCode">------</div>
      <div class="mono sub" id="phoneLink" style="margin-top:10px;word-break:break-all"></div>
    </div>
  </div>
</div>

<div class="card" style="margin-top:18px" id="security-card">
  <h2>Security</h2>
  <div class="sub">Four things to know before this PC answers the internet.</div>
  <div id="security" style="margin-top:10px;line-height:1.9"><div class="sub">Reading…</div></div>
</div>

<div class="card" style="margin-top:18px" id="log-card">
  <h2>Connection log</h2>
  <div class="sub">One line per event: the time, the phone and what happened. The last 200 lines stay on this PC.</div>
  <div id="connlog" class="mono" style="margin-top:12px;max-height:280px;overflow:auto;line-height:1.9;white-space:pre-wrap">Reading…</div>
  <div class="row">
    <button id="exportLog">Export the log</button>
    <button id="clearLog">Clear the log</button>
  </div>
  <div class="sub" id="logNote" style="margin-top:10px"></div>
</div>

<div class="card" style="margin-top:18px" id="setup-card">
  <h2>First-run check</h2>
  <div id="setup"><div class="sub">Press the button. Each line says pass or fail, and how to fix it.</div></div>
  <div class="row">
    <button class="primary" id="runCheck">Check this PC</button>
  </div>
  <div class="sub" id="setupNote" style="margin-top:10px"></div>
</div>

<div class="card" style="margin-top:18px">
  <h2>Start when Windows starts</h2>
  <label style="display:flex;align-items:center;gap:10px;margin:2px 0 10px;font-size:14px">
    <input type="checkbox" id="startAtBoot" style="width:18px;height:18px"/>
    <span>Start PC ANYWHERE when you sign in to Windows</span>
  </label>
  <div class="mono sub" id="startKey">Reading…</div>
  <p class="sub" style="margin:10px 0 0;line-height:1.6">
    The switch writes one value in your own user settings. It starts the host with no window, and it
    puts an icon in the tray next to the clock.
  </p>
</div>

<div class="card" style="margin-top:18px" id="phones-card">
  <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
    <h2 style="margin:0">Paired phones</h2>
    <button id="blockAllPhones" disabled>Block all phones</button>
  </div>
  <div id="phones" style="margin-top:10px"><div class="sub">Reading…</div></div>
  <div id="phonesMore" style="margin-top:10px;display:none">
    <span class="sub" id="phonesMoreText"></span>
    <button id="showAllPhones">Show all</button>
  </div>
  <div class="sub" id="phonesNote" style="margin-top:10px"></div>
  <p class="sub" style="margin:12px 0 0;line-height:1.6">
    Block cuts that phone off at once: its link closes, the picture stops, and the phone shows
    “Blocked by the PC”. The phone must pair again with a new code. The list shows the 10 newest
    phones.
  </p>
</div>

<div class="card" style="margin-top:18px">
  <h2>How to connect from anywhere</h2>
  <ul>
    <li>The PC must stay on and awake. Sleep stops all remote access.</li>
    <li>Tailscale is the free path off your home network. Install the Tailscale app on the iPhone once and sign in with the same account.</li>
    <li>If Tailscale HTTPS is enabled for your tailnet, the PC gets a trusted certificate and no browser warning appears.</li>
    <li>Pairing codes are one-time, six digits, and expire after 5 minutes.</li>
    <li>Ten pairing tries a minute for each address. The eleventh waits 60 seconds.</li>
  </ul>
</div>
<footer>PC ANYWHERE host · all traffic is encrypted · pairing codes are single use</footer>
</div>
<script>
const $=(id)=>document.getElementById(id);
const fmt=(n)=>n>=1024*1024*1024?(n/1073741824).toFixed(1)+' GB':n>=1024*1024?(n/1048576).toFixed(0)+' MB':n+' B';
let currentLink='';
let pairExpiresAt=0;
let pairBusy=false;
setInterval(()=>{
  if(!pairExpiresAt)return;
  const left=Math.max(0,Math.round((pairExpiresAt-Date.now())/1000));
  $('expiry').textContent=left>0
    ? 'Code ends in '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+' · a new code and QR are made when it ends'
    : 'Code ended. Making a new one…';
},1000);
async function api(path,opts){const r=await fetch(path,{cache:'no-store',...opts});if(!r.ok)throw new Error(await r.text());return r.headers.get('content-type')?.includes('json')?r.json():r.text()}
// The list holds every phone, but the page shows only the newest few, so it cannot grow without end.
const PHONE_PREVIEW=10;
let showAllPhones=false;
function renderPhones(phones){
  const shown=showAllPhones?phones:phones.slice(0,PHONE_PREVIEW);
  $('phones').innerHTML=shown.map(x=>'<div style="display:flex;align-items:center;gap:12px;padding:9px 0;border-top:1px solid var(--line)"><div style="flex:1"><div>'+x.name+'</div><div class="sub">'+(x.platform||'phone')+' · last seen '+new Date(x.lastSeen).toLocaleString()+'</div></div><button data-block="'+x.id+'">Block</button></div>').join('')||'<div class="sub">No phones paired yet</div>';
  const more=phones.length>PHONE_PREVIEW&&!showAllPhones;
  $('phonesMore').style.display=more?'block':'none';
  $('phonesMoreText').textContent=more?('Showing the 10 newest of '+phones.length+' phones.'):'';
  $('blockAllPhones').disabled=phones.length===0;
}
async function refresh(){
  try{
    const info=await api('/api/info');
    $('dot').className='dot '+(info.online?'':'off');
    $('stateText').textContent=info.online?'online':'offline';
    const sys=await api('/api/system');
    const g=sys.gpu;
    const facts=[
      ['Host',sys.host.name],['CPU',sys.host.cpu.model+' · '+sys.host.cpu.usagePercent+'%'],
      ['GPU',g?g.name+' · driver '+g.driver:'none detected'],
      ['RAM',fmt(sys.host.memory.usedMb*1048576)+' / '+fmt(sys.host.memory.totalMb*1048576)],
      ['Encoder',sys.encoders.join(', ')||'software'],['Monitors',String(sys.monitors.length)],
      ['Stream',info.streamRunning?(info.stream.codec+' '+info.stream.width+'x'+info.stream.height+' @ '+info.stream.fps+'fps'):'idle'],
      ['Devices',String(info.devices)]
    ];
    $('facts').innerHTML=facts.map(([k,v])=>'<div>'+k+'</div><div>'+(v??'')+'</div>').join('');
    $('urls').innerHTML=(info.urls||[]).map(u=>'<div>'+u+'</div>').join('')||'<div>no addresses</div>';
    const boot=await api('/api/startup');
    $('startAtBoot').checked=boot.enabled;
    $('startKey').textContent=boot.key+'  ·  '+boot.command;
    const dev=await api('/api/devices');
    const phones=(dev.devices||[]).filter(x=>x.id!=='local').sort((a,b)=>b.lastSeen-a.lastSeen);
    renderPhones(phones);
    if(info.pairing&&info.pairing.active){
      const link=await api('/api/pair/link');
      // The QR holds the link and the live code. A new code means a new picture.
      if($('phoneQr').getAttribute('src')!==link.dataUrl) $('phoneQr').src=link.dataUrl;
      $('code').textContent=link.code;
      $('phoneCode').textContent=link.code;
      $('phoneAddress').textContent=(link.kind==='tailscale'?'Tailscale · ':link.kind==='lan'?'Home network · ':link.kind==='set'?'As you set it · ':'This PC only · ')+link.address;
      $('phoneReason').textContent=link.reason;
      $('phoneLink').textContent=link.link;
      pairExpiresAt=link.expiresAt;
      currentLink=link.link;
    } else if(!pairBusy){
      // No live code: make one, so the QR on screen always holds a code that works.
      pairBusy=true;
      await api('/api/pair/new',{method:'POST'}).catch(()=>undefined);
      pairBusy=false;
      pairExpiresAt=0;
      setTimeout(refresh,50);
      return;
    }
  }catch(e){$('stateText').textContent='host error'; $('dot').className='dot off'}
}
$('newPair').onclick=async()=>{await api('/api/pair/new',{method:'POST'});refresh()};
$('phones').onclick=async(e)=>{const b=e.target.closest('button[data-block]');if(!b)return;if(!confirm('Block this phone? It loses access at once.'))return;await api('/api/devices/'+encodeURIComponent(b.dataset.block),{method:'DELETE'});refresh()};
$('showAllPhones').onclick=()=>{showAllPhones=true;refresh()};
$('blockAllPhones').onclick=async()=>{
  if(!confirm('Block all phones? Every phone loses access at once and the picture stops. Each phone must pair again with a new code.'))return;
  $('blockAllPhones').disabled=true;
  try{
    const result=await api('/api/devices/revoke-all',{method:'POST'});
    $('phonesNote').textContent='Blocked '+result.revoked+' phone(s). They must pair again.';
    showAllPhones=false;
    await refresh();
  }catch(e){$('phonesNote').textContent='The phones were not blocked: '+e.message;$('blockAllPhones').disabled=false}
};
async function refreshSecurity(){
  try{
    const s=await api('/api/security');
    const minutes=s.pairing.active?Math.max(0,Math.round((s.pairing.expiresAt-Date.now())/60000)):0;
    const lines=[
      s.tls.on?('TLS: on, '+s.tls.source+', port '+s.tls.httpsPort+'. The phone warns once for a self-signed certificate.'):'TLS: off. The phone and the PC would talk in plain text.',
      'Phones paired: '+s.phones+(s.phones===1?' phone.':' phones.')+' Block one in the list below.',
      s.pairing.active?('Pairing code: ends in '+minutes+' minute(s). It works once.'):'Pairing code: none. Press New code.',
      'From another machine: '+(s.reachable.lan?('yes, '+s.reachable.detail+'.'):('no, '+s.reachable.detail+'.')),
    ];
    $('security').innerHTML=lines.map((line,index)=>'<div style="padding:7px 0;'+(index?'border-top:1px solid var(--line)':'')+'">'+line+'</div>').join('');
  }catch(e){$('security').textContent='The security card could not be read: '+e.message}
}
async function refreshUpdate(){
  try{
    const u=await api('/api/update');
    $('update-line').innerHTML=updateHtml(u);
  }catch(e){$('update-line').textContent='The update check could not be read: '+e.message}
}
function updateHtml(u){
  const when=u.checkedAt?new Date(u.checkedAt).toLocaleString():'not yet';
  if(u.newer&&u.latest){
    const size=u.size?Math.round(u.size/1048576)+' MB':'';
    return '<div><b>Version '+u.latest+' is ready</b> <a class="btn sm" id="updateDownload" href="'+u.url+'" target="_blank" rel="noreferrer">Download</a></div><div class="sub">You have '+u.current+' · '+size+' · checked '+when+'</div>';
  }
  if(u.latest){
    return '<div>You have the newest version ('+u.current+').</div><div class="sub">Checked '+when+'</div>';
  }
  return '<div>The update check failed: '+(u.error||'no answer')+'.</div><div class="sub">It tries again later. This PC keeps working.</div>';
}
$('checkUpdates').onclick=async()=>{
  $('update-line').textContent='Checking the release page...';
  try{
    const u=await api('/api/update/check',{method:'POST'});
    $('update-line').innerHTML=updateHtml(u);
  }catch(e){$('update-line').textContent='The update check failed: '+e.message}
};
async function refreshLog(){
  try{
    const log=await api('/api/log');
    $('connlog').textContent=log.lines.length?log.lines.slice().reverse().join(String.fromCharCode(10)):'No events yet.';
  }catch(e){$('connlog').textContent='The log could not be read: '+e.message}
}
$('exportLog').onclick=async()=>{
  try{
    const result=await api('/api/log/export',{method:'POST'});
    $('logNote').textContent='Wrote '+result.lines+' line(s) to '+result.path;
  }catch(e){$('logNote').textContent='The export failed: '+e.message}
};
$('clearLog').onclick=async()=>{
  if(!confirm('Clear the connection log? This deletes every line, and it cannot be undone.'))return;
  await api('/api/log/clear',{method:'POST'});
  $('logNote').textContent='The log is empty.';
  await refreshLog();
};
$('runCheck').onclick=async()=>{
  $('setup').innerHTML='<div class="sub">Checking…</div>';
  $('setupNote').textContent='';
  try{
    const report=await api('/api/setup/check',{method:'POST'});
    $('setup').innerHTML=report.checks.map(c=>'<div style="display:flex;gap:12px;padding:10px 0;border-top:1px solid var(--line)"><div style="flex:0 0 52px;font-weight:700;color:'+(c.status==='pass'?'var(--ok)':'#ff6b6b')+'">'+(c.status==='pass'?'PASS':'FAIL')+'</div><div style="flex:1"><div>'+c.label+'</div><div class="sub">'+c.detail+'</div>'+((c.fix)?'<div class="mono sub" style="margin-top:7px">'+c.fix.label+(c.fix.needsAdmin?' (needs administrator)':'')+'<br>'+c.fix.command+'</div>':'')+'</div>'+((c.fix&&c.id==='firewall')?'<button data-firewall style="align-self:center">Add the rule</button>':'')+'</div>').join('');
    $('setupNote').textContent=report.passed+' of '+report.total+' checks passed.';
  }catch(e){$('setupNote').textContent='The check could not run: '+e.message}
};
$('setup').onclick=async(e)=>{
  const button=e.target.closest('button[data-firewall]');
  if(!button)return;
  button.disabled=true; button.textContent='Adding…';
  try{
    const result=await api('/api/setup/firewall',{method:'POST'});
    $('setupNote').textContent=result.ok?'Rule added: '+result.command:(result.needsAdmin?'Windows needs administrator rights. Run this in a Command Prompt started as administrator: '+result.command:'netsh said: '+result.output);
    button.disabled=false; button.textContent=result.ok?'Added':'Add the rule';
    if(result.ok) $('runCheck').click();
  }catch(err){button.disabled=false;button.textContent='Add the rule';$('setupNote').textContent='The rule was not added: '+err.message}
};
$('startAtBoot').onchange=async(e)=>{const box=e.target;box.disabled=true;try{const st=await api('/api/startup',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({enabled:box.checked})});box.checked=st.enabled;$('startKey').textContent=st.key+'  ·  '+st.command}finally{box.disabled=false}};
$('refresh').onclick=refresh;
$('copy').onclick=async()=>{if(currentLink){await navigator.clipboard.writeText(currentLink);$('copy').textContent='Copied'}};
$('openViewer').onclick=async()=>{const i=await api('/api/info');window.open(i.viewerUrl,'_blank')};
$('restartStream').onclick=async()=>{await api('/api/stream/restart',{method:'POST'});refresh()};
$('tailscale').onclick=async()=>{const t=await api('/api/net');alert('Tailscale: '+(t.tailscale.running?'running · '+(t.tailscale.dnsName||'no DNS name'):'not running'))};
refresh(); refreshLog(); refreshUpdate(); refreshSecurity(); setInterval(refresh,5000); setInterval(refreshLog,10000); setInterval(refreshSecurity,10000);
</script></body></html>`
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}
