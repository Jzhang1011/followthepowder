// Ski carpool matching UI (/carpool/). Talks to /api/carpool/* (ski-data Worker).
// Contact details are only ever rendered from an accepted connection response.
const S = {
  en: {
    h1: 'Ski Carpool Match', lede: 'Heading to the mountain? Tell us where from, which resort, and when — we will match you with someone going the same way. Contact details stay hidden until both sides agree to connect.',
    rule_h: 'The basic rule', rule: 'The driver provides the car. The passenger splits gas and tolls. Everything else — pickup point, timing, ski gear space — you agree privately after connecting.',
    safe_h: 'Stay safe', safe: 'Meet in a public place. Never prepay. We match people; we do not verify identities, check driving records, or guarantee any ride. Trust your judgement and walk away from anything that feels wrong.',
    how_h: 'How it works', how: ['Sign in with your email — we send a 6-digit code, no password.', 'Enter your criteria: resort, dates, departure city, and whether you have a car or need a ride.', 'See your matches. Request to connect; if they accept, you both see each other\'s WeChat ID or phone number and take it from there.'],
    signin_h: 'Sign in to get matched', email: 'Email address', send_code: 'Email me a code', code: '6-digit code', verify: 'Sign in',
    code_sent: 'Code sent — check your inbox (it expires in 10 minutes).',
    profile_h: 'Your profile', nickname: 'Nickname (not your real name)', city: 'Home city / area', contact: 'WeChat ID or phone number',
    contact_note: 'Hidden from everyone until both sides accept a connection.', save: 'Save profile',
    trip_h: 'Enter your criteria', resort: 'Resort', from: 'Departure city / area', from_ph: 'e.g. Los Angeles – Arcadia (not your exact address)',
    start: 'First day', end: 'Last day', role: 'I…', driver: 'have a car (driver)', passenger: 'need a ride (passenger)',
    seats_d: 'Seats available', seats_p: 'Seats needed', note: 'Note (optional)', note_ph: 'e.g. Leaving Friday 5 AM, AWD with snow tyres. No phone numbers or WeChat IDs here.',
    post: 'Post trip & see matches', my_trips: 'Your trips', matches_h: 'Matches', no_matches: 'No matches yet. Your trip stays live until its last day — we will email you when someone requests to connect.',
    connect: 'Request to connect', requested: 'Request sent', incoming_h: 'Requests for you', accept: 'Accept', decline: 'Decline',
    accepted_h: 'Connected', pending_out: 'Waiting for a reply', declined: 'Not available', contact_is: 'Contact',
    report: 'Report & block', reported: 'Reported. They will no longer see you or be shown to you.',
    del: 'Delete', edit: 'Edit', signout: 'Sign out', delete_acct: 'Delete my account',
    delete_confirm: 'Delete your carpool account and trips? This cannot be undone.',
    same_city: 'Same departure area', seats: 'seat(s)', expired: 'expired', loading: 'Loading…',
    outcome_yes: 'Thanks — recorded. Glad the carpool happened!', outcome_no: 'Thanks — recorded.',
    new_trip: 'Add another trip', cancel: 'Cancel', save_trip: 'Save trip'
  },
  zh: {
    h1: '滑雪拼车匹配', lede: '要去滑雪？告诉我们你从哪里出发、去哪个雪场、什么日期——我们会帮你匹配同路的人。联系方式在双方都同意连接之前不会公开。',
    rule_h: '基本规则', rule: '司机出车，乘客分担油费和过路费。其他细节——上车地点、时间、雪具空间——连接之后你们私下商量。',
    safe_h: '安全提示', safe: '在公共场所见面。不要预付任何费用。我们只负责匹配，不核实身份、不查驾驶记录、也不担保任何行程。请相信自己的判断，感觉不对就取消。',
    how_h: '怎么用', how: ['用邮箱登录——我们发一个 6 位验证码，不需要密码。', '填写你的需求：雪场、日期、出发城市，以及你有车还是需要搭车。', '查看匹配结果。发出连接请求；对方接受后，双方才能看到彼此的微信或电话，之后私下联系。'],
    signin_h: '登录后开始匹配', email: '邮箱地址', send_code: '发送验证码', code: '6 位验证码', verify: '登录',
    code_sent: '验证码已发送，请查收邮箱（10 分钟内有效）。',
    profile_h: '你的资料', nickname: '昵称（不要用真实姓名）', city: '所在城市 / 区域', contact: '微信号或手机号',
    contact_note: '在双方都接受连接之前，对所有人隐藏。', save: '保存资料',
    trip_h: '填写你的需求', resort: '雪场', from: '出发城市 / 区域', from_ph: '例如：洛杉矶 – Arcadia（不要写具体住址）',
    start: '开始日期', end: '结束日期', role: '我…', driver: '有车（司机）', passenger: '需要搭车（乘客）',
    seats_d: '可提供座位', seats_p: '需要座位', note: '备注（可选）', note_ph: '例如：周五早上 5 点出发，四驱雪地胎。不要在这里留电话或微信。',
    post: '发布行程并查看匹配', my_trips: '你的行程', matches_h: '匹配结果', no_matches: '暂时还没有匹配。你的行程会保留到最后一天——有人请求连接时我们会发邮件通知你。',
    connect: '请求连接', requested: '请求已发送', incoming_h: '收到的请求', accept: '接受', decline: '拒绝',
    accepted_h: '已连接', pending_out: '等待回复', declined: '对方暂不可用', contact_is: '联系方式',
    report: '举报并拉黑', reported: '已举报。对方将不再看到你，你也不会再看到对方。',
    del: '删除', edit: '编辑', signout: '退出登录', delete_acct: '删除我的账号',
    delete_confirm: '删除你的拼车账号和行程？此操作无法撤销。',
    same_city: '出发区域相同', seats: '个座位', expired: '已过期', loading: '加载中…',
    outcome_yes: '谢谢，已记录。很高兴拼车成功！', outcome_no: '谢谢，已记录。',
    new_trip: '再添加一个行程', cancel: '取消', save_trip: '保存行程'
  },
  es: {
    h1: 'Match de carpool para esquiar', lede: '¿Vas a la montaña? Dinos desde dónde, a qué estación y cuándo — te emparejamos con alguien que va en la misma dirección. Los datos de contacto permanecen ocultos hasta que ambas partes aceptan conectar.',
    rule_h: 'La regla básica', rule: 'El conductor pone el coche. El pasajero comparte la gasolina y los peajes. Todo lo demás — punto de recogida, horarios, espacio para el equipo — lo acuerdan en privado después de conectar.',
    safe_h: 'Cuídate', safe: 'Encuéntrense en un lugar público. Nunca pagues por adelantado. Emparejamos personas; no verificamos identidades ni garantizamos ningún viaje. Confía en tu criterio.',
    how_h: 'Cómo funciona', how: ['Inicia sesión con tu correo — te enviamos un código de 6 dígitos, sin contraseña.', 'Ingresa tus criterios: estación, fechas, ciudad de salida y si tienes coche o necesitas transporte.', 'Mira tus matches. Pide conectar; si aceptan, ambos ven el WeChat o teléfono del otro.'],
    signin_h: 'Inicia sesión para buscar match', email: 'Correo electrónico', send_code: 'Enviarme un código', code: 'Código de 6 dígitos', verify: 'Iniciar sesión',
    code_sent: 'Código enviado — revisa tu bandeja de entrada (vence en 10 minutos).',
    profile_h: 'Tu perfil', nickname: 'Apodo (no tu nombre real)', city: 'Ciudad / zona', contact: 'WeChat o número de teléfono',
    contact_note: 'Oculto para todos hasta que ambas partes aceptan una conexión.', save: 'Guardar perfil',
    trip_h: 'Ingresa tus criterios', resort: 'Estación', from: 'Ciudad / zona de salida', from_ph: 'ej. Los Angeles – Arcadia (no tu dirección exacta)',
    start: 'Primer día', end: 'Último día', role: 'Yo…', driver: 'tengo coche (conductor)', passenger: 'necesito transporte (pasajero)',
    seats_d: 'Asientos disponibles', seats_p: 'Asientos necesarios', note: 'Nota (opcional)', note_ph: 'ej. Salgo el viernes 5 AM. Sin teléfonos ni WeChat aquí.',
    post: 'Publicar viaje y ver matches', my_trips: 'Tus viajes', matches_h: 'Matches', no_matches: 'Aún no hay matches. Tu viaje sigue activo hasta su último día — te avisaremos por correo cuando alguien pida conectar.',
    connect: 'Pedir conectar', requested: 'Solicitud enviada', incoming_h: 'Solicitudes para ti', accept: 'Aceptar', decline: 'Rechazar',
    accepted_h: 'Conectados', pending_out: 'Esperando respuesta', declined: 'No disponible', contact_is: 'Contacto',
    report: 'Reportar y bloquear', reported: 'Reportado. Ya no se verán mutuamente.',
    del: 'Eliminar', edit: 'Editar', signout: 'Cerrar sesión', delete_acct: 'Eliminar mi cuenta',
    delete_confirm: '¿Eliminar tu cuenta y viajes? No se puede deshacer.',
    same_city: 'Misma zona de salida', seats: 'asiento(s)', expired: 'vencido', loading: 'Cargando…',
    outcome_yes: 'Gracias — registrado. ¡Qué bueno que el carpool se hizo!', outcome_no: 'Gracias — registrado.',
    new_trip: 'Agregar otro viaje', cancel: 'Cancelar', save_trip: 'Guardar viaje'
  }
};
const lang = () => { try { const v = JSON.parse(localStorage.getItem('ski.lang')); if (['en', 'zh', 'es'].includes(v)) return v; } catch {}
  const b = (navigator.language || '').toLowerCase(); return b.startsWith('zh') ? 'zh' : b.startsWith('es') ? 'es' : 'en'; };
const t = k => (S[lang()] || S.en)[k] ?? S.en[k] ?? k;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const beacon = (e, v = '') => { try { navigator.sendBeacon('/api/event', new Blob([JSON.stringify({ e, v })], { type: 'text/plain' })); } catch {} };
async function api(path, opts = {}) {
  const r = await fetch('/api/carpool/' + path, { credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' }, ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}
const $ = sel => document.querySelector(sel);
let resorts = [], me = null, myTrips = [], connections = [], editing = null;
const params = new URLSearchParams(location.search);
const preselect = params.get('resort') || '';

function msg(text, ok = true) { const el = $('#cp-msg'); if (el) { el.textContent = text; el.className = 'cp-msg ' + (ok ? 'ok' : 'err'); el.hidden = !text; } }
const roleLabel = r => r === 'driver' ? t('driver') : t('passenger');
function tripLine(x) {
  return `<b>${esc(x.nickname || '')}</b> · ${esc(roleLabel(x.role))} · ${esc(x.resortName)}<br>
    ${esc(x.start)} → ${esc(x.end)} · ${esc(x.from)} · ${x.seats} ${esc(t('seats'))}
    ${x.cityScore >= 2 ? ` · <span class="cp-badge">${esc(t('same_city'))}</span>` : ''}
    ${x.note ? `<br><span class="cp-note">“${esc(x.note)}”</span>` : ''}`;
}

async function loadAll() {
  const [meR, tripsR, connR] = await Promise.all([
    api('me'), api('trips').catch(() => ({ trips: [] })), api('connections').catch(() => ({ connections: [] }))]);
  me = meR.user; myTrips = tripsR.trips; connections = connR.connections;
  render();
}

function render() {
  const root = $('#cp-app'); if (!root) return;
  document.querySelectorAll('[data-cp]').forEach(el => { el.textContent = t(el.dataset.cp); });
  const how = $('#cp-how'); if (how) how.innerHTML = t('how').map(s => `<li>${esc(s)}</li>`).join('');
  if (!me) {
    root.innerHTML = `<section class="cp-card"><h2>${esc(t('signin_h'))}</h2>
      <label>${esc(t('email'))}<input id="cp-email" type="email" autocomplete="email" placeholder="you@example.com"></label>
      <button class="cp-btn" id="cp-send">${esc(t('send_code'))}</button>
      <div id="cp-code-row" hidden><label>${esc(t('code'))}<input id="cp-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label>
      <button class="cp-btn primary" id="cp-verify">${esc(t('verify'))}</button></div></section>`;
    $('#cp-send').onclick = async () => { try {
      const r = await api('code', { method: 'POST', body: { email: $('#cp-email').value } });
      if (r.alreadySignedIn) { await loadAll(); return; }
      $('#cp-code-row').hidden = false; msg(t('code_sent'));
    } catch (e) { msg(e.message, false); } };
    $('#cp-verify').onclick = async () => { try {
      const r = await api('verify', { method: 'POST', body: { email: $('#cp-email').value, code: $('#cp-code').value } });
      if (r.isNew) beacon('carpool_signup');
      await loadAll();
    } catch (e) { msg(e.message, false); } };
    return;
  }
  const needsProfile = !(me.nickname && me.city && me.contact);
  const resortOpts = resorts.map(r => `<option value="${esc(r.id)}" ${r.id === (editing?.resort || preselect) ? 'selected' : ''}>${esc(r.name)} (${esc(r.state || r.country || '')})</option>`).join('');
  const incoming = connections.filter(c => c.direction === 'incoming' && c.status === 'pending');
  const accepted = connections.filter(c => c.status === 'accepted');
  const outgoing = connections.filter(c => c.direction === 'outgoing' && c.status !== 'accepted');
  root.innerHTML = `
  ${needsProfile || editing === 'profile' ? `<section class="cp-card"><h2>${esc(t('profile_h'))}</h2>
    <label>${esc(t('nickname'))}<input id="cp-nick" value="${esc(me.nickname)}" maxlength="30"></label>
    <label>${esc(t('city'))}<input id="cp-city" value="${esc(me.city)}" maxlength="80"></label>
    <label>${esc(t('contact'))}<input id="cp-contact" value="${esc(me.contact)}" maxlength="80"></label>
    <p class="cp-note">${esc(t('contact_note'))}</p>
    <button class="cp-btn primary" id="cp-save-profile">${esc(t('save'))}</button></section>` : ''}
  ${incoming.length ? `<section class="cp-card"><h2>${esc(t('incoming_h'))}</h2>${incoming.map(c => `
    <div class="cp-item">${c.otherTrip ? tripLine(c.otherTrip) : esc(c.nickname)}
      <div class="cp-row"><button class="cp-btn primary" data-accept="${esc(c.id)}">${esc(t('accept'))}</button>
      <button class="cp-btn" data-decline="${esc(c.id)}">${esc(t('decline'))}</button></div></div>`).join('')}</section>` : ''}
  ${accepted.length ? `<section class="cp-card"><h2>${esc(t('accepted_h'))}</h2>${accepted.map(c => `
    <div class="cp-item"><b>${esc(c.nickname)}</b> · ${esc(c.resortName)} · ${esc(c.start)} → ${esc(c.end)}<br>
      ${esc(t('contact_is'))}: <b>${esc(c.contact || '')}</b>${c.email ? ` · ${esc(c.email)}` : ''}
      <div class="cp-row"><button class="cp-btn small" data-report="${esc(c.otherTrip?.id || '')}">${esc(t('report'))}</button></div></div>`).join('')}</section>` : ''}
  ${outgoing.length ? `<section class="cp-card"><h2>${esc(t('requested'))}</h2>${outgoing.map(c => `
    <div class="cp-item"><b>${esc(c.nickname)}</b> · ${esc(c.resortName)} · ${esc(c.start)} → ${esc(c.end)} —
      ${c.status === 'declined' ? esc(t('declined')) : esc(t('pending_out'))}</div>`).join('')}</section>` : ''}
  <section class="cp-card"><h2>${esc(t('trip_h'))}</h2>
    <label>${esc(t('resort'))}<select id="cp-resort">${resortOpts}</select></label>
    <label>${esc(t('from'))}<input id="cp-from" maxlength="80" placeholder="${esc(t('from_ph'))}" value="${esc(editing?.from || me.city || '')}"></label>
    <div class="cp-grid"><label>${esc(t('start'))}<input id="cp-start" type="date" value="${esc(editing?.start || '')}"></label>
    <label>${esc(t('end'))}<input id="cp-end" type="date" value="${esc(editing?.end || '')}"></label></div>
    <label>${esc(t('role'))}<select id="cp-role">
      <option value="driver" ${editing?.role === 'driver' ? 'selected' : ''}>${esc(t('driver'))}</option>
      <option value="passenger" ${editing?.role === 'passenger' ? 'selected' : ''}>${esc(t('passenger'))}</option></select></label>
    <label><span id="cp-seats-label">${esc(t('seats_d'))}</span><input id="cp-seats" type="number" min="1" max="8" value="${editing?.seats || 1}"></label>
    <label>${esc(t('note'))}<textarea id="cp-note" maxlength="200" rows="2" placeholder="${esc(t('note_ph'))}">${esc(editing?.note || '')}</textarea></label>
    <div class="cp-row"><button class="cp-btn primary" id="cp-post">${esc(editing ? t('save_trip') : t('post'))}</button>
    ${editing ? `<button class="cp-btn" id="cp-cancel-edit">${esc(t('cancel'))}</button>` : ''}</div></section>
  ${myTrips.length ? `<section class="cp-card"><h2>${esc(t('my_trips'))}</h2>${myTrips.map(x => `
    <div class="cp-item">${tripLine(x)} ${x.live ? '' : `<span class="cp-badge">${esc(t('expired'))}</span>`}
      <div class="cp-row">${x.live ? `<button class="cp-btn small" data-matches="${esc(x.id)}">${esc(t('matches_h'))}</button>
      <button class="cp-btn small" data-edit="${esc(x.id)}">${esc(t('edit'))}</button>` : ''}
      <button class="cp-btn small" data-del="${esc(x.id)}">${esc(t('del'))}</button></div>
      <div id="cp-matches-${esc(x.id)}"></div></div>`).join('')}</section>` : ''}
  <section class="cp-card cp-foot"><span>${esc(me.nickname || me.email)}</span>
    <div class="cp-row"><button class="cp-btn small" id="cp-edit-profile">${esc(t('profile_h'))}</button>
    <button class="cp-btn small" id="cp-signout">${esc(t('signout'))}</button>
    <button class="cp-btn small danger" id="cp-delete-acct">${esc(t('delete_acct'))}</button></div></section>`;

  const roleSel = $('#cp-role');
  const syncSeats = () => { $('#cp-seats-label').textContent = t(roleSel.value === 'driver' ? 'seats_d' : 'seats_p'); };
  roleSel.onchange = syncSeats; syncSeats();
  const saveProfile = $('#cp-save-profile');
  if (saveProfile) saveProfile.onclick = async () => { try {
    await api('profile', { method: 'POST', body: { nickname: $('#cp-nick').value, city: $('#cp-city').value, contact: $('#cp-contact').value } });
    editing = null; await loadAll();
  } catch (e) { msg(e.message, false); } };
  $('#cp-post').onclick = async () => { try {
    const body = { resort: $('#cp-resort').value, from: $('#cp-from').value, start: $('#cp-start').value,
      end: $('#cp-end').value || $('#cp-start').value, role: roleSel.value, seats: $('#cp-seats').value, note: $('#cp-note').value };
    if (editing) await api('trips/' + editing.id, { method: 'PUT', body });
    else { await api('trips', { method: 'POST', body }); beacon('carpool_trip_posted', body.role); }
    editing = null; await loadAll();
    const live = myTrips.find(x => x.live); if (live) showMatches(live.id);
  } catch (e) { msg(e.message, false); } };
  const cancel = $('#cp-cancel-edit'); if (cancel) cancel.onclick = () => { editing = null; render(); };
  $('#cp-edit-profile').onclick = () => { editing = 'profile'; render(); };
  $('#cp-signout').onclick = async () => { await api('logout', { method: 'POST' }).catch(() => {}); me = null; render(); };
  $('#cp-delete-acct').onclick = async () => { if (!confirm(t('delete_confirm'))) return;
    await api('account', { method: 'DELETE' }).catch(e => msg(e.message, false)); me = null; render(); };
  root.querySelectorAll('[data-accept]').forEach(b => b.onclick = async () => { try {
    await api('connections/' + b.dataset.accept, { method: 'POST', body: { action: 'accept' } });
    beacon('carpool_connect_accept'); await loadAll(); } catch (e) { msg(e.message, false); } });
  root.querySelectorAll('[data-decline]').forEach(b => b.onclick = async () => {
    await api('connections/' + b.dataset.decline, { method: 'POST', body: { action: 'decline' } }).catch(() => {}); await loadAll(); });
  root.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    await api('trips/' + b.dataset.del, { method: 'DELETE' }).catch(() => {}); await loadAll(); });
  root.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
    editing = myTrips.find(x => x.id === b.dataset.edit); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  root.querySelectorAll('[data-matches]').forEach(b => b.onclick = () => showMatches(b.dataset.matches));
  root.querySelectorAll('[data-report]').forEach(b => b.onclick = () => reportTrip(b.dataset.report));
}
async function reportTrip(tripId) {
  if (!tripId) return;
  await api('report', { method: 'POST', body: { tripId } }).catch(e => msg(e.message, false));
  msg(t('reported')); await loadAll();
}
async function showMatches(tripId) {
  const box = document.getElementById('cp-matches-' + tripId); if (!box) return;
  box.innerHTML = `<p class="cp-note">${esc(t('loading'))}</p>`;
  try {
    const { matches } = await api('matches?trip=' + encodeURIComponent(tripId));
    if (matches.length) beacon('carpool_match_shown');
    box.innerHTML = matches.length ? matches.map(m => `<div class="cp-item match">${tripLine(m)}
      <div class="cp-row"><button class="cp-btn primary small" data-connect="${esc(m.id)}">${esc(t('connect'))}</button>
      <button class="cp-btn small" data-report2="${esc(m.id)}">${esc(t('report'))}</button></div></div>`).join('')
      : `<p class="cp-note">${esc(t('no_matches'))}</p>`;
    box.querySelectorAll('[data-connect]').forEach(b => b.onclick = async () => { try {
      await api('connect', { method: 'POST', body: { tripId, otherTripId: b.dataset.connect } });
      beacon('carpool_connect_request'); b.textContent = t('requested'); b.disabled = true;
    } catch (e) { msg(e.message, false); } });
    box.querySelectorAll('[data-report2]').forEach(b => b.onclick = () => reportTrip(b.dataset.report2));
  } catch (e) { box.innerHTML = ''; msg(e.message, false); }
}

(async function init() {
  beacon('carpool_view');
  document.documentElement.lang = { en: 'en', zh: 'zh-CN', es: 'es' }[lang()];
  if (params.get('outcome')) { // one-click outcome link from email
    try { await api('outcome', { method: 'POST', body: { conn: params.get('outcome'), side: params.get('side'),
      happened: params.get('v') === 'yes', token: params.get('t') } });
      msg(params.get('v') === 'yes' ? t('outcome_yes') : t('outcome_no'));
    } catch (e) { msg(e.message, false); }
  }
  try { const c = await (await fetch('/data/catalog.json')).json(); resorts = c.resorts || []; } catch {}
  resorts.sort((a, b) => a.name.localeCompare(b.name));
  try { await loadAll(); } catch { render(); }
  const live = myTrips.find(x => x.live); if (live) showMatches(live.id);
})();
