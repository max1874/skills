#!/usr/bin/env node
// x-agent-review runner: has the other coding agents review one change at the same time, each in
// its own disposable clone and read-only, and exits once every one of them has answered.
import { spawn, execFileSync } from "node:child_process";
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

type Reviewer = "codex" | "claude" | "agy";
type Seat = { model?: string; effort?: string; session?: string };
type Run = { repo: string; source: string; base: string; heads: string[]; timeout: number; reviewers: Partial<Record<Reviewer, Seat>> };

const usage = `Usage:
  review.ts start   [options] <absolute-repo> [<rev> | <base>..<head> | <base>...<head>]
  review.ts recheck <run-directory> <notes-file> [<rev>]

start, round 1: with no revision it reviews the working tree's uncommitted changes, untracked files
included, against HEAD; a revision is one commit against its parent; a range is that range
(... from the merge base). recheck, round 2 and the last: the same reviewer sessions check the
fixes, given the author's notes on each finding, in the working tree as it is now or in <rev>.

Options for start:
  --task FILE          what the change is for and why (default: the range's commit messages;
                       required for uncommitted changes)
  --reviewers a,b      from codex, claude, agy (default: the two that are not the host)
  --model NAME=M       a reviewer's model, e.g. --model codex=gpt-6.2-sol (default: codex the
                       newest listed *-sol model in Codex's catalog, the others their own default)
  --effort NAME=E      a reviewer's effort (default: codex high, the others their own default)
  --timeout MINUTES    per reviewer and round (default 30)`;

const fail = (message: string): never => {
  console.error(`x-agent-review: ${message}`);
  process.exit(2);
};

const here = dirname(realpathSync(fileURLToPath(import.meta.url)));
const runsRoot = join(homedir(), ".local/share/x-agent-review/runs");
const agyRunner = join(here, "../../agy-worker/scripts/run_agy.sh");
const all: Reviewer[] = ["codex", "claude", "agy"];
const git = (cwd: string, args: string[], env = process.env) =>
  execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", env, maxBuffer: 1 << 28 }).trim();

for (const depth of ["X_AGENT_REVIEW_DEPTH", "CODEX_WORKER_DEPTH", "AGY_WORKER_DEPTH"])
  if ((process.env[depth] ?? "0") !== "0") fail(`a reviewer or worker does not start reviews (${depth}=${process.env[depth]})`);

// The working tree's content as a tree, written through a copy of the user's index (which keeps what
// is staged, ignored files added with -f included) so their index and files stay untouched.
function worktree(repo: string, scratch: string): string {
  const env = { ...process.env, GIT_INDEX_FILE: join(scratch, "snapshot.index") };
  copyFileSync(git(repo, ["rev-parse", "--path-format=absolute", "--git-path", "index"]), env.GIT_INDEX_FILE);
  git(repo, ["add", "-A"], env);
  const tree = git(repo, ["write-tree"], env);
  rmSync(env.GIT_INDEX_FILE, { force: true });
  return tree;
}

// The working tree as a commit on HEAD; HEAD itself when nothing is uncommitted.
function snapshot(repo: string, scratch: string): string {
  const [tree, head] = [worktree(repo, scratch), git(repo, ["rev-parse", "HEAD"])];
  return tree === git(repo, ["rev-parse", "HEAD^{tree}"]) ? head : git(repo, ["commit-tree", tree, "-p", head, "-m", "Uncommitted changes under review"]);
}

// One pass, so a placeholder or a `$&` inside the task or the diff stays as written.
const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{\{(\w+)\}\}/g, (match, key) => values[key] ?? match);

// What a reviewer may have written outside its clone shows up here: the user's repository, HEAD and
// working-tree content, before and after.
const repoState = (repo: string, scratch: string) => git(repo, ["rev-parse", "HEAD"]) + " " + worktree(repo, scratch);

function diffText(repo: string, from: string, to: string): string {
  const stat = git(repo, ["diff", "--stat", from, to]);
  const patch = git(repo, ["diff", from, to]);
  return patch.length > 300_000
    ? `${stat}\n\n(The patch is too long to include; read it with \`git diff ${from} HEAD\`.)`
    : `${stat}\n\n\`\`\`diff\n${patch}\n\`\`\``;
}

function codexDefaultModel(): string | undefined {
  try {
    const catalog = join(process.env.CODEX_HOME ?? join(homedir(), ".codex"), "models_cache.json");
    const rank = (m: { priority?: number }) => m.priority ?? 2 ** 30;
    return JSON.parse(readFileSync(catalog, "utf8")).models
      .filter((m: { slug?: string; visibility?: string }) => m.slug?.endsWith("-sol") && m.visibility === "list")
      .sort((a: { priority?: number }, b: { priority?: number }) => rank(a) - rank(b))[0]?.slug;
  } catch {
    return undefined;
  }
}

// The nearest agent among this process's ancestors. Environment markers cannot tell: a Codex started
// from a Claude Code terminal inherits CLAUDECODE beside its own CODEX_THREAD_ID.
function findHost(): Reviewer | undefined {
  try {
    for (let pid = process.ppid; pid > 1;) {
      const [parent, ...command] = execFileSync("ps", ["-o", "ppid=,comm=", "-p", String(pid)], { encoding: "utf8" }).trim().split(/\s+/);
      const name = basename(command.join(" "));
      if (name === "claude" || name === "codex") return name;
      pid = Number(parent);
    }
  } catch {}
}

// Reviewers run on their own sign-ins: no session markers of the host, no metered API keys, and
// every delegation runner refuses inside them.
function childEnv(reviewer: Reviewer): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env))
    if (!/^(CLAUDECODE|CLAUDE_(?!CONFIG_DIR$).*|CODEX_THREAD_ID|CODEX_TOOL_CALL_ID|ANTHROPIC_API_KEY|OPENAI_API_KEY|CODEX_API_KEY)$/.test(key)) env[key] = value;
  env.X_AGENT_REVIEW_DEPTH = "1";
  env.CODEX_WORKER_DEPTH = "1";
  if (reviewer !== "agy") env.AGY_WORKER_DEPTH = "1"; // run_agy.sh sets it for agy itself
  return env;
}

// Each reviewer runs in its own process group, so stopping it also stops what it started (agy
// under run_agy.sh); whatever of the group is left 5 s after SIGTERM gets SIGKILL.
const groups = new Set<number>();
function stopGroup(pid: number) {
  const signal = (name: NodeJS.Signals) => { try { process.kill(-pid, name); } catch {} };
  signal("SIGTERM");
  return new Promise<void>(done => setTimeout(() => { signal("SIGKILL"); done(); }, 5_000));
}

function exec(cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, input: string | null, out: string, err: string, minutes: number) {
  return new Promise<{ code: number | null; timedOut: boolean }>(done => {
    const [stdout, stderr] = [openSync(out, "w"), openSync(err, "w")];
    const child = spawn(cmd, args, { cwd, env, detached: true, stdio: [input === null ? "ignore" : "pipe", stdout, stderr] });
    if (child.pid) groups.add(child.pid);
    let timedOut = false, settled = false;
    const timer = setTimeout(() => { timedOut = true; stopGroup(child.pid!); }, minutes * 60_000);
    child.stdin?.on("error", () => {}); // a reviewer that exits before reading its prompt fails by its exit code
    child.stdin?.end(input);
    const finish = (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      groups.delete(child.pid!);
      closeSync(stdout);
      closeSync(stderr);
      done({ code, timedOut });
    };
    child.on("error", () => finish(127));
    child.on("close", finish);
  });
}

async function review(dir: string, run: Run, reviewer: Reviewer, round: number, head: string, template: string, values: Record<string, string>) {
  const seat = run.reviewers[reviewer]!;
  const at = join(dir, reviewer);
  const workspace = join(at, "workspace");
  const answer = join(at, `round-${round}.md`);
  const log = join(at, `round-${round}.log`);
  mkdirSync(at, { recursive: true });
  // Same path every round: Claude Code finds a session to resume by its working directory.
  rmSync(workspace, { recursive: true, force: true });
  git(dir, ["clone", "--quiet", "--shared", "--no-checkout", run.source, workspace]);
  git(workspace, ["remote", "remove", "origin"]);
  git(workspace, ["checkout", "--quiet", "--detach", head]);
  const task = join(at, `round-${round}-prompt.md`);
  const text = fill(template, { ...values, workspace });
  writeFileSync(task, text);
  const started = Date.now();
  let result: { code: number | null; timedOut: boolean };
  let changed: boolean;
  try {
    result = await ask(reviewer, seat, at, round, workspace, task, text, answer, log, run.timeout);
  } finally {
    changed = git(workspace, ["status", "--porcelain"]) !== "" || git(workspace, ["rev-parse", "HEAD"]) !== head;
    rmSync(workspace, { recursive: true, force: true });
  }
  const ok = result.code === 0 && existsSync(answer) && readFileSync(answer, "utf8").trim() !== "";
  if (!ok && round === 1) delete seat.session; // round 2 goes back only to a reviewer that gave a list
  const label = [seat.model, seat.effort].filter(Boolean).join("/") || "own defaults";
  const status = ok ? "ok" : result.timedOut ? "timed out" : `failed (exit ${result.code})`;
  console.log(`${reviewer.padEnd(6)} ${status}  ${label}  ${Math.round((Date.now() - started) / 1000)}s` +
    `${changed ? "  CHANGED FILES IN ITS COPY" : ""}\n       answer: ${ok ? answer : "none"}  log: ${log}`);
  return ok;
}

// One round for one reviewer, each CLI with its own read-only means and its own session to resume.
async function ask(reviewer: Reviewer, seat: Seat, at: string, round: number, workspace: string, task: string, text: string, answer: string, log: string, minutes: number) {
  const env = childEnv(reviewer);
  let result: { code: number | null; timedOut: boolean };
  if (reviewer === "codex") {
    const events = join(at, `round-${round}-events.jsonl`);
    const common = ["--strict-config", "--ignore-user-config", ...(seat.model ? ["-m", seat.model] : []),
      "-c", `model_reasoning_effort="${seat.effort}"`, "--disable", "fast_mode", "--disable", "ultrafast_mode", "--json", "-o", answer];
    const args = seat.session
      ? ["exec", "resume", ...common, "-c", 'sandbox_mode="read-only"', seat.session, "-"]
      : ["exec", ...common, "-C", workspace, "-s", "read-only", "-"];
    result = await exec("codex", args, workspace, env, text, events, log, minutes);
    for (const line of readFileSync(events, "utf8").split("\n")) {
      try {
        const event = JSON.parse(line);
        if (event.type === "thread.started") seat.session ??= event.thread_id;
      } catch {}
    }
  } else if (reviewer === "claude") {
    const json = join(at, `round-${round}.json`);
    const args = ["-p", "--output-format", "json", "--tools", "Read,Grep,Glob,Bash", "--permission-mode", "dontAsk",
      ...(seat.model ? ["--model", seat.model] : []), ...(seat.effort ? ["--effort", seat.effort] : []),
      ...(seat.session ? ["--resume", seat.session] : [])];
    result = await exec("claude", args, workspace, env, text, json, log, minutes);
    try {
      const out = JSON.parse(readFileSync(json, "utf8"));
      seat.session ??= out.session_id;
      if (out.result) writeFileSync(answer, out.result);
      if (out.is_error) result.code ||= 1;
    } catch {
      result.code ||= 1;
    }
  } else {
    const agyRun = join(at, `round-${round}-agy`);
    const args = [seat.session ? "resume" : "start", ...(seat.model ? ["--model", seat.model] : []), ...(seat.effort ? ["--effort", seat.effort] : []),
      "--timeout", `${minutes}m`, workspace, ...(seat.session ? [seat.session] : []), task, agyRun];
    // agy's own --print-timeout ends the run; the extra minutes only cover a hung runner.
    result = await exec(agyRunner, args, workspace, env, null, join(at, `round-${round}-runner.txt`), log, minutes + 5);
    const last = join(agyRun, "last-message.md");
    if (existsSync(last) && readFileSync(last, "utf8").trim()) writeFileSync(answer, readFileSync(last));
    const conversation = join(agyRun, "conversation-id.txt");
    if (existsSync(conversation)) seat.session ??= readFileSync(conversation, "utf8").trim() || undefined;
  }
  return result;
}

async function main() {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode !== "start" && mode !== "recheck") {
    console.log(usage);
    process.exit(mode === "-h" || mode === "--help" ? 0 : 2);
  }

  let dir: string, run: Run, round: number, task: string, from: string, to: string;
  if (mode === "start") {
    const options: Record<string, string[]> = {};
    const positional: string[] = [];
    for (let i = 0; i < rest.length; i++) {
      if (!rest[i].startsWith("--")) positional.push(rest[i]);
      else if (rest[i + 1] === undefined) fail(`${rest[i]} needs a value`);
      else (options[rest[i].slice(2)] ??= []).push(rest[++i]);
    }
    for (const key of Object.keys(options))
      if (!["task", "reviewers", "model", "effort", "timeout"].includes(key)) fail(`unknown option --${key}`);
    const [repo, target] = positional;
    if (!repo?.startsWith("/") || !existsSync(repo) || positional.length > 2) fail("give an absolute repository path and at most one revision or range");

    const host = options.reviewers ? undefined : findHost() ?? fail("cannot tell whether Claude Code or Codex runs this; pass --reviewers");
    const names = options.reviewers?.at(-1)?.split(",") ?? all.filter(r => r !== host);
    if (!names.length || names.some(n => !all.includes(n as Reviewer)) || new Set(names).size !== names.length) fail(`--reviewers takes distinct names from ${all.join(", ")}`);
    if (names.includes("agy") && !existsSync(agyRunner)) fail(`agy reviews only through the agy-worker skill, not found at ${agyRunner}`);

    const timeout = Number(options.timeout?.at(-1) ?? 30);
    if (!(timeout > 0)) fail("--timeout takes minutes");
    const reviewers: Run["reviewers"] = {};
    for (const name of names as Reviewer[]) reviewers[name] = name === "codex" ? { model: codexDefaultModel(), effort: "high" } : {};
    for (const kind of ["model", "effort"] as const)
      for (const pair of options[kind] ?? []) {
        const [name, value] = pair.split("=");
        if (!reviewers[name as Reviewer] || !value) fail(`--${kind} takes NAME=VALUE for a chosen reviewer: ${pair}`);
        reviewers[name as Reviewer]![kind] = value;
      }

    const root = git(repo, ["rev-parse", "--show-toplevel"]);
    const source = git(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
    const now = new Date();
    const stamp = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
    mkdirSync(runsRoot, { recursive: true });
    dir = join(runsRoot, `${stamp}-${basename(dirname(source))}-${process.pid}`);
    mkdirSync(dir);

    let base: string, head: string;
    if (!target) {
      base = git(root, ["rev-parse", "HEAD"]);
      head = snapshot(root, dir);
      if (head === base) fail("no uncommitted changes to review; give a revision or a range");
    } else if (target.includes("..")) {
      const [a, b] = target.split(/\.{2,3}/);
      head = git(root, ["rev-parse", "--verify", `${b || "HEAD"}^{commit}`]);
      base = target.includes("...") ? git(root, ["merge-base", a, head]) : git(root, ["rev-parse", "--verify", `${a}^{commit}`]);
    } else {
      head = git(root, ["rev-parse", "--verify", `${target}^{commit}`]);
      base = git(root, ["rev-parse", "--verify", `${head}^`]);
    }
    task = options.task ? readFileSync(options.task.at(-1)!, "utf8") : target ? git(root, ["log", "--format=%B", `${base}..${head}`]) : "";
    if (!task.trim()) fail("say what the change is for with --task FILE");
    run = { repo: root, source, base, heads: [], timeout, reviewers };
    round = 1;
    from = base;
    to = head;
  } else {
    const [runDir, notes, target] = rest;
    if (!runDir || !notes || rest.length > 3) fail("recheck takes <run-directory> <notes-file> [<rev>]");
    dir = realpathSync(runDir);
    run = JSON.parse(readFileSync(join(dir, "run.json"), "utf8"));
    if (run.heads.length >= 2) fail("a review has at most two rounds; this one has had both");
    task = readFileSync(notes, "utf8");
    from = run.heads[0];
    to = target ? git(run.repo, ["rev-parse", "--verify", `${target}^{commit}`]) : snapshot(run.repo, dir);
    if (git(run.repo, ["rev-parse", `${to}^{tree}`]) === git(run.repo, ["rev-parse", `${from}^{tree}`])) fail("nothing changed since round 1");
    round = 2;
  }
  // Round 2 goes back only to the sessions round 1 opened.
  const names = (Object.keys(run.reviewers) as Reviewer[]).filter(name => round === 1 || run.reviewers[name]!.session);
  if (!names.length) fail("no reviewer has a session from round 1 to continue");

  const template = readFileSync(join(here, `round-${round}.md`), "utf8");
  const values = { base: run.base, task: task.trim(), diff: diffText(run.repo, from, to) };
  const stop = async (signal: NodeJS.Signals) => {
    await Promise.all([...groups].map(stopGroup));
    for (const name of names) rmSync(join(dir, name, "workspace"), { recursive: true, force: true });
    process.exit(signal === "SIGINT" ? 130 : 143);
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);

  const before = repoState(run.repo, dir);
  console.log(`run: ${dir}\nround ${round}: ${run.base.slice(0, 9)}..${to.slice(0, 9)} in ${run.repo}`);
  const results = await Promise.all(names.map(name =>
    review(dir, run, name, round, to, template, values).catch(error => {
      console.log(`${name.padEnd(6)} failed: ${error.message}`);
      return false;
    })));
  if (repoState(run.repo, dir) !== before)
    console.log(`REPOSITORY CHANGED DURING THE REVIEW: ${run.repo} (by you or another session, or by a reviewer)`);
  // A round counts once a reviewer answered it; one where none did can be run again.
  if (results.some(Boolean)) {
    run.heads.push(to);
    writeFileSync(join(dir, "run.json"), JSON.stringify(run, null, 2) + "\n");
  }
  process.exit(results.every(Boolean) ? 0 : 1);
}

main().catch(error => fail(error.message));
