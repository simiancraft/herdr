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

const GITHUB_HTTPS_PREFIX = /^https:\/\/github\.com\/(.*)$/i;
const GITHUB_LOGIN_PATTERN = /^[A-Za-z0-9-]+$/;
const POSITIVE_INT_PATTERN = /^[1-9]\d*$/;

function stripQueryAndFragment(pathWithSuffix: string): string {
  const queryIndex = pathWithSuffix.indexOf('?');
  const hashIndex = pathWithSuffix.indexOf('#');
  let end = pathWithSuffix.length;
  if (queryIndex !== -1 && queryIndex < end) end = queryIndex;
  if (hashIndex !== -1 && hashIndex < end) end = hashIndex;
  return pathWithSuffix.slice(0, end);
}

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
