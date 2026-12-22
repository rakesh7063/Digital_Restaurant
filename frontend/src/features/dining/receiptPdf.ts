import { PDFDocument, StandardFonts, rgb, type PDFPage } from 'pdf-lib';
import type { Bill } from './api';

const ink = rgb(0.09, 0.19, 0.18),
  green = rgb(0.04, 0.36, 0.3),
  light = rgb(0.83, 0.87, 0.84);
export async function receiptPdf(
  bill: Bill,
  restaurant: string,
  table: string,
  address?: string,
  logoUrl?: string,
) {
  if (bill.status !== 'PAID') throw Error('Awaiting settlement');
  const pdf = await PDFDocument.create();
  pdf.setTitle('Receipt ' + bill.number);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page: PDFPage = pdf.addPage([420, 595]),
    y = 554;
  const right = 390;
  function line() {
    page.drawLine({
      start: { x: 30, y },
      end: { x: right, y },
      color: light,
      thickness: 0.8,
    });
  }
  function text(
    value: string,
    x: number,
    size = 11,
    strong = false,
    alignRight = false,
  ) {
    const font = strong ? bold : regular;
    page.drawText(value, {
      x: alignRight ? x - font.widthOfTextAtSize(value, size) : x,
      y,
      size,
      font,
      color: strong ? green : ink,
    });
  }
  function header() {
    text('ITEM', 30, 9, true);
    text('QTY', 228, 9, true, true);
    text('PRICE', 302, 9, true, true);
    text('INR', right, 9, true, true);
    y -= 9;
    line();
    y -= 17;
  }
  function room(height: number, items = false) {
    if (y - height >= 30) return;
    page = pdf.addPage([420, 595]);
    y = 554;
    text(
      'Receipt #' + bill.number + '  /  ' + pdf.getPageCount(),
      30,
      11,
      true,
    );
    y -= 24;
    if (items) header();
  }
  // Render non-Latin names with the device's fonts. Standard PDF fonts only cover Latin text.
  async function label(
    value: string,
    width: number,
    size = 11,
    strong = false,
    items = false,
  ) {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const font = strong ? bold : regular;
    const style = (strong ? 'bold ' : '') + size * 3 + 'px sans-serif';
    ctx.font = style;
    const latin = (s: string) => /^[ -~]*$/.test(s);
    const measure = (s: string) =>
      latin(s) ? font.widthOfTextAtSize(s, size) : ctx.measureText(s).width / 3;
    const lines: string[] = [];
    for (const part of value.split(/\r?\n/)) {
      let row = '';
      for (const { segment } of new Intl.Segmenter(undefined, {
        granularity: 'grapheme',
      }).segment(part)) {
        if (row && measure(row + segment) > width) {
          const split = row.lastIndexOf(' ');
          lines.push(split > 0 ? row.slice(0, split) : row);
          row = split > 0 ? row.slice(split + 1) : '';
        }
        row += segment;
      }
      if (row) lines.push(row);
    }
    for (const row of lines) {
      room(size + 6, items);
      if (latin(row)) text(row, 30, size, strong);
      else {
        const h = size + 8;
        ctx.canvas.width = width * 3;
        ctx.canvas.height = h * 3;
        ctx.font = style;
        ctx.fillStyle = strong ? '#095c4c' : '#17312e';
        ctx.fillText(row, 0, (size + 2) * 3, width * 3);
        const img = await pdf.embedPng(ctx.canvas.toDataURL());
        page.drawImage(img, { x: 30, y: y - 6, width, height: h });
      }
      y -= size + 6;
    }
  }
  if (logoUrl && /^https:\/\//i.test(logoUrl)) {
    try {
      const logo = new Image();
      logo.crossOrigin = 'anonymous';
      logo.referrerPolicy = 'no-referrer';
      logo.src = logoUrl;
      await Promise.race([
        logo.decode(),
        new Promise((_, reject) => setTimeout(reject, 2800)),
      ]);
      const c = document.createElement('canvas');
      c.width = c.height = 168;
      const scale = 168 / Math.max(logo.naturalWidth, logo.naturalHeight);
      const w = logo.naturalWidth * scale,
        h = logo.naturalHeight * scale;
      c.getContext('2d')!.drawImage(logo, (168 - w) / 2, (168 - h) / 2, w, h);
      page.drawImage(await pdf.embedPng(c.toDataURL()), {
        x: 342,
        y: y - 34,
        width: 48,
        height: 48,
      });
    } catch {
      /* Keep the complete text receipt when a logo host blocks image access. */
    }
  }
  await label(restaurant, 300, 19, true);
  if (address) await label(address, 300, 10);
  y = Math.min(y - 8, 500);
  text('PAID RECEIPT', 30, 10, true);
  text('#' + bill.number, right, 11, true, true);
  y -= 18;
  await label(table, 350);
  if (bill.createdAt) {
    await label(
      'Issued ' +
        new Date(bill.createdAt).toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
        }) +
        ' IST',
      360,
      10,
    );
  }
  y -= 7;
  header();
  for (const i of bill.items) {
    room(26, true);
    text(String(i.quantity), 228, 10, false, true);
    text(i.unitPrice, 302, 10, false, true);
    text(i.lineTotal, right, 10, false, true);
    await label(i.name, 168, 10, false, true);
    y -= 4;
  }
  room(165);
  line();
  y -= 18;
  for (const [name, amount] of [
    ['Subtotal', bill.subtotal],
    ['Discount', bill.discount],
    ['Tax', bill.tax],
  ] as const) {
    if (amount) {
      text(name, 30);
      text(
        (name === 'Discount' && amount !== '0.00' ? '-' : '') + amount,
        right,
        11,
        false,
        true,
      );
      y -= 17;
    }
  }
  y -= 4;
  line();
  y -= 22;
  text('Total paid (INR)', 30, 14, true);
  text(bill.total, right, 14, true, true);
  y -= 20;
  text(bill.payment ? 'Paid by ' + bill.payment.method : 'Paid', 30, 10);
  y -= 22;
  text('Thank you for dining with us!', 30, 11, true);
  return pdf.save();
}
