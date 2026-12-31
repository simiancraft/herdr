/**
 * Python shared by the live usage reader and the past-of-an-agent reader: finding the session
 * record of a running process, and taking one answer's numbers from one line of it. Both readers
 * count with these functions and date an answer by its `when`, so their sums agree. Goes after `PYTHON_HEREDOC_OPEN`.
 */

export const RECORD_PYTHON = String.raw`
def nonneg_int(v):
    return nonneg_int_or_none(v) or 0

def pos_int_or_none(v):
    return nonneg_int_or_none(v) or None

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

def claude_answer(obj):
    """One Claude Code line's share of an answer: (requestId or None, numbers), or None."""
    msg = obj.get("message")
    usage = msg.get("usage") if isinstance(msg, dict) else obj.get("usage")
    if not isinstance(usage, dict):
        return None
    if not has_num(usage, ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens", "output_tokens")):
        return None
    ts_ms = parse_ts_ms(obj.get("timestamp"))
    if ts_ms is None:
        return None
    in_v = nonneg_int_or_none(usage.get("input_tokens"))
    cc_v = nonneg_int_or_none(usage.get("cache_creation_input_tokens"))
    cr_v = nonneg_int_or_none(usage.get("cache_read_input_tokens"))
    rid = obj.get("requestId")
    return (rid.strip() if isinstance(rid, str) and rid.strip() else None), {
        "ts_ms": ts_ms,
        "when": ts_ms,
        "ctx_tok": (in_v or 0) + (cc_v or 0) + (cr_v or 0),
        "out_tok": nonneg_int(usage.get("output_tokens")),
        "new_in": (in_v or 0) + (cc_v or 0) if (in_v is not None or cc_v is not None) else None,
        "cached_in": cr_v,
        "sidechain": bool(obj.get("isSidechain")),
        "win": pos_int_or_none(obj.get("model_context_window")) or pos_int_or_none(usage.get("model_context_window")),
    }

def merge_claude_answer(prev, cur):
    # One answer is written in several lines while it grows: its tokens are complete at the last.
    prev["ts_ms"] = prev["when"] = max(prev["ts_ms"], cur["ts_ms"])
    if cur["ctx_tok"] >= prev["ctx_tok"]:
        prev["ctx_tok"] = cur["ctx_tok"]
    if cur["out_tok"] > prev["out_tok"]:
        prev["out_tok"] = cur["out_tok"]
    for part in ("new_in", "cached_in"):
        if cur[part] is not None and (prev[part] is None or cur[part] >= prev[part]):
            prev[part] = cur[part]
    prev["sidechain"] = prev["sidechain"] or cur["sidechain"]
    if cur["win"] is not None:
        prev["win"] = cur["win"]

def codex_answer(obj, payload, sidechain):
    """One Codex token count: (running total or None, numbers), or None."""
    if obj.get("type") != "event_msg" or payload.get("type") != "token_count":
        return None
    info = payload.get("info")
    if not isinstance(info, dict):
        return None
    last = info.get("last_token_usage")
    if not isinstance(last, dict) or not has_num(last, ("input_tokens", "cached_input_tokens", "cache_read_input_tokens", "output_tokens", "total_tokens")):
        return None
    ts_ms = parse_ts_ms(obj.get("timestamp"))
    if ts_ms is None:
        return None
    in_v = nonneg_int_or_none(last.get("input_tokens"))
    cached_v = nonneg_int_or_none(last.get("cached_input_tokens"))
    if cached_v is None:
        cached_v = nonneg_int_or_none(last.get("cache_read_input_tokens"))
    if in_v is not None:
        new_in = max(0, in_v - cached_v) if cached_v is not None else in_v
    else:
        new_in = None
    in_tok = in_v or 0
    out_tok = nonneg_int(last.get("output_tokens"))
    last_tot = nonneg_int(last.get("total_tokens"))
    if last_tot > in_tok + out_tok:
        ctx_tok = last_tot - out_tok
    else:
        ctx_tok = in_tok + nonneg_int(last.get("cache_read_input_tokens")) + nonneg_int(last.get("cache_creation_input_tokens"))
    tot_obj = info.get("total_token_usage")
    cum_tot = pos_int_or_none(tot_obj.get("total_tokens")) if isinstance(tot_obj, dict) else None
    return cum_tot, {
        "ts_ms": ts_ms,
        "when": ts_ms,
        "ctx_tok": ctx_tok,
        "out_tok": out_tok,
        "new_in": new_in,
        "cached_in": cached_v,
        "sidechain": sidechain,
        "win": pos_int_or_none(info.get("model_context_window")),
    }

def merge_codex_answer(prev, cur):
    # Codex sends an unchanged count again later: its tokens were used at the first.
    prev["when"] = min(prev["when"], cur["when"])
    if cur["ts_ms"] >= prev["ts_ms"]:
        prev["ts_ms"] = cur["ts_ms"]
        prev["ctx_tok"] = cur["ctx_tok"]
        prev["out_tok"] = max(prev["out_tok"], cur["out_tok"])
        for part in ("new_in", "cached_in"):
            if cur[part] is not None:
                prev[part] = max(prev[part], cur[part]) if prev[part] is not None else cur[part]
    if cur["win"] is not None:
        prev["win"] = cur["win"]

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
`.trim();
