/* MyLife Hub: tab Calo (gộp từ app "Sổ calo giảm cân").
   Ghi món ăn theo bữa, calo còn lại trong ngày, calo tập luyện, đạm / tinh bột / béo, muối (natri), cân nặng có biểu đồ, hồ sơ và mục tiêu.
   Dữ liệu calo lưu trong trình duyệt (localStorage, khoá "so-calo-giam-can-v1", cùng khoá với app Sổ calo cũ)
   và đi theo file sao lưu của MyLife Hub. Khi chạy trong trang Claude, dữ liệu còn được lưu lên mạng và có nút ước tính calo bằng ảnh / chữ. */
(function () {
  'use strict';

  var LS = 'so-calo-giam-can-v1';
  var MEALS = [['sang', 'Bữa sáng'], ['trua', 'Bữa trưa'], ['toi', 'Bữa tối'], ['vat', 'Ăn vặt']];
  var CATS = [['all', 'Tất cả'], ['mine', 'Món của tôi'], ['nuoc', 'Món nước'], ['com', 'Cơm và món mặn'], ['banh', 'Bánh, ăn sáng'], ['uong', 'Đồ uống'], ['trai', 'Trái cây, ăn vặt']];
  var SUBS = [['today', 'Hôm nay'], ['add', 'Thêm món'], ['weight', 'Cân nặng'], ['profile', 'Hồ sơ']];
  // [tên, khẩu phần, kcal, đạm g, tinh bột g, béo g, natri mg, nhóm]
  var FOODS = [
    ['Phở bò','1 tô vừa',450,25,60,12,1800,'nuoc'],['Phở gà','1 tô vừa',400,25,55,9,1700,'nuoc'],
    ['Bún bò Huế','1 tô vừa',480,25,60,15,2000,'nuoc'],['Hủ tiếu Nam Vang','1 tô vừa',420,20,60,10,1700,'nuoc'],
    ['Hủ tiếu khô','1 tô vừa',450,20,62,13,1600,'nuoc'],['Bún riêu','1 tô vừa',420,18,55,14,1800,'nuoc'],
    ['Mì Quảng','1 tô vừa',520,25,65,17,1500,'nuoc'],['Bánh canh cua','1 tô vừa',450,18,60,14,1800,'nuoc'],
    ['Bún thịt nướng','1 tô',550,25,70,18,1100,'nuoc'],['Bún chả','1 phần',600,28,70,22,1400,'nuoc'],
    ['Bún mắm','1 tô',520,25,55,20,2200,'nuoc'],['Cháo gà','1 tô',300,18,40,7,1000,'nuoc'],
    ['Cháo lòng','1 tô',400,20,40,17,1500,'nuoc'],['Mì gói (ăn cả nước)','1 gói',350,7,47,14,1500,'nuoc'],
    ['Mì xào bò','1 dĩa',600,25,70,24,1500,'nuoc'],
    ['Cơm tấm sườn','1 dĩa',600,28,75,20,1200,'com'],['Cơm tấm sườn bì chả','1 dĩa',750,35,85,28,1600,'com'],
    ['Cơm gà xối mỡ','1 dĩa',700,32,80,26,1200,'com'],['Cơm chiên dương châu','1 dĩa',650,18,85,25,1300,'com'],
    ['Cơm văn phòng (cơm, 1 món mặn, rau)','1 phần',650,28,85,20,1300,'com'],['Cơm trắng','1 chén',200,4,45,0.4,2,'com'],
    ['Cơm gạo lứt','1 chén',170,4,36,1.4,5,'com'],['Thịt kho trứng','1 phần',350,20,5,27,900,'com'],
    ['Cá kho tộ','1 phần',250,22,6,14,1000,'com'],['Sườn ram mặn','1 phần',350,20,10,25,800,'com'],
    ['Gà kho gừng','1 phần',280,25,6,17,800,'com'],['Canh chua cá','1 chén',120,12,10,4,700,'com'],
    ['Canh rau','1 chén',40,2,6,1,400,'com'],['Rau muống xào tỏi','1 dĩa nhỏ',120,4,8,8,500,'com'],
    ['Rau luộc','1 dĩa',40,3,7,0.3,30,'com'],['Đậu hũ sốt cà','1 phần',200,12,10,12,500,'com'],
    ['Ức gà luộc','100 g',165,31,0,4,75,'com'],['Cá hấp hoặc luộc','100 g',120,22,0,3,80,'com'],
    ['Thịt heo luộc','100 g',240,26,0,15,60,'com'],['Trứng luộc','1 quả',75,6,0.5,5,60,'com'],
    ['Trứng chiên','1 quả',110,6,0.5,9,150,'com'],['Gỏi gà bắp cải','1 dĩa',250,22,12,12,700,'com'],
    ['Bánh mì thịt','1 ổ',450,18,50,18,1000,'banh'],['Bánh mì ốp la','1 ổ',400,15,48,15,700,'banh'],
    ['Bánh mì không','1 ổ',230,8,46,2,450,'banh'],['Xôi mặn','1 gói',500,15,70,17,900,'banh'],
    ['Xôi đậu xanh','1 gói',380,9,75,5,200,'banh'],['Bánh cuốn','1 dĩa',350,14,50,10,800,'banh'],
    ['Bánh xèo','1 cái',350,10,30,21,500,'banh'],['Gỏi cuốn','1 cuốn',80,5,12,1.5,200,'banh'],
    ['Chả giò','1 cuốn',110,4,8,7,200,'banh'],['Bánh bao nhân thịt','1 cái',300,11,40,10,500,'banh'],
    ['Bột chiên','1 dĩa',450,10,50,22,800,'banh'],['Bánh bèo','1 dĩa',250,6,45,5,500,'banh'],
    ['Yến mạch nấu sữa','1 chén',250,10,38,6,120,'banh'],
    ['Cà phê sữa đá','1 ly',150,3,24,4,50,'uong'],['Bạc xỉu','1 ly',200,5,30,6,80,'uong'],
    ['Cà phê đen đá có đường','1 ly',60,0,15,0,5,'uong'],['Cà phê đen không đường','1 ly',5,0,1,0,5,'uong'],
    ['Trà sữa trân châu (đủ đường)','1 ly size M',400,4,70,12,100,'uong'],['Trà sữa (50% đường)','1 ly size M',300,4,50,10,100,'uong'],
    ['Trà đá, nước lọc','1 ly',0,0,0,0,0,'uong'],['Nước mía','1 ly',180,0,45,0,20,'uong'],
    ['Sinh tố bơ','1 ly',350,4,45,18,60,'uong'],['Nước cam vắt','1 ly',110,2,26,0,2,'uong'],
    ['Sữa tươi có đường','1 hộp 180 ml',130,6,17,6,90,'uong'],['Sữa tươi không đường','1 hộp 180 ml',110,6,9,6,90,'uong'],
    ['Sữa đậu nành','1 ly',120,7,14,4,60,'uong'],['Bia','1 lon 330 ml',145,1,12,0,15,'uong'],
    ['Nước ngọt có ga','1 lon',140,0,35,0,40,'uong'],['Trà đào, trà trái cây','1 ly',180,0,45,0,20,'uong'],
    ['Chuối','1 trái',100,1,25,0.3,1,'trai'],['Táo','1 trái',80,0.4,21,0.3,1,'trai'],
    ['Cam','1 trái',60,1,15,0.2,0,'trai'],['Ổi','1 trái',70,3,14,1,2,'trai'],
    ['Dưa hấu','1 chén',45,1,11,0.2,1,'trai'],['Xoài','nửa trái',100,1,25,0.6,2,'trai'],
    ['Đu đủ','1 chén',60,1,15,0.4,10,'trai'],['Thanh long','nửa trái',60,1,13,0.4,0,'trai'],
    ['Sữa chua','1 hũ',100,4,15,3,50,'trai'],['Đậu phộng rang','1 nắm 30 g',170,7,5,14,100,'trai'],
    ['Bánh tráng trộn','1 bịch',300,6,45,11,900,'trai'],['Chè (đậu, thạch, nước cốt dừa)','1 ly',300,5,60,5,50,'trai'],
    ['Bánh quy','2 cái',100,1,14,4,80,'trai'],['Hạt điều','1 nắm 30 g',165,5,9,13,5,'trai']
  ].map(function (a, i) { return { id: 'f' + i, name: a[0], por: a[1], kcal: a[2], p: a[3], c: a[4], f: a[5], na: a[6], cat: a[7] }; });

  // ---------- tiện ích ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return Math.round(+n || 0).toLocaleString('vi-VN'); }
  function f1(n) { return (Math.round((+n || 0) * 10) / 10).toLocaleString('vi-VN'); }
  function z(n) { return (n < 10 ? '0' : '') + n; }
  function dkey(d) { return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
  function pkey(k) { var p = k.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function todayKey() { return dkey(new Date()); }
  function norm(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase(); }
  function mealName(m) { for (var i = 0; i < MEALS.length; i++) if (MEALS[i][0] === m) return MEALS[i][1]; return ''; }
  function use(n) {
    try { return window.claude && window.claude.use ? Promise.resolve(window.claude.use(n)).catch(function () { return null; }) : Promise.resolve(null); }
    catch (e) { return Promise.resolve(null); }
  }

  // ---------- dữ liệu ----------
  function blank() { return { profile: { h: 170, w: 72, age: 40, sex: 'nam', act: 1.375, goal: '', pace: 300, manual: '', saved: false }, days: {}, weights: [], custom: [] }; }
  function clean(o) {
    var b = blank();
    if (!o || typeof o !== 'object') return b;
    b.profile = Object.assign(b.profile, o.profile && typeof o.profile === 'object' ? o.profile : {});
    if (o.days && typeof o.days === 'object') Object.keys(o.days).forEach(function (k) {
      var d = o.days[k];
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && d && Array.isArray(d.items)) b.days[k] = { items: d.items.filter(function (x) { return x && typeof x.name === 'string'; }), ex: +d.ex || 0 };
    });
    if (Array.isArray(o.weights)) b.weights = o.weights.filter(function (x) { return x && /^\d{4}-\d{2}-\d{2}$/.test(x.d) && +x.kg > 0; }).sort(function (a, c) { return a.d < c.d ? -1 : 1; });
    if (Array.isArray(o.custom)) b.custom = o.custom.filter(function (x) { return x && typeof x.name === 'string'; });
    return b;
  }
  var S = blank();
  try { var raw = localStorage.getItem(LS); if (raw) S = clean(JSON.parse(raw)); } catch (e) {}
  function saveLocal() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} }
  function day(k) { return S.days[k] || { items: [], ex: 0 }; }
  function dayW(k) { return S.days[k] || (S.days[k] = { items: [], ex: 0 }); }

  function calc() {
    var p = S.profile, w = +p.w || 70, h = +p.h || 165, a = +p.age || 35;
    var bmr = 10 * w + 6.25 * h - 5 * a + (p.sex === 'nu' ? -161 : 5);
    var tdee = bmr * (+p.act || 1.2);
    var floor = p.sex === 'nu' ? 1200 : 1500;
    var goal = +p.goal, done = goal > 0 && goal >= w;
    var def = done ? 0 : (+p.pace || 300);
    var auto = Math.max(Math.round((tdee - def) / 10) * 10, floor);
    var target = +p.manual > 0 ? Math.round(+p.manual) : auto;
    return { bmr: bmr, tdee: tdee, floor: floor, auto: auto, target: target, done: done, realDef: tdee - target, bmi: w / Math.pow(h / 100, 2), w: w };
  }
  function totals(k) {
    var t = { kcal: 0, p: 0, c: 0, f: 0, na: 0 };
    day(k).items.forEach(function (it) { for (var x in t) t[x] += +it[x] || 0; });
    return t;
  }

  // ---------- lưu lên mạng (chỉ khi chạy trong trang Claude) ----------
  var db = null, uid = null, loaded = {}, timers = {}, busy = {}, again = {}, syncText = 'Dữ liệu calo đang lưu trên máy này và đi theo file sao lưu của app.';
  function path(n) { return 'data/users/' + uid + '/' + n; }
  function setSync(t) { syncText = t; var el = document.getElementById('c-sync'); if (el) el.textContent = t; }
  function withTime(p, ms) { return Promise.race([p, new Promise(function (_, j) { setTimeout(function () { j(new Error('timeout')); }, ms); })]); }
  function docData(n) {
    if (n === 'profile') return { profile: S.profile, custom: S.custom };
    if (n === 'weights') return { list: S.weights };
    var d = day(n.slice(2)); return { items: d.items, ex: +d.ex || 0 };
  }
  function push(n) { if (!db || !loaded[n]) return; clearTimeout(timers[n]); timers[n] = setTimeout(function () { write(n); }, 500); }
  function write(n) {
    if (busy[n]) { again[n] = 1; return; }
    busy[n] = 1;
    db.doc(path(n)).set(docData(n)).then(function () { setSync('Đã lưu. Mở trên điện thoại hay máy tính khác vẫn thấy dữ liệu calo.'); },
      function () { setSync('Chưa lưu lên mạng được lúc này. Dữ liệu vẫn còn trên máy này.'); })
      .then(function () { busy[n] = 0; if (again[n]) { again[n] = 0; write(n); } });
  }
  function readDoc(n, apply, hasLocal) {
    return withTime(db.doc(path(n)).get(), 10000).then(function (s) {
      if (s.exists) { apply(s.data()); loaded[n] = 1; }
      else if (!(s.metadata && s.metadata.fromCache)) { loaded[n] = 1; if (hasLocal) push(n); }
    });
  }
  function loadDay(k) {
    var n = 'd-' + k;
    if (!db || loaded[n]) return Promise.resolve();
    var d0 = day(k);
    return readDoc(n, function (v) { S.days[k] = { items: Array.isArray(v.items) ? v.items.slice() : [], ex: +v.ex || 0 }; }, d0.items.length > 0 || +d0.ex > 0)
      .then(function () { saveLocal(); if (k === cur) redraw(); }, function () {});
  }
  function initDb() {
    Promise.all([use('db'), use('user')]).then(function (r) {
      if (!r[0] || !r[1]) return;
      return Promise.resolve(r[1].id()).then(function (id) {
        if (!id) return;
        db = r[0]; uid = id; setSync('Đang tải dữ liệu calo…');
        return Promise.all([
          readDoc('profile', function (v) { if (v.profile) S.profile = Object.assign({}, S.profile, v.profile); if (Array.isArray(v.custom)) S.custom = v.custom.slice(); }, S.profile.saved || S.custom.length > 0),
          readDoc('weights', function (v) { if (Array.isArray(v.list)) S.weights = v.list.slice(); }, S.weights.length > 0)
        ]).then(function () {
          saveLocal();
          var keys = [cur].concat(Object.keys(S.days).filter(function (k) { return k !== cur; }));
          return keys.reduce(function (p, k) { return p.then(function () { return loadDay(k); }); }, Promise.resolve());
        }).then(function () { setSync('Đã lưu. Mở trên điện thoại hay máy tính khác vẫn thấy dữ liệu calo.'); redraw(); });
      });
    }).catch(function () { setSync('Chưa kết nối được để lưu lên mạng. Dữ liệu calo vẫn được lưu trên máy này.'); });
  }

  // ---------- trạng thái màn hình ----------
  function guessMeal() { var h = new Date().getHours(); return h < 10 ? 'sang' : h < 14 ? 'trua' : h < 17 ? 'vat' : 'toi'; }
  var cur = todayKey(), meal = guessMeal(), cat = 'all', sub = 'today', query = '', root = null, recentList = [];
  var sample = null, sampleReady = false, photoReady = false;

  function dayLabel(k) {
    var y = new Date(); y.setDate(y.getDate() - 1);
    if (k === todayKey()) return 'Hôm nay';
    if (k === dkey(y)) return 'Hôm qua';
    var s = pkey(k).toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function qtyText(it) { var q = +it.q || 1; return (q === 1 ? '' : q.toLocaleString('vi-VN') + ' × ') + (it.por || '1 phần'); }
  function bar(lbl, v, tg, col, unit) {
    return '<div class="c-mac"><div class="c-l"><b>' + lbl + '</b><span class="num">' + fmt(v) + ' / ' + fmt(tg) + ' ' + unit + '</span></div>' +
      '<div class="bar"><span style="width:' + Math.min(100, tg ? v / tg * 100 : 0) + '%;background:' + col + '"></span></div></div>';
  }

  // ---------- Hôm nay ----------
  function viewToday() {
    var c = calc(), d = day(cur), t = totals(cur), ex = +d.ex || 0, budget = c.target + ex, left = budget - t.kcal;
    var meals = MEALS.map(function (m) {
      var its = d.items.map(function (it, i) { return [it, i]; }).filter(function (x) { return x[0].meal === m[0]; });
      var sum = its.reduce(function (s, x) { return s + (+x[0].kcal || 0); }, 0);
      return '<section class="card"><h2>' + m[1] + '<span class="num muted">' + fmt(sum) + ' kcal</span></h2>' +
        (its.length ? its.map(function (x) {
          return '<div class="c-row"><div class="c-nm"><b>' + esc(x[0].name) + '</b><span>' + esc(qtyText(x[0])) + '</span></div>' +
            '<span class="c-kc num">' + fmt(x[0].kcal) + '</span><button class="c-x" data-c="del" data-i="' + x[1] + '" aria-label="Xoá ' + esc(x[0].name) + '">×</button></div>';
        }).join('') : '<p class="lead">Chưa ghi món nào.</p>') +
        '<button class="c-addbtn" data-c="addmeal" data-m="' + m[0] + '">+ Thêm vào ' + m[1].toLowerCase() + '</button></section>';
    }).join('');
    var pT = Math.round(c.w * 1.2), fT = Math.round(c.target * 0.28 / 9), cT = Math.max(0, Math.round((c.target - pT * 4 - fT * 9) / 4)), naT = 2000;
    return '<div class="c-date"><button class="icon-btn" data-c="prev" aria-label="Ngày trước">‹</button>' +
        '<button class="c-dl" data-c="today">' + esc(dayLabel(cur)) + '</button>' +
        '<button class="icon-btn" data-c="next" aria-label="Ngày sau"' + (cur >= todayKey() ? ' disabled' : '') + '>›</button></div>' +
      '<section class="hero" aria-label="Calo trong ngày">' +
        '<div><div class="lbl">' + (left >= 0 ? 'kcal còn lại' : 'kcal vượt mục tiêu') + '</div><div class="big num">' + fmt(Math.abs(left)) + '</div></div>' +
        '<div class="c-meter' + (left < 0 ? ' over' : '') + '"><i style="width:' + Math.min(100, budget > 0 ? t.kcal / budget * 100 : 0) + '%"></i></div>' +
        '<div class="pair"><div><div class="lbl">Mục tiêu' + (ex ? ' + tập' : '') + '</div><b class="num">' + fmt(budget) + '</b></div>' +
        '<div><div class="lbl">Đã ăn</div><b class="num">' + fmt(t.kcal) + '</b></div></div>' +
        (left < 0 ? '<p class="lead">Không sao, ngày mai mình tiếp tục.</p>' : '') +
      '</section>' +
      meals +
      '<section class="card"><h2>Calo tập luyện</h2>' +
        '<label class="field">Số calo đã đốt khi tập trong ngày (kcal)<input id="c-ex" type="number" inputmode="numeric" min="0" max="3000" placeholder="0" value="' + (ex || '') + '"></label>' +
        '<p class="hint">Lấy số calo hoạt động trên đồng hồ hoặc ước lượng. Số này được cộng vào hạn mức của ngày. Đồng hồ thường tính dư, nên ghi khoảng một nửa đến hai phần ba là vừa.</p></section>' +
      '<section class="card"><h2>Đạm, tinh bột, béo</h2>' +
        bar('Đạm', t.p, pT, 'var(--cat-G)', 'g') + bar('Tinh bột', t.c, cT, 'var(--cat-C)', 'g') + bar('Béo', t.f, fT, 'var(--accent-2)', 'g') +
        '<p class="hint">Mức gợi ý: đạm khoảng 1,2 g cho mỗi kg cân nặng để giữ cơ khi giảm cân, béo khoảng 28% calo, phần còn lại là tinh bột.</p></section>' +
      '<section class="card"><h2>Muối (natri)</h2>' + bar('Natri ước tính', t.na, naT, t.na > naT ? 'var(--out)' : 'var(--cat-G)', 'mg') +
        (t.na > naT ? '<p class="note">Natri trong ngày đã vượt mốc 2.000 mg. Bữa sau có thể chọn món ít nước lèo, ít nước chấm và nhiều rau.</p>' : '') +
        '<p class="hint">Natri được ước tính theo món ăn ngoài hàng; nước lèo, nước chấm và đồ kho chứa nhiều muối nhất. Mốc 2.000 mg natri (khoảng 5 g muối) mỗi ngày là khuyến nghị chung của WHO cho người lớn. Người có huyết áp cao nên hỏi bác sĩ mức phù hợp cho mình.</p></section>' +
      '<p class="hint center" id="c-sync">' + esc(syncText) + '</p>';
  }

  // ---------- Thêm món ----------
  function allFoods() { return S.custom.map(function (x) { return Object.assign({}, x, { cat: 'mine' }); }).concat(FOODS); }
  function foodRow(f, attr) {
    return '<button class="c-food" ' + attr + '><span class="c-nm"><b>' + esc(f.name) + '</b><span>' + esc(f.por) + (f.cat === 'mine' ? ' · món của tôi' : '') + '</span></span>' +
      '<span class="c-kc num">' + fmt(f.kcal) + ' kcal</span><span class="c-plus" aria-hidden="true">+</span></button>';
  }
  function recents() {
    var seen = {}, out = [], its = [];
    Object.keys(S.days).forEach(function (k) { its = its.concat(S.days[k].items || []); });
    its.sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    for (var i = 0; i < its.length && out.length < 6; i++) { var k = its[i].name + '|' + its[i].por; if (seen[k]) continue; seen[k] = 1; out.push(its[i]); }
    return out;
  }
  function foodsHTML() {
    var q = norm(query.trim()), list = allFoods();
    if (cat !== 'all') list = list.filter(function (f) { return f.cat === cat; });
    if (q) list = list.filter(function (f) { return norm(f.name).indexOf(q) >= 0; });
    recentList = (!q && cat === 'all') ? recents() : [];
    var rec = recentList.length ? '<h3 class="c-h3">Ăn gần đây</h3>' + recentList.map(function (it, i) {
      return foodRow({ name: it.name, por: qtyText(it), kcal: it.kcal }, 'data-c="recent" data-i="' + i + '"');
    }).join('') + '<h3 class="c-h3">Tất cả món</h3>' : '';
    return rec + (list.length ? list.map(function (f) { return foodRow(f, 'data-c="food" data-id="' + esc(f.id) + '"'); }).join('')
      : '<p class="lead">Không thấy món này. Anh có thể tạo món ở cuối trang' + (sampleReady ? ' hoặc bấm “Tả bằng chữ” để ước tính' : '') + '.</p>');
  }
  function viewAdd() {
    return '<p class="lead">Vào ' + mealName(meal).toLowerCase() + ', ' + esc(dayLabel(cur).toLowerCase()) + '</p>' +
      '<div class="chips" role="group" aria-label="Bữa">' + MEALS.map(function (m) { return '<button class="chip" data-c="meal" data-m="' + m[0] + '" aria-pressed="' + (m[0] === meal) + '">' + m[1] + '</button>'; }).join('') + '</div>' +
      (sampleReady ? '<div class="c-ai' + (photoReady ? '' : ' one') + '">' +
        (photoReady ? '<label class="btn with-icon c-file">Chụp ảnh bữa ăn<input type="file" id="c-photo" accept="image/*" capture="environment" class="sr"></label>' : '') +
        '<button class="btn ghost" data-c="aitext">Tả bằng chữ</button></div>' : '') +
      '<label class="search"><span class="sr">Tìm món</span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>' +
        '<input id="c-q" type="search" placeholder="Tìm món: phở, cơm tấm, trà sữa" autocomplete="off" value="' + esc(query) + '"></label>' +
      '<div class="chips scroll" role="group" aria-label="Nhóm món">' + CATS.map(function (k) { return '<button class="chip" data-c="cat" data-k="' + k[0] + '" aria-pressed="' + (k[0] === cat) + '">' + k[1] + '</button>'; }).join('') + '</div>' +
      '<section class="card c-list" id="c-foods">' + foodsHTML() + '</section>' +
      '<section class="card"><h2>Tạo món của tôi</h2>' +
        '<form id="c-cform" class="form">' +
          '<label class="field">Tên món<input id="c-cname" required maxlength="60" placeholder="Ví dụ: Cơm nhà trưa"></label>' +
          '<div class="row2"><label class="field">Khẩu phần<input id="c-cpor" maxlength="40" placeholder="1 phần"></label>' +
          '<label class="field">Calo (kcal)<input id="c-ckcal" type="number" inputmode="numeric" min="0" required></label></div>' +
          '<div class="c-row3"><label class="field">Đạm (g)<input id="c-cp" type="number" inputmode="decimal" min="0" step="0.1"></label>' +
          '<label class="field">Tinh bột (g)<input id="c-cc" type="number" inputmode="decimal" min="0" step="0.1"></label>' +
          '<label class="field">Béo (g)<input id="c-cf" type="number" inputmode="decimal" min="0" step="0.1"></label></div>' +
          '<label class="field">Natri (mg), nếu biết<input id="c-cna" type="number" inputmode="numeric" min="0"></label>' +
          '<button class="btn" type="submit">Lưu món này</button></form>' +
        '<p class="hint">Calo trên nhãn sản phẩm là cách chính xác nhất. Các con số trong danh sách có sẵn là ước tính cho khẩu phần thường gặp.</p></section>';
  }
  function addItem(base, q) {
    var it = { name: base.name, por: base.por, q: q, meal: meal, t: Date.now(), kcal: Math.round(base.kcal * q), p: +((base.p || 0) * q).toFixed(1), c: +((base.c || 0) * q).toFixed(1), f: +((base.f || 0) * q).toFixed(1), na: Math.round((base.na || 0) * q) };
    var k = cur;
    dayW(k).items.push(it); changed('d-' + k);
    toast('Đã thêm ' + base.name, function () { var a = dayW(k).items, i = a.indexOf(it); if (i >= 0) { a.splice(i, 1); changed('d-' + k); } });
  }

  // ---------- Cân nặng ----------
  function viewWeight() {
    var L = S.weights, c = calc(), last = L[L.length - 1], first = L[0], goal = +S.profile.goal;
    var s = last ? 'BMI ' + f1(c.bmi) : 'Chưa có lần cân nào.';
    if (last && first && L.length > 1) { var d = last.kg - first.kg; s += ' · ' + (d <= 0 ? 'Giảm' : 'Tăng') + ' ' + f1(Math.abs(d)) + ' kg từ ' + pkey(first.d).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }); }
    if (last && goal > 0) s += last.kg > goal ? ' · còn ' + f1(last.kg - goal) + ' kg tới mục tiêu ' + f1(goal) + ' kg' : ' · đã tới mục tiêu';
    return '<section class="hero" aria-label="Cân nặng"><div><div class="lbl">Cân nặng gần nhất</div><div class="big num">' + (last ? f1(last.kg) + ' kg' : '--') + '</div></div>' +
        '<p class="lead">' + esc(s) + '</p></section>' +
      '<section class="card"><h2>Ghi cân nặng</h2><form id="c-wform" class="form">' +
        '<div class="row2"><label class="field">Cân nặng (kg)<input id="c-wkg" type="number" inputmode="decimal" step="0.1" min="30" max="250" required></label>' +
        '<label class="field">Ngày<input id="c-wdate" type="date" required value="' + todayKey() + '" max="' + todayKey() + '"></label></div>' +
        '<button class="btn" type="submit">Lưu cân nặng</button></form>' +
        '<p class="hint">Cân vào buổi sáng, sau khi đi vệ sinh và trước khi ăn, để số liệu ổn định. Cân nặng dao động 0,5 đến 1 kg giữa các ngày là bình thường.</p></section>' +
      '<section class="card"><h2>Biểu đồ</h2><svg id="c-chart" class="c-chart" role="img" aria-label="Biểu đồ cân nặng theo ngày"></svg></section>' +
      '<section class="card"><h2>Các lần cân</h2>' + (L.length ? L.slice().reverse().slice(0, 30).map(function (x) {
        return '<div class="c-row"><div class="c-nm"><b class="num">' + f1(x.kg) + ' kg</b><span>' + esc(pkey(x.d).toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })) + '</span></div>' +
          '<button class="c-x" data-c="wdel" data-d="' + esc(x.d) + '" aria-label="Xoá lần cân ngày ' + esc(x.d) + '">×</button></div>';
      }).join('') : '<p class="lead">Ghi lần cân đầu tiên ở trên.</p>') + '</section>';
  }
  function drawChart() {
    var svgEl = document.getElementById('c-chart'); if (!svgEl) return;
    var W = svgEl.clientWidth || 320, H = 220, L = S.weights;
    svgEl.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    if (L.length < 2) { svgEl.innerHTML = '<text class="c-ct" x="' + W / 2 + '" y="' + H / 2 + '" text-anchor="middle">Cân từ 2 lần trở lên để thấy biểu đồ</text>'; return; }
    var goal = +S.profile.goal, t0 = pkey(L[0].d).getTime(), t1 = pkey(L[L.length - 1].d).getTime();
    var ks = L.map(function (x) { return +x.kg; }); if (goal > 0) ks.push(goal);
    var lo = Math.floor(Math.min.apply(null, ks) - 1), hi = Math.ceil(Math.max.apply(null, ks) + 1);
    var pl = 40, pr = 14, pt = 14, pb = 30;
    function X(t) { return pl + (W - pl - pr) * ((t - t0) / ((t1 - t0) || 1)); }
    function Y(v) { return pt + (H - pt - pb) * (1 - (v - lo) / ((hi - lo) || 1)); }
    var g = '';
    [lo, Math.round((lo + hi) / 2), hi].forEach(function (v) {
      g += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="var(--line)"/><text class="c-ct" x="' + (pl - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + v + '</text>';
    });
    if (goal > 0) g += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(goal) + '" y2="' + Y(goal) + '" stroke="var(--cat-G)" stroke-dasharray="6 5" stroke-width="2"/>' +
      '<text class="c-ct" x="' + (W - pr) + '" y="' + (Y(goal) - 6) + '" text-anchor="end" style="fill:var(--cat-G)">Mục tiêu ' + f1(goal) + '</text>';
    var pts = L.map(function (x) { return [X(pkey(x.d).getTime()), Y(+x.kg)]; });
    g += '<polyline points="' + pts.map(function (p) { return p.join(','); }).join(' ') + '" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>';
    g += pts.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4" fill="var(--accent)"/>'; }).join('');
    function dl(k) { return pkey(k).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }); }
    g += '<text class="c-ct" x="' + pl + '" y="' + (H - 8) + '">' + dl(L[0].d) + '</text><text class="c-ct" x="' + (W - pr) + '" y="' + (H - 8) + '" text-anchor="end">' + dl(L[L.length - 1].d) + '</text>';
    svgEl.innerHTML = g;
  }

  // ---------- Hồ sơ ----------
  function sel(v, list) { return list.map(function (o) { return '<option value="' + o[0] + '"' + (String(v) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join(''); }
  function viewProfile() {
    var p = S.profile;
    return '<p class="lead">App tính calo mỗi ngày từ chiều cao, cân nặng, tuổi và mức vận động. Anh kiểm tra lại các số bên dưới rồi bấm Lưu.</p>' +
      '<form id="c-pform" class="card form">' +
        '<div class="row2"><label class="field">Chiều cao (cm)<input id="c-ph" type="number" inputmode="numeric" min="120" max="220" required value="' + esc(p.h) + '"></label>' +
        '<label class="field">Cân nặng (kg)<input id="c-pw" type="number" inputmode="decimal" step="0.1" min="30" max="250" required value="' + esc(p.w) + '"></label>' +
        '<label class="field">Tuổi<input id="c-pa" type="number" inputmode="numeric" min="15" max="100" required value="' + esc(p.age) + '"></label>' +
        '<label class="field">Giới tính<select id="c-ps">' + sel(p.sex, [['nam', 'Nam'], ['nu', 'Nữ']]) + '</select></label></div>' +
        '<label class="field">Mức vận động trong tuần<select id="c-pact">' + sel(String(p.act), [['1.2', 'Ít vận động (ngồi văn phòng, không tập)'], ['1.375', 'Nhẹ (tập 1 đến 3 buổi mỗi tuần)'], ['1.55', 'Vừa (tập 3 đến 5 buổi mỗi tuần)'], ['1.725', 'Nhiều (tập gần như mỗi ngày)']]) + '</select></label>' +
        '<div class="row2"><label class="field">Cân nặng mục tiêu (kg)<input id="c-pg" type="number" inputmode="decimal" step="0.1" min="30" max="250" placeholder="Ví dụ: 66" value="' + esc(p.goal) + '"></label>' +
        '<label class="field">Tốc độ giảm<select id="c-pp">' + sel(String(p.pace || 300), [['300', 'Chậm, dễ giữ (bớt 300 kcal)'], ['500', 'Vừa (bớt 500 kcal)']]) + '</select></label></div>' +
        '<label class="field">Tự đặt mục tiêu calo (không bắt buộc)<input id="c-pm" type="number" inputmode="numeric" min="0" max="5000" placeholder="Để trống để app tự tính" value="' + esc(p.manual) + '"></label>' +
        '<div class="c-res" id="c-pres">' + resHTML() + '</div>' +
        '<button class="btn" type="submit">Lưu hồ sơ</button>' +
        '<p class="hint">Công thức dùng: Mifflin-St Jeor cho năng lượng cơ thể tự đốt khi nghỉ, nhân với mức vận động. Mục tiêu không bao giờ thấp hơn 1.500 kcal với nam và 1.200 kcal với nữ. Đây là con số tham khảo, không thay cho lời khuyên của bác sĩ.</p>' +
      '</form>';
  }
  function val(id) { var el = document.getElementById(id); return el ? el.value : ''; }
  function readProfileForm() {
    return { h: +val('c-ph') || S.profile.h, w: +val('c-pw') || S.profile.w, age: +val('c-pa') || S.profile.age, sex: val('c-ps') || S.profile.sex,
      act: +val('c-pact') || S.profile.act, goal: val('c-pg') ? +val('c-pg') : '', pace: +val('c-pp') || 300, manual: val('c-pm') ? +val('c-pm') : '' };
  }
  function resHTML() {
    var keep = S.profile;
    if (document.getElementById('c-ph')) S.profile = Object.assign({}, keep, readProfileForm());
    var c = calc(), manual = +S.profile.manual; S.profile = keep;
    var perWeek = Math.max(0, c.realDef) * 7 / 7700;
    var h = '<p>Năng lượng cơ thể tự đốt khi nghỉ: <b class="num">' + fmt(c.bmr) + ' kcal</b></p>' +
      '<p>Năng lượng tiêu hao mỗi ngày (có vận động): <b class="num">' + fmt(c.tdee) + ' kcal</b></p>' +
      '<p class="c-big">Mục tiêu ăn mỗi ngày: <b class="num">' + fmt(c.target) + ' kcal</b></p>' +
      '<p>BMI hiện tại: <b class="num">' + f1(c.bmi) + '</b> · Dự kiến giảm khoảng <b class="num">' + f1(perWeek) + ' kg mỗi tuần</b></p>';
    if (c.done) h += '<p class="note">Cân nặng đã bằng hoặc thấp hơn mục tiêu, nên app đặt mức calo để giữ cân.</p>';
    if (manual > 0 && c.target < c.floor) h += '<p class="note">Mức calo tự đặt thấp hơn ' + fmt(c.floor) + ' kcal. Ăn quá ít dễ mệt, mất cơ và khó giữ lâu dài.</p>';
    if (perWeek > 1) h += '<p class="note">Mức giảm trên 1 kg mỗi tuần là khá nhanh. Mức an toàn thường khoảng 0,5 kg mỗi tuần.</p>';
    return h;
  }

  // ---------- khung chung ----------
  function body() {
    var v = sub === 'add' ? viewAdd() : sub === 'weight' ? viewWeight() : sub === 'profile' ? viewProfile() : viewToday();
    return '<header class="top"><div class="day-title"><span class="lbl">Sổ calo</span><h1>' + (sub === 'add' ? 'Thêm món' : sub === 'weight' ? 'Cân nặng' : sub === 'profile' ? 'Hồ sơ và mục tiêu' : 'Calo trong ngày') + '</h1></div></header>' +
      '<nav class="subnav c-sub" aria-label="Mục trong tab Calo">' + SUBS.map(function (s) {
        return '<button data-c="sub" data-v="' + s[0] + '"' + (sub === s[0] ? ' aria-current="page"' : '') + '>' + s[1] + '</button>';
      }).join('') + '</nav>' + v;
  }
  function html() { return '<div class="calo" id="calo-root">' + body() + '</div>'; }
  function redraw(keepScroll) {
    if (!root || !document.body.contains(root)) return;
    var y = window.scrollY;
    root.innerHTML = body();
    if (sub === 'weight') drawChart();
    if (keepScroll) window.scrollTo(0, y);
  }
  function show(v) { sub = v; redraw(); window.scrollTo(0, 0); }
  function changed(n) { saveLocal(); push(n); redraw(true); }

  // ---------- bảng nhỏ (sheet) và thông báo ----------
  var ov = null, toastEl = null, toastT = null, undoFn = null;
  function openSheet(inner) {
    if (!ov) { ov = document.createElement('div'); ov.id = 'c-ov'; document.body.appendChild(ov); bindAll(ov); ovBound = true; }
    ov.innerHTML = '<div class="scrim" data-c="close"></div><div class="sheet c-sheet" role="dialog" aria-modal="true">' + inner + '</div>';
    ov.hidden = false; document.body.classList.add('modal-open');
  }
  function closeSheet() { if (ov) { ov.innerHTML = ''; ov.hidden = true; } document.body.classList.remove('modal-open'); }
  function toast(msg, undo) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); bindAll(toastEl); }
    undoFn = undo || null;
    toastEl.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button class="link-btn" data-c="undo">Hoàn tác</button>' : '');
    toastEl.hidden = false; clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.hidden = true; undoFn = null; }, undo ? 5000 : 2600);
  }
  function hide() { closeSheet(); if (toastEl) toastEl.hidden = true; }

  function portionSheet(f) {
    var q = 1;
    function detail() { return 'Đạm ' + f1(f.p * q) + ' g · Tinh bột ' + f1(f.c * q) + ' g · Béo ' + f1(f.f * q) + ' g · Natri ' + fmt((f.na || 0) * q) + ' mg'; }
    function draw() {
      openSheet('<div class="c-ph"><div><h2>' + esc(f.name) + '</h2><p>' + esc(f.por) + ' · ' + fmt(f.kcal) + ' kcal</p></div><button class="icon-btn" data-c="close" aria-label="Đóng">×</button></div>' +
        '<p><b>Ăn bao nhiêu phần?</b></p>' +
        '<div class="seg seg4 c-qty">' + [0.5, 1, 1.5, 2].map(function (v) { return '<button data-c="q" data-v="' + v + '" aria-pressed="' + (v === q) + '">' + v.toLocaleString('vi-VN') + '</button>'; }).join('') + '</div>' +
        '<label class="field">Hoặc nhập số phần<input id="c-qin" type="number" inputmode="decimal" step="0.1" min="0.1" max="10" value="' + q + '"></label>' +
        '<div class="c-res"><p class="c-big"><b class="num" id="c-qk">' + fmt(f.kcal * q) + ' kcal</b></p><p id="c-qd">' + detail() + '</p></div>' +
        '<div class="sheet-btns"><button class="btn" data-c="qadd">Thêm vào ' + mealName(meal).toLowerCase() + '</button></div>');
    }
    sheetCtx = {
      setQ: function (v) { q = v; draw(); },
      typeQ: function (v) {
        if (!(v > 0)) return; q = v;
        document.getElementById('c-qk').textContent = fmt(f.kcal * q) + ' kcal';
        document.getElementById('c-qd').textContent = detail();
        Array.prototype.forEach.call(ov.querySelectorAll('[data-c="q"]'), function (b) { b.setAttribute('aria-pressed', +b.getAttribute('data-v') === q); });
      },
      add: function () { if (!(q > 0)) return; closeSheet(); addItem(f, q); }
    };
    draw();
  }
  var sheetCtx = null;

  // ---------- Hỏi Claude ước tính (chỉ có khi mở trong trang Claude) ----------
  use('sample').then(function (s) {
    if (!s) return;
    sample = s; sampleReady = true;
    Promise.resolve(s.limits ? s.limits() : null).then(function (l) { photoReady = !!(l && l.images); }, function () {}).then(function () { if (sub === 'add') redraw(true); });
  });
  function shrink(file) {
    var url = URL.createObjectURL(file);
    return new Promise(function (ok, fail) { var img = new Image(); img.onload = function () { ok(img); }; img.onerror = fail; img.src = url; }).then(function (img) {
      var sc = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
      var cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * sc); cv.height = Math.round(img.naturalHeight * sc);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      return new Promise(function (r) { cv.toBlob(r, 'image/jpeg', 0.82); });
    }).then(function (b) { URL.revokeObjectURL(url); return b; }, function (e) { URL.revokeObjectURL(url); throw e; });
  }
  var est = [];
  function aiSheet(blob) {
    var pv = blob ? URL.createObjectURL(blob) : '';
    est = [];
    openSheet('<div class="c-ph"><h2>' + (blob ? 'Ước tính từ ảnh' : 'Tả bữa ăn bằng chữ') + '</h2><button class="icon-btn" data-c="close" aria-label="Đóng">×</button></div>' +
      (blob ? '<img class="c-preview" src="' + pv + '" alt="Ảnh bữa ăn vừa chụp">' : '') +
      '<label class="field">' + (blob ? 'Ghi thêm cho chính xác (không bắt buộc)' : 'Anh ăn gì, bao nhiêu?') +
        '<textarea id="c-aidesc" rows="3" placeholder="' + (blob ? 'Ví dụ: tô lớn, có thêm trứng, uống hết nước' : 'Ví dụ: 1 tô bún bò lớn, 1 ly trà đá') + '"></textarea></label>' +
      '<button class="btn" id="c-aigo" data-c="aigo">Ước tính calo</button><div id="c-aiout"></div>');
    sheetCtx = { blob: blob };
  }
  function runAi() {
    var blob = sheetCtx && sheetCtx.blob, desc = val('c-aidesc').trim(), b = document.getElementById('c-aigo');
    if (!blob && !desc) { document.getElementById('c-aidesc').focus(); return; }
    b.disabled = true; b.textContent = 'Đang ước tính…';
    var prompt = 'Bạn là chuyên gia dinh dưỡng, quen các món ăn Việt Nam bán ở TP.HCM. ' + (blob ? 'Hãy nhìn ảnh bữa ăn đính kèm' : 'Dựa vào mô tả bữa ăn bên dưới') + ' và ước tính từng món, theo khẩu phần thực tế nhìn thấy hoặc được mô tả.\n' +
      'Ghi chú của người dùng: ' + (desc || '(không có)') + '\n' +
      'Chỉ trả lời bằng JSON đúng dạng sau, không thêm chữ nào khác:\n' +
      '{"items":[{"name":"tên món bằng tiếng Việt","portion":"khẩu phần, ví dụ 1 tô vừa","kcal":0,"protein":0,"carbs":0,"fat":0,"sodium":0}],"note":"một câu ngắn bằng tiếng Việt nói ước tính chắc chắn đến đâu"}\n' +
      'kcal là kilocalo; protein, carbs, fat tính bằng gam; sodium là natri tính bằng mg. Nếu không thấy đồ ăn, trả items rỗng và giải thích trong note.';
    var opts = { modelTier: 'default' }; if (blob) opts.images = [blob];
    Promise.resolve(sample.json(prompt, opts)).then(function (v) {
      if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = {}; } }
      est = (v && Array.isArray(v.items) ? v.items : []).slice(0, 12).map(function (x) {
        return { name: String(x.name || 'Món').slice(0, 60), por: String(x.portion || '1 phần').slice(0, 40), kcal: Math.max(0, Math.round(+x.kcal || 0)), p: Math.max(0, +x.protein || 0), c: Math.max(0, +x.carbs || 0), f: Math.max(0, +x.fat || 0), na: Math.max(0, Math.round(+x.sodium || 0)) };
      });
      showEst(String(v && v.note || ''));
    }, function (e) {
      var code = e && e.code, out = document.getElementById('c-aiout');
      if (out) out.innerHTML = '<p class="note">' + (code === 'rate_limited' ? 'Đã hỏi nhiều lần liền, anh đợi một lúc rồi thử lại.' : code === 'not_granted' ? 'Chưa được phép hỏi Claude từ trang này. Anh vẫn có thể chọn món trong danh sách.' : 'Chưa ước tính được lúc này. Anh thử lại hoặc chọn món trong danh sách.') + '</p>';
      if (code === 'not_granted') sampleReady = false;
    }).then(function () { var bb = document.getElementById('c-aigo'); if (bb) { bb.disabled = false; bb.textContent = 'Ước tính lại'; } });
  }
  function showEst(note) {
    var out = document.getElementById('c-aiout'); if (!out) return;
    if (!est.length) { out.innerHTML = '<p class="note">' + esc(note || 'Không nhận ra món ăn. Anh thử chụp gần hơn hoặc tả bằng chữ.') + '</p>'; return; }
    out.innerHTML = '<h3 class="c-h3">Kết quả ước tính</h3><p>Đây là ước tính, có thể lệch 20 đến 30%. Anh bỏ chọn món không ăn và sửa số calo nếu cần.' + (note ? ' ' + esc(note) : '') + '</p>' +
      est.map(function (it, i) {
        return '<div class="c-est"><input type="checkbox" checked data-ei="' + i + '" aria-label="Chọn ' + esc(it.name) + '"><input data-en="' + i + '" value="' + esc(it.name) + '" aria-label="Tên món">' +
          '<input data-ek="' + i + '" type="number" inputmode="numeric" min="0" value="' + it.kcal + '" aria-label="Calo"><small>' + esc(it.por) + ' · Đạm ' + f1(it.p) + ' g · Natri ' + fmt(it.na) + ' mg</small></div>';
      }).join('') + '<div class="sheet-btns"><button class="btn" data-c="estadd">Thêm các món đã chọn</button></div>';
  }
  function addEst() {
    var n = 0, k = cur;
    est.forEach(function (it, i) {
      var ck = ov.querySelector('[data-ei="' + i + '"]'); if (!ck || !ck.checked) return;
      var kc = Math.max(0, +ov.querySelector('[data-ek="' + i + '"]').value || 0), r = it.kcal ? kc / it.kcal : 1;
      var name = ov.querySelector('[data-en="' + i + '"]').value.trim() || it.name;
      dayW(k).items.push({ name: name, por: it.por + ' (ước tính)', q: 1, meal: meal, t: Date.now(), kcal: Math.round(kc), p: +(it.p * r).toFixed(1), c: +(it.c * r).toFixed(1), f: +(it.f * r).toFixed(1), na: Math.round(it.na * r) }); n++;
    });
    if (!n) return;
    closeSheet(); saveLocal(); push('d-' + k); show('today'); toast('Đã thêm ' + n + ' món ước tính');
  }

  // ---------- sự kiện ----------
  function onClick(e) {
    var b = e.target.closest('[data-c]'); if (!b) return;
    var a = b.getAttribute('data-c'), d, k, i, it;
    switch (a) {
      case 'sub': show(b.getAttribute('data-v')); break;
      case 'prev': d = pkey(cur); d.setDate(d.getDate() - 1); cur = dkey(d); redraw(true); loadDay(cur); break;
      case 'next': d = pkey(cur); d.setDate(d.getDate() + 1); k = dkey(d); if (k <= todayKey()) { cur = k; redraw(true); loadDay(cur); } break;
      case 'today': cur = todayKey(); redraw(true); loadDay(cur); break;
      case 'del':
        k = cur; i = +b.getAttribute('data-i'); it = dayW(k).items[i]; if (!it) break;
        dayW(k).items.splice(i, 1); changed('d-' + k);
        toast('Đã xoá ' + it.name, function () { var a2 = dayW(k).items; a2.splice(Math.min(i, a2.length), 0, it); changed('d-' + k); });
        break;
      case 'addmeal': meal = b.getAttribute('data-m'); show('add'); break;
      case 'meal': meal = b.getAttribute('data-m'); redraw(true); break;
      case 'cat': cat = b.getAttribute('data-k'); redraw(true); break;
      case 'food': it = allFoods().filter(function (x) { return x.id === b.getAttribute('data-id'); })[0]; if (it) portionSheet(it); break;
      case 'recent':
        it = recentList[+b.getAttribute('data-i')]; if (!it) break;
        var q = +it.q || 1;
        portionSheet({ name: it.name, por: it.por, kcal: it.kcal / q, p: (it.p || 0) / q, c: (it.c || 0) / q, f: (it.f || 0) / q, na: (it.na || 0) / q });
        break;
      case 'q': if (sheetCtx && sheetCtx.setQ) sheetCtx.setQ(+b.getAttribute('data-v')); break;
      case 'qadd': if (sheetCtx && sheetCtx.add) sheetCtx.add(); break;
      case 'close': closeSheet(); break;
      case 'aitext': aiSheet(null); break;
      case 'aigo': runAi(); break;
      case 'estadd': addEst(); break;
      case 'wdel': {
        var wd = b.getAttribute('data-d'), old = S.weights.filter(function (x) { return x.d === wd; })[0];
        S.weights = S.weights.filter(function (x) { return x.d !== wd; }); changed('weights');
        toast('Đã xoá lần cân', function () { if (old) { S.weights = S.weights.concat(old).sort(function (x, y) { return x.d < y.d ? -1 : 1; }); changed('weights'); } });
        break;
      }
      case 'undo': if (undoFn) undoFn(); undoFn = null; if (toastEl) toastEl.hidden = true; break;
    }
  }
  function onInput(e) {
    var el = e.target, id = el.id;
    if (id === 'c-q') { query = el.value; var box = document.getElementById('c-foods'); if (box) box.innerHTML = foodsHTML(); }
    else if (id === 'c-ex') { var v = Math.max(0, Math.min(3000, +el.value || 0)); dayW(cur).ex = v; saveLocal(); push('d-' + cur); refreshHero(); }
    else if (id === 'c-qin') { if (sheetCtx && sheetCtx.typeQ) sheetCtx.typeQ(+el.value); }
    else if (el.closest && el.closest('#c-pform')) { var r = document.getElementById('c-pres'); if (r) r.innerHTML = resHTML(); }
  }
  // cập nhật số calo mà không vẽ lại ô đang gõ
  function refreshHero() {
    if (!root) return;
    var tmp = document.createElement('div'); tmp.innerHTML = body();
    var h = root.querySelector('.hero'), h2 = tmp.querySelector('.hero');
    if (h && h2) h.replaceWith(h2);
  }
  function onChange(e) {
    var el = e.target;
    if (el.id === 'c-photo') {
      var file = el.files && el.files[0]; el.value = ''; if (!file) return;
      shrink(file).then(function (b) { if (b) aiSheet(b); }, function () { toast('Không mở được ảnh này. Anh thử ảnh khác.'); });
    }
  }
  function onSubmit(e) {
    var id = e.target.id;
    if (!/^c-/.test(id)) return;
    e.preventDefault();
    if (id === 'c-cform') {
      var f = { id: 'c' + Date.now(), name: val('c-cname').trim(), por: val('c-cpor').trim() || '1 phần', kcal: +val('c-ckcal') || 0, p: +val('c-cp') || 0, c: +val('c-cc') || 0, f: +val('c-cf') || 0, na: +val('c-cna') || 0 };
      if (!f.name) return;
      S.custom.unshift(f); cat = 'mine'; query = ''; changed('profile'); toast('Đã lưu món ' + f.name);
      var chips = root && root.querySelector('.chips.scroll'); if (chips) chips.scrollIntoView({ block: 'start' });
    } else if (id === 'c-wform') {
      var kg = Math.round(+val('c-wkg') * 10) / 10, d = val('c-wdate');
      if (!(kg > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      S.weights = S.weights.filter(function (x) { return x.d !== d; }).concat({ d: d, kg: kg }).sort(function (a, b) { return a.d < b.d ? -1 : 1; });
      if (S.weights[S.weights.length - 1].d === d) { S.profile.w = kg; push('profile'); }
      changed('weights'); toast('Đã lưu ' + f1(kg) + ' kg');
    } else if (id === 'c-pform') {
      S.profile = Object.assign({}, S.profile, readProfileForm(), { saved: true });
      saveLocal(); push('profile'); toast('Đã lưu hồ sơ'); show('today');
    }
  }
  function bindAll(el) {
    el.addEventListener('click', onClick);
    el.addEventListener('input', onInput);
    el.addEventListener('change', onChange);
    el.addEventListener('submit', onSubmit);
  }
  var ovBound = false;
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ov && !ov.hidden) closeSheet(); });
  var ro = window.ResizeObserver ? new ResizeObserver(function () { if (sub === 'weight') drawChart(); }) : null;

  // Hub gọi sau mỗi lần vẽ tab Calo
  function mount(el) {
    root = el; if (!el) return;
    bindAll(el);
    if (!ovBound) { ov = document.createElement('div'); ov.id = 'c-ov'; ov.hidden = true; document.body.appendChild(ov); bindAll(ov); ovBound = true; }
    if (sub === 'weight') drawChart();
    if (ro) { ro.disconnect(); ro.observe(el); }
    if (!S.profile.saved && !mount.told) { mount.told = 1; setTimeout(function () { toast('Anh kiểm tra Hồ sơ trong tab Calo để app tính đúng mục tiêu calo'); }, 600); }
  }

  // ---------- giao tiếp với MyLife Hub ----------
  window.MyLifeCalo = {
    html: html,
    mount: mount,
    hide: hide,
    openAdd: function () { cur = todayKey(); meal = guessMeal(); sub = 'add'; },
    openToday: function () { sub = 'today'; },
    summary: function () {
      var k = todayKey(), c = calc(), t = totals(k), ex = +day(k).ex || 0;
      return { target: c.target + ex, eaten: t.kcal, left: c.target + ex - t.kcal, items: day(k).items.length };
    },
    exportData: function () { return JSON.parse(JSON.stringify(S)); },
    hasData: function () { return S.profile.saved || S.weights.length > 0 || S.custom.length > 0 || Object.keys(S.days).some(function (k) { return S.days[k].items.length || S.days[k].ex; }); },
    importData: function (o) {
      S = clean(o); saveLocal();
      if (db) { ['profile', 'weights'].concat(Object.keys(S.days).map(function (k) { return 'd-' + k; })).forEach(function (n) { loaded[n] = 1; push(n); }); }
    },
    wipe: function () { S = blank(); try { localStorage.removeItem(LS); } catch (e) {} },
    fmt: fmt
  };
  initDb();
})();
