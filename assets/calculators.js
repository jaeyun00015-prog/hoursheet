(function (root) {
  'use strict';

  function need(v, name, min, max, label) {
    var raw = v[name];
    if (raw === undefined || raw === null || String(raw).trim() === '') throw new Error('Enter a value for ' + label + '.');
    var n = Number(raw);
    if (!Number.isFinite(n) || n < min || n > max) throw new Error(label + ' must be between ' + min + ' and ' + max + '.');
    return n;
  }

  function breakdown(hourly, h, weeks, days) {
    var annual = hourly * h * weeks;
    return {
      hourly: hourly,
      daily: hourly * h / days,
      weekly: hourly * h,
      biweekly: annual / 26,
      semimonthly: annual / 24,
      monthly: annual / 12,
      annual: annual
    };
  }

  function schedule(v) {
    return {
      h: need(v, 'hours', 0.1, 168, 'Hours per week'),
      weeks: need(v, 'weeks', 0.1, 52, 'Paid weeks per year'),
      days: need(v, 'days', 1, 7, 'Days per week')
    };
  }

  function salaryToHourly(v) {
    var s = schedule(v);
    var periods = { annual: 1, monthly: 12, semimonthly: 24, biweekly: 26, weekly: 52 };
    if (!Object.prototype.hasOwnProperty.call(periods, v.frequency)) throw new Error('Choose a pay frequency.');
    var salary = need(v, 'salary', 0, 1000000000, 'Pay amount');
    var annual = salary * periods[v.frequency];
    var hourly = annual / (s.h * s.weeks);
    var r = breakdown(hourly, s.h, s.weeks, s.days);
    r.annual = annual;
    return r;
  }

  function hourlyToSalary(v) {
    var s = schedule(v);
    var hourly = need(v, 'rate', 0, 10000000, 'Hourly rate');
    return breakdown(hourly, s.h, s.weeks, s.days);
  }

  function overtime(v) {
    var base;
    if (v.payType === 'salary') {
      var salary = need(v, 'annualSalary', 0, 1000000000, 'Annual salary');
      var normal = need(v, 'normalHours', 0.1, 168, 'Normal hours per week');
      base = salary / (52 * normal);
    } else if (v.payType === 'hourly') {
      base = need(v, 'rate', 0, 10000000, 'Hourly rate');
    } else {
      throw new Error('Choose a pay type.');
    }
    var hours = need(v, 'worked', 0, 744, 'Hours worked');
    var doubleHours = need(v, 'doubleHours', 0, 744, 'Double-time hours');
    var threshold = need(v, 'threshold', 0, 744, 'Overtime threshold');
    var mult = need(v, 'multiplier', 1, 10, 'Overtime multiplier');
    if (doubleHours > hours) throw new Error('Double-time hours cannot exceed total hours worked.');
    var remaining = hours - doubleHours;
    var regular = Math.min(remaining, threshold);
    var ot = remaining - regular;
    var regularPay = base * regular;
    var overtimePay = base * mult * ot;
    var doublePay = base * 2 * doubleHours;
    var total = regularPay + overtimePay + doublePay;
    return {
      base: base,
      regular: regular,
      overtimeHours: ot,
      doubleHours: doubleHours,
      overtimeRate: base * mult,
      doubleRate: base * 2,
      regularPay: regularPay,
      overtimePay: overtimePay,
      doublePay: doublePay,
      total: total,
      premium: base * (mult - 1) * ot + base * doubleHours,
      effective: hours > 0 ? total / hours : 0
    };
  }

  function raise(v) {
    var s = schedule(v);
    var current, next;
    if (v.payType === 'hourly') {
      current = need(v, 'current', 0.01, 10000000, 'Current pay');
    } else if (v.payType === 'annual') {
      current = need(v, 'current', 0.01, 1000000000, 'Current pay');
    } else {
      throw new Error('Choose a pay type.');
    }
    if (v.changeType === 'percent') {
      var pct = need(v, 'change', -100, 10000, 'Percentage change');
      next = current * (1 + pct / 100);
    } else if (v.changeType === 'new') {
      next = need(v, 'change', 0, 1000000000, 'New pay');
    } else {
      throw new Error('Choose a calculation type.');
    }
    var factor = v.payType === 'hourly' ? 1 : 1 / (s.h * s.weeks);
    var oldHourly = current * factor;
    var newHourly = next * factor;
    return {
      current: current,
      next: next,
      percent: (next - current) / current * 100,
      old: breakdown(oldHourly, s.h, s.weeks, s.days),
      now: breakdown(newHourly, s.h, s.weeks, s.days),
      diffHourly: newHourly - oldHourly,
      diffMonthly: (newHourly - oldHourly) * s.h * s.weeks / 12,
      diffAnnual: (newHourly - oldHourly) * s.h * s.weeks
    };
  }

  var api = { salaryToHourly: salaryToHourly, hourlyToSalary: hourlyToSalary, overtime: overtime, raise: raise };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root || !root.document) return;

  var doc = root.document;
  var form = doc.getElementById('calc-form');
  if (!form) return;
  var kind = form.getAttribute('data-calculator');
  var alertBox = doc.getElementById('calc-alert');

  function put(id, value) {
    var el = doc.getElementById(id);
    if (el) el.textContent = value;
  }

  function updateVisibility(v) {
    Array.prototype.forEach.call(form.querySelectorAll('[data-show]'), function (el) {
      var parts = el.getAttribute('data-show').split(':');
      var visible = v[parts[0]] === parts[1];
      el.hidden = !visible;
      Array.prototype.forEach.call(el.querySelectorAll('input,select'), function (input) {
        input.disabled = !visible;
      });
    });
    if (kind === 'raise') {
      putLabel('change', v.changeType === 'new' ? 'New pay amount (same pay period)' : 'Pay change (%)');
    }
  }
  function putLabel(id, value) {
    var el = form.querySelector('label[for="' + id + '"]');
    if (el) el.textContent = value;
  }

  function render() {
    var v = {};
    var bad = false;
    Array.prototype.forEach.call(form.elements, function (el) {
      if (el.name) v[el.name] = el.value;
    });
    updateVisibility(v);
    v = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (el.name && !el.disabled) {
        v[el.name] = el.value;
        if (el.validity && el.validity.badInput) bad = true;
      }
    });

    try {
      if (bad) throw new Error('Enter valid numbers in all fields.');
      var r = api[kind](v);
      var currency = v.currency || 'USD';
      var fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: currency });
      var money = function (n) { return fmt.format(n); };
      var signed = function (n) { return (n > 0 ? '+' : '') + money(n); };
      var hours = function (n) { return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n) + ' h'; };
      alertBox.hidden = true;
      alertBox.textContent = '';

      if (kind === 'salaryToHourly' || kind === 'hourlyToSalary') {
        put('main-value', money(kind === 'salaryToHourly' ? r.hourly : r.annual));
        ['hourly','daily','weekly','biweekly','semimonthly','monthly','annual'].forEach(function (key) {
          put('out-' + key, money(r[key]));
        });
      } else if (kind === 'overtime') {
        put('main-value', money(r.total));
        put('out-regular-hours', hours(r.regular));
        put('out-overtime-hours', hours(r.overtimeHours));
        put('out-double-hours', hours(r.doubleHours));
        put('out-base', money(r.base));
        put('out-overtime-rate', money(r.overtimeRate));
        put('out-double-rate', money(r.doubleRate));
        put('out-regular', money(r.regularPay));
        put('out-overtime', money(r.overtimePay));
        put('out-double', money(r.doublePay));
        put('out-premium', money(r.premium));
        put('out-effective', money(r.effective));
      } else if (kind === 'raise') {
        put('main-value', money(r.next));
        put('out-old', money(r.current));
        put('out-percent', (r.percent > 0 ? '+' : '') + r.percent.toFixed(2) + '%');
        ['hourly','weekly','biweekly','monthly','annual'].forEach(function (key) {
          put('old-' + key, money(r.old[key]));
          put('new-' + key, money(r.now[key]));
          put('diff-' + key, signed(r.now[key] - r.old[key]));
        });
      }
      doc.getElementById('calc-results').hidden = false;
    } catch (e) {
      alertBox.textContent = e.message;
      alertBox.hidden = false;
      doc.getElementById('calc-results').hidden = true;
    }
  }

  form.addEventListener('input', render);
  form.addEventListener('change', render);
  form.addEventListener('submit', function (e) { e.preventDefault(); render(); });
  form.addEventListener('reset', function () { root.setTimeout(render, 0); });
  render();
})(typeof window !== 'undefined' ? window : null);
