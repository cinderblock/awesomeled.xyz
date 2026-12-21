import { afterAll, describe, expect, test } from 'bun:test';
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { pathToFileURL } from 'url';
import { ensureFullHistory } from '../../app/lib/data';

// "Reviewed" dates are read from the whole git history. In a shallow clone
// every file looks added by the head commit, so the build has to deepen the
// clone itself, and stop when it cannot.

/** A stand-in for git that answers `--is-shallow-repository` from a script */
function fakeGit(shallowAnswers: string[], fetch: () => void = () => {}) {
  const calls: string[] = [];
  const git = (args: string[]) => {
    calls.push(args.join(' '));
    if (args[0] === 'rev-parse') return `${shallowAnswers.shift()}\n`;
    if (args[0] === 'fetch') fetch();
    return '';
  };
  return { git, calls };
}

describe('ensureFullHistory', () => {
  test('a full clone is left alone', () => {
    const { git, calls } = fakeGit(['false']);
    ensureFullHistory('.', git);
    expect(calls).toEqual(['rev-parse --is-shallow-repository']);
  });

  test('a shallow clone is deepened', () => {
    const { git, calls } = fakeGit(['true', 'false']);
    ensureFullHistory('.', git);
    expect(calls).toEqual([
      'rev-parse --is-shallow-repository',
      'fetch --unshallow',
      'rev-parse --is-shallow-repository',
    ]);
  });

  test('a clone that stays shallow fails, and says why', () => {
    const { git } = fakeGit(['true', 'true']);
    expect(() => ensureFullHistory('.', git)).toThrow(/full git history.*shallow/);
  });

  test('a failed fetch fails too, and keeps git’s error as the cause', () => {
    const offline = new Error('fatal: unable to access the remote');
    const { git } = fakeGit(['true', 'true'], () => {
      throw offline;
    });
    let thrown: unknown;
    try {
      ensureFullHistory('.', git);
    } catch (e) {
      thrown = e;
    }
    expect(thrown instanceof Error).toBe(true);
    expect((thrown as Error).message).toMatch(/git fetch --unshallow/);
    expect((thrown as Error).cause).toBe(offline);
  });
});

// The same, with the real git: a two-commit repository cloned at depth 1
describe('ensureFullHistory on a real shallow clone', () => {
  const dir = mkdtempSync(join(tmpdir(), 'full-history-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  const commit = (cwd: string, message: string) =>
    git(
      cwd,
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.invalid',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-m',
      message
    );

  test('deepens it to the whole history', () => {
    const origin = join(dir, 'origin');
    const clone = join(dir, 'clone');
    git(dir, 'init', '--quiet', origin);
    writeFileSync(join(origin, 'a.yaml'), 'name: A\n');
    git(origin, 'add', 'a.yaml');
    commit(origin, 'first');
    writeFileSync(join(origin, 'b.yaml'), 'name: B\n');
    git(origin, 'add', 'b.yaml');
    commit(origin, 'second');

    // A file:// URL: git ignores --depth for a plain local path
    git(dir, 'clone', '--quiet', '--depth', '1', pathToFileURL(origin).href, clone);
    expect(git(clone, 'rev-parse', '--is-shallow-repository')).toBe('true');
    expect(git(clone, 'rev-list', '--count', 'HEAD')).toBe('1');

    ensureFullHistory(clone);

    expect(git(clone, 'rev-parse', '--is-shallow-repository')).toBe('false');
    expect(git(clone, 'rev-list', '--count', 'HEAD')).toBe('2');
    // Real git processes: a busy CI runner can take longer than the default 5 s
  }, 30_000);
});
