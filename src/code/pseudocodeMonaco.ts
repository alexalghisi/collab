/** Monaco's colouring for the BAC pseudocode the editor runs (see pseudocode.ts). */

export const PSEUDOCODE_LANGUAGE_ID = 'pseudocode';

/** Each keyword with and without diacritics, and in both cases, since students type either. */
const KEYWORDS = [
  'citește',
  'citeşte',
  'citeste',
  'scrie',
  'dacă',
  'daca',
  'atunci',
  'altfel',
  'cât',
  'cît',
  'cat',
  'cit',
  'timp',
  'execută',
  'executa',
  'pentru',
  'repetă',
  'repeta',
  'până',
  'pînă',
  'pana',
  'pina',
  'când',
  'cînd',
  'cand',
  'cind',
  'sfârșit',
  'sfarsit',
];

const OPERATOR_WORDS = ['și', 'şi', 'si', 'sau', 'not', 'div', 'mod', 'and', 'or'];

const both = (words: string[]): string[] => words.flatMap((word) => [word, word.toUpperCase()]);

interface MonacoLanguages {
  getLanguages(): { id: string }[];
  register(language: { id: string }): void;
  setMonarchTokensProvider(id: string, rules: unknown): void;
  setLanguageConfiguration(id: string, configuration: unknown): void;
}

export function registerPseudocode(monaco: { languages: MonacoLanguages }): void {
  const { languages } = monaco;
  if (languages.getLanguages().some((language) => language.id === PSEUDOCODE_LANGUAGE_ID)) {
    return;
  }
  languages.register({ id: PSEUDOCODE_LANGUAGE_ID });
  languages.setMonarchTokensProvider(PSEUDOCODE_LANGUAGE_ID, {
    keywords: both(KEYWORDS),
    operatorWords: both(OPERATOR_WORDS),
    tokenizer: {
      root: [
        [/\/\/.*$/, 'comment'],
        [
          /[\p{L}_][\p{L}\p{M}\p{N}_]*/u,
          {
            cases: {
              '@keywords': 'keyword',
              '@operatorWords': 'keyword.operator',
              '@default': 'identifier',
            },
          },
        ],
        [/\d+(\.\d+)?/, 'number'],
        [/'[^']*'|"[^"]*"|[„“][^”]*”/, 'string'],
        [/←|<-|:=|↔|<->/, 'keyword.operator'],
        [/[┌│└├■|┃]/, 'delimiter.bracket'],
        [/[≤≥≠<>=+\-*/%×]/, 'operator'],
      ],
    },
  });
  languages.setLanguageConfiguration(PSEUDOCODE_LANGUAGE_ID, {
    comments: { lineComment: '//' },
    brackets: [
      ['(', ')'],
      ['[', ']'],
    ],
    autoClosingPairs: [
      { open: '(', close: ')' },
      { open: '[', close: ']' },
      { open: "'", close: "'", notIn: ['string'] },
    ],
    indentationRules: {
      increaseIndentPattern: /^\s*.*(atunci|execută|executa|repetă|repeta|altfel)\s*$/i,
      decreaseIndentPattern: /^\s*(■|altfel|până când|pana cand|sfârșit|sfarsit)/i,
    },
  });
}
