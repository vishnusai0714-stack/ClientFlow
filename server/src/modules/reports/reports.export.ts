import PDFDocument from 'pdfkit';
import { formatDateTime } from '../../utils/format.js';
import type { ReportColumn, ReportData } from './reports.service.js';

/** Escape one CSV cell and guard against spreadsheet formula injection. */
export function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  // Cells starting with = + - @ tab or carriage return could be read as formulas by spreadsheets.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** Build a UTF-8 CSV with a BOM so Excel shows special characters correctly. */
export function buildReportCsv(report: ReportData): string {
  const lines: string[] = [];
  const addRow = (cells: Array<string | number | null | undefined>) => {
    lines.push(cells.map(csvCell).join(','));
  };

  addRow(['Report', report.title]);
  addRow(['Generated', report.generatedAt]);
  addRow(['Filters', report.filtersSummary.join('; ') || 'None']);
  addRow([]);
  addRow(report.columns.map((column) => column.label));
  for (const row of report.rows) {
    addRow(report.columns.map((column) => row.cells[column.key] ?? ''));
  }
  if (report.summary.length > 0) {
    addRow([]);
    for (const item of report.summary) addRow([item.label, item.value]);
  }
  if (report.notes.length > 0) {
    addRow([]);
    for (const note of report.notes) addRow(['Note', note]);
  }
  if (report.truncated) {
    addRow([
      'Note',
      `Only the first ${report.rows.length} matching records are included. Narrow the filters to export the rest.`,
    ]);
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

const COLOR_INK = '#26231f';
const COLOR_MUTED = '#4a453f';
const COLOR_LINE = '#cbc2b0';
const COLOR_HEADER = '#efeae0';
const COLOR_BRAND = '#2f6f6b';

function columnWidths(
  columns: ReportColumn[],
  rows: ReportData['rows'],
  availableWidth: number,
): number[] {
  const weights = columns.map((column) => {
    let maxLength = column.label.length + 2;
    for (const row of rows.slice(0, 100)) {
      const value = row.cells[column.key] ?? '';
      maxLength = Math.max(maxLength, value.length);
    }
    return Math.min(Math.max(maxLength, 7), 42);
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  return weights.map((weight) => (weight / total) * availableWidth);
}

/** Build a readable A4 landscape PDF report (title, generated date, summary, table, notes). */
export function buildReportPdf(report: ReportData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 36,
      bufferPages: true,
      info: { Title: report.title, Author: 'ClientFlow · BASIXERA TECH' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;
    const left = doc.page.margins.left;
    const right = doc.page.margins.right;
    const bottomLimit = pageHeight - doc.page.margins.bottom - 22;
    const contentWidth = pageWidth - left - right;
    const widths = columnWidths(report.columns, report.rows, contentWidth);
    const font = 'Helvetica';
    const fontBold = 'Helvetica-Bold';
    const fontSize = 7.5;
    const cellPadding = 4;

    // ---------- Heading ----------
    doc.font(fontBold).fontSize(18).fillColor(COLOR_INK).text(report.title, left, 36);
    doc.moveDown(0.25);
    doc
      .font(font)
      .fontSize(9)
      .fillColor(COLOR_MUTED)
      .text(
        `Generated: ${formatDateTime(new Date(report.generatedAt))}  ·  ClientFlow  ·  BASIXERA TECH`,
      );
    if (report.filtersSummary.length > 0) {
      doc.text(`Filters: ${report.filtersSummary.join(' · ')}`);
    }

    // ---------- Summary ----------
    if (report.summary.length > 0) {
      doc.moveDown(0.5);
      doc.font(fontBold).fontSize(9).fillColor(COLOR_INK).text('Summary');
      doc.moveDown(0.15);
      doc.font(font).fontSize(9).fillColor(COLOR_MUTED);
      const summaryText = report.summary.map((item) => `${item.label}: ${item.value}`).join('   |   ');
      doc.text(summaryText, { width: contentWidth });
    }

    doc.moveDown(0.7);

    // ---------- Table ----------
    const drawHeader = (): void => {
      const y = doc.y;
      let maxHeight = 0;
      doc.font(fontBold).fontSize(fontSize);
      let x = left;
      for (let i = 0; i < report.columns.length; i += 1) {
        const column = report.columns[i]!;
        const width = widths[i]!;
        const height = doc.heightOfString(column.label, { width: width - cellPadding * 2 });
        maxHeight = Math.max(maxHeight, height);
        x += width;
      }
      const rowHeight = maxHeight + cellPadding * 2;
      doc.rect(left, y, contentWidth, rowHeight).fill(COLOR_HEADER);
      x = left;
      for (let i = 0; i < report.columns.length; i += 1) {
        const column = report.columns[i]!;
        const width = widths[i]!;
        doc
          .font(fontBold)
          .fontSize(fontSize)
          .fillColor(COLOR_INK)
          .text(column.label, x + cellPadding, y + cellPadding, {
            width: width - cellPadding * 2,
            align: column.align ?? 'left',
            lineBreak: true,
          });
        x += width;
      }
      doc.y = y + rowHeight;
      doc.x = left;
      doc
        .moveTo(left, doc.y)
        .lineTo(left + contentWidth, doc.y)
        .lineWidth(0.5)
        .strokeColor(COLOR_LINE)
        .stroke();
    };

    drawHeader();

    if (report.rows.length === 0) {
      doc
        .font(font)
        .fontSize(9)
        .fillColor(COLOR_MUTED)
        .text('No records match the selected filters.', left + cellPadding, doc.y + 10);
    }

    for (const row of report.rows) {
      doc.font(font).fontSize(fontSize);
      let maxHeight = 0;
      for (let i = 0; i < report.columns.length; i += 1) {
        const column = report.columns[i]!;
        const width = widths[i]!;
        const value = String(row.cells[column.key] ?? '');
        const height = doc.heightOfString(value, { width: width - cellPadding * 2 });
        maxHeight = Math.max(maxHeight, height);
      }
      const rowHeight = maxHeight + cellPadding * 2;

      if (doc.y + rowHeight > bottomLimit) {
        doc.addPage();
        drawHeader();
        doc.font(font).fontSize(fontSize);
      }

      const y = doc.y;
      let x = left;
      for (let i = 0; i < report.columns.length; i += 1) {
        const column = report.columns[i]!;
        const width = widths[i]!;
        const value = String(row.cells[column.key] ?? '');
        doc
          .font(font)
          .fontSize(fontSize)
          .fillColor(COLOR_INK)
          .text(value, x + cellPadding, y + cellPadding, {
            width: width - cellPadding * 2,
            align: column.align ?? 'left',
            lineBreak: true,
          });
        x += width;
      }
      doc.y = y + rowHeight;
      doc.x = left;
      doc
        .moveTo(left, doc.y)
        .lineTo(left + contentWidth, doc.y)
        .lineWidth(0.25)
        .strokeColor(COLOR_LINE)
        .stroke();
    }

    // ---------- Notes ----------
    const notes = [...report.notes];
    if (report.truncated) {
      notes.push(
        `Only the first ${report.rows.length} matching records are included. Narrow the filters to export the rest.`,
      );
    }
    if (notes.length > 0) {
      doc.moveDown(0.6);
      if (doc.y + 14 > bottomLimit) {
        doc.addPage();
        doc.x = left;
        doc.y = doc.page.margins.top;
      }
      doc.font(fontBold).fontSize(8).fillColor(COLOR_BRAND).text('Notes');
      doc.moveDown(0.1);
      doc.font(font).fontSize(7.5).fillColor(COLOR_MUTED);
      for (const note of notes) {
        doc.text(`• ${note}`, { width: contentWidth });
      }
    }

    // ---------- Footer with page numbers ----------
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i += 1) {
      doc.switchToPage(range.start + i);
      const footerY = pageHeight - doc.page.margins.bottom - 10;
      doc.font(font).fontSize(7.5).fillColor(COLOR_MUTED);
      doc.text(`ClientFlow · ${report.title}`, left, footerY, { width: contentWidth / 2, align: 'left' });
      doc.text(`Page ${i + 1} of ${range.count}`, left + contentWidth / 2, footerY, {
        width: contentWidth / 2,
        align: 'right',
      });
    }

    doc.end();
  });
}
