import React, { useState, useEffect, useMemo, useRef } from "react";

/* ============================================================
   PAYROLL DESK — Bangladesh payslip generator
   Tax engine: Income Tax Act 2023 as amended by Finance Act 2026
   (effective 1 July 2026 — FY 2026-27 & FY 2027-28)
   ============================================================ */

const LAW = {
  label: "Finance Act 2026 · FY 2026-27",
  thresholds: {
    general: { label: "General", amount: 400000 },
    female_senior: { label: "Woman / age 65+", amount: 450000 },
    disabled: { label: "Person with disability", amount: 525000 },
    third_gender: { label: "Third gender", amount: 525000 },
    freedom_fighter: { label: "War-wounded gazetted freedom fighter", amount: 550000 },
  },
  guardianBonus: 50000,
  slabs: [
    { width: 300000, rate: 0.1 },
    { width: 400000, rate: 0.15 },
    { width: 500000, rate: 0.2 },
    { width: 2000000, rate: 0.25 },
    { width: Infinity, rate: 0.3 },
  ],
  salaryExemptionFraction: 1 / 3,
  salaryExemptionCap: 500000,
  minimumTax: 5000,
  newTaxpayerMinimum: 1000,
  rebateOnInvestment: 0.1,
  rebateOnIncome: 0.03,
  rebateCeiling: 750000,
};

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

/* ---------- number formatting ---------- */

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function fmt(n, grouping = "bd", decimals = 2) {
  const v = Number(n) || 0;
  const neg = v < 0;
  const abs = Math.abs(v);
  const parts = abs.toFixed(decimals).split(".");
  let int = parts[0];
  if (grouping === "bd" && int.length > 3) {
    const last3 = int.slice(-3);
    const rest = int.slice(0, -3);
    int = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + last3;
  } else {
    int = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  return (neg ? "-" : "") + int + (decimals ? "." + parts[1] : "");
}

const ONES = ["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
const TENS = ["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];

function under100(n) {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10), o = n % 10;
  return TENS[t] + (o ? "-" + ONES[o] : "");
}
function under1000(n) {
  const h = Math.floor(n / 100), r = n % 100;
  let s = "";
  if (h) s += ONES[h] + " Hundred";
  if (r) s += (s ? " " : "") + under100(r);
  return s;
}

function wordsInt(n, grouping) {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "Zero";
  const chunks = [];
  if (grouping === "bd") {
    const scales = [
      { v: 10000000, name: "Crore" },
      { v: 100000, name: "Lakh" },
      { v: 1000, name: "Thousand" },
    ];
    let rem = n;
    for (const s of scales) {
      const q = Math.floor(rem / s.v);
      if (q) {
        chunks.push((q >= 1000 ? wordsInt(q, "bd") : under1000(q)) + " " + s.name);
        rem -= q * s.v;
      }
    }
    if (rem) chunks.push(under1000(rem));
  } else {
    const scales = [
      { v: 1000000000, name: "Billion" },
      { v: 1000000, name: "Million" },
      { v: 1000, name: "Thousand" },
    ];
    let rem = n;
    for (const s of scales) {
      const q = Math.floor(rem / s.v);
      if (q) {
        chunks.push(under1000(q) + " " + s.name);
        rem -= q * s.v;
      }
    }
    if (rem) chunks.push(under1000(rem));
  }
  return chunks.join(" ");
}

function amountInWords(amount, grouping) {
  const v = round2(amount);
  const taka = Math.floor(Math.abs(v));
  const paisa = Math.round((Math.abs(v) - taka) * 100);
  let s = "Taka " + wordsInt(taka, grouping);
  if (paisa) s += " and " + under100(paisa) + " Paisa";
  return s + " only";
}

/* ---------- tax engine ---------- */

function slabWalk(taxableAboveThreshold) {
  const rows = [];
  let left = taxableAboveThreshold;
  for (const s of LAW.slabs) {
    const used = Math.min(left, s.width);
    rows.push({ rate: s.rate, width: s.width, used: Math.max(0, used), tax: Math.max(0, used) * s.rate });
    left -= used;
    if (left <= 0) break;
  }
  return rows;
}

function computeTax(input) {
  const {
    employmentIncome = 0,
    otherIncome = 0,
    category = "general",
    guardianOfDisabled = false,
    eligibleInvestment = 0,
    newTaxpayer = false,
  } = input;

  const salaryExemption = Math.min(
    employmentIncome * LAW.salaryExemptionFraction,
    LAW.salaryExemptionCap
  );
  const taxableEmployment = Math.max(0, employmentIncome - salaryExemption);
  const totalIncome = taxableEmployment + Math.max(0, otherIncome);

  const threshold =
    LAW.thresholds[category].amount + (guardianOfDisabled ? LAW.guardianBonus : 0);
  const above = Math.max(0, totalIncome - threshold);

  const ladder = slabWalk(above);
  const grossTax = ladder.reduce((a, r) => a + r.tax, 0);

  const rebate = Math.min(
    eligibleInvestment * LAW.rebateOnInvestment,
    totalIncome * LAW.rebateOnIncome,
    LAW.rebateCeiling
  );

  const afterRebate = Math.max(0, grossTax - rebate);
  const floor = totalIncome > threshold ? (newTaxpayer ? LAW.newTaxpayerMinimum : LAW.minimumTax) : 0;
  const annualTax = Math.max(afterRebate, floor);

  return {
    salaryExemption, taxableEmployment, totalIncome, threshold, above,
    ladder, grossTax, rebate, afterRebate, floor,
    minimumApplied: floor > 0 && afterRebate < floor,
    annualTax,
  };
}

/* ---------- defaults ---------- */

const uid = () => Math.random().toString(36).slice(2, 10);

const blankEmployee = (name = "New employee") => ({
  id: uid(),
  name,
  code: "",
  designation: "",
  department: "",
  joinDate: "",
  tin: "",
  bankName: "",
  bankAccount: "",
  payMode: "Bank transfer",
  // structure (monthly)
  basic: 0, houseRent: 0, medical: 0, conveyance: 0, food: 0, otherAllowance: 0,
  // month variables
  overtimeHours: 0, overtimeRate: 0, bonus: 0, arrears: 0, incentive: 0,
  workingDays: 30, lwpDays: 0,
  advance: 0, loan: 0, otherDeduction: 0, otherDeductionLabel: "Other deduction",
  // pf
  pfEnabled: true, pfEmployeeRate: 10, pfEmployerRate: 10, pfRecognised: true,
  // tax
  taxCategory: "general", guardianOfDisabled: false, newTaxpayer: false,
  annualBonusMonths: 2, otherIncome: 0, otherInvestment: 0,
  tdsMode: "auto", tdsManual: 0, spreadOver: 12,
  notes: "",
});

const defaultCompany = {
  name: "Your Company Ltd.",
  address: "House 00, Road 00, Gulshan, Dhaka 1212, Bangladesh",
  bin: "",
  logo: "",
  grouping: "bd",
  signatoryLeft: "Prepared by",
  signatoryRight: "Authorised signatory",
  footer: "This is a system-generated payslip. Please report discrepancies within 7 days of issue.",
};

/* ---------- derived payslip ---------- */

function buildPayslip(emp, period) {
  const e = emp;
  const num = (x) => Number(x) || 0;

  const grossStructure =
    num(e.basic) + num(e.houseRent) + num(e.medical) + num(e.conveyance) + num(e.food) + num(e.otherAllowance);

  const workingDays = Math.max(1, num(e.workingDays));
  const lwp = Math.min(num(e.lwpDays), workingDays);
  const perDay = grossStructure / workingDays;
  const lwpDeduction = round2(perDay * lwp);

  const overtime = round2(num(e.overtimeHours) * num(e.overtimeRate));

  const earnings = [
    { label: "Basic salary", amount: num(e.basic) },
    { label: "House rent allowance", amount: num(e.houseRent) },
    { label: "Medical allowance", amount: num(e.medical) },
    { label: "Conveyance allowance", amount: num(e.conveyance) },
    { label: "Food allowance", amount: num(e.food) },
    { label: "Other allowance", amount: num(e.otherAllowance) },
    { label: "Overtime", amount: overtime },
    { label: "Festival bonus", amount: num(e.bonus) },
    { label: "Incentive", amount: num(e.incentive) },
    { label: "Arrears", amount: num(e.arrears) },
  ].filter((r) => r.amount > 0);

  const grossEarnings = earnings.reduce((a, r) => a + r.amount, 0);

  const pfEmployee = e.pfEnabled ? round2((num(e.basic) * num(e.pfEmployeeRate)) / 100) : 0;
  const pfEmployer = e.pfEnabled ? round2((num(e.basic) * num(e.pfEmployerRate)) / 100) : 0;

  // annualised taxable employment income
  const annualRegular = grossStructure * 12;
  const annualBonus = num(e.bonus) > 0 ? num(e.bonus) * num(e.annualBonusMonths) : 0;
  const annualEmployerPf = e.pfEnabled && e.pfRecognised ? pfEmployer * 12 : 0;
  const employmentIncome = annualRegular + annualBonus + annualEmployerPf;

  const eligibleInvestment =
    (e.pfEnabled ? pfEmployee * 12 + (e.pfRecognised ? pfEmployer * 12 : 0) : 0) + num(e.otherInvestment);

  const tax = computeTax({
    employmentIncome,
    otherIncome: num(e.otherIncome),
    category: e.taxCategory,
    guardianOfDisabled: e.guardianOfDisabled,
    eligibleInvestment,
    newTaxpayer: e.newTaxpayer,
  });

  const spread = Math.max(1, num(e.spreadOver) || 12);
  const autoTds = round2(tax.annualTax / spread);
  const tds = e.tdsMode === "manual" ? round2(num(e.tdsManual)) : autoTds;

  const deductions = [
    { label: `Provident fund (employee ${num(e.pfEmployeeRate)}%)`, amount: pfEmployee },
    { label: "Income tax deducted at source", amount: tds },
    { label: `Leave without pay (${lwp} day${lwp === 1 ? "" : "s"})`, amount: lwpDeduction },
    { label: "Salary advance", amount: num(e.advance) },
    { label: "Loan repayment", amount: num(e.loan) },
    { label: e.otherDeductionLabel || "Other deduction", amount: num(e.otherDeduction) },
  ].filter((r) => r.amount > 0);

  const totalDeductions = deductions.reduce((a, r) => a + r.amount, 0);
  const netPay = round2(grossEarnings - totalDeductions);

  return {
    period, grossStructure, earnings, grossEarnings, deductions, totalDeductions,
    netPay, pfEmployee, pfEmployer, tds, autoTds, tax, employmentIncome,
    eligibleInvestment, annualBonus, workingDays, lwp, payableDays: workingDays - lwp,
  };
}

/* ============================================================
   CSV / TSV IMPORT
   ============================================================ */

function parseDelimited(text) {
  const t = String(text || "").replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "").trim();
  if (!t) return [];
  const head = t.split("\n")[0];
  const delim = head.split("\t").length > head.split(",").length ? "\t" : ",";
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((r) => r.some((x) => String(x).trim() !== ""));
}

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

const EMPLOYEE_COLUMNS = [
  { key: "code", head: "Employee ID", type: "text", aliases: ["empid", "employeeid", "employeecode", "empcode", "code", "id", "employeeno"] },
  { key: "name", head: "Name", type: "text", aliases: ["name", "employeename", "fullname"] },
  { key: "designation", head: "Designation", type: "text", aliases: ["designation", "title", "position"] },
  { key: "department", head: "Department", type: "text", aliases: ["department", "dept", "section"] },
  { key: "joinDate", head: "Joining Date", type: "date", aliases: ["joiningdate", "joindate", "doj", "dateofjoining"] },
  { key: "tin", head: "eTIN", type: "text", aliases: ["etin", "tin", "tinno", "tinnumber"] },
  { key: "bankName", head: "Bank", type: "text", aliases: ["bank", "bankname"] },
  { key: "bankAccount", head: "Account No", type: "text", aliases: ["accountno", "bankaccount", "accountnumber", "acno", "ac"] },
  { key: "payMode", head: "Pay Mode", type: "text", aliases: ["paymode", "paymentmode", "modeofpayment"] },
  { key: "basic", head: "Basic", type: "num", aliases: ["basic", "basicsalary", "basicpay"] },
  { key: "houseRent", head: "House Rent", type: "num", aliases: ["houserent", "hra", "houserentallowance", "rent"] },
  { key: "medical", head: "Medical", type: "num", aliases: ["medical", "medicalallowance"] },
  { key: "conveyance", head: "Conveyance", type: "num", aliases: ["conveyance", "conveyanceallowance", "transport", "transportallowance"] },
  { key: "food", head: "Food", type: "num", aliases: ["food", "foodallowance", "lunch", "lunchallowance"] },
  { key: "otherAllowance", head: "Other Allowance", type: "num", aliases: ["otherallowance", "specialallowance", "mobileallowance", "special", "other"] },
  { key: "workingDays", head: "Working Days", type: "num", aliases: ["workingdays", "stddays", "standarddays", "monthdays"] },
  { key: "pfEnabled", head: "PF Y/N", type: "bool", aliases: ["pf", "pfenabled", "providentfund", "pfapplicable"] },
  { key: "pfEmployeeRate", head: "PF Employee %", type: "num", aliases: ["pfemployee", "pfemployeerate", "pfemp", "employeepf"] },
  { key: "pfEmployerRate", head: "PF Employer %", type: "num", aliases: ["pfemployer", "pfemployerrate", "employerpf", "companypf"] },
  { key: "taxCategory", head: "Tax Category", type: "cat", aliases: ["taxcategory", "category", "taxstatus"] },
  { key: "otherIncome", head: "Other Annual Income", type: "num", aliases: ["otherincome", "otherannualincome"] },
  { key: "otherInvestment", head: "Other Eligible Investment", type: "num", aliases: ["otherinvestment", "investment", "eligibleinvestment"] },
  { key: "annualBonusMonths", head: "Bonuses Per Year", type: "num", aliases: ["bonusesperyear", "bonusmonths", "annualbonusmonths", "festivalbonuscount"] },
];

const MONTHLY_COLUMNS = [
  { key: "code", head: "Employee ID", type: "text", aliases: ["empid", "employeeid", "employeecode", "empcode", "code", "id", "employeeno"] },
  { key: "name", head: "Name", type: "text", aliases: ["name", "employeename", "fullname"] },
  { key: "workingDays", head: "Working Days", type: "num", aliases: ["workingdays", "stddays", "monthdays", "totaldays"] },
  { key: "lwpDays", head: "LWP Days", type: "num", aliases: ["lwp", "lwpdays", "absent", "absentdays", "absence", "unpaidleave", "leavewithoutpay"] },
  { key: "overtimeHours", head: "OT Hours", type: "num", aliases: ["othours", "overtimehours", "ot", "overtime"] },
  { key: "overtimeRate", head: "OT Rate", type: "num", aliases: ["otrate", "overtimerate", "ratperhour", "otrateperhour"] },
  { key: "bonus", head: "Festival Bonus", type: "num", aliases: ["bonus", "festivalbonus", "eidbonus"] },
  { key: "incentive", head: "Incentive", type: "num", aliases: ["incentive", "commission", "performancebonus"] },
  { key: "arrears", head: "Arrears", type: "num", aliases: ["arrears", "arrear", "backpay"] },
  { key: "advance", head: "Salary Advance", type: "num", aliases: ["advance", "salaryadvance", "advancesalary"] },
  { key: "loan", head: "Loan Repayment", type: "num", aliases: ["loan", "loanrepayment", "loandeduction", "loaninstalment"] },
  { key: "otherDeductionLabel", head: "Other Deduction Label", type: "text", aliases: ["otherdeductionlabel", "deductionlabel", "otherlabel"] },
  { key: "otherDeduction", head: "Other Deduction", type: "num", aliases: ["otherdeduction", "otherdeductions", "misc", "miscdeduction"] },
  { key: "tdsManual", head: "TDS Override", type: "num", aliases: ["tds", "tdsoverride", "manualtds", "tax", "incometax"] },
  { key: "notes", head: "Note", type: "text", aliases: ["note", "notes", "remarks", "comment"] },
];

const MONTHLY_RESET = {
  overtimeHours: 0, overtimeRate: 0, bonus: 0, incentive: 0, arrears: 0,
  lwpDays: 0, advance: 0, loan: 0, otherDeduction: 0, notes: "",
};

const CAT_ALIASES = {
  general: "general", male: "general", man: "general", regular: "general", normal: "general",
  female: "female_senior", woman: "female_senior", women: "female_senior", senior: "female_senior", "65": "female_senior",
  disabled: "disabled", disability: "disabled", pwd: "disabled", physicallychallenged: "disabled",
  thirdgender: "third_gender", hijra: "third_gender",
  freedomfighter: "freedom_fighter", ff: "freedom_fighter", warwounded: "freedom_fighter",
};

function coerce(raw, type) {
  const s = String(raw ?? "").trim();
  if (s === "") return null;
  if (type === "num") {
    const n = Number(s.replace(/[,\s৳]/g, "").replace(/^\(/, "-").replace(/\)$/, ""));
    return isFinite(n) ? n : NaN;
  }
  if (type === "bool") {
    if (/^(y|yes|true|1|on|applicable)$/i.test(s)) return true;
    if (/^(n|no|false|0|off|na|notapplicable)$/i.test(s)) return false;
    return NaN;
  }
  if (type === "cat") {
    const k = CAT_ALIASES[norm(s)];
    return k || (LAW.thresholds[s] ? s : NaN);
  }
  if (type === "date") {
    const real = (iso) => {
      const [y, mo, dy] = iso.split("-").map(Number);
      const d = new Date(Date.UTC(y, mo - 1, dy));
      return d.getUTCFullYear() === y && d.getUTCMonth() === mo - 1 && d.getUTCDate() === dy ? iso : NaN;
    };
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return real(s);
    const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
    if (m) return real(`${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`);
    const d = new Date(s);
    return isNaN(d) ? NaN : d.toISOString().slice(0, 10);
  }
  return s;
}

function mapColumns(headerRow, columns) {
  const mapped = {}, unknown = [];
  headerRow.forEach((h, i) => {
    const n = norm(h);
    if (!n) return;
    const col = columns.find((c) => c.key.toLowerCase() === n || norm(c.head) === n || c.aliases.includes(n));
    if (col && mapped[col.key] === undefined) mapped[col.key] = i;
    else if (!col) unknown.push(String(h).trim());
  });
  return { mapped, unknown };
}

function readSheet(text, columns) {
  const grid = parseDelimited(text);
  if (grid.length < 2) return { ok: false, message: "Need a header row plus at least one row of data.", rows: [], unknown: [], mapped: {} };
  const { mapped, unknown } = mapColumns(grid[0], columns);
  const recognised = Object.keys(mapped);
  if (!recognised.length) return { ok: false, message: "No column headings recognised. Download the template to see expected names.", rows: [], unknown, mapped };

  const rows = grid.slice(1).map((cells, n) => {
    const values = {}, errors = [];
    for (const col of columns) {
      const i = mapped[col.key];
      if (i === undefined) continue;
      const v = coerce(cells[i], col.type);
      if (v === null) continue;
      if (Number.isNaN(v) || v === undefined) { errors.push(`${col.head}: cannot read "${String(cells[i]).trim()}"`); continue; }
      values[col.key] = v;
    }
    return { line: n + 2, values, errors };
  });
  return { ok: true, rows, unknown, mapped, recognised };
}

function buildTemplate(columns, sample) {
  const esc = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [columns.map((c) => esc(c.head)).join(","), ...sample.map((r) => columns.map((c) => esc(r[c.key] ?? "")).join(","))].join("\n");
}

const EMP_SAMPLE = [
  { code: "EMP-001", name: "Rahim Uddin", designation: "Senior Accountant", department: "Finance", joinDate: "2023-04-01", tin: "123456789012", bankName: "BRAC Bank", bankAccount: "1501xxxxxxxx", payMode: "Bank transfer", basic: 45000, houseRent: 22500, medical: 7500, conveyance: 3750, food: 0, otherAllowance: 0, workingDays: 30, pfEnabled: "Y", pfEmployeeRate: 10, pfEmployerRate: 10, taxCategory: "general", otherIncome: 0, otherInvestment: 0, annualBonusMonths: 2 },
  { code: "EMP-002", name: "Fatema Begum", designation: "HR Officer", department: "Admin", joinDate: "2024-07-15", tin: "", bankName: "City Bank", bankAccount: "2301xxxxxxxx", payMode: "Bank transfer", basic: 28000, houseRent: 14000, medical: 4667, conveyance: 2333, food: 0, otherAllowance: 0, workingDays: 30, pfEnabled: "Y", pfEmployeeRate: 10, pfEmployerRate: 10, taxCategory: "female", otherIncome: 0, otherInvestment: 0, annualBonusMonths: 2 },
];

const MON_SAMPLE = [
  { code: "EMP-001", name: "Rahim Uddin", workingDays: 30, lwpDays: 0, overtimeHours: 0, overtimeRate: 0, bonus: 0, incentive: 5000, arrears: 0, advance: 0, loan: 2000, otherDeductionLabel: "", otherDeduction: 0, tdsManual: "", notes: "" },
  { code: "EMP-002", name: "Fatema Begum", workingDays: 30, lwpDays: 2, overtimeHours: 6, overtimeRate: 180, bonus: 0, incentive: 0, arrears: 0, advance: 3000, loan: 0, otherDeductionLabel: "", otherDeduction: 0, tdsManual: "", notes: "" },
];

function downloadText(name, text, mime = "text/csv;charset=utf-8") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: mime }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* Artifacts run in a sandboxed iframe where window.print() is blocked.
   So we build a self-contained HTML document and hand it to a real
   browser window — popup first, file download as fallback. */
function makePrintable(innerHtml, title, css) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${String(title).replace(/[<>&]/g, "")}</title>
<style>
${css}
html,body{margin:0;padding:0;background:#fff;}
.pd-root{background:#fff;min-height:0;padding:10mm 0;}
.pd-paperwrap{box-shadow:none;padding:0;border-radius:0;max-width:186mm;margin:0 auto 14mm;}
@media print{
  @page{size:A4;margin:12mm;}
  .pd-root{padding:0;}
  .pd-paperwrap{margin:0;page-break-after:always;break-after:page;}
  .pd-paperwrap:last-child{page-break-after:auto;break-after:auto;}
}
</style></head>
<body><div class="pd-root">${innerHtml}</div>
<script>
window.addEventListener('load', function(){ setTimeout(function(){ try{ window.print(); }catch(e){} }, 600); });
<\/script>
</body></html>`;
}

function sendToPrinter(node, title, css) {
  if (!node || !node.innerHTML.trim()) return "empty";
  const html = makePrintable(node.innerHTML, title, css);
  try {
    const w = window.open("", "_blank");
    if (w && w.document) {
      w.document.open();
      w.document.write(html);
      w.document.close();
      return "window";
    }
  } catch (_) {}
  downloadText(title.replace(/[^\w-]+/g, "-") + ".html", html, "text/html;charset=utf-8");
  return "download";
}

/* ============================================================
   UI
   ============================================================ */

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Familjen+Grotesk:wght@500;600;700&family=Public+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;700&family=Noto+Sans+Bengali:wght@400;600&display=swap');

.pd-root{
  --ink:#0D1B18; --panel:#13241F; --raise:#1A2F28; --line:#28433A;
  --paper:#FCFBF7; --papline:#DAD6CA;
  --jute:#D4A02C; --mint:#67C29A; --brick:#C9705A;
  --text:#E6EFEA; --mute:#8AA298; --dim:#5F7970;
  background:var(--ink); color:var(--text); min-height:100vh;
  font-family:'Public Sans',system-ui,-apple-system,sans-serif;
  font-size:14px; line-height:1.5; -webkit-font-smoothing:antialiased;
}
.pd-root *{box-sizing:border-box;}
.pd-root button{font-family:inherit;cursor:pointer;}
.pd-root input,.pd-root select,.pd-root textarea{font-family:inherit;}
.pd-root :focus-visible{outline:2px solid var(--jute);outline-offset:2px;}
.pd-mono{font-family:'JetBrains Mono',ui-monospace,monospace;font-variant-numeric:tabular-nums;}
.pd-tk{font-family:'Noto Sans Bengali','Public Sans',sans-serif;}

/* top bar */
.pd-bar{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:14px;flex-wrap:wrap;
  padding:12px 18px;background:rgba(13,27,24,.92);backdrop-filter:blur(8px);border-bottom:1px solid var(--line);}
.pd-brand{display:flex;align-items:baseline;gap:9px;margin-right:auto;}
.pd-brand b{font-family:'Familjen Grotesk',sans-serif;font-weight:700;font-size:19px;letter-spacing:-.02em;}
.pd-brand span{color:var(--dim);font-size:11px;letter-spacing:.14em;text-transform:uppercase;}
.pd-sigil{width:26px;height:26px;border-radius:6px;background:var(--jute);color:var(--ink);
  display:grid;place-items:center;font-weight:700;font-size:15px;align-self:center;}

.pd-btn{border:1px solid var(--line);background:var(--raise);color:var(--text);
  padding:7px 13px;border-radius:7px;font-size:13px;font-weight:500;transition:.15s;}
.pd-btn:hover{border-color:var(--jute);color:#fff;}
.pd-btn-primary{background:var(--jute);border-color:var(--jute);color:#231A05;font-weight:600;}
.pd-btn-primary:hover{background:#E4AF35;color:#231A05;}
.pd-btn-quiet{background:transparent;border-color:transparent;color:var(--mute);padding:5px 8px;}
.pd-btn-quiet:hover{color:var(--brick);border-color:transparent;}

/* layout */
.pd-shell{display:grid;grid-template-columns:214px minmax(0,1fr) minmax(0,1fr);gap:18px;padding:18px;align-items:start;}
@media(max-width:1180px){.pd-shell{grid-template-columns:190px minmax(0,1fr);}}
@media(max-width:820px){.pd-shell{grid-template-columns:1fr;padding:12px;gap:12px;}}

.pd-col{display:flex;flex-direction:column;gap:14px;min-width:0;}
.pd-sticky{position:sticky;top:74px;}
@media(max-width:820px){.pd-sticky{position:static;}}

/* cards */
.pd-card{background:var(--panel);border:1px solid var(--line);border-radius:12px;overflow:hidden;}
.pd-card > h3{margin:0;padding:11px 14px;font-family:'Familjen Grotesk',sans-serif;font-size:12px;
  font-weight:600;letter-spacing:.13em;text-transform:uppercase;color:var(--jute);
  border-bottom:1px solid var(--line);display:flex;align-items:center;gap:8px;}
.pd-card > h3 em{margin-left:auto;font-style:normal;color:var(--dim);letter-spacing:.04em;text-transform:none;font-size:11px;}
.pd-body{padding:13px 14px;display:flex;flex-direction:column;gap:11px;}

/* roster */
.pd-roster{display:flex;flex-direction:column;gap:3px;padding:8px;max-height:340px;overflow-y:auto;}
.pd-emp{display:flex;align-items:center;gap:8px;width:100%;text-align:left;border:1px solid transparent;
  background:transparent;color:var(--mute);padding:8px 9px;border-radius:7px;font-size:13px;transition:.13s;}
.pd-emp:hover{background:var(--raise);color:var(--text);}
.pd-emp.on{background:var(--raise);border-color:var(--jute);color:#fff;}
.pd-emp b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.pd-emp i{font-style:normal;margin-left:auto;font-size:11px;color:var(--dim);}
.pd-emp.on i{color:var(--jute);}

/* fields */
.pd-grid{display:grid;grid-template-columns:1fr 1fr;gap:9px;}
.pd-grid-3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:9px;}
@media(max-width:520px){.pd-grid-3{grid-template-columns:1fr 1fr;}}
.pd-f{display:flex;flex-direction:column;gap:4px;min-width:0;}
.pd-f > label{font-size:10.5px;letter-spacing:.07em;text-transform:uppercase;color:var(--dim);font-weight:600;}
.pd-f input,.pd-f select,.pd-f textarea{
  background:var(--ink);border:1px solid var(--line);color:var(--text);
  border-radius:6px;padding:7px 9px;font-size:13px;width:100%;}
.pd-f input:hover,.pd-f select:hover{border-color:#37564B;}
.pd-f input[type=number]{font-family:'JetBrains Mono',monospace;font-variant-numeric:tabular-nums;text-align:right;}
.pd-check{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--mute);cursor:pointer;}
.pd-check input{accent-color:var(--jute);width:15px;height:15px;}

.pd-note{font-size:11.5px;color:var(--dim);line-height:1.45;}
.pd-split{display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap;}

.pd-tot{display:flex;justify-content:space-between;align-items:baseline;
  padding:8px 10px;background:var(--raise);border-radius:7px;font-size:12.5px;color:var(--mute);}
.pd-tot b{font-family:'JetBrains Mono',monospace;font-size:14px;color:var(--text);font-weight:500;}

/* tds ladder — signature element */
.pd-ladder{display:flex;flex-direction:column;gap:0;}
.pd-rung{display:grid;grid-template-columns:78px minmax(0,1fr) 84px;gap:10px;align-items:center;
  padding:7px 0;border-bottom:1px dashed var(--line);}
.pd-rung:last-child{border-bottom:none;}
.pd-rung-lab{font-size:11px;color:var(--mute);font-family:'JetBrains Mono',monospace;}
.pd-rung-track{height:11px;background:var(--ink);border-radius:3px;overflow:hidden;border:1px solid var(--line);}
.pd-rung-fill{height:100%;transition:width .35s cubic-bezier(.3,.8,.4,1);}
.pd-rung-amt{text-align:right;font-family:'JetBrains Mono',monospace;font-size:12px;}
.pd-rung.zero{opacity:.34;}
.pd-line{display:flex;justify-content:space-between;gap:12px;font-size:12.5px;padding:4px 0;}
.pd-line span{color:var(--mute);}
.pd-line b{font-family:'JetBrains Mono',monospace;font-weight:500;}
.pd-line.hi{border-top:1px solid var(--line);margin-top:5px;padding-top:9px;}
.pd-line.hi b{color:var(--jute);font-size:15px;font-weight:700;}
.pd-flag{font-size:11px;color:var(--jute);background:rgba(212,160,44,.1);
  border:1px solid rgba(212,160,44,.3);border-radius:5px;padding:6px 9px;line-height:1.4;}

/* ---------- the paper ---------- */
.pd-paperwrap{background:var(--paper);border-radius:12px;padding:20px;color:#1A1A17;
  box-shadow:0 18px 44px rgba(0,0,0,.42);}
.pd-paper{font-family:'Public Sans',sans-serif;font-size:11.5px;line-height:1.45;}
.pd-paper h1,.pd-paper h2,.pd-paper p{margin:0;}
.pd-ph{display:flex;gap:14px;align-items:flex-start;padding-bottom:11px;border-bottom:2px solid #1A1A17;}
.pd-ph img{max-height:46px;max-width:130px;object-fit:contain;}
.pd-ph-txt{min-width:0;}
.pd-ph-txt h1{font-family:'Familjen Grotesk',sans-serif;font-size:19px;font-weight:700;letter-spacing:-.02em;line-height:1.15;}
.pd-ph-txt p{color:#5B5B52;font-size:10.5px;margin-top:3px;}
.pd-ph-tag{margin-left:auto;text-align:right;flex-shrink:0;}
.pd-ph-tag b{display:block;font-family:'Familjen Grotesk',sans-serif;font-size:11px;
  letter-spacing:.18em;text-transform:uppercase;}
.pd-ph-tag span{font-family:'JetBrains Mono',monospace;font-size:13px;font-weight:500;}

.pd-meta{display:grid;grid-template-columns:1fr 1fr;gap:0 22px;padding:10px 0;border-bottom:1px solid var(--papline);}
@media(max-width:520px){.pd-meta{grid-template-columns:1fr;}}
.pd-mrow{display:flex;gap:8px;padding:2.5px 0;border-bottom:1px dotted #E3E0D6;}
.pd-mrow span{color:#6E6E63;min-width:88px;font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;}
.pd-mrow b{font-weight:600;overflow:hidden;text-overflow:ellipsis;}

.pd-cols{display:grid;grid-template-columns:1fr 1fr;gap:0;}
@media(max-width:520px){.pd-cols{grid-template-columns:1fr;}}
.pd-side{padding:9px 0;}
.pd-side + .pd-side{border-left:1px solid var(--papline);padding-left:14px;}
@media(max-width:520px){.pd-side + .pd-side{border-left:none;padding-left:0;border-top:1px solid var(--papline);}}
.pd-side > h2{font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#6E6E63;
  font-weight:700;padding-bottom:5px;border-bottom:1px solid var(--papline);margin-bottom:5px;}
.pd-side.pd-r{padding-right:0;}
.pd-side.pd-l{padding-right:14px;}
@media(max-width:520px){.pd-side.pd-l{padding-right:0;}}
.pd-item{display:flex;justify-content:space-between;gap:10px;padding:3px 0;}
.pd-item b{font-family:'JetBrains Mono',monospace;font-weight:400;}
.pd-sum{display:flex;justify-content:space-between;gap:10px;margin-top:6px;padding-top:5px;
  border-top:1px solid #1A1A17;font-weight:700;}
.pd-sum b{font-family:'JetBrains Mono',monospace;}

.pd-net{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;
  margin-top:11px;padding:11px 13px;background:#1A1A17;color:var(--paper);border-radius:7px;}
.pd-net-l{font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:#B6B4A5;}
.pd-net-v{font-family:'JetBrains Mono',monospace;font-size:23px;font-weight:700;letter-spacing:-.02em;}
.pd-words{margin-top:7px;padding:7px 11px;border:1px dashed var(--papline);border-radius:6px;
  font-size:11px;font-style:italic;color:#4A4A42;}
.pd-att{display:flex;gap:16px;flex-wrap:wrap;margin-top:9px;font-size:10.5px;color:#6E6E63;}
.pd-att b{color:#1A1A17;font-family:'JetBrains Mono',monospace;}
.pd-sign{display:flex;justify-content:space-between;gap:24px;margin-top:34px;}
.pd-sign div{flex:1;border-top:1px solid #1A1A17;padding-top:5px;font-size:10px;
  text-transform:uppercase;letter-spacing:.1em;color:#6E6E63;}
.pd-sign div:last-child{text-align:right;}
.pd-foot{margin-top:12px;padding-top:8px;border-top:1px solid var(--papline);
  font-size:9.5px;color:#8A897E;display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap;}

/* import sheet */
.pd-modal{position:fixed;inset:0;z-index:60;background:rgba(5,12,10,.74);
  display:flex;align-items:flex-start;justify-content:center;padding:24px 14px;overflow-y:auto;}
.pd-sheet{width:100%;max-width:940px;background:var(--panel);border:1px solid var(--line);
  border-radius:14px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.5);}
.pd-sheet-h{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 15px;border-bottom:1px solid var(--line);}
.pd-sheet-h b{font-family:'Familjen Grotesk',sans-serif;font-size:15px;margin-right:auto;}
.pd-sheet-b{padding:15px;display:flex;flex-direction:column;gap:12px;}
.pd-tabs{display:flex;gap:5px;padding:11px 15px 0;}
.pd-tab{border:1px solid var(--line);border-bottom:none;background:var(--ink);color:var(--mute);
  padding:8px 14px;border-radius:8px 8px 0 0;font-size:12.5px;font-weight:500;}
.pd-tab.on{background:var(--panel);color:var(--jute);border-color:var(--jute);}
.pd-drop{border:1px dashed var(--line);border-radius:9px;padding:14px;display:flex;
  flex-direction:column;gap:9px;background:var(--ink);}
.pd-drop textarea{background:var(--panel);border:1px solid var(--line);color:var(--text);
  border-radius:6px;padding:9px;font-size:11.5px;font-family:'JetBrains Mono',monospace;
  width:100%;resize:vertical;}
.pd-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;}
.pd-chip{font-size:10.5px;font-family:'JetBrains Mono',monospace;padding:3px 7px;border-radius:4px;
  background:var(--raise);border:1px solid var(--line);color:var(--mute);}
.pd-chip.ok{color:var(--mint);border-color:rgba(103,194,154,.35);}
.pd-chip.skip{color:var(--dim);}
.pd-chip.bad{color:var(--brick);border-color:rgba(201,112,90,.4);}
.pd-scroll{max-height:270px;overflow:auto;border:1px solid var(--line);border-radius:8px;}
.pd-table{width:100%;border-collapse:collapse;font-size:11px;font-family:'JetBrains Mono',monospace;}
.pd-table th{position:sticky;top:0;background:var(--raise);color:var(--jute);text-align:left;
  padding:6px 8px;font-weight:500;font-size:10px;letter-spacing:.06em;text-transform:uppercase;
  border-bottom:1px solid var(--line);white-space:nowrap;}
.pd-table td{padding:5px 8px;border-bottom:1px solid rgba(40,67,58,.55);white-space:nowrap;color:var(--text);}
.pd-table tr.new td{color:var(--mint);}
.pd-table tr.bad td{color:var(--brick);}
.pd-alert{font-size:12px;border-radius:7px;padding:9px 11px;line-height:1.45;}
.pd-alert.warn{color:var(--jute);background:rgba(212,160,44,.1);border:1px solid rgba(212,160,44,.3);}
.pd-alert.err{color:var(--brick);background:rgba(201,112,90,.1);border:1px solid rgba(201,112,90,.3);}
.pd-alert.good{color:var(--mint);background:rgba(103,194,154,.09);border:1px solid rgba(103,194,154,.3);}

/* print */
.pd-batch{display:none;}
@media print{
  @page{size:A4;margin:12mm;}
  .pd-root{background:#fff !important;}
  .pd-bar,.pd-noprint{display:none !important;}
  .pd-shell{display:block;padding:0;}
  .pd-paperwrap{box-shadow:none;padding:0;border-radius:0;}
  .pd-root.batch .pd-single{display:none;}
  .pd-root.batch .pd-batch{display:block;}
  .pd-batch .pd-paperwrap{page-break-after:always;}
  .pd-batch .pd-paperwrap:last-child{page-break-after:auto;}
}
@media(prefers-reduced-motion:reduce){.pd-root *{transition:none !important;}}
`;

/* ---------- small components ---------- */

function Field({ label, children }) {
  return (
    <div className="pd-f">
      <label>{label}</label>
      {children}
    </div>
  );
}

function Num({ value, onChange, step = 1, min }) {
  return (
    <input
      type="number"
      step={step}
      min={min}
      value={value === 0 ? 0 : value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
      onFocus={(e) => e.target.select()}
    />
  );
}

function Card({ title, meta, children }) {
  return (
    <section className="pd-card">
      <h3>{title}{meta ? <em>{meta}</em> : null}</h3>
      <div className="pd-body">{children}</div>
    </section>
  );
}

/* ---------- the payslip document ---------- */

function Payslip({ company, emp, slip, period }) {
  const g = company.grouping;
  const M = (n) => fmt(n, g);
  return (
    <div className="pd-paperwrap">
      <div className="pd-paper">
        <header className="pd-ph">
          {company.logo ? <img src={company.logo} alt="" /> : null}
          <div className="pd-ph-txt">
            <h1>{company.name || "Company name"}</h1>
            <p>{company.address}{company.bin ? ` · BIN ${company.bin}` : ""}</p>
          </div>
          <div className="pd-ph-tag">
            <b>Payslip</b>
            <span>{MONTHS[period.month]} {period.year}</span>
          </div>
        </header>

        <div className="pd-meta">
          <div>
            <div className="pd-mrow"><span>Employee</span><b>{emp.name}</b></div>
            <div className="pd-mrow"><span>ID</span><b>{emp.code || "—"}</b></div>
            <div className="pd-mrow"><span>Designation</span><b>{emp.designation || "—"}</b></div>
            <div className="pd-mrow"><span>Department</span><b>{emp.department || "—"}</b></div>
          </div>
          <div>
            <div className="pd-mrow"><span>Date of joining</span><b>{emp.joinDate || "—"}</b></div>
            <div className="pd-mrow"><span>e-TIN</span><b>{emp.tin || "—"}</b></div>
            <div className="pd-mrow"><span>Bank</span><b>{emp.bankName || "—"}</b></div>
            <div className="pd-mrow"><span>Account</span><b>{emp.bankAccount || "—"}</b></div>
          </div>
        </div>

        <div className="pd-cols">
          <div className="pd-side pd-l">
            <h2>Earnings</h2>
            {slip.earnings.length === 0 && <div className="pd-item"><span>No earnings entered</span><b>0.00</b></div>}
            {slip.earnings.map((r) => (
              <div className="pd-item" key={r.label}><span>{r.label}</span><b>{M(r.amount)}</b></div>
            ))}
            <div className="pd-sum"><span>Gross earnings</span><b>{M(slip.grossEarnings)}</b></div>
          </div>
          <div className="pd-side pd-r">
            <h2>Deductions</h2>
            {slip.deductions.length === 0 && <div className="pd-item"><span>No deductions</span><b>0.00</b></div>}
            {slip.deductions.map((r) => (
              <div className="pd-item" key={r.label}><span>{r.label}</span><b>{M(r.amount)}</b></div>
            ))}
            <div className="pd-sum"><span>Total deductions</span><b>{M(slip.totalDeductions)}</b></div>
          </div>
        </div>

        <div className="pd-net">
          <span className="pd-net-l">Net pay · {emp.payMode}</span>
          <span className="pd-net-v"><span className="pd-tk">৳</span> {M(slip.netPay)}</span>
        </div>
        <div className="pd-words">{amountInWords(slip.netPay, g)}</div>

        <div className="pd-att">
          <span>Working days <b>{slip.workingDays}</b></span>
          <span>Paid days <b>{slip.payableDays}</b></span>
          <span>LWP <b>{slip.lwp}</b></span>
          {emp.pfEnabled && <span>Employer PF contribution <b>{M(slip.pfEmployer)}</b></span>}
          <span>TDS basis <b>{emp.tdsMode === "manual" ? "Manual" : "Annualised"}</b></span>
        </div>

        {emp.notes ? <div className="pd-words" style={{ fontStyle: "normal" }}>{emp.notes}</div> : null}

        <div className="pd-sign">
          <div>{company.signatoryLeft}</div>
          <div>{company.signatoryRight}</div>
        </div>
        <div className="pd-foot">
          <span>{company.footer}</span>
          <span>Tax computed under {LAW.label}</span>
        </div>
      </div>
    </div>
  );
}

/* ---------- import sheet ---------- */

function ImportSheet({ mode, setMode, employees, grouping, onClose, onApplyEmployees, onApplyMonthly }) {
  const [text, setText] = useState("");
  const [resetOthers, setResetOthers] = useState(true);
  const [fileName, setFileName] = useState("");

  const columns = mode === "employees" ? EMPLOYEE_COLUMNS : MONTHLY_COLUMNS;
  const sheet = useMemo(() => (text.trim() ? readSheet(text, columns) : null), [text, columns]);

  const analysis = useMemo(() => {
    if (!sheet?.ok) return null;
    const byCode = new Map(employees.filter((e) => e.code).map((e) => [String(e.code).trim().toLowerCase(), e]));
    const byName = new Map(employees.map((e) => [e.name.trim().toLowerCase(), e]));
    let created = 0, updated = 0, unmatched = 0, bad = 0;
    const rows = sheet.rows.map((r) => {
      const code = String(r.values.code || "").trim().toLowerCase();
      const name = String(r.values.name || "").trim().toLowerCase();
      const hit = (code && byCode.get(code)) || (name && byName.get(name)) || null;
      let verdict;
      if (r.errors.length) { verdict = "error"; bad++; }
      else if (hit) { verdict = "update"; updated++; }
      else if (mode === "employees") { verdict = "new"; created++; }
      else { verdict = "unmatched"; unmatched++; }
      return { ...r, hit, verdict };
    });
    return { rows, created, updated, unmatched, bad };
  }, [sheet, employees, mode]);

  const onFile = (ev) => {
    const f = ev.target.files?.[0];
    if (!f) return;
    setFileName(f.name);
    const r = new FileReader();
    r.onload = () => setText(String(r.result));
    r.readAsText(f);
  };

  const apply = () => {
    if (!analysis) return;
    const good = analysis.rows.filter((r) => r.verdict === "new" || r.verdict === "update");
    if (mode === "employees") onApplyEmployees(good);
    else onApplyMonthly(good, resetOthers);
    onClose();
  };

  const preview = analysis?.rows.slice(0, 30) || [];
  const cols = columns.filter((c) => sheet?.mapped?.[c.key] !== undefined);
  const applicable = analysis ? analysis.created + analysis.updated : 0;

  return (
    <div className="pd-modal" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pd-sheet">
        <div className="pd-tabs">
          <button className={"pd-tab" + (mode === "employees" ? " on" : "")} onClick={() => { setMode("employees"); setText(""); setFileName(""); }}>
            1 · Employee records
          </button>
          <button className={"pd-tab" + (mode === "monthly" ? " on" : "")} onClick={() => { setMode("monthly"); setText(""); setFileName(""); }}>
            2 · Monthly payroll
          </button>
        </div>

        <div className="pd-sheet-h">
          <b>{mode === "employees" ? "Import employee master" : "Import this month's variables"}</b>
          <button className="pd-btn" onClick={() => downloadText(
            mode === "employees" ? "employee-master-template.csv" : "monthly-payroll-template.csv",
            buildTemplate(columns, mode === "employees" ? EMP_SAMPLE : MON_SAMPLE)
          )}>Download template</button>
          <button className="pd-btn pd-btn-quiet" onClick={onClose}>Close</button>
        </div>

        <div className="pd-sheet-b">
          <p className="pd-note">
            {mode === "employees"
              ? "Sets up people and their standing salary structure. Rows are matched on Employee ID — an existing ID is updated, a new one is added. Run this once, then again whenever someone joins or gets an increment."
              : "Applies one month of variables to people already on the roster. Rows are matched on Employee ID; anyone not found is reported rather than created. Standing salary structures are left untouched."}
          </p>

          <div className="pd-drop">
            <div className="pd-row">
              <input type="file" accept=".csv,.tsv,.txt" onChange={onFile} style={{ fontSize: 12, color: "#8AA298" }} />
              {fileName && <span className="pd-chip ok">{fileName}</span>}
            </div>
            <textarea
              rows={5}
              placeholder="…or paste straight from Excel. Copy the header row and the data, then paste here."
              value={text}
              onChange={(e) => { setText(e.target.value); setFileName(""); }}
            />
          </div>

          {sheet && !sheet.ok && <div className="pd-alert err">{sheet.message}</div>}

          {sheet?.ok && (
            <>
              <div className="pd-row">
                {cols.map((c) => <span className="pd-chip ok" key={c.key}>{c.head}</span>)}
                {sheet.unknown.map((h) => <span className="pd-chip skip" key={h}>{h} · ignored</span>)}
              </div>

              <div className="pd-scroll">
                <table className="pd-table">
                  <thead>
                    <tr>
                      <th>Line</th><th>Status</th>
                      {cols.map((c) => <th key={c.key}>{c.head}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((r) => (
                      <tr key={r.line} className={r.verdict === "new" ? "new" : (r.verdict === "error" || r.verdict === "unmatched") ? "bad" : ""}>
                        <td>{r.line}</td>
                        <td>{r.verdict === "new" ? "add" : r.verdict === "update" ? "update" : r.verdict === "unmatched" ? "no match" : "error"}</td>
                        {cols.map((c) => (
                          <td key={c.key}>
                            {r.values[c.key] === undefined ? "—"
                              : c.type === "num" ? fmt(r.values[c.key], grouping, 0)
                              : String(r.values[c.key])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {analysis.rows.length > 30 && (
                <p className="pd-note">Showing the first 30 of {analysis.rows.length} rows. All of them will be applied.</p>
              )}

              {analysis.bad > 0 && (
                <div className="pd-alert err">
                  {analysis.bad} row{analysis.bad === 1 ? "" : "s"} could not be read and will be skipped:
                  {" "}{analysis.rows.filter((r) => r.errors.length).slice(0, 4).map((r) => `line ${r.line} — ${r.errors[0]}`).join("; ")}
                </div>
              )}
              {analysis.unmatched > 0 && (
                <div className="pd-alert warn">
                  {analysis.unmatched} row{analysis.unmatched === 1 ? "" : "s"} matched nobody on the roster and will be skipped. Import the employee master first, or check the IDs:
                  {" "}{analysis.rows.filter((r) => r.verdict === "unmatched").slice(0, 6).map((r) => r.values.code || r.values.name || `line ${r.line}`).join(", ")}
                </div>
              )}

              {mode === "monthly" && (
                <label className="pd-check">
                  <input type="checkbox" checked={resetOthers} onChange={(e) => setResetOthers(e.target.checked)} />
                  Clear last month's overtime, bonus, arrears, LWP and deductions for anyone not in this file
                </label>
              )}
              {mode === "monthly" && !resetOthers && (
                <div className="pd-alert warn">
                  Leaving this off means last month's bonuses and deductions stay on anyone missing from this file. Check that's what you want before applying.
                </div>
              )}

              <div className="pd-row" style={{ justifyContent: "flex-end" }}>
                <span className="pd-note" style={{ marginRight: "auto" }}>
                  {mode === "employees"
                    ? `${analysis.created} to add · ${analysis.updated} to update`
                    : `${analysis.updated} to update · ${analysis.unmatched} skipped`}
                </span>
                <button className="pd-btn" onClick={onClose}>Cancel</button>
                <button className="pd-btn pd-btn-primary" onClick={apply} disabled={!applicable}>
                  Apply {applicable} row{applicable === 1 ? "" : "s"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- app ---------- */

export default function PayrollDesk() {
  const now = new Date();
  const [company, setCompany] = useState(defaultCompany);
  const [employees, setEmployees] = useState([]);
  const [selected, setSelected] = useState(null);
  const [period, setPeriod] = useState({ month: now.getMonth(), year: now.getFullYear() });
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [batch, setBatch] = useState(false);
  const [importMode, setImportMode] = useState(null);
  const [splitGross, setSplitGross] = useState(0);
  const [splitPct, setSplitPct] = useState({ basic: 60, houseRent: 30, medical: 5, conveyance: 5 });
  const hydrated = useRef(false);

  /* load */
  useEffect(() => {
    (async () => {
      try {
        const c = await window.storage.get("payroll:company");
        if (c?.value) setCompany({ ...defaultCompany, ...JSON.parse(c.value) });
      } catch (_) {}
      let list = [];
      try {
        const r = await window.storage.get("payroll:employees");
        if (r?.value) list = JSON.parse(r.value);
      } catch (_) {}
      if (!Array.isArray(list) || list.length === 0) {
        const demo = blankEmployee("Rahim Uddin");
        Object.assign(demo, {
          code: "EMP-001", designation: "Senior Accountant", department: "Finance",
          joinDate: "2023-04-01", tin: "123456789012", bankName: "BRAC Bank",
          bankAccount: "1501xxxxxxxx", basic: 45000, houseRent: 22500,
          medical: 7500, conveyance: 3750, otherAllowance: 0, workingDays: 30,
        });
        list = [demo];
      }
      setEmployees(list);
      setSelected(list[0]?.id ?? null);
      setLoading(false);
      hydrated.current = true;
    })();
  }, []);

  /* save */
  useEffect(() => {
    if (!hydrated.current) return;
    const t = setTimeout(async () => {
      try {
        await window.storage.set("payroll:employees", JSON.stringify(employees));
        await window.storage.set("payroll:company", JSON.stringify(company));
        setStatus("Saved");
        setTimeout(() => setStatus(""), 1400);
      } catch (_) {
        setStatus("Could not save — changes stay in this session only");
      }
    }, 700);
    return () => clearTimeout(t);
  }, [employees, company]);

  useEffect(() => {
    const done = () => setBatch(false);
    window.addEventListener("afterprint", done);
    return () => window.removeEventListener("afterprint", done);
  }, []);

  const emp = employees.find((e) => e.id === selected) || null;
  const slip = useMemo(() => (emp ? buildPayslip(emp, period) : null), [emp, period]);
  const M = (n) => fmt(n, company.grouping);

  const patch = (changes) =>
    setEmployees((list) => list.map((e) => (e.id === selected ? { ...e, ...changes } : e)));

  const addEmployee = () => {
    const e = blankEmployee(`Employee ${employees.length + 1}`);
    setEmployees((l) => [...l, e]);
    setSelected(e.id);
  };
  const duplicate = () => {
    if (!emp) return;
    const copy = { ...emp, id: uid(), name: emp.name + " (copy)", code: "" };
    setEmployees((l) => [...l, copy]);
    setSelected(copy.id);
  };
  const remove = (id) => {
    setEmployees((l) => {
      const next = l.filter((e) => e.id !== id);
      if (id === selected) setSelected(next[0]?.id ?? null);
      return next;
    });
  };

  const applyEmployeeImport = (rows) => {
    setEmployees((list) => {
      const next = [...list];
      let added = 0, changed = 0;
      for (const r of rows) {
        const code = String(r.values.code || "").trim().toLowerCase();
        const name = String(r.values.name || "").trim().toLowerCase();
        let i = code ? next.findIndex((e) => String(e.code).trim().toLowerCase() === code) : -1;
        if (i < 0 && name) i = next.findIndex((e) => e.name.trim().toLowerCase() === name);
        if (i >= 0) { next[i] = { ...next[i], ...r.values }; changed++; }
        else {
          const fresh = blankEmployee(r.values.name || r.values.code || "Unnamed");
          next.push({ ...fresh, ...r.values });
          added++;
        }
      }
      setStatus(`Imported — ${added} added, ${changed} updated`);
      setTimeout(() => setStatus(""), 3500);
      if (!selected && next.length) setSelected(next[0].id);
      return next;
    });
  };

  const applyMonthlyImport = (rows, resetOthers) => {
    setEmployees((list) => {
      const touched = new Set();
      let next = list.map((e) => (resetOthers ? { ...e, ...MONTHLY_RESET } : e));
      for (const r of rows) {
        const code = String(r.values.code || "").trim().toLowerCase();
        const name = String(r.values.name || "").trim().toLowerCase();
        let i = code ? next.findIndex((e) => String(e.code).trim().toLowerCase() === code) : -1;
        if (i < 0 && name) i = next.findIndex((e) => e.name.trim().toLowerCase() === name);
        if (i < 0) continue;
        const v = { ...r.values };
        delete v.code; delete v.name;
        if (v.tdsManual !== undefined) v.tdsMode = "manual";
        next[i] = { ...next[i], ...v };
        touched.add(next[i].id);
      }
      setStatus(`Month applied to ${touched.size} employee${touched.size === 1 ? "" : "s"}`);
      setTimeout(() => setStatus(""), 3500);
      return next;
    });
  };

  const clearMonth = () => {
    setEmployees((list) => list.map((e) => ({ ...e, ...MONTHLY_RESET })));
    setStatus("Monthly variables cleared");
    setTimeout(() => setStatus(""), 2500);
  };

  const exportRegister = () => {
    const head = ["Employee ID","Name","Designation","Department","Basic","House Rent","Medical","Conveyance","Food","Other","Overtime","Bonus","Incentive","Arrears","Gross","PF","TDS","LWP","Advance","Loan","Other Ded","Total Deductions","Net Pay","Bank","Account"];
    const esc = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const find = (list, key) => list.find((r) => r.label.startsWith(key))?.amount ?? 0;
    const body = employees.map((e) => {
      const s = buildPayslip(e, period);
      return [
        e.code, e.name, e.designation, e.department,
        e.basic, e.houseRent, e.medical, e.conveyance, e.food, e.otherAllowance,
        find(s.earnings, "Overtime"), find(s.earnings, "Festival"), find(s.earnings, "Incentive"), find(s.earnings, "Arrears"),
        s.grossEarnings, s.pfEmployee, s.tds, find(s.deductions, "Leave without"),
        find(s.deductions, "Salary advance"), find(s.deductions, "Loan"),
        e.otherDeduction || 0, s.totalDeductions, s.netPay, e.bankName, e.bankAccount,
      ].map(esc).join(",");
    });
    downloadText(`salary-register-${period.year}-${String(period.month + 1).padStart(2, "0")}.csv`, [head.join(","), ...body].join("\n"));
  };

  const applySplit = () => {
    const G = Number(splitGross) || 0;
    if (!G) return;
    const p = splitPct;
    patch({
      basic: round2((G * p.basic) / 100),
      houseRent: round2((G * p.houseRent) / 100),
      medical: round2((G * p.medical) / 100),
      conveyance: round2((G * p.conveyance) / 100),
    });
  };
  const pctTotal = splitPct.basic + splitPct.houseRent + splitPct.medical + splitPct.conveyance;

  const paperRef = useRef(null);
  const batchRef = useRef(null);

  const tellResult = (r, what) => {
    if (r === "empty") setStatus("Nothing to print");
    else if (r === "download") setStatus(`Popup blocked — ${what} downloaded as HTML. Open it, then press Ctrl+P (⌘P) and choose Save as PDF.`);
    else setStatus("Opened in a new tab — print or save as PDF from there");
    setTimeout(() => setStatus(""), 8000);
  };

  const printOne = () => {
    if (!emp) return;
    const title = `Payslip ${emp.name} ${MONTHS[period.month]} ${period.year}`;
    tellResult(sendToPrinter(paperRef.current, title, CSS), "the payslip");
  };

  const printAll = () => {
    const title = `Payslips ${MONTHS[period.month]} ${period.year}`;
    tellResult(sendToPrinter(batchRef.current, title, CSS), "all payslips");
  };

  const onLogo = (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    if (file.size > 400000) { setStatus("Logo too large — use an image under 400 KB"); return; }
    const r = new FileReader();
    r.onload = () => setCompany((c) => ({ ...c, logo: String(r.result) }));
    r.readAsDataURL(file);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ company, employees }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `payroll-${period.year}-${String(period.month + 1).padStart(2, "0")}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  /* fiscal-year months remaining (BD FY: July–June) */
  const monthsLeftInFY = period.month >= 6 ? 12 - (period.month - 6) : 6 - period.month;

  if (loading) {
    return (
      <div className="pd-root">
        <style>{CSS}</style>
        <div style={{ padding: 40, color: "#8AA298" }}>Loading roster…</div>
      </div>
    );
  }

  return (
    <div className={"pd-root" + (batch ? " batch" : "")}>
      <style>{CSS}</style>

      <div className="pd-bar">
        <div className="pd-brand">
          <div className="pd-sigil pd-tk">৳</div>
          <b>Payroll Desk</b>
          <span>{LAW.label}</span>
        </div>
        <select
          value={period.month}
          onChange={(e) => setPeriod((p) => ({ ...p, month: Number(e.target.value) }))}
          style={{ background: "#1A2F28", color: "#E6EFEA", border: "1px solid #28433A", borderRadius: 7, padding: "7px 9px", fontSize: 13 }}
        >
          {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
        </select>
        <input
          type="number"
          value={period.year}
          onChange={(e) => setPeriod((p) => ({ ...p, year: Number(e.target.value) }))}
          style={{ width: 82, background: "#1A2F28", color: "#E6EFEA", border: "1px solid #28433A", borderRadius: 7, padding: "7px 9px", fontSize: 13, fontFamily: "'JetBrains Mono',monospace" }}
        />
        <span style={{ fontSize: 11.5, color: status ? "#67C29A" : "transparent", minWidth: 44 }}>{status || "·"}</span>
        <button className="pd-btn" onClick={() => setImportMode("employees")}>Import CSV</button>
        <button className="pd-btn" onClick={printAll} disabled={!employees.length}>Print all</button>
        <button className="pd-btn pd-btn-primary" onClick={printOne} disabled={!emp}>Print payslip</button>
      </div>

      <div className="pd-shell">
        {/* ---------- rail ---------- */}
        <div className="pd-col pd-noprint">
          <section className="pd-card">
            <h3>Roster <em>{employees.length}</em></h3>
            <div className="pd-roster">
              {employees.length === 0 && (
                <p className="pd-note" style={{ padding: "6px 9px" }}>
                  No one on the roster yet. Add an employee to build their first payslip.
                </p>
              )}
              {employees.map((e) => {
                const s = buildPayslip(e, period);
                return (
                  <button
                    key={e.id}
                    className={"pd-emp" + (e.id === selected ? " on" : "")}
                    onClick={() => setSelected(e.id)}
                  >
                    <b>{e.name}</b>
                    <i className="pd-mono">{fmt(s.netPay, company.grouping, 0)}</i>
                  </button>
                );
              })}
            </div>
            <div className="pd-body" style={{ borderTop: "1px solid #28433A" }}>
              <button className="pd-btn" onClick={addEmployee}>Add employee</button>
              <button className="pd-btn" onClick={() => setImportMode("employees")}>Import employees</button>
              <button className="pd-btn" onClick={() => setImportMode("monthly")}>Import this month</button>
              <button className="pd-btn" onClick={exportRegister} disabled={!employees.length}>Export salary register</button>
              <button className="pd-btn pd-btn-quiet" onClick={clearMonth} disabled={!employees.length}>Clear monthly variables</button>
              <button className="pd-btn" onClick={duplicate} disabled={!emp}>Duplicate current</button>
              {emp && (
                <button className="pd-btn pd-btn-quiet" onClick={() => remove(emp.id)}>
                  Remove {emp.name}
                </button>
              )}
            </div>
          </section>

          <Card title="Company">
            <Field label="Name">
              <input value={company.name} onChange={(e) => setCompany({ ...company, name: e.target.value })} />
            </Field>
            <Field label="Address">
              <textarea rows={2} value={company.address} onChange={(e) => setCompany({ ...company, address: e.target.value })} />
            </Field>
            <div className="pd-grid">
              <Field label="BIN / reg. no.">
                <input value={company.bin} onChange={(e) => setCompany({ ...company, bin: e.target.value })} />
              </Field>
              <Field label="Number format">
                <select value={company.grouping} onChange={(e) => setCompany({ ...company, grouping: e.target.value })}>
                  <option value="bd">12,34,567 (lakh)</option>
                  <option value="intl">1,234,567</option>
                </select>
              </Field>
            </div>
            <Field label="Logo">
              <input type="file" accept="image/*" onChange={onLogo} style={{ fontSize: 11.5, padding: 5 }} />
            </Field>
            {company.logo && (
              <button className="pd-btn pd-btn-quiet" onClick={() => setCompany({ ...company, logo: "" })}>
                Remove logo
              </button>
            )}
            <div className="pd-grid">
              <Field label="Left signature">
                <input value={company.signatoryLeft} onChange={(e) => setCompany({ ...company, signatoryLeft: e.target.value })} />
              </Field>
              <Field label="Right signature">
                <input value={company.signatoryRight} onChange={(e) => setCompany({ ...company, signatoryRight: e.target.value })} />
              </Field>
            </div>
            <button className="pd-btn" onClick={exportJson}>Download roster backup</button>
          </Card>
        </div>

        {/* ---------- inputs ---------- */}
        <div className="pd-col pd-noprint">
          {!emp && (
            <Card title="Nothing selected">
              <p className="pd-note">Pick someone from the roster, or add an employee to start.</p>
            </Card>
          )}

          {emp && (
            <>
              <Card title="Employee">
                <div className="pd-grid">
                  <Field label="Full name"><input value={emp.name} onChange={(e) => patch({ name: e.target.value })} /></Field>
                  <Field label="Employee ID"><input value={emp.code} onChange={(e) => patch({ code: e.target.value })} /></Field>
                  <Field label="Designation"><input value={emp.designation} onChange={(e) => patch({ designation: e.target.value })} /></Field>
                  <Field label="Department"><input value={emp.department} onChange={(e) => patch({ department: e.target.value })} /></Field>
                  <Field label="Joining date"><input type="date" value={emp.joinDate} onChange={(e) => patch({ joinDate: e.target.value })} /></Field>
                  <Field label="e-TIN"><input value={emp.tin} onChange={(e) => patch({ tin: e.target.value })} /></Field>
                  <Field label="Bank"><input value={emp.bankName} onChange={(e) => patch({ bankName: e.target.value })} /></Field>
                  <Field label="Account no."><input value={emp.bankAccount} onChange={(e) => patch({ bankAccount: e.target.value })} /></Field>
                  <Field label="Payment mode">
                    <select value={emp.payMode} onChange={(e) => patch({ payMode: e.target.value })}>
                      <option>Bank transfer</option><option>Cash</option><option>Cheque</option><option>bKash</option><option>Nagad</option>
                    </select>
                  </Field>
                </div>
              </Card>

              <Card title="Salary structure" meta={`Gross ${M(slip.grossStructure)} / month`}>
                <div className="pd-grid-3">
                  <Field label="Basic"><Num value={emp.basic} onChange={(v) => patch({ basic: v })} /></Field>
                  <Field label="House rent"><Num value={emp.houseRent} onChange={(v) => patch({ houseRent: v })} /></Field>
                  <Field label="Medical"><Num value={emp.medical} onChange={(v) => patch({ medical: v })} /></Field>
                  <Field label="Conveyance"><Num value={emp.conveyance} onChange={(v) => patch({ conveyance: v })} /></Field>
                  <Field label="Food"><Num value={emp.food} onChange={(v) => patch({ food: v })} /></Field>
                  <Field label="Other allowance"><Num value={emp.otherAllowance} onChange={(v) => patch({ otherAllowance: v })} /></Field>
                </div>

                <div className="pd-split">
                  <Field label="Split a gross figure"><Num value={splitGross} onChange={setSplitGross} /></Field>
                  <Field label="Basic %"><Num value={splitPct.basic} onChange={(v) => setSplitPct({ ...splitPct, basic: v })} /></Field>
                  <Field label="Rent %"><Num value={splitPct.houseRent} onChange={(v) => setSplitPct({ ...splitPct, houseRent: v })} /></Field>
                  <Field label="Med %"><Num value={splitPct.medical} onChange={(v) => setSplitPct({ ...splitPct, medical: v })} /></Field>
                  <Field label="Conv %"><Num value={splitPct.conveyance} onChange={(v) => setSplitPct({ ...splitPct, conveyance: v })} /></Field>
                  <button className="pd-btn" onClick={applySplit} disabled={!splitGross}>Apply</button>
                </div>
                {pctTotal !== 100 && (
                  <p className="pd-note" style={{ color: "#C9705A" }}>
                    Percentages total {pctTotal}%. Applying will {pctTotal > 100 ? "overshoot" : "leave a gap of " + (100 - pctTotal) + "% under"} the gross figure.
                  </p>
                )}
              </Card>

              <Card title="This month">
                <div className="pd-grid-3">
                  <Field label="Working days"><Num value={emp.workingDays} onChange={(v) => patch({ workingDays: v })} /></Field>
                  <Field label="LWP days"><Num value={emp.lwpDays} onChange={(v) => patch({ lwpDays: v })} /></Field>
                  <Field label="Overtime hours"><Num value={emp.overtimeHours} onChange={(v) => patch({ overtimeHours: v })} /></Field>
                  <Field label="Overtime rate / hr"><Num value={emp.overtimeRate} onChange={(v) => patch({ overtimeRate: v })} /></Field>
                  <Field label="Festival bonus"><Num value={emp.bonus} onChange={(v) => patch({ bonus: v })} /></Field>
                  <Field label="Incentive"><Num value={emp.incentive} onChange={(v) => patch({ incentive: v })} /></Field>
                  <Field label="Arrears"><Num value={emp.arrears} onChange={(v) => patch({ arrears: v })} /></Field>
                  <Field label="Salary advance"><Num value={emp.advance} onChange={(v) => patch({ advance: v })} /></Field>
                  <Field label="Loan repayment"><Num value={emp.loan} onChange={(v) => patch({ loan: v })} /></Field>
                </div>
                <div className="pd-grid">
                  <Field label="Other deduction label">
                    <input value={emp.otherDeductionLabel} onChange={(e) => patch({ otherDeductionLabel: e.target.value })} />
                  </Field>
                  <Field label="Other deduction"><Num value={emp.otherDeduction} onChange={(v) => patch({ otherDeduction: v })} /></Field>
                </div>
                <Field label="Note printed on the payslip (optional)">
                  <textarea rows={2} value={emp.notes} onChange={(e) => patch({ notes: e.target.value })} />
                </Field>
              </Card>

              <Card title="Provident fund">
                <label className="pd-check">
                  <input type="checkbox" checked={emp.pfEnabled} onChange={(e) => patch({ pfEnabled: e.target.checked })} />
                  Deduct provident fund
                </label>
                {emp.pfEnabled && (
                  <>
                    <div className="pd-grid">
                      <Field label="Employee % of basic"><Num value={emp.pfEmployeeRate} onChange={(v) => patch({ pfEmployeeRate: v })} /></Field>
                      <Field label="Employer % of basic"><Num value={emp.pfEmployerRate} onChange={(v) => patch({ pfEmployerRate: v })} /></Field>
                    </div>
                    <label className="pd-check">
                      <input type="checkbox" checked={emp.pfRecognised} onChange={(e) => patch({ pfRecognised: e.target.checked })} />
                      Recognised fund — add employer share to taxable income and to rebate-eligible investment
                    </label>
                    <div className="pd-tot"><span>Employee {M(slip.pfEmployee)} · Employer {M(slip.pfEmployer)}</span><b>{M(slip.pfEmployee + slip.pfEmployer)}</b></div>
                  </>
                )}
              </Card>

              <Card title="Tax setup" meta={LAW.label}>
                <div className="pd-grid">
                  <Field label="Taxpayer category">
                    <select value={emp.taxCategory} onChange={(e) => patch({ taxCategory: e.target.value })}>
                      {Object.entries(LAW.thresholds).map(([k, v]) => (
                        <option key={k} value={k}>{v.label} — {fmt(v.amount, company.grouping, 0)}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Festival bonuses per year"><Num value={emp.annualBonusMonths} onChange={(v) => patch({ annualBonusMonths: v })} /></Field>
                  <Field label="Other annual income"><Num value={emp.otherIncome} onChange={(v) => patch({ otherIncome: v })} /></Field>
                  <Field label="Other eligible investment / yr"><Num value={emp.otherInvestment} onChange={(v) => patch({ otherInvestment: v })} /></Field>
                </div>
                <label className="pd-check">
                  <input type="checkbox" checked={emp.guardianOfDisabled} onChange={(e) => patch({ guardianOfDisabled: e.target.checked })} />
                  Parent or legal guardian of a person with a disability (+{fmt(LAW.guardianBonus, company.grouping, 0)})
                </label>
                <label className="pd-check">
                  <input type="checkbox" checked={emp.newTaxpayer} onChange={(e) => patch({ newTaxpayer: e.target.checked })} />
                  New taxpayer — minimum tax {fmt(LAW.newTaxpayerMinimum, company.grouping, 0)} instead of {fmt(LAW.minimumTax, company.grouping, 0)}
                </label>
                <div className="pd-grid">
                  <Field label="TDS">
                    <select value={emp.tdsMode} onChange={(e) => patch({ tdsMode: e.target.value })}>
                      <option value="auto">Auto — annualised</option>
                      <option value="manual">Manual override</option>
                    </select>
                  </Field>
                  {emp.tdsMode === "manual" ? (
                    <Field label="Monthly TDS"><Num value={emp.tdsManual} onChange={(v) => patch({ tdsManual: v })} /></Field>
                  ) : (
                    <Field label="Spread annual tax over">
                      <select value={emp.spreadOver} onChange={(e) => patch({ spreadOver: Number(e.target.value) })}>
                        <option value={12}>12 months</option>
                        {monthsLeftInFY !== 12 && (
                          <option value={monthsLeftInFY}>{monthsLeftInFY} left in FY {period.month >= 6 ? period.year + 1 : period.year}</option>
                        )}
                        {emp.spreadOver !== 12 && emp.spreadOver !== monthsLeftInFY && (
                          <option value={emp.spreadOver}>{emp.spreadOver} months</option>
                        )}
                      </select>
                    </Field>
                  )}
                </div>
              </Card>
            </>
          )}
        </div>

        {/* ---------- paper + ladder ---------- */}
        {emp && (
          <div className="pd-col pd-sticky">
            <div className="pd-single" ref={paperRef}>
              <Payslip company={company} emp={emp} slip={slip} period={period} />
            </div>

            <div className="pd-noprint">
              <Card title="How the tax lands" meta={`Annual ${M(slip.tax.annualTax)}`}>
                <div className="pd-line"><span>Employment income (annualised)</span><b>{M(slip.employmentIncome)}</b></div>
                <div className="pd-line"><span>Less exemption — lower of ⅓ or {fmt(LAW.salaryExemptionCap, company.grouping, 0)}</span><b>−{M(slip.tax.salaryExemption)}</b></div>
                {slip.tax.totalIncome !== slip.tax.taxableEmployment && (
                  <div className="pd-line"><span>Plus other income</span><b>{M(slip.tax.totalIncome - slip.tax.taxableEmployment)}</b></div>
                )}
                <div className="pd-line"><span>Total income</span><b>{M(slip.tax.totalIncome)}</b></div>
                <div className="pd-line"><span>Tax-free threshold</span><b>−{M(slip.tax.threshold)}</b></div>

                <div className="pd-ladder" style={{ marginTop: 8 }}>
                  {LAW.slabs.map((s, i) => {
                    const row = slip.tax.ladder[i];
                    const used = row?.used || 0;
                    const cap = isFinite(s.width) ? s.width : Math.max(used, 1000000);
                    const pct = Math.min(100, (used / cap) * 100);
                    const shade = ["#D4A02C", "#CE9337", "#C98442", "#C4744E", "#C9705A"][i];
                    const label = isFinite(s.width)
                      ? `${fmt(s.width / 100000, company.grouping, 0)}L @ ${s.rate * 100}%`
                      : `rest @ ${s.rate * 100}%`;
                    return (
                      <div className={"pd-rung" + (used <= 0 ? " zero" : "")} key={i}>
                        <div className="pd-rung-lab">{label}</div>
                        <div className="pd-rung-track">
                          <div className="pd-rung-fill" style={{ width: pct + "%", background: shade }} />
                        </div>
                        <div className="pd-rung-amt" style={{ color: used > 0 ? shade : "#5F7970" }}>
                          {fmt(row?.tax || 0, company.grouping, 0)}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pd-line" style={{ marginTop: 6 }}><span>Tax on slabs</span><b>{M(slip.tax.grossTax)}</b></div>
                <div className="pd-line"><span>Investment rebate</span><b>−{M(slip.tax.rebate)}</b></div>
                {slip.tax.minimumApplied && (
                  <div className="pd-flag">
                    Slab tax after rebate is {M(slip.tax.afterRebate)}, below the {fmt(slip.tax.floor, company.grouping, 0)} minimum. The floor applies.
                  </div>
                )}
                <div className="pd-line hi"><span>Annual tax → monthly TDS ÷ {emp.tdsMode === "manual" ? "—" : emp.spreadOver}</span><b>{M(slip.tds)}</b></div>
                {emp.tdsMode === "manual" && (
                  <p className="pd-note">Manual override in use. Auto figure would be {M(slip.autoTds)} per month.</p>
                )}
                <p className="pd-note">
                  Rebate = lowest of 10% of eligible investment ({M(slip.eligibleInvestment)}), 3% of total income, and {fmt(LAW.rebateCeiling, company.grouping, 0)}.
                </p>
              </Card>
            </div>
          </div>
        )}
      </div>

      {importMode && (
        <ImportSheet
          mode={importMode}
          setMode={setImportMode}
          employees={employees}
          grouping={company.grouping}
          onClose={() => setImportMode(null)}
          onApplyEmployees={applyEmployeeImport}
          onApplyMonthly={applyMonthlyImport}
        />
      )}

      {/* batch print stack */}
      <div className="pd-batch" ref={batchRef}>
        {employees.map((e) => (
          <Payslip key={e.id} company={company} emp={e} slip={buildPayslip(e, period)} period={period} />
        ))}
      </div>
    </div>
  );
}
