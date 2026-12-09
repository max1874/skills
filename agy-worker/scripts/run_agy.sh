#!/usr/bin/env bash
# The one entry point through which an agent runs the Antigravity CLI (agy). It allows only what
# Section 6 of the Antigravity Additional Terms permits: the unmodified agy binary, run headless
# (-p), as a subagent that does a whole task with its own tools, on the signed-in user's account.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage:
  run_agy.sh start  [--model M] [--effort E] [--mode MODE] [--timeout DUR] <absolute-workspace> <task-file> [run-directory]
  run_agy.sh resume [--model M] [--effort E] [--mode MODE] [--timeout DUR] <absolute-workspace> <conversation-id> <follow-up-file> [run-directory]
  run_agy.sh usage

Defaults:
  M, E     agy's own configured model and effort (nothing passed)
  MODE     agy's configured agent mode (auto by default); otherwise accept-edits or plan
  DUR      30m (agy --print-timeout; a cut-short run exits 3)
  RUN DIR  ~/.local/share/agy-worker/runs/<time>-<workspace-name>
EOF
}

fail() {
  printf 'agy-worker: %s\n' "$*" >&2
  exit 2
}

state=$HOME/.local/share/agy-worker

if [[ ${AGY_WORKER_DEPTH:-0} != 0 ]]; then
  fail "nested delegation is forbidden (AGY_WORKER_DEPTH=${AGY_WORKER_DEPTH})"
fi

# Terms 6(b): the harness must be the unmodified runtime. A wrapper script on PATH is not it.
agy_bin=$(command -v agy) || fail "agy is not on PATH; install the Antigravity CLI"
case "$(file -bL "$agy_bin")" in
  *script*|*text*) fail "$agy_bin is a script, not the agy binary; run the unmodified CLI" ;;
esac

# Terms 6(a): agy uses its own sign-in. An API key in the environment would switch it to a
# metered Gemini API session, so the runner never passes one through.
unset GEMINI_API_KEY GOOGLE_API_KEY GOOGLE_GENAI_API_KEY

quota() {
  "$agy_bin" usage --output-format json 2>/dev/null | jq -r '
    .command.data.groups[] | .name as $g | .buckets[] | "\($g) \(.window): \(.remaining_fraction * 100 | floor)% left"' \
    || echo "quota unavailable"
}

mode=${1:-}
case "$mode" in
  start|resume) shift ;;
  usage) quota; exit 0 ;;
  -h|--help) usage; exit 0 ;;
  *) usage >&2; exit 2 ;;
esac

flags=()
timeout=30m
while [[ $# -gt 0 ]]; do
  case "$1" in
    --model|--effort) [[ -n ${2:-} ]] || fail "$1 needs a value"; flags+=("$1" "$2"); shift 2 ;;
    --mode)
      # agy checks --mode auto before its headless sign-in loads the account's rollout flags, so it
      # rejects auto and runs in an unnamed mode; with no --mode it applies the account's default.
      case "${2:-}" in
        accept-edits|plan) flags+=(--mode "$2") ;;
        auto) fail "for auto pass no --mode: headless agy rejects --mode auto and applies its default (auto) only without it" ;;
        *) fail "--mode is accept-edits or plan; pass none for agy's default" ;;
      esac
      shift 2 ;;
    --timeout) [[ -n ${2:-} ]] || fail "--timeout needs a value"; timeout=$2; shift 2 ;;
    -*) fail "unknown option $1 (the runner passes no other agy flags)" ;;
    *) break ;;
  esac
done

workspace=${1:-}
[[ $workspace == /* && -d $workspace ]] || fail "workspace must be an existing absolute directory"
shift
if [[ $mode == resume ]]; then
  conversation=${1:-}
  [[ $conversation =~ ^[A-Za-z0-9-]+$ ]] || fail "resume needs the conversation id a start run printed"
  flags+=(--conversation "$conversation")
  shift
fi
task=${1:-}
[[ -f $task && -s $task ]] || fail "task file missing or empty"
task=$(cd "$(dirname "$task")" && pwd)/$(basename "$task")

mkdir -p "$state/runs" "$state/locks"

# One agy writer per workspace.
lock="$state/locks/$(printf '%s' "$workspace" | shasum | cut -c1-16)"
if ! mkdir "$lock" 2>/dev/null; then
  owner=$(cat "$lock/pid" 2>/dev/null || true)
  if [[ -n $owner ]] && kill -0 "$owner" 2>/dev/null; then
    fail "an agy run (pid $owner) already works in $workspace"
  fi
  rm -rf "$lock"; mkdir "$lock"
fi
echo $$ >"$lock/pid"
trap 'rm -rf "$lock"' EXIT

run=${2:-$state/runs/$(date +%Y%m%d-%H%M%S)-$(basename "$workspace")}
mkdir -p "$run"
cp "$task" "$run/task.md"
{
  echo "time: $(date -Iseconds)"
  echo "mode: $mode"
  echo "workspace: $workspace"
  git -C "$workspace" rev-parse --abbrev-ref HEAD 2>/dev/null | sed 's/^/branch: /' || true
  git -C "$workspace" rev-parse --short HEAD 2>/dev/null | sed 's/^/head: /' || true
  echo "agy: $agy_bin $("$agy_bin" --version 2>/dev/null)"
  echo "flags: ${flags[*]:-none} --print-timeout $timeout"
  echo "quota before:"; quota | sed 's/^/  /'
} >"$run/request.txt"

set +e
(cd "$workspace" && AGY_WORKER_DEPTH=1 "$agy_bin" -p "$(cat "$run/task.md")" --output-format json \
  --print-timeout "$timeout" ${flags[@]+"${flags[@]}"}) >"$run/result.json" 2>"$run/stderr.log"
code=$?
set -e

jq -r '.response // empty' "$run/result.json" >"$run/last-message.md" 2>/dev/null || true
{ echo "quota after:"; quota | sed 's/^/  /'; } >>"$run/request.txt"
conversation=$(jq -r '.conversation_id // empty' "$run/result.json" 2>/dev/null || true)
status=$(jq -r '.status // empty' "$run/result.json" 2>/dev/null || true)
echo "$conversation" >"$run/conversation-id.txt"

echo "run: $run"
echo "exit: $code  status: ${status:-unknown}  conversation: ${conversation:-none}"
grep -m1 '^AGY_ERROR' "$run/stderr.log" || true
exit "$code"
