/* MyLife Hub: tab Huyết áp.
   Ghi huyết áp tâm thu, tâm trương và nhịp tim, nhiều lần trong ngày; xem lần đo gần nhất, trung bình 7 và 30 ngày, biểu đồ.
   Dữ liệu lưu trong trình duyệt (localStorage, khoá "mylife-huyet-ap-v1") và đi theo file sao lưu của MyLife Hub.
   Khi chạy trong trang Claude, dữ liệu còn được lưu lên mạng của riêng người dùng. */
(function () {
  'use strict';

  var LS = 'mylife-huyet-ap-v1';
  var SUBS = [['today', 'Ghi và xem'], ['chart', 'Biểu đồ'], ['list', 'Các lần đo']];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function z(n) { return (n < 10 ? '0' : '') + n; }
  function dkey(d) { return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
  function pkey(k) { var p = k.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function todayKey() { return dkey(new Date()); }
  function nowTime() { var d = new Date(); return z(d.getHours()) + ':' + z(d.getMinutes()); }
  function dShort(k) { return pkey(k).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }); }
  function dLong(k) { return pkey(k).toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }); }
  function use(n) {
    try { return window.claude && window.claude.use ? Promise.resolve(window.claude.use(n)).catch(function () { return null; }) : Promise.resolve(null); }
    catch (e) { return Promise.resolve(null); }
  }

  // ---------- dữ liệu ----------
  function blank() { return { list: [] }; }
  function okItem(x) {
    return x && /^\d{4}-\d{2}-\d{2}$/.test(x.d) && /^\d{2}:\d{2}$/.test(x.tm) && +x.sys > 0 && +x.dia > 0;
  }
  function sortList(L) { return L.sort(function (a, b) { var A = a.d + ' ' + a.tm, B = b.d + ' ' + b.tm; return A < B ? -1 : A > B ? 1 : 0; }); }
  function clean(o) {
    var b = blank();
    if (o && Array.isArray(o.list)) b.list = sortList(o.list.filter(okItem).map(function (x) {
      return { id: String(x.id || (x.d + x.tm + Math.random())), d: x.d, tm: x.tm, sys: Math.round(+x.sys), dia: Math.round(+x.dia), pulse: +x.pulse > 0 ? Math.round(+x.pulse) : '', note: String(x.note || '').slice(0, 120) };
    }));
    return b;
  }
  var S = blank();
  try { var raw = localStorage.getItem(LS); if (raw) S = clean(JSON.parse(raw)); } catch (e) {}
  function saveLocal() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} }

  // Phân loại theo khuyến cáo của Hội Tim mạch Việt Nam (2022), dùng để tham khảo.
  function level(sys, dia) {
    if (sys >= 180 || dia >= 110) return { k: 'crisis', name: 'Rất cao', tone: 'out' };
    if (sys >= 160 || dia >= 100) return { k: 'g2', name: 'Tăng huyết áp độ 2', tone: 'out' };
    if (sys >= 140 || dia >= 90) return { k: 'g1', name: 'Tăng huyết áp độ 1', tone: 'out' };
    if (sys >= 130 || dia >= 85) return { k: 'hn', name: 'Bình thường cao', tone: 'warn' };
    if (sys < 90 || dia < 60) return { k: 'low', name: 'Thấp', tone: 'warn' };
    if (sys >= 120 || dia >= 80) return { k: 'n', name: 'Bình thường', tone: 'in' };
    return { k: 'opt', name: 'Tối ưu', tone: 'in' };
  }
  function avg(days) {
    var from = new Date(); from.setDate(from.getDate() - (days - 1)); var fk = dkey(from);
    var L = S.list.filter(function (x) { return x.d >= fk; });
    if (!L.length) return null;
    var P = L.filter(function (x) { return +x.pulse > 0; });
    function m(a, f) { return Math.round(a.reduce(function (s, x) { return s + +x[f]; }, 0) / a.length); }
    return { n: L.length, sys: m(L, 'sys'), dia: m(L, 'dia'), pulse: P.length ? m(P, 'pulse') : '' };
  }
  function last() { return S.list[S.list.length - 1] || null; }
  function bpText(x) { return x.sys + '/' + x.dia; }

  // ---------- lưu lên mạng (chỉ khi chạy trong trang Claude) ----------
  var db = null, uid = null, loaded = false, timer = null, busy = false, again = false,
    syncText = 'Dữ liệu huyết áp đang lưu trên máy này và đi theo file sao lưu của app.';
  function setSync(t) { syncText = t; var el = document.getElementById('b-sync'); if (el) el.textContent = t; }
  function docRef() { return db.doc('data/users/' + uid + '/huyet-ap'); }
  function push() { if (!db || !loaded) return; clearTimeout(timer); timer = setTimeout(write, 500); }
  function write() {
    if (busy) { again = true; return; }
    busy = true;
    docRef().set({ list: S.list }).then(function () { setSync('Đã lưu. Mở trên điện thoại hay máy tính khác vẫn thấy dữ liệu huyết áp.'); },
      function () { setSync('Chưa lưu lên mạng được lúc này. Dữ liệu vẫn còn trên máy này.'); })
      .then(function () { busy = false; if (again) { again = false; write(); } });
  }
  function withTime(p, ms) { return Promise.race([p, new Promise(function (_, j) { setTimeout(function () { j(new Error('timeout')); }, ms); })]); }
  function initDb() {
    Promise.all([use('db'), use('user')]).then(function (r) {
      if (!r[0] || !r[1]) return;
      return Promise.resolve(r[1].id()).then(function (id) {
        if (!id) return;
        db = r[0]; uid = id; setSync('Đang tải dữ liệu huyết áp…');
        return withTime(docRef().get(), 10000).then(function (s) {
          if (s.exists) {
            var remote = clean(s.data()), seen = {};
            remote.list.forEach(function (x) { seen[x.id] = 1; });
            var extra = S.list.filter(function (x) { return !seen[x.id]; });
            S.list = sortList(remote.list.concat(extra)); loaded = true; saveLocal();
            if (extra.length) push();
          } else if (!(s.metadata && s.metadata.fromCache)) { loaded = true; if (S.list.length) push(); }
          setSync('Đã lưu. Mở trên điện thoại hay máy tính khác vẫn thấy dữ liệu huyết áp.'); redraw(true);
        });
      });
    }).catch(function () { setSync('Chưa kết nối được để lưu lên mạng. Dữ liệu huyết áp vẫn được lưu trên máy này.'); });
  }

  // ---------- màn hình ----------
  var sub = 'today', root = null, range = 30;

  function warnHTML(x) {
    var lv = level(x.sys, x.dia), h = '';
    if (lv.k === 'crisis') h += '<p class="note b-alarm">Số đo rất cao. Anh ngồi nghỉ 5 phút rồi đo lại. Nếu vẫn từ 180/110 trở lên, hoặc có đau ngực, khó thở, đau đầu dữ dội, nói khó, yếu hay tê một bên người, mờ mắt, hãy gọi cấp cứu 115 hoặc đến bệnh viện ngay.</p>';
    else if (lv.k === 'g1' || lv.k === 'g2') h += '<p class="note">Số đo cao hơn mức bình thường. Đo lặp lại nhiều ngày; nếu thường xuyên cao, anh nên mang số liệu này đi khám bác sĩ.</p>';
    else if (lv.k === 'low') h += '<p class="note">Huyết áp thấp. Nếu kèm chóng mặt, choáng hay mệt nhiều, anh nên hỏi bác sĩ.</p>';
    if (+x.pulse > 0 && (+x.pulse < 50 || +x.pulse > 100)) h += '<p class="note">Nhịp tim lúc nghỉ thường từ 60 đến 100 lần mỗi phút. Lần đo này là ' + x.pulse + '. Nếu hay gặp, kèm mệt hay hồi hộp, anh nên hỏi bác sĩ.</p>';
    return h;
  }
  function heroHTML() {
    var x = last();
    if (!x) return '<section class="hero" aria-label="Huyết áp"><div><div class="lbl">Lần đo gần nhất</div><div class="big num">--/--</div></div><p class="lead">Chưa có lần đo nào. Ghi lần đầu ở bên dưới.</p></section>';
    var lv = level(x.sys, x.dia);
    return '<section class="hero" aria-label="Huyết áp gần nhất"><div><div class="lbl">Lần đo gần nhất · ' + esc(x.tm) + ' ' + esc(dShort(x.d)) + '</div>' +
      '<div class="big num">' + bpText(x) + ' <span class="b-unit">mmHg</span></div></div>' +
      '<p class="lead"><span class="b-tag b-' + lv.tone + '">' + lv.name + '</span>' + (+x.pulse > 0 ? ' · Nhịp tim <b class="num">' + x.pulse + '</b> lần/phút' : '') + '</p></section>' + warnHTML(x);
  }
  function avgHTML() {
    var a7 = avg(7), a30 = avg(30);
    function box(t, a) {
      return '<div class="b-avg"><div class="lbl">' + t + '</div>' + (a ? '<div class="num b-avgv">' + a.sys + '/' + a.dia + '</div><div class="b-sm">' +
        (a.pulse ? 'Nhịp ' + a.pulse + ' · ' : '') + a.n + ' lần đo</div>' : '<div class="b-sm">Chưa có số liệu</div>') + '</div>';
    }
    return '<section class="card"><h2>Trung bình</h2><div class="row2">' + box('7 ngày', a7) + box('30 ngày', a30) + '</div>' +
      (a7 && a7.n >= 3 && (a7.sys >= 135 || a7.dia >= 85) ? '<p class="note">Trung bình đo tại nhà 7 ngày từ 135/85 trở lên. Theo khuyến cáo tim mạch, đo tại nhà ở mức này đã được xem là cao, nên anh mang số liệu đi khám bác sĩ.</p>' : '') + '</section>';
  }
  function formHTML() {
    return '<section class="card"><h2>Ghi lần đo</h2><form id="b-form" class="form" novalidate>' +
      '<div class="row3 b-row3"><label class="field">Tâm thu<input id="b-sys" type="number" inputmode="numeric" min="60" max="260" placeholder="120" required></label>' +
      '<label class="field">Tâm trương<input id="b-dia" type="number" inputmode="numeric" min="30" max="160" placeholder="80" required></label>' +
      '<label class="field">Nhịp tim<input id="b-pulse" type="number" inputmode="numeric" min="30" max="220" placeholder="72"></label></div>' +
      '<div class="row2"><label class="field">Ngày<input id="b-date" type="date" required value="' + todayKey() + '" max="' + todayKey() + '"></label>' +
      '<label class="field">Giờ<input id="b-time" type="time" required value="' + nowTime() + '"></label></div>' +
      '<label class="field">Ghi chú (không bắt buộc)<input id="b-note" type="text" maxlength="120" placeholder="Ví dụ: sau khi uống thuốc, tay trái"></label>' +
      '<p class="note" id="b-err" hidden></p>' +
      '<button class="btn" type="submit">Lưu lần đo</button></form>' +
      '<p class="hint">Đo lúc ngồi yên ít nhất 5 phút, lưng tựa ghế, tay đặt ngang tim, không nói chuyện. Nên đo buổi sáng và buổi tối, mỗi lần 2 lượt cách nhau 1 phút. Không đo ngay sau khi uống cà phê, hút thuốc hay vận động.</p></section>';
  }
  function rowHTML(x) {
    var lv = level(x.sys, x.dia);
    return '<div class="c-row"><div class="c-nm"><b class="num">' + bpText(x) + (+x.pulse > 0 ? ' · ' + x.pulse + ' nhịp' : '') + '</b>' +
      '<span>' + esc(x.tm) + ' · ' + esc(dLong(x.d)) + ' · <span class="b-tag b-' + lv.tone + '">' + lv.name + '</span>' + (x.note ? ' · ' + esc(x.note) : '') + '</span></div>' +
      '<button class="c-x" data-b="del" data-id="' + esc(x.id) + '" aria-label="Xoá lần đo ' + esc(x.tm) + ' ngày ' + esc(x.d) + '">×</button></div>';
  }
  function todayListHTML() {
    var k = todayKey(), L = S.list.filter(function (x) { return x.d === k; }).reverse();
    return '<section class="card"><h2>Hôm nay</h2>' + (L.length ? L.map(rowHTML).join('') : '<p class="lead">Hôm nay anh chưa đo lần nào.</p>') + '</section>';
  }
  function viewToday() {
    return heroHTML() + formHTML() + todayListHTML() + avgHTML() + '<p class="hint" id="b-sync">' + esc(syncText) + '</p>';
  }
  function viewChart() {
    return '<section class="card"><h2>Huyết áp</h2><div class="chips" role="group" aria-label="Khoảng thời gian">' + [[7, '7 ngày'], [30, '30 ngày'], [90, '3 tháng']].map(function (r) {
        return '<button class="chip" data-b="range" data-v="' + r[0] + '" aria-pressed="' + (range === r[0]) + '">' + r[1] + '</button>';
      }).join('') + '</div>' +
      '<svg id="b-chart" class="c-chart" role="img" aria-label="Biểu đồ huyết áp tâm thu và tâm trương"></svg>' +
      '<p class="b-legend"><span class="b-dot b-dsys"></span>Tâm thu <span class="b-dot b-ddia"></span>Tâm trương <span class="b-dash"></span>Mức 135/85</p></section>' +
      '<section class="card"><h2>Nhịp tim</h2><svg id="b-chart2" class="c-chart b-small" role="img" aria-label="Biểu đồ nhịp tim"></svg></section>' + avgHTML();
  }
  function viewList() {
    var L = S.list.slice().reverse(), shown = L.slice(0, 200), h = '', lastD = '';
    shown.forEach(function (x) { if (x.d !== lastD) { lastD = x.d; h += '<h3 class="c-h3">' + esc(dLong(x.d)) + '</h3>'; } h += rowHTML(x); });
    return '<section class="card"><h2>Các lần đo' + (L.length ? ' (' + L.length + ')' : '') + '</h2>' + (L.length ? h : '<p class="lead">Chưa có lần đo nào.</p>') +
      (L.length > 200 ? '<p class="hint">Đang hiện 200 lần đo gần nhất. Tất cả vẫn được lưu và có trong file sao lưu.</p>' : '') + '</section>';
  }
  function body() {
    var v = sub === 'chart' ? viewChart() : sub === 'list' ? viewList() : viewToday();
    return '<header class="top"><div class="day-title"><span class="lbl">Sức khỏe</span><h1>Huyết áp và nhịp tim</h1></div></header>' +
      '<nav class="subnav c-sub" aria-label="Mục trong tab Huyết áp">' + SUBS.map(function (s) {
        return '<button data-b="sub" data-v="' + s[0] + '"' + (sub === s[0] ? ' aria-current="page"' : '') + '>' + s[1] + '</button>';
      }).join('') + '</nav>' + v +
      '<p class="hint">Phân loại theo khuyến cáo của Hội Tim mạch Việt Nam, chỉ để tham khảo, không thay cho chẩn đoán của bác sĩ.</p>';
  }
  function html() { return '<div class="bp" id="bp-root">' + body() + '</div>'; }

  // ---------- biểu đồ ----------
  function chartData() {
    var from = new Date(); from.setDate(from.getDate() - (range - 1)); var fk = dkey(from);
    return S.list.filter(function (x) { return x.d >= fk; });
  }
  function tOf(x) { var p = x.tm.split(':'); var d = pkey(x.d); d.setHours(+p[0], +p[1]); return d.getTime(); }
  function plot(svgEl, series, refs, H) {
    var W = svgEl.clientWidth || 320; svgEl.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var L = chartData();
    var pts0 = series.map(function (s) { return L.filter(function (x) { return +x[s.f] > 0; }); });
    if (pts0.every(function (a) { return a.length < 2; })) { svgEl.innerHTML = '<text class="c-ct" x="' + W / 2 + '" y="' + H / 2 + '" text-anchor="middle">Đo từ 2 lần trở lên để thấy biểu đồ</text>'; return; }
    var all = [], ts = [];
    series.forEach(function (s, i) { pts0[i].forEach(function (x) { all.push(+x[s.f]); ts.push(tOf(x)); }); });
    refs.forEach(function (r) { all.push(r.v); });
    var lo = Math.floor((Math.min.apply(null, all) - 5) / 10) * 10, hi = Math.ceil((Math.max.apply(null, all) + 5) / 10) * 10;
    var t0 = Math.min.apply(null, ts), t1 = Math.max.apply(null, ts);
    var pl = 36, pr = 12, pt = 12, pb = 26;
    function X(t) { return pl + (W - pl - pr) * ((t - t0) / ((t1 - t0) || 1)); }
    function Y(v) { return pt + (H - pt - pb) * (1 - (v - lo) / ((hi - lo) || 1)); }
    var g = '', step = (hi - lo) > 80 ? 40 : 20;
    for (var v = lo; v <= hi; v += step) g += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="var(--line)"/><text class="c-ct" x="' + (pl - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + v + '</text>';
    refs.forEach(function (r) { g += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(r.v) + '" y2="' + Y(r.v) + '" stroke="var(--out)" stroke-dasharray="6 5" stroke-width="1.5" opacity=".8"/>'; });
    series.forEach(function (s, i) {
      var p = pts0[i].map(function (x) { return [X(tOf(x)), Y(+x[s.f])]; });
      if (p.length > 1) g += '<polyline points="' + p.map(function (q) { return q.join(','); }).join(' ') + '" fill="none" stroke="' + s.c + '" stroke-width="2.5" stroke-linejoin="round"/>';
      g += p.map(function (q) { return '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="3.5" fill="' + s.c + '"/>'; }).join('');
    });
    g += '<text class="c-ct" x="' + pl + '" y="' + (H - 6) + '">' + dShort(dkey(new Date(t0))) + '</text><text class="c-ct" x="' + (W - pr) + '" y="' + (H - 6) + '" text-anchor="end">' + dShort(dkey(new Date(t1))) + '</text>';
    svgEl.innerHTML = g;
  }
  function drawCharts() {
    var a = document.getElementById('b-chart'), b = document.getElementById('b-chart2');
    if (a) plot(a, [{ f: 'sys', c: 'var(--accent)' }, { f: 'dia', c: 'var(--cat-B, #6ea8fe)' }], [{ v: 135 }, { v: 85 }], 230);
    if (b) plot(b, [{ f: 'pulse', c: 'var(--in)' }], [], 170);
  }

  function redraw(keepScroll) {
    if (!root || !document.body.contains(root)) return;
    var y = window.scrollY, keep = {};
    ['b-sys', 'b-dia', 'b-pulse', 'b-date', 'b-time', 'b-note'].forEach(function (id) { var el = document.getElementById(id); if (el) keep[id] = el.value; });
    root.innerHTML = body();
    Object.keys(keep).forEach(function (id) { var el = document.getElementById(id); if (el && keep[id] !== '') el.value = keep[id]; });
    if (sub === 'chart') drawCharts();
    if (keepScroll) window.scrollTo(0, y);
  }
  function changed() { saveLocal(); push(); redraw(true); }

  // ---------- thông báo ----------
  var toastEl = null, toastT = null, undoFn = null;
  function toast(msg, undo) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); bind(toastEl); }
    undoFn = undo || null;
    toastEl.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button class="link-btn" data-b="undo">Hoàn tác</button>' : '');
    toastEl.hidden = false; clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.hidden = true; undoFn = null; }, undo ? 5000 : 2600);
  }
  function hide() { if (toastEl) toastEl.hidden = true; }

  // ---------- sự kiện ----------
  function err(t) { var e = document.getElementById('b-err'); if (!e) return; e.textContent = t || ''; e.hidden = !t; }
  function onClick(e) {
    var t = e.target.closest ? e.target.closest('[data-b]') : null; if (!t) return;
    var a = t.getAttribute('data-b');
    if (a === 'sub') { sub = t.getAttribute('data-v'); redraw(); window.scrollTo(0, 0); }
    else if (a === 'range') { range = +t.getAttribute('data-v') || 30; redraw(true); }
    else if (a === 'del') {
      var id = t.getAttribute('data-id'), i = -1;
      S.list.forEach(function (x, j) { if (x.id === id) i = j; });
      if (i < 0) return;
      var gone = S.list.splice(i, 1)[0]; changed();
      toast('Đã xoá lần đo ' + bpText(gone), function () { S.list.push(gone); sortList(S.list); changed(); });
    } else if (a === 'undo') { if (undoFn) { var f = undoFn; undoFn = null; f(); } toastEl.hidden = true; }
  }
  function onSubmit(e) {
    if (!e.target || e.target.id !== 'b-form') return;
    e.preventDefault();
    function v(id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; }
    var sys = +v('b-sys'), dia = +v('b-dia'), pulse = v('b-pulse') === '' ? '' : +v('b-pulse'), d = v('b-date'), tm = v('b-time');
    if (!(sys >= 60 && sys <= 260)) return err('Tâm thu (số trên) cần từ 60 đến 260.');
    if (!(dia >= 30 && dia <= 160)) return err('Tâm trương (số dưới) cần từ 30 đến 160.');
    if (dia >= sys) return err('Tâm thu (số trên) phải lớn hơn tâm trương (số dưới). Anh xem lại có nhập ngược không.');
    if (pulse !== '' && !(pulse >= 30 && pulse <= 220)) return err('Nhịp tim cần từ 30 đến 220, hoặc để trống.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) d = todayKey();
    if (d > todayKey()) return err('Ngày đo không thể sau hôm nay.');
    if (!/^\d{2}:\d{2}$/.test(tm)) tm = nowTime();
    var it = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), d: d, tm: tm, sys: Math.round(sys), dia: Math.round(dia), pulse: pulse === '' ? '' : Math.round(pulse), note: v('b-note').slice(0, 120) };
    S.list.push(it); sortList(S.list);
    saveLocal(); push();
    root.innerHTML = body(); window.scrollTo(0, 0);
    toast('Đã lưu ' + bpText(it) + (it.pulse ? ', nhịp ' + it.pulse : ''), function () { S.list = S.list.filter(function (x) { return x !== it; }); changed(); });
  }
  function onInput(e) { if (e.target && /^b-/.test(e.target.id || '')) err(''); }
  function bind(el) { el.addEventListener('click', onClick); el.addEventListener('submit', onSubmit); el.addEventListener('input', onInput); }
  var ro = window.ResizeObserver ? new ResizeObserver(function () { if (sub === 'chart') drawCharts(); }) : null;

  function mount(el) {
    root = el; if (!el) return;
    bind(el);
    if (sub === 'chart') drawCharts();
    if (ro) { ro.disconnect(); ro.observe(el); }
  }

  // ---------- giao tiếp với MyLife Hub ----------
  window.MyLifeBP = {
    html: html,
    mount: mount,
    hide: hide,
    openAdd: function () { sub = 'today'; },
    summary: function () {
      var k = todayKey(), L = S.list.filter(function (x) { return x.d === k; }), x = L[L.length - 1];
      return x ? { today: L.length, text: bpText(x), pulse: x.pulse, level: level(x.sys, x.dia).name, tone: level(x.sys, x.dia).tone } : { today: 0 };
    },
    exportData: function () { return JSON.parse(JSON.stringify(S)); },
    hasData: function () { return S.list.length > 0; },
    importData: function (o) { S = clean(o); saveLocal(); if (db) { loaded = true; push(); } },
    wipe: function () { S = blank(); try { localStorage.removeItem(LS); } catch (e) {} if (db && loaded) push(); }
  };
  initDb();
})();
