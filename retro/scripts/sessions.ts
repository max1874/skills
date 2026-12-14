#!/usr/bin/env node
const usage = `Read Claude Code, Codex and agy session logs as plain dialogue (user and assistant text; tool calls with --tools).

Usage:
  node sessions.ts list [--since 7d] [--until WHEN]     (comp: context compactions in the window)
  node sessions.ts dump --codex <thread name, substring or id prefix> [--since WHEN] [--tools] [--out FILE]
  node sessions.ts dump --claude <session id prefix or jsonl path> [--since WHEN] [--tools] [--out FILE]
  node sessions.ts dump --agy <title, substring, id prefix or jsonl path> [--since WHEN] [--tools] [--out FILE]

  WHEN is 7d, 36h, 2026-10-01 or 2026-10-01T08:00 (local time).
  --tools adds each tool call as one line between the messages: the tool, its main argument, the start of its result.
  Besides what the person typed, dump shows [choice] (their answers in a question dialog) and, for Codex, [goal]
  (a goal they set, paused or cleared). An id prefix that matches several threads is refused with the list.

Where the logs live:
  Claude Code  ~/.claude/projects/<cwd slug>/<session id>.jsonl
  Codex        ~/.codex/sessions/YYYY/MM/DD/rollout-<ts>-<thread id>[_<fork>].jsonl
               ~/.codex/session_index.jsonl maps thread id to thread_name
  agy          ~/.gemini/antigravity-cli/brain/<conversation id>/.system_generated/logs/transcript.jsonl
               ~/.gemini/antigravity-cli/conversation_summaries.db and history.jsonl supply titles and session kind

Needs Node.js 22.18+. Other scripts can import the readers (claudeSessions, codexSessions, agySessions) instead of running it.
`;
import { closeSync, globSync, openSync, readSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

type Json = Record<string, any>;
/** role: "user" (typed by the person), "choice" (their pick in a question dialog), "goal" (a Codex goal they set,
 * paused or cleared), "assistant", or "tool" (with --tools). */
export type Msg = { ts: number; role: string; text: string };
/** kind: "interactive" (a person in the loop), "exec" (codex exec or claude -p, prompted by a script or another
 * agent) or "subagent" (Codex guardian, review and spawned threads). */
/** hidden: user-role records with text that the reader does not show, by their opening tag, so a kind of input the
 * reader misses shows up in the dump header instead of silently disappearing. */
export type Session = {
  host: string; sid: string; name: string; path: string; kind: "interactive" | "exec" | "subagent"; msgs: Msg[]; compactions: number;
  hidden: Map<string, number>;
};
const hide = (s: Session, txt: string) => {
  const tag = /^<([\w-]+)(?:\s+source="([\w-]+)")?/.exec(txt);
  const key = tag ? tag.slice(1).filter(Boolean).join(" ") : head(txt.replace(/\s+/g, " "), 30);
  s.hidden.set(key, (s.hidden.get(key) ?? 0) + 1);
};
export type Window = { since?: number; until?: number };

const home = homedir();
const claudeRoot = join(home, ".claude", "projects");
const codexRoot = join(home, ".codex", "sessions");
const codexIndex = join(home, ".codex", "session_index.jsonl");
const agyRoot = join(home, ".gemini", "antigravity-cli");
const agyBrain = join(agyRoot, "brain");
const agyDb = join(agyRoot, "conversation_summaries.db");
const agyHistory = join(agyRoot, "history.jsonl");

function fail(message: string, code = 1): never {
  console.error(message);
  process.exit(code);
}

// Lengths and cuts count code points (an emoji is one character), and strip removes what Python's str.strip
// does (\s without U+FEFF, plus U+001C-U+001F and U+0085): the output matches the Python reader this replaced.
const chars = (s: string) => s.length - (s.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length ?? 0);
const head = (s: string, n: number) => Array.from(s.slice(0, 2 * n)).slice(0, n).join("");
const pad = (s: string, n: number) => s + " ".repeat(Math.max(0, n - chars(s)));
const space = String.raw`(?:(?!${String.fromCharCode(0xfeff)})\s|[\x1C-\x1F\x85])+`;
const edges = new RegExp(`^${space}|${space}$`, "g");
const strip = (s: string) => s.replace(edges, "");
const isObject = (x: unknown): x is Json => typeof x === "object" && x !== null && !Array.isArray(x);

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
const record = (line: string) => {
  const d = parse(line);
  return isObject(d) ? d : undefined;
};

/** Lines of a file read in chunks, so a log of any size takes little memory. */
function* lines(path: string) {
  const fd = openSync(path, "r"), chunk = Buffer.allocUnsafe(1 << 24);
  let rest: Buffer[] = [];
  try {
    for (let n; (n = readSync(fd, chunk)) > 0; ) {
      const b = chunk.subarray(0, n);
      let start = 0;
      for (let end; (end = b.indexOf(10, start)) >= 0; start = end + 1) {
        yield Buffer.concat([...rest, b.subarray(start, end)]).toString();
        rest = [];
      }
      rest.push(Buffer.from(b.subarray(start)));
    }
    if (rest.some((part) => part.length)) yield Buffer.concat(rest).toString();
  } finally {
    closeSync(fd);
  }
}

function parseTs(s: unknown) {
  const t = typeof s === "string" ? Date.parse(s) : NaN;
  return Number.isNaN(t) ? undefined : t;
}

export function parseSince(s: string) {
  const m = /^(\d+)([dh])$/.exec(s);
  if (m) return Date.now() - Number(m[1]) * (m[2] === "d" ? 86_400_000 : 3_600_000);
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00` : s); // a bare date is local midnight
  return Number.isNaN(t) ? fail(`cannot read the time ${s}; use 7d, 36h, 2026-10-01 or 2026-10-01T08:00`, 2) : t;
}

export function local(ts: number, withYear = false) {
  const d = new Date(ts), p = (n: number) => String(n).padStart(2, "0");
  return `${withYear ? `${d.getFullYear()}-` : ""}${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const inWindow = (ts: number | undefined, w: Window): ts is number =>
  ts !== undefined && !(w.since !== undefined && ts < w.since) && !(w.until !== undefined && ts > w.until);
const stale = (path: string, w: Window) => w.since !== undefined && statSync(path).mtimeMs < w.since;
const byTime = (a: Msg, b: Msg) => a.ts - b.ts;

// --- Tool calls (dump --tools) --------------------------------------------------

let withTools = false;
const oneLine = (s: string, n: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return chars(t) <= n ? t : `${head(t, n)}…`;
};
const mainArgs = ["command", "commandline", "cmd", "file_path", "path", "pattern", "url", "query", "prompt", "description"];
const outputText = (c: unknown): string =>
  typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => (isObject(x) ? outputText(x.text ?? x.content) : "")).join(" ") : "";

/** Tool calls as one-line messages, each completed by its result when that arrives. */
function toolLog(msgs: Msg[]) {
  const open = new Map<string, Msg>();
  return {
    call(id: string, ts: number, name: string, input: unknown) {
      const args = (typeof input === "string" && record(input)) || input;
      let arg: string;
      if (isObject(args)) {
        const byLower = new Map(Object.entries(args).map(([k, v]) => [k.toLowerCase(), v]));
        arg = mainArgs.map((k) => byLower.get(k)).find((v): v is string => typeof v === "string") ?? JSON.stringify(args);
      } else {
        arg = String(args ?? "");
      }
      const m = { ts, role: "tool", text: `${name} ${oneLine(arg, 300)}` };
      msgs.push(m);
      open.set(id, m);
    },
    result(id: string, output: unknown, failed = false) {
      const m = open.get(id);
      if (m) m.text += ` → ${failed ? "✗ " : ""}${oneLine(outputText(output), 200)}`;
      open.delete(id);
    },
  };
}

// --- Claude Code -------------------------------------------------------------

const claudeText = (c: unknown) =>
  strip(typeof c === "string" ? c : Array.isArray(c) ? c.filter((x) => isObject(x) && x.type === "text").map((x) => x.text ?? "").join("\n") : "");

/** Question → answer lines, one per question. */
const choices = (pairs: [unknown, unknown][]) => pairs.map(([q, a]) => `${strip(String(q))} → ${strip(String(a))}`).join("\n") || undefined;

/** The person's answers to an AskUserQuestion call, which the log keeps only as that tool's result. */
const claudeChoice = (d: Json) =>
  isObject(d.toolUseResult?.answers) && Array.isArray(d.toolUseResult.questions) ? choices(Object.entries(d.toolUseResult.answers)) : undefined;

/** Text of a real user message, or nothing for tool results, compaction summaries and injected turns. A message the
 * user typed while the agent was working is logged only as a queued_command attachment. */
function claudeUserText(d: Json) {
  if (d.type === "attachment") {
    const a = d.attachment;
    return a?.type === "queued_command" && a.origin?.kind === "human" ? claudeText(a.prompt) || undefined : undefined;
  }
  const c = d.message?.content;
  if (d.isMeta || d.isCompactSummary || (Array.isArray(c) && c.some((x) => isObject(x) && x.type === "tool_result"))) return;
  const txt = claudeText(c), start = head(txt, 200);
  if (!txt || txt.startsWith("<") || start.includes("<command-name>") || start.includes("<local-command")) return;
  return txt;
}

/** Every session under ~/.claude/projects (symlinked project folders are not followed), or only the given files. */
export function* claudeSessions(w: Window, paths = globSync(join(claudeRoot, "*", "*.jsonl")).sort()) {
  const seen = new Set<string>();
  for (const path of paths) {
    const sid = basename(path).slice(0, -".jsonl".length);
    if (seen.has(sid)) continue;
    seen.add(sid);
    if (stale(path, w)) continue;
    const s: Session = { host: "claude", sid, name: basename(dirname(path)), path, kind: "interactive", msgs: [], compactions: 0, hidden: new Map() };
    const log = withTools ? toolLog(s.msgs) : undefined;
    let cwd = "";
    for (const line of lines(path)) {
      if (!line.includes('"type":"user"') && !line.includes('"type":"assistant"') && !line.includes('"queued_command"')) continue;
      const d = record(line);
      if (!d || (d.type !== "user" && d.type !== "assistant" && d.type !== "attachment")) continue;
      const ts = parseTs(d.timestamp);
      if (!inWindow(ts, w)) continue;
      if (d.isCompactSummary) s.compactions++;
      if (!cwd && d.cwd) cwd = d.cwd;
      if (String(d.entrypoint ?? "").startsWith("sdk")) s.kind = "exec";
      const choice = d.type === "user" ? claudeChoice(d) : undefined;
      const text = choice ?? (d.type === "assistant" ? claudeText(d.message?.content) : claudeUserText(d));
      if (text) s.msgs.push({ ts, role: choice ? "choice" : d.type === "assistant" ? "assistant" : "user", text });
      else if (d.type === "user" && !d.isCompactSummary && typeof d.message?.content === "string" && strip(d.message.content)) hide(s, strip(d.message.content));
      const parts = d.message?.content;
      if (log && Array.isArray(parts))
        for (const c of parts.filter(isObject)) {
          if (c.type === "tool_use") log.call(c.id, ts, c.name, c.input);
          else if (c.type === "tool_result") log.result(c.tool_use_id, c.content, c.is_error === true);
        }
    }
    if (!s.msgs.length) continue;
    s.msgs.sort(byTime);
    if (cwd) s.name = cwd.replaceAll(home, "~");
    yield s;
  }
}

// --- Codex -------------------------------------------------------------------

function codexThreadNames() {
  const names = new Map<string, string>();
  try {
    for (const line of lines(codexIndex)) {
      const d = record(line);
      if (d?.id && d.thread_name) names.set(d.id, d.thread_name);
    }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  return names;
}

const request = "## My request:";

const goalNote = /^<codex_internal_context source="user_goal">([\s\S]*)<\/codex_internal_context>$/;
const replyNote = /^<send_user_message_question_reply>([\s\S]*)<\/send_user_message_question_reply>$/;

/** A user-role Codex message as [role, text]: what the person typed, their answers in a question dialog, or a goal
 * they set, paused or cleared. Injected context (AGENTS.md, environment, goal continuations) gives nothing. */
function codexUser(raw: string): [string, string] | undefined {
  const txt = strip(raw);
  const goal = goalNote.exec(txt)?.[1];
  if (goal !== undefined) return strip(goal) ? ["goal", strip(goal)] : undefined;
  const reply = replyNote.exec(txt)?.[1];
  if (reply !== undefined) {
    const items = parse(reply);
    const text = Array.isArray(items) ? choices(items.filter(isObject).map((x) => [x.question, x.answer])) : undefined;
    return text ? ["choice", text] : undefined;
  }
  const typed = codexUserText(txt);
  return typed ? ["user", typed] : undefined;
}

function codexUserText(txt: string) {
  if (txt.includes(request)) return strip(txt.slice(txt.indexOf(request) + request.length)) || undefined;
  return txt && !txt.startsWith("<") && !txt.startsWith("# AGENTS.md") ? txt : undefined;
}

/** Every rollout under ~/.codex/sessions, or only the given files. */
export function* codexSessions(w: Window, paths = globSync(join(codexRoot, "*", "*", "*", "*.jsonl")).sort()) {
  const names = codexThreadNames();
  for (const path of paths) {
    if (stale(path, w)) continue;
    const base = basename(path);
    const sid = /-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/.exec(base)?.[1] ?? base;
    const s: Session = { host: "codex", sid, name: names.get(sid) ?? base, path, kind: "interactive", msgs: [], compactions: 0, hidden: new Map() };
    const log = withTools ? toolLog(s.msgs) : undefined;
    let meta = false;
    for (const line of lines(path)) {
      if (!line.includes('"response_item"') && !line.includes('"session_meta"') && !line.includes('"type":"compacted"')) continue;
      const d = record(line), p = d?.payload;
      if (d?.type === "compacted" && inWindow(parseTs(d.timestamp), w)) s.compactions++;
      if (!d || !isObject(p)) continue;
      if (d.type === "session_meta") {
        // a spawned thread also carries its parent's meta later on; the first one is its own
        if (!meta) s.kind = typeof p.source !== "string" ? "subagent" : p.source === "exec" ? "exec" : "interactive";
        meta = true;
        continue;
      }
      const ts = parseTs(d.timestamp);
      if (!inWindow(ts, w)) continue;
      if (log && d.type === "response_item") {
        if (p.type === "function_call" || p.type === "custom_tool_call") log.call(p.call_id, ts, p.name, p.arguments ?? p.input);
        else if (p.type === "function_call_output" || p.type === "custom_tool_call_output") log.result(p.call_id, p.output);
        else if (p.type === "web_search_call") log.call(p.id, ts, "web_search", p.action ?? {});
      }
      if (p.type !== "message" || (p.role !== "user" && p.role !== "assistant")) continue;
      const raw = (Array.isArray(p.content) ? p.content : []).filter(isObject).map((c: Json) => c.text ?? "").join("\n");
      const [role, text] = p.role === "user" ? codexUser(raw) ?? [] : [p.role, strip(raw)];
      if (role && text) s.msgs.push({ ts, role, text });
      else if (p.role === "user" && strip(raw)) hide(s, strip(raw));
    }
    if (!s.msgs.length) continue;
    s.msgs.sort(byTime);
    yield s;
  }
}

// --- agy (Antigravity CLI) ---------------------------------------------------

type AgySummary = { title: string; ws: string; subagent: boolean; agent: string };

function agyMeta() {
  const summaries = new Map<string, AgySummary>();
  try {
    const db = new DatabaseSync(agyDb, { readOnly: true });
    try {
      const rows = db.prepare(
        "SELECT conversation_id, title, workspace_uris, parent_conversation_id, nesting_depth, agent_name FROM conversation_summaries",
      ).all() as Json[];
      for (const r of rows) {
        const uris = typeof r.workspace_uris === "string" ? parse(r.workspace_uris) : undefined;
        const first = Array.isArray(uris) && typeof uris[0] === "string" ? uris[0] : "";
        const ws = first.startsWith("file://") ? decodeURIComponent(first.slice("file://".length)).replaceAll(home, "~") : "";
        summaries.set(String(r.conversation_id), {
          title: strip(String(r.title ?? "")),
          ws,
          subagent: Number(r.nesting_depth ?? 0) > 0 || Boolean(r.parent_conversation_id),
          agent: strip(String(r.agent_name ?? "")),
        });
      }
    } finally {
      db.close();
    }
  } catch {
    // agy may not be installed or readable in a restricted environment
  }
  const histIds = new Set<string>(), histWs = new Map<string, string>();
  try {
    for (const line of lines(agyHistory)) {
      const d = record(line);
      if (typeof d?.conversationId === "string") {
        histIds.add(d.conversationId);
        if (typeof d.workspace === "string" && !histWs.has(d.conversationId)) histWs.set(d.conversationId, d.workspace);
      }
    }
  } catch {
    // ignore missing or unreadable history.jsonl
  }
  return { summaries, histIds, histWs };
}

const agyRequest = /<USER_REQUEST>\r?\n?([\s\S]*?)\r?\n?<\/USER_REQUEST>/;
const agyUserText = (raw: string) => strip(agyRequest.exec(raw)?.[1] ?? raw);
const agyCleanOutput = (raw: string) => strip(raw.replace(/^(?:(?:Created|Completed) At:[^\n]*\r?\n)+/, ""));

function agyUnwrapArgs(args: unknown): unknown {
  if (!isObject(args)) return args;
  const out: Json = {};
  for (const [k, v] of Object.entries(args)) {
    if (typeof v === "string" && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("[") && v.endsWith("]")) || (v.startsWith("{") && v.endsWith("}")))) {
      const parsed = parse(v);
      out[k] = parsed !== undefined ? parsed : v;
    } else {
      out[k] = v;
    }
  }
  return out;
}

function agyAskQuestions(args: unknown): string[] {
  if (!isObject(args) || !Array.isArray(args.questions)) return [];
  return args.questions.filter(isObject).map((q) => strip(String(q.question ?? ""))).filter(Boolean);
}

function agyChoices(questions: string[], output: string): string | undefined {
  const pairs: [string, string][] = [];
  for (const part of output.split(/(?=^A\d+:)/m)) {
    const m = /^A(\d+):\s*([\s\S]*)$/.exec(part);
    if (!m) continue;
    const idx = Number(m[1]) - 1;
    pairs.push([questions[idx] ?? `Q${idx + 1}`, strip(m[2] ?? "")]);
  }
  return pairs.length ? choices(pairs) : undefined;
}

/** Every session under ~/.gemini/antigravity-cli/brain, or only the given transcript.jsonl files. */
export function* agySessions(w: Window, paths?: string[]) {
  let files = paths;
  if (!files) {
    try {
      files = globSync(join(agyBrain, "*", ".system_generated", "logs", "transcript.jsonl")).sort();
    } catch {
      return;
    }
  }
  const { summaries, histIds, histWs } = agyMeta();
  for (const path of files) {
    try {
      if (stale(path, w)) continue;
    } catch {
      continue;
    }
    const sid = basename(dirname(dirname(dirname(path))));
    const m = summaries.get(sid);
    const kind: Session["kind"] = m?.subagent ? "subagent" : histIds.has(sid) ? "interactive" : "exec";
    const ws = m?.ws || histWs.get(sid)?.replaceAll(home, "~") || "";
    const name = m?.title || ws || m?.agent || sid.slice(0, 8);
    const s: Session = { host: "agy", sid, name, path, kind, msgs: [], compactions: 0, hidden: new Map() };
    const log = withTools ? toolLog(s.msgs) : undefined;
    const pending: { key?: string; qs?: string[] }[] = [];
    let seq = 0;
    for (const line of lines(path)) {
      const d = record(line);
      if (!d) continue;
      const ts = parseTs(d.created_at);
      if (!inWindow(ts, w)) continue;
      if (d.type === "CHECKPOINT") {
        s.compactions++;
        continue;
      }
      if (d.type === "USER_INPUT") {
        const raw = typeof d.content === "string" ? d.content : "";
        if (d.source === "USER_EXPLICIT") {
          const text = agyUserText(raw);
          if (text) s.msgs.push({ ts, role: "user", text });
          else if (strip(raw)) hide(s, strip(raw));
        } else if (strip(raw)) {
          hide(s, strip(raw));
        }
      } else if (d.type === "PLANNER_RESPONSE") {
        const text = typeof d.content === "string" ? strip(d.content) : "";
        if (text) s.msgs.push({ ts, role: "assistant", text });
        if (Array.isArray(d.tool_calls)) {
          for (const tc of d.tool_calls.filter(isObject)) {
            const tname = String(tc.name ?? ""), targs = agyUnwrapArgs(tc.args);
            const qs = tname === "ask_question" ? agyAskQuestions(targs) : undefined;
            const key = log ? String(++seq) : undefined;
            if (log && key) log.call(key, ts, tname, targs);
            pending.push({ key, qs });
          }
        }
      } else if (d.type === "GENERIC") {
        const p = pending.shift();
        const out = typeof d.content === "string" ? agyCleanOutput(d.content) : "";
        if (p?.qs) {
          const ch = agyChoices(p.qs, out);
          if (ch) s.msgs.push({ ts, role: "choice", text: ch });
        }
        if (log && p?.key) log.result(p.key, out, d.status === "ERROR");
      }
    }
    if (!s.msgs.length) continue;
    s.msgs.sort(byTime);
    yield s;
  }
}

// --- CLI ---------------------------------------------------------------------

/** [thread id, name] of the threads a name, id prefix or name substring picks. */
function findCodex(key: string) {
  const names = [...codexThreadNames()];
  let found = names.filter(([id, name]) => name === key || id.startsWith(key));
  if (!found.length) found = names.filter(([, name]) => name.includes(key));
  return found.sort();
}

function findClaude(key: string) {
  if (statSync(key, { throwIfNoEntry: false })?.isFile()) return [key];
  return globSync(join(claudeRoot, "*", `${key}*.jsonl`)).sort();
}

function findAgy(key: string): [string, string, string][] {
  if (statSync(key, { throwIfNoEntry: false })?.isFile()) return [[basename(dirname(dirname(dirname(key)))), key, key]];
  const { summaries } = agyMeta();
  const all = globSync(join(agyBrain, "*", ".system_generated", "logs", "transcript.jsonl")).sort().map((path): [string, string, string] => {
    const sid = basename(dirname(dirname(dirname(path))));
    const m = summaries.get(sid);
    return [sid, m?.title || m?.ws || sid.slice(0, 8), path];
  });
  let found = all.filter(([id, name]) => name === key || id.startsWith(key));
  if (!found.length) found = all.filter(([, name]) => name.includes(key));
  return found;
}

function dumpMarkdown(sessions: Session[], maxChars = 6000) {
  const cut = (t: string) => (chars(t) <= maxChars ? t : `${head(t, maxChars)}\n...[truncated, ${chars(t)} chars]`);
  return sessions
    .map((s) =>
      `\n# [${s.host}] ${s.name}  (${s.sid.slice(0, 8)}, ${s.path.replaceAll(home, "~")})\n` +
      (s.hidden.size ? `\nUser-role records not shown: ${[...s.hidden].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ×${n}`).join(", ")}\n` : "") +
      s.msgs.map((m) => m.role === "tool"
        ? `\n- ${local(m.ts).slice(6)} ${m.text}\n`
        : `\n---\n## [${m.role}] ${local(m.ts, true)}\n${cut(m.text)}\n`).join(""))
    .join("");
}

const commands = {
  list: { since: { type: "string", default: "7d" }, until: { type: "string" } },
  dump: { codex: { type: "string" }, claude: { type: "string" }, agy: { type: "string" }, since: { type: "string" }, out: { type: "string" }, tools: { type: "boolean" } },
} as const;

function main([cmd, ...args]: string[]) {
  if (cmd === "-h" || cmd === "--help") console.log(usage), process.exit(0);
  if (cmd !== "list" && cmd !== "dump") fail(usage, 2);
  let opt: Partial<Record<"since" | "until" | "codex" | "claude" | "agy" | "out", string>> & { help?: boolean; tools?: boolean };
  try {
    opt = parseArgs({ args, options: { ...commands[cmd], help: { type: "boolean", short: "h" } } }).values;
  } catch (e) {
    fail(`${(e as Error).message}\n\n${usage}`, 2);
  }
  if (opt.help) console.log(usage), process.exit(0);
  const since = opt.since ? parseSince(opt.since) : undefined;
  withTools = !!opt.tools;

  if (cmd === "list") {
    const w = { since, until: opt.until ? parseSince(opt.until) : undefined };
    const rows: [number, string, string, string, string, string, number, number, number][] = [];
    for (const s of [claudeSessions(w), codexSessions(w), agySessions(w)].values().flatMap((it) => it)) {
      const user = s.msgs.filter((m) => m.role === "user").length;
      const first = s.msgs[0]!.ts, last = s.msgs.at(-1)!.ts;
      rows.push([first, s.host, s.name, s.sid.slice(0, 8), local(first), local(last), user, s.msgs.length - user, s.compactions]);
    }
    rows.sort((a, b) => {
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! < b[i]! ? -1 : 1;
      return 0;
    });
    console.log(`${pad("host", 6)} ${pad("session", 52)} ${pad("id", 8)} ${pad("first", 11)} ${pad("last", 11)} ${"user".padStart(5)} ${"asst".padStart(5)} ${"comp".padStart(4)}`);
    for (const [, host, name, id, first, last, user, asst, comp] of rows)
      console.log(`${pad(host, 6)} ${pad(head(name, 52), 52)} ${pad(id, 8)} ${pad(first, 11)} ${pad(last, 11)} ${String(user).padStart(5)} ${String(asst).padStart(5)} ${String(comp).padStart(4)}`);
    return;
  }
  const w = { since };
  let sessions: Session[];
  if (opt.codex) {
    const found = findCodex(opt.codex);
    if (!found.length) fail(`no Codex thread matches '${opt.codex}'`);
    // thread ids are UUIDv7, so threads started the same minute share their first 8 characters
    if (found.length > 1) fail(`'${opt.codex}' matches ${found.length} Codex threads; give more of the id:\n${found.map(([id, name]) => `  ${id}  ${name}`).join("\n")}`);
    // the thread id is in the rollout's file name, so only the matching files are read
    sessions = [...codexSessions(w, globSync(join(codexRoot, "*", "*", "*", `*${found[0]![0]}*.jsonl`)).sort())];
  } else if (opt.claude) {
    const paths = findClaude(opt.claude);
    if (!paths.length) fail(`no Claude session matches '${opt.claude}'`);
    sessions = [...claudeSessions(w, paths)];
  } else if (opt.agy) {
    const found = findAgy(opt.agy);
    if (!found.length) fail(`no agy session matches '${opt.agy}'`);
    if (found.length > 1) fail(`'${opt.agy}' matches ${found.length} agy sessions; give more of the id:\n${found.map(([id, name]) => `  ${id}  ${name}`).join("\n")}`);
    sessions = [...agySessions(w, [found[0]![2]])];
  } else {
    fail(`dump needs --codex, --claude or --agy\n\n${usage}`, 2);
  }
  const md = dumpMarkdown(sessions);
  if (opt.out) {
    writeFileSync(opt.out, md);
    console.log(`wrote ${opt.out} (${chars(md)} chars, ${sessions.reduce((n, s) => n + s.msgs.length, 0)} messages)`);
  } else {
    process.stdout.write(md);
  }
}

// Run as a command, not when imported (argv[1] keeps the path it was run by, which may be a link).
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
