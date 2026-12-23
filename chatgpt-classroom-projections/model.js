/* Projection model for spring 2027 additional AI credits.
   Rows: [dept, course, title, group, coding, students, classes, session kind (F/E/S), start month, months].
   Tiers and likelihoods are indexed; tier 0 Low, 1 Medium, 2 High; likelihood 0 High, 1 Medium, 2 Low, 3 None.

   Student overlap: a student in an approved class takes L classes in all. Each of the other L-1 is
   an approved class of tier t with probability r[t]. When only the highest level counts, an approved
   class keeps its cost only if no other class outranks it, and ties split the cost evenly. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May'];

/* Monthly amounts per student for Low, Medium and High. */
const PLANS = [[5, 15, 30], [10, 25, 50], [20, 50, 100], [30, 75, 150], [40, 100, 200]];
/* Chance that a High, Medium or Low likelihood class asks, in percent. */
const ESTIMATES = { cautious: [30, 8, 2], expected: [50, 25, 10], high: [75, 40, 15] };
/* Every rated course asks. Used for maximums, not offered as an estimate. */
ESTIMATES.all = [100, 100, 100];
/* How often students share approved classes: classes per student, and percent of
   their other classes taken in the same department. */
const OVERLAPS = { rare: [4.5, 0], some: [4.5, 60], common: [5.5, 90] };
const EIGHT_WEEK_MONTHS = 2, MOST = 1000;

const DEFAULTS = {
  v: 3, plan: 1, best: null, estimate: 'expected', usage: 85, offset: 0,
  multi: false, overlap: 'some', target: 800000,
  out: ['BUS-X 201|AI Skills in Business'], groups: {},
  /* Central credits for all users: program total, spend since September 1 and the date of that figure. */
  cen: { fs: 40, st: 40, fsEnd: 9, stEnd: 9, makeup: true, give: true, jan: 35, total: 1000000, spent: 461393, asOf: '2026-12-23' }
};
/* 'best' is the optimized set, recalculated by the page whenever a setting changes. */
const amounts = S => S.plan === 'best' ? S.best || PLANS[1] : PLANS[S.plan];

/* ---------- central credits for all users ---------- */
/* Reported use by population, for proportions only. Hourly workers sit with the group they belong to. */
const POPULATIONS = [
  ['Faculty', 403916.82, 'fs'], ['Staff', 152514.92, 'fs'], ['Regular hourly', 113446.62, 'fs'],
  ['Undergraduate students', 168442.38, 'st'], ['Graduate students', 74162.86, 'st'], ['Student hourly', 171837.36, 'st']
];
const shareOf = g => POPULATIONS.reduce((a, p) => a + (!g || p[2] === g ? p[1] : 0), 0);
const TODAY = 40, CEN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep'];
/* Central spend at a monthly allowance of `c` dollars, relative to spend at today's $40.
   Shape from current use: about 700 people reach $40 and about 3,000 more average $24, spread
   between $0 and $40. Above $40, people at the limit are assumed to use half of any increase. */
function centralShape(c) {
  const mid = Math.min(c, TODAY), some = mid - Math.pow(mid, 2.5) / (2.5 * Math.pow(TODAY, 1.5));
  return (700 * (mid + Math.max(0, c - TODAY) / 2) + 3000 * some) / (700 * TODAY + 3000 * 24);
}
/* Daily forecast of central demand at today's $40, from actual spend.
   November and December run at one settled daily rate, which carries forward. September and October are
   not used: the tool has since been changed to prevent spending at that level. January opens `jan`
   percent above the settled rate for 30 days; no increase is expected in August or September.
   Breaks and summer run below the settled rate, more so for students. Those cuts are assumptions. */
const HISTORY = [['Sep', 187000, 30], ['Oct', 122000, 31], ['Nov', 87000, 30], ['Dec', 66000, 23]];
const SETTLED = (HISTORY[2][1] + HISTORY[3][1]) / (HISTORY[2][2] + HISTORY[3][2]);
const SPRING = '2027-01-11', SUMMER = '2027-05-08', FALL = '2027-08-23', LAST = '2027-09-30';
const QUIET = { break: { fs: 0.5, st: 0.2 }, summer: { fs: 0.8, st: 0.4 } };
const dayNo = d => Math.round(Date.parse(d) / 864e5), dayStr = n => new Date(n * 864e5).toISOString().slice(0, 10);
function dailyDemand(n, g, jan) {
  const d = dayStr(n), quiet = d < SPRING ? QUIET.break : d >= SUMMER && d < FALL ? QUIET.summer : null;
  const lift = d >= SPRING && n - dayNo(SPRING) < 30 ? 1 + jan / 100 : 1;
  return SETTLED * (quiet ? quiet[g] : lift) * shareOf(g) / shareOf();
}
/* Central credits from the day after `asOf` to September 30, with money moving both ways:
   unspent classroom money covers a central shortfall, and central money nobody will need goes to classrooms. */
function central(S, classSpend) {
  const c = S.cen, from = dayNo(c.asOf) + 1, to = dayNo(LAST), days = [];
  const rate = { fs: centralShape(c.fs), st: centralShape(c.st) }, end = { fs: c.fsEnd, st: c.stEnd };
  for (let n = from; n <= to; n++) {
    const d = dayStr(n), y = +d.slice(0, 4), m = y === 2026 ? 0 : +d.slice(5, 7), v = {};
    ['fs', 'st'].forEach(g => { v[g] = dailyDemand(n, g, c.jan) * (m === 0 ? 1 : m <= end[g] ? rate[g] : 0); });
    days.push([d, m, v.fs, v.st]);
  }
  const need = days.reduce((a, x) => a + x[2] + x[3], 0), left = Math.max(0, c.total - c.spent), gap = Math.max(0, need - left);
  const over = S.target - classSpend, unspent = over < S.target * 0.01 ? 0 : over,   // ignore whole-dollar rounding
     moved = c.give ? Math.min(gap, unspent) : 0;
  const dry = funds => { let sum = 0; for (const x of days) { sum += x[2] + x[3]; if (sum > funds + 0.5) return x[0]; } return null; };
  const months = Array.from({ length: 10 }, () => ({ fs: 0, st: 0, open: 0, left: 0 })), funds = left + moved;
  let sum = 0;
  days.forEach(x => { const m = months[x[1]], t = x[2] + x[3], before = sum; sum += t; m.fs += x[2]; m.st += x[3]; m.open += Math.max(0, Math.min(t, sum - Math.max(funds, before))); });
  let bal = funds; months.forEach(m => { bal -= m.fs + m.st; m.left = bal; });
  return { months, need, left, funds, moved, unspent, gap, short: gap - moved < 0.5 ? 0 : gap - moved, freed: Math.max(0, left - need), out: gap - moved < 0.5 ? null : dry(funds), outAlone: gap ? dry(left) : null };
}
/* Dollars a month each student loses (or gains, if negative) against today's $40, January to May. */
const studentGap = S => MONTHS.map((_, j) => TODAY - (j < S.cen.stEnd ? S.cen.st : 0));

/* Expected share of its own cost that a class of tier rank t keeps, given `L` classes in total. */
function keepShare(rSame, rAbove, L) {
  const lower = Math.max(0, 1 - rSame - rAbove);
  if (rSame < 1e-9) return Math.pow(Math.max(0, 1 - rAbove), L - 1);
  return (Math.pow(lower + rSame, L) - Math.pow(lower, L)) / (L * rSame);
}

/* [number of classes, weight] pairs; a half class splits evenly between whole numbers. */
function loadMix(load) {
  const lo = Math.floor(load), f = load - lo;
  return f ? [[lo, 1 - f], [lo + 1, f]] : [[lo, 1]];
}

function prepare(data) {
  const seats = data.pools.map(() => 0);
  data.depts.forEach(d => { seats[d[2]] += d[4]; });
  return Object.assign({}, data, { seats, allSeats: seats.reduce((a, b) => a + b, 0) });
}

function project(D, S) {
  const price = amounts(S), chance = ESTIMATES[S.estimate], out = new Set(S.out), nPool = D.pools.length;
  // sums of approved seats by department: [month 0-4, plus 5 = whole term][level]
  const zero = () => Array.from({ length: 6 }, () => [0, 0, 0]);
  const pool = Array.from({ length: nPool }, zero), all = zero(), own = new Map(), courseSeats = new Map();
  const rows = D.rows.map(r => {
    const [lik, tier] = S.groups[r[3]] || [D.groups[r[3]][1], D.groups[r[3]][2]], p = D.depts[r[0]][2];
    const excluded = out.has(r[1] + '|' + r[2]), seats = lik > 2 || excluded ? 0 : chance[lik] / 100 * r[5];
    const k = r[7] === 'E' ? EIGHT_WEEK_MONTHS : r[9], s = Math.min(r[8], 6 - k) - 1, key = p + '|' + r[1];
    if (!own.has(key)) own.set(key, zero());
    const o = own.get(key);
    for (let j = 0; j < 6; j++) if (j === 5 || (j >= s && j < s + k)) { pool[p][j][tier] += seats; all[j][tier] += seats; o[j][tier] += seats; }
    courseSeats.set(key, (courseSeats.get(key) || 0) + r[5]);
    return { r, lik, tier, p, excluded, seats, s, k, key };
  });
  const [load, focus] = OVERLAPS[S.overlap], mix = loadMix(load), h = focus / 100;
  const dist = [0, 0, 0, 0]; let unique = 0, uniqueMonths = 0;
  /* chance that one of a student's other classes is approved at each level */
  function rates(x, j) {
    const o = own.get(x.key)[j], cs = courseSeats.get(x.key), nA = D.seats[x.p] - cs, w = nA <= 0 ? 0 : h;
    return [0, 1, 2].map(t => (w ? w * (pool[x.p][j][t] - o[t]) / nA : 0) + (1 - w) * (all[j][t] - o[t]) / (D.allSeats - cs));
  }
  const A = MONTHS.map(() => [0, 0, 0]), U = MONTHS.map(() => [0, 0, 0]), use = S.usage / 100 * (1 - S.offset / 100);
  const choose = (n, k) => { let c = 1; for (let i = 0; i < k; i++) c = c * (n - i) / (i + 1); return c; };
  rows.forEach(x => {
    x.paid = [0, 0, 0, 0, 0]; x.uniq = 0;
    if (!x.seats) return;
    for (let j = x.s; j < x.s + x.k; j++) {
      const r = rates(x, j), up = r.slice(x.tier + 1).reduce((a, b) => a + b, 0), any = r[0] + r[1] + r[2];
      let keep = 0, u = 0;
      mix.forEach(([L, w]) => { keep += w * keepShare(r[x.tier], up, L); u += w * keepShare(any, 0, L); });
      const sm = x.seats * (S.multi ? 1 : keep);
      x.paid[j] = sm; A[j][x.tier] += sm; U[j][x.tier] += S.multi ? x.seats * u : sm; uniqueMonths += x.seats * u;
    }
    const r = rates(x, 5), any = Math.min(1, r[0] + r[1] + r[2]);
    mix.forEach(([L, w]) => {
      for (let k = 0; k < L; k++) {
        const c = x.seats * w * choose(L - 1, k) * Math.pow(any, k) * Math.pow(1 - any, L - 1 - k) / (k + 1);
        x.uniq += c; dist[Math.min(k, 3)] += c;
      }
    });
    unique += x.uniq;
  });
  /* Cost of any set of amounts, by month and level. Approved students are assumed to use their whole
     central allowance first, so a smaller allowance moves that need onto the classroom credits:
     on top of the amounts when it is made up, otherwise only until each amount is used up. */
  const gap = studentGap(S).map(g => g * (1 - S.offset / 100));
  const cost = p => A.map((m, j) => m.map((sm, t) => {
    const used = sm * p[t] * use, move = U[j][t] * gap[j];
    if (move <= 0) return Math.max(0, used + move);
    return used + (S.cen.makeup ? move : Math.min(move, sm * p[t] * (1 - use)));
  }));
  const total = p => cost(p).reduce((a, m) => a + m[0] + m[1] + m[2], 0), monthly = cost(price);
  rows.forEach(x => { x.cost = 0; if (x.seats) x.paid.forEach((sm, j) => { if (sm) x.cost += sm / A[j][x.tier] * monthly[j][x.tier]; }); });
  return { rows, use, total, spend: total(price), unique, uniqueMonths, dist, monthly, requests: rows.reduce((a, x) => a + x.seats, 0) };
}

/* Finds whole-dollar monthly amounts that bring projected spend to the target,
   keeping Medium at 2.5 times Low and High at 5 times Low. `total` prices a set of amounts. */
function optimize(total, target) {
  const ratio = [1, 2.5, 5], at = k => ratio.map(x => x * k);
  if (total(at(MOST / 5)) - total(at(0)) <= 0) return null;
  let lo = 0, hi = MOST / 5;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (total(at(m)) < target) lo = m; else hi = m; }
  const exact = at(hi); let best = null;
  const near = t => [-3, -2, -1, 0, 1, 2, 3].map(d => Math.round(exact[t]) + d).filter(v => v >= 1 && v <= MOST);
  for (const x of near(0)) for (const y of near(1)) for (const z of near(2)) {
    if (x > y || y > z) continue;
    const c = total([x, y, z]), drift = [x, y, z].reduce((s, v, t) => s + Math.abs(v - exact[t]) / Math.max(1, exact[t]), 0);
    const score = Math.abs(c - target) / target + 0.03 * drift;
    if (!best || score < best.score) best = { price: [x, y, z], spend: c, score };
  }
  return best;
}
if (typeof module !== 'undefined') module.exports = { ESTIMATES, DEFAULTS, PLANS, prepare, project, optimize, central, centralShape, shareOf, HISTORY, SETTLED };
