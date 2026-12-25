(function () {
  "use strict";
  var T = window.TimeCard;
  var body = document.getElementById("tc-body");
  if (!body || !T) return;

  var STORAGE_KEY = "hoursheet.timecard.v1";
  var $ = function (id) { return document.getElementById(id); };
  var rate = $("rate"), otEnabled = $("ot-enabled"), otThreshold = $("ot-threshold"), otMult = $("ot-mult");

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function shiftHTML(day, idx, v) {
    v = v || {};
    var label = idx === 0 ? day : day + " (shift 2)";
    return '<div class="tc-row' + (idx ? " second" : "") + '" data-day="' + esc(day) + '" data-shift="' + idx + '">' +
      '<div class="day-name">' + (idx ? '<span class="shift-label">2nd shift</span>' : esc(day)) + '</div>' +
      '<div><label class="field-label">Clock in</label><input type="time" class="in" aria-label="' + esc(label) + ' clock in" value="' + esc(v.in || "") + '"></div>' +
      '<div><label class="field-label">Clock out</label><input type="time" class="out" aria-label="' + esc(label) + ' clock out" value="' + esc(v.out || "") + '"></div>' +
      '<div><label class="field-label">Break (min)</label><input type="number" class="brk" min="0" step="1" inputmode="numeric" placeholder="0" aria-label="' + esc(label) + ' unpaid break in minutes" value="' + esc(v.breakMin || "") + '"></div>' +
      '<div class="day-total"' + (idx ? ' aria-hidden="true"' : "") + '>—</div>' +
      '<div class="add-cell">' + (idx ? '<button type="button" class="small remove" aria-label="Remove second shift on ' + esc(day) + '">✕</button>' : '<button type="button" class="small add" aria-label="Add a second shift on ' + esc(day) + '">+ shift</button>') + '</div>' +
      '</div>';
  }

  function render(state) {
    var html = "";
    T.DAYS.forEach(function (day) {
      var shifts = (state && state.days && state.days[day]) || [{}];
      html += shiftHTML(day, 0, shifts[0]);
      if (shifts[1]) html += shiftHTML(day, 1, shifts[1]);
    });
    body.innerHTML = html;
  }

  function readState() {
    var days = {};
    T.DAYS.forEach(function (d) { days[d] = []; });
    body.querySelectorAll(".tc-row").forEach(function (row) {
      days[row.dataset.day].push({
        in: row.querySelector(".in").value,
        out: row.querySelector(".out").value,
        breakMin: row.querySelector(".brk").value
      });
    });
    return {
      days: days,
      rate: rate.value, otEnabled: otEnabled.checked, otThreshold: otThreshold.value, otMult: otMult.value
    };
  }

  function money(n) { return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  var lastSummary = "";

  function update(save) {
    var st = readState();
    var days = T.DAYS.map(function (d) { return { shifts: st.days[d] }; });
    var r = T.calcWeek(days, { hourlyRate: st.rate, otEnabled: st.otEnabled, otThreshold: st.otThreshold, otMultiplier: st.otMult });

    // per-row messages and per-day totals
    var rows = Array.prototype.slice.call(body.querySelectorAll(".tc-row"));
    rows.forEach(function (row) {
      row.querySelectorAll(".row-msg,.row-note").forEach(function (n) { n.remove(); });
      row.querySelectorAll("input").forEach(function (i) { i.classList.remove("invalid"); });
    });
    T.DAYS.forEach(function (day, di) {
      var dayRows = rows.filter(function (row) { return row.dataset.day === day; });
      var dr = r.days[di];
      var cell = dayRows[0].querySelector(".day-total");
      var anyFilled = dr.shifts.some(function (s) { return !s.empty; });
      cell.innerHTML = anyFilled ? T.minutesToHM(dr.minutes) + "<small>" + T.minutesToDecimal(dr.minutes).toFixed(2) + " h</small>" : "—";
      dr.shifts.forEach(function (s, si) {
        var row = dayRows[si];
        if (!row) return;
        if (s.error) {
          var p = document.createElement("p"); p.className = "row-msg"; p.textContent = s.error; row.appendChild(p);
          row.querySelectorAll("input").forEach(function (i) { if (i.classList.contains("in") || i.classList.contains("out")) i.classList.add("invalid"); });
        } else if (s.overnight) {
          var n = document.createElement("p"); n.className = "row-note"; n.textContent = "Overnight shift: clock-out is on the next day."; row.appendChild(n);
        }
      });
    });

    $("r-total").textContent = r.totalHM;
    $("r-decimal").textContent = r.totalDecimal.toFixed(2);
    $("r-regular").textContent = r.overtime ? r.overtime.regularHM : r.totalHM;
    $("r-ot").textContent = r.overtime ? r.overtime.overtimeHM : "—";
    $("r-pay").textContent = r.pay ? money(r.pay.grossPay) : "—";
    $("r-pay-detail").textContent = r.pay ? (r.overtime && r.overtime.overtimeMinutes > 0 ? "Regular " + money(r.pay.regularPay) + " + overtime " + money(r.pay.overtimePay) : "Before taxes and deductions") : "Enter an hourly rate";

    var alert = $("tc-alert");
    if (r.errors.length) {
      alert.hidden = false;
      alert.textContent = r.errors.length + (r.errors.length === 1 ? " row needs" : " rows need") + " attention. Rows with errors are not counted.";
    } else alert.hidden = true;

    var lines = ["Time card total: " + r.totalHM + " (" + r.totalDecimal.toFixed(2) + " decimal hours)"];
    T.DAYS.forEach(function (d, i) { if (r.days[i].minutes) lines.push(d + ": " + T.minutesToHM(r.days[i].minutes)); });
    if (r.overtime) lines.push("Regular: " + r.overtime.regularHM + ", Overtime: " + r.overtime.overtimeHM);
    if (r.pay) lines.push("Estimated gross pay: " + money(r.pay.grossPay));
    lastSummary = lines.join("\n");

    if (save !== false) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(st)); } catch (e) {} }
  }

  function load() {
    var st = null;
    try { st = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); } catch (e) {}
    render(st);
    if (st) {
      rate.value = st.rate || ""; otEnabled.checked = !!st.otEnabled;
      if (st.otThreshold) otThreshold.value = st.otThreshold;
      if (st.otMult) otMult.value = st.otMult;
    }
    toggleOT();
    update(false);
  }

  function toggleOT() { $("ot-fields").hidden = !otEnabled.checked; $("ot-fields-2").hidden = !otEnabled.checked; }

  body.addEventListener("input", function () { update(); });
  body.addEventListener("click", function (e) {
    var t = e.target.closest("button");
    if (!t) return;
    var row = t.closest(".tc-row");
    if (t.classList.contains("add")) {
      var day = row.dataset.day;
      if (body.querySelector('.tc-row.second[data-day="' + day + '"]')) return;
      row.insertAdjacentHTML("afterend", shiftHTML(day, 1, {}));
      t.disabled = true;
      update();
    } else if (t.classList.contains("remove")) {
      var d = row.dataset.day;
      row.remove();
      var add = body.querySelector('.tc-row[data-day="' + d + '"] .add');
      if (add) add.disabled = false;
      update();
    }
  });
  [rate, otThreshold, otMult].forEach(function (el) { el.addEventListener("input", function () { update(); }); });
  otEnabled.addEventListener("change", function () { toggleOT(); update(); });

  $("btn-example").addEventListener("click", function () {
    var ex = {
      Monday: [{ in: "09:00", out: "17:30", breakMin: "30" }],
      Tuesday: [{ in: "09:00", out: "17:30", breakMin: "30" }],
      Wednesday: [{ in: "08:30", out: "17:00", breakMin: "45" }],
      Thursday: [{ in: "09:00", out: "18:00", breakMin: "60" }],
      Friday: [{ in: "22:00", out: "06:00", breakMin: "30" }],
      Saturday: [{ in: "10:00", out: "14:15", breakMin: "" }],
      Sunday: [{}]
    };
    render({ days: ex });
    rate.value = "18"; otEnabled.checked = true; otThreshold.value = "40"; otMult.value = "1.5";
    toggleOT(); update();
  });

  $("btn-clear").addEventListener("click", function () {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    render(null); rate.value = ""; otEnabled.checked = false; otThreshold.value = "40"; otMult.value = "1.5";
    toggleOT(); update(false);
  });

  $("btn-copy").addEventListener("click", function () {
    var msg = $("copy-msg");
    function done() { msg.textContent = "Copied!"; setTimeout(function () { msg.textContent = ""; }, 2000); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(lastSummary).then(done, fallback);
    else fallback();
    function fallback() {
      var ta = document.createElement("textarea"); ta.value = lastSummary; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { msg.textContent = "Copy not supported in this browser."; }
      ta.remove();
    }
  });
  $("btn-print").addEventListener("click", function () { window.print(); });

  load();
  // Restore disabled state of "+ shift" buttons after loading saved second shifts
  body.querySelectorAll(".tc-row.second").forEach(function (row) {
    var add = body.querySelector('.tc-row[data-day="' + row.dataset.day + '"]:not(.second) .add');
    if (add) add.disabled = true;
  });
})();
