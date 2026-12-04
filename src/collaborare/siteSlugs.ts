/** Collab problems that collaborare.ro publishes under a different slug. */
export const SITE_SLUG_ALIASES: Readonly<Record<string, string>> = {
  'rec-maxim-divide': 'rec-maxim-dei',
  'rec-oglindit': 'rec-oglinditul',
  'rec-scari': 'rec-scara',
  'rec-paranteze-corecte': 'rec-paranteze',
};

export function siteSlugFor(slug: string): string {
  return SITE_SLUG_ALIASES[slug] ?? slug;
}
