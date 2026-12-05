import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const workflowPath = path.resolve('.github/workflows/bump-version.yml');
const SCRIPT_MARKER = 'script: |';

/**
 * Reads the `github-script` block out of the release workflow, which is the only place the bump
 * level is decided. The block is indented YAML content, so it is de-indented rather than parsed:
 * a YAML parser would need a dependency, and this test must fail loudly (not silently pass) when
 * the step is renamed or the block moves.
 * @returns {{ script: string, indent: number }} The de-indented script and its YAML indentation.
 */
function readScript() {
    const text = readFileSync(workflowPath, 'utf8');
    const lines = text.split('\n');
    const start = lines.findIndex((line) => line.trim() === SCRIPT_MARKER);
    assert.notEqual(start, -1, `no '${SCRIPT_MARKER}' block found in ${workflowPath}`);

    const indent = lines[start].indexOf('script');
    const body = [];
    for (const line of lines.slice(start + 1)) {
        if (line.trim() === '') {
            body.push('');
            continue;
        }
        if (line.length - line.trimStart().length <= indent) {
            break;
        }
        body.push(line.slice(indent + 2));
    }

    const script = body.join('\n');
    assert.ok(script.includes('setOutput'), 'the extracted block is not the bump classifier');
    return { script, indent };
}

/**
 * Runs the extracted classifier with stubbed Actions globals.
 * @param {object} input Simulated event payload.
 * @param {object|null} input.pr The `pull_request` payload, or null for a manual run.
 * @param {string[]} input.commits Commit messages the pull request reports.
 * @returns {Promise<Record<string, string>>} The step outputs (`bump`, `skip`).
 */
async function classify({ pr, commits }) {
    const { script } = readScript();
    const outputs = {};
    const core = {
        setOutput: (key, value) => {
            outputs[key] = value;
        },
        info: () => {},
    };
    const context = {
        payload: pr ? { pull_request: pr } : {},
        repo: { owner: 'owner', repo: 'repo' },
    };
    const github = {
        paginate: async () => commits.map((message) => ({ commit: { message } })),
        rest: { pulls: { listCommits: {} } },
    };

    const run = new Function('context', 'github', 'core', `return (async () => {${script}})()`);
    await run(context, github, core);
    return outputs;
}

describe('release bump classification', () => {
    it('reads the feature commits listed in a merge body', async () => {
        // A merge into the public tree is titled `chore(publish): …`; the features are body bullets
        // that start with a short SHA. Reading only the subject would release this as a patch.
        const outputs = await classify({
            pr: {
                number: 10,
                title: 'chore(publish): the Blink demo LED wiring diagram',
                body: [
                    'Private commits included:',
                    '',
                    '- 256512d7 feat(demo): add the LED wiring diagram to the Blink demo (#84)',
                    '- bfca2e9 fix(docs): keep the private vocabulary out of the guide (#80)',
                ].join('\n'),
            },
            commits: [],
        });

        assert.equal(outputs.bump, 'minor');
        assert.equal(outputs.skip, 'false');
    });

    it('keeps a publication without feature work a patch', async () => {
        const outputs = await classify({
            pr: {
                number: 11,
                title: 'chore(publish): a docs fix',
                body: '- 713827f9 fix(docs): a thing',
            },
            commits: [],
        });

        assert.equal(outputs.bump, 'patch');
    });

    it('falls back to a patch on a manual run', async () => {
        const outputs = await classify({ pr: null, commits: [] });

        assert.equal(outputs.bump, 'patch');
        assert.equal(outputs.skip, 'false');
    });

    it('honours an explicit level token', async () => {
        const outputs = await classify({
            pr: { number: 12, title: 'chore(publish): reshuffle', body: 'Please bump #minor' },
            commits: [],
        });

        assert.equal(outputs.bump, 'minor');
    });

    it('releases nothing when the merge says #none', async () => {
        const outputs = await classify({
            pr: { number: 13, title: 'chore(publish): notes only', body: 'Nothing to ship #none' },
            commits: [],
        });

        assert.equal(outputs.skip, 'true');
        assert.equal(outputs.bump, undefined);
    });

    it('treats a breaking change as a major bump', async () => {
        const declared = await classify({
            pr: {
                number: 14,
                title: 'chore(publish): a change',
                body: 'BREAKING CHANGE: the pin field moved',
            },
            commits: [],
        });
        const bang = await classify({
            pr: { number: 15, title: 'chore(publish): a change', body: '' },
            commits: ['feat(nodes)!: drop the old pin field'],
        });

        assert.equal(declared.bump, 'major');
        assert.equal(bang.bump, 'major');
    });
});
