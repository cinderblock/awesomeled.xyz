#!/usr/bin/env bun
/**
 * The contributor agreement check on pull requests (.github/workflows/cla.yml).
 *
 * Works out which agreements a pull request needs from the files it touches,
 * and who has to have signed them: whoever opened it and whoever wrote its
 * commits, except the repository's owner and bots. People sign by posting
 * SIGN_PHRASE as a comment. The signature is committed to SIGNATURES_PATH on
 * the default branch, so the record is public and has a history.
 *
 * The answer is a commit status, "Contributor agreement", which waits (it
 * doesn't fail) until everyone has signed, and one comment that says what to do.
 *
 * It runs with write access on pull requests from strangers, so it must never
 * run or read anything from their branch: the workflow checks out the default
 * branch, and everything about the pull request comes from GitHub's API as data.
 */

import { readFileSync } from 'node:fs';

export const SIGN_PHRASE = 'I have read the CLA Document and I hereby sign the CLA';
export const SIGNATURES_PATH = '.github/cla-signatures.json';
export const STATUS_CONTEXT = 'Contributor agreement';
const COMMENT_MARKER = '<!-- contributor-agreement -->';

export const AGREEMENTS = {
  data: { file: 'CLA-DATABASE.md', name: 'data agreement' },
  code: { file: 'CLA-CODE.md', name: 'code agreement' },
} as const;
export type Agreement = keyof typeof AGREEMENTS;

export interface Signature {
  login: string;
  /** Logins can be renamed and taken over; this can't */
  id: number;
  agreement: Agreement;
  /** The "Version" line of the agreement that was signed */
  version: string;
  signed: string;
  pull: number;
  comment: string;
}

interface User {
  login: string;
  id: number;
  type: string;
}

interface Comment {
  id: number;
  body: string;
  html_url: string;
  created_at: string;
  user: User;
}

// ---- Rules -----------------------------------------------------------------

/** The agreements that cover these files. */
export function agreementsFor(paths: string[]): Agreement[] {
  const isData = (path: string) => /^(database|public\/database-images)\//.test(path);
  // A new term in an entry often needs a line here too; that is no code
  const isNeutral = (path: string) => path.startsWith('.cSpell/');
  const needed: Agreement[] = [];
  if (paths.some(isData)) needed.push('data');
  if (paths.some((path) => !isData(path) && !isNeutral(path))) needed.push('code');
  return needed.length > 0 ? needed : ['data'];
}

export function isSigning(comment: string): boolean {
  const plain = (text: string) =>
    text
      .replace(/[`*_>".]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  return plain(comment) === plain(SIGN_PHRASE);
}

export function agreementVersion(markdown: string): string {
  const version = /^Version: (\d{4}-\d{2}-\d{2})\s*$/m.exec(markdown)?.[1];
  if (!version) throw new Error('The agreement has no "Version: YYYY-MM-DD" line');
  return version;
}

/** Who still has to sign what: only the version in force counts. */
export function missingSignatures(
  people: User[],
  needed: Agreement[],
  versions: Record<Agreement, string>,
  signatures: Signature[]
): { user: User; agreements: Agreement[] }[] {
  return people
    .map((user) => ({
      user,
      agreements: needed.filter(
        (agreement) =>
          !signatures.some(
            (s) =>
              s.id === user.id && s.agreement === agreement && s.version === versions[agreement]
          )
      ),
    }))
    .filter(({ agreements }) => agreements.length > 0);
}

// ---- GitHub ----------------------------------------------------------------

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

export class GitHub {
  constructor(
    private readonly token: string,
    readonly repository: string,
    private readonly api: string
  ) {}

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${this.api}/repos/${this.repository}${path}`, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${this.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new HttpError(response.status, `${method} ${path}: ${response.status} ${text}`);
    }
    return JSON.parse(text) as T;
  }

  async list<T>(path: string): Promise<T[]> {
    const all: T[] = [];
    for (let page = 1; ; page++) {
      const items = await this.request<T[]>('GET', `${path}?per_page=100&page=${page}`);
      all.push(...items);
      if (items.length < 100) return all;
    }
  }
}

async function readSignatures(github: GitHub): Promise<{ sha: string; signatures: Signature[] }> {
  const file = await github.request<{ sha: string; content: string }>(
    'GET',
    `/contents/${SIGNATURES_PATH}`
  );
  return {
    sha: file.sha,
    signatures: JSON.parse(Buffer.from(file.content, 'base64').toString('utf-8')) as Signature[],
  };
}

/** Commits new signatures, starting over when someone else's commit got in first. */
async function recordSignatures(github: GitHub, added: Signature[]): Promise<void> {
  const [first] = added;
  if (!first) return;
  for (let attempt = 1; ; attempt++) {
    const { sha, signatures } = await readSignatures(github);
    try {
      await github.request('PUT', `/contents/${SIGNATURES_PATH}`, {
        // Nothing on the site changes, so Cloudflare Pages has nothing to build
        message: `[skip ci] chore: ${first.login} signed the contributor agreement (#${first.pull})`,
        content: Buffer.from(`${JSON.stringify([...signatures, ...added], null, 2)}\n`).toString(
          'base64'
        ),
        sha,
      });
      return;
    } catch (error) {
      if (!(error instanceof HttpError && error.status === 409) || attempt === 5) throw error;
    }
  }
}

// ---- The check -------------------------------------------------------------

function listNames(needed: Agreement[], github: GitHub): string {
  return needed
    .map((agreement) => {
      const { file, name } = AGREEMENTS[agreement];
      return `[${name}](https://github.com/${github.repository}/blob/HEAD/${file})`;
    })
    .join(' and the ');
}

export async function checkPullRequest(
  github: GitHub,
  number: number,
  versions: Record<Agreement, string>,
  comment?: Comment
): Promise<'success' | 'pending'> {
  const pull = await github.request<{ user: User; head: { sha: string }; commits: number }>(
    'GET',
    `/pulls/${number}`
  );
  const files = await github.list<{ filename: string; previous_filename?: string }>(
    `/pulls/${number}/files`
  );
  const commits = await github.list<{ sha: string; author: User | null }>(
    `/pulls/${number}/commits`
  );
  if (commits.length < pull.commits) {
    throw new Error(`GitHub lists only ${commits.length} of the ${pull.commits} commits`);
  }

  const owner = github.repository.split('/')[0]!.toLowerCase();
  const people = new Map<number, User>();
  for (const user of [pull.user, ...commits.map((commit) => commit.author)]) {
    // GitHub answers {} for a commit whose author it doesn't know
    if (!user?.login || user.type === 'Bot' || user.login.toLowerCase() === owner) continue;
    people.set(user.id, user);
  }
  const unknown = commits.filter((commit) => !commit.author?.login).map((c) => c.sha.slice(0, 7));

  const needed = agreementsFor(
    files.flatMap((f) => [f.filename, f.previous_filename ?? []].flat())
  );
  let { signatures } = await readSignatures(github);
  let missing = missingSignatures([...people.values()], needed, versions, signatures);

  if (comment && isSigning(comment.body)) {
    const signer = missing.find(({ user }) => user.id === comment.user.id);
    if (signer) {
      const added = signer.agreements.map((agreement) => ({
        login: comment.user.login,
        id: comment.user.id,
        agreement,
        version: versions[agreement],
        signed: comment.created_at,
        pull: number,
        comment: comment.html_url,
      }));
      await recordSignatures(github, added);
      signatures = [...signatures, ...added];
      missing = missingSignatures([...people.values()], needed, versions, signatures);
    }
  }

  const done = missing.length === 0 && unknown.length === 0;

  // One comment, kept up to date. None at all when there was never anything to ask.
  const comments = await github.list<Comment>(`/issues/${number}/comments`);
  const ours = comments.find((c) => c.user.type === 'Bot' && c.body.startsWith(COMMENT_MARKER));
  const lines = [COMMENT_MARKER];
  if (done) {
    lines.push('Everyone here has signed the contributor agreement. Thank you!');
  } else {
    lines.push('Thank you for contributing!');
    if (missing.length > 0) {
      const names = missing.map(({ user }) => `@${user.login}`).join(', ');
      const asked = needed.filter((a) => missing.some((m) => m.agreements.includes(a)));
      lines.push(
        `Before we can merge this, we need a signature from ${names}. Please read the ${listNames(asked, github)}, then post this exact comment to sign:`,
        `\`\`\`\n${SIGN_PHRASE}\n\`\`\``,
        'You only have to do this once per agreement.'
      );
    }
    if (unknown.length > 0) {
      lines.push(
        `GitHub can't tell who wrote ${unknown.map((sha) => `\`${sha}\``).join(', ')}. If it was you, [add the commit's email address to your GitHub account](https://docs.github.com/en/account-and-profile/how-tos/email-preferences/adding-an-email-address-to-your-github-account), then comment \`recheck\`.`
      );
    }
  }
  const body = lines.join('\n\n');
  if (ours && ours.body !== body) {
    await github.request('PATCH', `/issues/comments/${ours.id}`, { body });
  } else if (!ours && !done) {
    await github.request('POST', `/issues/${number}/comments`, { body });
  }

  const state = done ? 'success' : 'pending';
  await github.request('POST', `/statuses/${pull.head.sha}`, {
    state,
    context: STATUS_CONTEXT,
    description: !done
      ? 'Waiting for a signature: see the comment on the pull request'
      : people.size > 0
        ? 'Everyone has signed'
        : 'No signature needed',
  });
  return state;
}

/**
 * The open pull request a CI run was for. The run's own list of pull requests
 * is empty when the branch is in a fork, so look it up by branch.
 */
export async function pullRequestOf(
  github: GitHub,
  run: { head_sha: string; head_branch: string; head_repository: { owner: User } | null }
): Promise<number | null> {
  if (!run.head_repository) return null; // the fork is gone
  const head = encodeURIComponent(`${run.head_repository.owner.login}:${run.head_branch}`);
  const pulls = await github.request<{ number: number; head: { sha: string } }[]>(
    'GET',
    `/pulls?state=open&head=${head}`
  );
  return pulls.find((pull) => pull.head.sha === run.head_sha)?.number ?? null;
}

if (import.meta.main) {
  const env = (name: string) => {
    const value = process.env[name];
    if (!value) throw new Error(`${name} is not set`);
    return value;
  };
  const event = JSON.parse(readFileSync(env('GITHUB_EVENT_PATH'), 'utf-8')) as {
    workflow_run?: Parameters<typeof pullRequestOf>[1];
    issue?: { number: number };
    comment?: Comment;
  };
  const github = new GitHub(env('GITHUB_TOKEN'), env('GITHUB_REPOSITORY'), env('GITHUB_API_URL'));
  const number = event.workflow_run
    ? await pullRequestOf(github, event.workflow_run)
    : event.issue?.number;
  if (number === undefined) throw new Error('The event names no pull request');
  if (number === null) {
    console.log('Closed, or has a newer commit with a run of its own: nothing to check');
    process.exit(0);
  }

  const versionOf = (agreement: Agreement) =>
    agreementVersion(
      readFileSync(new URL(`../${AGREEMENTS[agreement].file}`, import.meta.url), 'utf-8')
    );
  const state = await checkPullRequest(
    github,
    number,
    { data: versionOf('data'), code: versionOf('code') },
    event.comment
  );
  console.log(`#${number}: ${state}`);
}
