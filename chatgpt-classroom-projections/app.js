{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = x => Math.round(x).toLocaleString('en-US'), usd = x => '$' + n0(x), trio = p => p.map(usd).join(' / ');
const LIK = ['High', 'Medium', 'Low', 'Unlikely'], TIER = ['Low', 'Medium', 'High'], COLOR = ['var(--low)', 'var(--med)', 'var(--high)'];
const EST = { cautious: 'Cautious', expected: 'Expected', high: 'High' }, OVER = { rare: 'Rare', some: 'Sometimes', common: 'Often' };
const KEY = 'iu-ai-credit-projection-2';
const fresh = () => JSON.parse(JSON.stringify(DEFAULTS));
let S = fresh(), D = null, R = null, C = null, FUND = 0, COURSES = [], drawn = null;
const open = new Set();

/* ---------- settings ---------- */
const radio = (name, val, label) => `<div class="rvt-radio"><input type="radio" name="${name}" id="${name}-${val}" value="${val}"><label for="${name}-${val}">${label}</label></div>`;
$('plans').innerHTML = PLANS.map((p, i) => `<div class="sp-opt">${radio('plan', i, trio(p))}<span id="ps-${i}"></span></div>`).join('') + `<div class="sp-opt">${radio('plan', 'best', '')}<span id="ps-best"></span></div><p class="sp-help sp-rate" id="best-h"></p>`;
$('ests').innerHTML = Object.entries(EST).map(([k, l]) => `<div class="sp-opt">${radio('est', k, l + ' estimate')}<span id="es-${k}"></span></div><p class="sp-help sp-rate">${ESTIMATES[k].map((v, i) => `${v}% ${LIK[i].toLowerCase()}`).join(', ')}</p>`).join('');
$('overs').innerHTML = Object.entries(OVER).map(([k, l]) => `<li>${radio('over', k, l)}</li>`).join('');

document.addEventListener('change', e => {
  const t = e.target;
  if (t.name === 'plan') S.plan = t.value === 'best' ? 'best' : +t.value;
  else if (t.name === 'est') S.estimate = t.value;
  else if (t.name === 'over') S.overlap = t.value;
  else if (t.dataset.course) toggleCourse(t.dataset.course, !t.checked);
  else if (t.dataset.grp) { const g = D.groups[+t.dataset.grp], cur = (S.groups[t.dataset.grp] || [g[1], g[2]]).slice(); cur[+t.dataset.part] = +t.value; S.groups[t.dataset.grp] = cur; }
  else return;
  update();
});
['usage', 'offset'].forEach(k => $(k).addEventListener('input', e => { S[k] = +e.target.value; update(); }));
const flip = on => e => { const id = e.target.id; if (id === 'multi' && S.multi !== on) S.multi = on; else if (id === 'makeup' && S.cen.makeup !== on) S.cen.makeup = on; else if (id === 'give' && S.cen.give !== on) S.cen.give = on; else return; update(); };
document.addEventListener('rvtSwitchToggledOn', flip(true));
document.addEventListener('rvtSwitchToggledOff', flip(false));
function toggleCourse(key, out) { S.out = S.out.filter(k => k !== key); if (out) S.out.push(key); }
$('outlist').addEventListener('click', e => { const b = e.target.closest('[data-back]'); if (b) { toggleCourse(b.dataset.back, false); update(); $('pick').focus(); } });
$('pick').addEventListener('click', () => { document.querySelector('[data-rvt-tab=courses]').click(); $('q').focus(); });
$('target').addEventListener('input', e => { const v = +e.target.value.replace(/[^\d.]/g, ''); if (v > 0) { S.target = v; update(); } });
$('target').addEventListener('change', e => { e.target.value = n0(S.target); });
$('reset').addEventListener('click', () => { const keep = S.cen; S = fresh(); Object.assign(S.cen, { total: keep.total, spent: keep.spent, asOf: keep.asOf }); sync(); update(); });

function sync() {
  ['plan-' + S.plan, 'est-' + S.estimate, 'over-' + S.overlap].forEach(id => { $(id).checked = true; });
  $('usage').value = S.usage; $('offset').value = S.offset; $('target').value = n0(S.target);
  [['multi', S.multi], ['makeup', S.cen.makeup], ['give', S.cen.give]].forEach(([id, on]) => { const m = $(id); if (m.switchOn && (m.getAttribute('aria-checked') === 'true') !== on) on ? m.switchOn() : m.switchOff(); });
  ['fs', 'st', 'fsEnd', 'stEnd', 'jan'].forEach(k => { $(k).value = S.cen[k]; });
  $('total').value = n0(S.cen.total); $('spent').value = n0(S.cen.spent); $('asOf').value = S.cen.asOf;
}

/* ---------- drawing ---------- */
let queued = false;
function update() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage unavailable */ }
  if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); }
}

function estimateSpend(k) {
  if (k === S.estimate) return R.spend;
  const r = project(D, Object.assign({}, S, { estimate: k })), o = S.plan === 'best' && optimize(r.total, FUND);
  return o ? o.spend : r.spend;
}
function draw() {
  if (!D) return;
  /* optimized amounts follow every other setting; central money left over adds to the target */
  FUND = S.target + central(S, 0).freed;
  const best = optimize(project(D, S).total, FUND); S.best = best ? best.price : null;
  R = project(D, S);
  C = central(S, R.spend);
  const d = R.spend - FUND, pct = R.spend / FUND * 100, fund = `${usd(FUND)} available`;
  $('big').textContent = usd(R.spend);
  $('big-max').textContent = `(Up to ${usd(project(D, Object.assign({}, S, { estimate: 'all' })).spend)} if every course asks)`;
  $('gaugefill').style.width = Math.min(100, pct) + '%';
  $('gauge').setAttribute('aria-label', `${Math.round(pct)}% of available classroom funding`);
  $('gap').textContent = Math.abs(d) <= FUND * 0.01 ? `Uses the ${fund}` : C.moved >= 1 ? `${usd(-d - C.moved)} left over` : `${usd(Math.abs(d))} ${d < 0 ? 'below' : 'above'} the ${fund}`;
  $('k-free-l').textContent = C.freed >= 1 ? 'From central' : 'To central'; $('k-free').textContent = usd(C.freed >= 1 ? C.freed : C.moved);
  centralSettings(); centralBar();
  $('k-uni').textContent = n0(R.unique);
  $('two').textContent = `About ${R.unique ? Math.round((1 - R.dist[0] / R.unique) * 100) : 0}% of approved students are in two or more approved classes.`;
  PLANS.forEach((p, i) => { $('ps-' + i).textContent = usd(R.total(p)); });
  Object.keys(EST).forEach(k => { $('es-' + k).textContent = usd(estimateSpend(k)); });
  document.querySelector('label[for=plan-best]').textContent = best ? trio(best.price) : 'Not available';
  $('ps-best').textContent = best ? usd(best.spend) : ''; $('plan-best').disabled = !best;
  $('best-h').textContent = best ? `Optimized to use ${usd(FUND)}. Updates when you change other settings.` : 'No courses are asking, so there is nothing to optimize.';
  $('cur-est').textContent = EST[S.estimate] + ' estimate';
  $('cur-multi').textContent = S.multi ? 'Several increases allowed' : 'Highest amount only';
  $('cur-out').textContent = S.out.length ? `${S.out.length} excluded` : 'None excluded';
  $('usage-v').textContent = S.usage + '%'; $('offset-v').textContent = S.offset + '%';
  $('multi-h').textContent = S.multi ? 'Students receive an increase for each approved class.' : 'Students receive only the highest amount approved.';
  $('outlist').innerHTML = S.out.length ? S.out.map(k => { const [c, t] = k.split('|'); return `<li><span><b>${esc(c)}</b> ${esc(t)}</span><button type="button" class="rvt-button rvt-button--plain rvt-button--small" data-back="${esc(k)}" aria-label="Include ${esc(c)} again">Include</button></li>`; }).join('') : '<li>None. Every flagged course can ask.</li>';
  tab();
}

/* ---------- central credits ---------- */
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September'];
const day = d => { const [y, m, n] = d.split('-').map(Number); return `${MON[m - 1]} ${n}, ${y}`; };
/* one plain sentence on whether the $1 million lasts */
function status() {
  if (C.out) return [true, `Central credits are projected to run out on ${day(C.out)}, ${usd(C.short)} short of covering demand through September 30.${C.moved >= 1 ? ` That includes ${usd(C.moved)} of unspent classroom money.` : ''}`];
  if (C.moved >= 1) return [false, `Central credits last through September 30 with ${usd(C.moved)} of unspent classroom money. Without it, they run out on ${day(C.outAlone)}.`];
  return [false, `Central credits last through September 30${C.freed >= 1 ? `, with ${usd(C.freed)} left over for classrooms` : ''}.`];
}
function centralSettings() {
  const c = S.cen, moved = R.spend - project(D, Object.assign({}, S, { cen: Object.assign({}, c, { st: 40, stEnd: 9 }) })).spend;
  $('fs-v').textContent = '$' + c.fs; $('st-v').textContent = '$' + c.st; $('jan-v').textContent = c.jan + '%';
  $('makeup-h').textContent = c.makeup ? 'Students in approved classes get back whatever the change takes away.' : 'Students in approved classes get only the classroom amount.';
  $('give-h').textContent = c.give ? `${usd(C.unspent)} of classroom money is unspent and can cover a shortfall.` : 'Unspent classroom money stays with classrooms.';
  $('cen-note').textContent = status()[1] + (S.plan !== 'best' && Math.abs(moved) >= 1 ? ` The student change ${moved > 0 ? 'adds' : 'removes'} ${usd(Math.abs(moved))} ${moved > 0 ? 'to' : 'from'} classroom spend.` : '');
}
const inK = x => x >= 1000 ? '$' + n0(x / 1000) + 'K' : x >= 0.5 ? usd(x) : '';
const short = d => { const [y, m, n] = d.split('-').map(Number); return `${MON[m - 1].slice(0, 3)}. ${n}, ${y}`.replace('May.', 'May'); };
function centralBar() {
  const pc = x => (x / shareOf() * 100).toFixed(1) + '%', list = g => POPULATIONS.filter(p => p[2] === g).map(p => `${p[0].toLowerCase()} ${pc(p[1])}`).join(', ');
  $('cen-share').textContent = `Faculty and staff use ${pc(shareOf('fs'))} (${list('fs')}). Students use ${pc(shareOf('st'))} (${list('st')}).`;
  const spent = S.cen.spent, all = spent + C.need, scale = Math.max(all, spent + C.funds, 1);
  $('c-big').textContent = usd(all);
  $('c-fill1').style.width = spent / scale * 100 + '%'; $('c-fill2').style.width = (spent + Math.min(C.need, C.funds)) / scale * 100 + '%';
  $('c-gauge').setAttribute('aria-label', `${usd(spent)} spent, ${usd(C.need)} projected`);
  $('c-gap').textContent = C.out ? `Runs out ${short(C.out)}, ${usd(C.short)} short` : C.moved >= 1 ? `Lasts through Sept. 30 with classroom money` : `Lasts through Sept. 30, ${usd(C.freed)} left over`;
  $('c-spent').textContent = usd(spent); $('c-left').textContent = usd(C.left);
  $('c-moved-l').textContent = C.freed >= 1 ? 'To classrooms' : 'From classrooms'; $('c-moved').textContent = usd(C.freed >= 1 ? C.freed : C.moved);
}
function centralView() {
  centralOverview();
  const ms = C.months.slice(1);
  $('t-cen').innerHTML = `<thead><tr><th scope="col">Month</th><th scope="col" class="n">Faculty and staff</th><th scope="col" class="n">Students</th><th scope="col" class="n">Central balance</th><th scope="col" class="n">Classroom spend</th></tr></thead><tbody><tr><th scope="row">Late Dec.</th><td class="n">${usd(C.months[0].fs)}</td><td class="n">${usd(C.months[0].st)}</td><td class="n">${usd(C.months[0].left)}</td><td class="n">–</td></tr>${ms.map((m, j) => `<tr><th scope="row">${MON[j]}</th><td class="n">${usd(m.fs)}</td><td class="n">${usd(m.st)}</td><td class="n${m.left < -0.5 ? ' sp-neg' : ''}">${m.left < -0.5 ? '−' + usd(-m.left) : usd(Math.max(0, m.left))}</td><td class="n">${j < 5 ? usd(R.monthly[j].reduce((a, b) => a + b, 0)) : '–'}</td></tr>`).join('')}</tbody>`;
}
function centralOverview() {
  const bars = HISTORY.map(h => ({ name: h[0], spent: h[1], next: 0, open: 0 })); bars[3].spent = Math.max(0, S.cen.spent - HISTORY.slice(0, 3).reduce((a, h) => a + h[1], 0));
  C.months.forEach((m, j) => { const v = { next: m.fs + m.st - m.open, open: m.open }; if (j) bars.push(Object.assign({ name: CEN_MONTHS[j - 1], spent: 0 }, v)); else Object.assign(bars[3], v); });
  const mx = Math.max(...bars.map(b => b.spent + b.next + b.open)), [bad, text] = status(), h = v => v / mx * 82;
  $('ov-note').innerHTML = `<div class="sp-alert${bad ? ' bad' : ''}">${esc(text)}</div>`;
  $('ov-openkey').hidden = !C.out;
  $('ov-cen').innerHTML = bars.map(b => `<div class="sp-col" data-tip="${b.name}${b.spent ? `|Spent: ${usd(b.spent)}` : ''}${b.next >= 1 ? `|Projected: ${usd(b.next)}` : ''}${b.open >= 1 ? `|Projected, no money left: ${usd(b.open)}` : ''}"><b>${inK(b.spent + b.next + b.open).replace('$', '')}</b>${b.open >= 1 ? `<span class="sp-open-fill" style="height:${h(b.open)}%"></span>` : ''}${b.next >= 1 ? `<span style="height:${h(b.next)}%;background:var(--stu)"></span>` : ''}${b.spent ? `<span style="height:${h(b.spent)}%;background:#75838f"></span>` : ''}</div>`).join('');
  $('ov-x').innerHTML = bars.map(b => `<span>${b.name}</span>`).join('');
}
$('jan').addEventListener('input', e => { S.cen.jan = +e.target.value; update(); });
['fs', 'st'].forEach(g => {
  $(g).addEventListener('input', e => { S.cen[g] = +e.target.value; update(); });
  $(g + 'End').addEventListener('change', e => { S.cen[g + 'End'] = +e.target.value; update(); });
});
['total', 'spent'].forEach(k => {
  $(k).addEventListener('input', e => { S.cen[k] = +e.target.value.replace(/[^\d.]/g, '') || 0; update(); });
  $(k).addEventListener('change', e => { e.target.value = n0(S.cen[k]); });
});
$('asOf').addEventListener('change', e => { const v = e.target.value; if (v >= '2026-09-01' && v <= '2026-12-31') { S.cen.asOf = v; update(); } else e.target.value = S.cen.asOf; });

/* sortable headings: [column, direction]; null keeps the table's own order */
const SORT = { sch: null, crs: ['stu', -1], grp: null };
const th = (tbl, key, label, cls = '', more = '') => { const on = SORT[tbl] && SORT[tbl][0] === key; return `<th scope="col"${cls ? ` class="${cls}"` : ''}${more}${on ? ` aria-sort="${SORT[tbl][1] > 0 ? 'ascending' : 'descending'}"` : ''}><button type="button" class="sp-sort" data-sort="${tbl} ${key}">${label}</button></th>`; };
const sorter = (tbl, val, tie) => (a, b) => { const [k, d] = SORT[tbl], x = val(a, k), y = val(b, k); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * d || tie(a, b); };
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-sort]'); if (!b || !D) return;
  const [tbl, key] = b.dataset.sort.split(' '), was = SORT[tbl];
  SORT[tbl] = was && was[0] === key ? [key, -was[1]] : [key, key === 'name' || key === 'allow' ? 1 : -1];
  tab();
  const nb = document.querySelector(`[data-sort="${tbl} ${key}"]`); if (nb) { nb.closest('.sp-scroll').scrollTop = 0; nb.focus({ preventScroll: true }); }
});

/* only the visible tab is drawn */
const VIEWS = { overview, central: centralView, schools, courses, groups, criteria() { amounts(S).forEach((p, t) => { $('cr-' + t).textContent = `(${usd(p)} a month)`; }); }, about() {} };
function tab() {
  const p = document.querySelector('[data-rvt-tab-panel]:not([hidden])');
  if (D && R && p) { drawn = p.dataset.rvtTabPanel; VIEWS[drawn](); }
}
['click', 'keyup'].forEach(ev => document.querySelector('[data-rvt-tablist]').addEventListener(ev, () => requestAnimationFrame(tab)));

/* Excluded courses get their own column; classes that were never flagged sit just before it. */
const CATS = { lik: [...LIK, 'Excluded'], tier: ['High', 'Medium', 'Low', 'None', 'Excluded'], code: ['Yes', 'Possibly', 'No', 'Excluded'] };
const catOf = { lik: x => x.lik, tier: x => x.lik > 2 ? 3 : 2 - x.tier, code: x => x.r[4] };
function tally(cat) {
  const C = CATS[cat].length, dep = D.depts.map(d => ({ cls: new Array(C).fill(0), stu: new Array(C).fill(0), cost: 0, tier: [0, 0, 0], flag: 0, c: d[3], s: d[4] }));
  R.rows.forEach(x => { const t = dep[x.r[0]], c = x.excluded ? C - 1 : catOf[cat](x); t.cls[c] += x.r[6]; t.stu[c] += x.r[5]; t.cost += x.cost; t.tier[x.tier] += x.cost; t.c -= x.r[6]; t.s -= x.r[5]; if (x.lik < 3) t.flag += x.r[5]; });
  dep.forEach(t => { t.cls[C - 2] += t.c; t.stu[C - 2] += t.s; });
  return dep;
}
const add = (a, b) => { ['cls', 'stu', 'tier'].forEach(k => b[k].forEach((v, i) => { a[k][i] = (a[k][i] || 0) + v; })); a.cost += b.cost; a.flag += b.flag; return a; };
const blank = () => ({ cls: [], stu: [], tier: [0, 0, 0], cost: 0, flag: 0 });
const SHORT = { 'Luddy School of Informatics, Computing, and Engineering': 'Luddy School', 'Hamilton Lugar School of Global and International Studies': 'Hamilton Lugar School', "O'Neill School of Public and Environmental Affairs": "O'Neill School", 'Eskenazi School of Art, Architecture + Design': 'Eskenazi School', 'Kelley School of Business': 'Kelley School' };
const sname = i => `${SHORT[D.schools[i][1]] || D.schools[i][1]}, ${D.schools[i][0]}`;
const tierTip = t => [2, 1, 0].map(k => `${TIER[k]}: ${usd(t[k])}`).join('|');
$('mkey').innerHTML = $('skey').innerHTML = [2, 1, 0].map(t => `<li><i style="background:${COLOR[t]}"></i>${TIER[t]} level</li>`).join('');

function overview() {
  const tot = R.monthly.map(m => m[0] + m[1] + m[2]), mx = Math.max(1, ...tot);
  const dep = tally('lik'), all = dep.reduce(add, blank()), cost = [0, 0, 0, 0, 0], ask = [0, 0, 0, 0, 0];
  R.rows.forEach(x => { const c = x.excluded ? 4 : x.lik; cost[c] += x.cost; ask[c] += x.seats; });
  $('t-lik').innerHTML = `<thead><tr><th scope="col">Likelihood</th><th scope="col" class="n">Classes</th><th scope="col" class="n">Students</th><th scope="col" class="n sp-xtra">Approved</th><th scope="col" class="n">Spend</th></tr></thead><tbody>${CATS.lik.map((l, i) => `<tr><th scope="row">${l}</th><td class="n">${n0(all.cls[i])}</td><td class="n">${n0(all.stu[i])}</td><td class="n sp-xtra">${n0(ask[i])}</td><td class="n">${usd(cost[i])}</td></tr>`).join('')}</tbody>`;
  $('months').innerHTML = R.monthly.map((m, j) => `<div class="sp-col" data-tip="${MONTHS[j]}|${tierTip(m)}"><b>$${(tot[j] / 1000).toFixed(tot[j] < 1e5 && innerWidth > 1050 ? 1 : 0)}K</b>${[2, 1, 0].map(t => `<span style="height:${m[t] / mx * 80}%;background:${COLOR[t]}"></span>`).join('')}</div>`).join('');
  const sch = D.schools.map(blank); dep.forEach((t, i) => add(sch[D.depts[i][0]], t));
  const fit = Math.max(3, Math.min(14, Math.floor($('sbars').clientHeight / 38) || 8));
  const top = sch.map((s, i) => [i, s]).sort((a, b) => b[1].cost - a[1].cost).slice(0, innerWidth < 760 ? 8 : fit), m2 = Math.max(1, top[0][1].cost);
  $('sbars').innerHTML = top.map(([i, s]) => `<div class="sp-bar" data-tip="${esc(sname(i))}|${tierTip(s.tier)}"><div><span>${esc(sname(i))}</span><b>${usd(s.cost)}</b></div><p>${[2, 1, 0].filter(t => s.tier[t] > 0).map(t => `<i style="width:${s.tier[t] / m2 * 100}%;background:${COLOR[t]}"></i>`).join('')}</p></div>`).join('');
}

let OTHER = null, asked = false;   // courses with no sign of AI need, loaded the first time a department opens
function loadOther() {
  if (asked) return; asked = true;
  fetch('other-courses.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(list => { OTHER = new Map(); list.forEach(c => { if (!OTHER.has(c[0])) OTHER.set(c[0], []); OTHER.get(c[0]).push(c); }); })
    .catch(() => { OTHER = 'failed'; asked = false; }).finally(() => { if (drawn === 'schools') schools(); });
}
function schools() {
  const cat = $('cat').value, names = CATS[cat], C = names.length, dep = tally(cat);
  const node = (key, name) => Object.assign(blank(), { key, name, kids: [] }), sum = v => v.reduce((a, b) => a + (b || 0), 0);
  /* campus > school > department; courses are built only for open departments */
  const camps = new Map(), sch = D.schools.map((s, i) => { if (!camps.has(s[0])) camps.set(s[0], node('c' + s[0], s[0])); const n = node('s' + i, s[1]); camps.get(s[0]).kids.push(n); return n; });
  dep.forEach((t, i) => { const d = Object.assign(add(node('d' + i, D.depts[i][1]), t), { dept: i }), k = D.depts[i][0]; sch[k].kids.push(d); add(sch[k], t); add(camps.get(D.schools[k][0]), t); });
  const total = [...camps.values()].reduce(add, blank());
  const plain = (a, b) => b.cost - a.cost || b.flag - a.flag || sum(b.stu) - sum(a.stu) || a.name.localeCompare(b.name);
  const val = (n, k) => k === 'name' ? n.name : k === 'cost' ? n.cost : (k[0] === 'c' ? n.cls : n.stu)[+k.slice(1)] || 0;
  const order = SORT.sch ? sorter('sch', val, plain) : plain, campOrder = SORT.sch ? order : (a, b) => sum(b.cls) - sum(a.cls);
  const inDept = d => {
    const m = new Map(), get = (code, title) => { const k = code + '|' + title; if (!m.has(k)) m.set(k, Object.assign(node('', code + ' ' + title), { cls: new Array(C).fill(0), stu: new Array(C).fill(0) })); return m.get(k); };
    R.rows.forEach(x => { if (x.r[0] !== d) return; const n = get(x.r[1], x.r[2]), c = x.excluded ? C - 1 : catOf[cat](x); n.cls[c] += x.r[6]; n.stu[c] += x.r[5]; n.cost += x.cost; if (x.lik < 3) n.flag += x.r[5]; });
    if (OTHER instanceof Map) (OTHER.get(d) || []).forEach(c => { const n = get(c[1], c[2]); n.stu[C - 2] += c[3]; n.cls[C - 2] += c[4]; });
    return [...m.values()];
  };
  const cells = t => names.map((_, c) => `<td class="n g">${t.cls[c] ? n0(t.cls[c]) : '–'}</td><td class="n">${t.stu[c] ? n0(t.stu[c]) : '–'}</td>`).join('') + `<td class="n g">${usd(t.cost)}</td>`;
  const row = (n, level) => {
    const isOpen = open.has(n.key);
    let html = `<tr class="l${level}"><th scope="row">${level < 3 ? `<button type="button" class="sp-open" data-node="${esc(n.key)}" aria-expanded="${isOpen}">${esc(n.name)}</button>` : esc(n.name)}</th>${cells(n)}</tr>`;
    if (level === 3 || !isOpen) return html;
    if (level === 2) {
      html += inDept(n.dept).sort(order).map(k => row(k, 3)).join('');
      if (!(OTHER instanceof Map)) { html += `<tr class="l3"><th scope="row" colspan="${C * 2 + 2}">${OTHER === 'failed' ? 'The remaining courses did not load. Close and reopen this department to try again.' : 'Loading the remaining courses'}</th></tr>`; if (!OTHER) loadOther(); }
      return html;
    }
    return html + n.kids.sort(order).map(k => row(k, level + 1)).join('');
  };
  $('t-sch').innerHTML = `<thead><tr>${th('sch', 'name', 'Campus and school', 'sp-wide', ' rowspan="2"')}${names.map(x => `<th scope="colgroup" colspan="2" class="g">${x}</th>`).join('')}${th('sch', 'cost', 'Spend*', 'n g', ' rowspan="2"')}</tr><tr>${names.map((_, c) => th('sch', 'c' + c, 'Classes', 'n g') + th('sch', 's' + c, 'Students', 'n')).join('')}</tr></thead><tbody><tr class="sp-now"><th scope="row">All campuses</th>${cells(total)}</tr>${[...camps.values()].sort(campOrder).map(n => row(n, 0)).join('')}</tbody>`;
}

function courses() {
  const q = $('q').value.trim().toLowerCase(), only = $('cshow').value, act = document.activeElement && document.activeElement.dataset.course, box = $('crs-box'), top = box.scrollTop;
  const info = new Map();
  R.rows.forEach(x => { const k = x.r[1] + '|' + x.r[2], c = info.get(k); if (c) c.cost += x.cost; else info.set(k, { x, cost: x.cost }); });
  /* each course on its own: it asks, is approved, and no student is covered by another class */
  project(D, Object.assign({}, S, { estimate: 'all', multi: true })).rows.forEach(x => { const c = info.get(x.r[1] + '|' + x.r[2]); c.max = (c.max || 0) + x.cost; });
  const list = COURSES.filter(c => (!q || c.k.toLowerCase().replace('|', ' ').includes(q)) && (!only || S.out.includes(c.k)));
  const val = (c, k) => { const i = info.get(c.k); return k === 'name' ? c.k : k === 'allow' ? +!S.out.includes(c.k) : k === 'lik' ? 3 - i.x.lik : k === 'tier' ? i.x.tier : k === 'cost' ? i.cost : k === 'max' ? i.max : c[k]; };
  list.sort(sorter('crs', val, (a, b) => b.stu - a.stu || a.k.localeCompare(b.k)));
  $('qnote').textContent = `Clear a check box to stop a course from asking. Select a heading to sort. ${n0(list.length)} of ${n0(COURSES.length)} courses shown. Courses with no sign of AI need are left off, because they add no cost.`;
  $('t-crs').innerHTML = `<thead><tr>${th('crs', 'allow', 'Allow')}${th('crs', 'name', 'Course')}${th('crs', 'lik', 'Likelihood')}${th('crs', 'tier', 'Level')}${th('crs', 'cls', 'Classes', 'n')}${th('crs', 'stu', 'Students', 'n')}${th('crs', 'max', 'Maximum', 'n')}${th('crs', 'cost', 'Spend*', 'n')}</tr></thead><tbody>${list.map(c => { const i = info.get(c.k), out = S.out.includes(c.k); return `<tr${out ? ' class="off"' : ''}><td><div class="rvt-checkbox rvt-checkbox--sr-only-label"><input type="checkbox" id="crs-${c.i}" data-course="${esc(c.k)}"${out ? '' : ' checked'}><label for="crs-${c.i}">Allow ${esc(c.k.replace('|', ' '))}</label></div></td><th scope="row">${esc(c.code)} <span class="rvt-text-regular">${esc(c.title)}</span></th><td>${LIK[i.x.lik]}</td><td>${TIER[i.x.tier]}</td><td class="n">${n0(c.cls)}</td><td class="n">${n0(c.stu)}</td><td class="n">${out ? '–' : usd(i.max)}</td><td class="n">${out ? 'Excluded' : usd(i.cost)}</td></tr>`; }).join('')}</tbody>`;
  box.scrollTop = top;
  if (act) { const b = [...document.querySelectorAll('[data-course]')].find(e => e.dataset.course === act); if (b) b.focus({ preventScroll: true }); }
}

function groups() {
  const g = D.groups.map(() => [0, 0, 0]); R.rows.forEach(x => { const t = g[x.r[3]]; t[0] += x.r[6]; t[1] += x.r[5]; t[2] += x.cost; });
  const act = document.activeElement && document.activeElement.id;
  const sel = (i, part, opts, v) => `<select class="rvt-select" id="g${i}-${part}" data-grp="${i}" data-part="${part}" aria-label="${esc(D.groups[i][0])}, ${part ? 'level' : 'likelihood'}">${opts.map(([val, l]) => `<option value="${val}"${val === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  const rate = i => S.groups[i] || [D.groups[i][1], D.groups[i][2]], ids = D.groups.map((_, i) => i);
  if (SORT.grp) ids.sort(sorter('grp', (i, k) => k === 'name' ? D.groups[i][0] : k === 'lik' ? 3 - rate(i)[0] : k === 'tier' ? rate(i)[1] : g[i][{ cls: 0, stu: 1, cost: 2 }[k]], (a, b) => a - b));
  $('t-grp').innerHTML = `<thead><tr>${th('grp', 'name', 'Course group')}${th('grp', 'lik', 'Likelihood')}${th('grp', 'tier', 'Extra credit level')}${th('grp', 'cls', 'Classes', 'n')}${th('grp', 'stu', 'Students', 'n')}${th('grp', 'cost', 'Spend', 'n')}</tr></thead><tbody>${ids.map(i => { const x = D.groups[i]; const c = S.groups[i] || [x[1], x[2]]; return `<tr><th scope="row">${esc(x[0])}</th><td>${sel(i, 0, LIK.map((l, v) => [v, l]), c[0])}</td><td>${sel(i, 1, [[2, 'High'], [1, 'Medium'], [0, 'Low']], c[1])}</td><td class="n">${n0(g[i][0])}</td><td class="n">${n0(g[i][1])}</td><td class="n">${usd(g[i][2])}</td></tr>`; }).join('')}</tbody>`;
  if (act && /^g\d+-\d$/.test(act) && $(act)) $(act).focus({ preventScroll: true });
}

$('cat').addEventListener('change', () => { if (SORT.sch && SORT.sch[0] !== 'name' && SORT.sch[0] !== 'cost') SORT.sch = null; if (D) schools(); });
$('cshow').addEventListener('change', () => D && courses());
$('q').addEventListener('input', () => D && courses());
$('t-sch').addEventListener('click', e => {
  const b = e.target.closest('[data-node]'); if (!b) return;
  const key = b.dataset.node, box = $('sch-box'), top = box.scrollTop;
  if (open.has(key)) open.delete(key); else { open.add(key); if (key[0] === 'd' && OTHER === 'failed') OTHER = null; }
  schools(); box.scrollTop = top;
  const nb = [...document.querySelectorAll('[data-node]')].find(x => x.dataset.node === key); if (nb) nb.focus({ preventScroll: true });
});
$('collapse').addEventListener('click', () => { open.clear(); if (D) schools(); });
let rs; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => { if (drawn === 'overview') tab(); }, 120); });

/* ---------- settings column: fade and note while there is more below ---------- */
const side = $('settings'), hint = () => { $('more').hidden = side.scrollHeight - side.clientHeight - side.scrollTop < 24; };
side.addEventListener('scroll', hint, { passive: true });
const sideSize = new ResizeObserver(hint); sideSize.observe(side); [...side.children].forEach(c => sideSize.observe(c));

/* ---------- chart tooltip ---------- */
document.addEventListener('pointermove', e => {
  const t = e.target.closest && e.target.closest('[data-tip]'), tip = $('tip');
  if (!t) { tip.hidden = true; return; }
  tip.replaceChildren(...t.dataset.tip.split('|').map((s, i) => { const d = document.createElement('div'); d.textContent = s; if (!i) d.style.fontWeight = 700; return d; }));
  tip.hidden = false; tip.style.left = Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14) + 'px'; tip.style.top = Math.min(innerHeight - tip.offsetHeight - 8, e.clientY + 14) + 'px';
});

/* ---------- start ---------- */
const hot = window.claude && window.claude.hot;
function start(saved) {
  let s = saved && saved.S;
  if (!s) try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* none saved */ }
  if (s && s.v === 2) { s.v = 3; if (s.usage === 50) s.usage = DEFAULTS.usage; }   // keep earlier choices, take the new usage default
  if (s && s.plan === 'custom') s.plan = 'best';
  if (s && s.v === DEFAULTS.v) S = Object.assign(fresh(), s, { cen: Object.assign(fresh().cen, s.cen) });
  if (typeof Rivet !== 'undefined') Rivet.init();
  sync();
  fetch('data.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => {
    D = prepare(d);
    const m = new Map(); D.rows.forEach(r => { const k = r[1] + '|' + r[2], c = m.get(k) || { k, code: r[1], title: r[2], stu: 0, cls: 0, i: m.size }; c.stu += r[5]; c.cls += r[6]; m.set(k, c); }); COURSES = [...m.values()];
    draw();
  }).catch(err => { console.error(err); $('gap').textContent = 'The enrollment data did not load. Refresh the page to try again.'; });
}
if (hot && hot.snapshot) hot.snapshot(() => ({ S }));
if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
}
