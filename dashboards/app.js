(function () {
'use strict';
const D = window.DATA;
const $ = (s, r = document) => r.querySelector(s);
const MONTHS = ['Aug 2026', 'Sep 2026', 'Oct 2026'];
const BASE = new Date(2026, 7, 1);

/* ---------- formatters ---------- */
const kfmt = (v, d = 2) => {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(d) + 'M';
  if (a >= 1e3) return (v / 1e3).toFixed(d) + 'K';
  return String(Math.round(v));
};
const inr = v => '₹' + Math.round(v).toLocaleString('en-IN');
const inrL = v => Math.abs(v) >= 1e5 ? '₹' + (v / 1e5).toFixed(2) + 'L' : Math.abs(v) >= 1e3 ? '₹' + (v / 1e3).toFixed(1) + 'K' : '₹' + Math.round(v);
const num = v => Math.round(v).toLocaleString('en-IN');
const pct = (v, d = 1) => (v * 100).toFixed(d) + '%';
const dayDate = d => { const x = new Date(BASE); x.setDate(x.getDate() + d); return x; };
const dstr = d => dayDate(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
const monthOf = d => dayDate(d).getMonth() - 7; // 0 Aug, 1 Sep, 2 Oct
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- model ---------- */
const orders = D.orders.map(r => ({ id: r[0], cust: r[1], day: r[2], amount: r[3], st: r[4], city: r[5], refund: r[6], net: r[7], m: monthOf(r[2]) }));
const products = {}; D.products.forEach(p => products[p[0]] = { id: p[0], name: p[1], cat: p[2], price: p[3], rest: p[4] });
const itemsBy = {}; D.items.forEach(i => (itemsBy[i[0]] = itemsBy[i[0]] || []).push({ oid: i[0], pid: i[1], qty: i[2], total: i[3], cat: products[i[1]].cat }));
const orderCats = {}; Object.keys(itemsBy).forEach(k => orderCats[k] = new Set(itemsBy[k].map(i => i.cat)));
// customer home city = most frequent order city
const custCity = {};
(() => { const c = {}; orders.forEach(o => { c[o.cust] = c[o.cust] || {}; c[o.cust][o.city] = (c[o.cust][o.city] || 0) + 1; });
  Object.keys(c).forEach(k => { custCity[k] = +Object.entries(c[k]).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]; }); })();
const custEv = D.events; // cust -> [visit, view, cart, checkout, order]

// churn base: paying customers
const paying = (() => {
  const m = {};
  orders.forEach(o => {
    const c = m[o.cust] = m[o.cust] || { id: o.cust, last: -1, completed: 0, spent: 0, cancelled: 0, refunded: 0 };
    if (o.st === 0) { c.completed++; c.spent += o.net; c.last = Math.max(c.last, o.day); }
    else if (o.st === 1) c.cancelled++; else c.refunded++;
  });
  return Object.values(m).filter(c => c.completed > 0).map(c => ({ ...c, rec: D.refDay - c.last, city: custCity[c.id], ev: custEv[c.id] || [0, 0, 0, 0, 0] }));
})();
const rfm = D.rfm.map(r => ({ id: r[0], f: r[1], m: r[2], rec: r[3], R: r[4], F: r[5], M: r[6], score: r[7], seg: r[8] }));

/* ---------- chart helpers ---------- */
let charts = [];
const ro = new ResizeObserver(() => charts.forEach(c => c.resize()));
const AX = { axisLine: { lineStyle: { color: '#c8c6c4' } }, axisTick: { show: false }, axisLabel: { color: '#605e5c', fontSize: 11 }, splitLine: { lineStyle: { color: '#edebe9' } } };
const TT = { trigger: 'item', backgroundColor: '#fff', borderColor: '#e1dfdd', textStyle: { color: '#252423', fontSize: 12 }, extraCssText: 'box-shadow:0 2px 8px rgba(0,0,0,.12);border-radius:4px' };
function mk(el, onClick) {
  const c = echarts.init(el, null, { renderer: 'canvas' });
  if (onClick) c.on('click', onClick);
  charts.push(c); ro.observe(el);
  return c;
}

/* ---------- DOM builders ---------- */
function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
function vis(grid, { span = 6, title, desc = '', height = 260, sql, cls = '', id }) {
  const node = h(`<section class="v ${cls}" style="grid-column:span ${span}" data-testid="visual-${id}">
    <div class="v-head"><div><div class="v-title">${title}</div>${desc ? `<div class="v-desc">${desc}</div>` : ''}</div>
    ${sql ? `<div class="v-tools"><button class="v-tool" data-sql="${id}" data-testid="button-sql-${id}" title="View SQL">SQL</button></div>` : ''}</div>
    <div class="chart" style="height:${height}px;min-height:${height}px"></div></section>`);
  if (sql) { SQL[id] = sql; node.querySelector('[data-sql]').onclick = () => openSQL(title, sql); }
  grid.appendChild(node);
  return node.querySelector('.chart');
}
function panel(grid, { span = 6, title, desc = '', id, cls = '' }) {
  const node = h(`<section class="v ${cls}" style="grid-column:span ${span}" data-testid="visual-${id}">
    <div class="v-head"><div><div class="v-title">${title}</div>${desc ? `<div class="v-desc">${desc}</div>` : ''}</div></div><div class="pbody" style="flex:1;display:flex;flex-direction:column;min-height:0"></div></section>`);
  grid.appendChild(node);
  return node.querySelector('.pbody');
}
function kpis(grid, defs, span = 2) {
  const out = {};
  defs.forEach(d => {
    const n = h(`<div class="v kpi ${d.bad ? 'bad' : ''}" style="grid-column:span ${d.span || span}" data-testid="kpi-${d.id}">
      <div class="kpi-l">${d.label}</div><div class="kpi-v">–</div><div class="kpi-n"></div></div>`);
    grid.appendChild(n); out[d.id] = n;
  });
  return out;
}
const tweens = new WeakMap();
function setKpi(node, value, fmt, note, noteCls) {
  const v = node.querySelector('.kpi-v');
  const from = tweens.get(node) ?? 0; tweens.set(node, value);
  const t0 = performance.now(), dur = 450;
  const step = t => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); v.textContent = fmt(from + (value - from) * e); if (k < 1) requestAnimationFrame(step); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) v.textContent = fmt(value); else requestAnimationFrame(step);
  const n = node.querySelector('.kpi-n'); n.textContent = note || ''; n.className = 'kpi-n ' + (noteCls || '');
}

/* slicers */
function slicerPanel(container, page, st, defs) {
  const box = h(`<aside class="v slicers" style="grid-column:span 2" data-testid="panel-slicers"><div class="sl-h">FILTERS</div></aside>`);
  container.appendChild(box);
  const render = () => {
    box.querySelectorAll('.sl').forEach(n => n.remove());
    defs.forEach(d => {
      const s = h(`<div class="sl"><div class="sl-name"><span>${d.label}</span><button class="sl-clear" data-testid="button-clear-${d.key}">Clear</button></div></div>`);
      const clr = s.querySelector('.sl-clear');
      if (d.type === 'range') {
        clr.hidden = st[d.key] === d.def;
        clr.onclick = () => { st[d.key] = d.def; page.refresh(); };
        const r = h(`<div><input class="range" type="range" min="${d.min}" max="${d.max}" step="${d.step || 1}" value="${st[d.key]}" aria-label="${d.label}" data-testid="input-${d.key}">
          <div class="range-v"><span>${d.min}${d.unit}</span><b>${st[d.key]}${d.unit}</b><span>${d.max}${d.unit}</span></div></div>`);
        const inp = r.querySelector('input');
        inp.oninput = () => { st[d.key] = +inp.value; r.querySelector('b').textContent = inp.value + d.unit; page.refresh(true); };
        s.appendChild(r);
      } else {
        const multi = d.type === 'multi';
        const cur = st[d.key];
        clr.hidden = multi ? cur.size === 0 : cur == null;
        clr.onclick = () => { st[d.key] = multi ? new Set() : null; page.refresh(); };
        const counts = d.counts ? d.counts() : null;
        d.options.forEach((o, i) => {
          const val = d.values ? d.values[i] : i;
          const on = multi ? cur.has(val) : cur === val;
          const b = h(`<button class="opt ${multi ? 'multi' : ''} ${on ? 'on' : ''}" role="${multi ? 'checkbox' : 'radio'}" aria-checked="${on}" data-testid="option-${d.key}-${i}"><i></i><span>${esc(o)}</span>${counts ? `<small>${counts[i] ?? ''}</small>` : ''}</button>`);
          b.onclick = () => {
            if (multi) { cur.has(val) ? cur.delete(val) : cur.add(val); }
            else st[d.key] = on ? null : val;
            page.refresh();
          };
          s.appendChild(b);
        });
      }
      box.appendChild(s);
    });
  };
  return render;
}
function table(body, cols, rows, opts = {}) {
  let sortKey = opts.sort || null, dir = -1;
  const wrap = h(`<div class="tbl-wrap"><table><thead><tr></tr></thead><tbody></tbody></table></div>`);
  body.innerHTML = ''; body.appendChild(wrap);
  const thr = wrap.querySelector('tr'), tb = wrap.querySelector('tbody');
  cols.forEach(c => { const th = h(`<th class="${c.num ? 'num' : ''}">${c.label}</th>`); th.onclick = () => { dir = sortKey === c.key ? -dir : -1; sortKey = c.key; draw(); }; thr.appendChild(th); });
  const draw = () => {
    const r = sortKey ? [...rows].sort((a, b) => (a[sortKey] > b[sortKey] ? 1 : a[sortKey] < b[sortKey] ? -1 : 0) * dir) : rows;
    tb.innerHTML = r.length ? r.map((row, i) => `<tr data-testid="row-${opts.id || 't'}-${i}" ${opts.onRow ? 'style="cursor:pointer"' : ''}>${cols.map(c => `<td class="${c.num ? 'num' : ''}">${c.fmt ? c.fmt(row[c.key], row) : esc(row[c.key])}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${cols.length}" style="text-align:center;color:#605e5c;padding:24px">No rows for these filters</td></tr>`;
    if (opts.onRow) [...tb.children].forEach((tr, i) => r[i] && (tr.onclick = () => opts.onRow(r[i])));
  };
  draw();
}

/* SQL modal */
const SQL = {};
function hl(s) {
  return esc(s).replace(/(--[^\n]*)|('[^']*')|\b(SELECT|FROM|WHERE|GROUP BY|ORDER BY|JOIN|ON|AS|AND|CASE|WHEN|THEN|END|LIMIT|DESC|ASC|DISTINCT|IN)\b|\b(COUNT|SUM|ROUND|AVG|MAX|MIN)\b|\b(\d+)\b/g,
    (m, cm, str, kw, fn, nm) => cm ? `<span class="cm">${cm}</span>` : str ? `<span class="str">${str}</span>` : kw ? `<span class="kw">${kw}</span>` : fn ? `<span class="fn">${fn}</span>` : `<span class="nm">${nm}</span>`);
}
function openSQL(title, sql) { $('#modal-title').textContent = title + ' · SQL'; $('#modal-body').innerHTML = hl(sql); $('#modal').hidden = false; $('#modal-close').focus(); }
$('#modal-close').onclick = () => $('#modal').hidden = true;
$('#modal').onclick = e => { if (e.target.id === 'modal') $('#modal').hidden = true; };
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#modal').hidden = true; });

/* layout skeleton: title + slicers + main grid */
function scaffold(canvas, title, sub) {
  canvas.innerHTML = '';
  canvas.appendChild(h(`<h1 class="r-title" data-testid="text-page-title">${title}</h1>`));
  if (sub) canvas.appendChild(h(`<p class="r-sub">${sub}</p>`));
  const main = h(`<div class="grid" style="grid-column:span 10"></div>`);
  return { main, attach: () => canvas.appendChild(main) };
}

/* ======================================================================
   PAGE 1 — Power BI E-Commerce Sales & Customer Insights
   ====================================================================== */
const pbi = {
  id: 'powerbi', tab: 'E-Commerce Sales (Power BI)', report: 'E-Commerce Sales & Customer Insights Dashboard',
  theme: { acc: '#1b3a8c', acc2: '#118dff', warn: '#d64550' },
  init: () => ({ city: null, cat: null, status: null }),
  filterDefs: st => [
    { label: 'city', val: st.city == null ? 'All' : D.cities[st.city], on: st.city != null },
    { label: 'category', val: st.cat == null ? 'All' : D.cats[st.cat], on: st.cat != null },
    { label: 'status', val: st.status == null ? 'All' : D.status[st.status], on: st.status != null }],
  build(canvas, st, page) {
    const { main, attach } = scaffold(canvas, 'E-Commerce Sales &amp; Customer Insights Dashboard');
    const NAVY = '#1f3a93', BLUE = '#118dff', ORANGE = '#e66c37', DARK = '#12239e';
    const sortedIdx = arr => arr.map((_, i) => i);
    const renderSl = slicerPanel(canvas, page, st, [
      { key: 'city', label: 'city', options: D.cities },
      { key: 'cat', label: 'category', options: D.cats },
      { key: 'status', label: 'status', options: D.status }]);
    attach();
    const K = kpis(main, [
      { id: 'net', label: 'Net Revenue' }, { id: 'orders', label: 'Total Orders' }, { id: 'comp', label: 'Completed Orders' },
      { id: 'aov', label: 'Completed AOV' }, { id: 'refund', label: 'Refund Amount', bad: 1 }, { id: 'leak', label: 'Revenue Leakage', bad: 1 }]);
    const cTrend = mk(vis(main, { span: 5, id: 'trend', title: 'Net Revenue Trend by Month', desc: 'Net Revenue by Year and Month', height: 230 }));
    const cCity = mk(vis(main, { span: 4, id: 'city', title: 'Net Revenue by City', height: 230 }), e => { st.city = st.city === D.cities.indexOf(e.name) ? null : D.cities.indexOf(e.name); page.refresh(); });
    const cStat = mk(vis(main, { span: 3, id: 'status', title: 'Order Status Distribution', height: 230 }), e => { const i = D.status.indexOf(e.name); st.status = st.status === i ? null : i; page.refresh(); });
    const cCat = mk(vis(main, { span: 5, id: 'category', title: 'Gross Product Revenue by Category', height: 250 }), e => { const i = D.cats.indexOf(e.name); st.cat = st.cat === i ? null : i; page.refresh(); });
    const cTop = mk(vis(main, { span: 4, id: 'top10', title: 'Top 10 Products by Gross Product Revenue', height: 250 }));
    const cFun = mk(vis(main, { span: 3, id: 'funnel', title: 'Customer Journey Funnel', desc: 'All sessions', height: 250 }));
    const cAB = mk(vis(main, { span: 5, id: 'ab', title: 'A/B Test Performance Comparison', desc: 'Conversion Rate and Purchase Rate by ab_group', height: 200 }));
    const abK = kpis(main, [{ id: 'cc', label: 'Control Conversion Rate', span: 2 }, { id: 'vc', label: 'Variant Conversion Rate', span: 2 }, { id: 'cp', label: 'Control Purchase Rate', span: 2 }, { id: 'vp', label: 'Variant Purchase Rate', span: 1 }]);
    abK.vp.style.gridColumn = 'span 1';
    // place 4 AB cards in a 2x2 block (7 columns)
    const abWrap = h(`<div style="grid-column:span 7;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px" class="abwrap"></div>`);
    main.appendChild(abWrap); Object.values(abK).forEach(n => { n.style.gridColumn = 'auto'; abWrap.appendChild(n); });

    // static funnel + AB
    const evn = D.evnames, tot = D.evTotals;
    cFun.setOption({
      tooltip: { ...TT, formatter: p => `${p.name}<br><b>${num(p.value)}</b> sessions (${pct(p.value / tot[0])})` },
      series: [{ type: 'funnel', left: '28%', right: '4%', top: 18, bottom: 22, sort: 'none', gap: 4, minSize: '25%', maxSize: '100%', funnelAlign: 'center',
        label: { show: true, position: 'inside', color: '#fff', fontSize: 11, formatter: p => kfmt(p.value, 0) },
        labelLine: { show: false }, itemStyle: { color: NAVY, borderWidth: 0 },
        data: evn.map((n, i) => ({ name: n, value: tot[i] })) }],
      graphic: evn.map((n, i) => ({ type: 'text', left: 4, top: 18 + 6 + i * ((250 - 40) / 5), style: { text: n, fill: '#605e5c', fontSize: 11 } }))
        .concat([{ type: 'text', right: 8, bottom: 2, style: { text: `Visit → order ${pct(tot[4] / tot[0], 0)}`, fill: '#605e5c', fontSize: 11 } }])
    });
    const ab = D.ab, cr = g => ab[g][1] / ab[g][0], pr = g => ab[g][2] / ab[g][0];
    cAB.setOption({
      tooltip: { ...TT, trigger: 'axis', valueFormatter: v => pct(v, 2) }, legend: { bottom: 0, icon: 'circle', itemWidth: 8, textStyle: { fontSize: 11 } },
      grid: { left: 36, right: 12, top: 12, bottom: 34 }, xAxis: { type: 'category', data: ['Control', 'Variant'], ...AX }, yAxis: { type: 'value', max: 1, ...AX, axisLabel: { ...AX.axisLabel, formatter: v => v.toFixed(1) } },
      series: [{ name: 'Conversion Rate', type: 'bar', barWidth: 26, itemStyle: { color: BLUE }, data: [cr('Control'), cr('Variant')] },
               { name: 'Purchase Rate', type: 'bar', barWidth: 26, itemStyle: { color: DARK }, data: [pr('Control'), pr('Variant')] }]
    });
    setKpi(abK.cc, cr('Control'), v => pct(v, 2)); setKpi(abK.vc, cr('Variant'), v => pct(v, 2));
    setKpi(abK.cp, pr('Control'), v => pct(v, 2)); setKpi(abK.vp, pr('Variant'), v => pct(v, 2));

    return () => {
      renderSl();
      const os = orders.filter(o => (st.city == null || o.city === st.city) && (st.status == null || o.st === st.status) && (st.cat == null || (orderCats[o.id] && orderCats[o.id].has(st.cat))));
      const items = os.flatMap(o => itemsBy[o.id] || []).filter(i => st.cat == null || i.cat === st.cat);
      const net = os.reduce((s, o) => s + o.net, 0), comp = os.filter(o => o.st === 0);
      setKpi(K.net, net, v => kfmt(v)); setKpi(K.orders, os.length, v => num(v)); setKpi(K.comp, comp.length, v => num(v));
      setKpi(K.aov, comp.length ? comp.reduce((s, o) => s + o.net, 0) / comp.length : 0, v => v.toFixed(2));
      setKpi(K.refund, os.reduce((s, o) => s + o.refund, 0), v => kfmt(v));
      setKpi(K.leak, os.reduce((s, o) => s + o.amount - o.net, 0), v => kfmt(v));
      // trend
      const m = [0, 0, 0]; os.forEach(o => m[o.m] += o.net);
      cTrend.setOption({ tooltip: { ...TT, trigger: 'axis', valueFormatter: v => kfmt(v) }, grid: { left: 44, right: 36, top: 28, bottom: 26 },
        xAxis: { type: 'category', data: MONTHS, boundaryGap: false, ...AX }, yAxis: { type: 'value', ...AX, axisLabel: { ...AX.axisLabel, formatter: v => kfmt(v, 1) } },
        series: [{ type: 'line', data: m.map((v, i) => i === 0 ? { value: v, label: { position: 'bottom', offset: [18, 2] } } : v), symbolSize: 7, lineStyle: { color: NAVY, width: 2 }, itemStyle: { color: BLUE }, areaStyle: { color: 'rgba(31,58,147,.42)' }, label: { show: true, position: 'top', formatter: p => (p.value / 1e6).toFixed(2) + 'M', color: '#605e5c', fontSize: 11 } }] });
      // city
      const c = D.cities.map((n, i) => ({ n, v: 0, i })); os.forEach(o => c[o.city].v += o.net); c.sort((a, b) => b.v - a.v);
      cCity.setOption({ tooltip: { ...TT, valueFormatter: v => kfmt(v) }, grid: { left: 8, right: 8, top: 22, bottom: 24, containLabel: true },
        xAxis: { type: 'category', data: c.map(x => x.n), ...AX, axisLabel: { ...AX.axisLabel, interval: 0, fontSize: 10 } }, yAxis: { type: 'value', show: false },
        series: [{ type: 'bar', barWidth: '55%', data: c.map(x => ({ value: x.v, itemStyle: { color: st.city == null || st.city === x.i ? NAVY : '#c5cde6' } })), label: { show: true, position: 'top', formatter: p => (p.value / 1e6).toFixed(2) + 'M', fontSize: 10, color: '#605e5c' } }] });
      // status donut
      const sc = [0, 0, 0]; os.forEach(o => sc[o.st]++);
      const scol = [BLUE, ORANGE, DARK];
      cStat.setOption({ tooltip: { ...TT, formatter: p => `${p.name}<br><b>${num(p.value)}</b> (${p.percent}%)` }, legend: { orient: 'vertical', right: 0, top: 'middle', icon: 'circle', itemWidth: 8, textStyle: { fontSize: 11 }, formatter: n => { const i = D.status.indexOf(n); return `${n}\n${pct(sc[i] / os.length || 0, 2)}`; } },
        graphic: [{ type: 'text', left: '36%', top: 'middle', style: { text: kfmt(os.length, os.length >= 1000 ? 2 : 0), fontSize: 20, fontWeight: 600, fill: '#252423', textAlign: 'center' } }],
        series: [{ type: 'pie', radius: ['48%', '64%'], center: ['42%', '50%'], avoidLabelOverlap: true, label: { show: false }, labelLine: { show: false },
          data: D.status.map((n, i) => ({ name: n, value: sc[i], itemStyle: { color: scol[i], opacity: st.status == null || st.status === i ? 1 : .3 } })) }] });
      // category
      const cat = D.cats.map((n, i) => ({ n, v: 0, i })); items.forEach(it => cat[it.cat].v += it.total); cat.sort((a, b) => a.v - b.v);
      cCat.setOption({ tooltip: { ...TT, valueFormatter: v => kfmt(v) }, grid: { left: 8, right: 44, top: 8, bottom: 8, containLabel: true },
        xAxis: { type: 'value', show: false }, yAxis: { type: 'category', data: cat.map(x => x.n), ...AX, axisLine: { show: false } },
        series: [{ type: 'bar', barWidth: '50%', data: cat.map(x => ({ value: x.v, itemStyle: { color: st.cat == null || st.cat === x.i ? NAVY : '#c5cde6' } })), label: { show: true, position: 'right', formatter: p => kfmt(p.value, 0), fontSize: 10, color: '#605e5c' } }] });
      // top products
      const pm = {}; items.forEach(it => pm[it.pid] = (pm[it.pid] || 0) + it.total);
      const top = Object.entries(pm).sort((a, b) => b[1] - a[1]).slice(0, 10).reverse();
      cTop.setOption({ tooltip: { ...TT, valueFormatter: v => kfmt(v) }, grid: { left: 8, right: 44, top: 4, bottom: 4, containLabel: true },
        xAxis: { type: 'value', show: false }, yAxis: { type: 'category', data: top.map(t => products[t[0]].name), ...AX, axisLine: { show: false }, axisLabel: { ...AX.axisLabel, fontSize: 10 } },
        series: [{ type: 'bar', barWidth: '50%', itemStyle: { color: NAVY }, data: top.map(t => t[1]), label: { show: true, position: 'right', formatter: p => kfmt(p.value, 0), fontSize: 10, color: '#605e5c' } }] });
    };
  }
};

/* ======================================================================
   PAGE 2 — SQL + Python: Sales, Customer Behaviour & A/B Test
   ====================================================================== */
const SQLF = {
  status: `-- Revenue performance by order status\n\nSELECT\n    status,\n    COUNT(order_id) AS total_orders,\n    SUM(amount) AS gross_revenue,\n    SUM(net_sales) AS net_revenue\nFROM product_analysis.orders\nGROUP BY status\nORDER BY net_revenue DESC;`,
  products: `-- Top products by completed-order revenue\n\nSELECT\n    p.product_name,\n    p.category,\n    SUM(oi.line_total) AS completed_order_revenue,\n    SUM(oi.quantity) AS units_sold\nFROM product_analysis.order_items AS oi\nJOIN product_analysis.orders AS o\n    ON oi.order_id = o.order_id\nJOIN product_analysis.products AS p\n    ON oi.product_id = p.product_id\nWHERE o.status = 'Completed'\nGROUP BY p.product_name, p.category\nORDER BY completed_order_revenue DESC\nLIMIT 10;`,
  customers: `-- Top customers by net revenue\n\nSELECT\n    o.customer_id,\n    COUNT(o.order_id) AS total_orders,\n    SUM(o.net_sales) AS total_net_revenue\nFROM product_analysis.orders AS o\nGROUP BY o.customer_id\nORDER BY total_net_revenue DESC\nLIMIT 5;`,
  city: `-- Revenue and average order value by city\n\nSELECT\n    o.city,\n    COUNT(o.order_id) AS total_orders,\n    SUM(o.net_sales) AS total_net_revenue,\n    ROUND(SUM(o.net_sales) / COUNT(o.order_id), 2) AS average_order_value\nFROM product_analysis.orders AS o\nGROUP BY o.city\nORDER BY total_net_revenue DESC;`,
  funnel: `-- Customer journey funnel: events per step\n\nSELECT\n    event_name,\n    COUNT(DISTINCT session_id) AS sessions\nFROM product_analysis.events\nGROUP BY event_name\nORDER BY sessions DESC;`,
  ab: `-- A/B test performance by group\n\nSELECT\n    ab_group,\n    COUNT(customer_id) AS total_customers,\n    SUM(exposed) AS exposed_customers,\n    SUM(converted) AS converted_customers,\n    SUM(purchased) AS purchased_customers,\n    ROUND(SUM(converted) / SUM(exposed) * 100, 2) AS conversion_rate_percent,\n    ROUND(SUM(purchased) / SUM(exposed) * 100, 2) AS purchase_rate_percent\nFROM product_analysis.ab_test\nGROUP BY ab_group;`,
  kpi: `-- Revenue KPIs: total orders, net revenue, and average order value\n\nSELECT\n    COUNT(order_id) AS total_orders,\n    SUM(net_sales) AS total_net_revenue,\n    ROUND(SUM(net_sales) / COUNT(order_id), 2) AS average_order_value\nFROM product_analysis.orders;`
};
function ztest(x1, n1, x2, n2) {
  const p = (x1 + x2) / (n1 + n2), se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2)), z = (x2 / n2 - x1 / n1) / se;
  const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2);
  const q = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return { z, p: 2 * q };
}
const sqlp = {
  id: 'sql-python', tab: 'SQL + Python Analysis', report: 'E-Commerce Sales, Customer Behaviour & A/B Test Analysis',
  theme: { acc: '#0b6e79', acc2: '#f2a516', warn: '#c2410c' },
  init: () => ({ city: new Set(), month: new Set() }),
  filterDefs: st => [
    { label: 'city', val: st.city.size ? [...st.city].map(i => D.cities[i]).join(', ') : 'All', on: st.city.size > 0 },
    { label: 'month', val: st.month.size ? [...st.month].map(i => MONTHS[i]).join(', ') : 'All', on: st.month.size > 0 }],
  build(canvas, st, page) {
    const { main, attach } = scaffold(canvas, 'E-Commerce Sales, Customer Behaviour &amp; A/B Test Analysis', 'MySQL queries + pandas analysis · 1,800 food delivery orders · 6 cities');
    const TEAL = '#0b6e79', AMB = '#f2a516', RUST = '#c2410c', MUTE = '#9fc6cb';
    const renderSl = slicerPanel(canvas, page, st, [
      { key: 'city', label: 'city', type: 'multi', options: D.cities },
      { key: 'month', label: 'month', type: 'multi', options: MONTHS }]);
    attach();
    const K = kpis(main, [{ id: 'gross', label: 'Gross order value' }, { id: 'net', label: 'Net revenue' }, { id: 'lost', label: 'Lost to cancels + refunds', bad: 1 },
      { id: 'orders', label: 'Total orders' }, { id: 'aov', label: 'Avg order value (net)' }, { id: 'units', label: 'Units sold (completed)' }]);
    const cWf = mk(vis(main, { span: 6, id: 'waterfall', title: 'Revenue Leakage Waterfall', desc: 'Gross order value to net revenue', height: 250, sql: SQLF.status }));
    const cWk = mk(vis(main, { span: 6, id: 'weekly', title: 'Weekly Net Revenue and Orders', desc: 'Week starting date', height: 250, sql: SQLF.kpi }));
    const cTop = mk(vis(main, { span: 6, id: 'products', title: 'Top 10 Products: Revenue vs Units', desc: 'Completed orders only', height: 290, sql: SQLF.products }));
    const cCat = mk(vis(main, { span: 6, id: 'catmix', title: 'Category Revenue vs Units Sold', desc: 'Volume and revenue leaders differ', height: 290, sql: SQLF.products }));
    const pCity = panel(main, { span: 6, id: 'citytbl', title: 'City Performance', desc: 'Click a row to filter by city' });
    pCity.parentNode.querySelector('.v-head').insertAdjacentHTML('beforeend', `<div class="v-tools"><button class="v-tool" data-testid="button-sql-city">SQL</button></div>`);
    pCity.parentNode.querySelector('.v-tool').onclick = () => openSQL('City Performance', SQLF.city);
    const pCust = panel(main, { span: 6, id: 'custtbl', title: 'Top 5 Customers by Net Revenue' });
    pCust.parentNode.querySelector('.v-head').insertAdjacentHTML('beforeend', `<div class="v-tools"><button class="v-tool" data-testid="button-sql-customers">SQL</button></div>`);
    pCust.parentNode.querySelector('.v-tool').onclick = () => openSQL('Top 5 Customers', SQLF.customers);
    const cFun = mk(vis(main, { span: 6, id: 'ufunnel', title: 'Customer Journey Funnel', desc: 'Events at each step (one per session)', height: 250, sql: SQLF.funnel }));
    const pAB = panel(main, { span: 6, id: 'abtest', title: 'A/B Test Readout', desc: 'Two-proportion z-test, 250 customers per group' });
    pAB.parentNode.querySelector('.v-head').insertAdjacentHTML('beforeend', `<div class="v-tools"><button class="v-tool" data-testid="button-sql-ab">SQL</button></div>`);
    pAB.parentNode.querySelector('.v-tool').onclick = () => openSQL('A/B Test Readout', SQLF.ab);
    // A/B (static: test not tied to orders)
    const ab = D.ab, C = ab.Control, V = ab.Variant;
    pAB.innerHTML = `<div class="chart" id="ab2" style="height:150px;min-height:150px"></div><div class="ab-notes"></div>`;
    const cAB = mk(pAB.querySelector('#ab2'));
    cAB.setOption({ tooltip: { ...TT, trigger: 'axis', valueFormatter: v => pct(v, 1) }, legend: { top: 0, right: 0, icon: 'roundRect', itemWidth: 10, textStyle: { fontSize: 11 } }, grid: { left: 8, right: 40, top: 24, bottom: 4, containLabel: true },
      xAxis: { type: 'value', min: .9, max: 1, show: false }, yAxis: { type: 'category', data: ['Purchase rate', 'Conversion rate'], ...AX, axisLine: { show: false } },
      series: [{ name: 'Control', type: 'bar', itemStyle: { color: MUTE }, data: [C[2] / C[0], C[1] / C[0]], label: { show: true, position: 'right', formatter: p => pct(p.value), fontSize: 11 } },
               { name: 'Variant', type: 'bar', itemStyle: { color: TEAL }, data: [V[2] / V[0], V[1] / V[0]], label: { show: true, position: 'right', formatter: p => pct(p.value), fontSize: 11 } }] });
    const zc = ztest(C[1], C[0], V[1], V[0]), zp = ztest(C[2], C[0], V[2], V[0]);
    const lift = (V[2] / V[0]) / (C[2] / C[0]) - 1;
    pAB.querySelector('.ab-notes').innerHTML = `
      <div class="insight"><b>Purchase rate +${pct(lift, 2)} relative lift</b><p>${pct(C[2] / C[0])} → ${pct(V[2] / V[0])}. z = ${zp.z.toFixed(2)}, p = ${zp.p.toFixed(2)}.</p></div>
      <div class="insight" style="border-color:${AMB}"><b>Not significant at 95% yet</b><p>Conversion p = ${zc.p.toFixed(2)}. Extend the test before a full rollout.</p></div>`;
    return () => {
      renderSl();
      const os = orders.filter(o => (!st.city.size || st.city.has(o.city)) && (!st.month.size || st.month.has(o.m)));
      const gross = os.reduce((s, o) => s + o.amount, 0), net = os.reduce((s, o) => s + o.net, 0);
      const canc = os.filter(o => o.st === 1).reduce((s, o) => s + o.amount, 0), ref = os.filter(o => o.st === 2).reduce((s, o) => s + o.amount, 0);
      const comp = os.filter(o => o.st === 0), citems = comp.flatMap(o => itemsBy[o.id] || []);
      setKpi(K.gross, gross, inr); setKpi(K.net, net, inr, pct(net / gross || 0) + ' kept');
      setKpi(K.lost, gross - net, inr, pct((gross - net) / gross || 0) + ' of gross', 'down');
      setKpi(K.orders, os.length, num, num(comp.length) + ' completed'); setKpi(K.aov, os.length ? net / os.length : 0, v => '₹' + v.toFixed(2));
      setKpi(K.units, citems.reduce((s, i) => s + i.qty, 0), num);
      // waterfall
      cWf.setOption({ tooltip: { ...TT, trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: ps => { const p = ps.find(x => x.seriesName === 'v'); return `${p.name}<br><b>${inr(p.value)}</b>`; } },
        grid: { left: 8, right: 8, top: 26, bottom: 8, containLabel: true }, xAxis: { type: 'category', data: ['Gross order value', 'Cancelled', 'Refunded', 'Net revenue'], ...AX, axisLabel: { ...AX.axisLabel, interval: 0 } },
        yAxis: { type: 'value', ...AX, axisLabel: { ...AX.axisLabel, formatter: v => inrL(v) } },
        series: [{ name: 'b', type: 'bar', stack: 'w', itemStyle: { color: 'transparent' }, emphasis: { disabled: true }, data: [0, gross - canc, gross - canc - ref, 0] },
                 { name: 'v', type: 'bar', stack: 'w', barWidth: '50%', data: [{ value: gross, itemStyle: { color: MUTE } }, { value: canc, itemStyle: { color: RUST } }, { value: ref, itemStyle: { color: AMB } }, { value: net, itemStyle: { color: TEAL } }],
                   label: { show: true, position: 'top', fontSize: 11, color: '#252423', formatter: p => (p.dataIndex === 1 || p.dataIndex === 2 ? '−' : '') + inrL(p.value) } }] });
      // weekly
      const wk = {}; os.forEach(o => { const w = Math.floor(o.day / 7); wk[w] = wk[w] || { n: 0, o: 0 }; wk[w].n += o.net; wk[w].o++; });
      const ws = Object.keys(wk).map(Number).sort((a, b) => a - b);
      cWk.setOption({ tooltip: { ...TT, trigger: 'axis' }, legend: { top: 0, right: 0, itemWidth: 10, textStyle: { fontSize: 11 } }, grid: { left: 8, right: 8, top: 28, bottom: 8, containLabel: true },
        xAxis: { type: 'category', data: ws.map(w => dstr(w * 7)), ...AX }, yAxis: [{ type: 'value', ...AX, axisLabel: { ...AX.axisLabel, formatter: v => inrL(v) } }, { type: 'value', ...AX, splitLine: { show: false } }],
        series: [{ name: 'Net revenue', type: 'bar', itemStyle: { color: TEAL }, data: ws.map(w => wk[w].n), tooltip: { valueFormatter: inr } },
                 { name: 'Orders', type: 'line', yAxisIndex: 1, smooth: true, symbolSize: 5, itemStyle: { color: AMB }, lineStyle: { width: 2 }, data: ws.map(w => wk[w].o) }] });
      // products
      const pm = {}; citems.forEach(i => { pm[i.pid] = pm[i.pid] || { r: 0, u: 0 }; pm[i.pid].r += i.total; pm[i.pid].u += i.qty; });
      const top = Object.entries(pm).sort((a, b) => b[1].r - a[1].r).slice(0, 10).reverse();
      cTop.setOption({ tooltip: { ...TT, trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: ps => { const t = top[ps[0].dataIndex]; const p = products[t[0]]; return `<b>${p.name}</b> · ${D.cats[p.cat]}<br>Revenue ${inr(t[1].r)}<br>Units ${t[1].u}`; } },
        grid: { left: 8, right: 56, top: 4, bottom: 4, containLabel: true }, xAxis: { type: 'value', show: false },
        yAxis: { type: 'category', data: top.map(t => `${products[t[0]].name} · ${D.cats[products[t[0]].cat]}`), ...AX, axisLine: { show: false }, axisLabel: { ...AX.axisLabel, fontSize: 10 } },
        series: [{ type: 'bar', barWidth: '55%', itemStyle: { color: TEAL }, data: top.map(t => t[1].r), label: { show: true, position: 'right', fontSize: 10, color: '#605e5c', formatter: p => inrL(p.value) } }] });
      // category mix
      const cm = D.cats.map((n, i) => ({ n, r: 0, u: 0 })); citems.forEach(i => { cm[i.cat].r += i.total; cm[i.cat].u += i.qty; }); cm.sort((a, b) => b.r - a.r);
      cCat.setOption({ tooltip: { ...TT, trigger: 'axis' }, legend: { top: 0, right: 0, itemWidth: 10, textStyle: { fontSize: 11 } }, grid: { left: 8, right: 8, top: 28, bottom: 8, containLabel: true },
        xAxis: { type: 'category', data: cm.map(c => c.n), ...AX, axisLabel: { ...AX.axisLabel, interval: 0, fontSize: 10 } },
        yAxis: [{ type: 'value', ...AX, axisLabel: { ...AX.axisLabel, formatter: v => inrL(v) } }, { type: 'value', ...AX, splitLine: { show: false } }],
        series: [{ name: 'Revenue', type: 'bar', barWidth: '45%', itemStyle: { color: TEAL }, data: cm.map(c => c.r), tooltip: { valueFormatter: inr } },
                 { name: 'Units sold', type: 'line', yAxisIndex: 1, symbolSize: 8, itemStyle: { color: AMB }, lineStyle: { width: 2 }, data: cm.map(c => c.u), label: { show: true, position: 'top', fontSize: 10, color: '#7a5a00' } }] });
      // city table
      const ct = D.cities.map((n, i) => ({ i, city: n, orders: 0, net: 0, fail: 0 }));
      orders.filter(o => !st.month.size || st.month.has(o.m)).forEach(o => { const r = ct[o.city]; r.orders++; r.net += o.net; if (o.st) r.fail++; });
      ct.forEach(r => { r.aov = r.net / r.orders; r.failr = r.fail / r.orders; });
      const maxN = Math.max(...ct.map(r => r.net));
      table(pCity, [{ key: 'city', label: 'City', fmt: (v, r) => `${st.city.has(r.i) ? '● ' : ''}${esc(v)}` }, { key: 'orders', label: 'Orders', num: 1, fmt: num },
        { key: 'net', label: 'Net revenue', num: 1, fmt: v => `<span class="bar-cell"><span style="width:${(v / maxN * 60).toFixed(0)}px;background:${TEAL}"></span>${inr(v)}</span>` },
        { key: 'aov', label: 'AOV', num: 1, fmt: v => '₹' + v.toFixed(2) }, { key: 'failr', label: 'Cancel + refund', num: 1, fmt: v => pct(v) }],
        ct, { sort: 'net', id: 'city', onRow: r => { st.city.has(r.i) ? st.city.delete(r.i) : st.city.add(r.i); page.refresh(); } });
      // customers
      const cu = {}; os.forEach(o => { cu[o.cust] = cu[o.cust] || { id: o.cust, orders: 0, net: 0 }; cu[o.cust].orders++; cu[o.cust].net += o.net; });
      const t5 = Object.values(cu).sort((a, b) => b.net - a.net || a.id - b.id).slice(0, 5).map((c, k) => ({ ...c, rank: k + 1, name: 'Customer ' + c.id, city: D.cities[custCity[c.id]] }));
      table(pCust, [{ key: 'rank', label: '#', num: 1 }, { key: 'name', label: 'Customer' }, { key: 'city', label: 'Home city' }, { key: 'orders', label: 'Orders', num: 1 }, { key: 'net', label: 'Net revenue', num: 1, fmt: inr }], t5, { id: 'cust' });
      pCust.insertAdjacentHTML('beforeend', `<p class="note">Top 5 hold ${pct(t5.reduce((s, c) => s + c.net, 0) / net || 0)} of net revenue in this view.</p>`);
      // unique-customer funnel (customers filtered by home city)
      const custs = Object.keys(custEv).filter(c => !st.city.size || st.city.has(custCity[c]));
      const uf = [0, 1, 2, 3, 4].map(k => custs.reduce((a, c) => a + custEv[c][k], 0));
      const names = ['Visit', 'View restaurant', 'Add to cart', 'Checkout', 'Order'];
      cFun.setOption({ tooltip: { ...TT, trigger: 'axis', axisPointer: { type: 'shadow' } }, grid: { left: 8, right: 70, top: 4, bottom: 4, containLabel: true },
        xAxis: { type: 'value', show: false, max: uf[0] || 1 }, yAxis: { type: 'category', inverse: true, data: names, ...AX, axisLine: { show: false } },
        series: [{ type: 'bar', barWidth: '55%', data: uf.map((v, i) => ({ value: v, itemStyle: { color: i === 4 ? AMB : TEAL, opacity: 1 - i * 0.1 } })), label: { show: true, position: 'right', fontSize: 11, color: '#252423', formatter: p => `${num(p.value)} · ${pct(p.value / (uf[0] || 1), 0)}` } }] });
    };
  }
};

/* ======================================================================
   PAGE 3 — Customer Churn Analysis & Win-Back Plan
   ====================================================================== */
const churn = {
  id: 'churn', tab: 'Customer Churn', report: 'Customer Churn Analysis & Win-Back Plan',
  theme: { acc: '#9f1c2b', acc2: '#d64550', warn: '#9f1c2b' },
  init: () => ({ thr: 45, city: null, group: null }),
  filterDefs: st => [
    { label: 'churn rule', val: `${st.thr}+ days since last completed order`, on: st.thr !== 45 },
    { label: 'home city', val: st.city == null ? 'All' : D.cities[st.city], on: st.city != null },
    { label: 'customer group', val: st.group == null ? 'All' : ['Active', 'Churned'][st.group], on: st.group != null }],
  build(canvas, st, page) {
    const { main, attach } = scaffold(canvas, 'Customer Churn Analysis &amp; Win-Back Plan', `480 paying customers · reference date 29 Oct 2026`);
    const RED = '#c8102e', SLATE = '#5b6b7f', LIGHT = '#c9d1db', AMB = '#e8a33d';
    const renderSl = slicerPanel(canvas, page, st, [
      { key: 'thr', label: 'churn rule (days silent)', type: 'range', min: 30, max: 60, step: 5, def: 45, unit: 'd' },
      { key: 'group', label: 'customer group', options: ['Active', 'Churned'] },
      { key: 'city', label: 'home city', options: D.cities }]);
    attach();
    const K = kpis(main, [{ id: 'pay', label: 'Paying customers' }, { id: 'ch', label: 'Churned customers', bad: 1 }, { id: 'rate', label: 'Churn rate', bad: 1 },
      { id: 'wb', label: 'Win-back value (top 10)' }, { id: 'cc', label: 'Cart → order: churned', bad: 1 }, { id: 'ca', label: 'Cart → order: active' }]);
    const cSplit = mk(vis(main, { span: 4, id: 'split', title: 'Churn Split', desc: 'Click a slice to filter', height: 240 }), e => { const i = e.name === 'Churned' ? 1 : 0; st.group = st.group === i ? null : i; page.refresh(); });
    const cHist = mk(vis(main, { span: 8, id: 'recency', title: 'Days Since Last Completed Order', desc: 'Customers per 5-day band; red = beyond churn rule', height: 240 }));
    const cConv = mk(vis(main, { span: 6, id: 'conv', title: 'Funnel Step Conversion: Active vs Churned', desc: 'Share of events that move to the next step', height: 260 }));
    const cOut = mk(vis(main, { span: 6, id: 'outcomes', title: 'Order Outcomes by Customer Group', desc: 'Share of all orders placed', height: 260 }));
    const cSc = mk(vis(main, { span: 5, id: 'scatter', title: 'Recency vs Lifetime Spend', desc: 'Each dot is one paying customer', height: 300 }));
    const pTbl = panel(main, { span: 7, id: 'winback', title: 'Win-Back Priority List', desc: 'Churned customers ranked by lifetime spend' });
    return () => {
      renderSl();
      const base = paying.filter(c => st.city == null || c.city === st.city).map(c => ({ ...c, churned: c.rec > st.thr }));
      const view = base.filter(c => st.group == null || +c.churned === st.group);
      const ch = base.filter(c => c.churned), ac = base.filter(c => !c.churned);
      const rank = [...ch].sort((a, b) => b.spent - a.spent || a.id - b.id);
      const sumEv = (arr, k) => arr.reduce((s, c) => s + c.ev[k], 0);
      const c2o = arr => sumEv(arr, 4) / (sumEv(arr, 2) || 1);
      setKpi(K.pay, base.length, num); setKpi(K.ch, ch.length, num, `${st.thr}+ days silent`);
      setKpi(K.rate, ch.length / (base.length || 1), v => pct(v));
      setKpi(K.wb, rank.slice(0, 10).reduce((s, c) => s + c.spent, 0), inr, 'Lifetime spend of top 10');
      setKpi(K.cc, c2o(ch), v => pct(v)); setKpi(K.ca, c2o(ac), v => pct(v), `${((c2o(ac) - c2o(ch)) * 100).toFixed(1)} pts higher`, 'up');
      cSplit.setOption({ tooltip: { ...TT, formatter: p => `${p.name}<br><b>${num(p.value)}</b> customers (${p.percent}%)` }, legend: { bottom: 0, icon: 'circle', itemWidth: 8, textStyle: { fontSize: 11 } },
        graphic: [{ type: 'text', left: 'center', top: '38%', style: { text: pct(ch.length / (base.length || 1)), fontSize: 22, fontWeight: 600, fill: RED, textAlign: 'center' } }, { type: 'text', left: 'center', top: '52%', style: { text: 'churned', fontSize: 11, fill: '#605e5c', textAlign: 'center' } }],
        series: [{ type: 'pie', radius: ['55%', '75%'], center: ['50%', '47%'], label: { show: false },
          data: [{ name: 'Active', value: ac.length, itemStyle: { color: SLATE, opacity: st.group == null || st.group === 0 ? 1 : .3 } }, { name: 'Churned', value: ch.length, itemStyle: { color: RED, opacity: st.group == null || st.group === 1 ? 1 : .3 } }] }] });
      const bins = Array.from({ length: 18 }, (_, i) => ({ lo: i * 5, n: 0 }));
      view.forEach(c => bins[Math.min(17, Math.floor(c.rec / 5))].n++);
      const thrIdx = st.thr / 5;
      cHist.setOption({ tooltip: { ...TT, trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: ps => `${bins[ps[0].dataIndex].lo}–${bins[ps[0].dataIndex].lo + 4} days<br><b>${ps[0].value}</b> customers` },
        grid: { left: 8, right: 16, top: 24, bottom: 22, containLabel: true }, xAxis: { type: 'category', data: bins.map(b => b.lo + ''), ...AX, name: 'days', nameLocation: 'middle', nameGap: 22, nameTextStyle: { color: '#605e5c', fontSize: 11 } },
        yAxis: { type: 'value', ...AX },
        series: [{ type: 'bar', barWidth: '80%', data: bins.map((b, i) => ({ value: b.n, itemStyle: { color: b.lo + 4 > st.thr && b.lo >= st.thr ? RED : b.lo + 4 > st.thr ? '#e58a96' : SLATE } })),
          markLine: { symbol: 'none', silent: true, lineStyle: { color: RED, type: 'dashed', width: 1.5 }, label: { formatter: `Churn rule: ${st.thr} days`, color: RED, fontSize: 11, position: 'insideEndTop' }, data: [{ xAxis: thrIdx - 0.5 }] } }] });
      const steps = ['Visit → view', 'View → cart', 'Cart → checkout', 'Checkout → order', 'Cart → order'];
      const conv = arr => [sumEv(arr, 1) / (sumEv(arr, 0) || 1), sumEv(arr, 2) / (sumEv(arr, 1) || 1), sumEv(arr, 3) / (sumEv(arr, 2) || 1), sumEv(arr, 4) / (sumEv(arr, 3) || 1), c2o(arr)];
      cConv.setOption({ tooltip: { ...TT, trigger: 'axis', valueFormatter: v => pct(v) }, legend: { top: 0, right: 0, itemWidth: 10, textStyle: { fontSize: 11 } }, grid: { left: 8, right: 8, top: 28, bottom: 8, containLabel: true },
        xAxis: { type: 'category', data: steps, ...AX, axisLabel: { ...AX.axisLabel, interval: 0, fontSize: 10 } }, yAxis: { type: 'value', max: 1, ...AX, axisLabel: { ...AX.axisLabel, formatter: v => pct(v, 0) } },
        series: [{ name: 'Active', type: 'bar', itemStyle: { color: SLATE }, data: conv(ac), label: { show: true, position: 'top', fontSize: 9, formatter: p => pct(p.value, 0) } },
                 { name: 'Churned', type: 'bar', itemStyle: { color: RED }, data: conv(ch), label: { show: true, position: 'top', fontSize: 9, formatter: p => pct(p.value, 0) } }] });
      const outc = arr => { const t = arr.reduce((s, c) => s + c.completed + c.cancelled + c.refunded, 0) || 1; return [arr.reduce((s, c) => s + c.completed, 0) / t, arr.reduce((s, c) => s + c.cancelled, 0) / t, arr.reduce((s, c) => s + c.refunded, 0) / t]; };
      const oa = outc(ac), oc = outc(ch);
      cOut.setOption({ tooltip: { ...TT, trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => pct(v) }, legend: { top: 0, right: 0, itemWidth: 10, textStyle: { fontSize: 11 } }, grid: { left: 8, right: 16, top: 28, bottom: 8, containLabel: true },
        xAxis: { type: 'value', max: 1, ...AX, axisLabel: { ...AX.axisLabel, formatter: v => pct(v, 0) } }, yAxis: { type: 'category', data: ['Active', 'Churned'], ...AX },
        series: ['Completed', 'Cancelled', 'Refunded'].map((n, k) => ({ name: n, type: 'bar', stack: 'o', barWidth: '50%', itemStyle: { color: [SLATE, RED, AMB][k] }, data: [oa[k], oc[k]], label: { show: true, color: '#fff', fontSize: 11, formatter: p => p.value > .06 ? pct(p.value) : '' } })) });
      cSc.setOption({ tooltip: { ...TT, formatter: p => `Customer ${p.data[2]}<br>${p.data[0]} days silent<br>Spend ${inr(p.data[1])}` }, legend: { top: 0, right: 0, itemWidth: 10, textStyle: { fontSize: 11 } },
        grid: { left: 8, right: 16, top: 28, bottom: 24, containLabel: true }, xAxis: { type: 'value', name: 'days since last order', nameLocation: 'middle', nameGap: 22, nameTextStyle: { color: '#605e5c', fontSize: 11 }, ...AX },
        yAxis: { type: 'value', ...AX, axisLabel: { ...AX.axisLabel, formatter: v => inrL(v) } },
        series: [{ name: 'Active', type: 'scatter', symbolSize: 6, itemStyle: { color: SLATE, opacity: .55 }, data: view.filter(c => !c.churned).map(c => [c.rec, c.spent, c.id]) },
                 { name: 'Churned', type: 'scatter', symbolSize: 8, itemStyle: { color: RED, opacity: .85 }, data: view.filter(c => c.churned).map(c => [c.rec, c.spent, c.id]),
                   markLine: { symbol: 'none', silent: true, lineStyle: { color: RED, type: 'dashed' }, label: { show: false }, data: [{ xAxis: st.thr }] } }] });
      const rows = (st.group === 0 ? [] : rank).map((c, k) => ({ rank: k + 1, name: 'Customer ' + c.id, city: D.cities[c.city], last: dstr(c.last), rec: c.rec, orders: c.completed, failed: c.cancelled + c.refunded, spent: c.spent, pri: k < 10 ? 'High' : k < 25 ? 'Medium' : 'Low' }));
      const pc = { High: ['#fde7ea', RED], Medium: ['#fdf1dd', '#8a5a00'], Low: ['#eef1f5', SLATE] };
      table(pTbl, [{ key: 'rank', label: '#', num: 1 }, { key: 'name', label: 'Customer' }, { key: 'city', label: 'City' }, { key: 'last', label: 'Last order' }, { key: 'rec', label: 'Days silent', num: 1 },
        { key: 'orders', label: 'Orders', num: 1 }, { key: 'failed', label: 'Failed', num: 1 }, { key: 'spent', label: 'Lifetime spend', num: 1, fmt: inr },
        { key: 'pri', label: 'Priority', fmt: v => `<span class="pill" style="background:${pc[v][0]};color:${pc[v][1]}">${v}</span>` }], rows, { id: 'winback' });
    };
  }
};

/* ======================================================================
   PAGE 4 — RFM Customer Segmentation
   ====================================================================== */
const SEGS = ['Champions', 'Loyal Customers', 'Potential Loyal Customers', 'New Customers', 'Promising Customers', 'Needs Attention', 'At-Risk Customers', 'Lost Customers', 'Other Customers'];
const SEGC = ['#4c1d95', '#6d28d9', '#8b5cf6', '#0e9f8e', '#5cc8b8', '#e0a800', '#e8590c', '#b42318', '#9ca3af'];
const SEGACT = {
  'Champions': 'Reward: VIP perks, early access, referral asks',
  'Loyal Customers': 'Upsell bundles; loyalty points',
  'Potential Loyal Customers': 'Membership offer to lock in habit',
  'New Customers': 'Onboarding series; 2nd-order coupon',
  'Promising Customers': 'Personalised picks to build frequency',
  'Needs Attention': 'Time-limited offer before they slip',
  'At-Risk Customers': 'Win-back email + discount, top spenders first',
  'Lost Customers': 'Low-cost reactivation; else suppress',
  'Other Customers': 'Monitor; general campaigns'
};
const rfmp = {
  id: 'rfm', tab: 'RFM Segmentation', report: 'Customer Segmentation Using RFM Analysis',
  theme: { acc: '#4c1d95', acc2: '#8b5cf6', warn: '#b42318' },
  init: () => ({ seg: new Set(), R: new Set() }),
  filterDefs: st => [
    { label: 'segment', val: st.seg.size ? [...st.seg].join(', ') : 'All', on: st.seg.size > 0 },
    { label: 'recency score', val: st.R.size ? [...st.R].sort().join(', ') : 'All', on: st.R.size > 0 }],
  build(canvas, st, page) {
    const { main, attach } = scaffold(canvas, 'Customer Segmentation Using RFM Analysis', '480 customers · 1,471 completed orders · scores 1–5 by quintile');
    const segCount = s => rfm.filter(r => r.seg === s && (!st.R.size || st.R.has(r.R))).length;
    const renderSl = slicerPanel(canvas, page, st, [
      { key: 'seg', label: 'segment', type: 'multi', options: SEGS.map(s => s.replace(' Customers', '')), values: SEGS, counts: () => SEGS.map(segCount) },
      { key: 'R', label: 'recency score', type: 'multi', options: ['5 (most recent)', '4', '3', '2', '1 (oldest)'], values: [5, 4, 3, 2, 1] }]);
    attach();
    const K = kpis(main, [{ id: 'cust', label: 'Customers' }, { id: 'sales', label: 'Net sales' }, { id: 'avg', label: 'Avg spend per customer' },
      { id: 'champ', label: 'Champions share of sales' }, { id: 'risk', label: 'At-Risk value', bad: 1 }, { id: 'rec', label: 'Avg days since purchase' }]);
    const togg = name => { st.seg.has(name) ? st.seg.delete(name) : st.seg.add(name); page.refresh(); };
    const cBar = mk(vis(main, { span: 6, id: 'segbar', title: 'Customers by Segment', desc: 'Click a bar to filter', height: 280 }), e => togg(SEGS.find(s => s === e.name)));
    const cTree = mk(vis(main, { span: 6, id: 'treemap', title: 'Net Sales Share by Segment', desc: 'Box size = net sales', height: 280 }), e => e.name && SEGS.includes(e.name) && togg(e.name));
    const cGrid = mk(vis(main, { span: 6, id: 'rfgrid', title: 'Recency × Frequency Grid', desc: 'Customers in each score cell', height: 280 }));
    const cHeat = mk(vis(main, { span: 6, id: 'scores', title: 'Average R, F, M Scores by Segment', height: 280 }));
    const cSc = mk(vis(main, { span: 6, id: 'rmscatter', title: 'Recency vs Monetary Value', desc: 'Each dot is a customer', height: 300 }));
    const pTbl = panel(main, { span: 6, id: 'playbook', title: 'Segment Playbook', desc: 'Size, value and recommended action' });
    return () => {
      renderSl();
      const rows = rfm.filter(r => (!st.seg.size || st.seg.has(r.seg)) && (!st.R.size || st.R.has(r.R)));
      const tot = rows.reduce((s, r) => s + r.m, 0), allTot = rfm.reduce((s, r) => s + r.m, 0);
      setKpi(K.cust, rows.length, num, pct(rows.length / rfm.length) + ' of 480');
      setKpi(K.sales, tot, inr); setKpi(K.avg, rows.length ? tot / rows.length : 0, inr);
      const champ = rfm.filter(r => r.seg === 'Champions').reduce((s, r) => s + r.m, 0);
      setKpi(K.champ, champ / allTot, v => pct(v), `${rfm.filter(r => r.seg === 'Champions').length} customers (${pct(rfm.filter(r => r.seg === 'Champions').length / rfm.length)})`);
      setKpi(K.risk, rows.filter(r => r.seg === 'At-Risk Customers').reduce((s, r) => s + r.m, 0), inr, `${rows.filter(r => r.seg === 'At-Risk Customers').length} customers`);
      setKpi(K.rec, rows.length ? rows.reduce((s, r) => s + r.rec, 0) / rows.length : 0, v => v.toFixed(1));
      const agg = SEGS.map((s, i) => { const g = rows.filter(r => r.seg === s); return { s, i, n: g.length, m: g.reduce((a, r) => a + r.m, 0), R: g.length ? g.reduce((a, r) => a + r.R, 0) / g.length : 0, F: g.length ? g.reduce((a, r) => a + r.F, 0) / g.length : 0, M: g.length ? g.reduce((a, r) => a + r.M, 0) / g.length : 0 }; });
      const bars = [...agg].sort((a, b) => a.n - b.n);
      cBar.setOption({ tooltip: { ...TT, trigger: 'axis', axisPointer: { type: 'shadow' } }, grid: { left: 8, right: 64, top: 4, bottom: 4, containLabel: true }, xAxis: { type: 'value', show: false },
        yAxis: { type: 'category', data: bars.map(b => b.s), ...AX, axisLine: { show: false }, axisLabel: { ...AX.axisLabel, fontSize: 10, formatter: v => v.replace(' Customers', '') } },
        series: [{ type: 'bar', barWidth: '60%', data: bars.map(b => ({ value: b.n, itemStyle: { color: SEGC[b.i] } })), label: { show: true, position: 'right', fontSize: 10, color: '#605e5c', formatter: p => `${p.value} · ${pct(p.value / (rows.length || 1), 0)}` } }] });
      cTree.setOption({ tooltip: { ...TT, formatter: p => `${p.name}<br><b>${inr(p.value)}</b> (${pct(p.value / (tot || 1))})` },
        series: [{ type: 'treemap', roam: false, nodeClick: false, breadcrumb: { show: false }, top: 4, left: 4, right: 4, bottom: 4, itemStyle: { borderColor: '#fff', borderWidth: 2, gapWidth: 2 },
          label: { show: true, fontSize: 11, formatter: p => `${p.name.replace(' Customers', '')}\n${pct(p.value / (tot || 1), 1)}` },
          data: agg.filter(a => a.m > 0).map(a => ({ name: a.s, value: a.m, itemStyle: { color: SEGC[a.i] } })) }] });
      const cells = []; for (let R = 1; R <= 5; R++) for (let F = 1; F <= 5; F++) cells.push([F - 1, R - 1, rows.filter(r => r.R === R && r.F === F).length]);
      cGrid.setOption({ tooltip: { ...TT, formatter: p => `R ${p.data[1] + 1} · F ${p.data[0] + 1}<br><b>${p.data[2]}</b> customers` }, grid: { left: 8, right: 8, top: 8, bottom: 44, containLabel: true },
        xAxis: { type: 'category', data: ['1', '2', '3', '4', '5'], name: 'Frequency score', nameLocation: 'middle', nameGap: 24, nameTextStyle: { color: '#605e5c', fontSize: 11 }, ...AX },
        yAxis: { type: 'category', data: ['1', '2', '3', '4', '5'], name: 'Recency score', nameLocation: 'middle', nameGap: 24, nameTextStyle: { color: '#605e5c', fontSize: 11 }, ...AX },
        visualMap: { show: false, min: 0, max: Math.max(1, ...cells.map(c => c[2])), inRange: { color: ['#f4f0fb', '#4c1d95'] } },
        series: [{ type: 'heatmap', data: cells, label: { show: true, fontSize: 11, formatter: p => p.data[2] || '' }, itemStyle: { borderColor: '#fff', borderWidth: 2 } }] });
      const hm = []; agg.forEach((a, y) => ['R', 'F', 'M'].forEach((k, x) => hm.push([x, y, a.n ? +a[k].toFixed(2) : null])));
      cHeat.setOption({ tooltip: { ...TT, formatter: p => `${SEGS[p.data[1]]}<br>Avg ${['Recency', 'Frequency', 'Monetary'][p.data[0]]}: <b>${p.data[2] ?? '–'}</b>` }, grid: { left: 8, right: 8, top: 8, bottom: 8, containLabel: true },
        xAxis: { type: 'category', position: 'top', data: ['Recency', 'Frequency', 'Monetary'], ...AX }, yAxis: { type: 'category', inverse: true, data: SEGS.map(s => s.replace(' Customers', '')), ...AX, axisLabel: { ...AX.axisLabel, fontSize: 10 } },
        visualMap: { show: false, min: 1, max: 5, inRange: { color: ['#fdecef', '#f7f3fc', '#4c1d95'] } },
        series: [{ type: 'heatmap', data: hm.filter(d => d[2] != null), label: { show: true, fontSize: 11, formatter: p => p.data[2].toFixed(1) }, itemStyle: { borderColor: '#fff', borderWidth: 2 } }] });
      cSc.setOption({ tooltip: { ...TT, formatter: p => `Customer ${p.data[2]} · ${p.seriesName.replace(' Customers', '')}<br>${p.data[0]} days · ${inr(p.data[1])}` },
        legend: { type: 'scroll', bottom: 0, itemWidth: 8, itemHeight: 8, textStyle: { fontSize: 10 }, formatter: n => n.replace(' Customers', '') },
        grid: { left: 8, right: 16, top: 12, bottom: 48, containLabel: true }, xAxis: { type: 'value', name: 'days since last purchase', nameLocation: 'middle', nameGap: 22, nameTextStyle: { color: '#605e5c', fontSize: 11 }, ...AX },
        yAxis: { type: 'value', ...AX, axisLabel: { ...AX.axisLabel, formatter: v => inrL(v) } },
        series: SEGS.map((s, i) => ({ name: s, type: 'scatter', symbolSize: 6, itemStyle: { color: SEGC[i], opacity: .75 }, data: rows.filter(r => r.seg === s).map(r => [r.rec, r.m, r.id]) })) });
      const tr = agg.filter(a => a.n).map(a => ({ seg: a.s, n: a.n, share: a.m / (allTot || 1), avg: a.m / a.n, act: SEGACT[a.s], i: a.i }));
      table(pTbl, [{ key: 'seg', label: 'Segment', fmt: (v, r) => `<span class="pill" style="background:${SEGC[r.i]}1a;color:${SEGC[r.i]}">${esc(v.replace(' Customers', ''))}</span>` },
        { key: 'n', label: 'Customers', num: 1 }, { key: 'share', label: 'Sales share', num: 1, fmt: v => pct(v) }, { key: 'avg', label: 'Avg spend', num: 1, fmt: inr },
        { key: 'act', label: 'Recommended action', fmt: v => `<span style="white-space:normal;display:block;min-width:140px;max-width:220px">${esc(v)}</span>` }], tr, { sort: 'share', id: 'playbook', onRow: r => togg(r.seg) });
    };
  }
};

/* ---------- app shell ---------- */
const PAGES = [pbi, sqlp, churn, rfmp];
const states = {}; PAGES.forEach(p => states[p.id] = p.init());
let current = null, updater = null, raf = 0;
const canvas = $('#canvas');
function applyTheme(p) { const r = document.documentElement.style; r.setProperty('--acc', p.theme.acc); r.setProperty('--acc2', p.theme.acc2); r.setProperty('--warn', p.theme.warn); }
function renderPane() {
  const p = current, defs = p.filterDefs(states[p.id]);
  $('#fp-list').innerHTML = defs.map(d => `<div class="fp-card ${d.on ? 'active' : ''}"><b>${esc(d.label)}</b><span>${d.on ? 'is ' : ''}${esc(d.val)}</span></div>`).join('');
  const n = defs.filter(d => d.on).length; $('#filter-count').textContent = n ? n : '';
}
function show(id) {
  const p = PAGES.find(x => x.id === id) || PAGES[0];
  charts.forEach(c => { ro.unobserve(c.getDom()); c.dispose(); }); charts = [];
  current = p; applyTheme(p);
  $('#tb-report').textContent = p.report; document.title = p.report + ' | Saikumar Simhachalam';
  const api = { refresh: (light) => { if (light) { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { updater(); renderPane(); }); } else { updater(); renderPane(); } } };
  updater = p.build(canvas, states[p.id], api);
  updater(); renderPane();
  $('#canvas-wrap').scrollTop = 0;
  document.querySelectorAll('.tab').forEach(t => { const on = t.dataset.id === p.id; t.classList.toggle('active', on); t.setAttribute('aria-selected', on); });
  try { if (location.hash.slice(1) !== p.id) history.replaceState(null, '', '#' + p.id); } catch (e) { /* sandboxed */ }
}
$('#tabs').innerHTML = PAGES.map(p => `<button class="tab" role="tab" data-id="${p.id}" style="--tabc:${p.theme.acc}" data-testid="tab-${p.id}">${p.tab}</button>`).join('');
$('#tabs').setAttribute('role', 'tablist');
document.querySelectorAll('.tab').forEach(t => t.onclick = () => show(t.dataset.id));
$('#btn-reset').onclick = () => { states[current.id] = current.init(); show(current.id); };
const fp = $('#fpane');
$('#btn-filters').onclick = () => { fp.classList.toggle('open'); $('#btn-filters').classList.toggle('on'); setTimeout(() => charts.forEach(c => c.resize()), 220); };
$('#fp-close').onclick = () => { fp.classList.remove('open'); $('#btn-filters').classList.remove('on'); setTimeout(() => charts.forEach(c => c.resize()), 220); };
window.addEventListener('hashchange', () => { const id = location.hash.slice(1); if (id && id !== current.id) show(id); });
show(location.hash.slice(1));
window.__dash = { show, states };
})();
