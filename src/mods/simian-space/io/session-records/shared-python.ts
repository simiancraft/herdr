/**
 * Shared POSIX `sh` guard and shared Python preamble/functions interpolated into
 * both `AGENT_USAGE_SH_SCRIPT` and `AGENT_AWAY_SH_SCRIPT`.
 */

export const POSIX_PREAMBLE = `
[ "$OS" = "Windows_NT" ] && exit 0
case "$(uname -s 2>/dev/null)" in
  Linux|Darwin) ;;
  *) exit 0 ;;
esac
case "$0" in
  ''|*[!0-9]*) ;;
  *) set -- "$0" "$@" ;;
esac
`.trim();

const SHARED_SESSION_PYTHON = String.raw`
import datetime, glob, hashlib, json, os, re, subprocess, sys, time

MAX_RECORD_BYTES = 8388608
FIRST_LINE_BYTES = 65536
SAFE_SID_RE = re.compile(r"^[A-Za-z0-9._-]+$")
ROLLOUT_RE = re.compile(r"^rollout-.*\.jsonl$")
TALK_ADDR_RE = re.compile(r"^(?:[A-Za-z0-9._-]{1,64}/)?t[0-9a-z]{1,8}$")
# These run behind every closing tag of a message, so without bounds a long one could take minutes.
TALK_WRAP_RE = re.compile(r"(?:\s+|<(?:/)?pasted_content\b[^>]{0,200}>|\[(?:Pasted[^\]]{0,200}|Image #\d{1,9})\]){1,16}")
TALK_HC_OPEN_RE = re.compile(r"<hc(\s[^>]{0,1000})?>")
TALK_FROM_ATTR_RE = re.compile(r"""\bfrom=(?:"([^"]*)"|'([^']*)')""")
CODEX_OWN_NOTE_RE = re.compile(r"\s*<(?:turn_aborted|environment_context)\b")
FAST_TS_STR_RE = re.compile(rb'"timestamp"\s*:\s*"([^"]{10,40})"')
FAST_TS_NUM_RE = re.compile(rb'"timestamp"\s*:\s*(\d{10,16})')
PROC_ROOT = os.environ.get("SIMIAN_PROC_ROOT") or "/proc"
HAS_PROC = os.path.isdir(PROC_ROOT)
IS_DARWIN = sys.platform == "darwin" and not HAS_PROC

try:
    NOW_MS = int(os.environ["SIMIAN_NOW_MS"]) if os.environ.get("SIMIAN_NOW_MS") else int(time.time() * 1000)
except Exception:
    NOW_MS = int(time.time() * 1000)
MAX_TS_MS = NOW_MS + 60000
TALK_ECHO_DEDUP_MS = 1800000
PPID_CACHE = None

# More than any answer can hold; a damaged record may also say NaN or Infinity.
MAX_COUNT = 1000000000000

def nonneg_int_or_none(v):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 <= v <= MAX_COUNT:
        return None
    return int(v)

def parse_ts_ms(v):
    if not isinstance(v, bool) and isinstance(v, (int, float)):
        if not 946684800 <= v <= 41024448000000:
            return None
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

def find_open_rollouts(pid):
    """The Codex records that this process or one below it has open."""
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
    return found

def after_wrap(text, pos):
    mw = TALK_WRAP_RE.match(text, pos)
    return mw.end() if mw is not None else pos

def find_next_hc(text, close_idx):
    """Where the next message of a joined prompt begins, or None: behind the first closing tag from
    this one on that has an opening tag after it."""
    while close_idx >= 0:
        after = after_wrap(text, close_idx + 5)
        if TALK_HC_OPEN_RE.match(text, after) is not None:
            return after
        close_idx = text.find("</hc>", close_idx + 5)
    return None

def extract_opening_hc_talks(text, joined=False):
    """The message that opens this prompt. hc hands over each message as a prompt of its own and does
    not mask a tag in its text, so a tag after the first is text. Only with "joined" are all counted.
    The digest goes up to the first closing tag, the only part that is surely the message: a person who
    takes it back may write on behind it. Without a closing tag nothing counts; hc never leaves one out."""
    if not isinstance(text, str) or "<hc" not in text:
        return []
    found = []
    pos = after_wrap(text, 0)
    while pos is not None:
        mt = TALK_HC_OPEN_RE.match(text, pos)
        close_idx = text.find("</hc>", mt.end()) if mt is not None else -1
        if close_idx < 0:
            break
        mf = TALK_FROM_ATTR_RE.search(mt.group(1) or "")
        if mf is not None:
            raw_val = (mf.group(1) if mf.group(1) is not None else (mf.group(2) or "")).strip()
            tok0 = raw_val.split()[0] if raw_val else ""
            sender = tok0 if TALK_ADDR_RE.match(tok0) else "?"
            digest = hashlib.sha256(text[pos:close_idx].encode("utf-8", "replace")).hexdigest()
            found.append((sender, digest))
        pos = find_next_hc(text, close_idx) if joined else None
    return found

def read_codex_prompt(payload, stopped):
    """The messages of a prompt, and whether the next prompt still is the first after a stop. Codex
    joins the messages that wait while a turn is stopped, and writes them down nowhere else."""
    text = extract_codex_opening_text(payload.get("content"))
    if not text or CODEX_OWN_NOTE_RE.match(text):
        return [], stopped
    return extract_opening_hc_talks(text, stopped), False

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

def finalize_talks(talk_buckets):
    out = []
    for (sender, _digest), slots in talk_buckets.items():
        for ts_ms in slots:
            out.append((ts_ms, sender))
    out.sort(key=lambda item: (item[0], item[1]))
    return out
`.trim();

/** With -I, or a `json.py` in the working folder would be run in place of Python's own. */
export const PYTHON_HEREDOC_OPEN = `if command -v python3 >/dev/null 2>&1; then
  python3 -I - "$@" 2>/dev/null <<'PY'
${SHARED_SESSION_PYTHON}`;

export const PYTHON_HEREDOC_CLOSE = `PY
fi
exit 0`;
