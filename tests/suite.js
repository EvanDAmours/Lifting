/* Lift Ledger test suite.
   Run from the repository root:  node tests/suite.js
   Needs Node and Playwright with Chromium. Uses made-up training data only. Exit code 0 means every check passed. */
'use strict';
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const HTML = path.join(__dirname, '..', 'index.html');
/* The page is served with one extra line that exposes the engine to the tests. The app itself is unchanged. */
const HOOK = '\nwindow.__t = { plan: plan, EX: EX, ROT: ROT, MUSCLES: MUSCLES, WHY: WHY, volumePlanned: volumePlanned, rmFactor: rmFactor, e1rm: e1rm, stepOf: stepOf,' +
  ' practiceDay: practiceDay, runUp: runUp, testDate: testDate, taperN: taperN, restColor: restColor, defaultSid: defaultSid };\n})();';
function page0() { const src = fs.readFileSync(HTML, 'utf8'), i = src.lastIndexOf('\n})();'); return src.slice(0, i) + HOOK + src.slice(i + 6); }
const server = http.createServer((q, r) => {
  if (q.url.split('?')[0] === '/' || q.url.startsWith('/index.html')) { r.setHeader('Content-Type', 'text/html'); r.end(page0()); return; }
  r.statusCode = 404; r.end();
});

/* ── tiny test runner ── */
let pass = 0, fail = 0; const failures = [], pageErrors = []; const tests = [];
const T = (name, fn) => tests.push([name, fn]);
const show = v => JSON.stringify(v);
function ok(c, msg, got) { if (c) pass++; else { fail++; failures.push('  ✗ ' + msg + (got !== undefined ? '  → got: ' + (typeof got === 'string' ? got : show(got)) : '')); } }
function eq(a, b, msg) { ok(show(a) === show(b), msg, a); }

/* ── fixtures ── */
const MON = '2026-11-16T17:00:00Z';   // a Monday, noon in Toronto
let URL0 = '';
let nid = 0;
const sess = (date, sid, entries, extra = {}) => Object.assign({ id: 's' + (++nid), t: nid, date, sid, name: sid, deload: false, entries }, extra);
const sets = (w, reps, rir, k = 'work') => reps.map((r, i) => { const s = { k, w, r }; const x = Array.isArray(rir) ? rir[i] : rir; if (x != null) s.rir = x; return s; });
const top = (w, r, rir, bo = []) => [{ k: 'top', w, r, rir }].concat(bo.map(([bw, br]) => ({ k: 'bo', w: bw, r: br, rir: 2 })));
const OWNER = sessions => ({ meta: { profile: { owner: true, t: 1 } }, sessions: sessions || [] });

let browser;
async function open({ time = MON, state = OWNER([]), hash = '', width = 390 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, timezoneId: 'America/Toronto' });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', e => pageErrors.push(e.message));
  await page.clock.setFixedTime(new Date(time));
  await page.goto(URL0 + hash);
  if (state !== null) { await page.evaluate(s => localStorage.setItem('liftledger.v1', JSON.stringify(s)), state); await page.reload(); }
  await page.waitForSelector('.hero-title');
  return { ctx, page };
}
const ev = (page, fn, arg) => page.evaluate(fn, arg);
const planOf = (page, ex, n, sid, deload = false) => ev(page, ([ex, n, sid, deload]) => {
  const p = window.__t.plan(ex, n, deload, sid); return { w: p.w, status: p.status, note: p.note, rows: p.rows.map(r => ({ k: r.k, w: r.w, t: r.tr || r.t, one: !!r.one })) };
}, [ex, n, sid, deload]);
async function withState(sessions, fn, opts = {}) { const { ctx, page } = await open(Object.assign({ state: OWNER(sessions) }, opts)); try { await fn(page); } finally { await ctx.close(); } }
const pick = (page, sid) => page.click(`#v-today .picker [data-sid="${sid}"]`);
const cards = page => page.$$eval('#v-today [data-card]', c => c.map(x => x.dataset.card));
const W = (page, ex) => page.$$eval(`#v-today [data-card="${ex}"] [data-f="w"]`, i => i.map(x => x.value));
const PH = (page, ex) => page.$$eval(`#v-today [data-card="${ex}"] [data-f="r"]`, i => i.map(x => x.placeholder));
const chip = (page, ex) => page.$eval(`#v-today [data-card="${ex}"] .chip`, e => e.textContent);
const act = (page, ex, a) => page.click(`#v-today [data-card="${ex}"] [data-act="${a}"]`);
const go = async (page, tab) => { await page.click(`a[data-tab="${tab}"]`); await page.waitForTimeout(150); };
const store = page => ev(page, () => JSON.parse(localStorage.getItem('liftledger.v1')));
async function reps(page, ex, rr) { for (let i = 0; i < rr.length; i++) await page.fill(`#r-${ex}-${i}`, String(rr[i])); }
async function finish(page) {
  await page.click('[data-act="finish"]'); await page.waitForTimeout(80);
  if (await page.$('[data-act="finish"]')) { await page.click('[data-act="finish"]').catch(() => {}); await page.waitForTimeout(80); }
}

/* ════════════════ The program itself ════════════════ */
T('every planned exercise exists, is explained and stays at 12 reps or fewer', async () => withState([], async page => {
  const r = await ev(page, () => {
    const t = window.__t, out = [];
    t.ROT.forEach(d => d.items.forEach(([id, n]) => out.push({ day: d.id, id, n, ex: !!t.EX[id], why: !!t.WHY[id], range: t.EX[id] && t.EX[id].range, type: t.EX[id] && t.EX[id].type })));
    return out;
  });
  ok(r.length > 30, 'the week has a full program', r.length);
  r.forEach(x => {
    ok(x.ex, x.day + ': ' + x.id + ' is a known exercise');
    ok(x.why, x.day + ': ' + x.id + ' has a Why this entry');
    ok(x.range && x.range[1] <= 12, x.day + ': ' + x.id + ' tops out at 12 reps or fewer', x.range);
    ok(x.n >= 2 && x.n <= 5, x.day + ': ' + x.id + ' has 2–5 sets', x.n);
  });
  const all = await ev(page, () => Object.keys(window.__t.EX).map(k => [k, window.__t.EX[k].range[1]]));
  all.forEach(([k, hi]) => ok(hi <= 12, k + ' (including stand-ins) tops out at 12 reps or fewer', hi));
}));

T('rep ranges follow the equipment step: 6–12 only where the next weight is a big jump', async () => withState([], async page => {
  /* Judged at a realistic working load: the starting estimate, except where that is a beginner's guess far below the load in use. */
  const TYPICAL = { cablefly: 145 };
  const r = await ev(page, T => Object.keys(window.__t.EX).map(k => { const e = window.__t.EX[k], w = T[k] || e.start; return [k, e.type, e.range, w ? window.__t.stepOf(e) / w : null]; }), TYPICAL);
  r.forEach(([k, type, range, jump]) => {
    if (type !== 'dp' || jump == null) return;
    if (range[0] === 6 && range[1] === 12) ok(jump > 0.09, k + ': 6–12 because the step is ' + Math.round(jump * 100) + '% of the load', jump);
    if (range[0] === 8 && range[1] === 12) ok(jump <= 0.10, k + ': 8–12 because the step is only ' + Math.round(jump * 100) + '% of the load', jump);
  });
  eq(await ev(page, () => window.__t.rmFactor(1)), 1, 'a single is its own max');
  ok(await ev(page, () => [2, 5, 8, 12].every((r, i, a) => !i || window.__t.rmFactor(r) > window.__t.rmFactor(a[i - 1]))), 'more reps means a lighter share of max');
}));

T('weekly sets per muscle match the evidence the Program tab cites', async () => withState([], async page => {
  const v = await ev(page, () => ({ main: window.__t.volumePlanned(false), all: window.__t.volumePlanned(true), mus: window.__t.MUSCLES }));
  const r1 = x => Math.round((x || 0) * 10) / 10;
  eq([r1(v.main.chest), r1(v.main.back), r1(v.main.side), r1(v.main.rear), r1(v.main.biceps), r1(v.main.triceps)], [18, 19, 10, 10.5, 20, 18], 'upper body: chest, back, side delts, rear delts, biceps, triceps');
  eq([r1(v.all.side), r1(v.all.biceps)], [14, 27.5], 'the optional Thursday adds side delts and biceps');
  eq([r1(v.main.quads), r1(v.main.hams), r1(v.main.glutes), r1(v.main.calves)], [12, 10, 7.5, 6], 'legs');
  v.mus.forEach(([k, label, lo, hi]) => ok(r1(v.main[k]) >= lo && r1(v.main[k]) <= hi, label + ' sits inside its ' + lo + '–' + hi + ' target on the six main days', r1(v.main[k])));
  ok(v.main.shoulders === undefined, 'presses are not counted as side-delt work');
}));

T('no session gives one muscle more than about 11 sets', async () => withState([], async page => {
  const r = await ev(page, () => window.__t.ROT.map(d => { const m = {}; d.items.forEach(([id, n]) => { const mm = window.__t.EX[id].m; for (const k in mm) m[k] = (m[k] || 0) + mm[k] * n; }); return [d.id, m]; }));
  r.forEach(([day, m]) => Object.keys(m).forEach(k => ok(m[k] <= 11, day + ': ' + k + ' gets ' + m[k] + ' sets', m[k])));
}));

T('triceps and hamstrings use the variants that won the direct comparisons', async () => withState([], async page => {
  const ids = await ev(page, () => window.__t.ROT.flatMap(d => d.items.map(i => i[0])));
  ok(!ids.includes('pushdown') && !ids.includes('pushdownfin'), 'no pushdowns in the plan (overhead extensions grew the triceps more)');
  ok(!ids.includes('lyingcurl'), 'no lying leg curls in the plan (seated curls grew the hamstrings more)');
  ok(ids.filter(i => i === 'ohtri').length === 2 && ids.filter(i => i === 'legcurl').length === 2, 'overhead extensions and seated curls on both of their days');
  ok(ids.includes('revbb') && !ids.includes('revcurl'), 'reverse barbell curl on Thursday');
}));

/* ════════════════ Progression ════════════════ */
const D = '2026-11-13';
T('double progression: add reps, then load', async () => {
  const pd = rr => [sess('2026-11-10', 'backA', [{ ex: 'pulldown', sets: sets(200, rr) }])];
  await withState(pd([12, 12, 12, 12]), async p => { const r = await planOf(p, 'pulldown', 4, 'backA'); eq([r.w, r.status], [205, 'up'], 'every set at the top moves up a step'); });
  await withState(pd([12, 12, 11, 10]), async p => { eq((await planOf(p, 'pulldown', 4, 'backA')).w, 205, 'first set at the top and the rest within two moves up'); });
  await withState(pd([10, 9, 8, 8]), async p => { const r = await planOf(p, 'pulldown', 4, 'backA'); eq([r.w, r.status, r.rows.map(x => x.t)], [200, 'hold', [11, 10, 9, 9]], 'inside the range: same load, one more rep'); });
  await withState(pd([5, 5, 5]), async p => { const r = await planOf(p, 'pulldown', 4, 'backA'); eq([r.w, r.status], [175, 'down'], 'well under the range: load recalculated'); });
});

T('sets far past the range jump more than a step, but never more than about 15%', async () => {
  await withState([sess(D, 'backA', [{ ex: 'shrug', sets: sets(50, [30, 30, 30], 0) }])], async p => eq((await planOf(p, 'shrug', 3, 'backA')).w, 60, 'shrug 50 × 30 goes to 60, not further'));
  await withState([sess(D, 'legsB', [{ ex: 'calf', sets: sets(210, [15, 15, 15], 0) }])], async p => { const r = await planOf(p, 'calf', 3, 'legsB'); ok(r.w > 220 && r.w <= 240, 'calf 210 × 15 jumps past one step', r.w); });
  await withState([sess(D, 'legsB', [{ ex: 'calf', sets: sets(210, [12, 12, 12]) }])], async p => eq((await planOf(p, 'calf', 3, 'legsB')).w, 220, 'calf 210 × 12 is a normal 10 lb step'));
});

T('big dumbbell steps: stay and build after a jump, come back if it does not work', async () => {
  const lr = (d, w, rr) => sess(d, 'chestB', [{ ex: 'latraise', sets: sets(w, rr) }]);
  await withState([lr('2026-11-06', 20, [12, 12, 12])], async p => eq((await planOf(p, 'latraise', 3, 'chestB')).w, 25, '12s at 20 lb move to 25'));
  await withState([lr('2026-11-06', 20, [12, 12, 12]), lr('2026-11-09', 25, [5, 5, 4])], async p => { const r = await planOf(p, 'latraise', 3, 'chestB'); eq([r.w, r.rows.map(x => x.t)], [25, [6, 6, 5]], 'just under the range after the jump keeps 25 and adds reps'); });
  await withState([lr('2026-11-06', 20, [12, 12, 12]), lr('2026-11-09', 25, [5, 5, 4]), lr(D, 25, [5, 5, 4])], async p => eq((await planOf(p, 'latraise', 3, 'chestB')).w, 20, 'no progress at the new weight goes back down'));
  await withState([lr('2026-11-06', 20, [12, 12, 12]), lr('2026-11-09', 25, [2, 2, 1])], async p => eq((await planOf(p, 'latraise', 3, 'chestB')).w, 20, 'a jump that was far too big comes straight back'));
});

T('drop sets and lighter sets do not hold back an increase', async () => {
  await withState([sess(D, 'chestB', [{ ex: 'cablefly', sets: [{ k: 'work', w: 145, r: 12 }, { k: 'work', w: 145, r: 12 }, { k: 'work', w: 135, r: 12 }] }])], async p => eq((await planOf(p, 'cablefly', 2, 'chestB')).w, 150, 'lighter drop set ignored'));
});

T('a lift done on two days follows its own day, and never starts below the other day', async () => {
  const cf = (d, sid, w, rr) => sess(d, sid, [{ ex: 'calf', sets: sets(w, rr) }]);
  await withState([cf('2026-11-08', 'legsA', 150, [10, 10, 10]), cf('2026-11-11', 'legsB', 170, [12, 11, 11])], async p => eq((await planOf(p, 'calf', 3, 'legsA')).w, 170, 'heavier work on Wednesday carries to Sunday'));
  await withState([cf('2026-11-08', 'legsA', 170, [10, 10, 10]), cf('2026-11-11', 'legsB', 150, [12, 12, 12])], async p => eq((await planOf(p, 'calf', 3, 'legsA')).w, 170, 'a lighter Wednesday does not pull Sunday down'));
});

T('six flat sessions with reps going backwards steps back one notch', async () => {
  const dates = ['2026-10-01', '2026-10-08', '2026-10-15', '2026-10-22', '2026-10-29', '2026-11-05'];
  const ss = dates.map((d, i) => sess(d, 'arms', [{ ex: 'latraise', sets: sets(30, i < 3 ? [11, 10, 9, 9] : [10, 9, 8, 8]) }]));
  await withState(ss, async p => { const r = await planOf(p, 'latraise', 4, 'arms'); eq([r.w, r.status], [25, 'reset'], 'reset to 25'); });
  await withState(ss.slice(0, 3), async p => eq((await planOf(p, 'latraise', 4, 'arms')).status, 'hold', 'three flat sessions are not a stall'));
});

T('top sets on bench and squat', async () => {
  const bench = (w, r, rir) => [sess('2026-11-09', 'chestA', [{ ex: 'bench', sets: top(w, r, rir, [[225, 5], [225, 5], [225, 5]]) }])];
  await withState(bench(240, 5, 1), async p => { const r = await planOf(p, 'bench', 4, 'chestA'); eq([r.w, r.status, r.rows[0].t], [245, 'up', 3], '5 reps on the top set adds 5 lb and restarts at 3'); });
  await withState(bench(240, 4, 1), async p => { const r = await planOf(p, 'bench', 4, 'chestA'); eq([r.w, r.status, r.rows[0].t], [240, 'hold', 5], '4 reps: same load, beat it'); });
  const twice = (a, b) => [sess('2026-11-02', 'chestA', [{ ex: 'bench', sets: top(240, a, 1) }]), sess('2026-11-09', 'chestA', [{ ex: 'bench', sets: top(240, b, 0) }])];
  await withState(twice(4, 2), async p => eq((await planOf(p, 'bench', 4, 'chestA')).status, 'hold', 'one rep short once repeats the load'));
  await withState(twice(2, 2), async p => eq((await planOf(p, 'bench', 4, 'chestA')).status, 'down', 'a second miss lowers it'));
  await withState([sess('2026-11-08', 'legsA', [{ ex: 'squat', sets: top(275, 5, 2, [[235, 6], [235, 6]]) }])], async p => eq((await planOf(p, 'squat', 3, 'legsA')).w, 280, 'squat 275 × 5 goes to 280'));
  await withState(bench(240, 4, 1), async p => { const r = await planOf(p, 'bench', 4, 'chestA', true); eq([r.status, r.rows.length], ['deload', 2], 'a deload halves the sets'); ok(r.rows[0].w < 225, 'and lightens them', r.rows[0].w); });
});

T('Monday and Friday bench feed each other, upward only', async () => {
  const mon = (w, r, rir) => sess('2026-11-09', 'chestA', [{ ex: 'bench', sets: top(w, r, rir, [[225, 5], [225, 5], [225, 5]]) }]);
  const fri = (w, rr, rir, d = '2026-11-13') => sess(d, 'chestB', [{ ex: 'benchvol', sets: sets(w, rr, rir) }]);
  await withState([mon(240, 4, 1), fri(225, [7, 7, 7, 7], 3)], async p => { const r = await planOf(p, 'bench', 4, 'chestA'); eq([r.w, r.status], [245, 'up'], 'a strong Friday raises Monday by one step'); ok(/^Friday's 225 × 7 with 3 in reserve/.test(r.note), 'and says so', r.note); });
  await withState([mon(240, 4, 1), fri(205, [5, 5, 4, 4], 0)], async p => eq((await planOf(p, 'bench', 4, 'chestA')).w, 240, 'a flat Friday never lowers Monday'));
  await withState([fri(205, [6, 6, 6, 6], 2, '2026-11-06'), mon(255, 5, 2)], async p => eq((await planOf(p, 'benchvol', 4, 'chestB')).w, 210, 'a strong Monday raises Friday by one step'));
  await withState([mon(255, 5, 2), fri(205, [6, 6, 6, 6], 2)], async p => eq((await planOf(p, 'benchvol', 4, 'chestB')).w, 205, 'an older Monday is not counted twice'));
});

/* ════════════════ Max test and practice singles ════════════════ */
T('practice singles every other Monday and in the run-up to the test', async () => withState([sess('2026-11-30', 'chestA', [{ ex: 'bench', sets: top(240, 5, 1, [[225, 5]]) }])], async page => {
  const pd = d => ev(page, d => window.__t.practiceDay('bench', 'chestA', d), d);
  eq(await ev(page, () => window.__t.testDate()), '2026-12-25', 'the owner tests on Christmas Day by default');
  const ru = d => ev(page, d => window.__t.runUp(d), d);
  eq(await Promise.all(['2026-12-11', '2026-12-14', '2026-12-18', '2026-12-21', '2026-12-23', '2026-12-24', '2026-12-25'].map(ru)), ['', 'build', 'taper', 'light', 'rest', 'rest', ''], 'run-up phases by days out');
  eq([await pd('2026-12-14'), await pd('2026-12-21')], [true, false], 'a single 11 days out, none on the light day 4 days out');
  const pv = d => ev(page, d => window.__t.practiceDay('benchvol', 'chestB', d), d);
  eq([await pv('2026-12-11'), await pv('2026-12-18')], [false, true], 'the final heavy single lands on Friday, 7 days out');
  eq(await pd('2026-12-28'), false, 'not in the week after the test');
  eq([await pd('2027-01-04'), await pd('2027-01-11'), await pd('2027-01-18')], [true, false, true], 'alternate Mondays from 4 Jan');
  eq(await pv('2027-01-08'), false, 'never on the Friday volume day outside a run-up');
  const tn = (ex, n, d) => ev(page, ([ex, n, d]) => window.__t.taperN(ex, n, d), [ex, n, d]);
  eq([await tn('bench', 4, '2026-12-14'), await tn('benchvol', 4, '2026-12-18'), await tn('bench', 4, '2026-12-21')], [4, 2, 2], 'bench sets halve for the last week only');
  eq([await tn('incdb', 3, '2026-12-21'), await tn('ohtri', 4, '2026-12-21'), await tn('cablefly', 2, '2026-12-18'), await tn('skull', 4, '2026-12-18')], [2, 2, 1, 2], 'other pressing and triceps work halves too');
  eq([await tn('latraise', 4, '2026-12-21'), await tn('pulldown', 4, '2026-12-22'), await tn('incdb', 3, '2026-12-14')], [4, 4, 3], 'everything else, and anything before the last week, is untouched');
}));

T('card extras sit in dropdowns: warm-up, details, why, how', async () => withState([sess('2026-11-09', 'chestA', [{ ex: 'bench', sets: top(240, 5, 1, [[225, 5], [225, 5], [225, 5]]) }])], async page => {
  const sums = await page.$$eval('#v-today [data-card="bench"] .ex-more > details > summary, #v-today [data-card="bench"] .ex-more .ex-meta > details > summary', s => s.map(x => x.textContent));
  eq(sums.slice(0, 4), ['Warm-up', 'Details', 'Why this', 'How to do it'], 'one row of dropdowns under the sets');
  ok(await page.isHidden('#v-today [data-card="bench"] [data-k="wu"] p'), 'the warm-up is folded away');
  await page.click('#v-today [data-card="bench"] [data-k="wu"] summary');
  ok(/bar × 10/.test(await page.innerText('#v-today [data-card="bench"] [data-k="wu"]')), 'and opens on a tap');
  await page.fill('#w-bench-0', '250'); await page.dispatchEvent('#w-bench-0', 'change'); await page.waitForTimeout(100);
  ok(await page.$eval('#v-today [data-card="bench"] [data-k="wu"]', e => e.open), 'it stays open when a weight changes');
  ok(/125 × 5/.test(await page.innerText('#v-today [data-card="bench"] [data-k="wu"]')), 'and follows the new weight', await page.innerText('#v-today [data-card="bench"] [data-k="wu"]'));
}));

T('the run-up on the Today tab: final heavy Friday, light Monday, no bench in the last two days', async () => {
  const hist = [sess('2026-12-07', 'chestA', [{ ex: 'bench', sets: top(240, 5, 1, [[225, 5], [225, 5], [225, 5]]) }]),
    sess('2026-12-11', 'chestB', [{ ex: 'benchvol', sets: sets(205, [7, 6, 6, 6], 2) }])];
  let o = await open({ time: '2026-12-18T17:00:00Z', state: OWNER(hist) });
  const tags = ex => o.page.$$eval(`#v-today [data-card="${ex}"] .set .tag`, t => t.map(x => x.textContent));
  eq((await cards(o.page)).slice(0, 2), ['benchsingle', 'benchvol'], 'Friday 7 days out: the single is its own lift, first');
  eq(await tags('benchvol'), ['1', '2'], 'then half the volume sets');
  const sw = Number((await W(o.page, 'benchsingle'))[0]), fw = await W(o.page, 'benchvol'); ok(sw > Number(fw[0]), 'the single is the heaviest lift of the day', [sw, fw]);
  const sm = await o.page.$eval('#v-today [data-card="benchsingle"] .ex-meta', e => e.textContent);
  ok(/Last heavy bench before your max test/.test(sm) && /× 1, then the single/.test(sm), 'the single card explains the final heavy session and ramps to it', sm);
  const fm = await o.page.$eval('#v-today [data-card="benchvol"] .ex-meta', e => e.textContent);
  ok(/done with the single\. Rest 3–5 min, then go straight to your working sets/.test(fm), 'the bench card needs no second warm-up', fm);
  eq((await W(o.page, 'incbb')).length, 2, 'incline bench halved');
  eq((await W(o.page, 'latraise')).length, 3, 'lateral raises left alone');
  await reps(o.page, 'benchsingle', [1]); await reps(o.page, 'benchvol', [6, 6]);
  for (const c of ['incbb', 'cablefly', 'latraise', 'skull', 'ohtri']) await act(o.page, c, 'skip');
  await o.page.click('[data-act="finish"]'); await o.page.waitForTimeout(100);
  let st = await store(o.page), fri = st.sessions.find(x => x.date === '2026-12-18').entries;
  eq(fri.map(e => [e.ex, e.sets.map(x => x.r)]), [['benchsingle', [1]], ['benchvol', [6, 6]]], 'the single is saved as its own lift');
  ok((await planOf(o.page, 'benchvol', 4, 'chestB')).status !== 'down', 'the volume sets are read on their own');
  const h2 = st.sessions;
  o = await open({ time: '2026-12-21T17:00:00Z', state: OWNER(h2) });
  eq(await tags('bench'), ['1', '2'], 'Monday 4 days out: two light sets, no single, no top set');
  const lw = (await W(o.page, 'bench')).map(Number);
  ok(lw[0] === lw[1] && lw[0] >= 160 && lw[0] <= 210, 'about two-thirds of the max', lw);
  ok(/light and fast/.test(await o.page.innerText('#v-today [data-card="bench"] .ex-scheme')), 'the card says light');
  ok(/Last bench session before your max test/.test(await o.page.$eval('#v-today [data-card="bench"] .ex-meta', e => e.textContent)), 'and why');
  const pre = await planOf(o.page, 'bench', 4, 'chestA');
  await reps(o.page, 'bench', [3, 3]);
  for (const c of ['incdb', 'cablefly', 'latraise', 'ohtri']) await act(o.page, c, 'skip');
  await o.page.click('[data-act="finish"]'); await o.page.waitForTimeout(100);
  st = await store(o.page);
  ok(st.sessions.find(x => x.date === '2026-12-21').entries[0].sets.every(x => x.lt), 'light sets are saved and marked');
  const post = await planOf(o.page, 'bench', 4, 'chestA');
  eq([post.w, post.status], [pre.w, pre.status], 'the light session does not change the next bench loads');
  await o.ctx.close();
  o = await open({ time: '2026-12-14T17:00:00Z', state: OWNER(hist.slice(0, 1)) });
  await go(o.page, 'program');
  await o.page.click('[data-act="proj-week"][data-w="1"]').catch(() => {}); await o.page.waitForTimeout(100);
  await o.page.click('[data-act="proj-day"][data-sid="chestA"]').catch(() => {}); await o.page.waitForTimeout(100);
  ok(/light, the last bench before the test/.test(await o.page.innerText('#v-program')), 'the schedule shows the light Monday before the test');
  await o.ctx.close();
  const sat = OWNER(hist); sat.meta.test = { d: '2026-12-26', t: 1 };
  o = await open({ time: '2026-12-25T17:00:00Z', state: sat });
  await pick(o.page, 'chestB');
  ok(!(await cards(o.page)).includes('benchvol'), 'no bench the day before a Saturday test', await cards(o.page));
  await o.ctx.close();
});

T('the max test day and the practice single on the Today tab', async () => {
  const hist = [sess('2026-12-07', 'chestA', [{ ex: 'bench', sets: top(240, 5, 1, [[225, 5], [225, 5], [225, 5]]) }])];
  let o = await open({ time: '2026-12-14T17:00:00Z', state: OWNER(hist) });
  eq((await cards(o.page)).slice(0, 2), ['benchsingle', 'bench'], 'on a practice Monday the single is its own lift, before the bench');
  eq(await o.page.$$eval('#v-today [data-card="bench"] .set .tag', t => t.map(x => x.textContent)), ['Top', 'B1', 'B2', 'B3'], 'the bench card is the usual top set and back-offs');
  const sw = Number((await W(o.page, 'benchsingle'))[0]), bw = (await W(o.page, 'bench')).map(Number);
  ok(sw > bw[0] && Math.abs(sw - 0.9 * 290) <= 10, 'the single is about 90% of the estimate and heavier than the top set', [sw, bw]);
  ok(/Practice/.test(await chip(o.page, 'benchsingle')), 'marked as practice');
  const sm = await o.page.$eval('#v-today [data-card="benchsingle"] .ex-meta', e => e.textContent);
  ok(new RegExp(Math.round(sw * 0.85 / 5) * 5 + ' × 1, then the single').test(sm), 'the warm-up ramps to the single', sm);
  ok(/Do it first, then rest 3–5 min before the top set/.test(sm), 'the note says to do it first', sm);
  ok(/done with the single/.test(await o.page.$eval('#v-today [data-card="bench"] .ex-meta', e => e.textContent)), 'no second ramp on the bench');
  ok(/Practice for the max test/.test(await o.page.$eval('#v-today [data-card="benchsingle"] details.why', e => e.textContent)), 'it has its own Why this');
  await reps(o.page, 'bench', [3, 5, 5, 5]);
  for (const c of ['incdb', 'cablefly', 'latraise', 'ohtri']) await act(o.page, c, 'skip');
  await o.page.click('[data-act="finish"]'); await o.page.waitForTimeout(100);
  let st = await store(o.page);
  eq(st.sessions.length, 2, 'a blank single does not need a second tap to save');
  eq(st.sessions[1].entries.map(e => e.ex), ['bench'], 'and is simply left out');
  await o.ctx.close();
  o = await open({ time: '2026-12-14T17:00:00Z', state: OWNER(hist) });
  await reps(o.page, 'benchsingle', [1]); await reps(o.page, 'bench', [4, 5, 5, 5]);
  for (const c of ['incdb', 'cablefly', 'latraise', 'ohtri']) await act(o.page, c, 'skip');
  await o.page.click('[data-act="finish"]'); await o.page.waitForTimeout(100);
  st = await store(o.page);
  eq(st.sessions.find(x => x.date === '2026-12-14').entries.map(e => [e.ex, e.sets[0].k, e.sets[0].r]), [['benchsingle', 'work', 1], ['bench', 'top', 4]], 'saved as two lifts');
  eq((await planOf(o.page, 'bench', 4, 'chestA')).rows[0].w, bw[0], 'the bench plan reads only the bench sets (4 reps: same load)');
  await go(o.page, 'progress');
  ok(await o.page.$$eval('#vol-ex option', x => x.some(o => o.value === 'benchsingle')), 'the single has its own trend and volume on Progress');
  await o.ctx.close();
  /* Thursday, not a practice day: add the single by hand */
  o = await open({ time: '2026-12-17T17:00:00Z', state: OWNER(hist) });
  await pick(o.page, 'chestB');
  ok(!(await cards(o.page)).includes('benchsingle'), 'no single on a normal day');
  await o.page.selectOption('#add-ex', 'benchsingle'); await o.page.waitForTimeout(100);
  eq((await cards(o.page)).slice(0, 2), ['benchsingle', 'benchvol'], 'it can be added from the exercise list, and goes first');
  eq((await W(o.page, 'benchsingle')).length, 1, 'as one single');
  ok(/done with the single/.test(await o.page.$eval('#v-today [data-card="benchvol"] .ex-meta', e => e.textContent)), 'and the bench warm-up adjusts');
  ok(Math.abs(Number((await W(o.page, 'benchsingle'))[0]) - 0.9 * 290) <= 10, 'at about 90% of the estimate');
  await o.ctx.close();
  /* old data: a single logged inside the bench card moves to its own lift */
  const old = [sess('2026-12-14', 'chestA', [{ ex: 'bench', sets: top(245, 4, 2, [[235, 4]]).concat([{ k: 'work', w: 260, r: 1, rir: 1, one: true }]) }])];
  o = await open({ time: '2026-12-15T17:00:00Z', state: OWNER(old) });
  await go(o.page, 'history');
  const txt = await o.page.$eval('.hist', e => e.textContent);
  ok(/Bench Press Single/.test(txt) && /260/.test(txt), 'an earlier practice single shows as its own lift in History', txt);
  await o.ctx.close();
  /* test day */
  o = await open({ time: '2026-12-25T17:00:00Z', state: OWNER(hist) });
  ok(/max test/i.test(await o.page.innerText('.hero-title')), 'Christmas opens on the max test', await o.page.innerText('.hero-title'));
  eq(await cards(o.page), ['benchsingle'], 'the test is logged as the single lift');
  const w = (await W(o.page, 'benchsingle')).map(Number); eq(w.length, 3, 'three singles'); ok(w[0] < w[1] && w[1] < w[2], 'building up', w);
  await reps(o.page, 'benchsingle', [1, 1, '']);
  await o.page.click('[data-act="finish"]'); await o.page.waitForTimeout(100);
  st = await store(o.page);
  const te = st.sessions.find(x => x.date === '2026-12-25').entries[0];
  eq([te.ex, te.sets.map(x => x.k)], ['benchsingle', ['work', 'top']], 'the heaviest single made is the top set');
  await o.ctx.close();
  o = await open({ time: '2026-12-28T17:00:00Z', state: OWNER(st.sessions) });
  const after = await planOf(o.page, 'bench', 4, 'chestA');
  ok(after.w >= Math.round(w[1] * 0.8) && after.w < w[1], 'the bench plan carries on from the test single, about 3 reps with 2 left', [after.w, w[1]]);
  await o.ctx.close();
});

/* ════════════════ Today tab ════════════════ */
T('Monday shows Chest A with every card explained', async () => withState([], async page => {
  eq(await cards(page), ['bench', 'incdb', 'cablefly', 'latraise', 'ohtri'], 'Chest A cards');
  for (const c of await cards(page)) {
    const t = await page.$eval(`#v-today [data-card="${c}"] details.why`, e => e.textContent).catch(() => '');
    ok(/Purpose\..*Sets\..*Effort\..*Rest\./.test(t), c + ': Why this covers purpose, sets, effort and rest');
  }
  for (const sid of ['backA', 'legsB', 'arms', 'chestB', 'backB', 'legsA']) {
    await pick(page, sid); const cs = await cards(page);
    ok(cs.length >= 5, sid + ' has its cards', cs);
    eq(await page.$$eval('#v-today details.why', d => d.length), cs.length, sid + ': every card has Why this');
  }
}));

T('log a session, see the summary, move on to tomorrow', async () => {
  const { ctx, page } = await open({ state: OWNER([sess('2026-11-09', 'chestA', [{ ex: 'bench', sets: top(230, 5, 1, [[215, 5], [215, 5], [215, 5]]) }, { ex: 'latraise', sets: sets(20, [12, 12, 12, 12]) }])]) });
  await reps(page, 'bench', [5, 5, 5, 5]); await reps(page, 'incdb', [10, 10, 10]); await reps(page, 'cablefly', [10, 9]);
  await reps(page, 'latraise', [10, 9, 9, 8]); await reps(page, 'ohtri', [10, 9, 8, 8]);
  await page.fill('#sess-note', 'Felt <b>good</b>');
  await page.click('[data-act="finish"]'); await page.waitForTimeout(120);
  const st = await store(page);
  eq(st.sessions.length, 2, 'saved with one tap when nothing is blank');
  eq(st.sessions[1].entries.map(e => e.ex), ['bench', 'incdb', 'cablefly', 'latraise', 'ohtri'], 'all five exercises saved');
  const sum = await page.innerText('.note-box.good');
  ok(/Chest A saved for Mon Nov 16/.test(sum), 'summary title', sum);
  ok(/Barbell Bench Press: 235 → 240 lb/.test(sum), 'the increase is listed', sum);
  ok(/BACK A/i.test(await page.innerText('.hero-title')), 'moves on to Tuesday', await page.innerText('.hero-title'));
  await go(page, 'history');
  ok(/Chest A/.test(await page.innerText('.hist')), 'history shows the session');
  ok(await page.$('.hist b') === null, 'a note is shown as text, never as HTML');
  await ctx.close();
});

T('skip an exercise, add a stand-in, and keep the skipped record untouched', async () => {
  const sq = [sess('2026-11-08', 'legsA', [{ ex: 'squat', sets: top(275, 5, 2, [[235, 6], [235, 6]]) }])];
  const { ctx, page } = await open({ time: '2026-11-15T17:00:00Z', state: OWNER(sq) });
  ok(/add Leg Press/.test(await page.$eval('#v-today [data-card="squat"]', e => e.textContent)), 'the squat card points to the leg press');
  await act(page, 'squat', 'skip');
  ok(!(await cards(page)).includes('squat'), 'squat skipped');
  await page.selectOption('#add-ex', 'legpress'); await page.waitForTimeout(100);
  ok((await cards(page)).includes('legpress'), 'leg press added');
  eq(await chip(page, 'legpress'), 'Starting load', 'leg press starts from an estimate');
  await reps(page, 'legpress', [10, 10, 9]);
  for (const c of ['legcurl', 'legext', 'calf', 'crunch']) await act(page, c, 'skip');
  await finish(page);
  const st = await store(page);
  eq(st.sessions[1].entries.map(e => e.ex), ['legpress'], 'only the leg press is saved');
  await ctx.close();
  await withState(st.sessions, async p => eq((await planOf(p, 'squat', 3, 'legsA')).w, 280, 'the next squat still picks up from the last real squat'), { time: '2026-11-22T17:00:00Z' });
});

T('an unfinished sheet survives a reload', async () => withState([], async page => {
  await page.fill('#r-bench-0', '4'); await page.waitForTimeout(400);
  await page.reload(); await page.waitForSelector('.hero-title');
  eq((await page.$eval('#r-bench-0', e => e.value)), '4', 'typed reps are kept');
}));

T('dumbbells cap at the heaviest the gym has, then swap', async () => {
  const row = (date, w, reps) => sess(date, 'backA', [{ ex: 'dbrow', sets: sets(w, reps, 1) }]);
  await withState([row('2026-11-10', 95, [12, 12, 11])], async page => {
    const p = await planOf(page, 'dbrow', 3, 'backA');
    eq([p.w, p.status], [100, 'up'], 'goes to 100, not 105');
    ok(/heaviest dumbbell/.test(p.note), 'says why it stops at 100', p.note);
  });
  await withState([row('2026-11-10', 100, [12, 11, 10])], async page => {
    const p = await planOf(page, 'dbrow', 3, 'backA');
    eq([p.w, p.status, p.rows.map(r => r.t)], [100, 'cap', [12, 12, 12]], 'holds at 100 and asks for 12 on every set');
    ok(/Bring every set up to 12/.test(p.note) && /Chest-Supported Row/.test(p.note), 'explains the cap and what comes next', p.note);
    eq(await ev(page, () => window.__t.plan('dbrow', 3, false, 'backA').swap), '', 'no swap offered yet');
  });
  const { ctx, page } = await open({ time: '2026-11-17T17:00:00Z', state: OWNER([row('2026-11-10', 100, [12, 12, 12])]) });
  eq(await chip(page, 'dbrow'), 'Top dumbbell', 'the card shows the cap');
  const btn = '#v-today [data-card="dbrow"] [data-act="gear-swap"]';
  ok(/Chest-Supported Row/.test(await page.textContent(btn)), 'offers the swap once every set reached 12');
  await page.click(btn); await page.waitForTimeout(150);
  const cs = await cards(page);
  ok(cs.indexOf('csrow') >= 0 && cs.indexOf('dbrow') < 0, 'the row slot now holds the chest-supported row', cs);
  eq((await store(page)).meta.gear.subs, { dbrow: 'csrow' }, 'the swap is saved');
  eq(await ev(page, () => window.__t.ROT.find(r => r.id === 'backB').items.map(i => i[0]).indexOf('csrow') >= 0), true, 'and applies to the other back day too');
  await page.reload(); await page.waitForSelector('.hero-title');
  ok((await cards(page)).indexOf('csrow') >= 0, 'kept after a reload');
  await go(page, 'program');
  await page.click('#v-program [data-act="gear-unswap"][data-ex="dbrow"]'); await page.waitForTimeout(150);
  eq((await store(page)).meta.gear.subs, {}, 'undo puts the dumbbell row back');
  await page.fill('#gear-max', '120'); await page.click('#v-program [data-act="gear-max"]'); await page.waitForTimeout(150);
  eq((await store(page)).meta.gear.dbMax, 120, 'the heaviest dumbbell can be changed');
  eq((await planOf(page, 'dbrow', 3, 'backA')).w, 105, 'and the row moves up again under a higher cap');
  await ctx.close();
});

T('swap the dumbbell row from the Program tab, or after topping out on the other day', async () => {
  const st = OWNER([
    sess('2026-11-10', 'backA', [{ ex: 'dbrow', sets: sets(100, [12, 11, 10], 1) }]),
    sess('2026-11-14', 'backB', [{ ex: 'dbrow', sets: sets(100, [12, 12, 12], 1) }]),
  ]);
  const { ctx, page } = await open({ time: '2026-11-17T17:00:00Z', state: st });
  ok(await page.$('#v-today [data-card="dbrow"] [data-act="gear-swap"]'), 'Tuesday offers the swap after 12s on Saturday');
  await go(page, 'program');
  await page.click('#v-program [data-act="gear-swap"][data-ex="dbrow"]'); await page.waitForTimeout(150);
  eq((await store(page)).meta.gear.subs, { dbrow: 'csrow' }, 'the Program tab swaps it');
  ok(await page.$('#v-program [data-act="gear-unswap"][data-ex="dbrow"]'), 'and then offers Undo');
  ok(await page.$('#v-program [data-act="gear-swap"][data-ex="shrug"]'), 'the shrug can be swapped the same way');
  await go(page, 'today');
  const cs = await cards(page); ok(cs.indexOf('csrow') >= 0 && cs.indexOf('dbrow') < 0, 'today shows the chest-supported row', cs);
  await ctx.close();
});

T('pick the day, then lock in the session', async () => {
  const { ctx, page } = await open();
  const at = t => page.clock.setFixedTime(new Date(t));
  const title = () => page.textContent('.hero-title');
  const days = () => page.$$eval('#v-today .picker [data-act="day"]', b => b.map(x => x.textContent));
  const onDay = () => page.$eval('#v-today .picker [data-act="day"][aria-pressed="true"]', b => b.dataset.d).catch(() => '');
  eq(await title(), 'Chest A', 'Monday opens on Chest A');
  eq((await days()).slice(0, 3), ['Today', 'Yesterday', 'Sat 14'], 'the last week as one-tap days');
  eq((await days()).length, 7, 'today and six days back');
  eq(await onDay(), '2026-11-16', 'today is chosen to start');
  ok(!(await page.$('#v-today .lock-line')), 'nothing locked on the planned session');
  await page.click('#v-today [data-act="day"][data-d="2026-11-15"]');
  eq(await onDay(), '2026-11-15', 'tapping Yesterday picks it');
  await pick(page, 'chestB');
  eq(await title(), 'Chest B', 'the chosen session shows');
  eq(await onDay(), '2026-11-15', 'the chosen day carries over to the new session');
  ok(/Locked in/.test(await page.innerText('#v-today .lock-line')), 'says the pick is locked');
  await page.reload(); await page.waitForSelector('.hero-title');
  eq(await title(), 'Chest B', 'still chosen after a reload');
  await at('2026-11-17T17:00:00Z'); await page.reload(); await page.waitForSelector('.hero-title');
  eq(await title(), 'Chest B', 'still chosen the next day');
  await page.click('#v-today [data-act="unpin"]');
  eq(await title(), 'Back A', 'back to the planned session for Tuesday');
  ok(!(await page.$('#v-today .lock-line')), 'the lock line goes away');
  await pick(page, 'backB'); await page.reload(); await page.waitForSelector('.hero-title');
  eq(await title(), 'Back B', 'picked again');
  await at('2026-11-19T17:00:00Z'); await page.reload(); await page.waitForSelector('.hero-title');
  ok(await title() !== 'Back B', 'a pick never started is dropped after a day', await title());
  await pick(page, 'backB');
  const first = (await cards(page))[0]; await page.fill(`#r-${first}-0`, '8');
  await at('2026-11-23T17:00:00Z'); await page.reload(); await page.waitForSelector('.hero-title');
  eq(await title(), 'Back B', 'a pick with sets entered stays until it is saved');
  await page.fill('#sess-date', '2026-11-02'); await page.dispatchEvent('#sess-date', 'change');
  ok(/Nov 2/.test(await page.innerText('#v-today .pick-date')), 'an older date shows on the date chip', await page.innerText('#v-today .pick-date'));
  ok(!(await onDay()), 'no recent day is highlighted then');
  await page.click('#v-today [data-act="day"][data-d="2026-11-22"]');
  await finish(page);
  const st = await store(page), last = st.sessions[st.sessions.length - 1];
  eq([last.sid, last.date], ['backB', '2026-11-22'], 'saved as the chosen session on the chosen day');
  ok(!(await page.$('#v-today .lock-line')), 'saving releases the lock');
  eq(await ev(page, () => localStorage.getItem('liftledger.pick.v1')), null, 'nothing left locked');
  await ctx.close();
});

T('session clock and rest timer', async () => {
  const { ctx, page } = await open();
  const at = s => page.clock.setFixedTime(new Date(new Date(MON).getTime() + s * 1000));
  ok(await page.isHidden('#clock') && await page.isHidden('#rest'), 'nothing showing before a set is logged');
  await page.fill('#r-bench-0', '5'); await page.click('#v-today [data-card="bench"] .set[data-i="0"] .done'); await page.waitForTimeout(1100);
  eq([await page.innerText('#clock'), await page.innerText('#rest')], ['0:00', '0:00'], 'both start at zero, time only');
  const cls = await page.$eval('#rest', e => e.className); ok(/\bclock\b/.test(cls), 'the rest timer uses the same tile as the clock', cls);
  const red = await page.$eval('#rest', e => e.style.backgroundColor);
  await at(90); await page.waitForTimeout(1100);
  eq(await page.innerText('#rest'), '1:30', 'counts up'); ok((await page.$eval('#rest', e => e.style.backgroundColor)) !== red, 'colour moves on from red');
  await at(180); await page.waitForTimeout(1100);
  ok(/target 3:00, reached/.test(await page.getAttribute('#rest', 'aria-label')), 'bench reaches its 3 minute rest');
  const [r, g] = (await page.$eval('#rest', e => e.style.backgroundColor)).match(/\d+/g).map(Number); ok(g > r, 'green at the target');
  await page.reload(); await page.waitForSelector('.hero-title'); await page.waitForTimeout(1100);
  eq(await page.innerText('#rest'), '3:00', 'survives a reload');
  await page.fill('#r-latraise-0', '10'); await page.click('#v-today [data-card="latraise"] .set[data-i="0"] .done'); await page.waitForTimeout(1100);
  eq(await page.innerText('#rest'), '0:00', 'the next logged set restarts it');
  await at(270); await page.waitForTimeout(1100);
  ok(/target 1:30, reached/.test(await page.getAttribute('#rest', 'aria-label')), 'lateral raises use their own 90 second rest');
  await at(180 + 21 * 60); await page.waitForTimeout(1100);
  ok(await page.isHidden('#rest') && await page.isVisible('#clock'), 'rest hides after 20 idle minutes while the clock keeps going');
  const colours = await ev(page, () => [0, 0.5, 1].map(p => window.__t.restColor(p)));
  ok(/^hsl\(4,/.test(colours[0]) && /^hsl\(30,/.test(colours[1]) && /^hsl\(135,/.test(colours[2]), 'red, then orange halfway, then green', colours);
  await ctx.close();
});

/* ════════════════ Other tabs ════════════════ */
T('every tab renders for the owner, a new lifter and an empty store', async () => {
  const hist = [sess('2026-11-09', 'chestA', [{ ex: 'bench', sets: top(230, 5, 1, [[215, 5]]) }]), sess('2026-11-13', 'chestB', [{ ex: 'benchvol', sets: sets(205, [6, 6, 6, 6], 2) }])];
  const states = { owner: OWNER(hist), lifter: { meta: { profile: { t: 1, date: '2026-11-10', bw: 170, bench: { w: 185, r: 5 }, squat: { w: 225, r: 5 }, goal: 250 } }, sessions: [] } };
  for (const [name, st] of Object.entries(states)) {
    const before = pageErrors.length; const { ctx, page } = await open({ state: st });
    for (const tab of ['today', 'history', 'progress', 'program', 'mobility', 'data']) { await go(page, tab); ok((await page.innerText('#v-' + tab)).length > 40, name + ': ' + tab + ' tab has content'); }
    eq(pageErrors.length, before, name + ': no page errors');
    await ctx.close();
  }
});

T('a new lifter sets up their own program', async () => {
  const { ctx, page } = await open({ state: null });
  ok(/set up your program/i.test(await page.innerText('.hero-title')), 'first run asks for starting numbers');
  await page.fill('#su-bw', '170'); await page.fill('#su-b-w', '185'); await page.fill('#su-b-r', '5'); await page.fill('#su-s-w', '225'); await page.fill('#su-s-r', '5'); await page.fill('#su-goal', '250');
  await page.click('[data-act="setup-save"]'); await page.waitForTimeout(150);
  const st = await store(page);
  eq([st.meta.profile.goal, st.meta.profile.bench.w], [250, 185], 'profile saved');
  ok(/chest a|back a|legs|biceps|chest b|back b/i.test(await page.innerText('.hero-title')), 'today\'s session follows', await page.innerText('.hero-title'));
  const w = Number((await W(page, 'bench'))[0] || 0); if ((await cards(page)).includes('bench')) ok(w > 135 && w < 200, 'bench top set worked out from 185 × 5', w);
  await ctx.close();
});

T('bench estimates: all days, heavy day and volume day', async () => withState([
  sess('2026-11-09', 'chestA', [{ ex: 'bench', sets: top(245, 3, 1, [[225, 4]]) }]),
  sess('2026-11-13', 'chestB', [{ ex: 'benchvol', sets: sets(225, [7, 7, 6], 1) }]),
], async page => {
  await go(page, 'progress');
  const tiles = await page.$$eval('#v-progress .tile', t => t.map(x => [x.querySelector('.tile-k').textContent, Number(x.querySelector('.tile-v').firstChild.textContent)]));
  const want = await ev(page, () => ({ heavy: Math.round(window.__t.e1rm(245, 4)), vol: Math.round(window.__t.e1rm(225, 8)) }));
  const get = k => (tiles.find(t => t[0] === k) || [])[1];
  eq(get('Bench Press, heavy day'), want.heavy, 'the heavy-day tile reads only the heavy day');
  eq(get('Bench Press, volume day'), want.vol, 'the volume-day tile reads only the volume day');
  eq(get('Bench Press, all days'), Math.max(want.heavy, want.vol), 'the all-days tile takes the best of both');
  const opts = await page.$$eval('#chart-ex option', o => o.map(x => x.value));
  ok(opts.indexOf('benchheavy') === opts.indexOf('bench') + 1, 'the heavy day sits right after the all-days bench in the trend list', opts);
  await page.selectOption('#chart-ex', 'benchheavy'); await page.waitForTimeout(150);
  const txt = await page.$eval('#chart-main', c => c.closest('.chart-card').querySelector('tbody').textContent);
  ok(/245 × 3/.test(txt) && !/Friday/.test(txt) && !/225 × 7/.test(txt), 'the heavy-day trend leaves out the volume day', txt);
}));

T('the all-days bench trend keeps one point a day, the best of it', async () => withState([
  sess('2026-12-14', 'chestA', [{ ex: 'benchsingle', sets: [{ k: 'work', w: 260, r: 1, rir: 1 }] }, { ex: 'bench', sets: top(245, 4, 2, [[235, 4]]) }]),
  sess('2026-12-17', 'chestB', [{ ex: 'benchsingle', sets: [{ k: 'work', w: 275, r: 1 }] }, { ex: 'benchvol', sets: sets(225, [5, 5, 5, 7], [2, 2, 2, 1]) }]),
], async page => {
  await go(page, 'progress');
  const rows = await page.$eval('#chart-main', c => [...c.closest('.chart-card').querySelectorAll('tbody tr')].map(r => r.textContent).filter(t => /^Dec/.test(t)));
  eq(rows.length, 2, 'one point for each day, not one for the single and one for the working sets');
  const want = await ev(page, () => [Math.round(window.__t.e1rm(245, 6)), Math.round(window.__t.e1rm(225, 8))]);
  ok(rows.some(r => r.indexOf(String(want[0])) >= 0) && rows.some(r => r.indexOf(String(want[1])) >= 0) && !rows.some(r => /single/.test(r)),
    'each day reads its best set, so a lighter single does not pull the line down', rows);
}));

T('weekly volume bars on the Progress tab', async () => withState([
  sess('2026-11-02', 'chestA', [{ ex: 'bench', sets: top(200, 5, 1, [[180, 5], [180, 5]]) }]),
  sess('2026-11-06', 'chestB', [{ ex: 'benchvol', sets: sets(180, [7, 7], 2) }]),
  sess('2026-11-09', 'chestA', [{ ex: 'bench', sets: top(205, 5, 1, [[185, 5], [185, 5]]) }], { deload: true }),
  sess('2026-11-16', 'chestA', [{ ex: 'bench', sets: top(210, 5, 1, [[190, 5]]) }])], async page => {
  await go(page, 'progress');
  ok(await page.$$eval('#chart-vol .bar', b => b.length) === 3, 'one bar per week with sets logged');
  eq(await page.$$eval('#chart-vol .bar.dl', b => b.length), 1, 'the deload week is marked');
  eq(await page.$$eval('#chart-vol .bar.now', b => b.length), 1, 'this week is shown as so far');
  const rows = await page.$$eval('#v-progress table.data', t => { const tb = t.find(x => /Week of/.test(x.textContent)); return [...tb.querySelectorAll('tbody tr')].map(r => [...r.cells].map(c => c.textContent).join('|')); });
  eq(rows, ['Nov 16 (so far)|2|10|2,000 lb', 'Nov 9 (deload)|3|15|2,875 lb', 'Nov 2|5|29|5,320 lb'], 'weight × reps per week, both bench days together');
  ok(/2,875 lb\s*last full week, a deload/.test(await page.innerText('.vol-head')), 'headline is the last full week', await page.innerText('.vol-head'));
  await page.selectOption('#vol-ex', 'benchvol'); await page.waitForTimeout(100);
  ok(/2,520 lb\s*week of Nov 2/.test(await page.innerText('.vol-head')), 'switching exercise redraws, headline from the latest week with the lift', await page.innerText('.vol-head'));
  const svg = await page.$('#chart-vol svg'); await svg.scrollIntoViewIfNeeded(); const box = await svg.boundingBox();
  await page.mouse.move(box.x + 60, box.y + 100); await page.mouse.move(box.x + 62, box.y + 100);
  const tipT = await page.$eval('#chart-vol .tip', e => e.textContent); ok(/week of/.test(tipT), 'hover shows the week', tipT);
}));

T('the Program tab shows the volume table, the schedule and the references', async () => withState([], async page => {
  await go(page, 'program');
  const vol = await page.$$eval('#v-program table.data tbody tr', r => Object.fromEntries(r.map(x => [x.children[0].innerText, x.children[1].innerText])));
  eq([vol['Side delts'], vol['Rear delts'], vol.Triceps, vol.Hamstrings], ['10', '10.5', '18', '10'], 'volume table');
  const refs = await page.$$eval('#v-program ol.refs li', l => l.length); ok(refs >= 25, 'reference list is complete', refs);
  const t = await page.innerText('#v-program');
  ok(/nothing in the program goes above 12 reps/.test(t), 'the 12-rep cap is explained');
  ok(/Two bench days/.test(t), 'the bench link is explained');
  ok(await page.$('[data-act="proj-week"]') !== null && await page.$('[data-act="proj-day"]') !== null, 'week and day navigation for the projection');
}));

T('backups: export, then import into an empty store', async () => {
  const hist = [sess('2026-11-09', 'chestA', [{ ex: 'bench', sets: top(230, 5, 1, [[215, 5]]) }]), sess('2026-11-11', 'legsB', [{ ex: 'calf', sets: sets(200, [10, 10, 10]) }])];
  let o = await open({ state: OWNER(hist) }); await go(o.page, 'data');
  await o.page.click('[data-act="export"]'); await o.page.waitForTimeout(100);
  const text = await o.page.$eval('#io', e => e.value); ok(/"sessions"/.test(text), 'backup text produced');
  ok(!/github_pat|token/i.test(text), 'no sync token in the backup');
  await o.ctx.close();
  o = await open({ state: OWNER([]) }); await go(o.page, 'data');
  await o.page.fill('#io', text); await o.page.click('[data-act="import"]'); await o.page.waitForTimeout(80); await o.page.click('[data-act="import"]'); await o.page.waitForTimeout(120);
  eq((await store(o.page)).sessions.length, 2, 'both sessions restored');
  await o.page.fill('#io', '{"nope":1}'); await o.page.click('[data-act="import"]'); await o.page.waitForTimeout(80);
  ok(/not a Lift Ledger backup/.test(await o.page.innerText('#toast')), 'junk is refused');
  await o.ctx.close();
});

/* ── run ── */
(async () => {
  await new Promise(r => server.listen(0, r)); URL0 = 'http://localhost:' + server.address().port + '/';
  browser = await chromium.launch();
  for (const [name, fn] of tests) {
    const f0 = fail; const t0 = Date.now();
    try { await fn(); } catch (e) { fail++; failures.push('  ✗ ' + name + ' THREW: ' + e.message.split('\n')[0]); }
    console.log((fail === f0 ? 'PASS  ' : 'FAIL  ') + name + '  (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
  }
  await browser.close(); server.close();
  console.log('\n' + pass + ' checks passed, ' + fail + ' failed, ' + pageErrors.length + ' page errors');
  failures.forEach(f => console.log(f)); pageErrors.forEach(e => console.log('  PAGE ERROR: ' + e));
  process.exit(fail || pageErrors.length ? 1 : 0);
})();
