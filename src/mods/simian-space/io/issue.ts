import { checking, exec } from 'herdr';
import { CHECKS_READ, parseIssue } from '../model/factory/issue.ts';
import type { ExecFn } from './github.ts';

const QUERY = `query($owner:String!,$repo:String!,$number:Int!){
 repository(owner:$owner,name:$repo){
  issue(number:$number){
   title state body labels(first:30){nodes{name}}
   comments(last:3){nodes{author{login} createdAt body}}
   closedByPullRequestsReferences(first:3){nodes{
    number title state commits(last:1){nodes{commit{statusCheckRollup{
     state contexts(first:${CHECKS_READ}){nodes{... on CheckRun{name status conclusion} ... on StatusContext{context state}}}
    }}}}
   }}
  }
 }
}`;

/** This response belongs only to the current inspector. Never add it to a board snapshot. */
export async function readIssue(
  repository: string,
  number: number,
  machine: string | null,
  run: ExecFn = exec,
) {
  if (
    checking() ||
    !Number.isSafeInteger(number) ||
    number <= 0 ||
    repository.length > 160 ||
    !/^[a-z0-9-]+\/[a-z0-9._-]+$/i.test(repository)
  )
    throw new Error('Issue unavailable.');
  const [owner, repo] = repository.split('/');
  const result = await run(
    'gh',
    [
      'api',
      'graphql',
      '-f',
      `query=${QUERY}`,
      '-f',
      `owner=${owner}`,
      '-f',
      `repo=${repo}`,
      '-F',
      `number=${number}`,
    ],
    { on: machine, timeout: 20000 },
  );
  // GitHub can return the issue with an error for a restricted checks field.
  if (result.code !== 0 && !result.stdout.trim()) throw new Error('Issue unavailable.');
  return parseIssue(JSON.parse(result.stdout));
}
