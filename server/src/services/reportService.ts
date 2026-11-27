/**
 * Phase 5: reports, exports and reminders. Figures come from @vfin/shared report builders;
 * export files only format them (paise → rupees happens at this presentation boundary).
 */
import {
  type MonthReport,
  type UpcomingItem,
  type YearMonth,
  ASSET_CLASS_LABELS,
  buildMonthlyReport,
  categoryLabel,
  formatMonth,
  formatYearMonthKey,
  istDateKey,
  parseDateKey,
  parseYearMonthKey,
  toDateKey,
  toISTDate,
  totalReport,
  addMonths,
} from '@vfin/shared';
import ExcelJS from 'exceljs';
import { Types } from 'mongoose';
import PDFDocument from 'pdfkit';
import { HttpError } from '../middleware/errors.js';
import { IncomeSource, MonthlyFinancialSummary, Reminder } from '../models/finance.js';
import { mongoDashboardService } from './dashboardService.js';
import { loadSnapshotInput } from './snapshotService.js';
import { listGoals } from './planningService.js';
import { investmentSummary } from './portfolioService.js';

const oid = (id: string) => new Types.ObjectId(id);

export interface Report {
  from: string;
  to: string;
  generatedAt: string;
  months: MonthReport[];
  totals: ReturnType<typeof totalReport>;
  goals: Awaited<ReturnType<typeof listGoals>>;
  investments: Awaited<ReturnType<typeof investmentSummary>>;
  incomeSources: { id: string; name: string }[];
}

export async function getReport(userId: string, from: YearMonth, to: YearMonth, now: Date): Promise<Report> {
  const today = toISTDate(now);
  const [input, goals, investments, sources] = await Promise.all([
    loadSnapshotInput(userId),
    listGoals(userId, now),
    investmentSummary(userId),
    IncomeSource.find({ userId: oid(userId), deletedAt: null }, { name: 1 }).lean(),
  ]);
  let months: MonthReport[];
  try {
    months = buildMonthlyReport(input, from, to, today);
  } catch (error) {
    throw new HttpError(400, 'invalid_range', error instanceof Error ? error.message : 'Invalid range');
  }

  // Snapshot closed months (refreshed each time they're reported).
  const closed = months.filter((m) => !m.isPartial);
  if (closed.length) {
    await MonthlyFinancialSummary.bulkWrite(
      closed.map((m) => ({
        updateOne: {
          filter: { userId: oid(userId), monthKey: m.monthKey },
          update: {
            $set: {
              incomePaise: m.incomePaise,
              expensesPaise: m.expensesPaise,
              savingsPaise: m.savingsPaise,
              academyProfitPaise: m.academy.profitPaise,
              investedPaise: m.investedPaise,
              netWorthPaise: m.netWorth?.netWorthPaise ?? null,
              computedAt: now,
            },
          },
          upsert: true,
        },
      })),
    );
  }

  return {
    from: formatYearMonthKey(from),
    to: formatYearMonthKey(to),
    generatedAt: now.toISOString(),
    months,
    totals: totalReport(months),
    goals,
    investments,
    incomeSources: sources.map((s) => ({ id: String(s._id), name: s.name })),
  };
}

/* ----------------------------------------------------------------- Export */

const rupees = (paise: number | null | undefined) => (paise == null ? null : paise / 100);
const INR_FORMAT = '"₹"#,##,##0.00;[Red]-"₹"#,##,##0.00';
const plainInr = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
/** PDF core fonts have no ₹ glyph, so PDFs use "Rs". */
const pdfMoney = (paise: number | null | undefined) => (paise == null ? '—' : `${paise < 0 ? '-' : ''}Rs ${plainInr.format(Math.abs(paise) / 100)}`);
const pct = (bp: number | null) => (bp === null ? '—' : `${(bp / 100).toFixed(1)}%`);
const monthLabel = (key: string) => formatMonth(parseYearMonthKey(key), 'long');

export async function reportToXlsx(report: Report): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'V-Finance';
  wb.created = new Date(report.generatedAt);

  const money = (sheet: ExcelJS.Worksheet, cols: number[]) => cols.forEach((c) => (sheet.getColumn(c).numFmt = INR_FORMAT));
  const header = (row: ExcelJS.Row) => {
    row.font = { bold: true };
    row.alignment = { vertical: 'middle' };
  };

  const summary = wb.addWorksheet('Summary');
  summary.columns = [{ width: 34 }, { width: 20 }];
  summary.getColumn(2).numFmt = INR_FORMAT;
  summary.addRow([`V-Finance report: ${monthLabel(report.from)} to ${monthLabel(report.to)}`]).font = { bold: true, size: 14 };
  summary.addRow([`Generated ${new Date(report.generatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`]);
  summary.addRow([]);
  for (const [label, value] of [
    ['Income', report.totals.incomePaise],
    ['Expenses', report.totals.expensesPaise],
    ['Savings', report.totals.savingsPaise],
    ['Academy profit', report.totals.academyProfitPaise],
    ['Invested', report.totals.investedPaise],
    ['Investment portfolio value now', report.investments.totalValuePaise],
  ] as const) {
    summary.addRow([label, rupees(value)]);
  }
  summary.addRow(['Savings rate', report.totals.savingsRateBp === null ? null : report.totals.savingsRateBp / 10_000]).getCell(2).numFmt = '0.0%';

  const monthly = wb.addWorksheet('Monthly');
  monthly.columns = [
    { header: 'Month', width: 16 },
    { header: 'Income', width: 14 },
    { header: 'Expenses', width: 14 },
    { header: 'Savings', width: 14 },
    { header: 'Savings rate', width: 12 },
    { header: 'Academy fees', width: 14 },
    { header: 'Academy costs', width: 14 },
    { header: 'Academy profit', width: 15 },
    { header: 'Invested', width: 13 },
    { header: 'Net worth (month end)', width: 22 },
    { header: 'Note', width: 20 },
  ];
  header(monthly.getRow(1));
  for (const m of report.months) {
    monthly.addRow([
      monthLabel(m.monthKey),
      rupees(m.incomePaise),
      rupees(m.expensesPaise),
      rupees(m.savingsPaise),
      m.savingsRateBp === null ? null : m.savingsRateBp / 10_000,
      rupees(m.academy.collectedPaise),
      rupees(m.academy.costsPaise),
      rupees(m.academy.profitPaise),
      rupees(m.investedPaise),
      rupees(m.netWorth?.netWorthPaise),
      m.isPartial ? 'Month in progress' : m.netWorth ? '' : 'Before opening figures',
    ]);
  }
  money(monthly, [2, 3, 4, 6, 7, 8, 9, 10]);
  monthly.getColumn(5).numFmt = '0.0%';
  monthly.views = [{ state: 'frozen', ySplit: 1 }];

  const categories = wb.addWorksheet('Expenses by category');
  categories.columns = [{ header: 'Category', width: 22 }, ...report.months.map((m) => ({ header: monthLabel(m.monthKey), width: 14 })), { header: 'Total', width: 14 }];
  header(categories.getRow(1));
  const keys = Object.keys(report.totals.expensesByCategory).sort(
    (a, b) => (report.totals.expensesByCategory[b] ?? 0) - (report.totals.expensesByCategory[a] ?? 0),
  );
  for (const key of keys) {
    categories.addRow([categoryLabel(key), ...report.months.map((m) => rupees(m.expensesByCategory[key] ?? 0)), rupees(report.totals.expensesByCategory[key])]);
  }
  money(categories, report.months.map((_, i) => i + 2).concat(report.months.length + 2));

  const goals = wb.addWorksheet('Goals');
  goals.columns = [
    { header: 'Goal', width: 24 },
    { header: 'Target', width: 14 },
    { header: 'Saved', width: 14 },
    { header: 'Remaining', width: 14 },
    { header: 'Done', width: 8 },
    { header: 'Target month', width: 14 },
    { header: 'Needed per month', width: 16 },
  ];
  header(goals.getRow(1));
  for (const g of report.goals) {
    goals.addRow([g.name, rupees(g.targetPaise), rupees(g.savedPaise), rupees(g.remainingPaise), g.completionBp / 10_000, g.targetMonth ?? '', rupees(g.requiredMonthlyPaise)]);
  }
  money(goals, [2, 3, 4, 7]);
  goals.getColumn(5).numFmt = '0.0%';

  const inv = wb.addWorksheet('Investments');
  inv.columns = [
    { header: 'Holding', width: 22 },
    { header: 'Type', width: 16 },
    { header: 'Invested', width: 14 },
    { header: 'Current value', width: 15 },
    { header: 'Profit / loss', width: 14 },
    { header: 'Last valued', width: 13 },
  ];
  header(inv.getRow(1));
  for (const h of report.investments.holdings) {
    inv.addRow([h.name, ASSET_CLASS_LABELS[h.assetClass], rupees(h.investedPaise), rupees(h.currentValuePaise), rupees(h.profitPaise), h.lastValuedOn]);
  }
  money(inv, [3, 4, 5]);

  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function reportToPdf(report: Report): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: 'V-Finance report', Creator: 'V-Finance' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const navy = '#13213F';
    const muted = '#5B6475';
    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;

    const table = (headers: string[], rows: string[][], widths: number[]) => {
      const scale = width / widths.reduce((a, b) => a + b, 0);
      const cols = widths.map((w) => w * scale);
      const draw = (cells: string[], bold: boolean) => {
        if (doc.y > doc.page.height - doc.page.margins.bottom - 20) doc.addPage();
        const y = doc.y;
        let x = left;
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor(bold ? navy : '#222');
        cells.forEach((cell, i) => {
          doc.text(cell, x + 2, y, { width: cols[i]! - 4, align: i === 0 ? 'left' : 'right', lineBreak: false });
          x += cols[i]!;
        });
        doc.moveTo(left, y + 14).lineTo(left + width, y + 14).strokeColor('#E2E5DD').lineWidth(0.5).stroke();
        doc.y = y + 18;
      };
      draw(headers, true);
      rows.forEach((r) => draw(r, false));
      doc.moveDown(0.8);
    };
    const heading = (text: string) => {
      if (doc.y > doc.page.height - 140) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(12).fillColor(navy).text(text, left, doc.y);
      doc.moveDown(0.4);
    };

    doc.font('Helvetica-Bold').fontSize(18).fillColor(navy).text('V-Finance report');
    doc.font('Helvetica').fontSize(10).fillColor(muted)
      .text(`${monthLabel(report.from)} to ${monthLabel(report.to)}. Generated ${new Date(report.generatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.`);
    doc.moveDown(1);

    heading('Summary');
    table(
      ['', 'Amount'],
      [
        ['Income', pdfMoney(report.totals.incomePaise)],
        ['Expenses', pdfMoney(report.totals.expensesPaise)],
        ['Savings', pdfMoney(report.totals.savingsPaise)],
        ['Savings rate', pct(report.totals.savingsRateBp)],
        ['Academy profit', pdfMoney(report.totals.academyProfitPaise)],
        ['Invested', pdfMoney(report.totals.investedPaise)],
        ['Investment portfolio now', pdfMoney(report.investments.totalValuePaise)],
      ],
      [3, 2],
    );

    heading('Month by month');
    table(
      ['Month', 'Income', 'Expenses', 'Savings', 'Academy profit', 'Net worth'],
      report.months.map((m) => [
        `${monthLabel(m.monthKey)}${m.isPartial ? ' *' : ''}`,
        pdfMoney(m.incomePaise),
        pdfMoney(m.expensesPaise),
        pdfMoney(m.savingsPaise),
        pdfMoney(m.academy.profitPaise),
        pdfMoney(m.netWorth?.netWorthPaise),
      ]),
      [2.2, 1.6, 1.6, 1.6, 1.6, 1.8],
    );
    doc.font('Helvetica').fontSize(8).fillColor(muted).text('* Month in progress. Net worth is blank before your opening figures.', left);
    doc.moveDown(1);

    const cats = Object.entries(report.totals.expensesByCategory).filter((e): e is [string, number] => Boolean(e[1])).sort((a, b) => b[1] - a[1]);
    if (cats.length) {
      heading('Expenses by category');
      table(['Category', 'Total'], cats.map(([k, v]) => [categoryLabel(k), pdfMoney(v)]), [3, 2]);
    }

    heading('Goals');
    table(
      ['Goal', 'Target', 'Saved', 'Done', 'Needed / month'],
      report.goals.map((g) => [g.name, pdfMoney(g.targetPaise), pdfMoney(g.savedPaise), pct(g.completionBp), pdfMoney(g.requiredMonthlyPaise)]),
      [2.4, 1.6, 1.6, 1, 1.6],
    );

    heading('Investments');
    table(
      ['Holding', 'Invested', 'Value', 'Profit / loss'],
      report.investments.holdings.map((h) => [h.name, pdfMoney(h.investedPaise), pdfMoney(h.currentValuePaise), pdfMoney(h.profitPaise)]),
      [2.4, 1.6, 1.6, 1.6],
    );

    doc.end();
  });
}

/* -------------------------------------------------------------- Reminders */

export type ReminderStatus = 'overdue' | 'today' | 'soon' | 'later' | 'undated';

export interface ReminderDto {
  key: string;
  source: 'system' | 'custom';
  id: string | null;
  title: string;
  detail: string;
  date: string | null;
  amountPaise: number | null;
  direction: 'in' | 'out' | null;
  status: ReminderStatus;
}

function statusFor(date: string | null, today: string, soonUntil: string): ReminderStatus {
  if (!date) return 'undated';
  if (date < today) return 'overdue';
  if (date === today) return 'today';
  return date <= soonUntil ? 'soon' : 'later';
}

/** The date a system item is "due": its date, or the first day of its window. */
function itemDate(item: UpcomingItem): string | null {
  if (item.when.kind === 'date') return item.when.date;
  if (item.when.kind === 'window') return toDateKey({ ...item.when.month, day: item.when.fromDay });
  return null;
}

export async function listReminders(userId: string, now: Date): Promise<ReminderDto[]> {
  const today = istDateKey(now);
  const todayCal = parseDateKey(today);
  const soonUntil = istDateKey(new Date(now.getTime() + 7 * 86_400_000));
  const [summary, custom, dismissals, business] = await Promise.all([
    mongoDashboardService.getSummary(userId, now),
    Reminder.find({ userId: oid(userId), kind: 'custom', deletedAt: null }).lean(),
    Reminder.find({ userId: oid(userId), kind: 'dismissal' }, { occurrenceKey: 1 }).lean(),
    IncomeSource.findOne({ userId: oid(userId), kind: 'business', deletedAt: null }, { windowToDay: 1 }).lean(),
  ]);
  const dismissed = new Set(dismissals.map((d) => d.occurrenceKey));

  const out: ReminderDto[] = [];
  for (const item of summary?.upcoming ?? []) {
    const date = itemDate(item);
    const key = `${item.id}@${date ?? 'undated'}`;
    if (dismissed.has(key)) continue;
    out.push({ key, source: 'system', id: null, title: item.title, detail: item.detail, date, amountPaise: item.amountPaise, direction: item.direction, status: statusFor(date, today, soonUntil) });
  }

  // Allocation day: the day after the academy collection window closes.
  if (summary) {
    const day = (business?.windowToDay ?? 20) + 1;
    const month = todayCal.day <= day ? { year: todayCal.year, month: todayCal.month } : addMonths(todayCal, 1);
    const date = toDateKey({ ...month, day });
    const key = `allocation@${date}`;
    if (!dismissed.has(key)) {
      out.push({ key, source: 'system', id: null, title: 'Monthly allocation', detail: 'Review the recommendation and confirm what to set aside', date, amountPaise: null, direction: null, status: statusFor(date, today, soonUntil) });
    }
  }

  for (const r of custom) {
    let date = r.date ?? null;
    if (date && r.repeatMonthly && date < today) {
      const d = parseDateKey(date);
      const next = todayCal.day <= d.day ? { year: todayCal.year, month: todayCal.month } : addMonths(todayCal, 1);
      date = toDateKey({ ...next, day: Math.min(d.day, 28) });
    }
    const key = `custom:${String(r._id)}@${date ?? 'undated'}`;
    if (dismissed.has(key)) continue;
    out.push({ key, source: 'custom', id: String(r._id), title: r.title ?? 'Reminder', detail: r.notes ?? '', date, amountPaise: r.amountPaise ?? null, direction: r.amountPaise ? 'out' : null, status: statusFor(date, today, soonUntil) });
  }

  const order: Record<ReminderStatus, number> = { overdue: 0, today: 1, undated: 2, soon: 3, later: 4 };
  return out.sort((a, b) => order[a.status] - order[b.status] || (a.date ?? '').localeCompare(b.date ?? ''));
}

export async function createReminder(userId: string, input: { title: string; date: string; amountPaise: number | null; repeatMonthly: boolean; notes: string }) {
  const doc = await Reminder.create({ userId: oid(userId), kind: 'custom', ...input });
  return String(doc._id);
}

export async function deleteReminder(userId: string, id: string) {
  const res = await Reminder.updateOne({ _id: oid(id), userId: oid(userId), kind: 'custom', deletedAt: null }, { $set: { deletedAt: new Date() } });
  if (!res.matchedCount) throw new HttpError(404, 'not_found', 'Reminder not found');
}

export async function dismissReminder(userId: string, occurrenceKey: string) {
  await Reminder.updateOne(
    { userId: oid(userId), kind: 'dismissal', occurrenceKey },
    { $setOnInsert: { userId: oid(userId), kind: 'dismissal', occurrenceKey } },
    { upsert: true },
  );
}
