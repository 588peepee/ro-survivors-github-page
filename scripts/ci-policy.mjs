import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

// Keep this with the shared project, so downstream forks need no configuration.
export const UPSTREAM_REPOSITORY = "Unknown-ai-game/ro-survivors-github-page";

export function verifyDeploymentCommit({ expectedSha, actualSha, eventName }) {
  if (!expectedSha) return;
  if (eventName !== "workflow_dispatch" || !/^[0-9a-f]{40}$/.test(expectedSha) || expectedSha !== actualSha) {
    throw new Error("Auto Sync requested a different commit; stop this deployment and retry synchronization.");
  }
}

export function ciPolicy({ repository, eventName, ref, defaultBranch = "main" }) {
  const upstream = repository.toLowerCase() === UPSTREAM_REPOSITORY.toLowerCase();
  const defaultRef = ref === `refs/heads/${defaultBranch}`;
  const eligible = eventName === "pull_request" || eventName === "workflow_dispatch"
    || (eventName === "push" && defaultRef);
  return {
    fullTests: eligible && upstream,
    deploy: eligible && defaultRef && eventName !== "pull_request",
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  verifyDeploymentCommit({
    expectedSha: process.env.RO_DEPLOY_EXPECTED_SHA,
    actualSha: process.env.GITHUB_SHA,
    eventName: process.env.RO_CI_EVENT_NAME,
  });
  const policy = ciPolicy({
    repository: process.env.RO_CI_REPOSITORY ?? "",
    eventName: process.env.RO_CI_EVENT_NAME ?? "",
    ref: process.env.RO_CI_REF ?? "",
    defaultBranch: process.env.RO_CI_DEFAULT_BRANCH ?? "main",
  });
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT,
      `full_tests=${policy.fullTests}\ndeploy=${policy.deploy}\n`);
  }
  console.log(`CI plan: ${policy.fullTests ? "full tests" : "lightweight checks"}; deployment ${policy.deploy ? "enabled" : "disabled"}.`);
}
