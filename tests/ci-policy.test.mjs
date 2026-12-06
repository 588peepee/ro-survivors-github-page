import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {ciPolicy,UPSTREAM_REPOSITORY,verifyDeploymentCommit} from "../scripts/ci-policy.mjs";

test("Auto Sync deployment accepts only the exact verified commit",()=>{
  const expectedSha = "a".repeat(40);
  assert.doesNotThrow(()=>verifyDeploymentCommit({expectedSha,actualSha:expectedSha,eventName:"workflow_dispatch"}));
  assert.doesNotThrow(()=>verifyDeploymentCommit({eventName:"push"}));
  for(const input of [
    {expectedSha,actualSha:"b".repeat(40),eventName:"workflow_dispatch"},
    {expectedSha:"main",actualSha:"main",eventName:"workflow_dispatch"},
    {expectedSha,actualSha:expectedSha,eventName:"push"},
  ]) assert.throws(()=>verifyDeploymentCommit(input),/different commit/);
});

test("the CI runner rejects a raced deployment before writing permission to publish",()=>{
  const directory=mkdtempSync(join(tmpdir(),"ro-ci-commit-"));
  try{
    const output=join(directory,"outputs");
    const result=spawnSync(process.execPath,[fileURLToPath(new URL("../scripts/ci-policy.mjs",import.meta.url))],{
      encoding:"utf8",env:{...process.env,GITHUB_OUTPUT:output,RO_DEPLOY_EXPECTED_SHA:"a".repeat(40),GITHUB_SHA:"b".repeat(40),RO_CI_EVENT_NAME:"workflow_dispatch"},
    });
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/different commit/);
    assert.throws(()=>readFileSync(output));
  }finally{rmSync(directory,{recursive:true,force:true});}
});

test("upstream PRs receive full tests without a deployment, including PR merge refs",()=>{
  assert.deepEqual(ciPolicy({repository:UPSTREAM_REPOSITORY,eventName:"pull_request",ref:"refs/pull/12/merge"}),{fullTests:true,deploy:false});
});

test("upstream main updates run the full suite before publishing",()=>{
  for(const eventName of ["push","workflow_dispatch"]){
    assert.deepEqual(ciPolicy({repository:UPSTREAM_REPOSITORY,eventName,ref:"refs/heads/main"}),{fullTests:true,deploy:true});
  }
});

test("downstream Sync fork updates stay lightweight and remain deployable",()=>{
  for(const repository of ["irons163/ro-survivors-github-page","another-owner/custom-name"]){
    assert.deepEqual(ciPolicy({repository,eventName:"push",ref:"refs/heads/main"}),{fullTests:false,deploy:true});
  }
});

test("downstream PRs never publish, and a manual Pages run keeps its deployment behavior",()=>{
  const repository="a/fork";
  assert.deepEqual(ciPolicy({repository,eventName:"pull_request",ref:"refs/pull/2/merge"}),{fullTests:false,deploy:false});
  assert.deepEqual(ciPolicy({repository,eventName:"workflow_dispatch",ref:"refs/heads/main"}),{fullTests:false,deploy:true});
});

test("branch identity is portable and upstream matching is case-insensitive but exact",()=>{
  assert.deepEqual(ciPolicy({repository:UPSTREAM_REPOSITORY.toUpperCase(),eventName:"push",ref:"refs/heads/release",defaultBranch:"release"}),{fullTests:true,deploy:true});
  assert.deepEqual(ciPolicy({repository:UPSTREAM_REPOSITORY+"-copy",eventName:"push",ref:"refs/heads/main"}),{fullTests:false,deploy:true});
  assert.deepEqual(ciPolicy({repository:UPSTREAM_REPOSITORY,eventName:"push",ref:"refs/heads/feature"}),{fullTests:false,deploy:false});
  assert.deepEqual(ciPolicy({repository:UPSTREAM_REPOSITORY,eventName:"workflow_dispatch",ref:"refs/heads/feature"}),{fullTests:true,deploy:false});
});

test("the runner writes lowercase boolean outputs consumed by the workflow",()=>{
  const directory=mkdtempSync(join(tmpdir(),"ro-ci-policy-"));
  try{
    const output=join(directory,"outputs");
    const result=spawnSync(process.execPath,[fileURLToPath(new URL("../scripts/ci-policy.mjs",import.meta.url))],{
      encoding:"utf8",env:{...process.env,GITHUB_OUTPUT:output,RO_CI_REPOSITORY:"irons163/ro-survivors-github-page",RO_CI_EVENT_NAME:"push",RO_CI_REF:"refs/heads/main",RO_CI_DEFAULT_BRANCH:"main"},
    });
    assert.equal(result.status,0,result.stderr);
    assert.equal(readFileSync(output,"utf8"),"full_tests=false\ndeploy=true\n");
  }finally{rmSync(directory,{recursive:true,force:true});}
});
