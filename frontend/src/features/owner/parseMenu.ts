import type { ScanRow } from './MenuAI';

export function parseMenu(text: string) {
  const rows: ScanRow[] = [];
  let category = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw
      .normalize('NFKC')
      .trim()
      .replace(/[०-९০-৯]/g, (c) =>
        String(c.charCodeAt(0) - (c < '০' ? 0x966 : 0x9e6)),
      )
      // Indic OCR sometimes joins the price to the final vowel sign.
      .replace(/([\u0900-\u09ff])(?=\d+(?:\.\d{1,2})?$)/u, '$1 ')
      .replace(/\s+/g, ' ');
    if (
      !line ||
      /^(?:menu|food menu|price(?: list)?|dish name|items?|page \d+|(?:phone|tel|contact|gst|order now)\b.*)$/i.test(
        line,
      )
    )
      continue;
    const match = line.match(
      /^(.*?)(?:\s+|[.·…–—-]{2,}|[–—:-]|(?=₹))(?:(?:₹|rs\.?|inr)\s*)?(\d{1,5}(?:,\d{3})?(?:\.\d{1,2})?)\s*(?:\/-)?$/i,
    );
    if (!match) {
      if (
        !/\d/.test(line) &&
        line.length <= 60 &&
        !/[.!?]$/.test(line) &&
        line.split(' ').length <= 5
      )
        category = line.replace(/[:|]+$/, '').trim();
      continue;
    }
    let name = match[1]
      .replace(/^\s*(?:\d+[.)]\s*|[•*|]\s*)/, '')
      .replace(/[.·…–—:\s-]+$/, '')
      .trim();
    if (!/\p{L}/u.test(name)) continue;
    let dietary: ScanRow['dietary'] = 'UNKNOWN';
    name = name
      .replace(
        /\s*[[(]\s*(non[- ]?veg(?:etarian)?|veg(?:etarian)?)\s*[\])]/i,
        (_, label: string) => {
          dietary = /^non/i.test(label) ? 'NON_VEGETARIAN' : 'VEGETARIAN';
          return '';
        },
      )
      .trim();
    const ambiguous =
      /\d\s*(?:\/|\||\s+₹?)\s*$/.test(name) || /\d\s+[A-Za-z]/.test(name);
    rows.push({
      name,
      category,
      price: ambiguous ? '' : match[2].replaceAll(',', ''),
      description: '',
      dietary,
    });
  }
  return rows;
}
