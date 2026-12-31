/**
 * Opt-in 24-hour retroactive turn and question reader for Simian Space.
 *
 * Shares the `data/simian-space/agent-usage.json` opt-in switch and POSIX `sh` filter
 * family with `io/agent-usage.ts`. Runs once when the window becomes visible after
 * more than 15 minutes (including initial open while enabled or switching on) and at
 * most once every 15 minutes, never during regular 30-second usage polling.
 *
 * Per-machine execution limits:
 * - At most 8 MB (`AGENT_AWAY_MAX_RECORD_BYTES`) read from the tail of each record
 *   (plus at most 64 KB at the start of the file to inspect line 1 metadata).
 * - At most 40 own records (`AGENT_AWAY_MAX_RECORDS`) per machine, newest first.
 * - At most 200 MB (`AGENT_AWAY_MAX_TOTAL_BYTES`) read together per machine.
 * - 5-second execution deadline (`AGENT_AWAY_DEADLINE_MS`).
 *
 * Emits strictly digits, opaque sequential record numbers (`1..N` counted by the script,
 * never session IDs or file names), and punctuation (`:`, `,`, `-`) on `stdout` while
 * silencing `stderr`, so zero conversation text ever reaches the mod, a file, or a log.
 */

import { isNonNegativeSafeInt, isPositiveSafeInt } from '../model/guards.ts';
import { createEmptyDayRecord, filterAfterwardsAgainstObserved } from '../model/history/record.ts';
import { formatLocalDateKey } from '../model/history/time.ts';
import {
  type HistoryAfterwardsRecord,
  type HistoryAfterwardsSoftware,
  type HistoryAfterwardsTurn,
  type HistoryAgentChange,
  type HistoryCoverageSpan,
  type HistoryDayRecord,
  parseHistoryAgentAddress,
} from '../model/history/types.ts';
import { machineIdOf, machineKeyFromAddress } from '../model/live/draft.ts';
import { isLiveTerminalState } from '../model/live/parse.ts';
import { isValidEpochMs } from '../model/time.ts';
import type { LiveInput } from '../model/types.ts';
import {
  type HcTerminalMeta,
  loadAgentUsageEnabled,
  parseHcGetTerminalMeta,
  type UsageExecResult,
} from './agent-usage.ts';
import type { FactoryLoaderHost } from './factory-loader.ts';

export const AGENT_AWAY_IDLE_THRESHOLD_MS = 15 * 60_000;
export const AGENT_AWAY_MIN_INTERVAL_MS = 15 * 60_000;
export const AGENT_AWAY_MAX_RECORD_BYTES = 8 * 1024 * 1024;
export const AGENT_AWAY_MAX_RECORDS = 40;
export const AGENT_AWAY_MAX_TOTAL_BYTES = 200 * 1024 * 1024;
export const AGENT_AWAY_DEADLINE_MS = 5_000;

const STRICT_AWAY_LINE_RE =
  /^\d+ (?:1|2) \d+ \d+ \d+ (?:-|\d+:(?:-|\d+)(?:,\d+:(?:-|\d+))*) (?:-|\d+(?:,\d+)*)$/;

export interface AwayLivePidBinding {
  readonly address: string;
  readonly createdMs: number | null;
}

export interface ParsedAwayScriptRecord {
  readonly opaqueOrdinal: number;
  readonly software: HistoryAfterwardsSoftware;
  readonly matchedPid: number | null;
  readonly recordAtMs: number;
  readonly lastAtMs: number;
  readonly turns: readonly HistoryAfterwardsTurn[];
  readonly questions: readonly number[];
}

interface AwayMachineExecInput {
  readonly machineKey: string | null;
  readonly liveByPid: ReadonlyMap<number, AwayLivePidBinding>;
}

interface RunAgentAwayDeps {
  readonly exec: (
    command: string,
    args?: string[],
    options?: { cwd?: string; on?: string | null; timeout?: number },
  ) => Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }>;
  readonly localPlatform: () => 'linux' | 'macos' | 'windows' | null;
  readonly now: () => number;
  readonly loadRecentHistory: (nowMs: number, days: number) => Promise<readonly HistoryDayRecord[]>;
  readonly mergeAndSaveHistoryDay: (
    delta: HistoryDayRecord,
  ) => Promise<{ readonly saved: boolean }>;
}

export interface AgentAwayPollerDeps extends RunAgentAwayDeps {
  readonly appHome: () => string;
  readonly isChecking: () => boolean;
  readonly isVisible: () => boolean;
  readonly isDemoMode: () => boolean;
  readonly readTextFile: (path: string) => Promise<string | null>;
  readonly hc: (args: string[]) => Promise<UsageExecResult>;
  readonly getKnownEnabled?: () => boolean | null;
  readonly getKnownCreatedMs?: (address: string) => number | null;
  readonly onSavedDays?: (savedDays: number) => void;
}

/**
 * Self-contained POSIX `sh` script executed per connected non-Windows machine.
 * Accepts optional live foreground PIDs so running sessions map back to their Herdr
 * terminal while ended sessions are still recovered from disk as `'ended'`.
 *
 * Output format per record with 24h turns or questions:
 * `<opaqueNum> <1=claude|2=codex> <matchedPid|0> <recordStartMs> <recordLastMs> <turnEndMs:durMsOr-,...|-> <questionMs,...|->`
 */
export const AGENT_AWAY_SH_SCRIPT = String.raw`
[ "$OS" = "Windows_NT" ] && exit 0
case "$(uname -s 2>/dev/null)" in
  Linux|Darwin) ;;
  *) exit 0 ;;
esac
case "$0" in
  ''|*[!0-9]*) ;;
  *) set -- "$0" "$@" ;;
esac

if command -v python3 >/dev/null 2>&1; then
  python3 - "$@" 2>/dev/null <<'PY'
import datetime, glob, json, os, re, subprocess, sys, time

MAX_RECORD_BYTES = 8388608
FIRST_LINE_BYTES = 65536
MAX_RECORDS = 40
MAX_TOTAL_BYTES = 209715200
DEADLINE_MONO = time.monotonic() + 4.5

SAFE_SID_RE = re.compile(r"^[A-Za-z0-9._-]+$")
ROLLOUT_RE = re.compile(r"^rollout-.*\.jsonl$")
PROC_ROOT = os.environ.get("SIMIAN_PROC_ROOT") or "/proc"
HAS_PROC = os.path.isdir(PROC_ROOT)
IS_DARWIN = sys.platform == "darwin" and not HAS_PROC

try:
    NOW_MS = int(os.environ["SIMIAN_NOW_MS"]) if os.environ.get("SIMIAN_NOW_MS") else int(time.time() * 1000)
except Exception:
    NOW_MS = int(time.time() * 1000)

CUTOFF_MS = NOW_MS - 86400000
MAX_TS_MS = NOW_MS + 60000
MTIME_CUTOFF_S = (NOW_MS / 1000.0) - 86460.0

def nonneg_int_or_none(v):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    n = int(v)
    return n if n >= 0 else None

def parse_ts_ms(v):
    if not isinstance(v, bool) and isinstance(v, (int, float)):
        n = int(v)
        if 946684800000 <= n <= 41024448000000:
            return n
        if 946684800 <= n <= 41024448000:
            return int(v * 1000)
        return None
    if not isinstance(v, str):
        return None
    s = v.strip()
    if not s:
        return None
    if s.endswith("Z") or s.endswith("z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        n = int(dt.timestamp() * 1000)
        return n if 946684800000 <= n <= 41024448000000 else None
    except Exception:
        return None

def read_proc_start(pid):
    if HAS_PROC:
        try:
            with open(os.path.join(PROC_ROOT, str(pid), "stat"), "r", encoding="utf-8", errors="replace") as f:
                st = f.read()
            rp = st.rfind(")")
            if rp < 0:
                return None
            fields = st[rp + 2:].split()
            if len(fields) <= 19:
                return None
            tok = fields[19].strip()
            return tok if tok.isdigit() else None
        except Exception:
            return None
    if IS_DARWIN:
        try:
            out = subprocess.check_output(["ps", "-o", "lstart=", "-p", str(pid)], stderr=subprocess.DEVNULL, text=True).strip()
            return out if out else None
        except Exception:
            return None
    return None

def find_claude_record(pid, live_start):
    home = os.path.expanduser("~")
    for sess_path in sorted(glob.glob(os.path.join(home, ".claude*", "sessions", f"{pid}.json"))):
        try:
            with open(sess_path, "r", encoding="utf-8", errors="replace") as f:
                sess = json.load(f)
            if not isinstance(sess, dict) or int(sess.get("pid")) != pid:
                continue
            rec_start = str(sess.get("procStart") or "").strip()
            if not rec_start or rec_start != live_start:
                continue
            sid = str(sess.get("sessionId") or "").strip()
            if not sid or not SAFE_SID_RE.match(sid):
                continue
            claude_dir = os.path.dirname(os.path.dirname(sess_path))
            candidates = [c for c in glob.glob(os.path.join(claude_dir, "projects", "*", f"{sid}.jsonl")) if os.path.isfile(c)]
            if not candidates:
                continue
            candidates.sort(key=lambda p: os.path.getmtime(p), reverse=True)
            return os.path.realpath(candidates[0])
        except Exception:
            continue
    return None

PPID_CACHE = None

def build_ppid_map():
    by_ppid = {}
    if not HAS_PROC:
        return by_ppid
    try:
        for name in os.listdir(PROC_ROOT):
            if not name.isdigit():
                continue
            try:
                with open(os.path.join(PROC_ROOT, name, "stat"), "r", encoding="utf-8", errors="replace") as f:
                    st = f.read()
                rp = st.rfind(")")
                if rp < 0:
                    continue
                fields = st[rp + 2:].split()
                if len(fields) > 1 and fields[1].isdigit():
                    by_ppid.setdefault(int(fields[1]), []).append(int(name))
            except Exception:
                continue
    except Exception:
        pass
    return by_ppid

def collect_descendants(root_pid):
    global PPID_CACHE
    visited = [root_pid]
    seen = {root_pid}
    idx = 0
    while idx < len(visited) and len(visited) < 64:
        cur = visited[idx]
        idx += 1
        children = []
        if HAS_PROC:
            for cp_file in glob.glob(os.path.join(PROC_ROOT, str(cur), "task", "*", "children")):
                try:
                    with open(cp_file, "r", encoding="utf-8", errors="replace") as f:
                        for tok in f.read().split():
                            if tok.isdigit():
                                children.append(int(tok))
                except Exception:
                    pass
            if not children:
                if PPID_CACHE is None:
                    PPID_CACHE = build_ppid_map()
                children.extend(PPID_CACHE.get(cur, []))
        elif IS_DARWIN:
            try:
                out = subprocess.check_output(["pgrep", "-P", str(cur)], stderr=subprocess.DEVNULL, text=True)
                for tok in out.split():
                    if tok.isdigit():
                        children.append(int(tok))
            except Exception:
                pass
        for ch in children:
            if ch not in seen and len(visited) < 64:
                seen.add(ch)
                visited.append(ch)
    return visited

def inspect_first_line(head_buf):
    if not head_buf:
        return None
    nl = head_buf.find(b"\n")
    if nl < 0 and len(head_buf) >= FIRST_LINE_BYTES:
        return None
    raw = head_buf[:nl] if nl >= 0 else head_buf
    s = raw.decode("utf-8", "replace").strip()
    if not s.startswith("{"):
        return None
    try:
        obj = json.loads(s)
        return obj if isinstance(obj, dict) else None
    except Exception:
        return None

def is_own_codex_meta(first_obj):
    if not isinstance(first_obj, dict) or first_obj.get("type") != "session_meta":
        return False
    payload = first_obj.get("payload")
    if not isinstance(payload, dict):
        return False
    src = payload.get("source")
    return isinstance(src, str) and bool(src.strip()) and payload.get("parent_thread_id") is None

def find_codex_own_record(pid):
    pids = collect_descendants(pid)
    found = set()
    if HAS_PROC:
        for p in pids:
            fd_dir = os.path.join(PROC_ROOT, str(p), "fd")
            try:
                names = os.listdir(fd_dir)
            except Exception:
                continue
            for n in names:
                try:
                    target = os.readlink(os.path.join(fd_dir, n))
                except Exception:
                    continue
                if target.endswith(" (deleted)"):
                    continue
                if ROLLOUT_RE.match(os.path.basename(target)) and os.path.isfile(target):
                    found.add(os.path.realpath(target))
    elif IS_DARWIN:
        try:
            csv = ",".join(str(p) for p in pids)
            out = subprocess.check_output(["lsof", "-Fn", "-p", csv], stderr=subprocess.DEVNULL, text=True)
            for ln in out.splitlines():
                if ln.startswith("n"):
                    target = ln[1:]
                    if ROLLOUT_RE.match(os.path.basename(target)) and os.path.isfile(target):
                        found.add(os.path.realpath(target))
        except Exception:
            pass
    if not found:
        return None
    own_paths = []
    for candidate in sorted(found):
        try:
            with open(candidate, "rb") as f:
                hb = f.read(FIRST_LINE_BYTES)
            if is_own_codex_meta(inspect_first_line(hb)):
                own_paths.append(candidate)
        except Exception:
            continue
    return own_paths[0] if len(own_paths) == 1 else None

def extract_last_ts_ms(raw_lines):
    for raw in reversed(raw_lines[-10:]):
        s = raw.decode("utf-8", "replace").strip()
        if not s.startswith("{"):
            continue
        try:
            obj = json.loads(s)
        except Exception:
            continue
        if isinstance(obj, dict):
            ts = parse_ts_ms(obj.get("timestamp"))
            if ts is not None:
                return ts
    return None

def parse_claude_lines(raw_lines):
    turns = {}
    turn_key_by_uuid = {}
    parent_of_uuid = {}
    questions = {}
    last_turn_key = None
    chain_budget = 0

    for idx, raw in enumerate(raw_lines):
        has_end = b"end_turn" in raw
        has_dur = b"turn_duration" in raw
        has_ask = b"AskUserQuestion" in raw
        if not (has_end or has_dur or has_ask or chain_budget > 0):
            continue
        s = raw.decode("utf-8", "replace").strip()
        if not s.startswith("{"):
            continue
        try:
            obj = json.loads(s)
        except Exception:
            continue
        if not isinstance(obj, dict) or bool(obj.get("isSidechain")):
            continue

        u = obj.get("uuid")
        pu = obj.get("parentUuid")
        if isinstance(u, str) and u and isinstance(pu, str) and pu:
            parent_of_uuid[u] = pu

        if chain_budget > 0:
            chain_budget -= 1
            if obj.get("type") == "user":
                chain_budget = 0
                last_turn_key = None

        msg = obj.get("message")
        if isinstance(msg, dict):
            if has_ask:
                content = msg.get("content")
                if isinstance(content, list):
                    ts_q = parse_ts_ms(obj.get("timestamp"))
                    if ts_q is not None and CUTOFF_MS <= ts_q <= MAX_TS_MS:
                        for blk in content:
                            if isinstance(blk, dict) and blk.get("type") == "tool_use" and blk.get("name") == "AskUserQuestion":
                                bid = blk.get("id")
                                qk = ("id", bid.strip()) if isinstance(bid, str) and bid.strip() else ("line", idx)
                                questions[qk] = ts_q

            if has_end and msg.get("stop_reason") == "end_turn":
                ts_t = parse_ts_ms(obj.get("timestamp"))
                if ts_t is not None:
                    rid = obj.get("requestId")
                    mid = msg.get("id")
                    if isinstance(rid, str) and rid.strip():
                        tk = ("req", rid.strip())
                    elif isinstance(mid, str) and mid.strip():
                        tk = ("mid", mid.strip())
                    elif isinstance(u, str) and u.strip():
                        tk = ("uuid", u.strip())
                    else:
                        tk = ("idx", idx)
                    prev = turns.get(tk)
                    if prev is None:
                        turns[tk] = {"at_ms": ts_t, "dur_ms": None}
                    elif ts_t >= prev["at_ms"]:
                        prev["at_ms"] = ts_t
                    if isinstance(u, str) and u:
                        turn_key_by_uuid[u] = tk
                    last_turn_key = tk
                    chain_budget = 12

        if has_dur and obj.get("type") == "system" and obj.get("subtype") == "turn_duration":
            dur = nonneg_int_or_none(obj.get("durationMs"))
            if dur is not None:
                matched = None
                cur = pu if isinstance(pu, str) else None
                hops = 0
                while cur and hops < 12:
                    if cur in turn_key_by_uuid:
                        matched = turn_key_by_uuid[cur]
                        break
                    cur = parent_of_uuid.get(cur)
                    hops += 1
                if matched is None:
                    matched = last_turn_key
                if matched is not None and matched in turns:
                    turns[matched]["dur_ms"] = dur
                chain_budget = 0

    kept_turns = [t for t in turns.values() if CUTOFF_MS <= t["at_ms"] <= MAX_TS_MS]
    kept_turns.sort(key=lambda x: x["at_ms"])
    kept_questions = sorted(set(questions.values()))
    return kept_turns, kept_questions

def parse_codex_lines(raw_lines):
    turns = {}
    questions = {}

    for idx, raw in enumerate(raw_lines):
        has_tc = b"task_complete" in raw
        has_qu = (b"request_user" in raw) or (b"elicitation" in raw) or (b"approval_request" in raw)
        if not (has_tc or has_qu):
            continue
        s = raw.decode("utf-8", "replace").strip()
        if not s.startswith("{"):
            continue
        try:
            obj = json.loads(s)
        except Exception:
            continue
        if not isinstance(obj, dict):
            continue
        t = obj.get("type")
        pl = obj.get("payload")
        if not isinstance(pl, dict):
            continue

        if t == "event_msg":
            et = pl.get("type")
            if et == "task_complete":
                ts_t = parse_ts_ms(obj.get("timestamp")) or parse_ts_ms(pl.get("completed_at"))
                if ts_t is not None and CUTOFF_MS <= ts_t <= MAX_TS_MS:
                    dur = nonneg_int_or_none(pl.get("duration_ms"))
                    if dur is None:
                        sa = parse_ts_ms(pl.get("started_at"))
                        if sa is not None and ts_t >= sa:
                            dur = ts_t - sa
                    tid = pl.get("turn_id")
                    tk = ("tid", tid.strip()) if isinstance(tid, str) and tid.strip() else ("idx", idx)
                    prev = turns.get(tk)
                    if prev is None or ts_t >= prev["at_ms"]:
                        turns[tk] = {
                            "at_ms": ts_t,
                            "dur_ms": dur if dur is not None else (prev["dur_ms"] if prev else None),
                        }
            elif et in ("request_user_input", "elicitation_request", "exec_approval_request", "apply_patch_approval_request"):
                ts_q = parse_ts_ms(obj.get("timestamp"))
                if ts_q is not None and CUTOFF_MS <= ts_q <= MAX_TS_MS:
                    cid = pl.get("call_id") or pl.get("id")
                    qk = ("ev", str(cid).strip()) if cid else ("evi", idx)
                    questions[qk] = ts_q
        elif t == "response_item" and pl.get("type") in ("function_call", "custom_tool_call"):
            if pl.get("name") in ("request_user_input", "request_user_input_async"):
                ts_q = parse_ts_ms(obj.get("timestamp"))
                if ts_q is not None and CUTOFF_MS <= ts_q <= MAX_TS_MS:
                    cid = pl.get("call_id") or pl.get("id")
                    qk = ("fn", str(cid).strip()) if cid else ("fni", idx)
                    questions[qk] = ts_q

    kept_turns = sorted(turns.values(), key=lambda x: x["at_ms"])
    kept_questions = sorted(set(questions.values()))
    return kept_turns, kept_questions

pid_by_realpath = {}
codex_live_paths = set()
seen_pids = set()
for raw_arg in sys.argv[1:]:
    tok = raw_arg.strip()
    if not tok.isdigit():
        continue
    pid = int(tok)
    if pid <= 0 or pid in seen_pids:
        continue
    seen_pids.add(pid)
    live_start = read_proc_start(pid)
    if live_start is None:
        continue
    c_path = find_claude_record(pid, live_start)
    if c_path is not None:
        if c_path not in pid_by_realpath:
            pid_by_realpath[c_path] = pid
        continue
    x_path = find_codex_own_record(pid)
    if x_path is not None:
        codex_live_paths.add(x_path)
        if x_path not in pid_by_realpath:
            pid_by_realpath[x_path] = pid

home = os.path.expanduser("~")
candidates = {}

for p in glob.glob(os.path.join(home, ".claude*", "projects", "*", "*.jsonl")):
    if os.path.basename(p).startswith("agent-") or not os.path.isfile(p):
        continue
    try:
        st = os.stat(p)
    except Exception:
        continue
    if st.st_mtime < MTIME_CUTOFF_S:
        continue
    rp = os.path.realpath(p)
    if rp not in candidates:
        candidates[rp] = (st.st_mtime, st.st_size, 1, rp)

codex_glob = list(glob.glob(os.path.join(home, ".codex*", "sessions", "*", "*", "*", "rollout-*.jsonl")))
for lp in codex_live_paths:
    codex_glob.append(lp)

for p in codex_glob:
    if not os.path.isfile(p):
        continue
    try:
        st = os.stat(p)
    except Exception:
        continue
    if st.st_mtime < MTIME_CUTOFF_S:
        continue
    rp = os.path.realpath(p)
    if rp not in candidates:
        candidates[rp] = (st.st_mtime, st.st_size, 2, rp)

ordered = sorted(candidates.values(), key=lambda item: item[0], reverse=True)

selected_count = 0
total_bytes_read = 0

for mtime, fsize, sw, rp in ordered:
    if selected_count >= MAX_RECORDS or time.monotonic() >= DEADLINE_MONO:
        break
    if fsize <= 0:
        continue
    head_initial = min(fsize, 4096)
    if total_bytes_read + head_initial > MAX_TOTAL_BYTES:
        break

    try:
        with open(rp, "rb") as f:
            head_buf = f.read(head_initial)
            total_bytes_read += len(head_buf)
            if b"\n" not in head_buf and fsize > len(head_buf):
                more_head = min(fsize, FIRST_LINE_BYTES) - len(head_buf)
                if more_head > 0:
                    if total_bytes_read + more_head > MAX_TOTAL_BYTES:
                        break
                    extra_hb = f.read(more_head)
                    total_bytes_read += len(extra_hb)
                    head_buf += extra_hb
            first_obj = inspect_first_line(head_buf)
            if sw == 2:
                if not is_own_codex_meta(first_obj):
                    continue
            else:
                if isinstance(first_obj, dict) and bool(first_obj.get("isSidechain")):
                    continue

            head_ts = None
            if isinstance(first_obj, dict):
                head_ts = parse_ts_ms(first_obj.get("timestamp"))
                if head_ts is None and sw == 2 and isinstance(first_obj.get("payload"), dict):
                    head_ts = parse_ts_ms(first_obj["payload"].get("timestamp"))

            if fsize <= len(head_buf):
                tail_buf = head_buf
                cut_partial = False
            elif fsize <= MAX_RECORD_BYTES:
                rem = fsize - len(head_buf)
                if total_bytes_read + rem > MAX_TOTAL_BYTES:
                    break
                rest = f.read(rem)
                total_bytes_read += len(rest)
                tail_buf = head_buf + rest
                cut_partial = False
            else:
                if total_bytes_read + MAX_RECORD_BYTES > MAX_TOTAL_BYTES:
                    break
                f.seek(max(0, fsize - MAX_RECORD_BYTES), 0)
                tail_buf = f.read(MAX_RECORD_BYTES)
                total_bytes_read += len(tail_buf)
                cut_partial = True
    except Exception:
        continue

    selected_count += 1
    opaque_num = selected_count

    if cut_partial:
        nl = tail_buf.find(b"\n")
        if nl < 0:
            continue
        tail_buf = tail_buf[nl + 1:]

    raw_lines = tail_buf.splitlines()
    if sw == 1:
        turns, questions = parse_claude_lines(raw_lines)
    else:
        turns, questions = parse_codex_lines(raw_lines)

    if not turns and not questions:
        continue

    event_times = [t["at_ms"] for t in turns] + list(questions)
    mtime_ms = max(946684800000, int(mtime * 1000))
    rec_start = head_ts if head_ts is not None else (min(event_times) if event_times else mtime_ms)
    tail_last = extract_last_ts_ms(raw_lines)
    rec_last = max(
        rec_start,
        tail_last if tail_last is not None else 0,
        max(event_times) if event_times else 0,
    )

    matched_pid = pid_by_realpath.get(rp, 0)
    turns_s = (
        ",".join(
            f"{t['at_ms']}:{t['dur_ms'] if t['dur_ms'] is not None else '-'}"
            for t in turns
        )
        if turns
        else "-"
    )
    quest_s = ",".join(str(q) for q in questions) if questions else "-"
    sys.stdout.write(f"{opaque_num} {sw} {matched_pid} {rec_start} {rec_last} {turns_s} {quest_s}\n")
PY
fi
exit 0
`.trim();

/**
 * Strictly validates and parses numeric-only `stdout` lines emitted by `AGENT_AWAY_SH_SCRIPT`.
 * Rejects any line containing unexpected tokens or out-of-range timestamps.
 */
export function parseAgentAwayStdout(stdout: string): readonly ParsedAwayScriptRecord[] {
  const out: ParsedAwayScriptRecord[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || !STRICT_AWAY_LINE_RE.test(line)) {
      continue;
    }
    const parts = line.split(' ');
    if (parts.length !== 7) continue;
    const [ordRaw, swRaw, pidRaw, startRaw, lastRaw, turnsRaw, questRaw] = parts;
    if (!(ordRaw && swRaw && pidRaw && startRaw && lastRaw && turnsRaw && questRaw)) continue;

    const opaqueOrdinal = Number(ordRaw);
    const matchedPidNum = Number(pidRaw);
    const recordAtMs = Number(startRaw);
    const lastAtMs = Number(lastRaw);
    if (
      !(
        isPositiveSafeInt(opaqueOrdinal) &&
        isNonNegativeSafeInt(matchedPidNum) &&
        isValidEpochMs(recordAtMs) &&
        isValidEpochMs(lastAtMs)
      )
    ) {
      continue;
    }

    const software: HistoryAfterwardsSoftware | null =
      swRaw === '1' ? 'claude-code' : swRaw === '2' ? 'codex' : null;
    if (software === null) continue;

    const turns: HistoryAfterwardsTurn[] = [];
    if (turnsRaw !== '-') {
      for (const item of turnsRaw.split(',')) {
        const [atStr, durStr] = item.split(':');
        if (!(atStr && durStr)) continue;
        const atMs = Number(atStr);
        if (!isValidEpochMs(atMs)) continue;
        const durationMs = durStr === '-' ? null : Number(durStr);
        if (durationMs !== null && !isNonNegativeSafeInt(durationMs)) continue;
        turns.push({ atMs, durationMs });
      }
    }

    const questions: number[] = [];
    if (questRaw !== '-') {
      for (const qStr of questRaw.split(',')) {
        const qAt = Number(qStr);
        if (isValidEpochMs(qAt)) {
          questions.push(qAt);
        }
      }
    }

    if (turns.length === 0 && questions.length === 0) continue;

    out.push({
      opaqueOrdinal,
      software,
      matchedPid: matchedPidNum > 0 ? matchedPidNum : null,
      recordAtMs,
      lastAtMs: Math.max(recordAtMs, lastAtMs),
      turns,
      questions,
    });
  }
  return out;
}

/**
 * Splits parsed 24-hour script records for one machine across local calendar days,
 * attaching live Herdr terminal addresses where matched and marking non-running
 * records as `'ended'` without inventing any name.
 */
export function buildAwayHistoryDayDeltas(
  machineKey: string | null,
  parsedRecords: readonly ParsedAwayScriptRecord[],
  liveByPid: ReadonlyMap<number, AwayLivePidBinding>,
): readonly HistoryDayRecord[] {
  const byDate = new Map<string, HistoryAfterwardsRecord[]>();

  for (const rec of parsedRecords) {
    const binding = rec.matchedPid !== null ? liveByPid.get(rec.matchedPid) : undefined;
    const parsedAddr =
      binding !== undefined ? parseHistoryAgentAddress(binding.address, binding.createdMs) : null;
    const machine = parsedAddr !== null ? parsedAddr.machine : machineKey;
    const terminal = parsedAddr !== null ? parsedAddr.terminal : null;
    const startMs = parsedAddr !== null ? parsedAddr.startMs : null;
    const state = terminal !== null ? 'live' : 'ended';

    const turnsByDate = new Map<string, HistoryAfterwardsTurn[]>();
    for (const turn of rec.turns) {
      const dateKey = formatLocalDateKey(turn.atMs);
      const list = turnsByDate.get(dateKey);
      if (list !== undefined) list.push(turn);
      else turnsByDate.set(dateKey, [turn]);
    }

    const questionsByDate = new Map<string, number[]>();
    for (const qAt of rec.questions) {
      const dateKey = formatLocalDateKey(qAt);
      const list = questionsByDate.get(dateKey);
      if (list !== undefined) list.push(qAt);
      else questionsByDate.set(dateKey, [qAt]);
    }

    const dates = new Set<string>([...turnsByDate.keys(), ...questionsByDate.keys()]);
    for (const dateKey of dates) {
      const dayTurns = turnsByDate.get(dateKey) ?? [];
      const dayQuestions = questionsByDate.get(dateKey) ?? [];
      if (dayTurns.length === 0 && dayQuestions.length === 0) continue;
      const entry: HistoryAfterwardsRecord = {
        machine,
        software: rec.software,
        state,
        terminal,
        startMs,
        recordAtMs: rec.recordAtMs,
        lastAtMs: rec.lastAtMs,
        turns: dayTurns,
        questions: dayQuestions,
      };
      const list = byDate.get(dateKey);
      if (list !== undefined) list.push(entry);
      else byDate.set(dateKey, [entry]);
    }
  }

  const deltas: HistoryDayRecord[] = [];
  for (const [date, readAfterwards] of [...byDate.entries()].sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0,
  )) {
    deltas.push({
      ...createEmptyDayRecord(date),
      readAfterwards,
    });
  }
  return deltas;
}

/**
 * Coordinates 24-hour retroactive session-record reads under the same opt-in switch:
 * - Runs once when the window becomes visible after more than 15 minutes (including
 *   initial open while enabled or switching on).
 * - Enforces a strict 15-minute minimum interval between passes.
 * - Never runs during continuous active use every 30 seconds.
 */
export class AgentAwayPoller {
  private readonly deps: AgentAwayPollerDeps;
  private readonly createdMsByAddress = new Map<string, number>();
  private lastVisibleAtMs: number | null = null;
  private lastRunAtMs: number | null = null;
  private dueFromVisibility = true;
  private dueFromSwitchOn = false;
  private hasCheckedInitialConfig = false;
  private lastObservedEnabled = false;
  private inFlight = false;
  private activeWork: Promise<void> | null = null;
  private closed = false;
  private gen = 0;

  constructor(deps: AgentAwayPollerDeps) {
    this.deps = deps;
  }

  waitForIdle(): Promise<void> {
    return this.activeWork ?? Promise.resolve();
  }

  /**
   * Observes current window visibility on periodic ticks so absences longer than
   * 15 minutes arm a single retroactive read when the window returns.
   */
  noteVisibility(visible: boolean, nowMs = this.deps.now()): void {
    if (this.closed || this.deps.isChecking() || this.deps.isDemoMode()) return;
    if (!visible) return;
    if (
      this.lastVisibleAtMs !== null &&
      nowMs - this.lastVisibleAtMs > AGENT_AWAY_IDLE_THRESHOLD_MS
    ) {
      this.dueFromVisibility = true;
    }
    this.lastVisibleAtMs = nowMs;
  }

  /** Arms a single retroactive read (subject to the 15-minute cap) when switched on. */
  onUsageSwitchedOn(input: LiveInput, host?: FactoryLoaderHost): void {
    if (this.closed) return;
    this.lastObservedEnabled = true;
    this.hasCheckedInitialConfig = true;
    this.dueFromSwitchOn = true;
    if (host !== undefined) {
      this.maybePoll(input, host);
    }
  }

  /** Resets observed-enabled tracking when the user switches token and session reading off. */
  onUsageSwitchedOff(): void {
    if (this.closed) return;
    this.gen += 1;
    this.lastObservedEnabled = false;
    this.hasCheckedInitialConfig = true;
    this.dueFromSwitchOn = false;
    this.dueFromVisibility = false;
  }

  /**
   * Checks whether a retroactive 24-hour read is due on return from >15 minutes away
   * (or initial open / switch-on) and spawns it at most once every 15 minutes.
   */
  maybePoll(input: LiveInput, host: FactoryLoaderHost): boolean {
    if (
      this.closed ||
      this.inFlight ||
      this.deps.isChecking() ||
      this.deps.isDemoMode() ||
      !this.deps.isVisible()
    ) {
      return false;
    }

    const nowMs = this.deps.now();
    this.noteVisibility(true, nowMs);

    const knownEnabled = this.deps.getKnownEnabled?.() ?? null;
    if (knownEnabled !== null) {
      this.hasCheckedInitialConfig = true;
      if (knownEnabled && !this.lastObservedEnabled) {
        this.dueFromSwitchOn = true;
      }
      this.lastObservedEnabled = knownEnabled;
      if (!knownEnabled) {
        this.dueFromVisibility = false;
        this.dueFromSwitchOn = false;
        return false;
      }
    }

    const needsInitialConfigLoad = knownEnabled === null && !this.hasCheckedInitialConfig;
    if (!(this.dueFromVisibility || this.dueFromSwitchOn || needsInitialConfigLoad)) {
      return false;
    }

    if (
      !needsInitialConfigLoad &&
      this.lastRunAtMs !== null &&
      nowMs - this.lastRunAtMs < AGENT_AWAY_MIN_INTERVAL_MS
    ) {
      // Suppressed by the 15-minute ceiling; clear trigger so it never fires mid-use on a 30s tick.
      this.dueFromVisibility = false;
      this.dueFromSwitchOn = false;
      return false;
    }

    const passGen = this.gen;
    this.inFlight = true;
    host.spawn(async (asyncHost) => {
      const work = this.executePass(input, passGen, asyncHost).finally(() => {
        if (this.gen === passGen) {
          this.inFlight = false;
        }
        if (this.activeWork === work) {
          this.activeWork = null;
        }
      });
      this.activeWork = work;
      await work;
    });
    return true;
  }

  close(): void {
    this.closed = true;
    this.gen += 1;
  }

  private async executePass(
    input: LiveInput,
    passGen: number,
    host: FactoryLoaderHost,
  ): Promise<void> {
    const knownEnabled = this.deps.getKnownEnabled?.() ?? null;
    const enabled = knownEnabled !== null ? knownEnabled : await loadAgentUsageEnabled(this.deps);
    if (this.closed || this.gen !== passGen) return;

    this.hasCheckedInitialConfig = true;
    if (enabled && !this.lastObservedEnabled) {
      this.dueFromSwitchOn = true;
    }
    this.lastObservedEnabled = enabled;

    if (!enabled) {
      this.dueFromVisibility = false;
      this.dueFromSwitchOn = false;
      return;
    }

    const nowMs = this.deps.now();
    const shouldRun = this.dueFromVisibility || this.dueFromSwitchOn;
    this.dueFromVisibility = false;
    this.dueFromSwitchOn = false;
    if (!shouldRun) return;
    if (this.lastRunAtMs !== null && nowMs - this.lastRunAtMs < AGENT_AWAY_MIN_INTERVAL_MS) {
      return;
    }

    this.lastRunAtMs = nowMs;
    const machines = await this.resolveMachinesAndPids(input, passGen);
    if (this.closed || this.gen !== passGen || machines.length === 0) return;

    const savedDays = await runAgentAwayPass(
      machines,
      this.deps,
      () => this.closed || this.gen !== passGen,
    );
    if (this.closed || this.gen !== passGen) return;
    if (savedDays > 0) {
      this.deps.onSavedDays?.(savedDays);
      host.notify();
    }
  }

  private async resolveMachinesAndPids(
    input: LiveInput,
    passGen: number,
  ): Promise<readonly AwayMachineExecInput[]> {
    const unavailableMachines = new Set<string | null>();
    const readyMachineByKey = new Map<string, string | null>();

    if (input.machines.length === 0) {
      readyMachineByKey.set(machineIdOf(null), null);
    } else {
      for (const m of input.machines) {
        if (m.layout === 'unavailable' || m.layout === 'loading') {
          unavailableMachines.add(m.name);
        } else {
          readyMachineByKey.set(machineIdOf(m.name), m.name);
        }
      }
    }

    const agentAddresses = new Set<string>(input.agents.map((a) => a.address));
    const seenAddresses = new Set<string>();
    const liveTargets: Array<{
      readonly address: string;
      readonly machineKey: string | null;
      readonly createdMs: number | null;
      readonly foregroundPid: number | null;
    }> = [];

    for (const term of input.terminals) {
      if (seenAddresses.has(term.address)) continue;
      seenAddresses.add(term.address);
      if (term.state === 'finished') continue;
      const isAgent = isLiveTerminalState(term.state)
        ? term.status !== null
        : agentAddresses.has(term.address);
      if (!isAgent) continue;
      const machineKey = machineKeyFromAddress(term.address);
      if (unavailableMachines.has(machineKey)) continue;
      readyMachineByKey.set(machineIdOf(machineKey), machineKey);
      liveTargets.push({
        address: term.address,
        machineKey,
        createdMs: term.createdMs ?? null,
        foregroundPid: term.foregroundPid ?? term.pid ?? null,
      });
    }

    for (const agent of input.agents) {
      if (seenAddresses.has(agent.address)) continue;
      seenAddresses.add(agent.address);
      const machineKey = machineKeyFromAddress(agent.address);
      if (unavailableMachines.has(machineKey)) continue;
      readyMachineByKey.set(machineIdOf(machineKey), machineKey);
      liveTargets.push({
        address: agent.address,
        machineKey,
        createdMs: null,
        foregroundPid: null,
      });
    }

    const pidsByMachineId = new Map<string, Map<number, AwayLivePidBinding>>();
    for (const bKey of readyMachineByKey.keys()) {
      pidsByMachineId.set(bKey, new Map());
    }

    for (const target of liveTargets) {
      if (this.closed || this.gen !== passGen) return [];
      const localWindows = target.machineKey === null && this.deps.localPlatform() === 'windows';
      if (localWindows) continue;

      let createdMs =
        target.createdMs ??
        this.deps.getKnownCreatedMs?.(target.address) ??
        this.createdMsByAddress.get(target.address) ??
        null;
      let fgPid = target.foregroundPid;

      if (createdMs === null || fgPid === null) {
        try {
          const res = await this.deps.hc(['get', target.address, '--json']);
          if (res.code === 0 && res.stdout.trim().length > 0) {
            const meta: HcTerminalMeta = parseHcGetTerminalMeta(res.stdout);
            if (createdMs === null && meta.createdMs !== null) {
              createdMs = meta.createdMs;
            }
            if (fgPid === null && meta.foregroundPid !== null) {
              fgPid = meta.foregroundPid;
            }
          }
        } catch {
          // Unreachable terminal remains unmatched; its disk record can still recover as ended.
        }
      }
      if (this.closed || this.gen !== passGen) return [];

      if (createdMs !== null) {
        this.createdMsByAddress.set(target.address, createdMs);
      }

      if (fgPid !== null) {
        const bKey = machineIdOf(target.machineKey);
        const pidMap = pidsByMachineId.get(bKey);
        if (pidMap !== undefined && !pidMap.has(fgPid)) {
          pidMap.set(fgPid, { address: target.address, createdMs });
        }
      }
    }

    const out: AwayMachineExecInput[] = [];
    for (const [bKey, machineKey] of readyMachineByKey.entries()) {
      if (machineKey === null && this.deps.localPlatform() === 'windows') continue;
      out.push({
        machineKey,
        liveByPid: pidsByMachineId.get(bKey) ?? new Map(),
      });
    }
    return out;
  }
}

async function runAgentAwayPass(
  machines: readonly AwayMachineExecInput[],
  deps: RunAgentAwayDeps,
  isCancelled?: () => boolean,
): Promise<number> {
  const allDeltas: HistoryDayRecord[] = [];

  for (const target of machines) {
    if (isCancelled?.()) return 0;
    if (target.machineKey === null && deps.localPlatform() === 'windows') {
      continue;
    }
    const pidArgs = [...target.liveByPid.keys()].map((pid) => String(pid));
    let stdout = '';
    try {
      const res = await deps.exec('sh', ['-c', AGENT_AWAY_SH_SCRIPT, ...pidArgs], {
        on: target.machineKey,
        timeout: AGENT_AWAY_DEADLINE_MS,
      });
      if (res.code === 0 && res.stdout.length > 0) {
        stdout = res.stdout;
      }
    } catch {
      // Windows or unreachable machine -> skip cleanly.
      continue;
    }
    if (isCancelled?.()) return 0;
    if (stdout.length === 0) continue;

    const parsed = parseAgentAwayStdout(stdout);
    if (parsed.length === 0) continue;
    allDeltas.push(...buildAwayHistoryDayDeltas(target.machineKey, parsed, target.liveByPid));
  }

  if (allDeltas.length === 0 || isCancelled?.()) return 0;

  const nowMs = deps.now();
  const recentObserved = await deps.loadRecentHistory(nowMs, 3);
  if (isCancelled?.()) return 0;

  const crossDaySpans: HistoryCoverageSpan[] = [];
  const crossDayChanges: HistoryAgentChange[] = [];
  for (const rec of recentObserved) {
    crossDaySpans.push(...rec.spans);
    crossDayChanges.push(...rec.changes);
  }

  const combinedByDate = new Map<string, HistoryAfterwardsRecord[]>();
  for (const delta of allDeltas) {
    const filtered = filterAfterwardsAgainstObserved(
      delta.readAfterwards ?? [],
      crossDaySpans,
      crossDayChanges,
    );
    if (filtered.length === 0) continue;
    const list = combinedByDate.get(delta.date);
    if (list !== undefined) list.push(...filtered);
    else combinedByDate.set(delta.date, [...filtered]);
  }

  let savedDays = 0;
  for (const [date, readAfterwards] of [...combinedByDate.entries()].sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0,
  )) {
    if (isCancelled?.()) break;
    const res = await deps.mergeAndSaveHistoryDay({
      ...createEmptyDayRecord(date),
      readAfterwards,
    });
    if (res.saved) {
      savedDays += 1;
    }
  }
  return savedDays;
}
