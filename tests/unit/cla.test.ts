/**
 * The contributor agreement check, run against a small stand-in for GitHub's
 * API that keeps the signatures file, the comments, and the commit statuses.
 */

import { afterEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import {
  AGREEMENTS,
  agreementsFor,
  agreementVersion,
  checkPullRequest,
  GitHub,
  isSigning,
  pullRequestOf,
  SIGN_PHRASE,
  type Signature,
} from '../../scripts/cla';

const OWNER = { login: 'owner', id: 1, type: 'User' };
const ANN = { login: 'ann', id: 2, type: 'User' };
const BOB = { login: 'bob', id: 3, type: 'User' };
const BOT = { login: 'dependabot[bot]', id: 4, type: 'Bot' };
const VERSIONS = { data: '2026-01-02', code: '2026-01-01' };

type Person = typeof OWNER;
let server: ReturnType<typeof Bun.serve> | undefined;
afterEach(() => server?.stop(true));

function fakeGitHub(pull: { opener: Person; authors: (Person | null)[]; files: string[] }) {
  const state = {
    signatures: [] as Signature[],
    comments: [] as { id: number; body: string; user: Person }[],
    statuses: [] as { state: string; description: string }[],
    messages: [] as string[],
    /** How many writes to refuse, as if another commit got in first */
    conflicts: 0,
    version: 1,
  };
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      const path = pathname.replace('/repos/owner/repo', '');
      const body = request.method === 'GET' ? null : await request.json();
      switch (`${request.method} ${path}`) {
        case 'GET /pulls':
          expect(new URL(request.url).searchParams.get('head')).toBe('ann:fix/a&b');
          return Response.json([{ number: 7, head: { sha: 'abc' } }]);
        case 'GET /pulls/7':
          return Response.json({
            user: pull.opener,
            head: { sha: 'abc' },
            commits: pull.authors.length,
          });
        case 'GET /pulls/7/files':
          return Response.json(pull.files.map((filename) => ({ filename })));
        case 'GET /pulls/7/commits':
          return Response.json(
            pull.authors.map((author, i) => ({ sha: `${i}`.repeat(40), author }))
          );
        case 'GET /contents/.github/cla-signatures.json':
          return Response.json({
            sha: `v${state.version}`,
            content: Buffer.from(JSON.stringify(state.signatures)).toString('base64'),
          });
        case 'PUT /contents/.github/cla-signatures.json':
          if (state.conflicts > 0) {
            state.conflicts--;
            state.version++;
          }
          if (body.sha !== `v${state.version}` || state.conflicts > 0) {
            return new Response('conflict', { status: 409 });
          }
          state.signatures = JSON.parse(Buffer.from(body.content, 'base64').toString());
          state.messages.push(body.message);
          state.version++;
          return Response.json({});
        case 'GET /issues/7/comments':
          return Response.json(state.comments);
        case 'POST /issues/7/comments':
          state.comments.push({ id: 100, body: body.body, user: { ...BOT, login: 'ci[bot]' } });
          return Response.json({});
        case 'PATCH /issues/comments/100':
          state.comments.find((c) => c.id === 100)!.body = body.body;
          return Response.json({});
        case 'POST /statuses/abc':
          state.statuses.push(body);
          return Response.json({});
        default:
          return new Response(`unexpected ${request.method} ${path}`, { status: 500 });
      }
    },
  });
  const github = new GitHub('token', 'owner/repo', `http://localhost:${server.port}`);
  const comment = (user: Person, body: string) => ({
    id: 5,
    body,
    html_url: 'https://github.example/7#5',
    created_at: '2026-01-03T00:00:00Z',
    user,
  });
  return {
    state,
    github,
    check: () => checkPullRequest(github, 7, VERSIONS),
    say: (user: Person, body: string) => checkPullRequest(github, 7, VERSIONS, comment(user, body)),
  };
}

describe('which agreement a change needs', () => {
  test('entries and their pictures are data, the rest is code', () => {
    expect(
      agreementsFor(['database/pixels/a.yaml', 'public/database-images/pixels/a.webp'])
    ).toEqual(['data']);
    expect(agreementsFor(['app/root.tsx'])).toEqual(['code']);
    expect(agreementsFor(['database/pixels/a.yaml', 'README.md'])).toEqual(['data', 'code']);
    expect(agreementsFor(['database/pixels/a.yaml', '.cSpell/words.txt'])).toEqual(['data']);
  });

  test('both agreements say which version they are', () => {
    for (const { file } of Object.values(AGREEMENTS)) {
      const text = readFileSync(file, 'utf-8');
      expect(agreementVersion(text)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(text).toContain(SIGN_PHRASE);
    }
  });
});

test('signing takes the whole sentence, and nothing but it', () => {
  expect(isSigning(SIGN_PHRASE)).toBe(true);
  expect(isSigning(`  \`${SIGN_PHRASE.toLowerCase()}.\`\r\n`)).toBe(true);
  expect(isSigning(`I don't think ${SIGN_PHRASE}`)).toBe(false);
  expect(isSigning('hereby sign the CLA')).toBe(false);
});

describe('a pull request', () => {
  test('from a newcomer waits, says why, and passes once they sign', async () => {
    const pr = fakeGitHub({ opener: ANN, authors: [ANN], files: ['database/pixels/a.yaml'] });
    expect(await pr.check()).toBe('pending');
    expect(await pr.check()).toBe('pending');
    expect(pr.state.comments).toHaveLength(1);
    expect(pr.state.comments[0]!.body).toContain('@ann');
    expect(pr.state.comments[0]!.body).toContain('CLA-DATABASE.md');
    expect(pr.state.comments[0]!.body).not.toContain('CLA-CODE.md');

    expect(await pr.say(ANN, SIGN_PHRASE)).toBe('success');
    expect(pr.state.signatures).toEqual([
      {
        login: 'ann',
        id: 2,
        agreement: 'data',
        version: '2026-01-02',
        signed: '2026-01-03T00:00:00Z',
        pull: 7,
        comment: 'https://github.example/7#5',
      },
    ]);
    // Cloudflare Pages skips a build only when the message starts with this
    expect(pr.state.messages[0]).toStartWith('[skip ci] ');
    expect(pr.state.comments).toHaveLength(1);
    expect(pr.state.comments[0]!.body).toContain('Thank you!');
    expect(pr.state.statuses.map((s) => s.state)).toEqual(['pending', 'pending', 'success']);
  });

  test('needs everyone who wrote part of it, and nobody else can sign for them', async () => {
    const pr = fakeGitHub({ opener: ANN, authors: [ANN, BOB], files: ['app/root.tsx'] });
    expect(await pr.say(ANN, SIGN_PHRASE)).toBe('pending');
    expect(pr.state.comments[0]!.body).toContain('@bob');
    expect(pr.state.comments[0]!.body).not.toContain('@ann');
    expect(await pr.say(OWNER, SIGN_PHRASE)).toBe('pending');
    expect(pr.state.signatures.map((s) => s.login)).toEqual(['ann']);
    expect(await pr.say(BOB, SIGN_PHRASE)).toBe('success');
  });

  test('with data and code asks for both, in one signature', async () => {
    const pr = fakeGitHub({
      opener: ANN,
      authors: [ANN],
      files: ['database/pixels/a.yaml', 'app/root.tsx'],
    });
    await pr.say(ANN, SIGN_PHRASE);
    expect(pr.state.signatures.map((s) => s.agreement)).toEqual(['data', 'code']);
  });

  test('from the owner or a bot needs no signature and gets no comment', async () => {
    const pr = fakeGitHub({ opener: BOT, authors: [BOT, OWNER], files: ['package.json'] });
    expect(await pr.check()).toBe('success');
    expect(pr.state.comments).toEqual([]);
    expect(pr.state.statuses[0]!.description).toBe('No signature needed');
  });

  test('a signature of an older version no longer counts', async () => {
    const pr = fakeGitHub({ opener: ANN, authors: [ANN], files: ['app/root.tsx'] });
    await pr.say(ANN, SIGN_PHRASE);
    pr.state.signatures[0]!.version = '2025-01-01';
    expect(await pr.check()).toBe('pending');
  });

  test('waits when GitHub does not know who wrote a commit', async () => {
    const pr = fakeGitHub({ opener: OWNER, authors: [OWNER, null], files: ['app/root.tsx'] });
    expect(await pr.check()).toBe('pending');
    expect(pr.state.comments[0]!.body).toContain('`1111111`');
  });

  test('is found from its CI run, unless it has moved on', async () => {
    const { github } = fakeGitHub({ opener: ANN, authors: [ANN], files: [] });
    const run = { head_sha: 'abc', head_branch: 'fix/a&b', head_repository: { owner: ANN } };
    expect(await pullRequestOf(github, run)).toBe(7);
    expect(await pullRequestOf(github, { ...run, head_sha: 'old' })).toBeNull();
    expect(await pullRequestOf(github, { ...run, head_repository: null })).toBeNull();
  });

  test('a signature survives another commit landing at the same moment', async () => {
    const pr = fakeGitHub({ opener: ANN, authors: [ANN], files: ['app/root.tsx'] });
    pr.state.conflicts = 2;
    expect(await pr.say(ANN, SIGN_PHRASE)).toBe('success');
    expect(pr.state.signatures).toHaveLength(1);
  });
});
