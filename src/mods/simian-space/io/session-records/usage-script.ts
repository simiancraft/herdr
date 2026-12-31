/**
 * Opt-in live agent token, context, and `<hc>` sender-address reader for Simian Space.
 *
 * Off by default (`data/simian-space/agent-usage.json` -> `{"version":1,"enabled":false}`).
 * When switched on and the window is visible in Live mode, polls at most once every
 * 30 seconds per connected non-Windows machine via one `exec('sh', ['-c', script, ...pids], { on: machine })`.
 *
 * All record lookup and window filtering happen inside the target machine's `sh` script:
 * - Reads backwards in 256 KB blocks (`AGENT_USAGE_TAIL_BYTES`) until covering the 5-minute
 *   rate window or reaching the start of the file, capped at 8 MB per record
 *   (`AGENT_USAGE_MAX_RECORD_BYTES`) and 64 MB read together per machine and pass
 *   (`AGENT_USAGE_MAX_TOTAL_BYTES`).
 * - Verifies `procStart` against the running process before trusting Claude session files.
 * - Identifies a Codex terminal's own `rollout-*.jsonl` from its first line (at most 64 KB,
 *   `AGENT_USAGE_FIRST_LINE_BYTES`: `session_meta` with a string `source` and no
 *   `parent_thread_id`), counting sub-agent rollout files held open by child processes
 *   only toward the 5-minute token rate.
 * - Opens the records of Claude Code sub-agents (regular files `agent-*.jsonl` in
 *   `<session id>/subagents` beside the matched record, never the `*.meta.json` there) that
 *   changed within the window, after every agent's own record and newest first, so many helpers
 *   cannot use up the bytes another agent's context needs. They count only toward the rate.
 * - Counts each helper file and each Claude `requestId` once and for one agent, so rates can be
 *   added up over a machine. Treats `isSidechain` lines as rate-only, marks every helper's
 *   answer with a last field `1`, and extracts opening `<hc from="...">` sender addresses from
 *   user deliveries.
 * - Emits exclusively integer PIDs, timestamps, token and context counts, coverage flags
 *   (`0` or `1`), validated sender addresses (`t7` or `machine/t7`, `?` when unknown),
 *   and punctuation (`:`, `,`, `-`) on `stdout` while silencing `stderr`, so conversation
 *   text never reaches the mod, any file, or any log.
 */

import { POSIX_PREAMBLE, PYTHON_HEREDOC_CLOSE, PYTHON_HEREDOC_OPEN } from './shared-python.ts';

export const AGENT_USAGE_TAIL_BYTES = 262_144;
export const AGENT_USAGE_MAX_RECORD_BYTES = 8 * 1024 * 1024;
export const AGENT_USAGE_MAX_TOTAL_BYTES = 64 * 1024 * 1024;
export const AGENT_USAGE_FIRST_LINE_BYTES = 65_536;

export const AGENT_USAGE_SH_SCRIPT = String.raw`
${POSIX_PREAMBLE}
[ "$#" -eq 0 ] && exit 0

${PYTHON_HEREDOC_OPEN}
BLOCK_BYTES = 262144
MAX_TOTAL_BYTES = 67108864

CUTOFF_MS = NOW_MS - 330000
TALK_CUTOFF_MS = NOW_MS - 86400000
total_bytes_read = 0
# Claude request ids already counted for some agent.
answered = set()

def nonneg_int(v):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return 0
    n = int(v)
    return n if n >= 0 else 0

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

HELPER_FILE_RE = re.compile(r"^agent-.+\.jsonl$")

def find_claude_helpers(record_path):
    session_dir = record_path[:-len(".jsonl")]
    folder = os.path.join(session_dir, "subagents")
    if os.path.islink(session_dir) or os.path.islink(folder):
        return []
    found = []
    try:
        with os.scandir(folder) as entries:
            for entry in entries:
                try:
                    if HELPER_FILE_RE.match(entry.name) and entry.is_file(follow_symlinks=False):
                        found.append((entry.stat(follow_symlinks=False).st_mtime_ns // 1000000, entry.path))
                except OSError:
                    continue
    except OSError:
        return []
    return found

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

def parse_claude_tail(path, helper=False):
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
        sidechain = helper or bool(obj.get("isSidechain"))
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
        if helper and key in answered:
            continue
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
    answered.update(key for key in entries if key[0] == "req")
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
        f"{it['ts_ms']}:{it['out_tok']}:{fmt_opt_int(it['new_in'])}:{fmt_opt_int(it['cached_in'])}{':1' if it['sidechain'] else ''}"
        for it in items
        if it["ts_ms"] >= CUTOFF_MS
    ]
    rec_s = ",".join(recent) if recent else "-"
    talks_s = ",".join(f"{ts}:{snd}" for ts, snd in talks) if talks else "-"
    cov_s = "1" if covered else "0"
    sys.stdout.write(f"{pid} {latest_s} {ctx_s} {win_s} {rec_s} {talks_s} {cov_s}\n")

agents = []
helper_files = []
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
        agent = [pid, *parse_claude_tail(claude_path)]
        agents.append(agent)
        for mtime_ms, path in find_claude_helpers(claude_path):
            if mtime_ms >= CUTOFF_MS:
                helper_files.append((mtime_ms, path, agent, parse_claude_tail))
        continue
    codex_pair = find_codex_records(pid)
    if codex_pair is not None:
        own_path, sub_paths = codex_pair
        agent = [pid, *parse_codex_tail(own_path, False)]
        agents.append(agent)
        for path in sub_paths:
            try:
                mtime_ms = os.stat(path).st_mtime_ns // 1000000
            except OSError:
                continue
            helper_files.append((mtime_ms, path, agent, parse_codex_tail))

helper_files.sort(key=lambda h: h[0], reverse=True)
taken = set()
for _, path, agent, parse in helper_files:
    if path in taken:
        continue
    taken.add(path)
    items, _, cov = parse(path, True)
    agent[1].extend(items)
    agent[3] = agent[3] and cov and os.access(path, os.R_OK)
for agent in agents:
    emit(*agent)
${PYTHON_HEREDOC_CLOSE}
`.trim();
