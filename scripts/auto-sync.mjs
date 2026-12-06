import { appendFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { UPSTREAM_REPOSITORY } from "./ci-policy.mjs";

const SHA = /^[0-9a-f]{40}$/;
const PAGES_WORKFLOW = "pages.yml";
const eligibleEvent = event => ["push", "workflow_dispatch"].includes(event);
const sameRepository = (left, right) => left?.toLowerCase() === right?.toLowerCase();
const branchPath = branch => `heads/${encodeURIComponent(branch)}`;

export class GitHubApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// gh uses the job's short-lived GH_TOKEN, or the local user's existing sign-in.
// No token is fetched, printed, persisted or passed on the command line.
export function githubClient() {
  return {
    async request(method, path, body) {
      const args = ["api", path, "--method", method];
      if (body !== undefined) args.push("--input", "-");
      const result = spawnSync("gh", args, {
        input: body === undefined ? undefined : JSON.stringify(body),
        encoding: "utf8", timeout: 30_000, maxBuffer: 10 * 1024 * 1024,
      });
      let response;
      try { response = result.stdout?.trim() ? JSON.parse(result.stdout) : null; }
      catch { throw new Error("GitHub 回應不是有效的 JSON，已停止同步。"); }
      if (result.error) throw new Error(`無法呼叫 GitHub CLI：${result.error.message}`);
      if (result.status !== 0) {
        const status = Number(result.stderr?.match(/\(HTTP (\d+)\)/)?.[1] ?? 0);
        throw new GitHubApiError(status, response?.message ?? "GitHub API 請求失敗。");
      }
      return response;
    },
  };
}

async function* records(api, path, key) {
  const separator = path.includes("?") ? "&" : "?";
  for (let page = 1; page <= 10; page++) {
    const response = await api.request("GET", `${path}${separator}per_page=100&page=${page}`);
    const rows = key ? response[key] : response;
    if (!Array.isArray(rows)) throw new Error("GitHub 清單格式異常，已停止同步。");
    yield* rows;
    if (rows.length < 100) return;
  }
  throw new Error("GitHub 記錄超過查核上限，請先手動檢查同步與部署狀態。");
}

async function verifiedRelease(api, upstream) {
  const source = `repos/${UPSTREAM_REPOSITORY}`;
  const head = await api.request("GET", `${source}/git/ref/${branchPath(upstream.default_branch)}`);
  if (!SHA.test(head.object?.sha)) throw new Error("無法確認上游分支的提交。");
  const path = `${source}/actions/workflows/${PAGES_WORKFLOW}/runs?branch=${encodeURIComponent(upstream.default_branch)}&status=success`;
  for await (const run of records(api, path, "workflow_runs")) {
    if (!eligibleEvent(run.event) || run.head_branch !== upstream.default_branch
      || !sameRepository(run.head_repository?.full_name, UPSTREAM_REPOSITORY)
      || run.status !== "completed" || run.conclusion !== "success" || !SHA.test(run.head_sha)) continue;
    const jobs = [];
    for await (const job of records(api, `${source}/actions/runs/${run.id}/jobs?filter=latest`, "jobs")) jobs.push(job);
    const tested = jobs.some(job => job.name === "Validate" && job.conclusion === "success"
      && job.steps?.some(step => step.name === "Run upstream full test suite" && step.conclusion === "success"));
    const published = jobs.some(job => job.name === "deploy" && job.conclusion === "success");
    if (!tested || !published) continue;
    const ancestry = await api.request("GET", `${source}/compare/${run.head_sha}...${head.object.sha}`);
    if (!["ahead", "identical"].includes(ancestry.status)) continue;
    return { sha: run.head_sha, runUrl: run.html_url };
  }
  throw new Error("找不到目前上游分支中已通過完整測試且成功部署的版本，保留現有版本。");
}

async function deploymentState(api, repository, branch) {
  const base = `repos/${repository}`;
  const path = `${base}/actions/workflows/${PAGES_WORKFLOW}/runs?branch=${encodeURIComponent(branch)}`;
  // Query active states directly; years of completed runs must not block syncing.
  for (const status of ["in_progress", "queued", "waiting", "pending", "requested"]) {
    for await (const run of records(api, `${path}&status=${status}`, "workflow_runs")) {
      if (eligibleEvent(run.event) && run.head_branch === branch && run.status !== "completed") {
        return { pending: true, runUrl: run.html_url };
      }
    }
  }
  for await (const deployment of records(api, `${base}/deployments?environment=github-pages`)) {
    const statuses = await api.request("GET", `${base}/deployments/${deployment.id}/statuses?per_page=1`);
    // A historical success is insufficient: a later deployment may have replaced it.
    if (statuses[0]?.state === "success") return { sha: deployment.sha };
  }
  return {};
}

export async function autoSync({ api, repository, enabled = false, dryRun = false }) {
  if (!enabled) return { state: "disabled", message: "未設定 AUTO_SYNC_ENABLED=true，Auto Sync 保持關閉。" };
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository ?? "")) throw new Error("儲存庫名稱無效。");
  if (sameRepository(repository, UPSTREAM_REPOSITORY)) throw new Error("Auto Sync 不會修改上游儲存庫。");
  const base = `repos/${repository}`;
  const fork = await api.request("GET", base);
  if (!fork.fork || !sameRepository(fork.source?.full_name, UPSTREAM_REPOSITORY)) {
    throw new Error("此儲存庫不屬於原專案的 fork 網路，已停止同步。");
  }
  const upstream = await api.request("GET", `repos/${UPSTREAM_REPOSITORY}`);
  const release = await verifiedRelease(api, upstream);
  const refPath = `${base}/git/ref/${branchPath(fork.default_branch)}`;
  const current = await api.request("GET", refPath);
  const currentSha = current.object?.sha;
  if (!SHA.test(currentSha)) throw new Error("無法確認 fork 的目前提交。");
  const needsSync = currentSha !== release.sha;
  if (needsSync) {
    const comparison = await api.request("GET", `${base}/compare/${currentSha}...${release.sha}`);
    if (comparison.status !== "ahead") {
      const sourceHead = await api.request("GET", `repos/${UPSTREAM_REPOSITORY}/git/ref/${branchPath(upstream.default_branch)}`);
      const sourceComparison = await api.request("GET", `${base}/compare/${currentSha}...${sourceHead.object.sha}`);
      if (comparison.status === "behind" && ["ahead", "identical"].includes(sourceComparison.status)) {
        return { state: "waiting", ...release, message: "fork 已包含較新的上游提交；等待該版本完成驗證，不會倒退更新。" };
      }
      throw new Error("fork 有獨立提交或歷史已分岔，Auto Sync 已停止；請手動 Sync fork 並檢查自己的修改。");
    }
  }
  const deployment = await deploymentState(api, repository, fork.default_branch);
  // Wait for previous publications before moving the branch or dispatching another run.
  if (deployment.pending) return { state: "pending", ...release, message: "已有部署流程執行中，下一次檢查會再確認發布結果。" };
  const needsDeployment = deployment.sha !== release.sha;
  if (dryRun) return { state: "preview", ...release, needsSync, needsDeployment, message: "唯讀預覽完成，未修改分支或觸發部署。" };
  if (needsSync) {
    try {
      await api.request("PATCH", `${base}/git/refs/${branchPath(fork.default_branch)}`, { sha: release.sha, force: false });
    } catch (error) {
      if (/workflow/i.test(error.message)) throw new Error("上游更新涉及 workflow 權限，請先手動 Sync fork；不會要求額外 Token 或強制覆寫。");
      throw error;
    }
  }
  if (needsDeployment) {
    const latest = await api.request("GET", refPath);
    if (latest.object?.sha !== release.sha) throw new Error("同步期間分支又有更新，已停止部署，下一次會重新檢查。");
    // A failed dispatch/publication will be retried even when there are no new commits.
    await api.request("POST", `${base}/actions/workflows/${PAGES_WORKFLOW}/dispatches`, {
      ref: fork.default_branch, inputs: { expected_sha: release.sha },
    });
    return { state: "dispatched", ...release, message: "版本已同步並送出部署；實際發布結果請查看 Pages 工作流程。" };
  }
  return { state: "published", ...release, message: "fork 與 Pages 均已是已驗證版本。" };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await autoSync({
      api: githubClient(), repository: process.env.GITHUB_REPOSITORY,
      enabled: process.env.RO_AUTO_SYNC_ENABLED === "true", dryRun: process.argv.includes("--dry-run"),
    });
    console.log(JSON.stringify(result, null, 2));
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,
      `## Auto Sync\n\n${result.message}\n${result.sha ? `\n提交：\`${result.sha}\`\n\n上游驗證：${result.runUrl}\n` : ""}`);
  } catch (error) {
    console.error(`Auto Sync 停止：${error.message}`);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,
      `## Auto Sync 停止\n\n${error.message}\n`);
    process.exitCode = 1;
  }
}
