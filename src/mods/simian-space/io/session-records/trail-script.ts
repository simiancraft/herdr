/**
 * Opt-in reader of one agent's past context and token use, from its own Claude Code or Codex
 * session record. Runs only while a view names agents and "Read session records" is on.
 *
 * One `exec('sh', ['-c', script, 'sh', ...agents], { on: machine })` reads at most
 * `AGENT_TRAIL_MAX_AGENTS` agents. Each argument is
 * `pid[,device:inode:start:mark:offset:size...]`: what an earlier run already read of each file,
 * so a later run reads only what was added. `start` is the record's first time and `mark` the
 * time of the line at `offset`. A file is read anew when it is another one, shrank, or no longer
 * has those two times in those two places, which a reused inode and a rewritten file do not. Files are read backwards in
 * 4 MB pieces, newest first, until `AGENT_TRAIL_BUDGET_MS` is spent; what was read counts and
 * `knownFrom` says how far back that reaches.
 *
 * Only numbers leave the script: pids, device and inode numbers, byte offsets, file sizes,
 * times, token and tool call counts, and punctuation; `stderr` is silenced. A time is only taken
 * from a line's own `timestamp`, never from one inside what was said or done.
 *
 * Limits: the budget is checked every 4 MB, an alarm ends a run that hangs in the file system,
 * lines over 16 MB are skipped, and at most `MAX_ANSWERS` answers are held.
 *
 * Claude Code `isSidechain` lines and Codex sub-agent records held open by child processes add
 * to their parent's tokens and tool calls, never to its context. Not counted: a Codex helper
 * that closed before the first read, and Claude Code sub-agents in files of their own.
 */

import { RECORD_PYTHON } from './record-python.ts';
import { POSIX_PREAMBLE, PYTHON_HEREDOC_CLOSE, PYTHON_HEREDOC_OPEN } from './shared-python.ts';

export const AGENT_TRAIL_BUDGET_MS = 8_000;
export const AGENT_TRAIL_MAX_AGENTS = 8;
export const AGENT_TRAIL_MAX_CONTEXT = 400;
/** Older times are ignored, so a damaged one can neither stretch the trail nor fill the output. */
export const AGENT_TRAIL_MAX_SPAN_MS = 90 * 86_400_000;
export const AGENT_TRAIL_RESET_ECHO_MS = 10_000;

export const AGENT_TRAIL_SH_SCRIPT = String.raw`
${POSIX_PREAMBLE}
[ "$#" -eq 0 ] && exit 0

${PYTHON_HEREDOC_OPEN}
${RECORD_PYTHON}

import bisect, signal

CHUNK_BYTES = 4194304
MAX_LINE_BYTES = 16777216
MAX_CONTEXT = ${AGENT_TRAIL_MAX_CONTEXT}
MAX_RESETS = 200
MAX_HELPERS = 8
OPEN_ANSWERS = 8
MAX_ANSWERS = 200000
MIN_TS_MS = NOW_MS - ${AGENT_TRAIL_MAX_SPAN_MS}
RESET_ECHO_MS = ${AGENT_TRAIL_RESET_ECHO_MS}
FIVE_MS = 300000
HOUR_MS = 3600000
COARSE_BEFORE_MS = ((NOW_MS - 86400000) // HOUR_MS) * HOUR_MS
COMPACTED_RE = re.compile(rb'^\{"timestamp":"([^"]{10,40})","type":"compacted"')
CODEX_CALLS = ("function_call", "custom_tool_call", "local_shell_call", "web_search_call", "tool_search_call")

try:
    BUDGET_S = float(os.environ.get("SIMIAN_TRAIL_BUDGET_MS") or ${AGENT_TRAIL_BUDGET_MS}) / 1000.0
except Exception:
    BUDGET_S = ${AGENT_TRAIL_BUDGET_MS} / 1000.0
DEADLINE = time.monotonic() + BUDGET_S
signal.alarm(int(BUDGET_S) + 4)

def line_time(raw):
    try:
        obj = json.loads(raw.decode("utf-8", "replace"))
    except Exception:
        return None
    return parse_ts_ms(obj.get("timestamp")) if isinstance(obj, dict) else None

def first_time(f, offset):
    """The first time a line states from offset on, within 16 lines and MAX_LINE_BYTES."""
    f.seek(offset)
    left = MAX_LINE_BYTES
    for _ in range(16):
        raw = f.readline(left)
        left -= len(raw)
        if not raw.endswith(b"\n"):
            return None
        ts_ms = line_time(raw)
        if ts_ms is not None:
            return ts_ms
    return None

def mark_at(f, offset):
    """The time of the line that starts at offset, or None."""
    if offset > 0:
        f.seek(offset - 1)
        if f.read(1) != b"\n":
            return None
    f.seek(offset)
    return line_time(f.readline(MAX_LINE_BYTES))

def new_found():
    return {"answers": {}, "tools": {}, "resets": []}

def add_answer(found, key, entry, offset, merge):
    prev = found["answers"].get(key)
    if prev is None:
        entry["off"] = entry["last"] = offset
        entry["first_ms"] = entry["ts_ms"]
        found["answers"][key] = entry
        return
    merge(prev, entry)
    prev["off"] = min(prev["off"], offset)
    prev["last"] = max(prev["last"], offset)
    prev["first_ms"] = min(prev["first_ms"], entry["ts_ms"])

def take_claude(found, line, offset):
    if not (b'"usage"' in line or b'"tool_use"' in line or b"compact_boundary" in line):
        return
    try:
        obj = json.loads(line.decode("utf-8", "replace"))
    except Exception:
        return
    if not isinstance(obj, dict):
        return
    ts_ms = parse_ts_ms(obj.get("timestamp"))
    if ts_ms is None or not MIN_TS_MS <= ts_ms <= MAX_TS_MS:
        return
    if obj.get("type") == "system" and obj.get("subtype") == "compact_boundary":
        if not obj.get("isSidechain"):
            found["resets"].append((ts_ms, offset))
        return
    msg = obj.get("message")
    if obj.get("type") == "assistant" and isinstance(msg, dict) and isinstance(msg.get("content"), list):
        for n, block in enumerate(msg["content"]):
            if isinstance(block, dict) and block.get("type") == "tool_use":
                bid = block.get("id")
                key = bid if isinstance(bid, str) and bid else (offset, n)
                found["tools"].setdefault(key, (ts_ms, offset))
    answer = claude_answer(obj)
    if answer is not None:
        rid, entry = answer
        add_answer(found, rid if rid is not None else offset, entry, offset, merge_claude_answer)

def take_codex(found, line, offset, helper):
    stamp = COMPACTED_RE.match(line)
    if stamp is not None:
        # The line holds the whole kept history: take its time without parsing it.
        ts_ms = parse_ts_ms(stamp.group(1).decode("ascii", "replace"))
        if ts_ms is not None and MIN_TS_MS <= ts_ms <= MAX_TS_MS and not helper:
            found["resets"].append((ts_ms, offset))
        return
    # A call's type ends in "_call"; its (long) output does not.
    if not (b"token_count" in line or b'_call"' in line or b"compacted" in line):
        return
    try:
        obj = json.loads(line.decode("utf-8", "replace"))
    except Exception:
        return
    if not isinstance(obj, dict) or not isinstance(obj.get("payload"), dict):
        return
    ts_ms = parse_ts_ms(obj.get("timestamp"))
    if ts_ms is None or not MIN_TS_MS <= ts_ms <= MAX_TS_MS:
        return
    kind = obj.get("type")
    payload = obj["payload"]
    if kind == "compacted" or (kind == "event_msg" and payload.get("type") == "context_compacted"):
        if not helper:
            found["resets"].append((ts_ms, offset))
    elif kind == "response_item" and payload.get("type") in CODEX_CALLS:
        cid = payload.get("call_id") or payload.get("id")
        found["tools"].setdefault(str(cid) if cid else offset, (ts_ms, offset))
    else:
        answer = codex_answer(obj, payload, helper)
        if answer is not None:
            total, entry = answer
            add_answer(found, total if total is not None else offset, entry, offset, merge_codex_answer)

def read_back(f, stop, size, deadline, found, take):
    """Hands every line between stop and size to take, newest piece first."""
    end = size
    carry = b""
    line_end = None
    while end > stop:
        if end < size and (time.monotonic() > deadline or len(found["answers"]) > MAX_ANSWERS):
            return False, end + len(carry), line_end
        start = max(stop, end - CHUNK_BYTES)
        f.seek(start)
        buf = f.read(end - start) + carry
        end = start
        if start > stop:
            cut = buf.find(b"\n")
            # The start of a line whose start is further back; one that grows too long is let go.
            carry = buf if cut < 0 else buf[:cut + 1]
            if len(carry) > MAX_LINE_BYTES:
                carry = b""
            if cut < 0:
                continue
            part = buf[cut + 1:]
            base = start + cut + 1
        else:
            carry = b""
            part = buf
            base = start
        if line_end is None and part:
            line_end = base + part.rfind(b"\n") + 1
        offset = base
        for line in part.split(b"\n"):
            if line:
                try:
                    take(line, offset)
                except Exception:
                    pass  # A damaged line costs its own numbers, not the whole record's.
            offset += len(line) + 1
    return True, stop, line_end

def settle_offset(answers, stop, line_end):
    """Where the next run starts: before every answer that can still grow."""
    firsts = sorted(a["off"] for a in answers)
    if len(firsts) < OPEN_ANSWERS:
        return stop
    offset = firsts[-OPEN_ANSWERS]
    for a in sorted(answers, key=lambda a: a["last"], reverse=True):
        if a["off"] < offset <= a["last"]:
            offset = a["off"]
    return max(stop, min(offset, line_end) if line_end is not None else offset)

def thin(points, resets):
    points.sort()
    if len(points) <= MAX_CONTEXT:
        return points
    times = [p[0] for p in points]
    keep = {0, len(points) - 1}
    for ms in resets[-100:]:
        at = bisect.bisect_left(times, ms)
        keep.update(i for i in (at - 1, at) if 0 <= i < len(points))
    bins = MAX_CONTEXT - len(keep)
    span = max(1, times[-1] - times[0] + 1)
    peaks = {}
    for i, (ms, used) in enumerate(points):
        slot = (ms - times[0]) * bins // span
        if slot not in peaks or used >= points[peaks[slot]][1]:
            peaks[slot] = i
    keep.update(peaks.values())
    return [points[i] for i in sorted(keep)]

def join(items):
    return ",".join(":".join(str(v) for v in item) for item in items) if items else "-"

def piece(answers, tools, resets, helper):
    buckets = {}
    def bucket(ms):
        size = HOUR_MS if ms < COARSE_BEFORE_MS else FIVE_MS
        return buckets.setdefault(ms - ms % size, [0, 0, 0, 0])
    points = []
    for a in answers:
        ms = a["when"]
        sums = bucket(ms)
        sums[0] += a["out_tok"]
        sums[1] += a["new_in"] or 0
        sums[2] += a["cached_in"] or 0
        if not (helper or a["sidechain"]):
            points.append((ms, a["ctx_tok"]))
    for ms, _ in tools:
        bucket(ms)[3] += 1
    marks = []
    for ms in sorted(ms for ms, _ in resets):
        if not marks or ms - marks[-1] > RESET_ECHO_MS:
            marks.append(ms)
    marks = marks[-MAX_RESETS:]
    return [
        join(thin(points, marks)),
        ",".join(str(ms) for ms in marks) if marks else "-",
        join([[start] + buckets[start] for start in sorted(buckets)]),
    ]

def file_key(st):
    return st.st_dev & 0xffffffffffffffff, st.st_ino

def read_file(pid, path, codex, helper, seen, deadline, force_anew, own_seen):
    with open(path, "rb") as f:
        st = os.fstat(f.fileno())
        size = st.st_size
        prior = seen.get(file_key(st))
        start_ms = first_time(f, 0)
        stop = 0
        if prior is not None and not force_anew:
            old_start, old_mark, offset, old_size = prior
            same_start = start_ms is not None and start_ms == old_start
            if same_start and offset <= old_size <= size and (old_mark is None or mark_at(f, offset) == old_mark):
                stop = offset
        anew = stop == 0
        found = new_found()
        if codex:
            take = lambda line, offset: take_codex(found, line, offset, helper)
        else:
            take = lambda line, offset: take_claude(found, line, offset)
        covered, lowest, line_end = read_back(f, stop, size, deadline, found, take)
        if not covered:
            anew = True
        answers = list(found["answers"].values())
        settled = stop if covered else lowest
        if codex:
            # A forked helper's record repeats its parent's history: count that once.
            same = lambda a: (a["out_tok"], a["new_in"], a["cached_in"], a["ctx_tok"])
            if helper:
                # The next run no longer knows what the parent counted here, so it starts behind it.
                settled = max([settled] + [a["last"] + 1 for a in answers if same(a) in own_seen])
                answers = [a for a in answers if same(a) not in own_seen]
                found["tools"] = {k: v for k, v in found["tools"].items() if k not in own_seen}
            else:
                own_seen.update(same(a) for a in answers)
                own_seen.update(found["tools"])
        offset = settle_offset(answers, settled, line_end)
        flags = 0
        if answers:
            flags = 1
            flags |= 2 if any(a["new_in"] is not None for a in answers) else 0
            flags |= 4 if any(a["cached_in"] is not None for a in answers) else 0
        limits = [(a["when"], a["win"]) for a in answers if a["win"] is not None and not (helper or a["sidechain"])]
        known = None
        if anew:
            # A clock that went back may date an answer before the record's own start.
            begun = start_ms if covered else first_time(f, lowest)
            dated = [a["first_ms"] for a in answers] + ([begun] if begun is not None else [])
            known = min(dated) if dated else None
        done = piece(
            [a for a in answers if a["off"] < offset],
            [t for t in found["tools"].values() if t[1] < offset],
            [r for r in found["resets"] if r[1] < offset],
            helper,
        )
        tail = piece(
            [a for a in answers if a["off"] >= offset],
            [t for t in found["tools"].values() if t[1] >= offset],
            [r for r in found["resets"] if r[1] >= offset],
            helper,
        )
        opt = lambda v: "-" if v is None else v
        fields = [
            "F", pid, *file_key(st), opt(mark_at(f, offset)), offset, size, 1 if helper else 0, 1 if anew else 0, flags,
            opt(start_ms), opt(known), opt(max(limits)[1] if limits else None),
        ] + done + tail
    sys.stdout.write(" ".join(str(v) for v in fields) + "\n")
    return anew

def parse_arg(raw):
    parts = raw.split(",")
    if not parts[0].isdigit():
        return None
    seen = {}
    for part in parts[1:]:
        nums = part.split(":")
        if len(nums) == 6 and all(n.isdigit() or n == "-" for n in nums):
            dev, ino, start, mark, offset, size = (int(n) if n != "-" else None for n in nums)
            if offset is not None and size is not None:
                seen[(dev, ino)] = (start, mark, offset, size)
    return int(parts[0]), seen

def records_of(pid):
    live_start = read_proc_start(pid)
    if live_start is None:
        return None
    path = find_claude_record(pid, live_start)
    if path is not None:
        return False, path, []
    pair = find_codex_records(pid)
    if pair is not None:
        return True, pair[0], pair[1][:MAX_HELPERS]
    return None

agents = [a for a in (parse_arg(raw) for raw in sys.argv[1:]) if a is not None]
sys.stdout.write(f"C {NOW_MS}\n")
for index, (pid, seen) in enumerate(agents):
    left = DEADLINE - time.monotonic()
    if index > 0 and left <= 0:
        sys.stdout.write(f"W {pid}\n")
        continue
    deadline = time.monotonic() + max(0.0, left) / (len(agents) - index)
    try:
        records = records_of(pid)
        if records is None:
            sys.stdout.write(f"N {pid}\n")
            continue
        codex, own_path, helpers = records
        own_seen = set()
        # A new helper may repeat any part of its parent's history: read all of that again.
        fresh = any(file_key(os.stat(path)) not in seen for path in helpers)
        anew = read_file(pid, own_path, codex, False, seen, deadline, fresh, own_seen)
        for helper_path in helpers:
            if time.monotonic() > deadline:
                break
            read_file(pid, helper_path, codex, True, seen, deadline, anew, own_seen)
    except Exception:
        # No line for it: the reader shows a failure and waits its usual turn.
        pass
    sys.stdout.flush()
${PYTHON_HEREDOC_CLOSE}
`.trim();
