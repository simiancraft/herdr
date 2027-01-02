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

import { RECORD_PYTHON } from './record-python.ts';
import { POSIX_PREAMBLE, PYTHON_HEREDOC_CLOSE, PYTHON_HEREDOC_OPEN } from './shared-python.ts';

export const AGENT_USAGE_TAIL_BYTES = 262_144;
export const AGENT_USAGE_MAX_RECORD_BYTES = 8 * 1024 * 1024;
export const AGENT_USAGE_MAX_TOTAL_BYTES = 64 * 1024 * 1024;
export const AGENT_USAGE_FIRST_LINE_BYTES = 65_536;

export const AGENT_USAGE_SH_SCRIPT = String.raw`
${POSIX_PREAMBLE}
[ "$#" -eq 0 ] && exit 0

${PYTHON_HEREDOC_OPEN}
${RECORD_PYTHON}

BLOCK_BYTES = 262144
MAX_TOTAL_BYTES = 67108864

CUTOFF_MS = NOW_MS - 330000
TALK_CUTOFF_MS = NOW_MS - 86400000
total_bytes_read = 0
# Claude request ids already counted for some agent.
answered = set()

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
        found = claude_answer(obj)
        if found is None:
            continue
        rid, entry = found
        key = ("req", rid) if rid is not None else ("idx", idx)
        if helper and key in answered:
            continue
        entry["sidechain"] = entry["sidechain"] or helper
        prev = entries.get(key)
        if prev is None:
            entries[key] = entry
        else:
            merge_claude_answer(prev, entry)
    answered.update(key for key in entries if key[0] == "req")
    return list(entries.values()), finalize_talks(talk_buckets), covered

def parse_codex_tail(path, sidechain=False):
    stopped = False
    entries = {}
    talk_buckets = {}
    raw_lines, covered = read_backward_window(path)
    for idx, raw in enumerate(raw_lines):
        has_tok = b"token_count" in raw
        has_stop = (not sidechain) and (b"turn_aborted" in raw)
        has_hc = (not sidechain) and (b"response_item" in raw) and (b'"user"' in raw) and (stopped or (b"<hc" in raw) or (b"\\u003chc" in raw))
        if not (has_tok or has_hc or has_stop):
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
                talks, stopped = read_codex_prompt(payload, stopped)
                mts = parse_ts_ms(obj.get("timestamp"))
                for sender, digest in talks:
                    add_deduped_talk(talk_buckets, mts, sender, digest, 0)
        if has_stop and obj.get("type") == "event_msg" and payload.get("type") == "turn_aborted":
            stopped = True
        if not has_tok:
            continue
        found = codex_answer(obj, payload, sidechain)
        if found is None:
            continue
        cum_tot, entry = found
        key = ("cum", cum_tot) if cum_tot is not None else ("idx", idx)
        prev = entries.get(key)
        if prev is None:
            entries[key] = entry
        else:
            merge_codex_answer(prev, entry)
    return list(entries.values()), finalize_talks(talk_buckets), covered

def fmt_opt_int(v):
    return str(v) if v is not None else "-"

def emit(pid, items, talks, covered):
    if not items and not talks and covered:
        return
    latest_s = str(max(it["ts_ms"] for it in items)) if items else "-"
    # An answer that does not say what it read leaves the context at the last one that does.
    mains = [it for it in items if not it["sidechain"] and it["ctx_tok"] is not None]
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
        f"{it['when']}:{it['out_tok']}:{fmt_opt_int(it['new_in'])}:{fmt_opt_int(it['cached_in'])}{':1' if it['sidechain'] else ''}"
        for it in items
        if it["when"] >= CUTOFF_MS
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
