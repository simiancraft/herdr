/**
 * Pure GitHub Projects v2 URL parser.
 * Accepts ONLY `https://github.com/orgs/<login>/projects/<n>` and
 * `https://github.com/users/<login>/projects/<n>` (with optional `/views/<v>`).
 */

export interface BoardTarget {
  ownerType: 'org' | 'user';
  owner: string;
  number: number;
  url: string;
}

export interface RepositoryTarget {
  readonly owner: string;
  readonly repo: string;
  /** Canonical `owner/repo` slug. */
  readonly repository: string;
  readonly url: string;
}

const GITHUB_HTTPS_PREFIX = /^https:\/\/github\.com\/(.*)$/i;
const GITHUB_SSH_PREFIX = /^(?:git@github\.com:|ssh:\/\/git@github\.com\/)(.*)$/i;
const GITHUB_LOGIN_PATTERN = /^[A-Za-z0-9-]+$/;
const GITHUB_REPO_PATTERN = /^[A-Za-z0-9._-]+$/;
const POSITIVE_INT_PATTERN = /^[1-9]\d*$/;

/**
 * Parses and normalizes a GitHub Projects v2 URL for an org or user board.
 * Returns null for non-GitHub hosts, non-HTTPS schemes, or malformed paths.
 */
export function parseBoardUrl(rawUrl: string): BoardTarget | null {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || /\s/.test(trimmed)) return null;

  const prefixMatch = GITHUB_HTTPS_PREFIX.exec(trimmed);
  if (prefixMatch === null) return null;

  const rest = prefixMatch[1];
  if (rest === undefined) return null;

  const pathWithoutSuffix = stripQueryAndFragment(rest);
  const path = pathWithoutSuffix.endsWith('/') ? pathWithoutSuffix.slice(0, -1) : pathWithoutSuffix;
  if (path.length === 0) return null;

  const segments = path.split('/');
  if (segments.length !== 4 && segments.length !== 6) return null;

  const scope = segments[0];
  const owner = segments[1];
  const projectsLiteral = segments[2];
  const numberSegment = segments[3];

  if (
    scope === undefined ||
    owner === undefined ||
    projectsLiteral === undefined ||
    numberSegment === undefined
  ) {
    return null;
  }

  let ownerType: 'org' | 'user';
  if (scope === 'orgs') {
    ownerType = 'org';
  } else if (scope === 'users') {
    ownerType = 'user';
  } else {
    return null;
  }

  if (projectsLiteral !== 'projects') return null;
  if (!GITHUB_LOGIN_PATTERN.test(owner)) return null;
  if (!POSITIVE_INT_PATTERN.test(numberSegment)) return null;

  if (segments.length === 6) {
    const viewsLiteral = segments[4];
    const viewNumber = segments[5];
    if (viewsLiteral !== 'views' || viewNumber === undefined) return null;
    if (!POSITIVE_INT_PATTERN.test(viewNumber)) return null;
  }

  const parsedNumber = Number.parseInt(numberSegment, 10);
  if (!Number.isSafeInteger(parsedNumber) || parsedNumber <= 0) return null;

  return {
    ownerType,
    owner,
    number: parsedNumber,
    url: `https://github.com/${scope}/${owner}/projects/${parsedNumber}`,
  };
}

/**
 * Parses `owner/repo`, a GitHub HTTPS repository URL, or a GitHub SSH remote URL
 * into a normalized `RepositoryTarget`. Rejects board URLs and malformed inputs.
 */
export function parseRepositoryAddress(raw: string): RepositoryTarget | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || /\s/.test(trimmed)) return null;
  if (parseBoardUrl(trimmed) !== null) return null;

  let path = trimmed;
  const httpsMatch = GITHUB_HTTPS_PREFIX.exec(trimmed);
  const sshMatch = httpsMatch === null ? GITHUB_SSH_PREFIX.exec(trimmed) : null;
  if (httpsMatch !== null) {
    path = stripQueryAndFragment(httpsMatch[1] ?? '');
  } else if (sshMatch !== null) {
    path = stripQueryAndFragment(sshMatch[1] ?? '');
  } else if (trimmed.includes('://') || trimmed.includes(':')) {
    return null;
  }

  const cleanPath = path.endsWith('/') ? path.slice(0, -1) : path;
  const segments = cleanPath.split('/');
  if (segments.length !== 2) return null;

  const owner = segments[0] ?? '';
  let repo = segments[1] ?? '';
  if (repo.endsWith('.git')) {
    repo = repo.slice(0, -4);
  }
  if (
    !(GITHUB_LOGIN_PATTERN.test(owner) && GITHUB_REPO_PATTERN.test(repo)) ||
    repo === '.' ||
    repo === '..'
  ) {
    return null;
  }

  return {
    owner,
    repo,
    repository: `${owner}/${repo}`,
    url: `https://github.com/${owner}/${repo}`,
  };
}

function stripQueryAndFragment(pathWithSuffix: string): string {
  const queryIndex = pathWithSuffix.indexOf('?');
  const hashIndex = pathWithSuffix.indexOf('#');
  let end = pathWithSuffix.length;
  if (queryIndex !== -1 && queryIndex < end) end = queryIndex;
  if (hashIndex !== -1 && hashIndex < end) end = hashIndex;
  return pathWithSuffix.slice(0, end);
}
