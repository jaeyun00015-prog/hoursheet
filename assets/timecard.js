/* Time Card Calculator - pure calculation logic.
   Works in the browser (window.TimeCard) and in Node (module.exports). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TimeCard = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  function isBlank(v) {
    return v === null || v === undefined || String(v).trim() === "";
  }

  /** Parse "HH:MM" (24-hour, as produced by <input type="time">) to minutes, or null / NaN. */
  function parseTime(value) {
    if (isBlank(value)) return null;
    var m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(value).trim());
    if (!m) return NaN;
    var h = Number(m[1]), mi = Number(m[2]);
    if (h > 23 || mi > 59) return NaN;
    return h * 60 + mi;
  }

  /** Compute one shift. row: { in, out, breakMin } */
  function calcShift(row) {
    row = row || {};
    var emptyIn = isBlank(row.in), emptyOut = isBlank(row.out);
    if (emptyIn && emptyOut) return { minutes: 0, overnight: false, empty: true, error: null };
    if (emptyIn) return { minutes: 0, overnight: false, empty: false, error: "Enter a clock-in time." };
    if (emptyOut) return { minutes: 0, overnight: false, empty: false, error: "Enter a clock-out time." };
    var a = parseTime(row.in), b = parseTime(row.out);
    if (isNaN(a) || isNaN(b)) return { minutes: 0, overnight: false, empty: false, error: "Use a valid time (HH:MM)." };
    var brk = 0;
    if (!isBlank(row.breakMin)) {
      brk = Number(row.breakMin);
      if (!isFinite(brk) || brk < 0) return { minutes: 0, overnight: false, empty: false, error: "Break must be 0 or more minutes." };
    }
    var overnight = false, span;
    if (b > a) span = b - a;
    else if (b < a) { span = b + 1440 - a; overnight = true; }
    else return { minutes: 0, overnight: false, empty: false, error: "Clock-in and clock-out are the same time." };
    if (brk >= span) return { minutes: 0, overnight: overnight, empty: false, error: "Break is as long as (or longer than) the shift." };
    return { minutes: span - brk, overnight: overnight, empty: false, error: null };
  }

  function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }

  function minutesToHM(mins) {
    mins = Math.round(mins);
    var h = Math.floor(mins / 60), m = mins % 60;
    return h + "h " + String(m).padStart(2, "0") + "m";
  }

  function minutesToDecimal(mins) { return round2(mins / 60); }

  /**
   * days: array of { shifts: [ {in,out,breakMin}, ... ] }
   * opts: { hourlyRate, otEnabled, otThreshold (hours), otMultiplier }
   */
  function calcWeek(days, opts) {
    opts = opts || {};
    var total = 0, errors = [], dayResults = [];
    (days || []).forEach(function (day, i) {
      var dayMin = 0, shiftResults = [];
      ((day && day.shifts) || []).forEach(function (sh, j) {
        var r = calcShift(sh);
        if (r.error) errors.push({ day: i, shift: j, message: r.error });
        dayMin += r.minutes;
        shiftResults.push(r);
      });
      total += dayMin;
      dayResults.push({ minutes: dayMin, shifts: shiftResults });
    });

    var result = {
      totalMinutes: total,
      totalHM: minutesToHM(total),
      totalDecimal: minutesToDecimal(total),
      days: dayResults,
      errors: errors,
      overtime: null,
      pay: null
    };

    var otEnabled = !!opts.otEnabled;
    var thresholdH = isBlank(opts.otThreshold) ? 40 : Number(opts.otThreshold);
    var mult = isBlank(opts.otMultiplier) ? 1.5 : Number(opts.otMultiplier);
    if (!isFinite(thresholdH) || thresholdH < 0) thresholdH = 40;
    if (!isFinite(mult) || mult < 1) mult = 1.5;
    var regularMin = total, otMin = 0;
    if (otEnabled) {
      regularMin = Math.min(total, thresholdH * 60);
      otMin = Math.max(0, total - thresholdH * 60);
      result.overtime = {
        regularMinutes: regularMin,
        overtimeMinutes: otMin,
        regularHM: minutesToHM(regularMin),
        overtimeHM: minutesToHM(otMin),
        thresholdHours: thresholdH,
        multiplier: mult
      };
    }

    if (!isBlank(opts.hourlyRate)) {
      var rate = Number(opts.hourlyRate);
      if (isFinite(rate) && rate >= 0) {
        var regularPay = (regularMin / 60) * rate;
        var otPay = (otMin / 60) * rate * (otEnabled ? mult : 1);
        result.pay = {
          rate: rate,
          regularPay: round2(regularPay),
          overtimePay: round2(otPay),
          grossPay: round2(regularPay + otPay)
        };
      }
    }
    return result;
  }

  return {
    DAYS: DAYS,
    parseTime: parseTime,
    calcShift: calcShift,
    calcWeek: calcWeek,
    minutesToHM: minutesToHM,
    minutesToDecimal: minutesToDecimal
  };
});
