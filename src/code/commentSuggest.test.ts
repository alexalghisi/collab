import { describe, expect, it } from 'vitest';
import {
  buildCommentPrompt,
  cleanCommentSuggestion,
  COMMENT_SYSTEM_PROMPT,
  commentBeingTyped,
  MAX_COMMENT_SUGGESTION,
} from './commentSuggest';

describe('the comment being typed', () => {
  it('finds a C++ line comment and the words typed so far', () => {
    expect(commentBeingTyped('    // citim n si ', 'cpp')).toEqual({
      marker: '//',
      typed: 'citim n si ',
    });
    expect(commentBeingTyped('int x; // suma', 'cpp')).toEqual({ marker: '//', typed: 'suma' });
  });

  it('starts suggesting right after the marker', () => {
    expect(commentBeingTyped('// ', 'cpp')).toEqual({ marker: '//', typed: '' });
    expect(commentBeingTyped('  # ', 'python')).toEqual({ marker: '#', typed: '' });
  });

  it('knows a block comment and a Python comment', () => {
    expect(commentBeingTyped('/* verificam ', 'javascript')).toEqual({
      marker: '/*',
      typed: 'verificam ',
    });
    expect(commentBeingTyped('# pentru fiecare', 'python')).toEqual({
      marker: '#',
      typed: 'pentru fiecare',
    });
  });

  it('ignores code, a closed block comment and markers inside strings', () => {
    expect(commentBeingTyped('for (int i = 1; i < n; i++)', 'cpp')).toBeNull();
    expect(commentBeingTyped('/* gata */ int x', 'cpp')).toBeNull();
    expect(commentBeingTyped('cout << "http://x"', 'cpp')).toBeNull();
    expect(commentBeingTyped('print("# nu")', 'python')).toBeNull();
    expect(commentBeingTyped('#include <iostream>', 'cpp')).toBeNull();
  });

  it('suggests as soon as the marker is typed, with no space yet', () => {
    expect(commentBeingTyped('//', 'cpp')).toEqual({ marker: '//', typed: '' });
    expect(commentBeingTyped('int codmin=v[1];  //', 'cpp')).toEqual({ marker: '//', typed: '' });
    expect(commentBeingTyped('#', 'python')).toEqual({ marker: '#', typed: '' });
  });

  it('leaves a divider and a URL inside a string alone', () => {
    expect(commentBeingTyped('//////', 'cpp')).toBeNull();
    expect(commentBeingTyped('cout << "http://', 'cpp')).toBeNull();
  });
});

describe('the prompt', () => {
  it('carries the problem, the code around the cursor and the words typed', () => {
    const prompt = buildCommentPrompt({
      language: 'cpp',
      problem: {
        title: 'Pereche de valoare maximă',
        statement: 'Numim pereche două celule consecutive...',
        inputFormat: 'n, apoi n numere',
        outputFormat: 'valoarea maximă',
      },
      before: '#include <iostream>\nint main() {\n  // citim ',
      after: '\n  cin >> n;\n}',
      typed: 'citim ',
    });
    expect(prompt).toContain('Pereche de valoare maximă');
    expect(prompt).toContain('Numim pereche');
    expect(prompt).toContain('// citim <CURSOR>');
    expect(prompt).toContain('cin >> n;');
    expect(prompt).toContain('"citim "');
  });

  it('works without a problem on screen', () => {
    const prompt = buildCommentPrompt({
      language: 'python',
      problem: null,
      before: '# ',
      after: '',
      typed: '',
    });
    expect(prompt).toContain('No problem is open');
  });
});

describe('cleaning the model answer', () => {
  it('keeps one line and drops a repeated marker and the words already typed', () => {
    expect(cleanCommentSuggestion('// citim n si cele n numere\nint x;', 'citim ')).toBe(
      'n si cele n numere',
    );
    expect(cleanCommentSuggestion('"calculam suma"', '')).toBe('calculam suma');
  });

  it('closes nothing and suggests nothing when the answer is empty or the same', () => {
    expect(cleanCommentSuggestion('', 'x')).toBe('');
    expect(cleanCommentSuggestion('suma', 'suma')).toBe('');
  });

  it('caps a long answer', () => {
    expect(cleanCommentSuggestion('a'.repeat(500), '').length).toBe(MAX_COMMENT_SUGGESTION);
  });
});

describe('comment suggestions stay hints', () => {
  it('asks for a hint about the current step, never the full solution or code', () => {
    expect(COMMENT_SYSTEM_PROMPT).toMatch(/never the full solution/);
    expect(COMMENT_SYSTEM_PROMPT).toMatch(/never code/);
    const prompt = buildCommentPrompt({
      language: 'cpp',
      problem: {
        title: 'cuvinte',
        statement: 'Determinați câte cuvinte sunt palindroame.',
        inputFormat: 'C, apoi textul.',
        outputFormat: 'Un număr.',
      },
      before: 'int main() {\n    // ',
      after: '\n}\n',
      typed: '',
    });
    expect(prompt).toContain('a hint for this step, not the whole solution');
  });
});
