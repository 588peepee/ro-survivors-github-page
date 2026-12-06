import test from "node:test";
import assert from "node:assert/strict";
import { autoSync, GitHubApiError } from "../scripts/auto-sync.mjs";
import { UPSTREAM_REPOSITORY } from "../scripts/ci-policy.mjs";

const OLD = "1".repeat(40), RELEASE = "2".repeat(40), LATEST = "3".repeat(40), CUSTOM = "4".repeat(40);
const REPOSITORY = "player/renamed-game";
const successfulRun = (sha = RELEASE, extra = {}) => ({
  id: 12, event: "push", head_branch: "main", head_sha: sha,
  head_repository: { full_name: UPSTREAM_REPOSITORY },
  status: "completed", conclusion: "success", html_url: "https://github.com/upstream/actions/runs/12", ...extra,
});

function fixture(options = {}) {
  let current = options.current ?? OLD;
  let refReads = 0;
  const requests = [];
  const forkBranch = options.branch ?? "main";
  const api = { requests, async request(method, path, body) {
    requests.push({ method, path, body });
    const url = new URL(`https://api.github.com/${path}`);
    const route = decodeURIComponent(url.pathname);
    const source = `/repos/${UPSTREAM_REPOSITORY}`, fork = `/repos/${REPOSITORY}`;
    if (method === "PATCH") {
      if (options.patchError) throw options.patchError;
      assert.equal(route, `${fork}/git/refs/heads/${forkBranch}`);
      assert.equal(body.force, false);
      current = body.sha;
      return { object: { sha: current } };
    }
    if (method === "POST") {
      assert.equal(route, `${fork}/actions/workflows/pages.yml/dispatches`);
      if (options.dispatchError) throw options.dispatchError;
      return null;
    }
    if (route === fork) return { fork: options.isFork ?? true, source: { full_name: options.source ?? UPSTREAM_REPOSITORY }, default_branch: forkBranch };
    if (route === source) return { default_branch: "main" };
    if (route === `${source}/git/ref/heads/main`) return { object: { sha: LATEST } };
    if (route === `${fork}/git/ref/heads/${forkBranch}`) {
      refReads++;
      return { object: { sha: refReads > 1 && options.race ? CUSTOM : current } };
    }
    if (route === `${source}/actions/workflows/pages.yml/runs`) {
      if (options.paginated && url.searchParams.get("page") === "1") {
        return { workflow_runs: Array.from({ length: 100 }, () => successfulRun(RELEASE, { event: "pull_request" })) };
      }
      return { workflow_runs: options.sourceRuns ?? [successfulRun()] };
    }
    if (route === `${source}/actions/runs/12/jobs`) return { jobs: options.jobs ?? [
      { name: "Validate", conclusion: "success", steps: [{ name: "Run upstream full test suite", conclusion: "success" }] },
      { name: "deploy", conclusion: "success" },
    ] };
    if (route.includes("/compare/")) {
      const [base, head] = route.split("/compare/")[1].split("...");
      if (options.badSourceHistory && route.startsWith(source)) return { status: "diverged" };
      const status = base === head ? "identical" : base === CUSTOM ? "diverged"
        : base === LATEST ? "behind" : "ahead";
      return { status };
    }
    if (route === `${fork}/actions/workflows/pages.yml/runs`) return { workflow_runs: options.pending ? [
      successfulRun(RELEASE, { head_branch: forkBranch, status: "in_progress", conclusion: null, event: options.pendingEvent ?? "workflow_dispatch" }),
    ] : [] };
    if (route === `${fork}/deployments`) return options.deployments ?? [{ id: 5, sha: options.published ?? OLD }];
    const status = route.match(/\/deployments\/(\d+)\/statuses$/);
    if (status) return [{ state: options.statuses?.[status[1]] ?? "success" }];
    throw new Error(`Unexpected request: ${method} ${path}`);
  } };
  return { api, run: (extra = {}) => autoSync({ api, repository: REPOSITORY, enabled: true, ...extra }),
    writes: () => requests.filter(request => request.method !== "GET") };
}

test("Auto Sync stays off without explicit opt-in, without making any API request", async () => {
  const context = fixture();
  assert.equal((await context.run({ enabled: false })).state, "disabled");
  assert.deepEqual(context.api.requests, []);
});

test("the upstream and unrelated repositories can never be synchronization targets", async () => {
  await assert.rejects(fixture().run({ repository: UPSTREAM_REPOSITORY }), /不會修改上游/);
  for (const options of [{ isFork: false }, { source: "someone/another-game" }]) {
    const context = fixture(options);
    await assert.rejects(context.run(), /fork 網路/);
    assert.deepEqual(context.writes(), []);
  }
});

test("sync pins the last tested and published SHA, not the untested upstream tip", async () => {
  const context = fixture();
  const result = await context.run();
  assert.equal(result.state, "dispatched");
  assert.deepEqual(context.writes().map(({ method, body }) => ({ method, body })), [
    { method: "PATCH", body: { sha: RELEASE, force: false } },
    { method: "POST", body: { ref: "main", inputs: { expected_sha: RELEASE } } },
  ]);
});

test("successful PR checks, skipped full tests and skipped deployments are not release evidence", async () => {
  for (const options of [
    { sourceRuns: [successfulRun(RELEASE, { event: "pull_request" })] },
    { sourceRuns: [successfulRun(RELEASE, { head_repository: { full_name: "someone/fork" } })] },
    { jobs: [{ name: "Validate", conclusion: "success", steps: [{ name: "Run upstream full test suite", conclusion: "skipped" }] }, { name: "deploy", conclusion: "success" }] },
    { jobs: [{ name: "Validate", conclusion: "success", steps: [{ name: "Run upstream full test suite", conclusion: "success" }] }, { name: "deploy", conclusion: "skipped" }] },
    { badSourceHistory: true },
  ]) {
    const context = fixture(options);
    await assert.rejects(context.run(), /找不到/);
    assert.deepEqual(context.writes(), []);
  }
});

test("source run pagination does not hide a valid release behind PR runs", async () => {
  const context = fixture({ paginated: true });
  assert.equal((await context.run()).sha, RELEASE);
  assert.ok(context.api.requests.some(request => request.path.includes("page=2")));
});

test("a fork with independent commits stops before any mutation", async () => {
  const context = fixture({ current: CUSTOM });
  await assert.rejects(context.run(), /獨立提交|歷史已分岔/);
  assert.deepEqual(context.writes(), []);
});

test("a newer upstream commit already in the fork is never rolled back", async () => {
  const context = fixture({ current: LATEST });
  assert.equal((await context.run()).state, "waiting");
  assert.deepEqual(context.writes(), []);
});

test("failed publication retries without requiring another upstream commit", async () => {
  const context = fixture({ current: RELEASE });
  assert.equal((await context.run()).state, "dispatched");
  assert.deepEqual(context.writes().map(request => request.method), ["POST"]);
});

test("already published releases are idempotent", async () => {
  const context = fixture({ current: RELEASE, published: RELEASE });
  assert.equal((await context.run()).state, "published");
  assert.deepEqual(context.writes(), []);
});

test("an inactive historical success does not hide a site currently on another SHA", async () => {
  const context = fixture({ current: RELEASE,
    deployments: [{ id: 9, sha: LATEST }, { id: 8, sha: RELEASE }, { id: 7, sha: OLD }],
    statuses: { 9: "failure", 8: "inactive", 7: "success" },
  });
  assert.equal((await context.run()).state, "dispatched");
});

test("active publications prevent branch updates and duplicate deployment requests", async () => {
  const context = fixture({ pending: true });
  assert.equal((await context.run()).state, "pending");
  assert.deepEqual(context.writes(), []);
});

test("PR checks do not count as a pending publication", async () => {
  const context = fixture({ pending: true, pendingEvent: "pull_request" });
  assert.equal((await context.run()).state, "dispatched");
});

test("workflow permission failures stop with a manual-sync instruction", async () => {
  const context = fixture({ patchError: new GitHubApiError(422, "refusing to update workflow without workflows permission") });
  await assert.rejects(context.run(), /請先手動 Sync fork/);
  assert.deepEqual(context.writes().map(request => request.method), ["PATCH"]);
});

test("branch protection failures do not fall back to forced updates", async () => {
  const context = fixture({ patchError: new GitHubApiError(403, "Protected branch") });
  await assert.rejects(context.run(), /Protected branch/);
  assert.deepEqual(context.writes().map(request => request.body), [{ sha: RELEASE, force: false }]);
});

test("a failed dispatch remains recoverable on the next scheduled run", async () => {
  const options = { dispatchError: new GitHubApiError(503, "Unavailable") };
  const context = fixture(options);
  await assert.rejects(context.run(), /Unavailable/);
  options.dispatchError = null;
  assert.equal((await context.run()).state, "dispatched");
  assert.deepEqual(context.writes().map(request => request.method), ["PATCH", "POST", "POST"]);
});

test("a concurrent branch update prevents publication of a different commit", async () => {
  const context = fixture({ race: true });
  await assert.rejects(context.run(), /分支又有更新/);
  assert.deepEqual(context.writes().map(request => request.method), ["PATCH"]);
});

test("repository renames and a different default branch remain supported", async () => {
  const context = fixture({ branch: "releases/game" });
  assert.equal((await context.run()).state, "dispatched");
  assert.equal(context.writes()[1].body.ref, "releases/game");
});

test("dry-run verifies the plan without updating a ref or dispatching a workflow", async () => {
  const context = fixture();
  const result = await context.run({ dryRun: true });
  assert.deepEqual({ state: result.state, needsSync: result.needsSync, needsDeployment: result.needsDeployment },
    { state: "preview", needsSync: true, needsDeployment: true });
  assert.deepEqual(context.writes(), []);
});
