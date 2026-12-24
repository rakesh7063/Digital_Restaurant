import type { ScanRow } from './MenuAI';

const heading =
  /^(?:breakfast|lunch|dinner|specials?|starters?|appetizers?|mains?|main course|sides?|desserts?|soups?|salads?|snacks?|pizzas|burgers|beverages?|drinks?|hot drinks|cold drinks|rice|breads?|मिठाई|पेय|পানীয়|মিষ্টি)$/iu;
const size = /\b(half|full|small|medium|large|regular)\b/gi;
const money =
  /(?:\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?/g;
export function parseMenu(text: string) {
  const rows: ScanRow[] = [];
  let category = '',
    columns: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw
      .normalize('NFKC')
      .trim()
      .replace(/[०-९০-৯]/g, (c) =>
        String(c.charCodeAt(0) - (c < '০' ? 0x966 : 0x9e6)),
      )
      .replace(/\s+/g, ' ');
    if (
      !line ||
      /^(?:menu|food menu|price(?: list)?|dish name|items?|page \d+|(?:phone|tel|contact|gst|order now)\b.*)$/i.test(
        line,
      )
    )
      continue;
    const labels = line.match(size) ?? [];
    if (
      labels.length >= 2 &&
      !line.replace(size, '').replace(/[\s/|,:-]/g, '')
    ) {
      columns = labels;
      continue;
    }
    if (
      heading.test(line.replace(/:$/, '')) ||
      /^[^\d.!?]{2,50}:$/.test(line)
    ) {
      category = line.replace(/:$/, '');
      columns = [];
      continue;
    }
    if (
      rows.length &&
      /^(?:served|with |made |topped |contains |freshly |garnished |includes |lorem ipsum|a blend |prepared )/i.test(
        line,
      ) &&
      !/\d/.test(line)
    ) {
      const prev = rows[rows.length - 1];
      prev.description = (prev.description + ' ' + line).trim();
      continue;
    }
    let dietary: ScanRow['dietary'] = 'UNKNOWN';
    line = line
      .replace(/^\s*(?:\d+[.)]\s+|[•*|]\s*)/, '')
      .replace(
        /\s*[[(]\s*(non[- ]?veg(?:etarian)?|veg(?:etarian)?)\s*[\])]/i,
        (_, label: string) => {
          dietary = /^non/i.test(label) ? 'NON_VEGETARIAN' : 'VEGETARIAN';
          return '';
        },
      );
    const clean = line
      .replace(
        /₹|৳|(?:\b(?:rs\.?|inr)(?=\s|\d)|(?<=\d)\s*(?:rs\.?|inr)$)|(?:रुपये|रुपए|रुपया|रू\.?|रु\.?|টাকা|টাঃ|টা়?\.)(?=\s|\d|$)/gi,
        ' ',
      )
      .replace(/\/-$/, '')
      .trim();
    const prices = Array.from(clean.matchAll(money));
    const values = prices.map((m) => m[0].replaceAll(',', ''));
    const first = prices[0]?.index ?? clean.length;
    const prefix = clean.slice(0, first);
    const name = prefix.replace(/[.·…–—:\s-]+$/, '').trim();
    const suffix = clean
      .slice(first)
      .replace(money, '')
      .replace(size, '')
      .replace(/[\s/|:()]/g, '');
    const valid =
      !!name &&
      !suffix &&
      !/[?]|(?:^|\s)[-−]\d/.test(clean) &&
      !/[$€£]|,\s*$|\d\.\d{3}|-\d/.test(prefix) &&
      !/[$€£]/.test(line) &&
      values.every((v) => Number(v) > 0);
    const names = labels.length >= 2 ? labels : columns;
    const sized =
      valid &&
      values.length >= 2 &&
      values.length === names.length &&
      names.length <= 5 &&
      new Set(names.map((n) => n.toLowerCase())).size === names.length &&
      values.every((v) => Number(v) >= Number(values[0])) &&
      ((columns.length && !labels.length) ||
        (labels.length === values.length &&
          Array.from(clean.matchAll(size)).every(
            (m, i) =>
              (m.index < prices[i].index &&
                (!i || m.index > prices[i - 1].index)) ||
              m.index < first,
          )));
    const simple =
      valid &&
      prices.length === 1 &&
      names.length === 0 &&
      labels.length < 2 &&
      !/[-−]\d/.test(clean) &&
      !/[/|]\s*$/.test(prefix) &&
      !/[/|]$/.test(clean);
    const baseName = sized
      ? name
          .replace(size, '')
          .replace(/[ /|:()]+$/, '')
          .trim()
      : name;
    rows.push({
      category,
      name: simple || sized ? baseName : line,
      description: '',
      dietary,
      price: simple || sized ? values[0] : '',
      ...(sized
        ? { sizes: names.map((n, i) => ({ name: n, price: values[i] })) }
        : {}),
    });
  }
  return rows;
}
