/**
 * Opt-in 24-hour retroactive turn, question, and `<hc>` sender-address reader for Simian Space.
 *
 * Shares the `data/simian-space/agent-usage.json` opt-in switch and POSIX `sh` filter
 * family with `usage-script.ts`. Runs once when the window becomes visible after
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
 * never session IDs or file names), validated sender addresses (`t7` or `machine/t7`,
 * `?` when unknown), and punctuation (`:`, `,`, `-`) on `stdout` while silencing `stderr`,
 * so zero conversation text ever reaches the mod, a file, or a log.
 */
import { POSIX_PREAMBLE, PYTHON_HEREDOC_CLOSE, PYTHON_HEREDOC_OPEN } from './shared-python.ts';

export const AGENT_AWAY_MAX_RECORD_BYTES = 8 * 1024 * 1024;
export const AGENT_AWAY_MAX_RECORDS = 40;
export const AGENT_AWAY_MAX_TOTAL_BYTES = 200 * 1024 * 1024;
export const AGENT_AWAY_DEADLINE_MS = 5_000;

export const AGENT_AWAY_SH_SCRIPT = String.raw`
${POSIX_PREAMBLE}

${PYTHON_HEREDOC_OPEN}

MAX_RECORDS = 40

MAX_TOTAL_BYTES = 209715200
DEADLINE_MONO = time.monotonic() + 4.5

CUTOFF_MS = NOW_MS - 86400000
MTIME_CUTOFF_S = (NOW_MS / 1000.0) - 86460.0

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

def extract_first_ts_ms(raw_lines):
    for raw in raw_lines[:32]:
        s_raw = raw.strip()
        if not s_raw.startswith(b"{"):
            continue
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
        if len(s_raw) <= FIRST_LINE_BYTES:
            try:
                obj = json.loads(s_raw.decode("utf-8", "replace"))
                if isinstance(obj, dict):
                    ts = parse_ts_ms(obj.get("timestamp"))
                    if ts is not None:
                        return ts
            except Exception:
                pass
    return None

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

def add_deduped_talk(talk_buckets, ts_ms, sender, digest, merge_window_ms):
    if ts_ms is None or not (CUTOFF_MS <= ts_ms <= MAX_TS_MS):
        return
    key = (sender, digest)
    slots = talk_buckets.setdefault(key, [])
    for idx, prev_ts in enumerate(slots):
        if abs(ts_ms - prev_ts) <= merge_window_ms:
            if ts_ms < prev_ts:
                slots[idx] = ts_ms
            return
    slots.append(ts_ms)

def parse_claude_lines(raw_lines):
    turns = {}
    turn_key_by_uuid = {}
    parent_of_uuid = {}
    questions = {}
    talk_buckets = {}
    last_turn_key = None
    chain_budget = 0

    for idx, raw in enumerate(raw_lines):
        has_end = b"end_turn" in raw
        has_dur = b"turn_duration" in raw
        has_ask = b"AskUserQuestion" in raw
        has_hc = ((b"<hc" in raw) or (b"\\u003chc" in raw)) and ((b'"user"' in raw) or (b"queue-operation" in raw))
        if not (has_end or has_dur or has_ask or has_hc or (chain_budget > 0 and len(raw) <= 16384)):
            if chain_budget > 0:
                chain_budget -= 1
                if b'"type":"user"' in raw or b'"type": "user"' in raw:
                    chain_budget = 0
                    last_turn_key = None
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

        otype = obj.get("type")
        if has_hc:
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

        u = obj.get("uuid")
        pu = obj.get("parentUuid")
        if isinstance(u, str) and u and isinstance(pu, str) and pu:
            parent_of_uuid[u] = pu

        if chain_budget > 0:
            chain_budget -= 1
            if otype == "user":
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

        if has_dur and otype == "system" and obj.get("subtype") == "turn_duration":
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
    return kept_turns, kept_questions, finalize_talks(talk_buckets)

def parse_codex_lines(raw_lines):
    turns = {}
    questions = {}
    talk_buckets = {}

    for idx, raw in enumerate(raw_lines):
        has_tc = b"task_complete" in raw
        has_qu = (b"request_user" in raw) or (b"elicitation" in raw) or (b"approval_request" in raw)
        has_hc = (b"response_item" in raw) and (b'"user"' in raw) and ((b"<hc" in raw) or (b"\\u003chc" in raw))
        if not (has_tc or has_qu or has_hc):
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

        if has_hc and t == "response_item":
            if pl.get("type") == "message" and pl.get("role") == "user":
                cand = extract_codex_opening_text(pl.get("content"))
                if cand and "<hc" in cand:
                    mts = parse_ts_ms(obj.get("timestamp"))
                    for sender, digest in extract_opening_hc_talks(cand):
                        add_deduped_talk(talk_buckets, mts, sender, digest, 0)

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
    return kept_turns, kept_questions, finalize_talks(talk_buckets)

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
        turns, questions, talks = parse_claude_lines(raw_lines)
    else:
        turns, questions, talks = parse_codex_lines(raw_lines)

    matched_pid = pid_by_realpath.get(rp, 0)
    if not turns and not questions and not talks and matched_pid <= 0:
        continue

    event_times = [t["at_ms"] for t in turns] + list(questions) + [ts for ts, _ in talks]
    tail_first = extract_first_ts_ms(raw_lines)
    tail_last = extract_last_ts_ms(raw_lines)
    mtime_ms = max(946684800000, int(mtime * 1000))
    rec_start = (
        head_ts
        if head_ts is not None
        else (tail_first if tail_first is not None else (min(event_times) if event_times else mtime_ms))
    )
    rec_last = max(
        rec_start,
        tail_last if tail_last is not None else 0,
        tail_first if tail_first is not None else 0,
        max(event_times) if event_times else 0,
    )
    if not cut_partial:
        read_from = rec_start
        cut_flag = "0"
    else:
        raw_rf = (
            tail_first
            if tail_first is not None
            else (min(event_times) if event_times else rec_last)
        )
        read_from = min(rec_last, max(rec_start, raw_rf))
        cut_flag = "1"

    turns_s = (
        ",".join(
            f"{t['at_ms']}:{t['dur_ms'] if t['dur_ms'] is not None else '-'}"
            for t in turns
        )
        if turns
        else "-"
    )
    quest_s = ",".join(str(q) for q in questions) if questions else "-"
    talks_s = ",".join(f"{ts}:{snd}" for ts, snd in talks) if talks else "-"
    sys.stdout.write(
        f"{opaque_num} {sw} {matched_pid} {rec_start} {read_from} {rec_last} {cut_flag} {turns_s} {quest_s} {talks_s}\n"
    )
${PYTHON_HEREDOC_CLOSE}
`.trim();
