// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CATEGORY_ALL, filterProblems, problemCategories } from '../../collaborare/filter';
import { stepProblem } from '../../collaborare/sync';
import type { ProblemDetail, ProblemSummary } from '../../collaborare/types';
import { ProblemsPanel, type ProblemsPanelProps } from './ProblemsPanel';

afterEach(cleanup);

function summary(slug: string, title: string, topic: string): ProblemSummary {
  return {
    slug,
    title,
    source: 'Antrenament',
    topic,
    category: 'start-9-10',
    timeLimitMs: 1000,
    memoryLimitKb: 262144,
    testsCount: 20,
    difficulty: 1,
    olympGrade: null,
    olympLevel: null,
  };
}

const PROBLEMS = [
  summary('suma-vector', 'Suma din vector', 'Vectori'),
  summary('diagonala', 'Diagonala principală', 'Matrice'),
  summary('permutari', 'Permutări', 'Backtracking'),
];

const DETAIL: ProblemDetail = {
  ...summary('suma-vector', 'Suma din vector', 'Vectori'),
  statement: 'Se dau n numere. Afișați suma lor.',
  inputFormat: 'Pe prima linie n, apoi n numere.',
  outputFormat: 'Suma.',
  constraints: '1 ≤ n ≤ 100',
  hint: '',
  examples: [
    { input: '3\n1 2 3\n', output: '6\n' },
    { input: '1\n5\n', output: '5\n' },
  ],
  images: [],
  formulas: [],
  url: 'https://collaborare.ro/probleme/suma-vector',
};

function props(overrides: Partial<ProblemsPanelProps> = {}): ProblemsPanelProps {
  return {
    problems: PROBLEMS,
    loading: false,
    error: null,
    stale: false,
    categories: problemCategories(PROBLEMS),
    grades: [],
    levels: [],
    text: '',
    category: CATEGORY_ALL,
    olympGrade: null,
    olympLevel: null,
    slug: null,
    detail: null,
    detailLoading: false,
    detailError: null,
    followHost: true,
    isHost: true,
    history: [],
    verdicts: [],
    examplesRunning: false,
    confirming: false,
    listing: overrides.listing ?? overrides.slug == null,
    onShowList: vi.fn(),
    onText: vi.fn(),
    onCategory: vi.fn(),
    onOlympGrade: vi.fn(),
    onOlympLevel: vi.fn(),
    onSelect: vi.fn(),
    onPrev: vi.fn(),
    onNext: vi.fn(),
    onRandom: vi.fn(),
    onLoad: vi.fn(),
    onConfirmLoad: vi.fn(),
    onRunExamples: vi.fn(),
    onSubmit: vi.fn(async () => 'sent' as const),
    onClose: vi.fn(),
    ...overrides,
  };
}

/** Wires the panel to the real filter and step helpers, the way useProblemBrowser does. */
function Harness() {
  const [text, setText] = useState('');
  const [category, setCategory] = useState(CATEGORY_ALL);
  const [slug, setSlug] = useState<string | null>(null);
  const rows = filterProblems(PROBLEMS, { text, category });
  const slugs = rows.map((row) => row.slug);
  return (
    <ProblemsPanel
      {...props({
        problems: rows,
        text,
        category,
        slug,
        onText: setText,
        onCategory: setCategory,
        onSelect: setSlug,
        onNext: () => setSlug(stepProblem(slugs, slug, 1)),
        onPrev: () => setSlug(stepProblem(slugs, slug, -1)),
      })}
    />
  );
}

describe('ProblemsPanel', () => {
  it('lists each problem with its limits and test count', () => {
    render(<ProblemsPanel {...props()} />);
    expect(screen.getByText('Suma din vector')).toBeTruthy();
    expect(screen.getByText('Permutări')).toBeTruthy();
    const meta = screen.getAllByText(/20 tests/);
    expect(meta).toHaveLength(3);
    expect(meta[0]?.textContent).toContain('1 s');
    expect(meta[0]?.textContent).toContain('256 MB');
  });

  it('shows the same topic chips as collaborare.ro', () => {
    render(<ProblemsPanel {...props()} />);
    for (const label of ['All problems', 'Vectori', 'Matrice', 'Backtracking']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
  });

  it('narrows the list by search and by category', () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Search problems'), { target: { value: 'diag' } });
    expect(screen.queryByText('Suma din vector')).toBeNull();
    expect(screen.getByText('Diagonala principală')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Search problems'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Backtracking' }));
    expect(screen.getByText('Permutări')).toBeTruthy();
    expect(screen.queryByText('Diagonala principală')).toBeNull();
  });

  it('steps through the filtered list with Next, Prev and Alt+arrows', () => {
    const onNext = vi.fn();
    const onPrev = vi.fn();
    render(<ProblemsPanel {...props({ onNext, onPrev })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next problem' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous problem' }));
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    });
    expect(onNext).toHaveBeenCalledTimes(2);
    expect(onPrev).toHaveBeenCalledTimes(2);
  });

  it('disables navigation when nothing matches and says so', () => {
    render(<ProblemsPanel {...props({ problems: [] })} />);
    expect(screen.getByText('No problems match this search.')).toBeTruthy();
    const next = screen.getByRole('button', { name: 'Next problem' });
    expect(next.getAttribute('aria-disabled')).toBe('true');
  });

  it('shows loading, then an error with a link to collaborare.ro', () => {
    const { rerender } = render(<ProblemsPanel {...props({ problems: [], loading: true })} />);
    expect(screen.getByText('Loading problems…')).toBeTruthy();
    rerender(
      <ProblemsPanel {...props({ problems: [], error: 'The problem list is unavailable.' })} />,
    );
    expect(screen.getByText('The problem list is unavailable.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open collaborare.ro' })).toBeTruthy();
  });

  it('opens the statement with its formats and examples', () => {
    render(<ProblemsPanel {...props({ slug: 'suma-vector', detail: DETAIL })} />);
    expect(screen.getByText('Se dau n numere. Afișați suma lor.')).toBeTruthy();
    expect(screen.getByText(/Pe prima linie n, apoi n numere\./)).toBeTruthy();
    expect(screen.getByText('Exemplul 1')).toBeTruthy();
    expect(screen.getByText('Exemplul 2')).toBeTruthy();
    expect(screen.getAllByText('Date de intrare (tastatură)')).toHaveLength(2);
    expect(screen.getAllByText('Date de ieșire (ecran)')).toHaveLength(2);
    expect(screen.getByText((content) => content.includes('1 2 3'))).toBeTruthy();
    expect(screen.getByText('6')).toBeTruthy();
  });

  it('shows examples without explanations or solving hints', () => {
    const detail: ProblemDetail = {
      ...DETAIL,
      hint: 'Folosește o variabilă semn.',
      examples: [
        {
          input: '4\n5 2 -1 7\n',
          output: '-5\n',
          explanation: '1. Citim datele.\n2. Adunăm.\n3. Obținem:\n\n```text\n-5\n```',
        },
      ],
    };
    render(<ProblemsPanel {...props({ slug: 'suma-vector', detail })} />);
    expect(screen.getByText('Desen')).toBeTruthy();
    expect(screen.queryByText('Explicație')).toBeNull();
    expect(screen.queryByText('Citim datele.')).toBeNull();
    expect(screen.queryByText(/indicația de rezolvare/)).toBeNull();
    expect(screen.queryByText('Folosește o variabilă semn.')).toBeNull();
  });

  it('shows the Cerință heading once when the statement starts with it', () => {
    const detail: ProblemDetail = { ...DETAIL, statement: '## Cerință\n\nAfișează suma.' };
    render(<ProblemsPanel {...props({ slug: 'suma-vector', detail })} />);
    expect(screen.getAllByText('Cerință')).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 3, name: 'Cerință' })).toBeTruthy();
    expect(screen.getByText('Afișează suma.')).toBeTruthy();
  });

  it('heads the statement like collaborare.ro: source, title and limit chips', () => {
    const detail: ProblemDetail = {
      ...DETAIL,
      source: 'Simulare OJI clasa a VIII-a · Simularea 3',
      olympGrade: 8,
    };
    render(<ProblemsPanel {...props({ slug: 'suma-vector', detail })} />);
    expect(
      screen.getByText('Simulare OJI clasa a VIII-a · Simularea 3 · clasa a 8-a'),
    ).toBeTruthy();
    expect(screen.getByText('timp 1s')).toBeTruthy();
    expect(screen.getByText('memorie 256 MB')).toBeTruthy();
    expect(screen.getByText('20 teste')).toBeTruthy();
    expect(screen.queryByText('Cerință')).toBeNull();
  });

  it('renders statements with the site renderer: tables, math, numbered lists, figures, links', () => {
    const detail: ProblemDetail = {
      ...DETAIL,
      statement: [
        'Broscuța $A$ cântă din $K_1$ în $K_1$ secunde.',
        '',
        '1. primul pas',
        '2. al doilea pas',
        '',
        '| x | y |',
        '| --- | --- |',
        '| 1 | 2 |',
        '',
        '![Figură oficială](/figuri/lac.png)',
        '',
        'Vezi [lecția](/lectii/mars) și [alt site](https://example.com).',
      ].join('\n'),
    };
    const { container } = render(<ProblemsPanel {...props({ slug: 'suma-vector', detail })} />);
    expect(container.querySelectorAll('.collab-prose .katex').length).toBeGreaterThanOrEqual(2);
    expect(container.querySelectorAll('.collab-prose ol li')).toHaveLength(2);
    expect(container.querySelectorAll('.collab-prose table td')).toHaveLength(2);
    const figure = container.querySelector('.collab-prose img');
    expect(figure?.getAttribute('src')).toBe('https://collaborare.ro/figuri/lac.png');
    expect(figure?.getAttribute('alt')).toBe('Figură din problema Suma din vector');
    expect(screen.getByRole('link', { name: 'lecția' }).getAttribute('href')).toBe(
      'https://collaborare.ro/lectii/mars',
    );
    expect(screen.queryByRole('link', { name: 'alt site' })).toBeNull();
    expect(screen.getByText('alt site')).toBeTruthy();
  });

  it('shows pass and fail per example, with the output that differed', () => {
    render(
      <ProblemsPanel
        {...props({
          slug: 'suma-vector',
          detail: DETAIL,
          verdicts: [
            { index: 0, passed: true, expected: '6\n', actual: '6\n', error: null },
            { index: 1, passed: false, expected: '5\n', actual: '4\n', error: null },
          ],
        })}
      />,
    );
    expect(screen.getByText('1/2 examples passed')).toBeTruthy();
    expect(screen.getByText('✓ Passed')).toBeTruthy();
    expect(screen.getByText('✗ Failed')).toBeTruthy();
    expect(screen.getByText('Your output').nextElementSibling?.textContent).toContain('4');
  });

  it('asks before replacing code and reports the answer', () => {
    const onConfirmLoad = vi.fn();
    render(
      <ProblemsPanel
        {...props({ slug: 'suma-vector', detail: DETAIL, confirming: true, onConfirmLoad })}
      />,
    );
    expect(screen.getByText('Replace the code in the editor with this starter?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }));
    expect(onConfirmLoad.mock.calls).toEqual([[false], [true]]);
  });

  it('always shows the panel as synced with the room, with no way to drift off', () => {
    render(<ProblemsPanel {...props({ isHost: false })} />);
    expect(screen.getByText('Synced with the room')).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('says who ran the shared example verdicts', () => {
    render(
      <ProblemsPanel
        {...props({
          slug: 'suma-vector',
          detail: DETAIL,
          verdicts: DETAIL.examples.map((example, index) => ({
            index,
            passed: true,
            expected: example.output,
            actual: example.output,
            error: null,
          })),
          examplesBy: 'Alex',
        })}
      />,
    );
    expect(screen.getByText(/examples passed · run by Alex/)).toBeTruthy();
  });

  it('submits on collaborare.ro and says the code was sent there', async () => {
    const onSubmit = vi.fn(async () => 'sent' as const);
    render(<ProblemsPanel {...props({ slug: 'suma-vector', detail: DETAIL, onSubmit })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Submit on collaborare.ro' }));
    expect(await screen.findByText(/Sent to collaborare.ro/)).toBeTruthy();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('falls back to pasting for languages collaborare.ro cannot judge', async () => {
    const onSubmit = vi.fn(async () => 'copied' as const);
    render(<ProblemsPanel {...props({ slug: 'suma-vector', detail: DETAIL, onSubmit })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Submit on collaborare.ro' }));
    expect(await screen.findByText(/Code copied: paste it there/)).toBeTruthy();
  });

  it('offers no collaborare.ro links for a problem that only Collab has', () => {
    render(
      <ProblemsPanel
        {...props({
          slug: 'suma-vector',
          detail: { ...DETAIL, collabOnly: true },
        })}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Submit on collaborare.ro' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open on collaborare.ro' })).toBeNull();
    expect(screen.getByText(/has no page on collaborare.ro/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Run on examples/ })).toBeTruthy();
  });

  it('keeps the collaborare.ro links for a problem the site has', () => {
    render(<ProblemsPanel {...props({ slug: 'suma-vector', detail: DETAIL })} />);
    expect(screen.getByRole('link', { name: 'Open on collaborare.ro' })).toBeTruthy();
    expect(screen.queryByText(/has no page on collaborare.ro/)).toBeNull();
  });
});
