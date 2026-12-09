// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CodeRun } from '../../hooks/useCollabSession';
import { CodeConsole } from './CodeConsole';

vi.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

afterEach(cleanup);

const finished: CodeRun = {
  runId: 'run-1',
  byPeerId: 'ada',
  byDisplayName: 'Ada',
  language: 'python',
  stdin: '2 3\n',
  stdout: '5\n',
  stderr: '',
  exitCode: 0,
  timedOut: false,
  error: null,
  running: false,
  files: [],
};

describe('CodeConsole on a narrow editor', () => {
  it('opens on the output of the latest run and keeps the input one tap away', () => {
    const onStdinChange = vi.fn();
    render(
      <CodeConsole
        runs={[finished]}
        stdin="2 3"
        onStdinChange={onStdinChange}
        height={220}
        fontSize={14}
      />,
    );

    expect(screen.getByText(/^5$/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Input'));
    fireEvent.change(screen.getByLabelText('Standard input'), { target: { value: '4 5' } });

    expect(onStdinChange).toHaveBeenCalledWith('4 5');
  });

  it('starts on the input before anything has run', () => {
    render(<CodeConsole runs={[]} stdin="" onStdinChange={() => {}} height={220} fontSize={14} />);

    expect(screen.getByLabelText('Standard input')).toBeTruthy();
  });

  it('hides the output after Clear until the next run', () => {
    const { rerender } = render(
      <CodeConsole
        runs={[finished]}
        stdin=""
        onStdinChange={() => {}}
        height={220}
        fontSize={14}
      />,
    );

    fireEvent.click(screen.getByLabelText('Clear output'));
    expect(screen.queryByText(/^5$/)).toBeNull();
    expect(screen.getByText(/Output from Run appears here/)).toBeTruthy();

    rerender(
      <CodeConsole
        runs={[finished, { ...finished, runId: 'run-2', stdout: '9\n' }]}
        stdin=""
        onStdinChange={() => {}}
        height={220}
        fontSize={14}
      />,
    );
    expect(screen.getByText(/^9$/)).toBeTruthy();
  });
});
