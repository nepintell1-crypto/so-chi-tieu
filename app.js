/* MyLife Hub (nâng cấp từ Sổ chi tiêu cá nhân)
   Giai đoạn 3: khoá mã PIN khi mở app / quay lại sau một lúc, file sao lưu có mật khẩu (AES-256-GCM, khoá từ PBKDF2).
   Giai đoạn 2: lịch hẹn (lặp lại, nhắc trước), hoá đơn định kỳ (bấm Đã trả là ghi chi, tự sang kỳ sau),
   Tập trung 60/5 phút, nhắc việc theo quy tắc + thông báo trên máy khi app đang mở.
   Giai đoạn 1: tab Hôm nay, Lịch tháng, Việc (thẻ, ưu tiên, hạn, lặp lại, đính kèm ảnh/tài liệu),
   Mua sắm (tự xếp nhóm, chuyển thành khoản chi: ghi riêng / gộp lần đi chợ / không ghi),
   nút (+) ghi nhanh, danh mục và nhóm hàng tự thêm, hoàn tiền khoản Công ty (T).
   Giữ nguyên các phần của Sổ chi tiêu: sổ thu chi, ngân sách 80%, báo cáo năm, xuất Excel theo mẫu cũ, sao lưu.
   Dữ liệu: xem store.js. */
(function () {
  'use strict';

  var Store = window.MyLifeStore, S = null;
  var WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  var WD_SHORT = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  var MAX_AMOUNT = 999999999999;
  var BIG_FILE = 50 * 1024 * 1024; // tệp lớn hơn 50 MB: hỏi lại trước khi lưu
  var XLSX_URLS = ['vendor/xlsx.full.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'];
  var TAGS = { work: 'Công việc', personal: 'Cá nhân', home: 'Việc nhà' };
  var TAG_CAT = { work: 'T', personal: 'C', home: 'G' }; // danh mục gợi ý cho chi phí của việc
  var PRIO = { 1: 'Cao', 2: 'Vừa', 3: 'Thấp' };
  var REPEATS = [['', 'Không lặp'], ['day', 'Hằng ngày'], ['week', 'Hằng tuần'], ['month', 'Hằng tháng'], ['monthEnd', 'Ngày cuối tháng']];
  var EXTRA_COLORS = ['#E8C27A', '#8FD694', '#F2A65A', '#A0B4F0', '#E58FB0', '#7FD1C7', '#C9A0E8', '#F07C7C'];
  var EVENT_REPEATS = [['', 'Không lặp'], ['week', 'Hằng tuần'], ['month', 'Hằng tháng'], ['year', 'Hằng năm']];
  var EVENT_REMIND = [['', 'Không nhắc'], ['0', 'Đúng giờ'], ['15', 'Trước 15 phút'], ['30', 'Trước 30 phút'], ['60', 'Trước 1 giờ'], ['1440', 'Trước 1 ngày']];
  var BILL_CYCLES = [['1', 'Hằng tháng'], ['2', '2 tháng một lần'], ['3', '3 tháng (quý)'], ['6', '6 tháng'], ['12', 'Hằng năm']];
  var BILL_REMIND = [['0', 'Đúng ngày'], ['1', 'Trước 1 ngày'], ['3', 'Trước 3 ngày'], ['5', 'Trước 5 ngày'], ['7', 'Trước 7 ngày']];
  var BILL_PRESETS = [['Tiền điện', 'G'], ['Tiền nước', 'G'], ['Internet', 'G'], ['Điện thoại', 'C'], ['Học phí', 'B'], ['Bảo hiểm', 'K']];
  var FOCUS_WORK = [25, 45, 60, 90], FOCUS_BREAK = [5, 10, 15];
  var LOCK_AFTER = [['0', 'Mỗi lần rời app'], ['1', 'Sau 1 phút'], ['5', 'Sau 5 phút'], ['15', 'Sau 15 phút']];
  var PIN_KEYS = ['pinHash', 'pinSalt', 'pinIter', 'pinLen', 'pinFails', 'pinWait', 'lockAfter'];
  var PIN_ITER = 150000, BACKUP_ITER = 250000;
  var DOC_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  // ---------- Danh mục (đọc từ dữ liệu, anh thêm được mục mới) ----------
  var CATS = {}, SPEND_CATS = [], ALL_SPEND = [];
  function refreshCats() {
    CATS = {};
    S.categories.sort(function (a, b) { return a.sort - b.sort; }).forEach(function (c) { CATS[c.code] = c; });
    ALL_SPEND = S.categories.filter(function (c) { return c.kind === 'chi'; }).map(function (c) { return c.code; });
    SPEND_CATS = ALL_SPEND.filter(function (k) { return !CATS[k].hidden; });
  }
  function catOf(k) { return CATS[k] || { code: k, name: k, short: k, color: 'var(--muted)', kind: 'chi' }; }

  // ---------- Tiện ích ----------
  function money(n) { return Math.round(n).toLocaleString('vi-VN').replace(/,/g, '.'); }
  function signed(t) { return (t.type === 'thu' ? '+' : '−') + money(t.amount); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fold(s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayISO() { return isoOf(new Date()); }
  function parseISO(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(iso, n) { var d = parseISO(iso); d.setDate(d.getDate() + n); return isoOf(d); }
  function monthOf(iso) { return iso.slice(0, 7); }
  function shiftMonth(ym, delta) {
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + delta;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + pad(m + 1);
  }
  function monthLabel(ym) { return 'Tháng ' + (+ym.slice(5, 7)) + '/' + ym.slice(0, 4); }
  function dayLabel(iso) { return WEEKDAYS[parseISO(iso).getDay()] + ', ' + iso.slice(8, 10) + '/' + iso.slice(5, 7); }
  function shortDate(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7); }
  function validDate(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    var d = parseISO(iso), p = iso.split('-');
    return d.getFullYear() === +p[0] && d.getMonth() === +p[1] - 1 && d.getDate() === +p[2];
  }
  function digits(s) { return String(s).replace(/\D/g, ''); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function nowHHMM() { var d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  // Ô ngày/giờ: hiện dd/mm/yyyy và 24 giờ bất kể ngôn ngữ trình duyệt; ô gốc trong suốt nằm đè lên để mở bộ chọn của máy
  function pickText(kind, v) {
    if (!v) return kind === 'date' ? 'dd/mm/yyyy' : '--:--';
    return kind === 'date' ? v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(0, 4) : v.slice(0, 5);
  }
  function pickField(kind, id, v, attrs, bad) {
    v = v || '';
    return '<span class="pick' + (bad ? ' bad' : '') + '"><span class="pick-t' + (v ? '' : ' ph') + '" aria-hidden="true">' + pickText(kind, v) + '</span>' +
      (kind === 'date' ? I.cal : I.clock) +
      '<input id="' + id + '" type="' + kind + '" class="pick-in" value="' + esc(v) + '" ' + attrs + (bad ? ' aria-invalid="true"' : '') + '></span>';
  }
  function syncPick(el) {
    var t = el.parentNode.querySelector('.pick-t');
    t.textContent = pickText(el.type, el.value);
    t.classList.toggle('ph', !el.value);
  }
  function fmtSize(b) { return b >= 1048576 ? String(Math.round(b / 104857.6) / 10).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
  function shortMoney(v) {
    if (v === 0) return '0';
    if (v >= 1e6) return String(Math.round(v / 1e5) / 10).replace('.', ',') + ' tr';
    return String(Math.round(v / 100) / 10).replace('.', ',') + ' k';
  }
  function cut(s, n) { return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  // ---------- Ghi dữ liệu ----------
  function persist(ops) {
    return Store.commit(ops).catch(function () {
      showToast('Không lưu được vào bộ nhớ máy. Kiểm tra dung lượng trống rồi thử lại.');
    });
  }
  function upsert(store, rec) {
    var list = S[store], i = list.indexOf(byId(list, rec.id));
    if (i >= 0) list[i] = rec; else list.push(rec);
    return { store: store, put: rec };
  }
  function drop(store, id) {
    S[store] = S[store].filter(function (r) { return r.id !== id; });
    return { store: store, del: id };
  }
  function metaOp(key) { return { store: 'meta', key: key }; }

  // ---------- Khoản thu chi ----------
  function sortDesc(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  }
  function itemsOfMonth(ym) { return S.expenses.filter(function (t) { return monthOf(t.date) === ym; }).sort(sortDesc); }
  function itemsOfYear(y) { return S.expenses.filter(function (t) { return t.date.slice(0, 4) === y; }); }
  function budgetOf(ym) { return S.budgets[ym] || {}; }
  function warnAt() { return S.settings.budgetWarn || 0.8; }
  function budgetStatus(spent, limit) {
    if (!limit) return { level: 'none', pct: 0 };
    var r = spent / limit;
    return { level: r > 1 ? 'over' : r >= warnAt() ? 'warn' : 'ok', pct: Math.round(r * 100) };
  }
  function budgetLine(k, spent, limit) {
    var st = budgetStatus(spent, limit);
    if (st.level === 'over') return catOf(k).name + ' đã vượt hạn mức ' + money(spent - limit) + ' đ';
    if (st.level === 'warn') return catOf(k).name + ' đã dùng ' + st.pct + '% hạn mức, còn ' + money(limit - spent) + ' đ';
    return '';
  }
  function totals(list) {
    var r = { thu: 0, chi: 0 };
    ALL_SPEND.forEach(function (k) { r[k] = 0; });
    list.forEach(function (t) {
      if (t.type === 'thu') r.thu += t.amount;
      else { r.chi += t.amount; r[t.cat] = (r[t.cat] || 0) + t.amount; }
    });
    r.con = r.thu - r.chi;
    return r;
  }
  function owedList() { return S.expenses.filter(function (t) { return t.reimburse === 'cho'; }).sort(sortDesc); }
  function attsOf(type, id) { return S.attachments.filter(function (a) { return a.ownerType === type && a.ownerId === id; }); }
  function latestMonth() {
    var t = monthOf(todayISO());
    if (S.expenses.some(function (x) { return monthOf(x.date) === t; }) || !S.expenses.length) return t;
    return monthOf(S.expenses.slice().sort(sortDesc)[0].date);
  }

  // ---------- Việc ----------
  function isOpen(t) { return t.status !== 'done'; }
  function taskSort(a, b) {
    var ad = a.due || '9999', bd = b.due || '9999';
    if (ad !== bd) return ad < bd ? -1 : 1;
    if (a.priority !== b.priority) return a.priority - b.priority;
    return (a.time || '99') < (b.time || '99') ? -1 : 1;
  }
  function dueText(t) {
    if (!t.due) return 'Không hạn';
    var today = todayISO(), s;
    if (t.due === today) s = 'Hôm nay';
    else if (t.due === addDays(today, 1)) s = 'Ngày mai';
    else if (t.due === addDays(today, -1)) s = 'Hôm qua';
    else s = shortDate(t.due) + (t.due.slice(0, 4) !== today.slice(0, 4) ? '/' + t.due.slice(0, 4) : '');
    return s + (t.time ? ' ' + t.time : '');
  }
  function lastDay(y, m) { return new Date(y, m + 1, 0).getDate(); }
  function stepDue(iso, rep, day) {
    var d = parseISO(iso), y = d.getFullYear(), m = d.getMonth();
    if (rep === 'day') return addDays(iso, 1);
    if (rep === 'week') return addDays(iso, 7);
    if (rep === 'month') return isoOf(new Date(y, m + 1, Math.min(day || d.getDate(), lastDay(y, m + 1))));
    if (rep === 'monthEnd') return isoOf(new Date(y, m + 2, 0));
    return iso;
  }
  // Lần tới của việc lặp lại: luôn từ hôm nay trở đi, kể cả khi làm trễ nhiều kỳ
  function nextDue(t) {
    var today = todayISO(), n = stepDue(t.due, t.repeat, t.repeatDay);
    while (n < today) n = stepDue(n, t.repeat, t.repeatDay);
    return n;
  }
  function repeatText(t) {
    if (!t.repeat) return '';
    if (t.repeat === 'week' && t.due) return 'Mỗi ' + WEEKDAYS[parseISO(t.due).getDay()];
    if (t.repeat === 'month' && t.due) return 'Ngày ' + (t.repeatDay || +t.due.slice(8, 10)) + ' hằng tháng';
    if (t.repeat === 'monthEnd') return 'Cuối mỗi tháng';
    return 'Hằng ngày';
  }

  function addMonths(iso, n, day) {
    var d = parseISO(iso), y = d.getFullYear(), m = d.getMonth() + n;
    return isoOf(new Date(y, m, Math.min(day || d.getDate(), lastDay(y, m))));
  }
  function atTime(iso, hhmm) { var d = parseISO(iso); d.setHours(+hhmm.slice(0, 2), +hhmm.slice(3, 5), 0, 0); return d.getTime(); }
  function options(list, cur) {
    return list.map(function (o) { return '<option value="' + o[0] + '"' + (String(cur) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('');
  }

  // ---------- Lịch hẹn ----------
  // Lịch lặp lại không tạo bản sao: tính xem ngày iso có trùng lịch không
  function eventOn(ev, iso) {
    if (iso < ev.date) return false;
    if (iso === ev.date || !ev.repeat) return iso === ev.date;
    var a = parseISO(ev.date), b = parseISO(iso);
    if (ev.repeat === 'week') return Math.round((b - a) / 864e5) % 7 === 0;
    var day = Math.min(a.getDate(), lastDay(b.getFullYear(), b.getMonth()));
    if (ev.repeat === 'month') return b.getDate() === day;
    if (ev.repeat === 'year') return b.getMonth() === a.getMonth() && b.getDate() === day;
    return false;
  }
  function eventSort(a, b) {
    var x = a.allDay ? '' : a.start || '', y = b.allDay ? '' : b.start || '';
    return x === y ? 0 : x < y ? -1 : 1;
  }
  function eventsOn(iso) { return S.events.filter(function (ev) { return eventOn(ev, iso); }).sort(eventSort); }
  function eventTime(ev) { return ev.allDay || !ev.start ? 'Cả ngày' : ev.start + (ev.end ? '–' + ev.end : ''); }
  var EV_REPEAT_TEXT = { week: 'Hằng tuần', month: 'Hằng tháng', year: 'Hằng năm' };
  // Lúc nhắc (ms) cho lần diễn ra ngày iso. Lịch cả ngày: 7:00 sáng hôm đó, hoặc 20:00 hôm trước nếu chọn "Trước 1 ngày"
  function eventRemindAt(ev, iso) {
    if (ev.remind === '' || ev.remind == null) return null;
    var mins = +ev.remind;
    if (ev.allDay || !ev.start) return mins >= 1440 ? atTime(addDays(iso, -1), '20:00') : atTime(iso, '07:00');
    return atTime(iso, ev.start) - mins * 60000;
  }

  // ---------- Hoá đơn định kỳ ----------
  function billDays(b) { return Math.round((parseISO(b.nextDue) - parseISO(todayISO())) / 864e5); }
  function billDueText(b) {
    var n = billDays(b);
    if (n < 0) return 'Quá hạn ' + (-n) + ' ngày (' + shortDate(b.nextDue) + ')';
    if (n === 0) return 'Đến hạn hôm nay';
    if (n === 1) return 'Hạn ngày mai';
    return 'Hạn ' + shortDate(b.nextDue) + ' (còn ' + n + ' ngày)';
  }
  function billSoon(b) { return b.active && billDays(b) <= (+b.remindDays || 0); }
  function billAmount(b) { return b.lastAmount || b.amount || 0; }
  function billDuesIn(b, ym) {
    var out = [], d = b.nextDue, i = 0;
    while (d && monthOf(d) <= ym && i++ < 400) { if (monthOf(d) === ym) out.push(d); d = addMonths(d, +b.cycle || 1, b.day); }
    return out;
  }

  // ---------- Tập trung ----------
  function focusOn(iso) { return S.focus.filter(function (f) { return f.date === iso; }); }
  function sumMin(list) { return list.reduce(function (a, f) { return a + f.minutes; }, 0); }
  function minText(m) { return m >= 60 ? Math.floor(m / 60) + ' giờ' + (m % 60 ? ' ' + (m % 60) + ' phút' : '') : m + ' phút'; }
  function clock(ms) { var x = Math.max(0, Math.ceil(ms / 1000)); return pad(Math.floor(x / 60)) + ':' + pad(x % 60); }
  function focusLeft(r) { return r.pausedLeft != null ? r.pausedLeft : r.endsAt - Date.now(); }

  // ---------- Mua sắm ----------
  function groupOf(id) { return byId(S.groups, id) || byId(S.groups, 'g-other') || S.groups[0]; }
  function groupFor(name) {
    var f = ' ' + fold(name) + ' ', best = null, len = 0;
    S.groups.forEach(function (g) {
      if (g.hidden) return;
      (g.keywords || []).forEach(function (kw) {
        if (kw.length > len && f.indexOf(' ' + kw + ' ') >= 0) { best = g; len = kw.length; }
      });
    });
    return (best || groupOf('g-other')).id;
  }
  function estOf(it) { return (it.price || 0) * (it.qty || 1); }
  function pendingShop() {
    return S.shopping.filter(function (it) { return it.status === 'bought' && !it.expenseId && it.choice !== 'skip'; });
  }

  // ---------- Trạng thái màn hình ----------
  var ui = {
    view: 'today', back: 'today', moneyTab: 'overview', month: null, filter: 'all', query: '',
    taskFilter: 'all', showDone: false, calMonth: null, calDay: null,
    draft: null, tdraft: null, sdraft: null, edraft: null, bdraft: null, errors: {}, confirmDelete: false,
    focusTask: '', focusWork: 0, focusBreak: 0, focusBack: 'today',
    locked: false, pinEntry: '', pinBusy: false, pinMsg: '', pinForgot: 0, pinMode: '', hiddenAt: 0, pendingAdd: '',
    bkPass: '', bkPass2: '',
    sheet: null, viewer: null, attBusy: 0, lastSaved: null,
    year: null, exporting: false, exportMsg: '', restore: null, dataMsg: '', storageInfo: '', setMsg: ''
  };

  // ---------- Icon ----------
  function svg(d, size, sw) {
    return '<svg width="' + (size || 22) + '" height="' + (size || 22) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (sw || 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  }
  var I = {
    prev: svg('<path d="M15 5l-7 7 7 7"/>'),
    next: svg('<path d="M9 5l7 7-7 7"/>'),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    today: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    cal: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    tasks: svg('<path d="M9 6h12M9 12h12M9 18h12"/><path d="M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>'),
    wallet: svg('<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M16 15h2"/><path d="M6 6l9-3 1 3"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>', 26, 2.5),
    small: svg('<path d="M12 5v14M5 12h14"/>', 18, 2.2),
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    warn: svg('<path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17v.5"/>', 18),
    download: svg('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', 20),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', 18),
    clip: svg('<path d="M21 11l-8.6 8.6a5 5 0 0 1-7-7L14 4a3.3 3.3 0 0 1 4.7 4.7L10 17.3a1.7 1.7 0 0 1-2.4-2.4l8-8"/>', 14),
    repeat: svg('<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>', 14),
    camera: svg('<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>', 20),
    image: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>', 20),
    file: svg('<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/>', 20),
    check: svg('<path d="M5 12l5 5 9-10"/>', 16, 3),
    cart: svg('<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h11L21 7H6.2"/>', 18),
    bell: svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>', 18),
    focus: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>', 18),
    pin: svg('<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>', 12),
    lock: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', 18),
    heart: svg('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/><path d="M4 12h3l1.5-2.5 2 4.5 1.5-2h2"/>'),
    calo: svg('<path d="M12 3c.5 3 5 5.5 5 10.5a5 5 0 0 1-10 0c0-2.6 1.4-3.9 2.2-6.2.9 1.1 1.6 2.3 1.8 3.7 1.2-2.4 1.6-5.2 1-8z"/>'),
    back: svg('<path d="M21 6H9l-6 6 6 6h12z"/><path d="M17 10l-4 4M13 10l4 4"/>', 24)
  };

  // ---------- Phần dùng chung ----------
  function topBar(title, left, right) {
    return '<header class="top">' + (left || '<span style="width:44px"></span>') + '<h1>' + title + '</h1>' + (right || '<span style="width:44px"></span>') + '</header>';
  }
  function monthHeader(title, action) {
    action = action || 'month';
    return '<header class="top">' +
      '<button class="icon-btn" data-action="' + action + '" data-delta="-1" aria-label="Tháng trước">' + I.prev + '</button>' +
      '<h1>' + esc(title) + '</h1>' +
      '<button class="icon-btn" data-action="' + action + '" data-delta="1" aria-label="Tháng sau">' + I.next + '</button>' +
      '</header>';
  }
  function txRow(t, showDate) {
    var c = catOf(t.cat), n = attsOf('expense', t.id).length;
    var bits = [];
    if (showDate) bits.push(shortDate(t.date));
    bits.push(t.note || c.name);
    if (t.reimburse === 'cho') bits.push('Chờ hoàn');
    return '<button class="tx" data-action="edit" data-id="' + esc(t.id) + '" aria-label="Sửa ' + esc(t.content) + '">' +
      '<span class="tag" style="background:' + c.color + '">' + esc(t.cat) + '</span>' +
      '<span class="mid"><span>' + esc(t.content) + (n ? ' <span class="clip">' + I.clip + '</span>' : '') + '</span><span class="sub">' + esc(bits.join(' · ')) + '</span></span>' +
      '<span class="amt num ' + (t.type === 'thu' ? 'in' : 'out') + '">' + signed(t) + '</span>' +
      '</button>';
  }
  function taskRow(t, opts) {
    opts = opts || {};
    var today = todayISO(), done = !isOpen(t), late = !done && t.due && t.due < today;
    var n = attsOf('task', t.id).length, sub = [];
    sub.push('<span class="' + (late ? 'late' : '') + '">' + esc(dueText(t)) + '</span>');
    if (!opts.hideTag) sub.push(esc(TAGS[t.tag] || ''));
    if (t.cost) sub.push(money(t.cost) + ' đ');
    if (t.repeat) sub.push('<span class="ico">' + I.repeat + '</span>');
    if (n) sub.push('<span class="ico">' + I.clip + n + '</span>');
    return '<div class="task-row' + (done ? ' done' : '') + '">' +
      '<button class="check p' + t.priority + '" data-action="task-toggle" data-id="' + esc(t.id) + '" aria-pressed="' + done + '" aria-label="' + (done ? 'Bỏ đánh dấu xong: ' : 'Đánh dấu xong: ') + esc(t.title) + '">' + (done ? I.check : '') + '</button>' +
      '<button class="task-main" data-action="task-edit" data-id="' + esc(t.id) + '"><span class="t">' + esc(t.title) + '</span><span class="sub">' + sub.join(' · ') + '</span></button>' +
      (opts.later && !done && t.due && t.due <= today ? '<button class="mini-btn" data-action="task-later" data-id="' + esc(t.id) + '">Để mai</button>' : '') +
      '</div>';
  }
  function eventRow(ev) {
    var sub = [];
    if (ev.place) sub.push(I.pin + esc(ev.place));
    if (ev.repeat) sub.push(EV_REPEAT_TEXT[ev.repeat]);
    if (ev.remind !== '' && ev.remind != null) sub.push(I.bell.replace(/width="18" height="18"/, 'width="12" height="12"'));
    return '<button class="ev-row" data-action="event-edit" data-id="' + esc(ev.id) + '">' +
      '<span class="ev-time num">' + esc(eventTime(ev)) + '</span>' +
      '<span class="mid"><span class="t">' + esc(ev.title) + '</span>' + (sub.length ? '<span class="sub">' + sub.join(' · ') + '</span>' : '') + '</span></button>';
  }
  function billRow(b) {
    var late = b.active && billDays(b) < 0, amt = billAmount(b);
    return '<div class="task-row bill-row' + (b.active ? '' : ' off') + '">' +
      '<span class="tag sm" style="background:' + catOf(b.cat).color + '">' + esc(b.cat) + '</span>' +
      '<button class="task-main" data-action="bill-edit" data-id="' + esc(b.id) + '"><span class="t">' + esc(b.name) + '</span>' +
        '<span class="sub"><span class="' + (late ? 'late' : '') + '">' + esc(b.active ? billDueText(b) : 'Đang tạm dừng') + '</span>' + (amt ? ' · ~' + money(amt) + ' đ' : '') + '</span></button>' +
      (b.active ? '<button class="mini-btn' + (billSoon(b) ? ' gold' : '') + '" data-action="bill-pay" data-id="' + esc(b.id) + '">Đã trả</button>' : '') +
      '</div>';
  }
  function emptyBox(text, btn) {
    return '<div class="empty"><p>' + text + '</p>' + (btn || '') + '</div>';
  }
  function attachBlock(type, id, title) {
    var list = attsOf(type, id);
    var items = list.map(function (a) {
      var img = /^image\//.test(a.mime);
      var ext = (a.name.split('.').pop() || 'tệp').slice(0, 4).toUpperCase();
      return '<div class="att">' +
        '<button type="button" class="att-open' + (img ? '' : ' doc') + '" data-action="att-open" data-id="' + esc(a.id) + '" aria-label="Mở ' + esc(a.name) + '">' +
          (img ? '<img data-att="' + esc(a.id) + '" alt="' + esc(a.name) + '">' : '<span class="ext">' + esc(ext) + '</span><span class="nm">' + esc(cut(a.name, 22)) + '</span>') +
        '</button>' +
        '<span class="att-size">' + fmtSize(a.size) + '</span>' +
        '<button type="button" class="att-del" data-action="att-del" data-id="' + esc(a.id) + '" aria-label="Xoá ' + esc(a.name) + '">' + svg('<path d="M6 6l12 12M18 6L6 18"/>', 14, 2.5) + '</button>' +
      '</div>';
    }).join('');
    function picker(kind, label, icon, accept, extra) {
      return '<label class="att-btn file-btn">' + icon + '<span>' + label + '</span>' +
        '<input type="file" accept="' + accept + '"' + extra + ' data-attach="' + kind + '" data-owner-type="' + type + '" data-owner-id="' + esc(id) + '"></label>';
    }
    return '<div class="field"><span>' + title + (list.length ? ' (' + list.length + ')' : '') + '</span>' +
      (list.length ? '<div class="att-grid">' + items + '</div>' : '') +
      (ui.attBusy ? '<p class="lead" role="status">Đang lưu ' + ui.attBusy + ' tệp…</p>' : '') +
      '<div class="att-btns">' +
        picker('camera', 'Chụp ảnh', I.camera, 'image/*', ' capture="environment"') +
        picker('image', 'Chọn ảnh', I.image, 'image/*', ' multiple') +
        (type !== 'expense' ? picker('doc', 'Tài liệu', I.file, DOC_ACCEPT, ' multiple') : '') +
      '</div></div>';
  }

  // ---------- Tab Hôm nay ----------
  function viewToday() {
    var today = todayISO(), ym = monthOf(today);
    var todays = S.expenses.filter(function (t) { return t.date === today; }).sort(sortDesc);
    var spentToday = 0, outCount = 0;
    todays.forEach(function (t) { if (t.type === 'chi') { spentToday += t.amount; outCount++; } });
    var s = totals(itemsOfMonth(ym)), bud = budgetOf(ym), limitSum = 0, spentIn = 0;
    SPEND_CATS.forEach(function (k) { if (bud[k]) { limitSum += bud[k]; spentIn += s[k]; } });
    var warnings = SPEND_CATS.map(function (k) { return budgetLine(k, s[k], bud[k]); }).filter(Boolean);
    var due = S.tasks.filter(function (t) { return isOpen(t) && t.due && t.due <= today; }).sort(taskSort);
    var prompts = S.tasks.filter(function (t) { return !isOpen(t) && t.cost && !t.expenseId && t.prompt === 'pending'; });
    var pend = pendingShop();
    var doneToday = S.tasks.filter(function (t) { return !isOpen(t) && t.doneAt && isoOf(new Date(t.doneAt)) === today; }).length;
    var tomorrow = S.tasks.filter(function (t) { return isOpen(t) && t.due === addDays(today, 1); }).length;
    var evToday = eventsOn(today), evTmr = eventsOn(addDays(today, 1));
    var bills = S.bills.filter(billSoon).sort(function (a, b) { return a.nextDue < b.nextDue ? -1 : 1; });
    var fr = S.settings.focusRun, fMin = sumMin(focusOn(today));

    var summary = nowHHMM() >= (S.settings.summaryTime || '22:00')
      ? '<section class="card summary" aria-label="Tổng kết ngày"><h2>Tổng kết ngày</h2>' +
        '<p>Đã chi <b class="num">' + money(spentToday) + ' đ</b> (' + outCount + ' khoản), xong <b>' + doneToday + '</b> việc.' +
        (due.length ? ' Còn <b>' + due.length + '</b> việc đến hạn chưa xong.' : '') +
        ' Ngày mai có <b>' + tomorrow + '</b> việc đến hạn' + (evTmr.length ? ', <b>' + evTmr.length + '</b> lịch hẹn' : '') + '.' +
        (fMin ? ' Hôm nay tập trung ' + minText(fMin) + '.' : '') + '</p></section>'
      : '';

    // Nhắc nhở theo quy tắc: hoá đơn sắp/quá hạn, chi phí của việc vừa xong, món đã mua, chưa ghi chi, sao lưu
    var reminders = [];
    bills.forEach(function (b) {
      var amt = billAmount(b);
      reminders.push('<div class="rem"><span><b>' + esc(b.name) + '</b> · <span class="' + (billDays(b) < 0 ? 'late' : '') + '">' + esc(billDueText(b)) + '</span>' + (amt ? ' · ~<span class="num">' + money(amt) + ' đ</span>' : '') + '</span>' +
        '<span class="rem-btns"><button class="mini-btn gold" data-action="bill-pay" data-id="' + esc(b.id) + '">Đã trả</button></span></div>');
    });
    prompts.forEach(function (t) {
      reminders.push('<div class="rem"><span>Ghi <b class="num">' + money(t.cost) + ' đ</b> cho “' + esc(t.title) + '”?</span>' +
        '<span class="rem-btns"><button class="mini-btn gold" data-action="task-log" data-id="' + esc(t.id) + '">Ghi</button>' +
        '<button class="mini-btn" data-action="task-skip" data-id="' + esc(t.id) + '">Bỏ qua</button></span></div>');
    });
    if (pend.length) {
      var est = pend.reduce(function (a, it) { return a + estOf(it); }, 0);
      reminders.push('<div class="rem"><span>Đã mua <b>' + pend.length + '</b> món chưa ghi chi' + (est ? ' (ước tính ' + money(est) + ' đ)' : '') + '.</span>' +
        '<span class="rem-btns"><button class="mini-btn gold" data-action="shop-log">Ghi chi</button></span></div>');
    }
    if (!outCount && nowHHMM() >= '20:00' && S.expenses.some(function (t) { return t.type === 'chi' && t.date < today && t.date >= addDays(today, -7); })) {
      reminders.push('<div class="rem"><span>Hôm nay chưa ghi khoản chi nào. Có chi gì thì ghi luôn cho khỏi quên.</span>' +
        '<span class="rem-btns"><button class="mini-btn gold" data-action="add">Ghi nhanh</button></span></div>');
    }
    var lb = S.settings.lastBackup;
    if (S.expenses.length > 20 && (!lb || lb < addDays(today, -30))) {
      reminders.push('<div class="rem"><span>' + (lb ? 'Lần sao lưu gần nhất: ' + shortDate(lb) + '/' + lb.slice(0, 4) + '.' : 'Anh chưa sao lưu dữ liệu lần nào.') + '</span>' +
        '<span class="rem-btns"><button class="mini-btn" data-action="go" data-view="settings">Sao lưu</button></span></div>');
    }

    var head = '<header class="top"><div class="day-title"><span class="lbl">Hôm nay</span><h1>' + esc(dayLabel(today)) + '</h1></div>' +
      '<button class="icon-btn" data-action="go" data-view="settings" aria-label="Cài đặt">' + I.gear + '</button></header>';

    return head + summary +
      '<section class="hero" aria-label="Tiền hôm nay">' +
        '<div><div class="lbl">Đã chi hôm nay</div><div class="big num">' + money(spentToday) + ' đ</div></div>' +
        '<div class="pair"><div><div class="lbl">Chi tháng này</div><b class="num">' + money(s.chi) + ' đ</b></div>' +
        (limitSum
          ? '<div><div class="lbl">Còn được chi</div><b class="num" style="color:' + (spentIn > limitSum ? 'var(--out)' : 'var(--fg)') + '">' + (spentIn > limitSum ? '−' : '') + money(Math.abs(limitSum - spentIn)) + ' đ</b></div>'
          : '<div><div class="lbl">Thu tháng này</div><b class="num">' + money(s.thu) + ' đ</b></div>') +
        '</div></section>' +
      (Store.warning ? '<p class="note">' + esc(Store.warning) + '</p>' : '') +
      (warnings.length ? '<section class="alert" role="status" aria-label="Cảnh báo ngân sách">' + warnings.map(function (w) {
        return '<div>' + I.warn + '<span>' + esc(w) + '</span></div>'; }).join('') +
        '<button class="link-btn" data-action="money-tab" data-tab="budget">Xem ngân sách</button></section>' : '') +
      (reminders.length ? '<section class="card"><h2>Nhắc nhở</h2>' + reminders.join('') + '</section>' : '') +
      (evToday.length || evTmr.length ? '<section class="card"><h2>Lịch hẹn<button class="link-btn" data-action="go" data-view="calendar">Mở lịch</button></h2>' +
        (evToday.length ? evToday.map(eventRow).join('') : '<p class="lead">Hôm nay không có lịch hẹn.</p>') +
        (evTmr.length ? '<p class="lead">Ngày mai: ' + esc(evTmr.map(function (ev) { return (ev.allDay || !ev.start ? '' : ev.start + ' ') + ev.title; }).join('; ')) + '</p>' : '') +
      '</section>' : '') +
      '<section class="card"><h2>Việc đến hạn<button class="link-btn" data-action="go" data-view="tasks">Tất cả việc</button></h2>' +
        (due.length ? due.slice(0, 8).map(function (t) { return taskRow(t, { later: true }); }).join('') +
          (due.length > 8 ? '<p class="lead">Còn ' + (due.length - 8) + ' việc nữa trong tab Việc.</p>' : '')
          : emptyBox('Hôm nay không có việc nào đến hạn.', '<button class="btn ghost" data-action="task-new">Thêm việc</button>')) +
      '</section>' +
      caloCard() + bpCard() +
      '<section class="card"><h2>Tập trung' + (fMin ? '<span class="num muted">Hôm nay ' + minText(fMin) + '</span>' : '') + '</h2>' +
        (fr ? '<div class="rem"><span>' + (fr.phase === 'work' ? 'Đang làm' : 'Đang nghỉ') + (fr.pausedLeft != null ? ' (tạm dừng)' : '') + ' · còn <b class="num" data-focus-left>' + clock(focusLeft(fr)) + '</b></span>' +
            '<span class="rem-btns"><button class="mini-btn gold" data-action="go" data-view="focus">Mở</button></span></div>'
          : '<div class="rem"><span>Làm liền một việc ' + (S.settings.focusWork || 60) + ' phút, nghỉ ' + (S.settings.focusBreak || 5) + ' phút.</span>' +
            '<span class="rem-btns"><button class="mini-btn gold" data-action="go" data-view="focus">Bắt đầu</button></span></div>') +
      '</section>' +
      '<section class="card"><h2>Thu chi hôm nay' + (todays.length ? '<span class="num muted">' + todays.length + ' khoản</span>' : '') + '</h2>' +
        (todays.length ? todays.map(function (t) { return txRow(t, false); }).join('') : emptyBox('Chưa ghi khoản nào hôm nay. Bấm nút + để ghi nhanh.')) +
      '</section>';
  }

  // Thẻ calo trên tab Hôm nay (số liệu lấy từ tab Calo)
  function caloCard() {
    var C = window.MyLifeCalo; if (!C) return '';
    var c = C.summary();
    return '<section class="card"><h2>Calo hôm nay<button class="link-btn" data-action="go" data-view="calo">Mở sổ calo</button></h2>' +
      '<div class="rem"><span>' + (c.left >= 0 ? 'Còn <b class="num">' + C.fmt(c.left) + '</b> kcal' : 'Vượt <b class="num" style="color:var(--out)">' + C.fmt(-c.left) + '</b> kcal') +
        ' · đã ăn <span class="num">' + C.fmt(c.eaten) + ' / ' + C.fmt(c.target) + '</span></span>' +
        '<span class="rem-btns"><button class="mini-btn gold" data-action="add-food">Ghi món</button></span></div></section>';
  }

  // Thẻ huyết áp trên tab Hôm nay (số liệu lấy từ tab Huyết áp)
  function bpCard() {
    var B = window.MyLifeBP; if (!B) return '';
    var b = B.summary();
    return '<section class="card"><h2>Huyết áp hôm nay<button class="link-btn" data-action="go" data-view="bp">Mở sổ huyết áp</button></h2>' +
      '<div class="rem"><span>' + (b.today ? 'Lần gần nhất <b class="num">' + b.text + '</b>' + (b.pulse ? ' · nhịp <span class="num">' + b.pulse + '</span>' : '') +
        ' · <span class="b-tag b-' + b.tone + '">' + b.level + '</span>' : 'Hôm nay chưa đo') + '</span>' +
        '<span class="rem-btns"><button class="mini-btn gold" data-action="add-bp">Ghi huyết áp</button></span></div></section>';
  }

  // ---------- Tab Lịch ----------
  function viewCalendar() {
    var ym = ui.calMonth, today = todayISO();
    var first = parseISO(ym + '-01'), offset = (first.getDay() + 6) % 7;
    var days = lastDay(first.getFullYear(), first.getMonth());
    var spend = {}, tasksBy = {}, billsBy = {};
    S.expenses.forEach(function (t) { if (t.type === 'chi' && monthOf(t.date) === ym) spend[t.date] = (spend[t.date] || 0) + t.amount; });
    S.tasks.forEach(function (t) { if (t.due && monthOf(t.due) === ym) (tasksBy[t.due] = tasksBy[t.due] || []).push(t); });
    S.bills.forEach(function (b) { if (b.active) billDuesIn(b, ym).forEach(function (d) { (billsBy[d] = billsBy[d] || []).push(b); }); });
    var cells = WD_SHORT.map(function (w) { return '<span class="wd">' + w + '</span>'; }).join('');
    for (var i = 0; i < offset; i++) cells += '<span></span>';
    for (var d = 1; d <= days; d++) {
      var iso = ym + '-' + pad(d), tl = tasksBy[iso] || [], ev = eventsOn(iso), bl = billsBy[iso] || [];
      var open = tl.filter(isOpen).length;
      var cls = 'cd' + (iso === today ? ' today' : '') + (iso === ui.calDay ? ' sel' : '');
      var label = dayLabel(iso) + (spend[iso] ? ', chi ' + money(spend[iso]) + ' đồng' : '') + (tl.length ? ', ' + tl.length + ' việc' : '') +
        (ev.length ? ', ' + ev.length + ' lịch hẹn' : '') + (bl.length ? ', ' + bl.length + ' hoá đơn đến hạn' : '');
      cells += '<button class="' + cls + '" data-action="cal-day" data-d="' + iso + '" aria-label="' + esc(label) + '"' + (iso === ui.calDay ? ' aria-current="date"' : '') + '>' +
        '<span class="dn">' + d + '</span>' +
        (spend[iso] ? '<span class="ds num">' + shortMoney(spend[iso]).replace(' ', '') + '</span>' : '<span class="ds"></span>') +
        '<span class="dots">' + (tl.length ? '<i class="dot' + (open ? '' : ' ok') + '"></i>' : '') + (ev.length ? '<i class="dot ev"></i>' : '') + (bl.length ? '<i class="dot bill"></i>' : '') + '</span></button>';
    }
    var sel = ui.calDay;
    var dayTasks = S.tasks.filter(function (t) { return t.due === sel; }).sort(taskSort);
    var dayTx = S.expenses.filter(function (t) { return t.date === sel; }).sort(sortDesc);
    var dayEv = eventsOn(sel);
    var dayBills = S.bills.filter(function (b) { return b.active && billDuesIn(b, monthOf(sel)).indexOf(sel) >= 0; });
    var daySpent = dayTx.reduce(function (a, t) { return a + (t.type === 'chi' ? t.amount : 0); }, 0);
    var monthSpent = Object.keys(spend).reduce(function (a, k) { return a + spend[k]; }, 0);
    var billHTML = dayBills.map(function (b) {
      // Kỳ đang chờ trả thì có nút Đã trả; kỳ sau nữa chỉ ghi để biết trước
      if (b.nextDue === sel) return billRow(b);
      var amt = billAmount(b);
      return '<div class="rem"><span>Hoá đơn <b>' + esc(b.name) + '</b>' + (amt ? ' · ~<span class="num">' + money(amt) + ' đ</span>' : '') + '</span></div>';
    }).join('');

    return monthHeader(monthLabel(ym), 'cal-month') +
      '<p class="lead">Chi cả tháng: <b class="num" style="color:var(--fg)">' + money(monthSpent) + ' đ</b>. Ô ngày ghi số tiền đã chi.</p>' +
      '<p class="legend"><span><i class="dot"></i>Việc</span><span><i class="dot ok"></i>Việc đã xong</span><span><i class="dot ev"></i>Lịch hẹn</span><span><i class="dot bill"></i>Hoá đơn</span></p>' +
      '<section class="card cal" aria-label="Lịch ' + esc(monthLabel(ym)) + '"><div class="cal-grid">' + cells + '</div></section>' +
      '<section class="card"><h2>' + esc(dayLabel(sel)) + (daySpent ? '<span class="num muted">Chi ' + money(daySpent) + ' đ</span>' : '') + '</h2>' +
        dayEv.map(eventRow).join('') + billHTML +
        dayTasks.map(function (t) { return taskRow(t, {}); }).join('') +
        dayTx.map(function (t) { return txRow(t, false); }).join('') +
        (!dayEv.length && !dayBills.length && !dayTasks.length && !dayTx.length ? '<p class="lead">Ngày này chưa có lịch hẹn, việc hay khoản thu chi nào.</p>' : '') +
        '<div class="row3"><button class="btn ghost" data-action="event-new" data-date="' + sel + '">Lịch hẹn</button>' +
        '<button class="btn ghost" data-action="task-new" data-due="' + sel + '">Việc</button>' +
        '<button class="btn ghost" data-action="add" data-date="' + sel + '">Thu chi</button></div>' +
      '</section>';
  }

  // ---------- Tab Việc ----------
  function viewTasks() {
    var today = todayISO();
    var f = ui.taskFilter;
    var openCount = function (tag) { return S.tasks.filter(function (t) { return isOpen(t) && (!tag || t.tag === tag); }).length; };
    var chips = [['all', 'Tất cả', openCount()], ['work', 'Công việc', openCount('work')], ['personal', 'Cá nhân', openCount('personal')],
      ['home', 'Việc nhà', openCount('home')], ['shop', 'Mua sắm', S.shopping.filter(function (i) { return i.status === 'need'; }).length]]
      .map(function (c) {
        return '<button class="chip" data-action="task-filter" data-f="' + c[0] + '" aria-pressed="' + (f === c[0]) + '">' + c[1] + (c[2] ? ' <span class="cnt">' + c[2] + '</span>' : '') + '</button>';
      }).join('');
    var head = topBar(f === 'shop' ? 'Mua sắm' : 'Việc', null,
      '<button class="icon-btn" data-action="' + (f === 'shop' ? 'shop-focus' : 'task-new') + '" aria-label="' + (f === 'shop' ? 'Thêm món cần mua' : 'Thêm việc') + '">' + I.small + '</button>') +
      '<div class="chips scroll" role="group" aria-label="Lọc việc">' + chips + '</div>';
    if (f === 'shop') return head + viewShopping();

    var list = S.tasks.filter(function (t) { return f === 'all' || t.tag === f; });
    var open = list.filter(isOpen).sort(taskSort);
    var groups = [
      ['Quá hạn', open.filter(function (t) { return t.due && t.due < today; })],
      ['Hôm nay', open.filter(function (t) { return t.due === today; })],
      ['Sắp tới', open.filter(function (t) { return t.due && t.due > today; })],
      ['Chưa có hạn', open.filter(function (t) { return !t.due; })]
    ];
    var html = groups.filter(function (g) { return g[1].length; }).map(function (g) {
      return '<section class="card"><h2>' + g[0] + '<span class="num muted">' + g[1].length + '</span></h2>' +
        g[1].map(function (t) { return taskRow(t, { hideTag: f !== 'all', later: g[0] === 'Quá hạn' }); }).join('') + '</section>';
    }).join('');
    var done = list.filter(function (t) { return !isOpen(t); }).sort(function (a, b) { return (b.doneAt || 0) - (a.doneAt || 0); });
    if (!open.length) html = '<section class="card">' + emptyBox(list.length ? 'Đã xong hết việc. Tuyệt!' : 'Chưa có việc nào. Ghi việc cần làm, đặt hạn và mức ưu tiên.', '<button class="btn ghost" data-action="task-new">Thêm việc</button>') + '</section>';
    if (done.length) {
      html += '<section class="card"><h2>Đã xong<button class="link-btn" data-action="toggle-done">' + (ui.showDone ? 'Ẩn' : 'Hiện ' + Math.min(done.length, 30)) + '</button></h2>' +
        (ui.showDone ? done.slice(0, 30).map(function (t) { return taskRow(t, { hideTag: f !== 'all' }); }).join('') : '') + '</section>';
    }
    return head + html;
  }

  function viewShopping() {
    var need = S.shopping.filter(function (i) { return i.status === 'need'; });
    var pend = pendingShop();
    var since = addDays(todayISO(), -14);
    var bought = S.shopping.filter(function (i) { return i.status === 'bought' && i.boughtOn >= since; })
      .sort(function (a, b) { return a.boughtOn < b.boughtOn ? 1 : -1; });
    var html = '<form class="shop-add" id="shopadd"><label class="sr" for="shop-new">Thêm món cần mua</label>' +
      '<input id="shop-new" autocomplete="off" maxlength="300" placeholder="Ví dụ: thịt heo, rau muống, 2 sữa tươi">' +
      '<button class="btn" type="submit">Thêm</button></form>';
    if (pend.length) {
      var est = pend.reduce(function (a, it) { return a + estOf(it); }, 0);
      html += '<section class="pend" aria-label="Món đã mua chưa ghi chi"><div><b>Đã mua ' + pend.length + ' món</b>' + (est ? ' · Ước tính <span class="num">' + money(est) + ' đ</span>' : '') +
        '<div class="sub">' + esc(cut(pend.map(function (i) { return i.name; }).join(', '), 90)) + '</div></div>' +
        '<button class="btn" data-action="shop-log">Ghi chi</button></section>';
    }
    var gids = [];
    S.groups.forEach(function (g) { if (need.some(function (i) { return i.group === g.id; })) gids.push(g.id); });
    need.forEach(function (i) { if (gids.indexOf(i.group) < 0 && !byId(S.groups, i.group)) gids.push(i.group); });
    if (!need.length) html += '<section class="card">' + emptyBox('Chưa có món nào cần mua. Gõ tên món ở ô trên, nhiều món cách nhau bằng dấu phẩy.') + '</section>';
    gids.forEach(function (gid) {
      var g = groupOf(gid), items = need.filter(function (i) { return groupOf(i.group).id === g.id; });
      var est = items.reduce(function (a, it) { return a + estOf(it); }, 0);
      html += '<section class="card"><h2><span>' + esc(g.name) + ' <span class="tag sm" style="background:' + catOf(g.cat).color + '">' + esc(g.cat) + '</span></span>' +
        (est ? '<span class="num muted">~' + money(est) + ' đ</span>' : '') + '</h2>' +
        items.map(shopRow).join('') + '</section>';
    });
    if (bought.length) {
      html += '<section class="card"><h2>Mua gần đây<span class="num muted">14 ngày</span></h2>' + bought.map(shopRow).join('') + '</section>';
    }
    html += '<button class="link-btn center" data-action="go" data-view="settings">Quản lý nhóm hàng</button>';
    return html;
  }

  function shopRow(it) {
    var done = it.status === 'bought', sub = [];
    if (it.qty > 1) sub.push('× ' + it.qty);
    if (it.price) sub.push('~' + money(estOf(it)) + ' đ');
    if (done) {
      sub.unshift(shortDate(it.boughtOn));
      sub.push(it.expenseId ? 'đã ghi chi' : it.choice === 'skip' ? 'không ghi chi' : 'chưa ghi chi');
    }
    return '<div class="task-row' + (done ? ' done' : '') + '">' +
      '<button class="check" data-action="shop-toggle" data-id="' + esc(it.id) + '" aria-pressed="' + done + '" aria-label="' + (done ? 'Bỏ đánh dấu đã mua: ' : 'Đánh dấu đã mua: ') + esc(it.name) + '">' + (done ? I.check : '') + '</button>' +
      '<button class="task-main" data-action="shop-edit" data-id="' + esc(it.id) + '"><span class="t">' + esc(it.name) + '</span>' + (sub.length ? '<span class="sub">' + esc(sub.join(' · ')) + '</span>' : '') + '</button>' +
      (done ? '<button class="mini-btn" data-action="shop-again" data-id="' + esc(it.id) + '">Mua lại</button>' : '') +
      '</div>';
  }

  // ---------- Form Việc ----------
  function kindSeg(cur) {
    return '<div class="seg seg5" role="group" aria-label="Loại cần thêm">' + [['expense', 'Thu chi'], ['task', 'Việc'], ['event', 'Lịch hẹn'], ['shop', 'Mua sắm'], ['food', 'Món ăn']].map(function (k) {
      return '<button type="button" data-action="add-kind" data-k="' + k[0] + '" aria-pressed="' + (cur === k[0]) + '">' + k[1] + '</button>';
    }).join('') + '</div>';
  }

  function viewTaskForm() {
    var d = ui.tdraft, e = ui.errors, isEdit = !d.isNew;
    var tagBtns = Object.keys(TAGS).map(function (k) {
      return '<button type="button" data-action="t-set" data-f="tag" data-v="' + k + '" aria-pressed="' + (d.tag === k) + '">' + TAGS[k] + '</button>';
    }).join('');
    var prioBtns = [1, 2, 3].map(function (p) {
      return '<button type="button" class="pr' + p + '" data-action="t-set" data-f="priority" data-v="' + p + '" aria-pressed="' + (+d.priority === p) + '">' + PRIO[p] + '</button>';
    }).join('');
    var today = todayISO();
    var dueChips = [['Hôm nay', today], ['Ngày mai', addDays(today, 1)], ['Không hạn', '']].map(function (c) {
      return '<button type="button" class="chip" data-action="t-set" data-f="due" data-v="' + c[1] + '" aria-pressed="' + (d.due === c[1]) + '">' + c[0] + '</button>';
    }).join('');
    var repOpts = REPEATS.map(function (r) { return '<option value="' + r[0] + '"' + (d.repeat === r[0] ? ' selected' : '') + '>' + r[1] + '</option>'; }).join('');
    var catOpts = SPEND_CATS.map(function (k) { return '<option value="' + k + '"' + (d.costCat === k ? ' selected' : '') + '>' + k + ' · ' + esc(catOf(k).name) + '</option>'; }).join('');
    var orig = byId(S.tasks, d.id), ex = orig && orig.expenseId ? byId(S.expenses, orig.expenseId) : null;
    var confirm = ui.confirmDelete
      ? '<div class="confirm" role="alert"><span>Xoá việc “' + esc(d.title) + '”' + (attsOf('task', d.id).length ? ' cùng ' + attsOf('task', d.id).length + ' tệp đính kèm' : '') + '? Không thể hoàn tác.</span>' +
        '<div class="row"><button type="button" class="btn ghost" data-action="cancel-delete">Giữ lại</button>' +
        '<button type="button" class="btn danger solid" data-action="task-delete">Xoá</button></div></div>' : '';

    return topBar(isEdit ? 'Sửa việc' : 'Thêm việc', '<button class="icon-btn" data-action="close-form" aria-label="Đóng">' + I.close + '</button>') +
      '<form class="form" id="taskform" novalidate>' +
        (isEdit ? '' : kindSeg('task')) +
        '<label class="field" for="t-title">Tên việc' +
          '<input id="t-title" maxlength="140" autocomplete="off" placeholder="Ví dụ: Báo cáo sản lượng nước tháng 10" value="' + esc(d.title) + '" data-tinput="title"' + (e.title ? ' aria-invalid="true"' : '') + '>' +
          (e.title ? '<span class="err">' + e.title + '</span>' : '') + '</label>' +
        '<div class="field"><span>Thẻ</span><div class="seg seg3" role="group" aria-label="Thẻ">' + tagBtns + '</div></div>' +
        '<div class="field"><span>Mức ưu tiên</span><div class="seg seg3 prio" role="group" aria-label="Mức ưu tiên">' + prioBtns + '</div></div>' +
        '<div class="field"><span>Hạn</span><div class="chips">' + dueChips + '</div>' +
          '<div class="row2">' + pickField('date', 't-due', d.due, 'aria-label="Ngày hạn" data-tinput="due"', e.due) +
          pickField('time', 't-time', d.time, 'aria-label="Giờ (không bắt buộc)" data-tinput="time"') + '</div>' +
          (e.due ? '<span class="err">' + e.due + '</span>' : '') + '</div>' +
        '<label class="field" for="t-repeat">Lặp lại' +
          '<select id="t-repeat" data-tinput="repeat">' + repOpts + '</select>' +
          (d.repeat && d.due ? '<span class="hint">' + esc(repeatText({ repeat: d.repeat, due: d.repeat === 'monthEnd' ? d.due : d.due, repeatDay: +d.due.slice(8, 10) })) + '. Tích xong thì app tự đặt lần tới.</span>' : '') + '</label>' +
        '<label class="field" for="t-notes">Ghi chú' +
          '<textarea id="t-notes" rows="3" maxlength="2000" data-tinput="notes">' + esc(d.notes) + '</textarea></label>' +
        '<div class="field"><span>Chi phí dự kiến (không bắt buộc)</span>' +
          '<div class="row2"><input id="t-cost" class="num" inputmode="numeric" autocomplete="off" placeholder="0 đ" aria-label="Chi phí dự kiến" value="' + (d.cost ? money(+d.cost) : '') + '" data-tinput="cost"' + (e.cost ? ' aria-invalid="true"' : '') + '>' +
          '<select id="t-costcat" aria-label="Danh mục chi" data-tinput="costCat">' + catOpts + '</select></div>' +
          (e.cost ? '<span class="err">' + e.cost + '</span>' : '<span class="hint">Có chi phí thì khi tích xong, app hỏi ghi thành khoản chi.</span>') + '</div>' +
        attachBlock('task', d.id, 'Tài liệu, ảnh đính kèm') +
        (ex ? '<p class="src">Đã ghi chi ' + money(ex.amount) + ' đ ngày ' + shortDate(ex.date) + '.</p>' : '') +
        '<div class="form-actions">' +
          '<button type="submit" class="btn">' + (isEdit ? 'Lưu thay đổi' : 'Lưu việc') + '</button>' +
          (isEdit && orig ? '<button type="button" class="btn ghost" data-action="task-toggle" data-id="' + esc(d.id) + '" data-from="form">' + (isOpen(orig) ? 'Đánh dấu đã xong' : 'Chuyển về chưa xong') + '</button>' : '') +
          (isEdit && orig && isOpen(orig) ? '<button type="button" class="btn ghost with-icon" data-action="focus-task" data-id="' + esc(d.id) + '">' + I.focus + 'Tập trung vào việc này</button>' : '') +
          (isEdit && !ui.confirmDelete ? '<button type="button" class="btn danger" data-action="ask-delete">Xoá việc này</button>' : '') +
          confirm +
        '</div></form>';
  }

  // ---------- Form món cần mua ----------
  function viewShopItem() {
    var d = ui.sdraft, e = ui.errors;
    var opts = S.groups.filter(function (g) { return !g.hidden || g.id === d.group; }).map(function (g) {
      return '<option value="' + esc(g.id) + '"' + (d.group === g.id ? ' selected' : '') + '>' + esc(g.name) + ' (' + esc(g.cat) + ')</option>';
    }).join('') + '<option value="__new"' + (d.group === '__new' ? ' selected' : '') + '>+ Nhóm mới…</option>';
    var catOpts = SPEND_CATS.map(function (k) { return '<option value="' + k + '"' + (d.newCat === k ? ' selected' : '') + '>' + k + ' · ' + esc(catOf(k).name) + '</option>'; }).join('');
    var confirm = ui.confirmDelete
      ? '<div class="confirm" role="alert"><span>Xoá “' + esc(d.name) + '” khỏi danh sách?</span>' +
        '<div class="row"><button type="button" class="btn ghost" data-action="cancel-delete">Giữ lại</button>' +
        '<button type="button" class="btn danger solid" data-action="shop-delete">Xoá</button></div></div>' : '';
    return topBar('Sửa món', '<button class="icon-btn" data-action="close-form" aria-label="Đóng">' + I.close + '</button>') +
      '<form class="form" id="shopform" novalidate>' +
        '<label class="field" for="s-name">Tên món<input id="s-name" maxlength="80" autocomplete="off" value="' + esc(d.name) + '" data-sinput="name"' + (e.name ? ' aria-invalid="true"' : '') + '>' +
          (e.name ? '<span class="err">' + e.name + '</span>' : '') + '</label>' +
        '<div class="row2"><label class="field" for="s-qty">Số lượng<input id="s-qty" inputmode="numeric" class="num" value="' + esc(d.qty) + '" data-sinput="qty"></label>' +
        '<label class="field" for="s-price">Giá ước tính 1 món<input id="s-price" inputmode="numeric" class="num" placeholder="0 đ" value="' + (d.price ? money(+d.price) : '') + '" data-sinput="price"></label></div>' +
        '<label class="field" for="s-group">Nhóm hàng<select id="s-group" data-sinput="group">' + opts + '</select>' +
          '<span class="hint">Đổi nhóm thì lần sau app tự xếp món này vào nhóm mới.</span></label>' +
        (d.group === '__new' ? '<div class="row2"><label class="field" for="s-gname">Tên nhóm mới<input id="s-gname" maxlength="40" value="' + esc(d.newName) + '" data-sinput="newName"' + (e.newName ? ' aria-invalid="true"' : '') + '></label>' +
          '<label class="field" for="s-gcat">Ghi chi vào<select id="s-gcat" data-sinput="newCat">' + catOpts + '</select></label></div>' +
          (e.newName ? '<span class="err">' + e.newName + '</span>' : '') : '') +
        '<div class="form-actions"><button type="submit" class="btn">Lưu</button>' +
          (!ui.confirmDelete ? '<button type="button" class="btn danger" data-action="ask-delete">Xoá món này</button>' : '') + confirm + '</div>' +
      '</form>';
  }

  // ---------- Form ghi nhanh khoản thu chi ----------
  function viewForm() {
    var d = ui.draft, e = ui.errors, isEdit = !d.isNew;
    var shown = SPEND_CATS.slice();
    if (d.cat && CATS[d.cat] && CATS[d.cat].hidden && shown.indexOf(d.cat) < 0) shown.push(d.cat);
    shown.push('+');
    var catBtns = '<div class="cats" role="group" aria-label="Danh mục">' + shown.map(function (k) {
      return '<button type="button" class="cat" data-action="cat" data-cat="' + esc(k) + '" aria-pressed="' + (d.cat === k) + '">' +
        '<b style="color:' + catOf(k).color + '">' + esc(k) + '</b>' + esc(catOf(k).short || catOf(k).name) + '</button>';
    }).join('') + '</div>';
    var amountShown = d.amountText || (d.amount ? money(+d.amount) : '');
    var today = todayISO(), yest = addDays(today, -1);
    var src = '';
    if (d.source === 'shopping') src = 'Từ Mua sắm: ' + d.sourceIds.length + ' món';
    else if (d.source === 'task') { var tk = byId(S.tasks, d.sourceIds[0]); src = 'Từ việc: ' + (tk ? tk.title : '(đã xoá)'); }
    else if (d.source === 'bill') { var bl = byId(S.bills, d.sourceIds[0]); src = 'Hoá đơn định kỳ: ' + (bl ? bl.name + (d.isNew ? ' · kỳ hạn ' + shortDate(bl.nextDue) + '. Lưu xong app chuyển sang kỳ sau.' : '') : '(đã xoá)'); }
    var reimb = CATS[d.cat] && CATS[d.cat].reimbursable;
    var confirm = ui.confirmDelete
      ? '<div class="confirm" role="alert"><span>Xoá khoản “' + esc(d.content || catOf(d.cat).name) + '”? Không thể hoàn tác.</span>' +
        '<div class="row"><button type="button" class="btn ghost" data-action="cancel-delete">Giữ lại</button>' +
        '<button type="button" class="btn danger solid" data-action="do-delete">Xoá</button></div></div>' : '';

    return topBar(isEdit ? 'Sửa khoản' : 'Ghi nhanh', '<button class="icon-btn" data-action="close-form" aria-label="Đóng">' + I.close + '</button>') +
      '<form class="form" id="txform" novalidate>' +
        (!isEdit && d.source === 'manual' ? kindSeg('expense') : '') +
        (src ? '<p class="src">' + esc(src) + '</p>' : '') +
        '<label class="field" for="f-amount">Số tiền (đồng)' +
          '<input id="f-amount" class="amount num" inputmode="decimal" autocomplete="off" placeholder="0" value="' + esc(amountShown) + '" data-input="amount"' + (e.amount ? ' aria-invalid="true" aria-describedby="e-amount"' : '') + '>' +
          (e.amount ? '<span class="err" id="e-amount">' + e.amount + '</span>' : '') + '</label>' +
        '<div class="quick" role="group" aria-label="Gõ nhanh số tiền">' +
          '<button type="button" data-action="amt" data-op="000">000</button>' +
          '<button type="button" data-action="amt" data-op="k">× nghìn</button>' +
          '<button type="button" data-action="amt" data-op="m">× triệu</button></div>' +
        '<div class="field"><span>Danh mục (KH)</span>' + catBtns + (e.cat ? '<span class="err">' + e.cat + '</span>' : '') + '</div>' +
        '<label class="field" for="f-content">Nội dung' +
          '<input id="f-content" maxlength="120" autocomplete="off" placeholder="Không bắt buộc. Ví dụ: Cafe, đổ xăng" value="' + esc(d.content) + '" data-input="content"></label>' +
        '<div id="sugg" class="sugg" aria-live="polite">' + suggHTML() + '</div>' +
        '<div class="field"><span>Ngày</span><div class="chips">' +
          '<button type="button" class="chip" data-action="f-date" data-v="' + today + '" aria-pressed="' + (d.date === today) + '">Hôm nay</button>' +
          '<button type="button" class="chip" data-action="f-date" data-v="' + yest + '" aria-pressed="' + (d.date === yest) + '">Hôm qua</button>' +
          pickField('date', 'f-date', d.date, 'aria-label="Chọn ngày khác" data-input="date"', e.date) + '</div>' +
          (e.date ? '<span class="err">' + e.date + '</span>' : '') + '</div>' +
        (reimb ? '<label class="check-line"><input type="checkbox" data-input="reimbursed"' + (d.reimbursed ? ' checked' : '') + '> Công ty đã hoàn tiền khoản này</label>' : '') +
        '<label class="field" for="f-note">Ghi chú thêm (không bắt buộc)' +
          '<input id="f-note" maxlength="200" autocomplete="off" value="' + esc(d.note) + '" data-input="note"></label>' +
        attachBlock('expense', d.id, 'Ảnh hoá đơn, chứng từ') +
        '<div class="form-actions">' +
          '<button type="submit" class="btn">' + (isEdit ? 'Lưu thay đổi' : 'Lưu') + '</button>' +
          (isEdit && !ui.confirmDelete ? '<button type="button" class="btn danger" data-action="ask-delete">Xoá khoản này</button>' : '') +
          confirm +
        '</div></form>';
  }

  // Gợi ý nội dung cũ: chọn là điền luôn danh mục và số tiền hay dùng
  var suggList = [];
  function suggHTML() {
    var d = ui.draft, q = fold(d.content || '');
    suggList = [];
    if (!q) return '';
    var seen = {};
    S.expenses.slice().sort(sortDesc).some(function (t) {
      var f = fold(t.content);
      if (seen[f] || f === q || f.indexOf(q) < 0) return false;
      seen[f] = 1; suggList.push(t);
      return suggList.length >= 5;
    });
    return suggList.map(function (t, i) {
      return '<button type="button" class="chip" data-action="pick-sugg" data-i="' + i + '">' + esc(t.content) + ' <span class="muted num">' + t.cat + ' · ' + money(t.amount) + '</span></button>';
    }).join('');
  }

  // ---------- Form lịch hẹn ----------
  function viewEventForm() {
    var d = ui.edraft, e = ui.errors, isEdit = !d.isNew, today = todayISO();
    var dayChips = [['Hôm nay', today], ['Ngày mai', addDays(today, 1)]].map(function (c) {
      return '<button type="button" class="chip" data-action="e-set" data-f="date" data-v="' + c[1] + '" aria-pressed="' + (d.date === c[1]) + '">' + c[0] + '</button>';
    }).join('');
    var confirm = ui.confirmDelete
      ? '<div class="confirm" role="alert"><span>Xoá lịch hẹn “' + esc(d.title) + '”' + (d.repeat ? ' và tất cả các lần lặp lại' : '') + '? Không thể hoàn tác.</span>' +
        '<div class="row"><button type="button" class="btn ghost" data-action="cancel-delete">Giữ lại</button>' +
        '<button type="button" class="btn danger solid" data-action="event-delete">Xoá</button></div></div>' : '';
    return topBar(isEdit ? 'Sửa lịch hẹn' : 'Thêm lịch hẹn', '<button class="icon-btn" data-action="close-form" aria-label="Đóng">' + I.close + '</button>') +
      '<form class="form" id="eventform" novalidate>' +
        (isEdit ? '' : kindSeg('event')) +
        '<label class="field" for="e-title">Tên lịch hẹn' +
          '<input id="e-title" maxlength="140" autocomplete="off" placeholder="Ví dụ: Họp giao ban, khám răng cho con" value="' + esc(d.title) + '" data-einput="title"' + (e.title ? ' aria-invalid="true"' : '') + '>' +
          (e.title ? '<span class="err">' + e.title + '</span>' : '') + '</label>' +
        '<div class="field"><span>Ngày</span><div class="chips">' + dayChips +
          pickField('date', 'e-date', d.date, 'aria-label="Chọn ngày" data-einput="date"', e.date) + '</div>' +
          (e.date ? '<span class="err">' + e.date + '</span>' : '') + '</div>' +
        '<label class="check-line"><input type="checkbox" data-einput="allDay"' + (d.allDay ? ' checked' : '') + '> Cả ngày (không có giờ cụ thể)</label>' +
        (d.allDay ? '' : '<div class="field"><span>Giờ bắt đầu – kết thúc</span><div class="row2">' +
          pickField('time', 'e-start', d.start, 'aria-label="Giờ bắt đầu" data-einput="start"', e.start) +
          pickField('time', 'e-end', d.end, 'aria-label="Giờ kết thúc (không bắt buộc)" data-einput="end"') + '</div>' +
          (e.start ? '<span class="err">' + e.start + '</span>' : '<span class="hint">Giờ kết thúc không bắt buộc.</span>') + '</div>') +
        '<label class="field" for="e-place">Địa điểm (không bắt buộc)' +
          '<input id="e-place" maxlength="120" autocomplete="off" placeholder="Ví dụ: Phòng họp tầng 2" value="' + esc(d.place) + '" data-einput="place"></label>' +
        '<div class="row2"><label class="field" for="e-repeat">Lặp lại<select id="e-repeat" data-einput="repeat">' + options(EVENT_REPEATS, d.repeat) + '</select></label>' +
          '<label class="field" for="e-remind">Nhắc<select id="e-remind" data-einput="remind">' + options(EVENT_REMIND, d.remind) + '</select></label></div>' +
        (d.repeat && validDate(d.date) ? '<span class="hint">' + esc(d.repeat === 'week' ? 'Mỗi ' + WEEKDAYS[parseISO(d.date).getDay()] : d.repeat === 'month' ? 'Ngày ' + (+d.date.slice(8, 10)) + ' hằng tháng' : 'Ngày ' + shortDate(d.date) + ' hằng năm') + ', bắt đầu từ ' + pickText('date', d.date) + '.</span>' : '') +
        '<label class="field" for="e-notes">Ghi chú' +
          '<textarea id="e-notes" rows="3" maxlength="2000" data-einput="notes">' + esc(d.notes) + '</textarea></label>' +
        attachBlock('event', d.id, 'Giấy mời, tài liệu đính kèm') +
        '<div class="form-actions">' +
          '<button type="submit" class="btn">' + (isEdit ? 'Lưu thay đổi' : 'Lưu lịch hẹn') + '</button>' +
          (isEdit && !ui.confirmDelete ? '<button type="button" class="btn danger" data-action="ask-delete">Xoá lịch hẹn này</button>' : '') +
          confirm +
        '</div></form>';
  }

  // ---------- Form hoá đơn định kỳ ----------
  function viewBillForm() {
    var d = ui.bdraft, e = ui.errors, isEdit = !d.isNew;
    var catOpts = SPEND_CATS.concat(CATS[d.cat] && SPEND_CATS.indexOf(d.cat) < 0 ? [d.cat] : []).map(function (k) {
      return '<option value="' + esc(k) + '"' + (d.cat === k ? ' selected' : '') + '>' + esc(k) + ' · ' + esc(catOf(k).name) + '</option>';
    }).join('');
    var presets = isEdit ? '' : '<div class="chips">' + BILL_PRESETS.map(function (b, i) {
      return '<button type="button" class="chip" data-action="b-preset" data-i="' + i + '" aria-pressed="' + (d.name === b[0]) + '">' + b[0] + '</button>';
    }).join('') + '</div>';
    var paid = isEdit ? S.expenses.filter(function (t) { return t.source === 'bill' && t.sourceIds[0] === d.id; }).sort(sortDesc).slice(0, 6) : [];
    var confirm = ui.confirmDelete
      ? '<div class="confirm" role="alert"><span>Xoá hoá đơn “' + esc(d.name) + '”? Các khoản đã ghi chi trước đây vẫn giữ trong sổ.</span>' +
        '<div class="row"><button type="button" class="btn ghost" data-action="cancel-delete">Giữ lại</button>' +
        '<button type="button" class="btn danger solid" data-action="bill-delete">Xoá</button></div></div>' : '';
    return topBar(isEdit ? 'Sửa hoá đơn' : 'Thêm hoá đơn', '<button class="icon-btn" data-action="close-form" aria-label="Đóng">' + I.close + '</button>') +
      '<form class="form" id="billform" novalidate>' +
        '<label class="field" for="b-name">Tên hoá đơn' + presets +
          '<input id="b-name" maxlength="60" autocomplete="off" placeholder="Ví dụ: Tiền điện" value="' + esc(d.name) + '" data-binput="name"' + (e.name ? ' aria-invalid="true"' : '') + '>' +
          (e.name ? '<span class="err">' + e.name + '</span>' : '') + '</label>' +
        '<div class="row2"><label class="field" for="b-amount">Số tiền mỗi kỳ (ước tính)' +
          '<input id="b-amount" class="num" inputmode="numeric" autocomplete="off" placeholder="0 đ" value="' + (d.amount ? money(+d.amount) : '') + '" data-binput="amount"' + (e.amount ? ' aria-invalid="true"' : '') + '></label>' +
          '<label class="field" for="b-cat">Ghi chi vào<select id="b-cat" data-binput="cat">' + catOpts + '</select></label></div>' +
        (e.amount ? '<span class="err">' + e.amount + '</span>' : '<span class="hint">Hoá đơn thay đổi mỗi kỳ (điện, nước): lúc trả sửa lại số thật, kỳ sau app gợi ý theo số lần trước.</span>') +
        '<div class="field"><span>Hạn trả kỳ tới</span>' + pickField('date', 'b-due', d.nextDue, 'aria-label="Hạn trả kỳ tới" data-binput="nextDue"', e.nextDue) +
          (e.nextDue ? '<span class="err">' + e.nextDue + '</span>' : '') + '</div>' +
        '<div class="row2"><label class="field" for="b-cycle">Chu kỳ<select id="b-cycle" data-binput="cycle">' + options(BILL_CYCLES, d.cycle) + '</select></label>' +
          '<label class="field" for="b-remind">Nhắc<select id="b-remind" data-binput="remindDays">' + options(BILL_REMIND, d.remindDays) + '</select></label></div>' +
        '<label class="field" for="b-notes">Ghi chú (mã khách hàng, cách trả…)' +
          '<input id="b-notes" maxlength="200" autocomplete="off" value="' + esc(d.notes) + '" data-binput="notes"></label>' +
        (isEdit ? '<label class="check-line"><input type="checkbox" data-binput="paused"' + (d.paused ? ' checked' : '') + '> Tạm dừng (không nhắc nữa)</label>' : '') +
        (paid.length ? '<div class="field"><span>Đã trả gần đây</span><div>' + paid.map(function (t) { return txRow(t, true); }).join('') + '</div></div>' : '') +
        '<div class="form-actions">' +
          '<button type="submit" class="btn">' + (isEdit ? 'Lưu thay đổi' : 'Lưu hoá đơn') + '</button>' +
          (isEdit && !d.paused ? '<button type="button" class="btn ghost" data-action="bill-skip">Bỏ qua kỳ này (không ghi chi)</button>' : '') +
          (isEdit && !ui.confirmDelete ? '<button type="button" class="btn danger" data-action="ask-delete">Xoá hoá đơn này</button>' : '') +
          confirm +
        '</div></form>';
  }

  // ---------- Tiền > Hoá đơn ----------
  function viewBills() {
    var act = S.bills.filter(function (b) { return b.active; }).sort(function (a, b) { return a.nextDue < b.nextDue ? -1 : a.nextDue > b.nextDue ? 1 : 0; });
    var off = S.bills.filter(function (b) { return !b.active; });
    var ym = monthOf(todayISO());
    var perMonth = act.reduce(function (a, b) { return a + billAmount(b) / (+b.cycle || 1); }, 0);
    var paid = S.expenses.filter(function (t) { return t.source === 'bill' && monthOf(t.date) === ym; }).sort(sortDesc);
    var paidSum = paid.reduce(function (a, t) { return a + t.amount; }, 0);
    return '<header class="top"><span style="width:44px"></span><h1>Hoá đơn định kỳ</h1>' +
        '<button class="icon-btn" data-action="bill-new" aria-label="Thêm hoá đơn">' + I.small + '</button></header>' +
      (act.length ? '<p class="lead">Trung bình khoảng <b class="num" style="color:var(--fg)">' + money(perMonth) + ' đ</b> mỗi tháng. Bấm <b>Đã trả</b> để ghi chi, app tự chuyển sang kỳ sau.</p>' : '') +
      (act.length ? '<section class="card"><h2>Sắp đến hạn<span class="num muted">' + act.length + '</span></h2>' + act.map(billRow).join('') + '</section>'
        : '<section class="card">' + emptyBox('Chưa có hoá đơn định kỳ nào. Thêm tiền điện, nước, internet, học phí… để app nhắc trước hạn.', '<button class="btn ghost" data-action="bill-new">Thêm hoá đơn</button>') + '</section>') +
      (off.length ? '<section class="card"><h2>Tạm dừng<span class="num muted">' + off.length + '</span></h2>' + off.map(billRow).join('') + '</section>' : '') +
      (paid.length ? '<section class="card"><h2>Đã trả tháng này<span class="num muted">' + money(paidSum) + ' đ</span></h2>' + paid.map(function (t) { return txRow(t, true); }).join('') + '</section>' : '');
  }

  // ---------- Tập trung ----------
  function viewFocus() {
    var r = S.settings.focusRun, today = todayISO();
    var list = focusOn(today), mins = sumMin(list);
    var week = 0;
    for (var i = 0; i < 7; i++) week += sumMin(focusOn(addDays(today, -i)));
    var body;
    if (r) {
      var total = (r.phase === 'work' ? r.work : r.brk) * 60000, left = focusLeft(r), t = r.taskId ? byId(S.tasks, r.taskId) : null;
      var paused = r.pausedLeft != null;
      body = '<section class="focus-box' + (r.phase === 'break' ? ' rest' : '') + '">' +
        '<div class="lbl">' + (r.phase === 'work' ? 'Đang làm · ' + r.work + ' phút' : 'Nghỉ ngắn · ' + r.brk + ' phút') + (paused ? ' · tạm dừng' : '') + '</div>' +
        '<div class="ring" id="focus-ring" style="--p:' + Math.round((1 - left / total) * 1000) / 10 + '" role="timer" aria-live="off"><span class="num" id="focus-clock">' + clock(left) + '</span></div>' +
        (t ? '<p class="ft">' + esc(t.title) + '</p>' : '') +
        '<div class="row2">' + (paused ? '<button class="btn" data-action="focus-resume">Tiếp tục</button>' : '<button class="btn ghost" data-action="focus-pause">Tạm dừng</button>') +
          '<button class="btn ghost" data-action="focus-stop">Kết thúc</button></div>' +
        (r.phase === 'break' ? '<button class="link-btn" data-action="focus-again">Bỏ nghỉ, làm phiên mới</button>' : '') +
        (t && r.phase === 'work' ? '<button class="link-btn" data-action="focus-done">Xong việc này</button>' : '') +
        '</section>';
    } else {
      var w = ui.focusWork || S.settings.focusWork || 60, br = ui.focusBreak || S.settings.focusBreak || 5;
      var open = S.tasks.filter(isOpen).sort(taskSort).slice(0, 60);
      if (ui.focusTask && !open.some(function (x) { return x.id === ui.focusTask; })) ui.focusTask = '';
      body = '<section class="card">' +
        '<label class="field" for="fo-task">Làm việc gì?<select id="fo-task" data-focus="task"><option value="">Không gắn với việc nào</option>' +
          open.map(function (x) { return '<option value="' + esc(x.id) + '"' + (ui.focusTask === x.id ? ' selected' : '') + '>' + esc(cut(x.title, 50)) + ' · ' + esc(dueText(x)) + '</option>'; }).join('') + '</select></label>' +
        '<div class="field"><span>Thời gian làm</span><div class="chips">' + FOCUS_WORK.map(function (m) {
          return '<button type="button" class="chip" data-action="focus-w" data-v="' + m + '" aria-pressed="' + (w === m) + '">' + m + ' phút</button>'; }).join('') + '</div></div>' +
        '<div class="field"><span>Nghỉ</span><div class="chips">' + FOCUS_BREAK.map(function (m) {
          return '<button type="button" class="chip" data-action="focus-b" data-v="' + m + '" aria-pressed="' + (br === m) + '">' + m + ' phút</button>'; }).join('') + '</div></div>' +
        '<button class="btn" data-action="focus-start">Bắt đầu ' + w + ' phút</button>' +
        '<p class="hint">Hết giờ app kêu, rung và báo (nếu đã bật thông báo). Tắt màn hình vẫn tính giờ đúng; mở lại app là thấy.</p>' +
        '</section>';
    }
    var rows = list.slice().sort(function (a, b) { return b.endedAt - a.endedAt; }).map(function (f) {
      var t = f.taskId ? byId(S.tasks, f.taskId) : null, end = new Date(f.endedAt);
      return '<div class="rem"><span>' + pad(end.getHours()) + ':' + pad(end.getMinutes()) + ' · ' + esc(t ? cut(t.title, 40) : 'Không gắn việc') + '</span><b class="num">' + f.minutes + ' phút</b></div>';
    }).join('');
    return topBar('Tập trung', '<button class="icon-btn" data-action="go" data-view="' + esc(ui.focusBack || 'today') + '" aria-label="Quay lại">' + I.prev + '</button>') + body +
      '<section class="card"><h2>Hôm nay<span class="num muted">' + minText(mins) + '</span></h2>' +
        (rows || '<p class="lead">Chưa có phiên nào hôm nay.</p>') +
        '<p class="lead">7 ngày qua: ' + minText(week) + '.</p></section>';
  }

  // ---------- Tab Tiền ----------
  function moneyNav() {
    var tabs = [['overview', 'Tổng quan'], ['list', 'Sổ thu chi'], ['budget', 'Ngân sách'], ['bills', 'Hoá đơn'], ['report', 'Báo cáo']];
    return '<nav class="subnav" aria-label="Mục trong tab Tiền">' + tabs.map(function (t) {
      return '<button data-action="money-tab" data-tab="' + t[0] + '"' + (ui.moneyTab === t[0] ? ' aria-current="page"' : '') + '>' + t[1] + '</button>';
    }).join('') + '</nav>';
  }
  function emptyMonth() {
    return emptyBox('Chưa có khoản thu chi nào trong ' + esc(monthLabel(ui.month).toLowerCase()) + '.', '<button class="btn" data-action="add">Thêm khoản đầu tiên</button>');
  }

  function viewOverview() {
    var list = itemsOfMonth(ui.month), s = totals(list), bud = budgetOf(ui.month);
    var show = ALL_SPEND.filter(function (k) { return !CATS[k].hidden || s[k]; });
    var maxCat = Math.max.apply(null, [1].concat(show.map(function (k) { return s[k]; })));
    var warnings = SPEND_CATS.map(function (k) { return budgetLine(k, s[k], bud[k]); }).filter(Boolean);
    var cats = show.map(function (k) {
      var pct = s.chi ? Math.round(s[k] / s.chi * 1000) / 10 : 0;
      var w = s[k] ? Math.max(2, s[k] / maxCat * 100) : 0;
      var lim = bud[k] ? ' / ' + money(bud[k]) : '';
      return '<div class="cat-row"><div class="t"><span>' + esc(k) + ' · ' + esc(catOf(k).name) + '</span>' +
        '<span class="num">' + money(s[k]) + lim + ' đ <span class="muted">(' + String(pct).replace('.', ',') + '%)</span></span></div>' +
        '<div class="bar" role="img" aria-label="' + esc(catOf(k).name) + ' ' + String(pct).replace('.', ',') + '% tổng chi"><span style="width:' + w + '%;background:' + catOf(k).color + '"></span></div></div>';
    }).join('');
    var recent = list.slice(0, 5).map(function (t) { return txRow(t, true); }).join('');
    var owed = owedList(), owedSum = owed.reduce(function (a, t) { return a + t.amount; }, 0);

    return monthHeader(monthLabel(ui.month)) +
      '<section class="hero" aria-label="Tóm tắt tháng">' +
        '<div><div class="lbl">Còn lại</div><div class="big num">' + money(s.con) + ' đ</div></div>' +
        '<div class="pair"><div><div class="lbl">Tổng thu (+)</div><b class="num">' + money(s.thu) + ' đ</b></div>' +
        '<div><div class="lbl">Tổng chi (−)</div><b class="num">' + money(s.chi) + ' đ</b></div></div>' +
      '</section>' +
      (owed.length ? '<section class="card owed"><h2>Công ty còn nợ<span class="num">' + money(owedSum) + ' đ</span></h2>' +
        '<p class="lead">' + owed.length + ' khoản mục T đang chờ công ty hoàn tiền.</p>' +
        '<button class="btn ghost" data-action="show-owed">Xem các khoản</button></section>' : '') +
      (warnings.length ? '<section class="alert" role="status" aria-label="Cảnh báo ngân sách">' + warnings.map(function (w) {
        return '<div>' + I.warn + '<span>' + esc(w) + '</span></div>'; }).join('') +
        '<button class="link-btn" data-action="money-tab" data-tab="budget">Xem ngân sách</button></section>' : '') +
      '<section class="card"><h2>Chi theo danh mục</h2>' + cats + '</section>' +
      '<section class="card"><h2>Gần đây' + (list.length ? '<button class="link-btn" data-action="money-tab" data-tab="list">Xem tất cả (' + list.length + ')</button>' : '') + '</h2>' +
        (list.length ? '<div>' + recent + '</div>' : emptyMonth()) +
      '</section>';
  }

  function listItems() {
    if (ui.filter === 'owed') return owedList();
    return itemsOfMonth(ui.month);
  }
  function listBody() {
    var list = listItems();
    var q = fold(ui.query);
    var shown = list.filter(function (t) {
      if (ui.filter === 'thu' && t.type !== 'thu') return false;
      if (ALL_SPEND.indexOf(ui.filter) >= 0 && t.cat !== ui.filter) return false;
      if (q && fold(t.content + ' ' + (t.note || '')).indexOf(q) < 0) return false;
      return true;
    });
    if (!list.length) return ui.filter === 'owed' ? emptyBox('Không còn khoản nào chờ hoàn tiền.') : emptyMonth();
    if (!shown.length) return emptyBox('Không có khoản nào khớp bộ lọc.', '<button class="btn ghost" data-action="clear-filter">Bỏ lọc</button>');

    var groups = '', curDay = null, buf = [], dayNet = 0;
    function flush() {
      if (!curDay) return;
      groups += '<div class="day-head"><b>' + esc(dayLabel(curDay)) + (ui.filter === 'owed' ? '/' + curDay.slice(0, 4) : '') + '</b><span class="num">' + (dayNet >= 0 ? '+' : '−') + money(Math.abs(dayNet)) + '</span></div>' + buf.join('');
    }
    shown.forEach(function (t) {
      if (t.date !== curDay) { flush(); curDay = t.date; buf = []; dayNet = 0; }
      buf.push(txRow(t, false));
      dayNet += t.type === 'thu' ? t.amount : -t.amount;
    });
    flush();
    return groups;
  }

  function viewList() {
    var owedMode = ui.filter === 'owed';
    var list = itemsOfMonth(ui.month), s = totals(list);
    var chipDefs = [['all', 'Tất cả'], ['thu', 'Thu']].concat(ALL_SPEND.filter(function (k) { return !CATS[k].hidden || s[k]; }).map(function (k) {
      return [k, k + ' · ' + (catOf(k).short || catOf(k).name)];
    }));
    if (owedList().length || owedMode) chipDefs.push(['owed', 'Chờ hoàn tiền']);
    var chips = chipDefs.map(function (c) {
      return '<button class="chip" data-action="filter" data-f="' + esc(c[0]) + '" aria-pressed="' + (ui.filter === c[0]) + '">' + esc(c[1]) + '</button>';
    }).join('');
    var owed = owedList(), owedSum = owed.reduce(function (a, t) { return a + t.amount; }, 0);
    return (owedMode ? topBar('Khoản chờ công ty hoàn tiền') : monthHeader('Sổ thu chi · ' + monthLabel(ui.month))) +
      '<label class="search">' + I.search +
        '<input id="q" type="search" placeholder="Tìm theo nội dung hoặc ghi chú" aria-label="Tìm theo nội dung hoặc ghi chú" value="' + esc(ui.query) + '" data-input="query"></label>' +
      '<div class="chips" role="group" aria-label="Lọc theo danh mục">' + chips + '</div>' +
      (owedMode
        ? (owed.length ? '<div class="mini two"><div>Tổng chờ hoàn<b class="num" style="color:var(--warn-fg)">' + money(owedSum) + ' đ</b></div><div>Số khoản<b class="num">' + owed.length + '</b></div></div>' +
          '<button class="btn ghost" data-action="ask-reimburse-all">Đánh dấu tất cả đã hoàn</button>' : '')
        : '<div class="mini"><div>Thu<b class="num" style="color:var(--in)">' + money(s.thu) + '</b></div>' +
          '<div>Chi<b class="num" style="color:var(--out)">' + money(s.chi) + '</b></div>' +
          '<div>Còn lại<b class="num">' + money(s.con) + '</b></div></div>') +
      '<section class="card" style="gap:0" id="list-body" aria-label="Danh sách khoản thu chi">' + listBody() + '</section>' +
      (list.length || owedMode ? '<p class="lead center">Chạm vào một dòng để sửa hoặc xoá.</p>' : '');
  }

  function viewBudget() {
    var list = itemsOfMonth(ui.month), s = totals(list), bud = budgetOf(ui.month);
    var prev = budgetOf(shiftMonth(ui.month, -1));
    var hasPrev = SPEND_CATS.some(function (k) { return prev[k]; });
    var limitSum = 0, spentInBudget = 0;
    SPEND_CATS.forEach(function (k) { if (bud[k]) { limitSum += bud[k]; spentInBudget += s[k]; } });

    var cards = SPEND_CATS.map(function (k) {
      var st = budgetStatus(s[k], bud[k]);
      var color = st.level === 'over' ? 'var(--out)' : st.level === 'warn' ? 'var(--warn-bar)' : catOf(k).color;
      var text;
      if (st.level === 'none') text = 'Đã chi ' + money(s[k]) + ' đ · chưa đặt hạn mức';
      else if (st.level === 'over') text = 'Đã chi ' + money(s[k]) + ' đ · vượt ' + money(s[k] - bud[k]) + ' đ';
      else text = 'Đã chi ' + money(s[k]) + ' đ (' + st.pct + '%) · còn ' + money(bud[k] - s[k]) + ' đ';
      return '<div class="card budget">' +
        '<div class="bhead"><span class="tag" style="background:' + catOf(k).color + '">' + esc(k) + '</span>' +
          '<label for="b-' + esc(k) + '" class="bname">' + esc(catOf(k).name) + '</label>' +
          '<input id="b-' + esc(k) + '" class="bin num" inputmode="numeric" autocomplete="off" placeholder="Nhập hạn mức" data-budget="' + esc(k) + '" value="' + (bud[k] ? money(bud[k]) : '') + '"></div>' +
        '<div class="bar" role="img" aria-label="' + esc(text) + '"><span style="width:' + Math.min(100, st.pct) + '%;background:' + color + '"></span></div>' +
        '<div class="bstat' + (st.level === 'over' ? ' over' : st.level === 'warn' ? ' warn' : '') + '">' + text + '</div>' +
      '</div>';
    }).join('');

    return monthHeader('Ngân sách · ' + monthLabel(ui.month)) +
      '<p class="lead">Đặt hạn mức chi cho từng danh mục. App báo khi chi đạt 80% và khi vượt hạn mức. Để trống nếu không cần theo dõi.</p>' +
      (limitSum ? '<div class="mini two"><div>Tổng hạn mức<b class="num">' + money(limitSum) + ' đ</b></div>' +
        '<div>Đã chi (các mục có hạn mức)<b class="num" style="color:' + (spentInBudget > limitSum ? 'var(--out)' : 'var(--fg)') + '">' + money(spentInBudget) + ' đ</b></div></div>' : '') +
      cards +
      (hasPrev ? '<button class="btn ghost" data-action="copy-budget">Chép hạn mức từ ' + monthLabel(shiftMonth(ui.month, -1)).toLowerCase() + '</button>' : '');
  }

  // Bước nhảy trục đẹp: 1, 2, 2.5, 5 x 10^n
  function niceStep(raw) {
    var p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }

  function yearChart(months) {
    var max = 0;
    months.forEach(function (m) { max = Math.max(max, m.thu, m.chi); });
    var W = 340, H = 210, L = 44, R = 6, T = 10, B = 26;
    var step = niceStep(max / 4), top = Math.ceil(max / step) * step;
    var y = function (v) { return T + (H - T - B) * (1 - v / top); };
    var slot = (W - L - R) / 12, bw = Math.min(10, slot / 2 - 2);
    var g = '';
    for (var v = 0; v <= top + 1; v += step) {
      g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="var(--line)" stroke-width="1"/>' +
        '<text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="10" fill="var(--muted)">' + shortMoney(v) + '</text>';
    }
    months.forEach(function (m, i) {
      var cx = L + slot * i + slot / 2;
      if (m.thu) g += '<rect x="' + (cx - bw - 1) + '" y="' + y(m.thu) + '" width="' + bw + '" height="' + (y(0) - y(m.thu)) + '" rx="2" fill="var(--in)"><title>Tháng ' + (i + 1) + ': thu ' + money(m.thu) + ' đ</title></rect>';
      if (m.chi) g += '<rect x="' + (cx + 1) + '" y="' + y(m.chi) + '" width="' + bw + '" height="' + (y(0) - y(m.chi)) + '" rx="2" fill="var(--bar-out)"><title>Tháng ' + (i + 1) + ': chi ' + money(m.chi) + ' đ</title></rect>';
      g += '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle" font-size="10" fill="' + (m.thu || m.chi ? 'var(--fg)' : 'var(--muted)') + '">' + (i + 1) + '</text>';
    });
    var desc = months.map(function (m, i) { return m.thu || m.chi ? 'tháng ' + (i + 1) + ' thu ' + money(m.thu) + ', chi ' + money(m.chi) : null; }).filter(Boolean).join('; ');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Thu chi theo tháng: ' + esc(desc) + '">' + g + '</svg>';
  }

  function viewReport() {
    var yr = ui.year, items = itemsOfYear(yr), ys = totals(items);
    var months = [];
    for (var i = 1; i <= 12; i++) months.push(totals(items.filter(function (t) { return +t.date.slice(5, 7) === i; })));

    var rows = months.map(function (m, i) {
      var empty = !m.thu && !m.chi;
      return '<tr' + (empty ? ' class="dim"' : '') + '><th scope="row"><button class="link-btn" data-action="open-month" data-m="' + yr + '-' + pad(i + 1) + '">Tháng ' + (i + 1) + '</button></th>' +
        '<td>' + (empty ? '–' : money(m.thu)) + '</td><td>' + (empty ? '–' : money(m.chi)) + '</td><td>' + (empty ? '–' : money(m.con)) + '</td></tr>';
    }).join('');

    var cats = ALL_SPEND.filter(function (k) { return !CATS[k].hidden || ys[k]; }).map(function (k) {
      var pct = ys.chi ? Math.round(ys[k] / ys.chi * 1000) / 10 : 0;
      return '<div class="cat-row"><div class="t"><span>' + esc(k) + ' · ' + esc(catOf(k).name) + '</span><span class="num">' + money(ys[k]) + ' đ <span class="muted">(' + String(pct).replace('.', ',') + '%)</span></span></div>' +
        '<div class="bar"><span style="width:' + pct + '%;background:' + catOf(k).color + '"></span></div></div>';
    }).join('');

    var head = '<header class="top">' +
      '<button class="icon-btn" data-action="year" data-delta="-1" aria-label="Năm trước">' + I.prev + '</button>' +
      '<h1>Báo cáo năm ' + yr + '</h1>' +
      '<button class="icon-btn" data-action="year" data-delta="1" aria-label="Năm sau">' + I.next + '</button></header>';
    var dataLink = '<button class="link-btn center" data-action="go" data-view="settings">Sao lưu / khôi phục dữ liệu: vào Cài đặt</button>';

    if (!items.length) {
      return head + '<section class="card">' + emptyBox('Năm ' + yr + ' chưa có khoản thu chi nào.') + '</section>' + dataLink;
    }
    return head +
      '<section class="hero" aria-label="Tổng cả năm">' +
        '<div><div class="lbl">Tiền còn lại cả năm</div><div class="big num">' + money(ys.con) + ' đ</div></div>' +
        '<div class="pair"><div><div class="lbl">Tổng thu</div><b class="num">' + money(ys.thu) + ' đ</b></div>' +
        '<div><div class="lbl">Tổng chi</div><b class="num">' + money(ys.chi) + ' đ</b></div></div></section>' +
      '<section class="card"><h2>So sánh các tháng<span class="legend"><span><i style="background:var(--in)"></i>Thu</span><span><i style="background:var(--bar-out)"></i>Chi</span></span></h2>' + yearChart(months) + '</section>' +
      '<section class="card"><h2>Chi tiết từng tháng</h2><div class="tbl-wrap"><table class="tbl num"><thead><tr><th scope="col">Tháng</th><th scope="col">Thu</th><th scope="col">Chi</th><th scope="col">Còn lại</th></tr></thead><tbody>' + rows +
        '</tbody><tfoot><tr><th scope="row">Cả năm</th><td>' + money(ys.thu) + '</td><td>' + money(ys.chi) + '</td><td>' + money(ys.con) + '</td></tr></tfoot></table></div></section>' +
      '<section class="card"><h2>Chi theo danh mục cả năm</h2>' + cats + '</section>' +
      '<button class="btn ghost with-icon" data-action="export"' + (ui.exporting ? ' disabled' : '') + '>' + I.download + (ui.exporting ? 'Đang tạo file...' : 'Xuất file Excel năm ' + yr) + '</button>' +
      (ui.exportMsg ? '<p class="lead" role="status">' + esc(ui.exportMsg) + '</p>' : '') +
      dataLink;
  }

  function viewMoney() {
    var body = ui.moneyTab === 'list' ? viewList() : ui.moneyTab === 'budget' ? viewBudget() : ui.moneyTab === 'bills' ? viewBills() : ui.moneyTab === 'report' ? viewReport() : viewOverview();
    return moneyNav() + body;
  }

  // ---------- Cài đặt ----------
  function viewSettings() {
    var used = {};
    S.expenses.forEach(function (t) { used[t.cat] = 1; });
    var catRows = S.categories.map(function (c) {
      var canDel = !c.builtin && !used[c.code] && !S.groups.some(function (g) { return g.cat === c.code; });
      return '<div class="srow' + (c.hidden ? ' off' : '') + '"><span class="tag" style="background:' + c.color + '">' + esc(c.code) + '</span>' +
        '<input class="sin" aria-label="Tên danh mục ' + esc(c.code) + '" maxlength="30" value="' + esc(c.name) + '" data-catname="' + esc(c.code) + '">' +
        (c.code === '+' ? '<span class="muted small">Thu nhập</span>' :
          (canDel ? '<button class="mini-btn" data-action="cat-del" data-code="' + esc(c.code) + '">Xoá</button>'
            : '<button class="mini-btn" data-action="cat-hide" data-code="' + esc(c.code) + '">' + (c.hidden ? 'Hiện' : 'Ẩn') + '</button>')) +
        '</div>';
    }).join('');
    var catOpts = function (sel) {
      return SPEND_CATS.map(function (k) { return '<option value="' + esc(k) + '"' + (sel === k ? ' selected' : '') + '>' + esc(k) + ' · ' + esc(catOf(k).name) + '</option>'; }).join('');
    };
    var groupRows = S.groups.map(function (g) {
      var n = S.shopping.filter(function (i) { return i.group === g.id; }).length;
      return '<div class="srow' + (g.hidden ? ' off' : '') + '">' +
        '<input class="sin" aria-label="Tên nhóm hàng" maxlength="40" value="' + esc(g.name) + '" data-gname="' + esc(g.id) + '">' +
        '<select class="ssel" aria-label="Ghi chi vào danh mục" data-gcat="' + esc(g.id) + '">' + catOpts(g.cat) + '</select>' +
        (g.builtin ? '' : n ? '<button class="mini-btn" data-action="group-hide" data-id="' + esc(g.id) + '">' + (g.hidden ? 'Hiện' : 'Ẩn') + '</button>'
          : '<button class="mini-btn" data-action="group-del" data-id="' + esc(g.id) + '">Xoá</button>') +
        '</div>';
    }).join('');
    var r = ui.restore;
    var confirm = r && r.kind === 'enc'
      ? '<form class="confirm" id="unlockform" role="alert"><span>File sao lưu ngày ' + esc(r.savedAt && validDate(r.savedAt) ? r.savedAt.split('-').reverse().join('/') : '?') + ' có mật khẩu. Nhập mật khẩu để mở.</span>' +
        '<input id="rs-pass" type="password" autocomplete="current-password" aria-label="Mật khẩu file sao lưu" class="sin">' +
        '<div class="row"><button type="button" class="btn ghost" data-action="cancel-restore">Huỷ</button>' +
        '<button type="submit" class="btn">' + (ui.restoreBusy ? 'Đang mở…' : 'Mở file') + '</button></div></form>'
      : r
      ? '<div class="confirm" role="alert"><span>Thay ' + (r.kind === 'v1' ? 'toàn bộ khoản thu chi và ngân sách hiện tại (' + S.expenses.length + ' khoản) bằng ' + r.data.expenses.length + ' khoản'
          : 'toàn bộ dữ liệu hiện tại bằng bản sao lưu (' + r.data.expenses.length + ' khoản thu chi, ' + r.data.tasks.length + ' việc' + (r.fileCount ? ', ' + r.fileCount + ' tệp' : '') + ')') +
        ' trong file ngày ' + esc(r.savedAt && validDate(r.savedAt) ? r.savedAt.split('-').reverse().join('/') : '?') + '? Không thể hoàn tác.</span>' +
        '<div class="row"><button type="button" class="btn ghost" data-action="cancel-restore">Huỷ</button>' +
        '<button type="button" class="btn danger solid" data-action="do-restore">Khôi phục</button></div></div>'
      : '';
    var mode = Store.mode === 'idb' ? 'Bộ nhớ của trình duyệt trên máy này (IndexedDB).' : Store.mode === 'local' ? 'Bộ nhớ nhỏ của trình duyệt (tệp đính kèm chưa lưu lâu dài).' : 'Chỉ giữ trong phiên này.';

    return topBar('Cài đặt', '<button class="icon-btn" data-action="go" data-view="today" aria-label="Quay lại">' + I.prev + '</button>') +
      (ui.setMsg ? '<p class="note ok" role="status">' + esc(ui.setMsg) + '</p>' : '') +
      '<section class="card"><h2>Danh mục thu chi</h2>' +
        '<p class="lead">Danh mục đã có dữ liệu chỉ ẩn được, không xoá, để sổ và báo cáo cũ không bị lệch. Mã mới cũng dùng ở cột KH khi xuất Excel.</p>' +
        catRows +
        '<form class="add-row" id="catadd"><input id="c-code" maxlength="1" autocomplete="off" aria-label="Mã danh mục mới (1 chữ cái)" placeholder="Mã" class="code-in">' +
          '<input id="c-name" maxlength="30" autocomplete="off" aria-label="Tên danh mục mới" placeholder="Tên, ví dụ: Y tế">' +
          '<button class="btn" type="submit">Thêm</button></form>' +
        '<label class="check-line"><input type="checkbox" id="c-reimb"> Danh mục này được công ty hoàn tiền</label>' +
      '</section>' +
      '<section class="card"><h2>Nhóm hàng mua sắm</h2>' +
        '<p class="lead">Mỗi nhóm có một danh mục chi mặc định. Ví dụ Thực phẩm ghi vào G.</p>' +
        groupRows +
        '<form class="add-row" id="groupadd"><input id="g-name" maxlength="40" autocomplete="off" aria-label="Tên nhóm mới" placeholder="Nhóm mới, ví dụ: Thuốc men">' +
          '<select id="g-cat" class="ssel" aria-label="Danh mục chi của nhóm mới">' + catOpts('K') + '</select>' +
          '<button class="btn" type="submit">Thêm</button></form>' +
      '</section>' +
      '<section class="card"><h2>Nhắc nhở và thông báo</h2>' +
        '<p class="lead">App nhắc lịch hẹn, việc có giờ, hoá đơn sắp đến hạn, bản tin buổi sáng và tổng kết buổi tối. App không có máy chủ nên chỉ báo được khi app đang mở hoặc vừa chạy nền; mở app là thấy đủ nhắc nhở ở tab Hôm nay.</p>' +
        notifyRow() +
        '<label class="srow"><span class="grow">Bản tin buổi sáng lúc</span>' + pickField('time', 's-digest', S.settings.digestTime || '07:30', 'data-setting="digestTime"') + '</label>' +
        '<label class="srow"><span class="grow">Hiện thẻ Tổng kết ngày từ</span>' + pickField('time', 's-sumtime', S.settings.summaryTime || '22:00', 'data-setting="summaryTime"') + '</label>' +
      '</section>' +
      '<section class="card"><h2>Tập trung</h2>' +
        '<label class="srow"><span class="grow">Thời gian làm mặc định</span><select class="ssel" data-setting="focusWork">' + options(FOCUS_WORK.map(function (m) { return [String(m), m + ' phút']; }), S.settings.focusWork || 60) + '</select></label>' +
        '<label class="srow"><span class="grow">Thời gian nghỉ</span><select class="ssel" data-setting="focusBreak">' + options(FOCUS_BREAK.map(function (m) { return [String(m), m + ' phút']; }), S.settings.focusBreak || 5) + '</select></label>' +
      '</section>' +
      securitySection() +
      '<section class="card"><h2>Dữ liệu của anh</h2>' +
        '<p class="lead">Nơi lưu: ' + mode + (ui.storageInfo ? ' ' + esc(ui.storageInfo) : '') + '</p>' +
        '<p class="lead">Dữ liệu chỉ nằm trên máy này. Nên sao lưu mỗi tháng một lần và cất file ở Google Drive hoặc Zalo “Cloud của tôi”.' +
          (S.settings.lastBackup ? ' Lần gần nhất: ' + esc(S.settings.lastBackup.split('-').reverse().join('/')) + '.' : '') + '</p>' +
        '<div class="field"><span>Mật khẩu cho file sao lưu (không bắt buộc)</span><div class="row2">' +
          '<input id="bk-pass" type="password" autocomplete="new-password" placeholder="Mật khẩu" aria-label="Mật khẩu file sao lưu" value="' + esc(ui.bkPass) + '" data-bk="bkPass">' +
          '<input id="bk-pass2" type="password" autocomplete="new-password" placeholder="Nhập lại" aria-label="Nhập lại mật khẩu" value="' + esc(ui.bkPass2) + '" data-bk="bkPass2"></div>' +
          '<span class="hint">Có mật khẩu thì file được mã hoá (AES-256), người khác có file cũng không đọc được. Quên mật khẩu thì không ai mở được file, nên ghi lại và cất kỹ.</span></div>' +
        '<button class="btn ghost with-icon" data-action="backup" data-files="0">' + I.download + 'Sao lưu dữ liệu (nhẹ, không kèm tệp)</button>' +
        (S.attachments.length ? '<button class="btn ghost with-icon" data-action="backup" data-files="1">' + I.download + 'Sao lưu kèm ' + S.attachments.length + ' tệp đính kèm</button>' : '') +
        '<label class="btn ghost with-icon file-btn" for="restore-file">Khôi phục từ file sao lưu' +
          '<input id="restore-file" type="file" accept=".json,application/json" data-restore="1"></label>' +
        confirm +
        (ui.dataMsg ? '<p class="lead" role="status">' + esc(ui.dataMsg) + '</p>' : '') +
      '</section>' +
      '<p class="lead center">MyLife Hub · giai đoạn 3</p>';
  }

  function securitySection() {
    var st = S.settings, on = !!st.pinHash, mode = ui.pinMode;
    var form = '';
    if (mode) {
      var pinIn = function (id, label, ac) {
        return '<label class="field" for="' + id + '">' + label + '<input id="' + id + '" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="' + ac + '" class="pin-in"></label>';
      };
      form = '<form class="form pin-form" id="pinform" novalidate>' +
        (mode !== 'set' ? pinIn('pin-cur', 'Mã PIN hiện tại', 'current-password') : '') +
        (mode !== 'off' ? pinIn('pin-new', 'Mã PIN mới (4 đến 6 số)', 'new-password') + pinIn('pin-new2', 'Nhập lại mã PIN mới', 'new-password') : '') +
        '<div class="row2"><button type="button" class="btn ghost" data-action="pin-cancel">Huỷ</button>' +
        '<button type="submit" class="btn' + (mode === 'off' ? ' danger solid' : '') + '">' + (mode === 'off' ? 'Tắt mã PIN' : 'Lưu mã PIN') + '</button></div></form>';
    }
    return '<section class="card"><h2>Bảo mật</h2>' +
      '<p class="lead">Mã PIN chặn người khác mở app trên máy này. Dữ liệu trong trình duyệt không được mã hoá, nên vẫn nên đặt khoá màn hình cho điện thoại.</p>' +
      '<div class="srow"><span class="grow">' + I.lock + ' Khoá mã PIN: <b>' + (on ? 'đang bật' : 'đang tắt') + '</b></span>' +
        (mode ? '' : on ? '<button class="mini-btn" data-action="pin-mode" data-m="change">Đổi mã</button><button class="mini-btn" data-action="pin-mode" data-m="off">Tắt</button>'
          : '<button class="mini-btn gold" data-action="pin-mode" data-m="set">Đặt mã PIN</button>') + '</div>' +
      (on ? '<label class="srow"><span class="grow">Khoá lại khi rời app</span><select class="ssel" data-setting="lockAfter">' + options(LOCK_AFTER, st.lockAfter == null ? 1 : st.lockAfter) + '</select></label>' : '') +
      form +
      '<p id="pin-note" class="note' + (/^Đã/.test(ui.pinMsg) ? ' ok' : '') + '" role="status"' + (ui.pinMsg ? '' : ' hidden') + '>' + esc(ui.pinMsg) + '</p>' +
      '</section>';
  }

  // ---------- Màn hình khoá ----------
  function viewLock() {
    var st = S.settings, len = st.pinLen || 4, wait = Math.max(0, (st.pinWait || 0) - Date.now());
    if (ui.pinForgot) {
      return '<section class="lock">' + I.lock + '<h1>Quên mã PIN?</h1>' +
        (ui.pinForgot === 1
          ? '<p>Mã PIN không lấy lại được. Cách duy nhất là xoá toàn bộ dữ liệu của app trên máy này, rồi khôi phục từ file sao lưu (nếu có).</p>' +
            '<button class="btn danger" data-action="pin-wipe-ask">Xoá dữ liệu trên máy này</button><button class="btn ghost" data-action="pin-forgot-back">Quay lại nhập mã</button>'
          : '<p><b>Chắc chắn xoá?</b> Toàn bộ khoản thu chi, việc, lịch hẹn, hoá đơn và tệp đính kèm trên máy này sẽ mất. Không thể hoàn tác.</p>' +
            '<button class="btn danger solid" data-action="pin-wipe">Xoá hết</button><button class="btn ghost" data-action="pin-forgot-back">Huỷ</button>') +
        '</section>';
    }
    var dots = '';
    for (var i = 0; i < len; i++) dots += '<i class="' + (i < ui.pinEntry.length ? 'on' : '') + '"></i>';
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map(function (k) {
      if (!k) return '<span></span>';
      if (k === 'del') return '<button class="key fn" data-action="pin-del" aria-label="Xoá số vừa nhập">' + I.back + '</button>';
      return '<button class="key num" data-action="pin-key" data-k="' + k + '"' + (wait ? ' disabled' : '') + '>' + k + '</button>';
    }).join('');
    return '<section class="lock" aria-label="Màn hình khoá">' + I.lock +
      '<h1>MyLife Hub</h1><p id="pin-msg" role="status">' + esc(wait ? 'Nhập sai nhiều lần. Thử lại sau ' + Math.ceil(wait / 1000) + ' giây.' : ui.pinMsg || 'Nhập mã PIN') + '</p>' +
      '<div class="pin-dots" aria-label="Đã nhập ' + ui.pinEntry.length + ' trên ' + len + ' số">' + dots + '</div>' +
      '<div class="keypad">' + keys + '</div>' +
      '<button class="link-btn" data-action="pin-forgot">Quên mã PIN?</button></section>';
  }

  function notifyRow() {
    var N = window.Notification;
    if (!N) return '<p class="note">Trình duyệt này không hỗ trợ thông báo. Trên iPhone, thêm app vào Màn hình chính (iOS 16.4 trở lên) rồi mở từ biểu tượng app.</p>';
    if (N.permission === 'denied') return '<p class="note">Anh đã chặn thông báo của app. Muốn bật lại, vào cài đặt trình duyệt → Quyền của trang → Thông báo → Cho phép.</p>';
    var on = S.settings.notify && N.permission === 'granted';
    return '<div class="srow"><span class="grow">' + I.bell + ' Thông báo trên máy: <b>' + (on ? 'đang bật' : 'đang tắt') + '</b></span>' +
      '<button class="mini-btn' + (on ? '' : ' gold') + '" data-action="' + (on ? 'notify-off' : 'notify-on') + '">' + (on ? 'Tắt' : 'Bật') + '</button></div>';
  }

  // ---------- Lớp phủ: bảng hỏi, xem ảnh ----------
  var overlay = document.createElement('div');
  overlay.id = 'overlay';
  document.body.appendChild(overlay);

  function renderOverlay() {
    var v = ui.viewer, sh = ui.sheet;
    if (v) {
      overlay.innerHTML = '<div class="viewer" role="dialog" aria-modal="true" aria-label="' + esc(v.name) + '">' +
        '<img src="' + v.url + '" alt="' + esc(v.name) + '">' +
        '<div class="vbar"><span>' + esc(v.name) + '</span><button class="btn ghost" data-action="viewer-close">Đóng</button></div></div>';
    } else if (sh) {
      overlay.innerHTML = '<div class="scrim" data-action="sheet-close"></div>' +
        '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-t">' +
        '<h2 id="sheet-t">' + esc(sh.title) + '</h2>' + (sh.text ? '<p>' + sh.text + '</p>' : '') +
        '<div class="sheet-btns">' + sh.buttons.map(function (b) {
          return '<button class="btn' + (b.cls ? ' ' + b.cls : '') + '" data-action="' + b.action + '"' + (b.id ? ' data-id="' + esc(b.id) + '"' : '') + '>' + esc(b.label) + '</button>';
        }).join('') + '</div></div>';
      var f = overlay.querySelector('.sheet .btn');
      if (f) f.focus();
    } else overlay.innerHTML = '';
    document.body.classList.toggle('modal-open', !!(v || sh));
  }
  function openSheet(sh) { ui.sheet = sh; renderOverlay(); }
  function closeSheet() { ui.sheet = null; renderOverlay(); }

  // ---------- Vẽ lại ----------
  var main = document.getElementById('app'), tabBar = document.getElementById('tabs'), toastEl = document.getElementById('toast');
  var toastTimer = null;
  var VIEWS = { today: viewToday, calendar: viewCalendar, tasks: viewTasks, money: viewMoney, form: viewForm, task: viewTaskForm, shopitem: viewShopItem,
    event: viewEventForm, bill: viewBillForm, focus: viewFocus, settings: viewSettings, calo: viewCalo, bp: viewBP };
  function viewBP() { return window.MyLifeBP ? window.MyLifeBP.html() : '<p class="lead center">Không tải được phần Huyết áp. Mở lại app thử.</p>'; }
  function viewCalo() { return window.MyLifeCalo ? window.MyLifeCalo.html() : '<p class="lead center">Không tải được phần Calo. Mở lại app thử.</p>'; }
  var FORMS = { form: 1, task: 1, shopitem: 1, event: 1, bill: 1 };

  function tabs() {
    var cur = FORMS[ui.view] ? ui.back : ui.view === 'settings' ? 'today' : ui.view === 'focus' ? ui.focusBack : ui.view;
    var r = S.settings.focusRun;
    function t(v, label, icon) {
      return '<button class="tab" data-action="go" data-view="' + v + '"' + (cur === v ? ' aria-current="page"' : '') + '>' + icon + label + '</button>';
    }
    return (r && ui.view !== 'focus' ? '<button class="focus-pill" data-action="go" data-view="focus">' + I.focus +
        '<span>' + (r.phase === 'work' ? 'Đang tập trung' : 'Đang nghỉ') + ' · <b class="num" data-focus-left>' + clock(focusLeft(r)) + '</b></span></button>' : '') +
      '<div class="tabs-in t7">' + t('today', 'Hôm nay', I.today) + t('calendar', 'Lịch', I.cal) +
      '<button class="tab add" data-action="add" aria-label="Ghi nhanh: khoản thu chi, việc, món cần mua">' + I.plus + '</button>' +
      t('tasks', 'Việc', I.tasks) + t('money', 'Tiền', I.wallet) + t('calo', 'Calo', I.calo) + t('bp', 'Huyết áp', I.heart) + '</div>';
  }

  var thumbUrls = {};
  function hydrateThumbs() {
    Array.prototype.forEach.call(main.querySelectorAll('img[data-att]'), function (img) {
      var id = img.getAttribute('data-att');
      if (thumbUrls[id]) { img.src = thumbUrls[id]; return; }
      Store.getFile(id + ':t').then(function (b) { return b || Store.getFile(id); }).then(function (b) {
        if (!b) { img.replaceWith(Object.assign(document.createElement('span'), { className: 'nm', textContent: 'Thiếu tệp' })); return; }
        thumbUrls[id] = URL.createObjectURL(b);
        img.src = thumbUrls[id];
      });
    });
  }

  function render(focusId) {
    if (ui.locked) {
      if (window.MyLifeCalo) window.MyLifeCalo.hide();
      if (window.MyLifeBP) window.MyLifeBP.hide();
      main.innerHTML = viewLock(); tabBar.hidden = true; overlay.innerHTML = ''; document.body.classList.remove('modal-open');
      return;
    }
    main.innerHTML = (VIEWS[ui.view] || viewToday)();
    tabBar.innerHTML = tabs();
    tabBar.hidden = !!FORMS[ui.view];
    hydrateThumbs();
    if (window.MyLifeCalo) { if (ui.view === 'calo') window.MyLifeCalo.mount(document.getElementById('calo-root')); else window.MyLifeCalo.hide(); }
    if (window.MyLifeBP) { if (ui.view === 'bp') window.MyLifeBP.mount(document.getElementById('bp-root')); else window.MyLifeBP.hide(); }
    renderOverlay();
    updateBadge();
    if (focusId) {
      var el = document.getElementById(focusId);
      if (el) { el.focus(); if (el.setSelectionRange && /^(text|search|)$/.test(el.type || '') ) { try { var n = el.value.length; el.setSelectionRange(n, n); } catch (e) {} } }
    }
  }

  function showToast(msg, undoId) {
    if (ui.locked) return; // không lộ nội dung khi đang khoá
    toastEl.innerHTML = '<span>' + esc(msg) + '</span>' + (undoId ? '<button class="link-btn" data-action="undo" data-id="' + esc(undoId) + '">Hoàn tác</button>' : '');
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, undoId ? 5000 : 2600);
  }

  function go(view) {
    if (view === 'focus' && ui.view !== 'focus') ui.focusBack = FORMS[ui.view] ? ui.back : ui.view === 'settings' ? 'today' : ui.view;
    if (view === 'settings' && ui.view !== 'settings') { ui.dataMsg = ''; ui.restore = null; ui.setMsg = ''; loadStorageInfo(); }
    if (view === 'money' && ui.view === 'money' && ui.moneyTab !== 'overview') ui.moneyTab = 'overview';
    if (view === 'calo' && ui.view === 'calo' && window.MyLifeCalo) window.MyLifeCalo.openToday();
    ui.view = view; ui.confirmDelete = false; ui.errors = {};
    render(); window.scrollTo(0, 0);
  }
  function goMoney(tab) {
    if (tab === 'report' && ui.moneyTab !== 'report') { ui.year = ui.month.slice(0, 4); ui.exportMsg = ''; }
    if (tab !== 'list' && ui.filter === 'owed') ui.filter = 'all';
    ui.moneyTab = tab; ui.view = 'money'; ui.confirmDelete = false; ui.errors = {};
    render(); window.scrollTo(0, 0);
  }
  function backView() { return FORMS[ui.view] ? ui.back : ui.view; }

  function loadStorageInfo() {
    ui.storageInfo = '';
    Store.estimate().then(function (e) {
      if (!e || !e.quota) return;
      ui.storageInfo = 'Đang dùng ' + fmtSize(e.usage || 0) + ', máy còn cho phép khoảng ' + fmtSize(Math.max(0, e.quota - (e.usage || 0))) + '.';
      if (ui.view === 'settings') render();
    });
  }

  // ---------- Ghi nhanh khoản thu chi ----------
  function defaultCat() {
    var since = addDays(todayISO(), -30), count = {};
    S.expenses.forEach(function (t) { if (t.type === 'chi' && t.date >= since && SPEND_CATS.indexOf(t.cat) >= 0) count[t.cat] = (count[t.cat] || 0) + 1; });
    var best = '', n = 0;
    Object.keys(count).forEach(function (k) { if (count[k] > n) { best = k; n = count[k]; } });
    return best;
  }

  function openExpense(item, preset) {
    ui.back = backView();
    if (item) {
      ui.draft = { id: item.id, isNew: false, cat: item.cat, amount: String(item.amount), amountText: '', date: item.date, content: item.content, note: item.note || '',
        reimbursed: item.reimburse === 'da_hoan', source: item.source || 'manual', sourceIds: item.sourceIds || [] };
    } else {
      var today = todayISO();
      ui.draft = Object.assign({ id: uid(), isNew: true, cat: defaultCat(), amount: '', amountText: '', date: today, content: '', note: '', reimbursed: false, source: 'manual', sourceIds: [] }, preset || {});
    }
    ui.errors = {}; ui.confirmDelete = false; ui.view = 'form';
    render(item ? null : 'f-amount'); window.scrollTo(0, 0);
  }

  function closeExpense() {
    var d = ui.draft;
    if (d && d.isNew) removeAttachments('expense', d.id);
    ui.draft = null;
    go(ui.back);
  }

  function applyAmountOp(op) {
    var d = ui.draft, v;
    if (op === '000') { if (!d.amountText) d.amount = String(Math.min(MAX_AMOUNT, +(d.amount || '0') * 1000 || 0) || ''); }
    else {
      var mul = op === 'k' ? 1e3 : 1e6;
      v = d.amountText ? parseFloat(d.amountText.replace(',', '.')) : +d.amount;
      if (v) { d.amount = String(Math.round(v * mul)); d.amountText = ''; }
    }
    if (+d.amount > MAX_AMOUNT) d.amount = String(MAX_AMOUNT);
    delete ui.errors.amount;
    render();
  }

  function saveExpense() {
    var d = ui.draft, e = {}, amt = +d.amount;
    if (d.amountText) e.amount = 'Bấm × nghìn hoặc × triệu để đổi số có dấu phẩy thành số tiền.';
    else if (!amt) e.amount = 'Nhập số tiền lớn hơn 0.';
    else if (amt > MAX_AMOUNT) e.amount = 'Số tiền quá lớn, kiểm tra lại số chữ số.';
    if (!CATS[d.cat]) e.cat = 'Chọn một danh mục.';
    if (!validDate(d.date)) e.date = 'Chọn ngày hợp lệ.';
    ui.errors = e;
    if (Object.keys(e).length) { render(e.amount ? 'f-amount' : e.date ? 'f-date' : null); return; }

    var old = d.isNew ? null : byId(S.expenses, d.id), c = CATS[d.cat];
    var rec = Object.assign({}, old || { id: d.id, createdAt: Date.now(), source: d.source, sourceIds: d.sourceIds.slice() }, {
      date: d.date, type: d.cat === '+' ? 'thu' : 'chi', cat: d.cat, amount: amt,
      content: (d.content || '').trim() || c.name, note: (d.note || '').trim(),
      reimburse: c.reimbursable ? (d.reimbursed ? 'da_hoan' : 'cho') : null
    });
    rec.reimbursedOn = rec.reimburse === 'da_hoan' ? (old && old.reimbursedOn || todayISO()) : null;
    var ops = [upsert('expenses', rec)];
    if (d.isNew) ops = ops.concat(linkSources(rec));
    persist(ops);
    ui.month = monthOf(rec.date);
    var msg = d.isNew ? 'Đã ghi ' + money(rec.amount) + ' đ · ' + rec.cat : 'Đã lưu thay đổi';
    if (rec.type === 'chi') {
      var w = budgetLine(rec.cat, totals(itemsOfMonth(ui.month))[rec.cat], budgetOf(ui.month)[rec.cat]);
      if (w) msg += '. Chú ý: ' + w.charAt(0).toLowerCase() + w.slice(1);
    }
    ui.draft = null;
    go(ui.back);
    showToast(msg, d.isNew ? rec.id : null);
  }

  // Khoản chi vừa tạo từ Mua sắm / Việc: gắn hai chiều để không ghi trùng
  function linkSources(rec) {
    var ops = [];
    if (rec.source === 'shopping') {
      var priceChanged = false;
      rec.sourceIds.forEach(function (id) {
        var it = byId(S.shopping, id);
        if (!it) return;
        var n = Object.assign({}, it, { expenseId: rec.id });
        if (rec.sourceIds.length === 1) {
          n.price = Math.round(rec.amount / (it.qty || 1));
          S.prices[fold(it.name)] = n.price; priceChanged = true;
        }
        ops.push(upsert('shopping', n));
      });
      if (priceChanged) ops.push(metaOp('prices'));
    } else if (rec.source === 'task') {
      var t = byId(S.tasks, rec.sourceIds[0]);
      if (t) ops.push(upsert('tasks', Object.assign({}, t, { expenseId: rec.id, prompt: 'logged' })));
    } else if (rec.source === 'bill') {
      // Trả hoá đơn: chuyển sang kỳ sau, nhớ số tiền lần này để gợi ý kỳ tới
      var b = byId(S.bills, rec.sourceIds[0]);
      if (b) ops.push(upsert('bills', Object.assign({}, b, { paidDue: b.nextDue, nextDue: addMonths(b.nextDue, +b.cycle || 1, b.day), lastPaid: rec.date, lastAmount: rec.amount, lastExpenseId: rec.id })));
    }
    return ops;
  }

  function deleteExpense(id) {
    var rec = byId(S.expenses, id);
    if (!rec) return;
    var ops = [drop('expenses', id)];
    S.shopping.forEach(function (it) { if (it.expenseId === id) ops.push(upsert('shopping', Object.assign({}, it, { expenseId: null }))); });
    S.tasks.forEach(function (t) { if (t.expenseId === id) ops.push(upsert('tasks', Object.assign({}, t, { expenseId: null, prompt: 'pending' }))); });
    // Xoá (hoặc hoàn tác) khoản vừa trả hoá đơn: hoá đơn quay về kỳ chưa trả
    S.bills.forEach(function (b) { if (b.lastExpenseId === id && b.paidDue) ops.push(upsert('bills', Object.assign({}, b, { nextDue: b.paidDue, paidDue: null, lastExpenseId: null }))); });
    persist(ops);
    removeAttachments('expense', id);
  }

  // ---------- Việc ----------
  function openTask(t, preset) {
    ui.back = backView();
    if (t) ui.tdraft = { id: t.id, isNew: false, title: t.title, tag: t.tag, priority: t.priority, due: t.due || '', time: t.time || '', repeat: t.repeat || '', notes: t.notes || '', cost: t.cost ? String(t.cost) : '', costCat: t.costCat || TAG_CAT[t.tag] };
    else ui.tdraft = Object.assign({ id: uid(), isNew: true, title: '', tag: 'work', priority: 2, due: todayISO(), time: '', repeat: '', notes: '', cost: '', costCat: 'T' }, preset || {});
    ui.errors = {}; ui.confirmDelete = false; ui.view = 'task';
    render(t ? null : 't-title'); window.scrollTo(0, 0);
  }
  function closeTask() {
    var d = ui.tdraft;
    if (d && d.isNew) removeAttachments('task', d.id);
    ui.tdraft = null;
    go(ui.back);
  }
  function saveTask() {
    var d = ui.tdraft, e = {};
    if (!d.title.trim()) e.title = 'Ghi tên việc.';
    if (d.due && !validDate(d.due)) e.due = 'Chọn ngày hợp lệ.';
    if (d.repeat && !d.due) e.due = 'Việc lặp lại cần có ngày hạn đầu tiên.';
    if (+d.cost > MAX_AMOUNT) e.cost = 'Số tiền quá lớn.';
    ui.errors = e;
    if (Object.keys(e).length) { render(e.title ? 't-title' : 't-due'); return; }
    var old = d.isNew ? null : byId(S.tasks, d.id);
    var due = d.due;
    if (d.repeat === 'monthEnd' && due) { var dd = parseISO(due); due = isoOf(new Date(dd.getFullYear(), dd.getMonth() + 1, 0)); }
    var rec = Object.assign({}, old || { id: d.id, status: 'open', doneAt: null, expenseId: null, prompt: null, createdAt: Date.now() }, {
      title: d.title.trim(), tag: d.tag, priority: +d.priority, due: due || '', time: due ? d.time || '' : '',
      repeat: d.repeat, repeatDay: d.repeat === 'month' && due ? +due.slice(8, 10) : null,
      notes: d.notes.trim(), cost: +d.cost || 0, costCat: +d.cost ? d.costCat : null
    });
    persist([upsert('tasks', rec)]);
    ui.tdraft = null;
    go(ui.back);
    showToast(d.isNew ? 'Đã thêm việc' : 'Đã lưu thay đổi');
  }

  function toggleTask(id) {
    var t = byId(S.tasks, id);
    if (!t) return;
    if (!isOpen(t)) {
      persist([upsert('tasks', Object.assign({}, t, { status: 'open', doneAt: null }))]);
      render(); return;
    }
    var now = Date.now(), done, ops = [];
    if (t.repeat && t.due) {
      // Việc lặp lại: lưu một bản "đã xong" cho lần này, việc gốc chuyển sang lần tới (giữ tệp đính kèm)
      done = Object.assign({}, t, { id: uid(), status: 'done', doneAt: now, repeat: '', repeatDay: null, parentId: t.id, prompt: t.cost ? 'pending' : null, expenseId: null });
      ops.push(upsert('tasks', done));
      ops.push(upsert('tasks', Object.assign({}, t, { due: nextDue(t) })));
    } else {
      done = Object.assign({}, t, { status: 'done', doneAt: now, prompt: t.cost && !t.expenseId ? 'pending' : t.prompt });
      ops.push(upsert('tasks', done));
    }
    persist(ops);
    if (ui.view === 'task') { ui.tdraft = null; ui.view = ui.back; }
    render();
    if (done.cost && !done.expenseId) {
      openSheet({ title: 'Ghi chi phí?', text: 'Việc “' + esc(done.title) + '” có chi phí dự kiến <b>' + money(done.cost) + ' đ</b>. Ghi thành khoản chi?',
        buttons: [{ label: 'Ghi chi', action: 'task-log', id: done.id }, { label: 'Không ghi', action: 'task-skip', id: done.id, cls: 'ghost' }] });
    } else showToast('Đã xong: ' + cut(done.title, 40) + (t.repeat ? '. Lần tới: ' + dueText({ due: nextDue(t) }) : ''));
  }

  function deleteTask(id) {
    persist([drop('tasks', id)]);
    removeAttachments('task', id);
  }

  // ---------- Lịch hẹn ----------
  function openEvent(ev, preset) {
    ui.back = backView();
    if (ev) ui.edraft = { id: ev.id, isNew: false, title: ev.title, date: ev.date, allDay: !!ev.allDay, start: ev.start || '', end: ev.end || '', place: ev.place || '', repeat: ev.repeat || '', remind: ev.remind == null ? '' : String(ev.remind), notes: ev.notes || '' };
    else ui.edraft = Object.assign({ id: uid(), isNew: true, title: '', date: todayISO(), allDay: false, start: pad(Math.min(new Date().getHours() + 1, 23)) + ':00', end: '', place: '', repeat: '', remind: '30', notes: '' }, preset || {});
    ui.errors = {}; ui.confirmDelete = false; ui.view = 'event';
    render(ev ? null : 'e-title'); window.scrollTo(0, 0);
  }
  function closeEvent() {
    var d = ui.edraft;
    if (d && d.isNew) removeAttachments('event', d.id);
    ui.edraft = null;
    go(ui.back);
  }
  function saveEvent() {
    var d = ui.edraft, e = {};
    if (!d.title.trim()) e.title = 'Ghi tên lịch hẹn.';
    if (!validDate(d.date)) e.date = 'Chọn ngày hợp lệ.';
    if (!d.allDay && !/^\d{2}:\d{2}/.test(d.start || '')) e.start = 'Chọn giờ bắt đầu, hoặc tích Cả ngày.';
    else if (!d.allDay && d.end && d.end.slice(0, 5) <= d.start.slice(0, 5)) e.start = 'Giờ kết thúc phải sau giờ bắt đầu.';
    ui.errors = e;
    if (Object.keys(e).length) { render(e.title ? 'e-title' : null); return; }
    var old = d.isNew ? null : byId(S.events, d.id);
    var rec = Object.assign({}, old || { id: d.id, createdAt: Date.now() }, {
      title: d.title.trim(), date: d.date, allDay: !!d.allDay, start: d.allDay ? '' : d.start.slice(0, 5), end: d.allDay ? '' : (d.end || '').slice(0, 5),
      place: d.place.trim(), repeat: d.repeat, remind: d.remind, notes: d.notes.trim()
    });
    persist([upsert('events', rec)]);
    ui.calMonth = monthOf(rec.date); ui.calDay = rec.date;
    ui.edraft = null;
    go(ui.back);
    showToast(d.isNew ? 'Đã thêm lịch hẹn ' + pickText('date', rec.date) + (rec.start ? ' lúc ' + rec.start : '') : 'Đã lưu thay đổi');
  }

  // ---------- Hoá đơn định kỳ ----------
  function openBill(b) {
    ui.back = backView();
    if (b) ui.bdraft = { id: b.id, isNew: false, name: b.name, cat: b.cat, amount: b.amount ? String(b.amount) : '', cycle: String(b.cycle || 1), remindDays: String(b.remindDays == null ? 3 : b.remindDays), nextDue: b.nextDue, notes: b.notes || '', paused: !b.active };
    else ui.bdraft = { id: uid(), isNew: true, name: '', cat: CATS.G && !CATS.G.hidden ? 'G' : SPEND_CATS[0], amount: '', cycle: '1', remindDays: '3', nextDue: '', notes: '', paused: false };
    ui.errors = {}; ui.confirmDelete = false; ui.view = 'bill';
    render(b ? null : 'b-name'); window.scrollTo(0, 0);
  }
  function saveBill() {
    var d = ui.bdraft, e = {};
    if (!d.name.trim()) e.name = 'Ghi tên hoá đơn.';
    if (+d.amount > MAX_AMOUNT) e.amount = 'Số tiền quá lớn.';
    if (!validDate(d.nextDue)) e.nextDue = 'Chọn hạn trả kỳ tới.';
    ui.errors = e;
    if (Object.keys(e).length) { render(e.name ? 'b-name' : null); return; }
    var old = d.isNew ? null : byId(S.bills, d.id);
    var rec = Object.assign({}, old || { id: d.id, createdAt: Date.now(), lastPaid: null, lastAmount: 0, lastExpenseId: null, paidDue: null }, {
      name: d.name.trim(), cat: d.cat, amount: +d.amount || 0, cycle: +d.cycle || 1, remindDays: +d.remindDays || 0,
      nextDue: d.nextDue, day: +d.nextDue.slice(8, 10), notes: d.notes.trim(), active: !d.paused
    });
    // Sửa số tiền ước tính thì kỳ tới gợi ý theo số mới
    if (old && rec.amount !== old.amount) rec.lastAmount = 0;
    persist([upsert('bills', rec)]);
    ui.bdraft = null;
    go(ui.back);
    showToast(d.isNew ? 'Đã thêm hoá đơn ' + rec.name + ', hạn ' + pickText('date', rec.nextDue) : 'Đã lưu thay đổi');
  }
  function payBill(b) {
    var cat = CATS[b.cat] && !CATS[b.cat].hidden ? b.cat : 'K';
    openExpense(null, { cat: cat, amount: billAmount(b) ? String(billAmount(b)) : '', date: todayISO(),
      content: cut(b.name + ' tháng ' + (+b.nextDue.slice(5, 7)) + '/' + b.nextDue.slice(0, 4), 120), source: 'bill', sourceIds: [b.id] });
  }

  // ---------- Tập trung: đếm theo giờ kết thúc, nên tắt màn hình hay đóng app vẫn đúng ----------
  var audioCtx = null;
  function unlockAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !audioCtx) audioCtx = new AC();
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) {}
  }
  function beep() {
    try {
      if (!audioCtx) return;
      [0, 0.4, 0.8].forEach(function (t) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain(), t0 = audioCtx.currentTime + t;
        o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
        o.start(t0); o.stop(t0 + 0.32);
      });
    } catch (e) {}
  }
  function focusRecord(r, minutes, endedAt) {
    if (minutes < 1) return [];
    return [upsert('focus', { id: uid(), taskId: r.taskId || null, date: isoOf(new Date(endedAt)), minutes: minutes, endedAt: endedAt })];
  }
  function setFocus(r, ops) {
    S.settings.focusRun = r;
    persist((ops || []).concat(metaOp('settings')));
  }
  function focusStart() {
    var w = ui.focusWork || S.settings.focusWork || 60, br = ui.focusBreak || S.settings.focusBreak || 5, now = Date.now();
    unlockAudio();
    setFocus({ taskId: ui.focusTask || null, phase: 'work', work: w, brk: br, startedAt: now, endsAt: now + w * 60000, pausedLeft: null });
    render();
  }
  function focusStop(doneTask) {
    var r = S.settings.focusRun;
    if (!r) return;
    var ops = [], mins = 0;
    if (r.phase === 'work') { mins = Math.floor((r.work * 60000 - focusLeft(r)) / 60000); ops = focusRecord(r, mins, Date.now()); }
    setFocus(null, ops);
    if (doneTask && r.taskId && byId(S.tasks, r.taskId) && isOpen(byId(S.tasks, r.taskId))) { toggleTask(r.taskId); return; }
    render();
    showToast(mins >= 1 ? 'Đã lưu ' + minText(mins) + ' tập trung' : 'Đã kết thúc phiên');
  }
  // Chạy mỗi giây: hết giờ thì chuyển làm → nghỉ → xong (kể cả khi hết giờ lúc app đang đóng)
  function focusTick() {
    var r = S.settings.focusRun;
    if (!r) return;
    var now = Date.now(), ops = [], changed = false;
    while (r && r.pausedLeft == null && now >= r.endsAt) {
      var fresh = now - r.endsAt < 120000; // chỉ kêu nếu vừa hết giờ, không kêu cho phiên đã qua lâu
      if (r.phase === 'work') {
        ops = ops.concat(focusRecord(r, r.work, r.endsAt));
        if (fresh) alertUser('fw-' + r.startedAt, 'Hết ' + r.work + ' phút tập trung', 'Nghỉ ' + r.brk + ' phút rồi làm tiếp.', true);
        r = Object.assign({}, r, { phase: 'break', endsAt: r.endsAt + r.brk * 60000 });
      } else {
        if (fresh) alertUser('fb-' + r.startedAt, 'Hết giờ nghỉ', 'Mở app bấm Bắt đầu để làm phiên mới.', true);
        r = null;
      }
      changed = true;
    }
    if (changed) {
      setFocus(r, ops);
      if (!FORMS[ui.view]) render(); // đang nhập form thì không vẽ lại
      return;
    }
    var left = focusLeft(r), total = (r.phase === 'work' ? r.work : r.brk) * 60000;
    Array.prototype.forEach.call(document.querySelectorAll('#focus-clock, [data-focus-left]'), function (el) { el.textContent = clock(left); });
    var ring = document.getElementById('focus-ring');
    if (ring) ring.style.setProperty('--p', Math.round((1 - left / total) * 1000) / 10);
  }

  // ---------- Nhắc việc theo quy tắc (khi app đang mở) ----------
  function sysNotify(key, title, body) {
    if (!S.settings.notify || !window.Notification || Notification.permission !== 'granted') return;
    var opt = { body: body, tag: key, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' };
    var sw = navigator.serviceWorker;
    (sw && sw.getRegistration ? sw.getRegistration() : Promise.resolve(null)).then(function (reg) {
      if (reg && reg.showNotification) return reg.showNotification(title, opt);
      new Notification(title, opt);
    }).catch(function () {});
  }
  function alertUser(key, title, body, loud) {
    var n = S.settings.notified || (S.settings.notified = {});
    if (n[key]) return;
    n[key] = Date.now();
    persist([metaOp('settings')]);
    showToast(title + ' · ' + body);
    if (loud) { beep(); try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) {} }
    sysNotify(key, title, body);
  }
  function digestText() {
    var today = todayISO(), ev = eventsOn(today);
    var due = S.tasks.filter(function (t) { return isOpen(t) && t.due && t.due <= today; }).length;
    var bills = S.bills.filter(billSoon).length, bits = [];
    if (ev.length) bits.push(ev.length + ' lịch hẹn' + (ev[0].start && !ev[0].allDay ? ' (sớm nhất ' + ev[0].start + ')' : ''));
    if (due) bits.push(due + ' việc đến hạn');
    if (bills) bits.push(bills + ' hoá đơn sắp đến hạn');
    return bits.length ? 'Hôm nay có ' + bits.join(', ') + '.' : null;
  }
  function eveningText() {
    var today = todayISO(), spent = 0;
    S.expenses.forEach(function (t) { if (t.date === today && t.type === 'chi') spent += t.amount; });
    var done = S.tasks.filter(function (t) { return !isOpen(t) && t.doneAt && isoOf(new Date(t.doneAt)) === today; }).length;
    return 'Hôm nay chi ' + money(spent) + ' đ, xong ' + done + ' việc. Mở app xem tổng kết.';
  }
  function scheduledAlerts() {
    var out = [], today = todayISO();
    [today, addDays(today, 1)].forEach(function (iso) {
      eventsOn(iso).forEach(function (ev) {
        var at = eventRemindAt(ev, iso);
        if (at != null) out.push({ key: 'ev-' + ev.id + '-' + iso, at: at, loud: true, title: ev.title,
          body: (iso === today ? 'Hôm nay' : 'Ngày mai') + ' · ' + eventTime(ev) + (ev.place ? ' · ' + ev.place : '') });
      });
    });
    S.tasks.forEach(function (t) {
      if (isOpen(t) && t.due === today && t.time) out.push({ key: 'tk-' + t.id + '-' + today, at: atTime(today, t.time), loud: true, title: 'Đến giờ: ' + t.title, body: (TAGS[t.tag] || 'Việc') + ' · ' + t.time });
    });
    S.bills.forEach(function (b) {
      if (billSoon(b)) out.push({ key: 'bill-' + b.id + '-' + b.nextDue + '-' + today, at: atTime(today, '08:00'), title: 'Hoá đơn: ' + b.name,
        body: billDueText(b) + (billAmount(b) ? ' · ~' + money(billAmount(b)) + ' đ' : '') });
    });
    var dg = digestText();
    if (dg) out.push({ key: 'digest-' + today, at: atTime(today, S.settings.digestTime || '07:30'), title: 'Chào buổi sáng', body: dg });
    out.push({ key: 'sum-' + today, at: atTime(today, S.settings.summaryTime || '22:00'), title: 'Tổng kết ngày', body: eveningText() });
    return out;
  }
  // Báo khi vừa tới giờ (trong 30 phút); mở app trễ hơn thì xem ở tab Hôm nay, không báo dồn
  function checkAlerts() {
    var now = Date.now(), n = S.settings.notified || {};
    scheduledAlerts().forEach(function (a) {
      if (now >= a.at && now - a.at < 30 * 60000 && !n[a.key]) alertUser(a.key, a.title, a.body, a.loud);
    });
  }
  function pruneNotified() {
    var n = S.settings.notified || {}, old = Date.now() - 3 * 864e5, cut0 = false;
    Object.keys(n).forEach(function (k) { if (n[k] < old) { delete n[k]; cut0 = true; } });
    if (cut0) persist([metaOp('settings')]);
  }
  // Số trên biểu tượng app (Android, máy tính): việc đến hạn + hoá đơn sắp đến hạn
  function updateBadge() {
    try {
      if (!navigator.setAppBadge) return;
      var today = todayISO();
      var n = S.tasks.filter(function (t) { return isOpen(t) && t.due && t.due <= today; }).length + S.bills.filter(billSoon).length;
      (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(function () {});
    } catch (e) {}
  }

  // ---------- Mua sắm ----------
  function addShopping(text) {
    var parts = text.split(/[,;\n]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    var ops = [], added = 0, dup = 0;
    parts.forEach(function (p) {
      var m = p.match(/^(\d{1,3})\s+(.+)$/), qty = 1, name = p;
      if (m) { qty = +m[1] || 1; name = m[2]; }
      name = name.charAt(0).toUpperCase() + name.slice(1);
      if (S.shopping.some(function (i) { return i.status === 'need' && fold(i.name) === fold(name); })) { dup++; return; }
      ops.push(upsert('shopping', { id: uid(), name: cut(name, 80), qty: qty, price: S.prices[fold(name)] || 0, group: groupFor(name), status: 'need', boughtOn: null, choice: null, expenseId: null, createdAt: Date.now() }));
      added++;
    });
    if (ops.length) persist(ops);
    render('shop-new');
    if (added || dup) showToast((added ? 'Đã thêm ' + added + ' món' : '') + (dup ? (added ? '; ' : '') + dup + ' món đã có trong danh sách' : ''));
  }

  function shopToggle(id) {
    var it = byId(S.shopping, id);
    if (!it) return;
    if (it.status === 'need') {
      var n = Object.assign({}, it, { status: 'bought', boughtOn: todayISO(), choice: null });
      persist([upsert('shopping', n)]);
      render();
      var all = { single: { label: 'Ghi riêng món này', action: 'shop-single', id: id },
        batch: { label: 'Gộp lần đi chợ', action: 'shop-batch', id: id },
        skip: { label: 'Không ghi', action: 'shop-skip', id: id } };
      var order = [S.settings.shopChoice || 'single'].concat(['single', 'batch', 'skip'].filter(function (k) { return k !== S.settings.shopChoice; }));
      openSheet({ title: 'Ghi chi tiêu?', text: '“' + esc(it.name) + '”' + (estOf(it) ? ' · ước tính ' + money(estOf(it)) + ' đ' : ''),
        buttons: order.map(function (k, i) { var b = all[k]; b.cls = i ? 'ghost' : ''; return b; }) });
      return;
    }
    var ex = it.expenseId ? byId(S.expenses, it.expenseId) : null;
    if (ex && ex.sourceIds.length <= 1) {
      openSheet({ title: 'Bỏ đánh dấu đã mua', text: 'Món này đã ghi thành khoản chi <b>' + money(ex.amount) + ' đ</b>. Xoá luôn khoản chi đó?',
        buttons: [{ label: 'Xoá khoản chi', action: 'shop-untick-del', id: id, cls: 'danger' }, { label: 'Giữ khoản chi', action: 'shop-untick-keep', id: id, cls: 'ghost' }] });
      return;
    }
    untickShop(it, false);
  }
  function untickShop(it, delExpense) {
    var ops = [], ex = it.expenseId ? byId(S.expenses, it.expenseId) : null;
    if (ex) {
      if (delExpense) { deleteExpense(ex.id); it = byId(S.shopping, it.id); }
      else if (ex.sourceIds.length > 1) ops.push(upsert('expenses', Object.assign({}, ex, { sourceIds: ex.sourceIds.filter(function (x) { return x !== it.id; }) })));
    }
    ops.push(upsert('shopping', Object.assign({}, it, { status: 'need', boughtOn: null, choice: null, expenseId: null })));
    persist(ops);
    render();
  }
  function setShopChoice(id, choice) {
    var it = byId(S.shopping, id);
    S.settings.shopChoice = choice;
    var ops = [metaOp('settings')];
    if (it) ops.push(upsert('shopping', Object.assign({}, it, { choice: choice })));
    persist(ops);
    return it;
  }
  function logShopping(ids) {
    var items = ids.map(function (id) { return byId(S.shopping, id); }).filter(Boolean);
    if (!items.length) return;
    var est = items.reduce(function (a, it) { return a + estOf(it); }, 0);
    // Danh mục: nhóm chiếm nhiều tiền nhất (chưa có giá thì nhóm nhiều món nhất)
    var weight = {};
    items.forEach(function (it) { var c = groupOf(it.group).cat; weight[c] = (weight[c] || 0) + (estOf(it) || 0) + 0.001; });
    var cat = Object.keys(weight).sort(function (a, b) { return weight[b] - weight[a]; })[0];
    if (!CATS[cat] || CATS[cat].hidden) cat = 'K';
    var date = items.map(function (it) { return it.boughtOn || todayISO(); }).sort().pop();
    var content = items.length === 1 ? items[0].name : 'Đi chợ: ' + items.map(function (it) { return it.name.toLowerCase(); }).join(', ');
    ui.back = backView();
    openExpense(null, { cat: cat, amount: est ? String(est) : '', date: date, content: cut(content, 120), source: 'shopping', sourceIds: items.map(function (it) { return it.id; }) });
  }

  function openShopItem(it) {
    ui.back = backView();
    ui.sdraft = { id: it.id, name: it.name, qty: String(it.qty || 1), price: it.price ? String(it.price) : '', group: it.group, newName: '', newCat: 'K' };
    ui.errors = {}; ui.confirmDelete = false; ui.view = 'shopitem';
    render(); window.scrollTo(0, 0);
  }
  function saveShopItem() {
    var d = ui.sdraft, e = {};
    if (!d.name.trim()) e.name = 'Ghi tên món.';
    if (d.group === '__new' && !d.newName.trim()) e.newName = 'Ghi tên nhóm mới.';
    ui.errors = e;
    if (Object.keys(e).length) { render(e.name ? 's-name' : 's-gname'); return; }
    var it = byId(S.shopping, d.id), ops = [], gid = d.group;
    if (gid === '__new') {
      var g = { id: uid(), name: d.newName.trim(), cat: d.newCat, keywords: [], sort: S.groups.length, hidden: false, builtin: false };
      ops.push(upsert('groups', g)); gid = g.id;
    }
    var name = d.name.trim(), f = fold(name);
    if (gid !== it.group) {
      // Học cách xếp nhóm: lần sau món cùng tên vào nhóm này
      S.groups.forEach(function (g) {
        var has = (g.keywords || []).indexOf(f) >= 0;
        if (g.id === gid && !has) ops.push(upsert('groups', Object.assign({}, g, { keywords: (g.keywords || []).concat(f) })));
        if (g.id !== gid && has) ops.push(upsert('groups', Object.assign({}, g, { keywords: g.keywords.filter(function (k) { return k !== f; }) })));
      });
    }
    var price = +d.price || 0;
    if (price) { S.prices[f] = price; ops.push(metaOp('prices')); }
    ops.push(upsert('shopping', Object.assign({}, it, { name: name, qty: Math.max(1, Math.min(999, +d.qty || 1)), price: price, group: gid })));
    persist(ops);
    ui.sdraft = null;
    go(ui.back);
    showToast('Đã lưu');
  }

  // ---------- Tệp đính kèm ----------
  function compressImage(file, maxSide, quality) {
    return new Promise(function (ok) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight, r = Math.min(1, maxSide / Math.max(w, h));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * r)); c.height = Math.max(1, Math.round(h * r));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        if (!c.toBlob) { ok(null); return; }
        c.toBlob(function (b) { ok(b); }, 'image/jpeg', quality);
      };
      img.onerror = function () { URL.revokeObjectURL(url); ok(null); };
      img.src = url;
    });
  }

  var pendingFiles = null;
  function handleAttach(input) {
    var files = Array.prototype.slice.call(input.files || []);
    var type = input.getAttribute('data-owner-type'), owner = input.getAttribute('data-owner-id');
    input.value = '';
    if (!files.length) return;
    var big = files.filter(function (f) { return f.size > BIG_FILE; });
    if (big.length) {
      pendingFiles = { files: files, type: type, owner: owner };
      openSheet({ title: 'Tệp lớn', text: big.map(function (f) { return '“' + esc(f.name) + '” ' + fmtSize(f.size); }).join(', ') + '. Tệp lớn chiếm nhiều bộ nhớ máy và làm file sao lưu nặng. Vẫn lưu?',
        buttons: [{ label: 'Vẫn lưu', action: 'big-yes' }, { label: 'Bỏ tệp lớn', action: 'big-no', cls: 'ghost' }] });
      return;
    }
    saveFiles(files, type, owner);
  }

  function saveFiles(files, type, owner) {
    ui.attBusy += files.length; render();
    files.reduce(function (p, f) {
      return p.then(function () {
        var isImg = /^image\//.test(f.type) && !/gif|svg/.test(f.type);
        var main0 = isImg ? compressImage(f, 1600, 0.82) : Promise.resolve(null);
        return main0.then(function (small) {
          var body = small && small.size < f.size ? small : f;
          var name = body === f ? f.name : f.name.replace(/\.[^.]+$/, '') + '.jpg';
          var thumb = isImg ? compressImage(body, 320, 0.7) : Promise.resolve(null);
          return thumb.then(function (t) {
            var a = { id: uid(), ownerType: type, ownerId: owner, name: name || 'tep', mime: body.type || f.type || 'application/octet-stream', size: body.size, createdAt: Date.now() };
            var map = {}; map[a.id] = body; if (t) map[a.id + ':t'] = t;
            return Store.putFiles(map).then(function () { S.attachments.push(a); return persist([{ store: 'attachments', put: a }]); });
          });
        }).catch(function () { showToast('Không lưu được “' + f.name + '”. Máy có thể đã đầy bộ nhớ.'); })
          .then(function () { ui.attBusy--; });
      });
    }, Promise.resolve()).then(function () { ui.attBusy = 0; render(); });
  }

  function removeAttachments(type, owner) {
    var list = attsOf(type, owner);
    if (!list.length) return;
    var ops = [];
    list.forEach(function (a) {
      ops.push(drop('attachments', a.id), { store: 'files', del: a.id }, { store: 'files', del: a.id + ':t' });
      if (thumbUrls[a.id]) { URL.revokeObjectURL(thumbUrls[a.id]); delete thumbUrls[a.id]; }
      delete Store.memFiles[a.id]; delete Store.memFiles[a.id + ':t'];
    });
    persist(ops);
  }

  function openAttachment(id) {
    var a = byId(S.attachments, id);
    if (!a) return;
    Store.getFile(id).then(function (b) {
      if (!b) { showToast('Không tìm thấy nội dung tệp này trên máy.'); return; }
      var url = URL.createObjectURL(b);
      if (/^image\//.test(a.mime)) { ui.viewer = { url: url, name: a.name }; renderOverlay(); return; }
      var link = document.createElement('a');
      link.href = url; link.target = '_blank'; link.rel = 'noopener';
      if (!/pdf/.test(a.mime)) link.download = a.name;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    });
  }

  // ---------- Xuất Excel ----------
  var xlsxPromise = null;
  function loadXLSX() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!xlsxPromise) {
      xlsxPromise = new Promise(function (ok, fail) {
        (function attempt(i) {
          if (i >= XLSX_URLS.length) { xlsxPromise = null; fail(new Error('load failed')); return; }
          var sc = document.createElement('script');
          sc.src = XLSX_URLS[i];
          sc.onload = function () { window.XLSX ? ok(window.XLSX) : attempt(i + 1); };
          sc.onerror = function () { sc.remove(); attempt(i + 1); };
          document.head.appendChild(sc);
        })(0);
      });
    }
    return xlsxPromise;
  }
  function excelDate(iso) {
    var p = iso.split('-');
    return (Date.UTC(+p[0], +p[1] - 1, +p[2]) - Date.UTC(1899, 11, 30)) / 86400000;
  }

  // Bố cục giống file Excel cũ: sheet "Bao cao" + 12 sheet T1..T12
  function buildWorkbook(X, yr) {
    var items = itemsOfYear(yr), wb = X.utils.book_new(), ys = totals(items);
    var cols = ALL_SPEND.filter(function (k) { return !CATS[k].hidden || ys[k]; });
    var money0 = '#,##0';
    var catCols = cols.map(function (k) { return k + ' - ' + catOf(k).name; });
    var rep = [['BÁO CÁO THU CHI NĂM ' + yr], [], ['Tháng', 'Tổng thu', 'Tổng chi', 'Còn lại'].concat(catCols)];
    function rowOf(label, m) { return [label, m.thu, m.chi, m.con].concat(cols.map(function (k) { return m[k] || 0; })); }
    for (var i = 1; i <= 12; i++) {
      rep.push(rowOf('Tháng ' + i, totals(items.filter(function (t) { return +t.date.slice(5, 7) === i; }))));
    }
    rep.push(rowOf('Cả năm', ys));
    var ws = X.utils.aoa_to_sheet(rep);
    var numCols = [];
    for (i = 1; i < 4 + cols.length; i++) numCols.push(X.utils.encode_col(i));
    // Còn lại = Thu - Chi; dòng Cả năm = SUM, để anh sửa số trong Excel vẫn tự tính lại
    for (var r = 4; r <= 15; r++) ws['D' + r] = { t: 'n', v: rep[r - 1][3], f: 'B' + r + '-C' + r };
    numCols.forEach(function (c, j) { ws[c + '16'] = { t: 'n', v: rep[15][j + 1], f: 'SUM(' + c + '4:' + c + '15)' }; });
    for (r = 4; r <= 16; r++) numCols.forEach(function (c) { if (ws[c + r]) ws[c + r].z = money0; });
    ws['!cols'] = [{ wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 14 }].concat(catCols.map(function (h) { return { wch: Math.max(13, h.length + 2) }; }));
    X.utils.book_append_sheet(wb, ws, 'Bao cao');

    for (i = 1; i <= 12; i++) {
      var list = items.filter(function (t) { return +t.date.slice(5, 7) === i; })
        .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || 0) - (b.createdAt || 0); });
      var aoa = [['Ngày', 'KH', 'Nội dung thu chi', 'Thu + / Chi -', 'Số tiền', 'Ghi chú']];
      list.forEach(function (t) { aoa.push([0, t.cat, t.content, t.type === 'thu' ? '+' : '-', t.amount, t.note || '']); });
      var n = list.length, last = n + 1;
      aoa.push([], ['', '', 'Tổng thu', '', 0], ['', '', 'Tổng chi', '', 0], ['', '', 'Còn lại', '', 0]);
      var sh = X.utils.aoa_to_sheet(aoa);
      list.forEach(function (t, j) {
        sh['A' + (j + 2)] = { t: 'n', v: excelDate(t.date), z: 'dd/mm/yyyy' };
        sh['E' + (j + 2)].z = money0;
      });
      var m2 = totals(list), rT = last + 2;
      sh['E' + rT] = { t: 'n', v: m2.thu, z: money0, f: n ? 'SUMIF(D2:D' + last + ',"+",E2:E' + last + ')' : undefined };
      sh['E' + (rT + 1)] = { t: 'n', v: m2.chi, z: money0, f: n ? 'SUMIF(D2:D' + last + ',"-",E2:E' + last + ')' : undefined };
      sh['E' + (rT + 2)] = { t: 'n', v: m2.con, z: money0, f: 'E' + rT + '-E' + (rT + 1) };
      sh['!cols'] = [{ wch: 11 }, { wch: 5 }, { wch: 32 }, { wch: 12 }, { wch: 14 }, { wch: 28 }];
      X.utils.book_append_sheet(wb, sh, 'T' + i);
    }
    return X.write(wb, { bookType: 'xlsx', type: 'array' });
  }

  function saveFile(name, buf, mime) {
    var c = window.claude;
    var viaClaude = c && typeof c.use === 'function' ? c.use('downloads') : Promise.resolve(null);
    return viaClaude.then(function (dl) {
      if (dl) return dl.save({ filename: name, data: new Blob([buf]) }).then(function () { return 'saved'; });
      // Bản cài trên điện thoại / trình duyệt thường: tải trực tiếp
      var url = URL.createObjectURL(new Blob([buf], { type: mime || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      var a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return 'saved';
    });
  }

  function exportYear() {
    var yr = ui.year, name = 'SoChiTieu_' + yr + '.xlsx';
    ui.exporting = true; ui.exportMsg = ''; render();
    loadXLSX().then(function (X) {
      return saveFile(name, buildWorkbook(X, yr));
    }).then(function () {
      ui.exportMsg = 'Đã tạo file ' + name + '.';
    }, function (err) {
      var code = err && err.code;
      ui.exportMsg = code === 'declined' ? 'Anh đã huỷ lưu file.'
        : code === 'rate_limited' ? 'Đang có một hộp thoại lưu file mở, thử lại sau giây lát.'
        : err && err.message === 'load failed' ? 'Không tải được bộ tạo file Excel. Kiểm tra kết nối mạng rồi thử lại.'
        : 'Không lưu được file ở chế độ xem này.';
    }).then(function () {
      ui.exporting = false;
      if (ui.view === 'money' && ui.moneyTab === 'report') render();
    });
  }

  // ---------- Mã hoá: PIN (băm PBKDF2) và file sao lưu có mật khẩu (AES-256-GCM) ----------
  var te = new TextEncoder(), td = new TextDecoder();
  function hasCrypto() { return !!(window.crypto && crypto.subtle && crypto.getRandomValues); }
  function b64(buf) {
    var a = new Uint8Array(buf), out = '';
    for (var i = 0; i < a.length; i += 32768) out += String.fromCharCode.apply(null, a.subarray(i, i + 32768));
    return btoa(out);
  }
  function unb64(str) { var bin = atob(str), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
  function randBytes(n) { return crypto.getRandomValues(new Uint8Array(n)); }
  function pbkdf2(secret, salt, iter) {
    return crypto.subtle.importKey('raw', te.encode(secret), 'PBKDF2', false, ['deriveBits', 'deriveKey']).then(function (k) {
      return { k: k, salt: salt, iter: iter };
    });
  }
  function pinHash(pin, saltB64, iter) {
    return pbkdf2(pin, unb64(saltB64), iter).then(function (o) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: o.salt, iterations: o.iter, hash: 'SHA-256' }, o.k, 256);
    }).then(b64);
  }
  function aesKey(pass, salt, iter) {
    return pbkdf2(pass, salt, iter).then(function (o) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: o.salt, iterations: o.iter, hash: 'SHA-256' }, o.k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  function encryptText(text, pass) {
    var salt = randBytes(16), iv = randBytes(12);
    return aesKey(pass, salt, BACKUP_ITER).then(function (key) {
      return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, te.encode(text));
    }).then(function (ct) {
      return { cipher: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter: BACKUP_ITER, salt: b64(salt), iv: b64(iv), data: b64(ct) };
    });
  }
  function decryptText(o, pass) {
    return aesKey(pass, unb64(o.salt), +o.iter || BACKUP_ITER).then(function (key) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, key, unb64(o.data));
    }).then(function (pt) { return td.decode(pt); });
  }
  function pinFields(st) { var o = {}; PIN_KEYS.forEach(function (k) { if (st[k] != null) o[k] = st[k]; }); return o; }

  function lockNow() {
    if (!S.settings.pinHash) return;
    ui.locked = true; ui.pinEntry = ''; ui.pinMsg = ''; ui.pinForgot = 0;
    toastEl.hidden = true;
    render();
  }
  function unlockDone() {
    ui.locked = false; ui.pinEntry = ''; ui.pinMsg = '';
    render();
    var q = ui.pendingAdd; ui.pendingAdd = '';
    if (q === 'expense') openExpense(null);
    else if (q === 'task') openTask(null);
    else if (q === 'event') openEvent(null);
    else if (q === 'shop') { ui.taskFilter = 'shop'; go('tasks'); }
    else if (q === 'food' && window.MyLifeCalo) { window.MyLifeCalo.openAdd(); go('calo'); }
    else if (q === 'bp' && window.MyLifeBP) { window.MyLifeBP.openAdd(); go('bp'); }
    focusTick(); checkAlerts();
  }
  function pinPress(k) {
    var st = S.settings, len = st.pinLen || 4;
    if (ui.pinBusy || (st.pinWait || 0) > Date.now()) return;
    if (k === 'del') ui.pinEntry = ui.pinEntry.slice(0, -1);
    else if (ui.pinEntry.length < len) ui.pinEntry += k;
    ui.pinMsg = '';
    render();
    if (ui.pinEntry.length < len) return;
    ui.pinBusy = true;
    pinHash(ui.pinEntry, st.pinSalt, st.pinIter || PIN_ITER).then(function (h) {
      ui.pinBusy = false;
      if (h === st.pinHash) {
        if (st.pinFails) { st.pinFails = 0; st.pinWait = 0; persist([metaOp('settings')]); }
        unlockDone();
        return;
      }
      // Sai từ lần thứ 5: chờ 30 giây, mỗi 5 lần sai nữa thì gấp đôi (tối đa 15 phút). Lưu lại để tải lại trang không bỏ qua được.
      st.pinFails = (st.pinFails || 0) + 1;
      if (st.pinFails >= 5) st.pinWait = Date.now() + Math.min(900000, 30000 * Math.pow(2, Math.floor((st.pinFails - 5) / 5)));
      persist([metaOp('settings')]);
      ui.pinEntry = ''; ui.pinMsg = 'Sai mã PIN' + (st.pinFails < 5 ? ', còn ' + (5 - st.pinFails) + ' lần thử trước khi phải chờ.' : '.');
      render();
      try { if (navigator.vibrate) navigator.vibrate(200); } catch (e) {}
    }, function () { ui.pinBusy = false; ui.pinEntry = ''; ui.pinMsg = 'Không kiểm tra được mã PIN trên trình duyệt này.'; render(); });
  }
  // Báo lỗi ngay dưới form, không vẽ lại để các ô đã nhập không bị xoá
  function pinError(msg, focusId) {
    var el = document.getElementById('pin-note');
    ui.pinMsg = msg;
    if (!el) { render(focusId); return; }
    el.textContent = msg; el.className = 'note'; el.hidden = false;
    var f = document.getElementById(focusId);
    if (f) { f.focus(); if (f.select) f.select(); }
  }
  function savePin() {
    var mode = ui.pinMode, st = S.settings;
    var val = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
    var cur = val('pin-cur'), n1 = val('pin-new'), n2 = val('pin-new2');
    if (!hasCrypto()) { pinError('Trình duyệt này không hỗ trợ mã hoá, chưa đặt được mã PIN.'); return; }
    if (mode !== 'off') {
      if (!/^\d{4,6}$/.test(n1)) { pinError('Mã PIN gồm 4 đến 6 chữ số.', 'pin-new'); return; }
      if (n1 !== n2) { pinError('Hai lần nhập mã PIN mới chưa khớp.', 'pin-new2'); return; }
    }
    var check = mode === 'set' ? Promise.resolve(true) : pinHash(cur, st.pinSalt, st.pinIter || PIN_ITER).then(function (h) { return h === st.pinHash; });
    check.then(function (ok) {
      if (!ok) { pinError('Mã PIN hiện tại không đúng.', 'pin-cur'); return null; }
      if (mode === 'off') {
        PIN_KEYS.forEach(function (k) { if (k !== 'lockAfter') delete st[k]; });
        return 'Đã tắt mã PIN.';
      }
      var salt = b64(randBytes(16));
      return pinHash(n1, salt, PIN_ITER).then(function (h) {
        Object.assign(st, { pinHash: h, pinSalt: salt, pinIter: PIN_ITER, pinLen: n1.length, pinFails: 0, pinWait: 0 });
        if (st.lockAfter == null) st.lockAfter = 1;
        return mode === 'set' ? 'Đã đặt mã PIN. Lần sau mở app sẽ hỏi mã.' : 'Đã đổi mã PIN.';
      });
    }).then(function (msg) {
      if (!msg) return;
      persist([metaOp('settings')]);
      ui.pinMode = ''; ui.pinMsg = msg; render();
    });
  }
  function wipeAll() {
    var blank = { expenses: [], budgets: {}, categories: [], tasks: [], shopping: [], groups: [], attachments: [], events: [], bills: [], focus: [], settings: {}, prices: {} };
    Store.replaceAll(blank, {}).then(function (s) {
      try { localStorage.removeItem('sochitieu.v1'); } catch (e) {}
      if (window.MyLifeCalo) window.MyLifeCalo.wipe();
      if (window.MyLifeBP) window.MyLifeBP.wipe();
      S = s; refreshCats();
      ui.month = latestMonth(); ui.year = ui.month.slice(0, 4);
      ui.locked = false; ui.pinForgot = 0; ui.pinEntry = ''; ui.pendingAdd = '';
      ui.view = 'settings'; ui.dataMsg = 'Đã xoá dữ liệu trên máy này. Chọn file sao lưu để khôi phục, hoặc bắt đầu ghi mới.';
      render();
    }, function () { ui.pinMsg = 'Chưa xoá được dữ liệu. Thử lại.'; ui.pinForgot = 0; render(); });
  }

  // ---------- Sao lưu / khôi phục ----------
  function blobToDataURL(b) {
    return new Promise(function (ok, fail) { var fr = new FileReader(); fr.onload = function () { ok(fr.result); }; fr.onerror = fail; fr.readAsDataURL(b); });
  }
  function backup(withFiles) {
    var pass = ui.bkPass;
    if (pass && pass.length < 6) { ui.dataMsg = 'Mật khẩu sao lưu cần ít nhất 6 ký tự.'; render('bk-pass'); return; }
    if (pass && pass !== ui.bkPass2) { ui.dataMsg = 'Hai lần nhập mật khẩu sao lưu chưa khớp.'; render('bk-pass2'); return; }
    if (pass && !hasCrypto()) { ui.dataMsg = 'Trình duyệt này không hỗ trợ mã hoá. Bỏ trống mật khẩu để sao lưu thường.'; render(); return; }
    var name = 'MyLifeHub_saoluu_' + todayISO() + (withFiles ? '_kemtep' : '') + (pass ? '_matkhau' : '') + '.json';
    var data = { expenses: S.expenses, budgets: S.budgets, categories: S.categories, tasks: S.tasks, shopping: S.shopping, groups: S.groups, attachments: S.attachments,
      events: S.events, bills: S.bills, focus: S.focus, settings: Object.assign({}, S.settings, { focusRun: null, notified: {} }), prices: S.prices };
    if (window.MyLifeCalo) data.calo = window.MyLifeCalo.exportData(); // dữ liệu tab Calo
    if (window.MyLifeBP) data.bp = window.MyLifeBP.exportData(); // dữ liệu tab Huyết áp
    PIN_KEYS.forEach(function (k) { delete data.settings[k]; }); // mã PIN là của máy này, không đi theo file
    ui.dataMsg = withFiles ? 'Đang gom tệp đính kèm…' : pass ? 'Đang mã hoá…' : ''; render();
    var files = {};
    var collect = withFiles ? S.attachments.reduce(function (p, a) {
      return p.then(function () {
        return Promise.all([Store.getFile(a.id), Store.getFile(a.id + ':t')]).then(function (bs) {
          var jobs = [];
          if (bs[0]) jobs.push(blobToDataURL(bs[0]).then(function (u) { files[a.id] = u; }));
          if (bs[1]) jobs.push(blobToDataURL(bs[1]).then(function (u) { files[a.id + ':t'] = u; }));
          return Promise.all(jobs);
        });
      });
    }, Promise.resolve()) : Promise.resolve();
    collect.then(function () {
      var payload = JSON.stringify({ app: 'mylife-hub', version: 2, savedAt: todayISO(), data: data, files: withFiles ? files : null });
      if (!pass) return saveFile(name, payload, 'application/json');
      return encryptText(payload, pass).then(function (o) {
        return saveFile(name, JSON.stringify(Object.assign({ app: 'mylife-hub', version: 2, encrypted: true, savedAt: todayISO() }, o)), 'application/json');
      });
    }).then(function () {
      S.settings.lastBackup = todayISO(); persist([metaOp('settings')]);
      ui.dataMsg = 'Đã tạo file ' + name + ' (' + S.expenses.length + ' khoản thu chi, ' + S.tasks.length + ' việc' + (withFiles ? ', ' + Object.keys(files).filter(function (k) { return !/:t$/.test(k); }).length + ' tệp' : '') + ')' + (pass ? ', có mật khẩu.' : '.');
    }, function (err) {
      ui.dataMsg = err && err.code === 'declined' ? 'Anh đã huỷ lưu file.' : 'Không lưu được file ở chế độ xem này.';
    }).then(function () { if (ui.view === 'settings') render(); });
  }

  function validItem(t, cats) {
    return t && typeof t.id === 'string' && validDate(t.date) && (t.type === 'thu' || t.type === 'chi') &&
      cats[t.cat] && (t.type === 'thu') === (t.cat === '+') && typeof t.content === 'string' &&
      typeof t.amount === 'number' && t.amount > 0 && t.amount <= MAX_AMOUNT;
  }

  function readRestoreFile(file) {
    ui.restore = null; ui.dataMsg = '';
    if (!file) return;
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var raw = JSON.parse(fr.result);
        if (raw && raw.app === 'mylife-hub' && raw.encrypted && raw.data && raw.iv && raw.salt) ui.restore = { kind: 'enc', raw: raw, savedAt: raw.savedAt };
        else parseBackup(raw);
      } catch (e) {
        ui.dataMsg = 'File này không phải file sao lưu của app, hoặc đã bị sửa hỏng. Chọn lại file .json do app tạo ra.';
      }
      render(ui.restore && ui.restore.kind === 'enc' ? 'rs-pass' : null);
    };
    fr.onerror = function () { ui.dataMsg = 'Không đọc được file.'; render(); };
    fr.readAsText(file);
  }
  function unlockBackup() {
    var r = ui.restore, el = document.getElementById('rs-pass'), pass = el ? el.value : '';
    if (!r || r.kind !== 'enc' || !pass || ui.restoreBusy) return;
    if (!hasCrypto()) { ui.dataMsg = 'Trình duyệt này không hỗ trợ giải mã.'; render(); return; }
    ui.restoreBusy = true; ui.dataMsg = ''; render();
    decryptText(r.raw, pass).then(function (text) {
      ui.restoreBusy = false; ui.restore = null;
      try { parseBackup(JSON.parse(text)); } catch (e) { ui.dataMsg = 'Đã mở được file nhưng nội dung không hợp lệ.'; }
      render();
    }, function () {
      ui.restoreBusy = false; ui.dataMsg = 'Sai mật khẩu, hoặc file đã bị sửa.'; render('rs-pass');
    });
  }
  // Kiểm tra file sao lưu (đã giải mã nếu có mật khẩu); hợp lệ thì chuẩn bị ui.restore, không thì báo lỗi
  function parseBackup(raw) {
    var cats = {};
    if (raw && raw.app === 'so-chi-tieu' && Array.isArray(raw.items)) {
      Store.defaults.categories.forEach(function (c) { cats[c.code] = 1; });
      if (raw.items.some(function (t) { return !validItem(t, cats); })) throw new Error('items');
      ui.restore = { kind: 'v1', data: { expenses: raw.items.map(Store.fromLegacyItem), budgets: raw.budgets && typeof raw.budgets === 'object' ? raw.budgets : {} }, savedAt: raw.savedAt };
    } else if (raw && raw.app === 'mylife-hub' && raw.version === 2 && raw.data && Array.isArray(raw.data.expenses)) {
      var d = raw.data;
      ['categories', 'tasks', 'shopping', 'groups', 'attachments', 'events', 'bills', 'focus'].forEach(function (k) { if (!Array.isArray(d[k])) d[k] = []; });
      d.events = d.events.filter(function (x) { return x && typeof x.id === 'string' && validDate(x.date); });
      d.bills = d.bills.filter(function (x) { return x && typeof x.id === 'string' && validDate(x.nextDue); });
      (d.categories.length ? d.categories : Store.defaults.categories).forEach(function (c) { cats[c.code] = 1; });
      if (d.expenses.some(function (t) { return !validItem(t, cats); })) throw new Error('items');
      ui.restore = { kind: 'v2', data: d, files: raw.files || null, savedAt: raw.savedAt, fileCount: raw.files ? Object.keys(raw.files).filter(function (k) { return !/:t$/.test(k); }).length : 0 };
    } else throw new Error('format');
  }

  function doRestore() {
    var r = ui.restore, next;
    ui.restore = null;
    ui.restoreCalo = null;
    ui.restoreBP = null;
    if (r.kind === 'v1') {
      next = Object.assign({}, S, { expenses: r.data.expenses, budgets: r.data.budgets });
      finishRestore(next, null, true);
      return;
    }
    var d = r.data;
    next = { expenses: d.expenses, budgets: d.budgets || {}, categories: d.categories, tasks: d.tasks, shopping: d.shopping, groups: d.groups, attachments: d.attachments,
      events: d.events, bills: d.bills, focus: d.focus, settings: Object.assign({}, d.settings || {}, pinFields(S.settings)), prices: d.prices || {} };
    ui.restoreCalo = d.calo && typeof d.calo === 'object' ? d.calo : null; // file cũ không có calo thì giữ nguyên calo trên máy
    ui.restoreBP = d.bp && typeof d.bp === 'object' ? d.bp : null; // tương tự với huyết áp
    if (!r.files) { finishRestore(next, null, true); return; }
    var files = {};
    Promise.all(Object.keys(r.files).map(function (k) {
      return fetch(r.files[k]).then(function (res) { return res.blob(); }).then(function (b) { files[k] = b; });
    })).then(function () { finishRestore(next, files, false); }, function () { ui.dataMsg = 'Không đọc được tệp đính kèm trong file sao lưu.'; render(); });
  }
  function finishRestore(next, files, keepFiles) {
    var keep = keepFiles && Store.idb ? Store.getAllFiles() : Promise.resolve(Store.idb ? null : Store.memFiles);
    keep.then(function (old) {
      return Store.replaceAll(next, files || old || null);
    }).then(function (s) {
      S = s; refreshCats();
      if (ui.restoreCalo && window.MyLifeCalo) window.MyLifeCalo.importData(ui.restoreCalo);
      ui.restoreCalo = null;
      if (ui.restoreBP && window.MyLifeBP) window.MyLifeBP.importData(ui.restoreBP);
      ui.restoreBP = null;
      ui.month = latestMonth(); ui.year = ui.month.slice(0, 4);
      ui.dataMsg = 'Đã khôi phục ' + S.expenses.length + ' khoản thu chi, ' + S.tasks.length + ' việc, ' + S.events.length + ' lịch hẹn, ' + S.bills.length + ' hoá đơn.';
      render();
    }, function () { ui.dataMsg = 'Khôi phục không thành công, dữ liệu cũ vẫn giữ nguyên.'; render(); });
  }

  // ---------- Danh mục, nhóm hàng ----------
  function addCategory() {
    var code = (document.getElementById('c-code').value || '').trim().toUpperCase();
    var name = (document.getElementById('c-name').value || '').trim();
    var reimb = document.getElementById('c-reimb').checked;
    if (!/^[A-Z]$/.test(code)) { ui.setMsg = 'Mã danh mục là 1 chữ cái (A đến Z).'; render('c-code'); return; }
    if (CATS[code]) { ui.setMsg = 'Mã ' + code + ' đã dùng cho “' + CATS[code].name + '”. Chọn chữ khác.'; render('c-code'); return; }
    if (!name) { ui.setMsg = 'Ghi tên danh mục.'; render('c-name'); return; }
    var extra = S.categories.filter(function (c) { return !c.builtin; }).length;
    var c = { code: code, name: name, short: cut(name, 10), kind: 'chi', color: EXTRA_COLORS[extra % EXTRA_COLORS.length], sort: S.categories.length, hidden: false, builtin: false, reimbursable: reimb };
    S.categories.push(c);
    persist([{ store: 'categories', put: c }]);
    refreshCats();
    ui.setMsg = 'Đã thêm danh mục ' + code + ' · ' + name + '.';
    render();
  }
  function addGroup() {
    var name = (document.getElementById('g-name').value || '').trim(), cat = document.getElementById('g-cat').value;
    if (!name) { ui.setMsg = 'Ghi tên nhóm hàng.'; render('g-name'); return; }
    persist([upsert('groups', { id: uid(), name: name, cat: cat, keywords: [], sort: S.groups.length, hidden: false, builtin: false })]);
    ui.setMsg = 'Đã thêm nhóm ' + name + '.';
    render();
  }

  // ---------- Sự kiện ----------
  document.addEventListener('click', function (ev) {
    if (ev.target.classList && ev.target.classList.contains('pick-in') && ev.target.showPicker) { try { ev.target.showPicker(); } catch (er) {} return; }
    var b = ev.target.closest('[data-action]');
    if (!b || !S) return;
    var a = b.getAttribute('data-action'), id = b.getAttribute('data-id');
    var it, t;
    if (ui.locked && !/^pin-/.test(a)) return;
    switch (a) {
      // Màn hình khoá, mã PIN
      case 'pin-key': pinPress(b.getAttribute('data-k')); break;
      case 'pin-del': pinPress('del'); break;
      case 'pin-forgot': ui.pinForgot = 1; render(); break;
      case 'pin-forgot-back': ui.pinForgot = 0; render(); break;
      case 'pin-wipe-ask': ui.pinForgot = 2; render(); break;
      case 'pin-wipe': wipeAll(); break;
      case 'pin-mode': ui.pinMode = b.getAttribute('data-m'); ui.pinMsg = ''; render(ui.pinMode === 'set' ? 'pin-new' : 'pin-cur'); break;
      case 'pin-cancel': ui.pinMode = ''; ui.pinMsg = ''; render(); break;

      case 'month': ui.month = shiftMonth(ui.month, +b.getAttribute('data-delta')); render(); break;
      case 'cal-month':
        ui.calMonth = shiftMonth(ui.calMonth, +b.getAttribute('data-delta'));
        ui.calDay = monthOf(todayISO()) === ui.calMonth ? todayISO() : ui.calMonth + '-01';
        render(); break;
      case 'cal-day': ui.calDay = b.getAttribute('data-d'); render(); break;
      case 'go':
        if (ui.view === 'settings') { ui.pinMode = ''; ui.pinMsg = ''; ui.bkPass = ''; ui.bkPass2 = ''; }
        go(b.getAttribute('data-view')); break;
      case 'money-tab': goMoney(b.getAttribute('data-tab')); break;
      case 'show-owed': ui.filter = 'owed'; ui.query = ''; goMoney('list'); break;
      case 'year': ui.year = String(+ui.year + +b.getAttribute('data-delta')); ui.exportMsg = ''; render(); break;
      case 'open-month': ui.month = b.getAttribute('data-m'); goMoney('overview'); break;
      case 'export': if (!ui.exporting) exportYear(); break;
      case 'backup': backup(b.getAttribute('data-files') === '1'); break;
      case 'cancel-restore': ui.restore = null; render(); break;
      case 'do-restore': doRestore(); break;
      case 'copy-budget':
        S.budgets[ui.month] = Object.assign({}, budgetOf(shiftMonth(ui.month, -1)));
        persist([{ store: 'budgets', month: ui.month }]); render(); showToast('Đã chép hạn mức tháng trước'); break;

      case 'add': {
        var date = b.getAttribute('data-date');
        if (FORMS[ui.view]) break;
        openExpense(null, date ? { date: date } : null); break;
      }
      case 'add-bp': if (window.MyLifeBP) window.MyLifeBP.openAdd(); go('bp'); window.scrollTo(0, 0); setTimeout(function () { var el = document.getElementById('b-sys'); if (el) el.focus(); }, 50); break;
      case 'add-food': if (window.MyLifeCalo) window.MyLifeCalo.openAdd(); go('calo'); break;
      case 'add-kind': {
        var k = b.getAttribute('data-k'), cur = ui.view === 'task' ? 'task' : ui.view === 'event' ? 'event' : 'expense';
        if (k === cur) break;
        var keepBack = ui.back;
        if (ui.view === 'form') { if (ui.draft && ui.draft.isNew) removeAttachments('expense', ui.draft.id); ui.draft = null; }
        if (ui.view === 'task') { if (ui.tdraft && ui.tdraft.isNew) removeAttachments('task', ui.tdraft.id); ui.tdraft = null; }
        if (ui.view === 'event') { if (ui.edraft && ui.edraft.isNew) removeAttachments('event', ui.edraft.id); ui.edraft = null; }
        ui.view = keepBack;
        if (k === 'task') openTask(null);
        else if (k === 'event') openEvent(null);
        else if (k === 'expense') openExpense(null);
        else if (k === 'food') { if (window.MyLifeCalo) window.MyLifeCalo.openAdd(); go('calo'); }
        else { ui.taskFilter = 'shop'; go('tasks'); var inp = document.getElementById('shop-new'); if (inp) inp.focus(); }
        ui.back = keepBack;
        break;
      }
      case 'edit': it = byId(S.expenses, id); if (it) openExpense(it); break;
      case 'close-form':
        if (ui.view === 'form') closeExpense();
        else if (ui.view === 'task') closeTask();
        else if (ui.view === 'event') closeEvent();
        else { ui.sdraft = null; ui.bdraft = null; go(ui.back); }
        break;
      case 'cat': ui.draft.cat = b.getAttribute('data-cat'); delete ui.errors.cat; render(); break;
      case 'amt': applyAmountOp(b.getAttribute('data-op')); break;
      case 'f-date': ui.draft.date = b.getAttribute('data-v'); delete ui.errors.date; render(); break;
      case 'pick-sugg': {
        var s = suggList[+b.getAttribute('data-i')];
        if (!s) break;
        ui.draft.content = s.content;
        if (!ui.draft.amount && !ui.draft.amountText) ui.draft.amount = String(s.amount);
        if (CATS[s.cat] && !CATS[s.cat].hidden) ui.draft.cat = s.cat;
        render(); break;
      }
      case 'filter': ui.filter = b.getAttribute('data-f'); render(); break;
      case 'clear-filter': ui.filter = 'all'; ui.query = ''; render(); break;
      case 'ask-delete': ui.confirmDelete = true; render(); break;
      case 'cancel-delete': ui.confirmDelete = false; render(); break;
      case 'do-delete': {
        var name = ui.draft.content;
        deleteExpense(ui.draft.id); ui.draft = null;
        go(ui.back); showToast('Đã xoá “' + cut(name, 40) + '”'); break;
      }
      case 'undo': {
        var ex = byId(S.expenses, id);
        if (ex) { deleteExpense(id); render(); }
        toastEl.hidden = true; showToast('Đã hoàn tác'); break;
      }
      case 'ask-reimburse-all': {
        var owed = owedList();
        openSheet({ title: 'Đã được hoàn tiền?', text: 'Đánh dấu ' + owed.length + ' khoản, tổng <b>' + money(owed.reduce(function (x, t) { return x + t.amount; }, 0)) + ' đ</b>, là công ty đã hoàn tiền?',
          buttons: [{ label: 'Đánh dấu đã hoàn', action: 'reimburse-all' }, { label: 'Huỷ', action: 'sheet-close', cls: 'ghost' }] });
        break;
      }
      case 'reimburse-all': {
        var today = todayISO();
        persist(owedList().map(function (t) { return upsert('expenses', Object.assign({}, t, { reimburse: 'da_hoan', reimbursedOn: today })); }));
        closeSheet(); render(); showToast('Đã đánh dấu công ty hoàn tiền'); break;
      }

      // Việc
      case 'task-new': openTask(null, b.getAttribute('data-due') ? { due: b.getAttribute('data-due') } : null); break;
      case 'task-edit': t = byId(S.tasks, id); if (t) openTask(t); break;
      case 'task-toggle': toggleTask(id); break;
      case 'task-later': {
        t = byId(S.tasks, id);
        if (t) { persist([upsert('tasks', Object.assign({}, t, { due: addDays(todayISO(), 1) }))]); render(); showToast('Đã dời “' + cut(t.title, 30) + '” sang ngày mai'); }
        break;
      }
      case 'task-filter': ui.taskFilter = b.getAttribute('data-f'); render(); break;
      case 'toggle-done': ui.showDone = !ui.showDone; render(); break;
      case 't-set': {
        var f = b.getAttribute('data-f'), v = b.getAttribute('data-v');
        ui.tdraft[f] = f === 'priority' ? +v : v;
        if (f === 'tag' && !ui.tdraft.cost) ui.tdraft.costCat = TAG_CAT[v];
        if (f === 'due') delete ui.errors.due;
        render(); break;
      }
      case 'task-delete': {
        var title = ui.tdraft.title;
        deleteTask(ui.tdraft.id); ui.tdraft = null;
        go(ui.back); showToast('Đã xoá việc “' + cut(title, 30) + '”'); break;
      }
      case 'task-log': {
        t = byId(S.tasks, id); closeSheet();
        if (t) openExpense(null, { cat: t.costCat && CATS[t.costCat] ? t.costCat : TAG_CAT[t.tag], amount: String(t.cost || ''), content: t.title, date: t.doneAt ? isoOf(new Date(t.doneAt)) : todayISO(), source: 'task', sourceIds: [t.id] });
        break;
      }
      case 'task-skip': {
        t = byId(S.tasks, id); closeSheet();
        if (t) { persist([upsert('tasks', Object.assign({}, t, { prompt: 'skipped' }))]); render(); }
        break;
      }

      // Lịch hẹn
      case 'event-new': openEvent(null, b.getAttribute('data-date') ? { date: b.getAttribute('data-date') } : null); break;
      case 'event-edit': it = byId(S.events, id); if (it) openEvent(it); break;
      case 'e-set': ui.edraft[b.getAttribute('data-f')] = b.getAttribute('data-v'); delete ui.errors.date; render(); break;
      case 'event-delete': {
        var et = ui.edraft.title;
        persist([drop('events', ui.edraft.id)]); removeAttachments('event', ui.edraft.id); ui.edraft = null;
        go(ui.back); showToast('Đã xoá lịch hẹn “' + cut(et, 30) + '”'); break;
      }

      // Hoá đơn
      case 'bill-new': openBill(null); break;
      case 'bill-edit': it = byId(S.bills, id); if (it) openBill(it); break;
      case 'bill-pay': it = byId(S.bills, id); if (it) payBill(it); break;
      case 'b-preset': {
        var pr = BILL_PRESETS[+b.getAttribute('data-i')];
        ui.bdraft.name = pr[0];
        if (CATS[pr[1]] && !CATS[pr[1]].hidden) ui.bdraft.cat = pr[1];
        delete ui.errors.name; render(); break;
      }
      case 'bill-skip': {
        it = byId(S.bills, ui.bdraft.id);
        if (it) {
          var nd = addMonths(it.nextDue, +it.cycle || 1, it.day);
          persist([upsert('bills', Object.assign({}, it, { nextDue: nd, paidDue: null, lastExpenseId: null }))]);
          ui.bdraft = null; go(ui.back); showToast('Đã bỏ qua kỳ này. Kỳ tới: ' + pickText('date', nd));
        }
        break;
      }
      case 'bill-delete': {
        var bn = ui.bdraft.name;
        persist([drop('bills', ui.bdraft.id)]); ui.bdraft = null;
        go(ui.back); showToast('Đã xoá hoá đơn “' + cut(bn, 30) + '”'); break;
      }

      // Tập trung
      case 'focus-task': ui.focusTask = id; ui.tdraft = null; ui.view = ui.back; go('focus'); break;
      case 'focus-w': ui.focusWork = +b.getAttribute('data-v'); render(); break;
      case 'focus-b': ui.focusBreak = +b.getAttribute('data-v'); render(); break;
      case 'focus-start': focusStart(); break;
      case 'focus-pause': { var fr = S.settings.focusRun; if (fr) { setFocus(Object.assign({}, fr, { pausedLeft: Math.max(0, fr.endsAt - Date.now()) })); render(); } break; }
      case 'focus-resume': { var fr2 = S.settings.focusRun; if (fr2) { unlockAudio(); setFocus(Object.assign({}, fr2, { endsAt: Date.now() + fr2.pausedLeft, pausedLeft: null })); render(); } break; }
      case 'focus-stop': focusStop(false); break;
      case 'focus-done': focusStop(true); break;
      case 'focus-again': {
        var fr3 = S.settings.focusRun, nw = Date.now();
        if (fr3) { unlockAudio(); setFocus(Object.assign({}, fr3, { phase: 'work', startedAt: nw, endsAt: nw + fr3.work * 60000, pausedLeft: null })); render(); }
        break;
      }

      // Thông báo
      case 'notify-on':
        if (!window.Notification) break;
        Promise.resolve(Notification.requestPermission()).then(function (pm) {
          S.settings.notify = pm === 'granted'; persist([metaOp('settings')]); render();
          if (pm === 'granted') sysNotify('test', 'MyLife Hub', 'Đã bật thông báo. App sẽ nhắc lịch hẹn, hoá đơn và hết giờ tập trung.');
        });
        unlockAudio();
        break;
      case 'notify-off': S.settings.notify = false; persist([metaOp('settings')]); render(); break;

      // Mua sắm
      case 'shop-focus': { var el = document.getElementById('shop-new'); if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); } break; }
      case 'shop-toggle': shopToggle(id); break;
      case 'shop-edit': it = byId(S.shopping, id); if (it) openShopItem(it); break;
      case 'shop-single': closeSheet(); it = setShopChoice(id, 'single'); if (it) logShopping([id]); break;
      case 'shop-batch': closeSheet(); setShopChoice(id, 'batch'); render(); showToast('Đã gộp vào lần đi chợ. Mua xong bấm Ghi chi.'); break;
      case 'shop-skip': closeSheet(); setShopChoice(id, 'skip'); render(); break;
      case 'shop-log': logShopping(pendingShop().map(function (x) { return x.id; })); break;
      case 'shop-untick-del': closeSheet(); it = byId(S.shopping, id); if (it) untickShop(it, true); break;
      case 'shop-untick-keep': closeSheet(); it = byId(S.shopping, id); if (it) untickShop(Object.assign({}, it), false); break;
      case 'shop-again': {
        it = byId(S.shopping, id);
        if (it) addShopping((it.qty > 1 ? it.qty + ' ' : '') + it.name);
        break;
      }
      case 'shop-delete': persist([drop('shopping', ui.sdraft.id)]); ui.sdraft = null; go(ui.back); showToast('Đã xoá món'); break;

      // Tệp
      case 'att-open': openAttachment(id); break;
      case 'att-del': {
        it = byId(S.attachments, id);
        if (it) openSheet({ title: 'Xoá tệp?', text: '“' + esc(it.name) + '” sẽ bị xoá khỏi máy.', buttons: [{ label: 'Xoá tệp', action: 'att-del-yes', id: id, cls: 'danger' }, { label: 'Giữ lại', action: 'sheet-close', cls: 'ghost' }] });
        break;
      }
      case 'att-del-yes': {
        it = byId(S.attachments, id); closeSheet();
        if (it) {
          persist([drop('attachments', id), { store: 'files', del: id }, { store: 'files', del: id + ':t' }]);
          if (thumbUrls[id]) { URL.revokeObjectURL(thumbUrls[id]); delete thumbUrls[id]; }
          render();
        }
        break;
      }
      case 'big-yes': closeSheet(); if (pendingFiles) saveFiles(pendingFiles.files, pendingFiles.type, pendingFiles.owner); pendingFiles = null; break;
      case 'big-no': {
        closeSheet();
        if (pendingFiles) {
          var small = pendingFiles.files.filter(function (f) { return f.size <= BIG_FILE; });
          if (small.length) saveFiles(small, pendingFiles.type, pendingFiles.owner);
        }
        pendingFiles = null; break;
      }
      case 'viewer-close': URL.revokeObjectURL(ui.viewer.url); ui.viewer = null; renderOverlay(); break;
      case 'sheet-close': closeSheet(); break;

      // Cài đặt
      case 'cat-hide': {
        var c = CATS[b.getAttribute('data-code')];
        if (c) { c.hidden = !c.hidden; persist([{ store: 'categories', put: c }]); refreshCats(); render(); }
        break;
      }
      case 'cat-del': {
        var code = b.getAttribute('data-code');
        S.categories = S.categories.filter(function (x) { return x.code !== code; });
        persist([{ store: 'categories', del: code }]);
        Object.keys(S.budgets).forEach(function (m) { if (S.budgets[m][code] != null) { delete S.budgets[m][code]; persist([{ store: 'budgets', month: m }]); } });
        refreshCats(); render(); break;
      }
      case 'group-hide': {
        var g = byId(S.groups, id);
        if (g) { persist([upsert('groups', Object.assign({}, g, { hidden: !g.hidden }))]); render(); }
        break;
      }
      case 'group-del': persist([drop('groups', id)]); render(); break;
    }
  });

  // Hạn mức: lưu ngay khi gõ, vẽ lại khi rời ô (để không ngắt việc gõ)
  function setBudget(k, raw) {
    var b = S.budgets[ui.month] || (S.budgets[ui.month] = {});
    if (raw) b[k] = +raw; else delete b[k];
    if (!Object.keys(b).length) delete S.budgets[ui.month];
    persist([{ store: 'budgets', month: ui.month }]);
  }

  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!el.getAttribute || !S) return;
    if (el.classList.contains('pick-in')) syncPick(el);
    if (el.getAttribute('data-restore')) { readRestoreFile(el.files[0]); el.value = ''; return; }
    if (el.getAttribute('data-attach')) { handleAttach(el); return; }
    var k = el.getAttribute('data-budget');
    if (k) { render(); showToast('Đã lưu hạn mức ' + catOf(k).name); return; }
    var tk = el.getAttribute('data-tinput');
    if (tk === 'repeat' || tk === 'costCat' || tk === 'due') { ui.tdraft[tk] = el.value; if (tk !== 'costCat') render(); return; }
    var ek = el.getAttribute('data-einput');
    if (ek) {
      if (ek === 'allDay') ui.edraft.allDay = el.checked; else ui.edraft[ek] = el.value;
      if (ek === 'date' || ek === 'allDay' || ek === 'repeat') { delete ui.errors.date; delete ui.errors.start; render(); }
      return;
    }
    var bi = el.getAttribute('data-binput');
    if (bi) { if (bi === 'paused') ui.bdraft.paused = el.checked; else if (bi !== 'amount') ui.bdraft[bi] = el.value; if (bi === 'nextDue') { delete ui.errors.nextDue; render(); } return; }
    if (el.getAttribute('data-focus') === 'task') { ui.focusTask = el.value; return; }
    var sk = el.getAttribute('data-sinput');
    if (sk === 'group' || sk === 'newCat') { ui.sdraft[sk] = el.value; render(sk === 'group' && el.value === '__new' ? 's-gname' : null); return; }
    if (el.getAttribute('data-input') === 'date' && ui.view === 'form') { ui.draft.date = el.value; render(); return; }
    var cn = el.getAttribute('data-catname');
    if (cn && CATS[cn]) {
      var nm = el.value.trim();
      if (nm) { CATS[cn].name = nm; if (!CATS[cn].builtin) CATS[cn].short = cut(nm, 10); persist([{ store: 'categories', put: CATS[cn] }]); showToast('Đã đổi tên danh mục ' + cn); }
      else el.value = CATS[cn].name;
      return;
    }
    var gn = el.getAttribute('data-gname'), gc = el.getAttribute('data-gcat');
    if (gn || gc) {
      var g = byId(S.groups, gn || gc);
      if (!g) return;
      if (gn) { if (!el.value.trim()) { el.value = g.name; return; } g = Object.assign({}, g, { name: el.value.trim() }); }
      else g = Object.assign({}, g, { cat: el.value });
      persist([upsert('groups', g)]); showToast('Đã lưu nhóm ' + g.name);
      return;
    }
    var st = el.getAttribute('data-setting');
    if (st === 'summaryTime' && /^\d{2}:\d{2}$/.test(el.value)) { S.settings.summaryTime = el.value; persist([metaOp('settings')]); showToast('Thẻ Tổng kết ngày hiện từ ' + el.value); }
    if (st === 'lockAfter') { S.settings.lockAfter = +el.value; persist([metaOp('settings')]); showToast('Đã lưu'); }
    if (st === 'digestTime' && /^\d{2}:\d{2}$/.test(el.value)) { S.settings.digestTime = el.value; persist([metaOp('settings')]); showToast('Bản tin buổi sáng lúc ' + el.value); }
    if (st === 'focusWork' || st === 'focusBreak') { S.settings[st] = +el.value; ui[st] = 0; persist([metaOp('settings')]); showToast('Đã lưu'); }
  });

  function moneyInput(el) {
    var raw = digits(el.value).replace(/^0+/, '').slice(0, 13);
    el.value = raw ? money(+raw) : '';
    return raw;
  }

  document.addEventListener('input', function (ev) {
    var el = ev.target;
    if (!el.getAttribute || !S) return;
    if (el.classList.contains('pick-in')) syncPick(el);
    var bk = el.getAttribute('data-budget');
    if (bk) { setBudget(bk, moneyInput(el)); return; }
    var tk = el.getAttribute('data-tinput');
    if (tk) {
      if (tk === 'cost') { ui.tdraft.cost = moneyInput(el); delete ui.errors.cost; }
      else if (tk !== 'repeat' && tk !== 'costCat') ui.tdraft[tk] = el.value;
      return;
    }
    var bkk = el.getAttribute('data-bk');
    if (bkk) { ui[bkk] = el.value; return; }
    var ei = el.getAttribute('data-einput');
    if (ei) { if (ei !== 'allDay') ui.edraft[ei] = el.value; return; }
    var bin = el.getAttribute('data-binput');
    if (bin) { if (bin === 'amount') { ui.bdraft.amount = moneyInput(el); delete ui.errors.amount; } else if (bin !== 'paused') ui.bdraft[bin] = el.value; return; }
    var sk = el.getAttribute('data-sinput');
    if (sk) {
      if (sk === 'price') ui.sdraft.price = moneyInput(el);
      else if (sk === 'qty') { el.value = digits(el.value).slice(0, 3); ui.sdraft.qty = el.value; }
      else if (sk !== 'group' && sk !== 'newCat') ui.sdraft[sk] = el.value;
      return;
    }
    var k = el.getAttribute('data-input');
    if (!k) return;
    if (k === 'query') {
      // chỉ vẽ lại danh sách, không đụng ô tìm kiếm để gõ tiếng Việt (Telex/VNI) không bị ngắt
      ui.query = el.value;
      var lb = document.getElementById('list-body');
      if (lb) lb.innerHTML = listBody();
      return;
    }
    var d = ui.draft;
    if (k === 'amount') {
      // Cho gõ số có dấu phẩy (1,5) rồi bấm × triệu; số thường thì tự tách hàng nghìn
      var v = el.value.replace(/\./g, '');
      if (/,/.test(v)) {
        var m = v.replace(/[^\d,]/g, '').match(/^(\d{0,6}),?(\d{0,3})/);
        d.amountText = m ? m[1] + ',' + m[2] : '';
        el.value = d.amountText;
      } else { d.amountText = ''; d.amount = moneyInput(el); }
      delete ui.errors.amount;
      return;
    }
    if (k === 'reimbursed') { d.reimbursed = el.checked; return; }
    if (k === 'content') {
      d.content = el.value;
      var box = document.getElementById('sugg');
      if (box) box.innerHTML = suggHTML();
      return;
    }
    if (k === 'date') return; // xử lý khi đổi xong (change)
    d[k] = el.value;
  });

  document.addEventListener('submit', function (ev) {
    var id = ev.target.id;
    if (!S) return;
    ev.preventDefault();
    if (id === 'txform') saveExpense();
    else if (id === 'taskform') saveTask();
    else if (id === 'shopform') saveShopItem();
    else if (id === 'eventform') saveEvent();
    else if (id === 'billform') saveBill();
    else if (id === 'shopadd') { var v = document.getElementById('shop-new').value; if (v.trim()) addShopping(v); }
    else if (id === 'catadd') addCategory();
    else if (id === 'pinform') savePin();
    else if (id === 'unlockform') unlockBackup();
    else if (id === 'groupadd') addGroup();
  });

  document.addEventListener('keydown', function (ev) {
    if (ui.locked && !ui.pinForgot) {
      if (/^[0-9]$/.test(ev.key)) { ev.preventDefault(); pinPress(ev.key); }
      else if (ev.key === 'Backspace') { ev.preventDefault(); pinPress('del'); }
      return;
    }
    if (ev.key !== 'Escape') return;
    if (ui.viewer) { URL.revokeObjectURL(ui.viewer.url); ui.viewer = null; renderOverlay(); }
    else if (ui.sheet) closeSheet();
  });

  // Mở lại app sau nửa đêm hoặc sau 22:00: vẽ lại để thẻ Hôm nay / Tổng kết đúng giờ
  document.addEventListener('visibilitychange', function () {
    if (!S) return;
    var st = S.settings;
    if (document.hidden) {
      ui.hiddenAt = Date.now();
      if (st.pinHash && !ui.locked && !+st.lockAfter) lockNow(); // khoá ngay để ảnh xem trước của app không lộ nội dung
      return;
    }
    if (st.pinHash && !ui.locked && ui.hiddenAt && Date.now() - ui.hiddenAt >= (st.lockAfter == null ? 1 : +st.lockAfter) * 60000) { lockNow(); return; }
    if (ui.locked) { render(); return; }
    focusTick(); checkAlerts();
    if (ui.view === 'today' || ui.view === 'calendar' || ui.view === 'focus') render();
  });
  var ticks = 0;
  setInterval(function () {
    if (!S) return;
    if (ui.locked) {
      var w = (S.settings.pinWait || 0) - Date.now();
      if (w > -1500 && !ui.pinForgot) render(); // đếm ngược thời gian chờ sau khi nhập sai nhiều lần
      focusTick();
      return;
    }
    focusTick();
    if (++ticks % 20 === 0) checkAlerts();
  }, 1000);

  // ---------- Khởi động ----------
  main.innerHTML = '<p class="lead center" style="padding-top:40vh">Đang mở dữ liệu…</p>';
  Store.init().then(function (s) {
    S = s;
    refreshCats();
    ui.month = latestMonth();
    ui.year = ui.month.slice(0, 4);
    ui.calMonth = monthOf(todayISO());
    ui.calDay = todayISO();
    var q = /[?&]add=(\w+)/.exec(location.search);
    if (S.settings.pinHash) { ui.locked = true; ui.pendingAdd = q ? q[1] : ''; render(); return; }
    render();
    if (q && q[1] === 'expense') openExpense(null);
    else if (q && q[1] === 'task') openTask(null);
    else if (q && q[1] === 'event') openEvent(null);
    else if (q && q[1] === 'shop') { ui.taskFilter = 'shop'; go('tasks'); }
    else if (q && q[1] === 'food' && window.MyLifeCalo) { window.MyLifeCalo.openAdd(); go('calo'); }
    else if (q && q[1] === 'bp' && window.MyLifeBP) { window.MyLifeBP.openAdd(); go('bp'); }
    if (Store.migrated) showToast('Đã chuyển ' + S.expenses.length + ' khoản thu chi sang MyLife Hub, không mất khoản nào.');
    pruneNotified(); focusTick(); checkAlerts();
  });
})();
