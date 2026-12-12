import { describe, expect, it } from 'vitest';
import { officialPaperUrl } from './officialPaper';

const BASE = 'https://collaborare.ro/documente/bac/informatica';

describe('officialPaperUrl', () => {
  it('links a June session M-I problem to its official paper', () => {
    expect(officialPaperUrl('BAC 2023 · Sesiunea iunie · M-I · Subiectul III.2')).toBe(
      `${BASE}/2023/iunie-iulie/matematica-informatica/subiect.pdf`,
    );
  });

  it.each([
    [
      'BAC 2025 · Sesiunea august · Științe ale naturii · Subiectul III.1',
      '2025/august/stiinte-ale-naturii',
    ],
    ['BAC 2021 · Model · Științele naturii · Subiectul III.3', '2021/model/stiinte-ale-naturii'],
    ['BAC 2026 · Model · Șt. naturii · Subiectul III.2', '2026/model/stiinte-ale-naturii'],
    ['BAC 2027 · Model · S-N · Subiectul 3.1', '2027/model/stiinte-ale-naturii'],
    ['BAC 2014 · Iunie · M-I · Subiectul III.1', '2014/iunie-iulie/matematica-informatica'],
    ['BAC 2016 · Sesiunea specială · S-N · Subiectul III.3', '2016/speciala/stiinte-ale-naturii'],
    ['BAC 2018 · Simulare · S-N · Subiectul III.2', '2018/simulare/stiinte-ale-naturii'],
  ])('maps %s', (source, path) => {
    expect(officialPaperUrl(source)).toBe(`${BASE}/${path}/subiect.pdf`);
  });

  it('pads BAC 2009 variant numbers to the hosted file name', () => {
    expect(officialPaperUrl('BAC 2009 · Varianta 8 · Subiectul II.5')).toBe(
      'https://collaborare.ro/subiecte-bac-2009/bac-2009-informatica-varianta-008.pdf',
    );
  });

  it.each([
    ['BAC 2022 · Sesiunea iunie · M-I · Subiectul III.1', 'paper the site does not host'],
    ['BAC 2009 · Varianta 101 · Subiectul III.1', 'variant out of range'],
    ['Bacalaureat · model Subiectul III.2', 'no year'],
    ['BAC · Arbori (ușor)', 'training set'],
    ['OJI 2026', 'not BAC'],
    ['', 'empty source'],
  ])('returns null for %s (%s)', (source) => {
    expect(officialPaperUrl(source)).toBeNull();
  });
});
