/**
 * Opt-in live agent token, context, and terminal-age reader for Simian Space.
 *
 * Off by default (`data/simian-space/agent-usage.json` -> `{"version":1,"enabled":false}`).
 * When switched on and the window is visible in Live mode, polls at most once every
 * 30 seconds per connected non-Windows machine via one `exec('sh', ['-c', script, ...pids], { on: machine })`.
 *
 * All record lookup and tail filtering happen inside the target machine's `sh` script:
 * - Reads at most the final 256 KB of a matched Claude Code or Codex `.jsonl` record.
 * - Verifies `procStart` against the running process before trusting Claude session files.
 * - Identifies a Codex terminal's own `rollout-*.jsonl` from its first line (at most 64 KB:
 *   `session_meta` with a string `source` and no `parent_thread_id`), counting sub-agent
 *   rollout files held open by child processes only toward the 5-minute output rate.
 * - Deduplicates Claude `requestId` lines and treats `isSidechain` lines as rate-only.
 * - Emits exclusively integer timestamps and token counts (`stdout`), silencing `stderr`,
 *   so conversation text never reaches the mod, any file, or any log.
 */

import { formatTokens } from '../model/format/agent.ts';
import type { AgentUsageStatusInput } from '../model/format/usage.ts';
import { isNonNegativeSafeInt, isPositiveSafeInt, isRecord } from '../model/guards.ts';
import { createEmptyDayRecord } from '../model/history/record.ts';
import { formatLocalDateKey } from '../model/history/time.ts';
import {
  type HistoryDayRecord,
  type HistoryTalk,
  isValidTalkAddress,
  resolveTalkSenderAddress,
} from '../model/history/types.ts';
import { machineIdOf, machineKeyFromAddress } from '../model/live/draft.ts';
import { isLiveTerminalState } from '../model/live/parse.ts';
import { isValidEpochMs } from '../model/time.ts';
import type { LiveBodyUsageOverlay, LiveInput, TalkReceiverCoverage } from '../model/types.ts';
import type { FactoryLoaderHost } from './factory-loader.ts';

export const AGENT_USAGE_CONFIG_REL_PATH = 'data/simian-space/agent-usage.json';
export const AGENT_USAGE_CONFIG_VERSION = 1;
export const AGENT_USAGE_POLL_INTERVAL_MS = 30_000;
export const AGENT_USAGE_RATE_WINDOW_MS = 300_000;
export const AGENT_USAGE_TAIL_BYTES = 262_144;
export const AGENT_USAGE_MAX_RECORD_BYTES = 8 * 1024 * 1024;
export const AGENT_USAGE_MAX_TOTAL_BYTES = 64 * 1024 * 1024;
export const AGENT_USAGE_FIRST_LINE_BYTES = 65_536;

const AGENT_USAGE_TALK_WINDOW_MS = 24 * 60 * 60_000;
const FUTURE_SKEW_TOLERANCE_MS = 60_000;
const STRICT_USAGE_LINE_RE =
  /^\d+ (?:-|\d+) (?:-|\d+) (?:-|\d+) (?:-|\d+:\d+(?::(?:-|\d+):(?:-|\d+))?(?:,\d+:\d+(?::(?:-|\d+):(?:-|\d+))?)*)(?: (?:-|\d+:(?:\?|(?:[A-Za-z0-9._-]{1,64}\/)?t[0-9a-z]{1,8})(?:,\d+:(?:\?|(?:[A-Za-z0-9._-]{1,64}\/)?t[0-9a-z]{1,8}))*)(?: (?:0|1))?)?$/;

export interface UsageExecResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

export interface RecentAnswerTokens {
  readonly atMs: number;
  readonly outputTokens: number;
  readonly newInputTokens: number | null;
  readonly cachedInputTokens: number | null;
}

interface ParsedRawTalk {
  readonly atMs: number;
  /** Validated sender address (`t6` or `machine/t6`), or `null` for `"sender unknown"`. */
  readonly rawSender: string | null;
}

export interface ParsedPidUsageRecord {
  readonly pid: number;
  readonly latestAtMs: number | null;
  readonly contextUsed: number | null;
  readonly contextCapacity: number | null;
  readonly recentAnswers: readonly RecentAnswerTokens[];
  readonly recentTalks?: readonly ParsedRawTalk[];
  /** False when the 5-minute window hit the 8 MB per-record or 64 MB per-machine cap before an older line. */
  readonly windowCovered?: boolean;
}

export interface HcTerminalMeta {
  readonly createdMs: number | null;
  readonly foregroundPid: number | null;
}

export interface AgentUsagePollerDeps {
  readonly appHome: () => string;
  readonly isChecking: () => boolean;
  readonly isVisible: () => boolean;
  readonly isDemoMode: () => boolean;
  readonly localPlatform: () => 'linux' | 'macos' | 'windows' | null;
  readonly readTextFile: (path: string) => Promise<string | null>;
  readonly writeTextFile?: (path: string, text: string, expected: string | null) => Promise<null>;
  readonly hc: (args: string[]) => Promise<UsageExecResult>;
  readonly exec: (
    command: string,
    args?: string[],
    options?: { cwd?: string; on?: string | null; timeout?: number },
  ) => Promise<UsageExecResult>;
  readonly now: () => number;
  readonly pollIntervalMs?: number;
  readonly loadRecentHistory?: (
    nowMs: number,
    days: number,
  ) => Promise<readonly HistoryDayRecord[]>;
  readonly mergeAndSaveHistoryDay?: (
    delta: HistoryDayRecord,
  ) => Promise<{ readonly saved: boolean }>;
}

/**
 * Self-contained POSIX `sh` filter script executed on each non-Windows machine.
 * Prints strictly `<pid> <latestAtMs> <contextUsed|-> <contextWindow|-> <tsMs:outTok,...|->`
 * per matched PID and silences `stderr`.
 */
export const AGENT_USAGE_SH_SCRIPT = String.raw`
[ "$OS" = "Windows_NT" ] && exit 0
case "$(uname -s 2>/dev/null)" in
  Linux|Darwin) ;;
  *) exit 0 ;;
esac
case "$0" in
  ''|*[!0-9]*) ;;
  *) set -- "$0" "$@" ;;
esac
[ "$#" -eq 0 ] && exit 0

if command -v python3 >/dev/null 2>&1; then
  python3 - "$@" 2>/dev/null <<'PY'
import datetime, glob, hashlib, json, os, re, subprocess, sys, time

BLOCK_BYTES = 262144
MAX_RECORD_BYTES = 8388608
MAX_TOTAL_BYTES = 67108864
FIRST_LINE_BYTES = 65536
SAFE_SID_RE = re.compile(r"^[A-Za-z0-9._-]+$")
ROLLOUT_RE = re.compile(r"^rollout-.*\.jsonl$")
TALK_ADDR_RE = re.compile(r"^(?:[A-Za-z0-9._-]{1,64}/)?t[0-9a-z]{1,8}$")
TALK_WRAP_RE = re.compile(r"(?:\s+|<(?:/)?pasted_content\b[^>]*>|\[(?:Pasted[^\]]*|Image #\d+)\])+")
TALK_HC_OPEN_RE = re.compile(r"<hc(\s+[^>]*?)?>")
TALK_FROM_ATTR_RE = re.compile(r"""\bfrom=(?:"([^"]*)"|'([^']*)')""")
FAST_TS_STR_RE = re.compile(rb'"timestamp"\s*:\s*"([^"]{10,40})"')
FAST_TS_NUM_RE = re.compile(rb'"timestamp"\s*:\s*(\d{10,16})')
PROC_ROOT = os.environ.get("SIMIAN_PROC_ROOT") or "/proc"
HAS_PROC = os.path.isdir(PROC_ROOT)
IS_DARWIN = sys.platform == "darwin" and not HAS_PROC

try:
    NOW_MS = int(os.environ["SIMIAN_NOW_MS"]) if os.environ.get("SIMIAN_NOW_MS") else int(time.time() * 1000)
except Exception:
    NOW_MS = int(time.time() * 1000)
CUTOFF_MS = NOW_MS - 330000
TALK_CUTOFF_MS = NOW_MS - 86400000
MAX_TS_MS = NOW_MS + 60000
TALK_ECHO_DEDUP_MS = 1800000
total_bytes_read = 0

def nonneg_int(v):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return 0
    n = int(v)
    return n if n >= 0 else 0

def nonneg_int_or_none(v):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    n = int(v)
    return n if n >= 0 else None

def pos_int_or_none(v):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    n = int(v)
    return n if n > 0 else None

def has_num(d, keys):
    for k in keys:
        v = d.get(k)
        if not isinstance(v, bool) and isinstance(v, (int, float)):
            return True
    return False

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

def extract_block_first_ts(complete_part):
    pos = 0
    limit = len(complete_part)
    checked = 0
    while pos < limit and checked < 16:
        nl = complete_part.find(b"\n", pos)
        ln = complete_part[pos:nl] if nl >= 0 else complete_part[pos:]
        pos = nl + 1 if nl >= 0 else limit
        s_raw = ln.strip()
        if not s_raw.startswith(b"{"):
            continue
        checked += 1
        ms = FAST_TS_STR_RE.search(s_raw)
        if ms is not None:
            ts = parse_ts_ms(ms.group(1).decode("ascii", "replace"))
            if ts is not None:
                return ts
        mn = FAST_TS_NUM_RE.search(s_raw)
        if mn is not None:
            try:
                ts = parse_ts_ms(int(mn.group(1)))
                if ts is not None:
                    return ts
            except Exception:
                pass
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

def read_backward_window(path):
    global total_bytes_read
    try:
        with open(path, "rb") as f:
            f.seek(0, 2)
            sz = f.tell()
            if sz <= 0:
                return [], True
            end = sz
            rec_read = 0
            right_tail = b""
            chunks_rev = []
            covered = False
            while end > 0:
                allow = min(
                    BLOCK_BYTES,
                    MAX_RECORD_BYTES - rec_read,
                    MAX_TOTAL_BYTES - total_bytes_read,
                    end,
                )
                if allow <= 0:
                    break
                start = end - allow
                f.seek(start, 0)
                buf = f.read(allow)
                got = len(buf)
                if got <= 0:
                    break
                rec_read += got
                total_bytes_read += got
                end = start
                combined = buf + right_tail
                if start > 0:
                    nl = combined.find(b"\n")
                    if nl < 0:
                        right_tail = combined
                        continue
                    right_tail = combined[:nl + 1]
                    complete_part = combined[nl + 1:]
                else:
                    right_tail = b""
                    complete_part = combined
                if complete_part:
                    chunks_rev.append(complete_part)
                if start == 0:
                    covered = True
                    break
                first_ts = extract_block_first_ts(complete_part)
                if first_ts is not None and first_ts < CUTOFF_MS:
                    covered = True
                    break
            if not chunks_rev:
                return [], covered
            chunks_rev.reverse()
            return b"".join(chunks_rev).splitlines(), covered
    except Exception:
        return [], True

def find_claude_record(pid, live_start):
    home = os.path.expanduser("~")
    for sess_path in sorted(glob.glob(os.path.join(home, ".claude*", "sessions", f"{pid}.json"))):
        try:
            with open(sess_path, "r", encoding="utf-8", errors="replace") as f:
                sess = json.load(f)
            if not isinstance(sess, dict):
                continue
            if int(sess.get("pid")) != pid:
                continue
            rec_start = str(sess.get("procStart") or "").strip()
            if not rec_start or rec_start != live_start:
                continue
            sid = str(sess.get("sessionId") or "").strip()
            if not sid or not SAFE_SID_RE.match(sid):
                continue
            claude_dir = os.path.dirname(os.path.dirname(sess_path))
            candidates = glob.glob(os.path.join(claude_dir, "projects", "*", f"{sid}.jsonl"))
            candidates = [c for c in candidates if os.path.isfile(c)]
            if not candidates:
                continue
            candidates.sort(key=lambda p: os.path.getmtime(p), reverse=True)
            return candidates[0]
        except Exception:
            continue
    return None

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

PPID_CACHE = None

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

def is_own_codex_rollout(path):
    try:
        with open(path, "rb") as f:
            buf = f.read(FIRST_LINE_BYTES)
        if not buf:
            return False
        nl = buf.find(b"\n")
        raw = buf[:nl] if nl >= 0 else buf
        s = raw.decode("utf-8", "replace").strip()
        if not s.startswith("{"):
            return False
        obj = json.loads(s)
        if not isinstance(obj, dict) or obj.get("type") != "session_meta":
            return False
        payload = obj.get("payload")
        if not isinstance(payload, dict):
            return False
        src = payload.get("source")
        return isinstance(src, str) and bool(src.strip()) and payload.get("parent_thread_id") is None
    except Exception:
        return False

def find_codex_records(pid):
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
    sub_paths = []
    for candidate in sorted(found):
        if is_own_codex_rollout(candidate):
            own_paths.append(candidate)
        else:
            sub_paths.append(candidate)
    if len(own_paths) != 1:
        return None
    return (own_paths[0], sub_paths)

def extract_opening_hc_talks(text):
    if not isinstance(text, str) or "<hc" not in text:
        return []
    found = []
    pos = 0
    n = len(text)
    while pos < n:
        mw = TALK_WRAP_RE.match(text, pos)
        if mw is not None:
            pos = mw.end()
        mt = TALK_HC_OPEN_RE.match(text, pos)
        if mt is None:
            break
        close_idx = text.find("</hc>", mt.end())
        block_end = close_idx + 5 if close_idx >= 0 else n
        attrs = mt.group(1) or ""
        mf = TALK_FROM_ATTR_RE.search(attrs)
        if mf is not None:
            raw_val = (mf.group(1) if mf.group(1) is not None else (mf.group(2) or "")).strip()
            tok0 = raw_val.split()[0] if raw_val else ""
            sender = tok0 if TALK_ADDR_RE.match(tok0) else "?"
            digest = hashlib.sha256(text[pos:block_end].encode("utf-8", "replace")).hexdigest()
            found.append((sender, digest))
        pos = block_end
    return found

def extract_claude_opening_text(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        for blk in content:
            if not isinstance(blk, dict):
                continue
            bt = blk.get("type")
            if bt == "image":
                continue
            if bt == "text" and isinstance(blk.get("text"), str):
                return blk["text"]
            return None
    return None

def extract_codex_opening_text(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        for blk in content:
            if not isinstance(blk, dict):
                continue
            bt = blk.get("type")
            if bt in ("input_image", "image"):
                continue
            if bt in ("input_text", "text") and isinstance(blk.get("text"), str):
                return blk["text"]
            return None
    return None

def add_deduped_talk(talk_buckets, ts_ms, sender, digest, merge_window_ms):
    if ts_ms is None or not (TALK_CUTOFF_MS <= ts_ms <= MAX_TS_MS):
        return
    key = (sender, digest)
    slots = talk_buckets.setdefault(key, [])
    for idx, prev_ts in enumerate(slots):
        if abs(ts_ms - prev_ts) <= merge_window_ms:
            if ts_ms < prev_ts:
                slots[idx] = ts_ms
            return
    slots.append(ts_ms)

def finalize_talks(talk_buckets):
    out = []
    for (sender, _digest), slots in talk_buckets.items():
        for ts_ms in slots:
            out.append((ts_ms, sender))
    out.sort(key=lambda item: (item[0], item[1]))
    return out

def parse_claude_tail(path):
    entries = {}
    talk_buckets = {}
    raw_lines, covered = read_backward_window(path)
    for idx, raw in enumerate(raw_lines):
        has_usage = b'"usage"' in raw
        has_hc = ((b"<hc" in raw) or (b"\\u003chc" in raw)) and ((b'"user"' in raw) or (b"queue-operation" in raw))
        if not (has_usage or has_hc):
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
        sidechain = bool(obj.get("isSidechain"))
        if not sidechain and has_hc:
            otype = obj.get("type")
            if otype == "user":
                umsg = obj.get("message")
                cand = extract_claude_opening_text(umsg.get("content")) if isinstance(umsg, dict) else None
                if cand and "<hc" in cand:
                    uts = parse_ts_ms(obj.get("timestamp"))
                    for sender, digest in extract_opening_hc_talks(cand):
                        add_deduped_talk(talk_buckets, uts, sender, digest, TALK_ECHO_DEDUP_MS)
            elif otype == "queue-operation" and obj.get("operation") in (None, "enqueue"):
                cand = extract_claude_opening_text(obj.get("content"))
                if cand and "<hc" in cand:
                    qts = parse_ts_ms(obj.get("timestamp"))
                    for sender, digest in extract_opening_hc_talks(cand):
                        add_deduped_talk(talk_buckets, qts, sender, digest, TALK_ECHO_DEDUP_MS)
        if not has_usage:
            continue
        msg = obj.get("message")
        usage = msg.get("usage") if isinstance(msg, dict) else obj.get("usage")
        if not isinstance(usage, dict):
            continue
        if not has_num(usage, ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens", "output_tokens")):
            continue
        ts_ms = parse_ts_ms(obj.get("timestamp"))
        if ts_ms is None:
            continue
        in_v = nonneg_int_or_none(usage.get("input_tokens"))
        cc_v = nonneg_int_or_none(usage.get("cache_creation_input_tokens"))
        cr_v = nonneg_int_or_none(usage.get("cache_read_input_tokens"))
        new_in = (in_v or 0) + (cc_v or 0) if (in_v is not None or cc_v is not None) else None
        cached_in = cr_v
        ctx_tok = (in_v or 0) + (cc_v or 0) + (cr_v or 0)
        out_tok = nonneg_int(usage.get("output_tokens"))
        win = pos_int_or_none(obj.get("model_context_window")) or pos_int_or_none(usage.get("model_context_window"))
        rid = obj.get("requestId")
        key = ("req", rid.strip()) if isinstance(rid, str) and rid.strip() else ("idx", idx)
        prev = entries.get(key)
        if prev is None:
            entries[key] = {
                "ts_ms": ts_ms,
                "ctx_tok": ctx_tok,
                "out_tok": out_tok,
                "new_in": new_in,
                "cached_in": cached_in,
                "sidechain": sidechain,
                "win": win,
            }
        else:
            if ts_ms > prev["ts_ms"]:
                prev["ts_ms"] = ts_ms
            if ctx_tok >= prev["ctx_tok"]:
                prev["ctx_tok"] = ctx_tok
            if out_tok > prev["out_tok"]:
                prev["out_tok"] = out_tok
            if new_in is not None and (prev["new_in"] is None or new_in >= prev["new_in"]):
                prev["new_in"] = new_in
            if cached_in is not None and (prev["cached_in"] is None or cached_in >= prev["cached_in"]):
                prev["cached_in"] = cached_in
            prev["sidechain"] = prev["sidechain"] or sidechain
            if win is not None:
                prev["win"] = win
    return list(entries.values()), finalize_talks(talk_buckets), covered

def parse_codex_tail(path, sidechain=False):
    entries = {}
    talk_buckets = {}
    raw_lines, covered = read_backward_window(path)
    for idx, raw in enumerate(raw_lines):
        has_tok = b"token_count" in raw
        has_hc = (not sidechain) and (b"response_item" in raw) and (b'"user"' in raw) and ((b"<hc" in raw) or (b"\\u003chc" in raw))
        if not (has_tok or has_hc):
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
        payload = obj.get("payload")
        if not isinstance(payload, dict):
            continue
        if has_hc and obj.get("type") == "response_item":
            if payload.get("type") == "message" and payload.get("role") == "user":
                cand = extract_codex_opening_text(payload.get("content"))
                if cand and "<hc" in cand:
                    mts = parse_ts_ms(obj.get("timestamp"))
                    for sender, digest in extract_opening_hc_talks(cand):
                        add_deduped_talk(talk_buckets, mts, sender, digest, 0)
        if not has_tok or obj.get("type") != "event_msg" or payload.get("type") != "token_count":
            continue
        info = payload.get("info")
        if not isinstance(info, dict):
            continue
        last = info.get("last_token_usage")
        if not isinstance(last, dict) or not has_num(last, ("input_tokens", "cached_input_tokens", "cache_read_input_tokens", "output_tokens", "total_tokens")):
            continue
        ts_ms = parse_ts_ms(obj.get("timestamp"))
        if ts_ms is None:
            continue
        in_v = nonneg_int_or_none(last.get("input_tokens"))
        cached_v = nonneg_int_or_none(last.get("cached_input_tokens"))
        if cached_v is None:
            cached_v = nonneg_int_or_none(last.get("cache_read_input_tokens"))
        if in_v is not None:
            new_in = max(0, in_v - cached_v) if cached_v is not None else in_v
        else:
            new_in = None
        cached_in = cached_v
        in_tok = in_v or 0
        out_tok = nonneg_int(last.get("output_tokens"))
        last_tot = nonneg_int(last.get("total_tokens"))
        if last_tot > in_tok + out_tok:
            ctx_tok = last_tot - out_tok
        else:
            ctx_tok = in_tok + nonneg_int(last.get("cache_read_input_tokens")) + nonneg_int(last.get("cache_creation_input_tokens"))
        win = pos_int_or_none(info.get("model_context_window"))
        tot_obj = info.get("total_token_usage")
        cum_tot = pos_int_or_none(tot_obj.get("total_tokens")) if isinstance(tot_obj, dict) else None
        key = ("cum", cum_tot) if cum_tot is not None else ("idx", idx)
        prev = entries.get(key)
        if prev is None:
            entries[key] = {
                "ts_ms": ts_ms,
                "ctx_tok": ctx_tok,
                "out_tok": out_tok,
                "new_in": new_in,
                "cached_in": cached_in,
                "sidechain": sidechain,
                "win": win,
            }
        else:
            if ts_ms >= prev["ts_ms"]:
                prev["ts_ms"] = ts_ms
                prev["ctx_tok"] = ctx_tok
                prev["out_tok"] = max(prev["out_tok"], out_tok)
                if new_in is not None:
                    prev["new_in"] = max(prev["new_in"], new_in) if prev["new_in"] is not None else new_in
                if cached_in is not None:
                    prev["cached_in"] = max(prev["cached_in"], cached_in) if prev["cached_in"] is not None else cached_in
            if win is not None:
                prev["win"] = win
    return list(entries.values()), finalize_talks(talk_buckets), covered

def fmt_opt_int(v):
    return str(v) if v is not None else "-"

def emit(pid, items, talks, covered):
    if not items and not talks and covered:
        return
    latest_s = str(max(it["ts_ms"] for it in items)) if items else "-"
    mains = [it for it in items if not it["sidechain"]]
    if mains:
        newest = mains[-1]
        for it in mains:
            if it["ts_ms"] >= newest["ts_ms"]:
                newest = it
        ctx_s = str(newest["ctx_tok"])
        win_s = str(newest["win"]) if newest["win"] is not None else "-"
    else:
        ctx_s = "-"
        win_s = "-"
    recent = [
        f"{it['ts_ms']}:{it['out_tok']}:{fmt_opt_int(it['new_in'])}:{fmt_opt_int(it['cached_in'])}"
        for it in items
        if it["ts_ms"] >= CUTOFF_MS
    ]
    rec_s = ",".join(recent) if recent else "-"
    talks_s = ",".join(f"{ts}:{snd}" for ts, snd in talks) if talks else "-"
    cov_s = "1" if covered else "0"
    sys.stdout.write(f"{pid} {latest_s} {ctx_s} {win_s} {rec_s} {talks_s} {cov_s}\n")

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
    claude_path = find_claude_record(pid, live_start)
    if claude_path is not None:
        c_items, c_talks, c_cov = parse_claude_tail(claude_path)
        emit(pid, c_items, c_talks, c_cov)
        continue
    codex_pair = find_codex_records(pid)
    if codex_pair is not None:
        own_path, sub_paths = codex_pair
        items, talks, cov = parse_codex_tail(own_path, False)
        for sp in sub_paths:
            sub_items, _, sub_cov = parse_codex_tail(sp, True)
            items.extend(sub_items)
            cov = cov and sub_cov
        emit(pid, items, talks, cov)
PY
fi
exit 0
`.trim();

/** Resolves the absolute path to `data/simian-space/agent-usage.json` inside `appHome`. */
export function resolveAgentUsageConfigPath(appHomePath: string): string {
  const clean = appHomePath.endsWith('/') ? appHomePath.slice(0, -1) : appHomePath;
  return `${clean}/${AGENT_USAGE_CONFIG_REL_PATH}`;
}

/** Parses `agent-usage.json`; returns `false` (off by default) when absent, malformed, or not `true`. */
export function parseAgentUsageConfig(raw: string | null): boolean {
  if (raw === null || raw.trim().length === 0) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return false;
  }
  return isRecord(parsed) && parsed.enabled === true;
}

/** Loads whether live agent-record reading is switched on in `data/simian-space/agent-usage.json`. */
export async function loadAgentUsageEnabled(
  deps: Pick<AgentUsagePollerDeps, 'appHome' | 'readTextFile'>,
): Promise<boolean> {
  try {
    const raw = await deps.readTextFile(resolveAgentUsageConfigPath(deps.appHome()));
    return parseAgentUsageConfig(raw);
  } catch {
    return false;
  }
}

/** Persists the `agent-usage.json` switch atomically under `data/simian-space/`. No-op during `checking()`. */
export async function saveAgentUsageEnabled(
  enabled: boolean,
  deps: Pick<AgentUsagePollerDeps, 'appHome' | 'isChecking' | 'readTextFile' | 'writeTextFile'>,
): Promise<boolean> {
  if (deps.isChecking() || deps.writeTextFile === undefined) return false;
  const path = resolveAgentUsageConfigPath(deps.appHome());
  const nextText = `${JSON.stringify({ version: AGENT_USAGE_CONFIG_VERSION, enabled })}\n`;
  try {
    const prior = await deps.readTextFile(path);
    await deps.writeTextFile(path, nextText, prior);
    return true;
  } catch {
    return false;
  }
}

/** Parses `hc get <terminal> --json` output for `created_ms` and `foreground.pid` (falling back to `pid`). */
export function parseHcGetTerminalMeta(rawStdout: string): HcTerminalMeta {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawStdout);
  } catch {
    return { createdMs: null, foregroundPid: null };
  }
  if (!isRecord(parsed)) {
    return { createdMs: null, foregroundPid: null };
  }
  const createdMs = isValidEpochMs(parsed.created_ms) ? parsed.created_ms : null;
  const fg = isRecord(parsed.foreground) ? parsed.foreground : null;
  const fgPid = fg !== null && isPositiveSafeInt(fg.pid) ? fg.pid : null;
  const rootPid = isPositiveSafeInt(parsed.pid) ? parsed.pid : null;
  return {
    createdMs,
    foregroundPid: fgPid ?? rootPid,
  };
}

/**
 * Parses numeric-only `stdout` lines emitted by `AGENT_USAGE_SH_SCRIPT`.
 * Rejects any line that does not conform strictly to digits and punctuation.
 */
export function parseAgentUsageStdout(stdout: string): Map<number, ParsedPidUsageRecord> {
  const byPid = new Map<number, ParsedPidUsageRecord>();
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || !STRICT_USAGE_LINE_RE.test(line)) {
      continue;
    }
    const parts = line.split(' ');
    if (parts.length < 5 || parts.length > 7) continue;
    const [pidRaw, timeRaw, ctxRaw, winRaw, answersRaw, talksRaw, covRaw] = parts;
    if (!(pidRaw && timeRaw && ctxRaw && winRaw && answersRaw)) continue;

    const pid = Number(pidRaw);
    if (!isPositiveSafeInt(pid)) continue;

    const latestAtMs = timeRaw === '-' ? null : Number(timeRaw);
    if (latestAtMs !== null && !isValidEpochMs(latestAtMs)) continue;

    const contextUsed = ctxRaw === '-' ? null : Number(ctxRaw);
    if (contextUsed !== null && !isNonNegativeSafeInt(contextUsed)) continue;

    const contextCapacity = winRaw === '-' ? null : Number(winRaw);
    if (contextCapacity !== null && !isPositiveSafeInt(contextCapacity)) continue;

    const windowCovered = covRaw === undefined ? true : covRaw === '1';

    const recentAnswers: RecentAnswerTokens[] = [];
    if (answersRaw !== '-') {
      for (const pair of answersRaw.split(',')) {
        const fields = pair.split(':');
        if (fields.length !== 2 && fields.length !== 4) continue;
        const [tsStr, outStr, newInStr, cachedInStr] = fields;
        if (!(tsStr && outStr)) continue;
        const atMs = Number(tsStr);
        const outputTokens = Number(outStr);
        if (!(isValidEpochMs(atMs) && isNonNegativeSafeInt(outputTokens))) continue;

        let newInputTokens: number | null = null;
        if (newInStr !== undefined && newInStr !== '-') {
          const parsedNew = Number(newInStr);
          if (!isNonNegativeSafeInt(parsedNew)) continue;
          newInputTokens = parsedNew;
        }

        let cachedInputTokens: number | null = null;
        if (cachedInStr !== undefined && cachedInStr !== '-') {
          const parsedCached = Number(cachedInStr);
          if (!isNonNegativeSafeInt(parsedCached)) continue;
          cachedInputTokens = parsedCached;
        }

        recentAnswers.push({
          atMs,
          outputTokens,
          newInputTokens,
          cachedInputTokens,
        });
      }
    }

    const recentTalks: ParsedRawTalk[] = [];
    if (talksRaw !== undefined && talksRaw !== '-') {
      for (const pair of talksRaw.split(',')) {
        const colonIdx = pair.indexOf(':');
        if (colonIdx <= 0) continue;
        const tsStr = pair.slice(0, colonIdx);
        const senderStr = pair.slice(colonIdx + 1);
        const atMs = Number(tsStr);
        if (!isValidEpochMs(atMs)) continue;
        const rawSender = isValidTalkAddress(senderStr) ? senderStr : null;
        recentTalks.push({ atMs, rawSender });
      }
    }

    if (latestAtMs === null && recentTalks.length === 0 && windowCovered) continue;

    byPid.set(pid, {
      pid,
      latestAtMs,
      contextUsed,
      contextCapacity,
      recentAnswers,
      recentTalks,
      windowCovered,
    });
  }
  return byPid;
}

/**
 * Formats a 5-minute token sum as a compact per-minute rate (`'12k/min'`, `'450/min'`,
 * `'0/min'`), prefixing `'at least '` when the 5-minute window was not completely covered.
 */
export function formatPerMinuteTokenRate(
  tokensInWindow: number,
  windowCovered = true,
  windowMs = AGENT_USAGE_RATE_WINDOW_MS,
): string {
  const minutes = Math.max(1 / 60, windowMs / 60_000);
  const clamped = Math.max(0, tokensInWindow);
  const perMin = clamped <= 0 ? 0 : Math.max(1, Math.round(clamped / minutes));
  const prefix = windowCovered ? '' : 'at least ';
  return `${prefix}${formatTokens(perMin)}/min`;
}

/**
 * Formats the 5-minute output token rate (`'38 tok/s out (5m)'`, `'2.4 tok/s out (5m)'`,
 * `'0 tok/s out (5m)'`, or `'at least 38 tok/s out (5m)'` when uncovered) from deduplicated
 * per-answer output token readings.
 */
export function formatOutputRateLabel(
  recentAnswers: readonly RecentAnswerTokens[],
  nowMs: number,
  windowCovered = true,
): string {
  const windowStart = nowMs - AGENT_USAGE_RATE_WINDOW_MS;
  const windowEnd = nowMs + FUTURE_SKEW_TOLERANCE_MS;
  let totalOutputTokens = 0;
  for (const ans of recentAnswers) {
    if (ans.atMs >= windowStart && ans.atMs <= windowEnd && ans.outputTokens > 0) {
      totalOutputTokens += ans.outputTokens;
    }
  }
  const prefix = windowCovered ? '' : 'at least ';
  if (totalOutputTokens <= 0) {
    return `${prefix}0 tok/s out (5m)`;
  }
  const perSec = totalOutputTokens / (AGENT_USAGE_RATE_WINDOW_MS / 1000);
  if (perSec >= 10) {
    return `${prefix}${Math.round(perSec)} tok/s out (5m)`;
  }
  const rounded = Math.max(0.1, Number(perSec.toFixed(1)));
  return `${prefix}${rounded} tok/s out (5m)`;
}

/** Projects one terminal's stored reading and `createdMs` onto `LiveBodyUsageOverlay` at `nowMs`. */
export function projectBodyUsageOverlay(
  record: ParsedPidUsageRecord | undefined,
  createdMs: number | null,
  enabled: boolean,
  nowMs: number,
): LiveBodyUsageOverlay {
  const covered = record?.windowCovered ?? true;
  if (!enabled || record === undefined || (record.latestAtMs === null && covered)) {
    return {
      createdMs,
      contextUsed: null,
      contextCapacity: null,
      readPerMin: null,
      readCachedPerMin: null,
      writtenPerMin: null,
      rateCovered: true,
      rateLabel: null,
    };
  }
  const rates = computeOverlayTokenRates(
    record.recentAnswers,
    nowMs,
    covered,
    record.latestAtMs !== null,
  );
  return {
    createdMs,
    contextUsed: record.contextUsed,
    contextCapacity: record.contextUsed !== null ? record.contextCapacity : null,
    readPerMin: rates.readPerMin,
    readCachedPerMin: rates.readCachedPerMin,
    writtenPerMin: rates.writtenPerMin,
    rateCovered: rates.rateCovered,
    rateLabel: formatOutputRateLabel(record.recentAnswers, nowMs, covered),
  };
}

/**
 * Coordinates 30-second per-machine polling of live agent token/context records and
 * `hc get <t>` terminal metadata while visible and switched on.
 */
export class AgentUsagePoller {
  private readonly deps: AgentUsagePollerDeps;
  private readonly pollIntervalMs: number;
  private readonly createdMsByAddress = new Map<string, number>();
  private readonly recordByAddress = new Map<string, ParsedPidUsageRecord>();
  private readonly talksByKey = new Map<string, HistoryTalk>();
  private readonly talkCoverageByAddress = new Map<string, TalkReceiverCoverage>();
  private readonly liveCoveredUntilByAddress = new Map<string, number>();
  private readonly lastPollAtByMachineKey = new Map<string, number>();
  private readonly windowsMachineIds = new Set<string>();
  private enabled = false;
  private sessionOverride: boolean | null = null;
  private saveFailed = false;
  private hasPolledWhenEnabled = false;
  private historyTalksLoaded = false;
  private pendingNotify = false;
  private activeWork: Promise<void> | null = null;
  private toggleGen = 0;
  private inFlight = false;
  private closed = false;
  private rev = 0;

  constructor(deps: AgentUsagePollerDeps) {
    this.deps = deps;
    this.pollIntervalMs = deps.pollIntervalMs ?? AGENT_USAGE_POLL_INTERVAL_MS;
  }

  revision(): number {
    return this.rev;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /** Returns the known switch value once loaded or overridden, or `null` before initial load. */
  knownEnabled(): boolean | null {
    if (this.sessionOverride !== null) return this.sessionOverride;
    return this.lastConfigCheckMs > 0 ? this.enabled : null;
  }

  /** Returns cached terminal `created_ms` if already fetched from `hc get`. */
  knownCreatedMs(address: string): number | null {
    return this.createdMsByAddress.get(address) ?? null;
  }

  statusSnapshot(): AgentUsageStatusInput {
    return {
      enabled: this.enabled,
      hasPolledWhenEnabled: this.hasPolledWhenEnabled,
      polling: this.inFlight,
      saveFailed: this.saveFailed,
      windowsMachineIds: this.windowsMachineIds,
    };
  }

  hasSaveFailure(): boolean {
    return this.saveFailed;
  }

  consumePendingNotify(): boolean {
    if (!this.pendingNotify) return false;
    this.pendingNotify = false;
    return true;
  }

  waitForIdle(): Promise<void> {
    return this.activeWork ?? Promise.resolve();
  }

  /**
   * Flips the opt-in switch immediately in memory, persists `data/simian-space/agent-usage.json`,
   * and triggers an immediate live poll when turned on. If saving fails, the chosen setting
   * stays locked in force for this window until closed or switched again.
   */
  setEnabled(next: boolean, input: LiveInput, host?: FactoryLoaderHost): void {
    if (this.closed) return;
    this.toggleGen += 1;
    const gen = this.toggleGen;
    const clearedFailure = this.saveFailed;
    const changed =
      this.enabled !== next ||
      (!next &&
        (this.recordByAddress.size > 0 ||
          this.talksByKey.size > 0 ||
          this.talkCoverageByAddress.size > 0)) ||
      clearedFailure;
    this.enabled = next;
    this.sessionOverride = next;
    this.saveFailed = false;
    this.lastPollAtByMachineKey.clear();
    this.lastConfigCheckMs = this.deps.now();
    if (!next) {
      this.recordByAddress.clear();
      this.talksByKey.clear();
      this.talkCoverageByAddress.clear();
      this.liveCoveredUntilByAddress.clear();
      this.hasPolledWhenEnabled = false;
      this.historyTalksLoaded = false;
    }
    if (changed) {
      this.rev += 1;
    }

    const execute = async (asyncHost?: FactoryLoaderHost): Promise<void> => {
      const saved = await saveAgentUsageEnabled(next, this.deps);
      if (this.closed || this.toggleGen !== gen) return;
      if (saved) {
        this.sessionOverride = null;
        if (this.saveFailed) {
          this.saveFailed = false;
          this.rev += 1;
          if (asyncHost !== undefined) asyncHost.notify();
          else this.pendingNotify = true;
        }
      } else if (!this.deps.isChecking()) {
        this.sessionOverride = next;
        if (!this.saveFailed) {
          this.saveFailed = true;
          this.rev += 1;
          if (asyncHost !== undefined) asyncHost.notify();
          else this.pendingNotify = true;
        }
      }
      if (
        this.closed ||
        this.toggleGen !== gen ||
        !this.enabled ||
        this.deps.isChecking() ||
        this.deps.isDemoMode()
      ) {
        return;
      }
      await this.pollDueTargets(collectLiveAgentTargets(input), gen, asyncHost);
    };

    if (host !== undefined) {
      this.inFlight = true;
      host.spawn(async (asyncHost) => {
        const work = execute(asyncHost).finally(() => {
          if (this.toggleGen === gen) {
            this.inFlight = false;
          }
          if (this.activeWork === work) {
            this.activeWork = null;
          }
        });
        this.activeWork = work;
        await work;
      });
      return;
    }

    this.inFlight = true;
    const work = execute(undefined)
      .then(() => {
        if (!this.closed && this.toggleGen === gen) {
          this.pendingNotify = true;
        }
      })
      .finally(() => {
        if (this.toggleGen === gen) {
          this.inFlight = false;
        }
        if (this.activeWork === work) {
          this.activeWork = null;
        }
      });
    this.activeWork = work;
  }

  /** Retries persisting the active in-window switch choice after an earlier write failure. */
  retrySave(host?: FactoryLoaderHost): void {
    if (this.closed || !this.saveFailed) return;
    const targetChoice = this.sessionOverride ?? this.enabled;
    const gen = this.toggleGen;

    const attempt = async (asyncHost?: FactoryLoaderHost): Promise<void> => {
      const saved = await saveAgentUsageEnabled(targetChoice, this.deps);
      if (this.closed || this.toggleGen !== gen) return;
      if (saved) {
        this.sessionOverride = null;
        if (this.saveFailed) {
          this.saveFailed = false;
          this.rev += 1;
          if (asyncHost !== undefined) asyncHost.notify();
          else this.pendingNotify = true;
        }
      }
    };

    if (host !== undefined) {
      host.spawn(async (asyncHost) => {
        const work = attempt(asyncHost).finally(() => {
          if (this.activeWork === work) {
            this.activeWork = null;
          }
        });
        this.activeWork = work;
        await work;
      });
      return;
    }

    const work = attempt(undefined)
      .then(() => {
        if (!this.closed && this.toggleGen === gen) {
          this.pendingNotify = true;
        }
      })
      .finally(() => {
        if (this.activeWork === work) {
          this.activeWork = null;
        }
      });
    this.activeWork = work;
  }

  /** Builds the current per-address overlay map for `buildLiveSnapshot` at `nowMs`. */
  overlaysAt(nowMs: number): ReadonlyMap<string, LiveBodyUsageOverlay> | undefined {
    if (this.createdMsByAddress.size === 0 && (!this.enabled || this.recordByAddress.size === 0)) {
      return undefined;
    }
    const out = new Map<string, LiveBodyUsageOverlay>();
    const addresses = new Set<string>([
      ...this.createdMsByAddress.keys(),
      ...(this.enabled ? this.recordByAddress.keys() : []),
    ]);
    for (const addr of addresses) {
      out.set(
        addr,
        projectBodyUsageOverlay(
          this.recordByAddress.get(addr),
          this.createdMsByAddress.get(addr) ?? null,
          this.enabled,
          nowMs,
        ),
      );
    }
    return out;
  }

  /**
   * Merges 24-hour talks and per-receiver read coverage recovered by `AgentAwayPoller`
   * directly into live memory and bumps `revision()` when anything changes.
   */
  ingestRecoveredTalks(
    talks: readonly HistoryTalk[],
    coverageByAddress: ReadonlyMap<string, TalkReceiverCoverage>,
  ): void {
    if (this.closed || !this.enabled) return;
    let changed = false;
    const minAt = this.deps.now() - AGENT_USAGE_TALK_WINDOW_MS - FUTURE_SKEW_TOLERANCE_MS;
    for (const talk of talks) {
      if (talk.atMs < minAt) continue;
      const tKey = formatTalkMapKey(talk);
      if (!this.talksByKey.has(tKey)) {
        this.talksByKey.set(tKey, talk);
        changed = true;
      }
    }
    for (const [addr, cov] of coverageByAddress.entries()) {
      if (this.mergeReceiverCoverage(addr, cov)) {
        changed = true;
      }
    }
    if (changed) {
      this.rev += 1;
    }
  }

  /** Returns per-receiver 24-hour session read coverage for `buildLiveSnapshot`. */
  talkCoverageAt(): ReadonlyMap<string, TalkReceiverCoverage> | undefined {
    if (!this.enabled || this.talkCoverageByAddress.size === 0) {
      return undefined;
    }
    return this.talkCoverageByAddress;
  }

  /** Returns observed 24-hour inter-agent talks for `buildLiveSnapshot` at `nowMs`. */
  talksAt(nowMs: number): readonly HistoryTalk[] | undefined {
    if (!this.enabled || this.talksByKey.size === 0) {
      return undefined;
    }
    const minAt = nowMs - AGENT_USAGE_TALK_WINDOW_MS;
    const maxAt = nowMs + FUTURE_SKEW_TOLERANCE_MS;
    const out: HistoryTalk[] = [];
    for (const talk of this.talksByKey.values()) {
      if (talk.atMs >= minAt && talk.atMs <= maxAt) {
        out.push(talk);
      }
    }
    if (out.length === 0) return undefined;
    return out.sort((a, b) => {
      if (a.atMs !== b.atMs) return a.atMs - b.atMs;
      const fa = a.from ?? '';
      const fb = b.from ?? '';
      if (fa !== fb) return fa < fb ? -1 : 1;
      return a.to < b.to ? -1 : a.to > b.to ? 1 : 0;
    });
  }

  /** Starts a poll when visible, live, not checking, and at least 30 seconds have elapsed. */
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

    const targets = collectLiveAgentTargets(input);
    const nowMs = this.deps.now();
    const hasDueMachine =
      !this.enabled || targets.length === 0
        ? !this.hasPolledConfigRecently(nowMs)
        : targets.some((t) => this.isMachineDue(t.machineKey, nowMs));
    if (!hasDueMachine) {
      return false;
    }

    const gen = this.toggleGen;
    this.inFlight = true;
    host.spawn(async (asyncHost) => {
      const work = this.runPollPass(targets, gen, asyncHost).finally(() => {
        if (this.toggleGen === gen) {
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
  }

  private lastConfigCheckMs = 0;

  private hasPolledConfigRecently(nowMs: number): boolean {
    return this.lastConfigCheckMs > 0 && nowMs - this.lastConfigCheckMs < this.pollIntervalMs;
  }

  private isMachineDue(machineKey: string | null, nowMs: number): boolean {
    const key = machineIdOf(machineKey);
    const last = this.lastPollAtByMachineKey.get(key);
    return last === undefined || nowMs - last >= this.pollIntervalMs;
  }

  private async runPollPass(
    targets: readonly LiveAgentTarget[],
    gen: number,
    host: FactoryLoaderHost,
  ): Promise<void> {
    const checkAt = this.deps.now();
    this.lastConfigCheckMs = checkAt;
    const diskEnabled =
      this.sessionOverride !== null ? this.sessionOverride : await loadAgentUsageEnabled(this.deps);
    if (this.closed || this.toggleGen !== gen) return;
    const nextEnabled = this.sessionOverride !== null ? this.sessionOverride : diskEnabled;

    let changed = false;
    if (!nextEnabled) {
      if (
        this.enabled ||
        this.recordByAddress.size > 0 ||
        this.talksByKey.size > 0 ||
        this.talkCoverageByAddress.size > 0 ||
        this.hasPolledWhenEnabled
      ) {
        this.enabled = false;
        this.hasPolledWhenEnabled = false;
        this.historyTalksLoaded = false;
        this.recordByAddress.clear();
        this.talksByKey.clear();
        this.talkCoverageByAddress.clear();
        this.liveCoveredUntilByAddress.clear();
        this.lastPollAtByMachineKey.clear();
        changed = true;
      }
      if (changed) {
        this.rev += 1;
        host.notify();
      }
      return;
    }

    if (!this.enabled) {
      this.enabled = true;
      changed = true;
    }

    const dueTargets = targets.filter((t) => this.isMachineDue(t.machineKey, checkAt));
    await this.pollDueTargets(dueTargets, gen, host, changed);
  }

  private async pollDueTargets(
    dueTargets: readonly LiveAgentTarget[],
    gen: number,
    host?: FactoryLoaderHost,
    initialChanged = false,
  ): Promise<void> {
    let changed = initialChanged;
    if (!this.historyTalksLoaded && this.deps.loadRecentHistory !== undefined) {
      this.historyTalksLoaded = true;
      try {
        const nowForLoad = this.deps.now();
        const minLoadAt = nowForLoad - AGENT_USAGE_TALK_WINDOW_MS;
        const recentDays = await this.deps.loadRecentHistory(nowForLoad, 2);
        if (this.closed || this.toggleGen !== gen) return;
        for (const day of recentDays) {
          for (const talk of day.talks ?? []) {
            if (talk.atMs < minLoadAt) continue;
            const tKey = formatTalkMapKey(talk);
            if (!this.talksByKey.has(tKey)) {
              this.talksByKey.set(tKey, talk);
              changed = true;
            }
          }
          for (const ar of day.readAfterwards ?? []) {
            if (ar.terminal === null) continue;
            const addr = ar.machine !== null ? `${ar.machine}/${ar.terminal}` : ar.terminal;
            if (!isValidTalkAddress(addr)) continue;
            const rf = ar.readFromMs ?? ar.recordAtMs;
            const cov: TalkReceiverCoverage = {
              readFromMs: rf,
              reachedBof: ar.readFromMs === undefined || ar.readFromMs <= ar.recordAtMs,
            };
            if (this.mergeReceiverCoverage(addr, cov)) {
              changed = true;
            }
          }
        }
      } catch {
        // Unreadable or absent history files leave talks cache empty.
      }
    }

    if (dueTargets.length === 0) {
      if (!this.hasPolledWhenEnabled) {
        this.hasPolledWhenEnabled = true;
        changed = true;
      }
      if (!this.closed && this.toggleGen === gen && changed) {
        this.rev += 1;
        if (host !== undefined) host.notify();
        else this.pendingNotify = true;
      }
      return;
    }

    const pidsByMachine = new Map<
      string,
      { machineKey: string | null; addressesByPid: Map<number, string[]> }
    >();

    for (const target of dueTargets) {
      if (this.closed || this.toggleGen !== gen) return;
      let createdMs = target.createdMs ?? this.createdMsByAddress.get(target.address) ?? null;
      let fgPid = target.foregroundPid;

      if (createdMs === null || fgPid === null) {
        try {
          const res = await this.deps.hc(['get', target.address, '--json']);
          if (res.code === 0 && res.stdout.trim().length > 0) {
            const meta = parseHcGetTerminalMeta(res.stdout);
            if (createdMs === null && meta.createdMs !== null) {
              createdMs = meta.createdMs;
            }
            if (fgPid === null && meta.foregroundPid !== null) {
              fgPid = meta.foregroundPid;
            }
          }
        } catch {
          // Unreachable or vanished terminal stays unreported.
        }
      }
      if (this.closed || this.toggleGen !== gen) return;

      if (createdMs !== null && this.createdMsByAddress.get(target.address) !== createdMs) {
        this.createdMsByAddress.set(target.address, createdMs);
        changed = true;
      }

      const bKey = machineIdOf(target.machineKey);
      let bucket = pidsByMachine.get(bKey);
      if (bucket === undefined) {
        bucket = { machineKey: target.machineKey, addressesByPid: new Map() };
        pidsByMachine.set(bKey, bucket);
      }
      if (fgPid !== null) {
        const list = bucket.addressesByPid.get(fgPid);
        if (list !== undefined) {
          list.push(target.address);
        } else {
          bucket.addressesByPid.set(fgPid, [target.address]);
        }
      }
    }

    const pollStamp = this.deps.now();
    for (const [bKey, bucket] of pidsByMachine) {
      if (this.closed || this.toggleGen !== gen) return;
      this.lastPollAtByMachineKey.set(bKey, pollStamp);

      const polledAddresses = dueTargets
        .filter((t) => machineIdOf(t.machineKey) === bKey)
        .map((t) => t.address);

      const localWindows = bucket.machineKey === null && this.deps.localPlatform() === 'windows';
      if (localWindows) {
        this.windowsMachineIds.add(bKey);
      }
      if (localWindows || bucket.addressesByPid.size === 0) {
        for (const addr of polledAddresses) {
          if (this.recordByAddress.delete(addr)) {
            changed = true;
          }
        }
        continue;
      }

      const pidArgs = [...bucket.addressesByPid.keys()].map((pid) => String(pid));
      let parsedByPid = new Map<number, ParsedPidUsageRecord>();
      try {
        const res = await this.deps.exec('sh', ['-c', AGENT_USAGE_SH_SCRIPT, ...pidArgs], {
          on: bucket.machineKey,
        });
        this.windowsMachineIds.delete(bKey);
        if (res.code === 0 && res.stdout.length > 0) {
          parsedByPid = parseAgentUsageStdout(res.stdout);
        }
      } catch {
        // Remote or local Windows / unavailable sh -> not reported.
        this.windowsMachineIds.add(bKey);
      }
      if (this.closed || this.toggleGen !== gen) return;

      const matchedAddresses = new Set<string>();
      const newTalksByDate = new Map<string, HistoryTalk[]>();
      const minTalkAt = pollStamp - AGENT_USAGE_TALK_WINDOW_MS;
      const maxTalkAt = pollStamp + FUTURE_SKEW_TOLERANCE_MS;

      for (const [pid, addrs] of bucket.addressesByPid) {
        const rec = parsedByPid.get(pid);
        if (rec === undefined) continue;
        for (const addr of addrs) {
          matchedAddresses.add(addr);
          const prev = this.recordByAddress.get(addr);
          if (!sameParsedPidUsageRecord(prev, rec)) {
            this.recordByAddress.set(addr, rec);
            changed = true;
          }
          if (isValidTalkAddress(addr)) {
            if (this.updateLivePollCoverage(addr, rec, pollStamp)) {
              changed = true;
            }
            for (const rawTalk of rec.recentTalks ?? []) {
              if (rawTalk.atMs < minTalkAt || rawTalk.atMs > maxTalkAt) continue;
              const from = resolveTalkSenderAddress(rawTalk.rawSender, addr);
              const talk: HistoryTalk = { atMs: rawTalk.atMs, from, to: addr };
              const tKey = formatTalkMapKey(talk);
              if (!this.talksByKey.has(tKey)) {
                this.talksByKey.set(tKey, talk);
                changed = true;
                const dateKey = formatLocalDateKey(talk.atMs);
                const list = newTalksByDate.get(dateKey);
                if (list !== undefined) list.push(talk);
                else newTalksByDate.set(dateKey, [talk]);
              }
            }
          }
        }
      }

      for (const [tKey, talk] of [...this.talksByKey.entries()]) {
        if (talk.atMs < minTalkAt - FUTURE_SKEW_TOLERANCE_MS) {
          this.talksByKey.delete(tKey);
        }
      }

      if (
        newTalksByDate.size > 0 &&
        this.deps.mergeAndSaveHistoryDay !== undefined &&
        !this.deps.isChecking()
      ) {
        for (const [dateKey, dayTalks] of [...newTalksByDate.entries()].sort((a, b) =>
          a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0,
        )) {
          if (this.closed || this.toggleGen !== gen) return;
          try {
            await this.deps.mergeAndSaveHistoryDay({
              ...createEmptyDayRecord(dateKey),
              talks: dayTalks,
            });
          } catch {
            // Transient save errors do not block live projection.
          }
        }
      }

      for (const addr of polledAddresses) {
        if (!matchedAddresses.has(addr) && this.recordByAddress.delete(addr)) {
          changed = true;
        }
      }
    }

    if (!this.hasPolledWhenEnabled) {
      this.hasPolledWhenEnabled = true;
      changed = true;
    }

    if (!this.closed && this.toggleGen === gen && changed) {
      this.rev += 1;
      if (host !== undefined) host.notify();
      else this.pendingNotify = true;
    }
  }

  private mergeReceiverCoverage(addr: string, incoming: TalkReceiverCoverage): boolean {
    const prev = this.talkCoverageByAddress.get(addr);
    if (prev === undefined) {
      this.talkCoverageByAddress.set(addr, incoming);
      return true;
    }
    const nextReachedBof = prev.reachedBof || incoming.reachedBof;
    const nextReadFromMs = Math.min(prev.readFromMs, incoming.readFromMs);
    if (prev.reachedBof === nextReachedBof && prev.readFromMs === nextReadFromMs) {
      return false;
    }
    this.talkCoverageByAddress.set(addr, {
      readFromMs: nextReadFromMs,
      reachedBof: nextReachedBof,
    });
    return true;
  }

  private updateLivePollCoverage(
    addr: string,
    rec: ParsedPidUsageRecord,
    pollStamp: number,
  ): boolean {
    const winCovered = rec.windowCovered ?? true;
    const pollWindowStart = pollStamp - AGENT_USAGE_RATE_WINDOW_MS;
    const createdMs = this.createdMsByAddress.get(addr) ?? null;
    const prevUntil = this.liveCoveredUntilByAddress.get(addr);
    this.liveCoveredUntilByAddress.set(addr, pollStamp);

    if (!winCovered) {
      const prev = this.talkCoverageByAddress.get(addr);
      // If a single 5-minute burst exceeded 8 MB and broke continuity from an earlier read,
      // only the current poll's tail is guaranteed continuous up to now.
      if (prev === undefined || (prevUntil !== undefined && pollWindowStart > prevUntil)) {
        const next: TalkReceiverCoverage = { readFromMs: pollWindowStart, reachedBof: false };
        if (
          prev === undefined ||
          prev.readFromMs !== next.readFromMs ||
          prev.reachedBof !== next.reachedBof
        ) {
          this.talkCoverageByAddress.set(addr, next);
          return true;
        }
      }
      return false;
    }

    const createdInsideWindow = createdMs !== null && createdMs >= pollWindowStart;
    if (createdInsideWindow) {
      return this.mergeReceiverCoverage(addr, { readFromMs: createdMs, reachedBof: true });
    }

    const prev = this.talkCoverageByAddress.get(addr);
    if (prev === undefined) {
      this.talkCoverageByAddress.set(addr, { readFromMs: pollWindowStart, reachedBof: false });
      return true;
    }
    if (!prev.reachedBof && prevUntil !== undefined && pollWindowStart > prevUntil) {
      // Window was closed or unpolled for >5 minutes without an away-pass bridge yet.
      this.talkCoverageByAddress.set(addr, { readFromMs: pollWindowStart, reachedBof: false });
      return prev.readFromMs !== pollWindowStart;
    }
    return false;
  }
}

interface LiveAgentTarget {
  readonly address: string;
  readonly machineKey: string | null;
  readonly createdMs: number | null;
  readonly foregroundPid: number | null;
}

function collectLiveAgentTargets(input: LiveInput): LiveAgentTarget[] {
  const unavailableMachines = new Set<string | null>();
  for (const m of input.machines) {
    if (m.layout === 'unavailable' || m.layout === 'loading') {
      unavailableMachines.add(m.name);
    }
  }

  const agentAddresses = new Set<string>(input.agents.map((a) => a.address));
  const seen = new Set<string>();
  const targets: LiveAgentTarget[] = [];

  for (const term of input.terminals) {
    if (seen.has(term.address)) continue;
    seen.add(term.address);
    if (term.state === 'finished') continue;
    const isAgent = isLiveTerminalState(term.state)
      ? term.status !== null
      : agentAddresses.has(term.address);
    if (!isAgent) continue;
    const machineKey = machineKeyFromAddress(term.address);
    if (unavailableMachines.has(machineKey)) continue;
    targets.push({
      address: term.address,
      machineKey,
      createdMs: term.createdMs ?? null,
      foregroundPid: term.foregroundPid ?? term.pid ?? null,
    });
  }

  for (const agent of input.agents) {
    if (seen.has(agent.address)) continue;
    seen.add(agent.address);
    const machineKey = machineKeyFromAddress(agent.address);
    if (unavailableMachines.has(machineKey)) continue;
    targets.push({
      address: agent.address,
      machineKey,
      createdMs: null,
      foregroundPid: null,
    });
  }

  return targets;
}

function formatTalkMapKey(talk: HistoryTalk): string {
  return `${talk.atMs}|${talk.from ?? '?'}|${talk.to}`;
}

function sameParsedPidUsageRecord(
  a: ParsedPidUsageRecord | undefined,
  b: ParsedPidUsageRecord,
): boolean {
  if (a === undefined) return false;
  const aTalks = a.recentTalks ?? [];
  const bTalks = b.recentTalks ?? [];
  if (
    a.pid !== b.pid ||
    a.latestAtMs !== b.latestAtMs ||
    a.contextUsed !== b.contextUsed ||
    a.contextCapacity !== b.contextCapacity ||
    (a.windowCovered ?? true) !== (b.windowCovered ?? true) ||
    a.recentAnswers.length !== b.recentAnswers.length ||
    aTalks.length !== bTalks.length
  ) {
    return false;
  }
  for (let i = 0; i < a.recentAnswers.length; i += 1) {
    const x = a.recentAnswers[i];
    const y = b.recentAnswers[i];
    if (
      x === undefined ||
      y === undefined ||
      x.atMs !== y.atMs ||
      x.outputTokens !== y.outputTokens ||
      x.newInputTokens !== y.newInputTokens ||
      x.cachedInputTokens !== y.cachedInputTokens
    ) {
      return false;
    }
  }
  for (let i = 0; i < aTalks.length; i += 1) {
    const x = aTalks[i];
    const y = bTalks[i];
    if (x === undefined || y === undefined || x.atMs !== y.atMs || x.rawSender !== y.rawSender) {
      return false;
    }
  }
  return true;
}

function computeOverlayTokenRates(
  recentAnswers: readonly RecentAnswerTokens[],
  nowMs: number,
  rateCovered: boolean,
  hasUsageRecord: boolean,
): {
  readonly readPerMin: number | null;
  readonly readCachedPerMin: number | null;
  readonly writtenPerMin: number | null;
  readonly rateCovered: boolean;
} {
  if (!hasUsageRecord && rateCovered) {
    return {
      readPerMin: null,
      readCachedPerMin: null,
      writtenPerMin: null,
      rateCovered: true,
    };
  }

  const windowStart = nowMs - AGENT_USAGE_RATE_WINDOW_MS;
  const windowEnd = nowMs + FUTURE_SKEW_TOLERANCE_MS;
  const minutes = AGENT_USAGE_RATE_WINDOW_MS / 60_000;

  let totalOut = 0;
  let totalNewIn = 0;
  let totalCachedIn = 0;
  let hasNewIn = false;
  let hasCachedIn = false;
  let inWindowCount = 0;

  for (const ans of recentAnswers) {
    if (ans.atMs < windowStart || ans.atMs > windowEnd) continue;
    inWindowCount += 1;
    if (ans.outputTokens > 0) totalOut += ans.outputTokens;
    if (ans.newInputTokens !== null) {
      hasNewIn = true;
      totalNewIn += ans.newInputTokens;
    }
    if (ans.cachedInputTokens !== null) {
      hasCachedIn = true;
      totalCachedIn += ans.cachedInputTokens;
    }
  }

  if (inWindowCount === 0) {
    if (!hasUsageRecord) {
      return {
        readPerMin: null,
        readCachedPerMin: null,
        writtenPerMin: null,
        rateCovered,
      };
    }
    return {
      readPerMin: 0,
      readCachedPerMin: 0,
      writtenPerMin: 0,
      rateCovered,
    };
  }

  const writtenPerMin = totalOut / minutes;
  const hasAnyRead = hasNewIn || hasCachedIn;
  const totalRead = (hasNewIn ? totalNewIn : 0) + (hasCachedIn ? totalCachedIn : 0);
  const readPerMin = hasAnyRead ? totalRead / minutes : null;
  const readCachedPerMin = hasCachedIn ? totalCachedIn / minutes : null;

  return {
    readPerMin,
    readCachedPerMin,
    writtenPerMin,
    rateCovered,
  };
}
