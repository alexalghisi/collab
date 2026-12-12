import { COLLABORARE_SITE } from './types';

/**
 * Official BAC papers that collaborare.ro hosts, as `year/session/profile`.
 * Only these get a link, so a student never lands on a missing PDF.
 */
const HOSTED_PAPERS: ReadonlySet<string> = new Set([
  '2014/august/matematica-informatica',
  '2014/august/stiinte-ale-naturii',
  '2014/iunie-iulie/matematica-informatica',
  '2014/iunie-iulie/stiinte-ale-naturii',
  '2014/model/matematica-informatica',
  '2014/simulare/matematica-informatica',
  '2014/speciala/matematica-informatica',
  '2015/august/matematica-informatica',
  '2015/august/stiinte-ale-naturii',
  '2015/iunie-iulie/matematica-informatica',
  '2015/iunie-iulie/stiinte-ale-naturii',
  '2015/model/matematica-informatica',
  '2015/model/stiinte-ale-naturii',
  '2015/simulare/matematica-informatica',
  '2015/simulare/stiinte-ale-naturii',
  '2015/speciala/matematica-informatica',
  '2016/august/matematica-informatica',
  '2016/august/stiinte-ale-naturii',
  '2016/iunie-iulie/matematica-informatica',
  '2016/iunie-iulie/stiinte-ale-naturii',
  '2016/model/matematica-informatica',
  '2016/simulare/matematica-informatica',
  '2016/speciala/matematica-informatica',
  '2016/speciala/stiinte-ale-naturii',
  '2017/august/matematica-informatica',
  '2017/august/stiinte-ale-naturii',
  '2017/iunie-iulie/matematica-informatica',
  '2017/iunie-iulie/stiinte-ale-naturii',
  '2017/model/matematica-informatica',
  '2017/simulare/matematica-informatica',
  '2017/speciala/matematica-informatica',
  '2018/august/matematica-informatica',
  '2018/august/stiinte-ale-naturii',
  '2018/iunie-iulie/matematica-informatica',
  '2018/iunie-iulie/stiinte-ale-naturii',
  '2018/model/matematica-informatica',
  '2018/model/stiinte-ale-naturii',
  '2018/simulare/matematica-informatica',
  '2018/simulare/stiinte-ale-naturii',
  '2018/speciala/matematica-informatica',
  '2020/iunie-iulie/matematica-informatica',
  '2020/iunie-iulie/stiinte-ale-naturii',
  '2020/model/stiinte-ale-naturii',
  '2021/iunie-iulie/matematica-informatica',
  '2021/model/matematica-informatica',
  '2021/model/stiinte-ale-naturii',
  '2022/august/matematica-informatica',
  '2022/august/stiinte-ale-naturii',
  '2022/simulare/matematica-informatica',
  '2022/speciala/matematica-informatica',
  '2023/august/matematica-informatica',
  '2023/august/stiinte-ale-naturii',
  '2023/iunie-iulie/matematica-informatica',
  '2023/iunie-iulie/stiinte-ale-naturii',
  '2024/august/matematica-informatica',
  '2024/august/stiinte-ale-naturii',
  '2024/model/matematica-informatica',
  '2024/model/stiinte-ale-naturii',
  '2025/august/matematica-informatica',
  '2025/august/stiinte-ale-naturii',
  '2025/iunie-iulie/matematica-informatica',
  '2025/iunie-iulie/stiinte-ale-naturii',
  '2025/model/matematica-informatica',
  '2025/model/stiinte-ale-naturii',
  '2026/august/matematica-informatica',
  '2026/august/stiinte-ale-naturii',
  '2026/model/matematica-informatica',
  '2026/model/stiinte-ale-naturii',
  '2027/model/matematica-informatica',
  '2027/model/stiinte-ale-naturii',
]);

/** collaborare.ro hosts every BAC 2009 variant, numbered 1 to 100. */
const BAC_2009_VARIANTS = 100;

const SESSIONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\biunie\b/i, 'iunie-iulie'],
  [/\baugust\b/i, 'august'],
  [/\bmodel\b/i, 'model'],
  [/\bsimulare\b/i, 'simulare'],
  [/\bspecial/i, 'speciala'],
];

const PROFILES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bM-I\b/, 'matematica-informatica'],
  [/\bS-N\b|Ș?t(iin[tț]e)?(le)?\.? (ale )?naturii/i, 'stiinte-ale-naturii'],
];

function firstMatch(text: string, table: ReadonlyArray<readonly [RegExp, string]>) {
  return table.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

/**
 * The official exam paper (PDF) on collaborare.ro for a BAC problem, read from
 * its source line, e.g. "BAC 2023 · Sesiunea iunie · M-I · Subiectul III.2".
 * Null when the source is not an official BAC paper the site hosts.
 */
export function officialPaperUrl(source: string): string | null {
  const year = /\bBAC (\d{4})\b/.exec(source)?.[1];
  if (!year) {
    return null;
  }
  if (year === '2009') {
    const variant = Number(/\bVarianta (\d+)\b/i.exec(source)?.[1]);
    if (!Number.isInteger(variant) || variant < 1 || variant > BAC_2009_VARIANTS) {
      return null;
    }
    const padded = String(variant).padStart(3, '0');
    return `${COLLABORARE_SITE}/subiecte-bac-2009/bac-2009-informatica-varianta-${padded}.pdf`;
  }
  const session = firstMatch(source, SESSIONS);
  const profile = firstMatch(source, PROFILES);
  if (!session || !profile) {
    return null;
  }
  const key = `${year}/${session}/${profile}`;
  return HOSTED_PAPERS.has(key)
    ? `${COLLABORARE_SITE}/documente/bac/informatica/${key}/subiect.pdf`
    : null;
}
