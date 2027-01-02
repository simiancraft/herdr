/**
 * Opt-in reader of one agent's past context and token use, from its own Claude Code or Codex
 * session record. Runs only while a view names agents and "Read session records" is on.
 *
 * One `exec('sh', ['-c', script, 'sh', ...agents], { on: machine })` reads at most
 * `AGENT_TRAIL_MAX_AGENTS` agents. Each argument is
 * `pid[,device:inode:start:mark:offset:size[:link...]...]`: what an earlier run already read of each file,
 * so a later run reads only what was added. `start` is the record's first time and `mark` the
 * time of the line at `offset`. A file is read anew when it is another one, shrank, or no longer
 * has those two times in those two places, which a reused inode and a rewritten file do not. Files are read backwards in
 * 4 MB pieces, newest first, until `AGENT_TRAIL_BUDGET_MS` is spent; what was read counts and
 * `knownFrom` says how far back that reaches.
 *
 * Only numbers leave the script: pids, device and inode numbers, byte offsets, file sizes,
 * times, token and tool call counts, pull request numbers, and punctuation; `stderr` is silenced.
 * A time is only taken from a line's own `timestamp`, never from one inside what was said or done.
 *
 * Pull requests: Claude Code notes each one on a `pr-link` line; Codex notes none. One more
 * argument holds a salt and a digest for each repository the mod knows (`repository-digests.ts`);
 * no name stands in it, since every account on the machine can read a process's arguments. The
 * script makes the digest of each name in the record and compares. A pull request of a known one
 * comes out as the position in that list, its number, and its first time; those of any other
 * repository are only counted, once each. `link` is the byte offset of a line that was counted:
 * the next run reads those lines again and judges them against its own list, so a pull request
 * is never counted twice and no position outlives the list it belongs to. When one of those lines
 * is no longer there, the whole record is read anew. Only the session's own record is searched,
 * not those of its sub-agents.
 *
 * Limits: the budget is checked every 4 MB, an alarm ends a run that hangs in the file system,
 * lines over 16 MB are skipped, and at most `MAX_ANSWERS` answers are held.
 *
 * Helpers add to their parent's tokens and tool calls, never to its context, and each bucket
 * says what part was theirs: Claude Code `isSidechain` lines, Codex sub-agent records held open
 * by child processes, and the records of Claude Code sub-agents (`subagents/agent-*.jsonl` in the
 * folder named after the session), finished or not. Not counted: a Codex helper that closed
 * before the first read.
 *
 * A session may have hundreds of Claude Code helpers, so their files are not named one by one:
 * all of them make one line, and the next run gets one time back, written as the file `0:0` with
 * that time in place of an offset. What helpers did up to it is counted for good; the next run
 * opens only files changed since and stops at the first older line. The time lies
 * `HELPER_SETTLE_MS` back, when no answer can still grow. Files are read newest first; when the
 * budget runs out, the line says up to when a file left out was still written.
 */

import { TRAIL_MAX_COARSE, TRAIL_MAX_RESETS } from '../../model/session/trail.ts';
import { RECORD_PYTHON } from './record-python.ts';
import { REPOSITORIES_TAG } from './repository-digests.ts';
import { POSIX_PREAMBLE, PYTHON_HEREDOC_CLOSE, PYTHON_HEREDOC_OPEN } from './shared-python.ts';

export const AGENT_TRAIL_BUDGET_MS = 8_000;
export const AGENT_TRAIL_MAX_AGENTS = 8;
/** The longest time between two points of the last day, and before it: the first that fits. */
export const AGENT_TRAIL_FINE_STRETCH_MS = 300_000;
export const AGENT_TRAIL_COARSE_STRETCHES_MS = [15, 30, 60, 120, 240].map(
  (minutes) => minutes * 60_000,
);
/** At most so many stretches before the last day. */
export const AGENT_TRAIL_MAX_COARSE = TRAIL_MAX_COARSE;
/** Two points for each stretch; the two sides of each reset come on top. */
export const AGENT_TRAIL_MAX_CONTEXT = 2 * (AGENT_TRAIL_MAX_COARSE + 300);
/** The newest pull requests of one record that are kept; `flags` says when some may be missing. */
export const AGENT_TRAIL_MAX_LINKS = 500;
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
MAX_RESETS = ${TRAIL_MAX_RESETS}
FINE_STRETCH_MS = ${AGENT_TRAIL_FINE_STRETCH_MS}
COARSE_STRETCHES_MS = (${AGENT_TRAIL_COARSE_STRETCHES_MS.join(', ')})
MAX_COARSE = ${AGENT_TRAIL_MAX_COARSE}
MAX_LINKS = ${AGENT_TRAIL_MAX_LINKS}
# A pr-link line is some hundred bytes long.
MAX_LINK_BYTES = 4096
# Codex sub-agent records of one agent, each named on its own.
MAX_HELPERS = 8
HELPERS = (0, 0)
HELPER_SETTLE_MS = 900000
# Sets apart the offsets of different helper files.
HELPER_STRIDE = 1 << 48
OPEN_ANSWERS = 8
MAX_ANSWERS = 200000
MIN_TS_MS = NOW_MS - ${AGENT_TRAIL_MAX_SPAN_MS}
RESET_ECHO_MS = ${AGENT_TRAIL_RESET_ECHO_MS}
FIVE_MS = 300000
HOUR_MS = 3600000
COARSE_BEFORE_MS = ((NOW_MS - 86400000) // HOUR_MS) * HOUR_MS
COMPACTED_RE = re.compile(rb'^\{"timestamp":"([^"]{10,40})","type":"compacted"')
# The three fields of a program or file that notes no pull requests.
NO_LINKS = ["-", "-", "-"]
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
    return {"answers": {}, "tools": {}, "resets": [], "links": {}}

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

def take_link(found, line, offset):
    """Notes a pull request at its first time. False for any line that is not one, or an odd one."""
    try:
        obj = json.loads(line.decode("utf-8", "replace"))
    except Exception:
        return False
    if not isinstance(obj, dict) or obj.get("type") != "pr-link":
        return False
    name = obj.get("prRepository")
    number = obj.get("prNumber")
    ts_ms = parse_ts_ms(obj.get("timestamp"))
    if type(name) is not str or not name or type(number) is not int or not 0 < number < 1 << 53:
        return False
    if ts_ms is None or not MIN_TS_MS <= ts_ms <= MAX_TS_MS:
        return False
    # Only A to Z change, as in repositoryDigest; half a character stays apart from every name.
    key = (name.encode("utf-8", "surrogatepass").lower(), number)
    found["links"][key] = min(found["links"].get(key, (ts_ms, offset)), (ts_ms, offset))
    return True

def take_links_again(f, size, offsets, found):
    """Reads earlier pr-link lines again. False when one of them is no longer there as a whole."""
    for offset in offsets:
        if offset >= size:
            return False
        f.seek(max(0, offset - 1))
        if offset > 0 and f.read(1) != b"\n":
            return False
        if not take_link(found, f.readline(MAX_LINK_BYTES), offset):
            return False
    return True

def link_fields(links):
    """Those of known repositories, how many others there are, and where all their lines are."""
    kept = sorted((at, key) for key, at in links.items())[-MAX_LINKS:]
    positions = {name: position_of(name) for name in {name for _, (name, _) in kept}}
    known = [(positions[name], number, ts_ms) for (ts_ms, _), (name, number) in kept if positions[name] is not None]
    offsets = sorted(offset for (_, offset), _ in kept)
    return [join(known), len(kept) - len(known), ",".join(map(str, offsets)) if offsets else "-"]

def take_claude(found, line, offset, helper):
    if len(line) <= MAX_LINK_BYTES and not helper and b'"pr-link"' in line:
        take_link(found, line, offset)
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
    sidechain = helper or bool(obj.get("isSidechain"))
    if obj.get("type") == "system" and obj.get("subtype") == "compact_boundary":
        if not sidechain:
            found["resets"].append((ts_ms, offset))
        return
    msg = obj.get("message")
    if obj.get("type") == "assistant" and isinstance(msg, dict) and isinstance(msg.get("content"), list):
        for n, block in enumerate(msg["content"]):
            if isinstance(block, dict) and block.get("type") == "tool_use":
                bid = block.get("id")
                key = bid if isinstance(bid, str) and bid else (offset, n)
                found["tools"].setdefault(key, (ts_ms, offset, sidechain))
    answer = claude_answer(obj)
    if answer is not None:
        rid, entry = answer
        entry["sidechain"] = sidechain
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
        found["tools"].setdefault(str(cid) if cid else offset, (ts_ms, offset, helper))
    else:
        answer = codex_answer(obj, payload, helper)
        if answer is not None:
            total, entry = answer
            add_answer(found, total if total is not None else offset, entry, offset, merge_codex_answer)

def read_back(f, stop, size, deadline, found, take, since_ms=None):
    """Hands every line between stop and size to take, newest piece first, back to since_ms."""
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
        if since_ms is not None and end > stop:
            first_ms = next((ms for ms in map(line_time, part.split(b"\n", 16)[:16]) if ms is not None), None)
            if first_ms is not None and first_ms <= since_ms:
                break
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
    """Both ends, both sides of each reset, and the lowest and highest of each stretch of the clock."""
    points.sort()
    if len(resets) >= MAX_RESETS:
        # Older resets are missing: a line before the first known one was never like that.
        points = points[bisect.bisect_left(points, (resets[0],)):]
    if len(points) <= MAX_CONTEXT + 2 * len(resets):
        return points
    keep = {0, len(points) - 1}
    for ms in resets:
        at = bisect.bisect_left(points, (ms,))
        keep.update(i for i in (at - 1, at) if 0 <= i < len(points))
    fine_from = (points[-1][0] - 86400000) // HOUR_MS * HOUR_MS
    span = fine_from - points[0][0]
    coarse = next((ms for ms in COARSE_STRETCHES_MS if span <= ms * MAX_COARSE), span)
    ends = {}
    for i, (ms, used) in enumerate(points):
        size = coarse if ms < fine_from else FINE_STRETCH_MS
        pair = ends.setdefault(ms - ms % size, [i, i])
        if used < points[pair[0]][1]:
            pair[0] = i
        if used >= points[pair[1]][1]:
            pair[1] = i
    for pair in ends.values():
        keep.update(pair)
    return [points[i] for i in sorted(keep)]

def join(items):
    return ",".join(":".join(str(v) for v in item) for item in items) if items else "-"

def piece(answers, tools, resets):
    buckets = {}
    def bucket(ms):
        size = HOUR_MS if ms < COARSE_BEFORE_MS else FIVE_MS
        return buckets.setdefault(ms - ms % size, [0] * 9)
    points = []
    for a in answers:
        ms = a["when"]
        sums = bucket(ms)
        for part in (0, 4) if a["sidechain"] else (0,):
            sums[part] += a["out_tok"]
            sums[part + 1] += a["new_in"] or 0
            sums[part + 2] += a["cached_in"] or 0
        sums[8] += 1 if a["new_in"] is None and a["cached_in"] is None else 0
        if not a["sidechain"] and a["ctx_tok"] is not None:
            points.append((ms, a["ctx_tok"]))
    for ms, _, sidechain in tools:
        sums = bucket(ms)
        sums[3] += 1
        sums[7] += 1 if sidechain else 0
    marks = []
    for ms in sorted(ms for ms, _ in resets):
        if not marks or ms - marks[-1] > RESET_ECHO_MS:
            marks.append(ms)
    marks = marks[-MAX_RESETS:]
    return [
        join(thin(points, marks)),
        ",".join(str(ms) for ms in marks) if marks else "-",
        # The part of the helpers follows only where they had one, and last the number of answers
        # that do not say what they read, where there are any.
        join([
            [start] + sums[:8 if any(sums[4:8]) else 4] + sums[8:] * (sums[8] > 0)
            for start, sums in sorted(buckets.items())
        ]),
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
            old_start, old_mark, offset, old_size, old_links = prior
            same_start = start_ms is not None and start_ms == old_start
            if same_start and offset <= old_size <= size and (old_mark is None or mark_at(f, offset) == old_mark):
                stop = offset
        found = new_found()
        if stop > 0 and not codex and not take_links_again(f, size, old_links, found):
            stop = 0
            found = new_found()
        anew = stop == 0
        if codex:
            take = lambda line, offset: take_codex(found, line, offset, helper)
        else:
            take = lambda line, offset: take_claude(found, line, offset, False)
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
        else:
            own_seen.update(key for key in found["answers"] if isinstance(key, str))
            own_seen.update(key for key in found["tools"] if isinstance(key, str))
        offset = settle_offset(answers, settled, line_end)
        if not codex:
            # Read again what helpers are read again for, to know what their records repeat.
            offset = min([offset] + [a["off"] for a in answers if a["when"] > NOW_MS - HELPER_SETTLE_MS])
        flags = 0
        if answers:
            flags = 1
            flags |= 2 if any(a["new_in"] is not None for a in answers) else 0
            flags |= 4 if any(a["cached_in"] is not None for a in answers) else 0
        # Pull requests may be missing: too many, not read back to the start, or begun before MIN_TS_MS.
        begun_before = start_ms is not None and start_ms < MIN_TS_MS
        flags |= 8 if len(found["links"]) > MAX_LINKS or not covered or begun_before else 0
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
        )
        tail = piece(
            [a for a in answers if a["off"] >= offset],
            [t for t in found["tools"].values() if t[1] >= offset],
            [r for r in found["resets"] if r[1] >= offset],
        )
        opt = lambda v: "-" if v is None else v
        fields = [
            "F", pid, *file_key(st), opt(mark_at(f, offset)), offset, size, 1 if helper else 0, 1 if anew else 0, flags,
            opt(start_ms), opt(known), opt(max(limits)[1] if limits else None),
        ] + done + tail + (NO_LINKS if codex else link_fields(found["links"]))
    sys.stdout.write(" ".join(str(v) for v in fields) + "\n")
    return anew

def read_claude_helpers(pid, path, since_ms, deadline, own_seen):
    """One line for all sub-agent records of a session."""
    anew = since_ms is None
    until_ms = max(since_ms or 0, NOW_MS - HELPER_SETTLE_MS)
    found = new_found()
    left_ms = None
    for index, (mtime_ms, helper_path) in enumerate(sorted(find_claude_helpers(path), reverse=True)):
        if since_ms is not None and mtime_ms < since_ms - 60000:
            break
        covered = False
        if time.monotonic() <= deadline and len(found["answers"]) <= MAX_ANSWERS:
            base = index * HELPER_STRIDE
            take = lambda line, offset: take_claude(found, line, base + offset, True)
            try:
                with open(helper_path, "rb") as f:
                    covered = read_back(f, 0, os.fstat(f.fileno()).st_size, deadline, found, take, since_ms)[0]
            except FileNotFoundError:
                continue
            except Exception:
                pass
        if not covered:
            left_ms = max(left_ms or 0, mtime_ms)
    after = since_ms or 0
    answers = [a for key, a in found["answers"].items() if key not in own_seen and a["when"] > after]
    tools = [t for key, t in found["tools"].items() if key not in own_seen and t[0] > after]
    flags = 0
    if answers:
        flags = 1
        flags |= 2 if any(a["new_in"] is not None for a in answers) else 0
        flags |= 4 if any(a["cached_in"] is not None for a in answers) else 0
    fields = (
        ["F", pid, *HELPERS, "-", until_ms, 0, 1, 1 if anew else 0, flags, "-", "-" if left_ms is None else left_ms, "-"]
        + piece([a for a in answers if a["when"] <= until_ms], [t for t in tools if t[0] <= until_ms], [])
        + piece([a for a in answers if a["when"] > until_ms], [t for t in tools if t[0] > until_ms], [])
        + NO_LINKS
    )
    sys.stdout.write(" ".join(str(v) for v in fields) + "\n")

def parse_arg(raw):
    parts = raw.split(",")
    if not parts[0].isdigit():
        return None
    seen = {}
    for part in parts[1:]:
        nums = part.split(":")
        if len(nums) >= 6 and all(n.isdigit() or n == "-" for n in nums):
            dev, ino, start, mark, offset, size, *links = (int(n) if n != "-" else None for n in nums)
            if offset is not None and size is not None and None not in links and len(links) <= MAX_LINKS:
                seen[(dev, ino)] = (start, mark, offset, size, links)
    return int(parts[0]), seen

def parse_repositories(args):
    """The salt and the position of each known repository's digest."""
    for raw in args:
        tag, *rest = raw.split(",")
        if tag == "${REPOSITORIES_TAG}" and rest:
            positions = {}
            for index, digest in enumerate(rest[1:]):
                positions.setdefault(digest, index)
            return os.fsencode(rest[0]), positions
    return b"", {}

def position_of(name):
    if not REPOSITORIES:
        return None
    return REPOSITORIES.get(hashlib.sha256(SALT + b"\n" + name).hexdigest()[:16])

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

SALT, REPOSITORIES = parse_repositories(sys.argv[1:])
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
        if not codex:
            # The time up to which helpers are counted holds for this record only.
            known = file_key(os.stat(own_path)) in seen and HELPERS in seen
            read_file(pid, own_path, False, False, seen, deadline, not known, own_seen)
            read_claude_helpers(pid, own_path, seen[HELPERS][2] if known else None, deadline, own_seen)
            continue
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
