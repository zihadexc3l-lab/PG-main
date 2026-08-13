# Payroll Desk

Bangladesh payslip generator. Tax computed under the Income Tax Act 2023 as amended by the **Finance Act 2026** (FY 2026-27).

Runs entirely in the browser. No server, no database, no accounts.

---

## Deploying it

Two routes. Pick based on whether you want to install anything on your machine.

### Route A — no local setup (recommended if you're not a developer)

You need a free GitHub account and a free Vercel account. Vercel does the building for you.

1. Go to **github.com/new**, create a repository called `payroll-desk`. Keep it **Private**.
2. On the new repo page, click **uploading an existing file**.
3. Drag in everything from this folder **except** `node_modules` and `dist` if they exist. Commit.
4. Go to **vercel.com**, sign in with GitHub, click **Add New → Project**.
5. Pick `payroll-desk`. Vercel detects Vite on its own — change nothing. Click **Deploy**.
6. About a minute later you have a live URL like `payroll-desk-xyz.vercel.app`.

Every future change: edit the file on GitHub, commit, and Vercel redeploys automatically.

### Route B — build locally, drag and drop

You need Node.js 18 or newer from **nodejs.org**.

```bash
npm install
npm run build
```

That produces a `dist` folder. Go to **app.netlify.com/drop** and drag `dist` onto the page. You get a live URL immediately.

To work on it locally with hot reload:

```bash
npm run dev
```

Then open the address it prints, usually `http://localhost:5173`.

---

## Your own domain

Both hosts include this free (you still buy the domain, roughly ৳1,200–1,500/year).

- **Vercel:** Project → Settings → Domains → add your domain, then set the DNS records it shows you at your registrar.
- **Netlify:** Site configuration → Domain management → Add domain.

`payroll.yourfirm.com` reads considerably better to a client than a `.vercel.app` URL.

---

## Where the data lives

**In the browser, on that one device.** Nowhere else. Nothing is uploaded and nothing syncs.

Three consequences worth internalising before you put a real client on it:

- Clearing browser data, or using a different laptop, means an empty roster.
- Incognito windows lose everything on close.
- There is no backup unless you make one.

Use **Download roster backup** after every payroll run and keep the file somewhere durable. This is the single most likely way to lose work.

If you outgrow this — more than one person needing access, or more than a handful of clients — that's the signal to move to the multi-tenant version with a real database, not to fight the limitation.

---

## What's in here

| Path | What it is |
|---|---|
| `src/PayrollDesk.jsx` | The whole application — tax engine, CSV import, payslip layout |
| `src/storage.js` | Shims `window.storage` onto `localStorage` outside the Claude sandbox |
| `src/main.jsx` | Mounts the app |
| `index.html` | Page shell |

### Updating the tax rates

Every rate, threshold, slab, cap and floor lives in the `LAW` object at the top of `src/PayrollDesk.jsx`. When the Finance Act 2027 lands, edit that block and nothing else.

```js
const LAW = {
  label: "Finance Act 2026 · FY 2026-27",
  thresholds: { general: { label: "General", amount: 400000 }, ... },
  slabs: [ { width: 300000, rate: 0.10 }, ... ],
  salaryExemptionCap: 500000,
  minimumTax: 5000,
  rebateOnInvestment: 0.10,
  rebateCeiling: 750000,
};
```

The `label` string prints on every payslip, so update it too — it's what tells you months later which rules a given slip was computed under.

---

## A note on liability

This computes TDS from the salary structure you enter. It does not know about an employee's other income, prior deductions, or anything they declared elsewhere. The filing obligation sits with the employer. Verify before you deduct.
