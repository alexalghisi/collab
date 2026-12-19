import type { ReactNode } from 'react';

/**
 * Native builds have no DOM for the site's Markdown renderer: the panel falls
 * back to its own Text-based statement. The web build uses SiteMarkdown.web.tsx.
 */
export const SiteMarkdown: ((props: { text: string; imageAlt?: string }) => ReactNode) | null =
  null;
