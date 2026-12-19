import ReactMarkdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { absoluteCollaborareUrl } from '../../collaborare/statement';

/**
 * A statement rendered the way collaborare.ro renders it: the same Markdown
 * pipeline (GFM tables, KaTeX math) and the same `.prose-judge` rules, so a
 * problem reads the same in the room as on its page. Web only; native builds
 * get `SiteMarkdown.tsx`.
 */

const KATEX_CSS = 'https://cdn.jsdelivr.net/npm/katex@0.19.0/dist/katex.min.css';
const STYLE_ID = 'collab-prose-style';

const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

/*
 * The site renders inside Tailwind's preflight, so lists have no markers and
 * headings inherit the text size. The first block repeats that reset inside
 * the panel only; the rest is the site's `.prose-judge` rules.
 */
const PROSE_CSS = `
.collab-prose { color: #eeebe4; font-family: "Space Grotesk", ui-sans-serif, system-ui, sans-serif; font-size: 16px; line-height: 1.5; overflow-wrap: break-word; min-width: 0; }
.collab-prose *, .collab-prose *::before, .collab-prose *::after { box-sizing: border-box; border: 0 solid #282f36; }
.collab-prose :where(h1, h2, h3, h4, h5, h6) { font-size: inherit; font-weight: inherit; margin: 0; }
.collab-prose :where(ul, ol) { list-style: none; margin: 0; padding: 0; }
.collab-prose :where(p, blockquote, dl, dd, figure, pre) { margin: 0; }
.collab-prose :where(a) { color: inherit; text-decoration: inherit; }
.collab-prose :where(img) { display: block; max-width: 100%; height: auto; }
.collab-prose :where(table) { border-collapse: collapse; text-indent: 0; border-color: inherit; }
.collab-prose :where(code, pre, kbd, samp) { font-family: ${MONO}; font-size: 1em; }
.collab-prose :where(b, strong) { font-weight: bolder; }
.collab-prose p { margin: 0.6rem 0; line-height: 1.7; }
.collab-prose strong { color: #f3ba25; font-weight: 600; }
.collab-prose .katex { font-size: 1.05em; }
.collab-prose .katex-display { margin: 1rem 0; overflow-x: auto; overflow-y: hidden; padding: 0.25rem 0; }
.collab-prose pre { background: #05080b; padding: 0.75rem 1rem; border-radius: 6px; overflow-x: auto; margin: 0.6rem 0; }
.collab-prose pre code { padding: 0; background: transparent; }
.collab-prose code { font-family: ${MONO}; background: #05080b; padding: 0.1rem 0.35rem; border-radius: 4px; font-size: 0.9em; }
.collab-prose img { display: block; max-width: 100%; height: auto; margin: 1rem auto; }
.collab-prose table { display: block; width: 100%; overflow-x: auto; margin: 1rem 0; border-collapse: collapse; }
.collab-prose th, .collab-prose td { border: 1px solid #282f36; padding: 0.5rem 0.75rem; text-align: left; }
`;

function ensureStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) {
    return;
  }
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = PROSE_CSS;
  document.head.appendChild(style);
  const katex = document.createElement('link');
  katex.rel = 'stylesheet';
  katex.href = KATEX_CSS;
  document.head.appendChild(katex);
}

const SITE_HOSTS = new Set(['collaborare.ro', 'www.collaborare.ro']);

/** Links the site itself keeps clickable: its own pages, opened on collaborare.ro. */
export function siteLink(href: string | undefined): string | null {
  if (!href) {
    return null;
  }
  if (href.startsWith('/') && !href.startsWith('//') && !href.includes('\\')) {
    return absoluteCollaborareUrl(href);
  }
  try {
    const url = new URL(href);
    return url.protocol === 'https:' && SITE_HOSTS.has(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

/** The generic alt text official statements are imported with. */
const GENERIC_ALT = 'Figură oficială';

export function SiteMarkdown({ text, imageAlt }: { text: string; imageAlt?: string }) {
  ensureStyles();
  return (
    <div className="collab-prose">
      <ReactMarkdown
        remarkPlugins={[remarkMath, remarkGfm]}
        rehypePlugins={[rehypeKatex]}
        components={{
          a: ({ href, children }) => {
            const target = siteLink(href);
            return target ? (
              <a href={target} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            );
          },
          // The panel's problem title is the level-2 heading: statement headings sit below it.
          h1: ({ children }) => <h3>{children}</h3>,
          h2: ({ children }) => <h3>{children}</h3>,
          h3: ({ children }) => <h4>{children}</h4>,
          h4: ({ children }) => <h5>{children}</h5>,
          img: ({ src, alt }) => (
            <img
              src={typeof src === 'string' ? absoluteCollaborareUrl(src) : undefined}
              alt={!alt || alt === GENERIC_ALT ? (imageAlt ?? 'Figură din enunț') : alt}
              loading="lazy"
              decoding="async"
            />
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
