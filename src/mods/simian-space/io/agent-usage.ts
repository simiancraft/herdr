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
 * - Matches Codex only when `<pid>` or a descendant holds one unique `rollout-*.jsonl` open.
 * - Deduplicates Claude `requestId` lines and treats `isSidechain` lines as rate-only.
 * - Emits exclusively integer timestamps and token counts (`stdout`), silencing `stderr`,
 *   so conversation text never reaches the mod, any file, or any log.
 */

import { isNonNegativeSafeInt, isPositiveSafeInt, isRecord } from '../model/guards.ts';
import { machineIdOf, machineKeyFromAddress } from '../model/live/draft.ts';
import { isLiveTerminalState } from '../model/live/parse.ts';
import { isValidEpochMs } from '../model/time.ts';
import type { LiveBodyUsageOverlay, LiveInput } from '../model/types.ts';
import type { FactoryLoaderHost } from './factory-loader.ts';

export const AGENT_USAGE_CONFIG_REL_PATH = 'data/simian-space/agent-usage.json';
export const AGENT_USAGE_CONFIG_VERSION = 1;
export const AGENT_USAGE_POLL_INTERVAL_MS = 30_000;
export const AGENT_USAGE_RATE_WINDOW_MS = 300_000;
export const AGENT_USAGE_TAIL_BYTES = 262_144;

const FUTURE_SKEW_TOLERANCE_MS = 60_000;
const STRICT_NUMERIC_LINE_RE = /^\d+ \d+ (?:-|\d+) (?:-|\d+) (?:-|\d+:\d+(?:,\d+:\d+)*)$/;

export interface UsageExecResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

export interface RecentAnswerTokens {
  readonly atMs: number;
  readonly outputTokens: number;
}

export interface ParsedPidUsageRecord {
  readonly pid: number;
  readonly latestAtMs: number;
  readonly contextUsed: number | null;
  readonly contextCapacity: number | null;
  readonly recentAnswers: readonly RecentAnswerTokens[];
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
import datetime, glob, json, os, re, subprocess, sys, time

TAIL_BYTES = 262144
SAFE_SID_RE = re.compile(r"^[A-Za-z0-9._-]+$")
ROLLOUT_RE = re.compile(r"^rollout-.*\.jsonl$")
PROC_ROOT = os.environ.get("SIMIAN_PROC_ROOT") or "/proc"
HAS_PROC = os.path.isdir(PROC_ROOT)
IS_DARWIN = sys.platform == "darwin" and not HAS_PROC

try:
    NOW_MS = int(os.environ["SIMIAN_NOW_MS"]) if os.environ.get("SIMIAN_NOW_MS") else int(time.time() * 1000)
except Exception:
    NOW_MS = int(time.time() * 1000)
CUTOFF_MS = NOW_MS - 330000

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

def parse_ts_ms(v):
    if not isinstance(v, bool) and isinstance(v, (int, float)):
        n = int(v)
        return n if 946684800000 <= n <= 41024448000000 else None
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

def read_tail_lines(path):
    try:
        with open(path, "rb") as f:
            f.seek(0, 2)
            sz = f.tell()
            off = max(0, sz - TAIL_BYTES)
            f.seek(off, 0)
            buf = f.read(TAIL_BYTES)
        if off > 0:
            nl = buf.find(b"\n")
            if nl < 0:
                return []
            buf = buf[nl + 1:]
        return buf.decode("utf-8", "replace").splitlines()
    except Exception:
        return []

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

def find_codex_record(pid):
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
    return next(iter(found)) if len(found) == 1 else None

def parse_claude_tail(path):
    entries = {}
    for idx, line in enumerate(read_tail_lines(path)):
        s = line.strip()
        if not s.startswith("{"):
            continue
        try:
            obj = json.loads(s)
        except Exception:
            continue
        if not isinstance(obj, dict):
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
        ctx_tok = (
            nonneg_int(usage.get("input_tokens"))
            + nonneg_int(usage.get("cache_read_input_tokens"))
            + nonneg_int(usage.get("cache_creation_input_tokens"))
        )
        out_tok = nonneg_int(usage.get("output_tokens"))
        sidechain = bool(obj.get("isSidechain"))
        win = pos_int_or_none(obj.get("model_context_window")) or pos_int_or_none(usage.get("model_context_window"))
        rid = obj.get("requestId")
        key = ("req", rid.strip()) if isinstance(rid, str) and rid.strip() else ("idx", idx)
        prev = entries.get(key)
        if prev is None:
            entries[key] = {"ts_ms": ts_ms, "ctx_tok": ctx_tok, "out_tok": out_tok, "sidechain": sidechain, "win": win}
        else:
            if ts_ms > prev["ts_ms"]:
                prev["ts_ms"] = ts_ms
            if ctx_tok >= prev["ctx_tok"]:
                prev["ctx_tok"] = ctx_tok
            if out_tok > prev["out_tok"]:
                prev["out_tok"] = out_tok
            prev["sidechain"] = prev["sidechain"] or sidechain
            if win is not None:
                prev["win"] = win
    return list(entries.values())

def parse_codex_tail(path):
    entries = {}
    for idx, line in enumerate(read_tail_lines(path)):
        s = line.strip()
        if not s.startswith("{") or "token_count" not in s:
            continue
        try:
            obj = json.loads(s)
        except Exception:
            continue
        if not isinstance(obj, dict):
            continue
        payload = obj.get("payload")
        if not isinstance(payload, dict) or payload.get("type") != "token_count":
            continue
        info = payload.get("info")
        if not isinstance(info, dict):
            continue
        last = info.get("last_token_usage")
        if not isinstance(last, dict) or not has_num(last, ("input_tokens", "output_tokens", "total_tokens")):
            continue
        ts_ms = parse_ts_ms(obj.get("timestamp"))
        if ts_ms is None:
            continue
        in_tok = nonneg_int(last.get("input_tokens"))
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
            entries[key] = {"ts_ms": ts_ms, "ctx_tok": ctx_tok, "out_tok": out_tok, "sidechain": False, "win": win}
        else:
            if ts_ms >= prev["ts_ms"]:
                prev["ts_ms"] = ts_ms
                prev["ctx_tok"] = ctx_tok
                prev["out_tok"] = max(prev["out_tok"], out_tok)
            if win is not None:
                prev["win"] = win
    return list(entries.values())

def emit(pid, items):
    if not items:
        return
    latest_ts = max(it["ts_ms"] for it in items)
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
    recent = [f"{it['ts_ms']}:{it['out_tok']}" for it in items if it["ts_ms"] >= CUTOFF_MS]
    rec_s = ",".join(recent) if recent else "-"
    sys.stdout.write(f"{pid} {latest_ts} {ctx_s} {win_s} {rec_s}\n")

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
        emit(pid, parse_claude_tail(claude_path))
        continue
    codex_path = find_codex_record(pid)
    if codex_path is not None:
        emit(pid, parse_codex_tail(codex_path))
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
    if (line.length === 0 || !STRICT_NUMERIC_LINE_RE.test(line)) {
      continue;
    }
    const parts = line.split(' ');
    if (parts.length !== 5) continue;
    const [pidRaw, timeRaw, ctxRaw, winRaw, answersRaw] = parts;
    if (!(pidRaw && timeRaw && ctxRaw && winRaw && answersRaw)) continue;

    const pid = Number(pidRaw);
    const latestAtMs = Number(timeRaw);
    if (!(isPositiveSafeInt(pid) && isValidEpochMs(latestAtMs))) continue;

    const contextUsed = ctxRaw === '-' ? null : Number(ctxRaw);
    if (contextUsed !== null && !isNonNegativeSafeInt(contextUsed)) continue;

    const contextCapacity = winRaw === '-' ? null : Number(winRaw);
    if (contextCapacity !== null && !isPositiveSafeInt(contextCapacity)) continue;

    const recentAnswers: RecentAnswerTokens[] = [];
    if (answersRaw !== '-') {
      for (const pair of answersRaw.split(',')) {
        const [tsStr, outStr] = pair.split(':');
        if (!(tsStr && outStr)) continue;
        const atMs = Number(tsStr);
        const outputTokens = Number(outStr);
        if (isValidEpochMs(atMs) && isNonNegativeSafeInt(outputTokens)) {
          recentAnswers.push({ atMs, outputTokens });
        }
      }
    }

    byPid.set(pid, {
      pid,
      latestAtMs,
      contextUsed,
      contextCapacity,
      recentAnswers,
    });
  }
  return byPid;
}

/**
 * Formats the 5-minute output token rate (`'38 tok/s out (5m)'`, `'2.4 tok/s out (5m)'`,
 * or `'0 tok/s out (5m)'`) from deduplicated per-answer output token readings.
 */
export function formatOutputRateLabel(
  recentAnswers: readonly RecentAnswerTokens[],
  nowMs: number,
): string {
  const windowStart = nowMs - AGENT_USAGE_RATE_WINDOW_MS;
  const windowEnd = nowMs + FUTURE_SKEW_TOLERANCE_MS;
  let totalOutputTokens = 0;
  for (const ans of recentAnswers) {
    if (ans.atMs >= windowStart && ans.atMs <= windowEnd && ans.outputTokens > 0) {
      totalOutputTokens += ans.outputTokens;
    }
  }
  if (totalOutputTokens <= 0) {
    return '0 tok/s out (5m)';
  }
  const perSec = totalOutputTokens / (AGENT_USAGE_RATE_WINDOW_MS / 1000);
  if (perSec >= 10) {
    return `${Math.round(perSec)} tok/s out (5m)`;
  }
  const rounded = Math.max(0.1, Number(perSec.toFixed(1)));
  return `${rounded} tok/s out (5m)`;
}

/** Projects one terminal's stored reading and `createdMs` onto `Body` fields at `nowMs`. */
export function projectBodyUsageOverlay(
  record: ParsedPidUsageRecord | undefined,
  createdMs: number | null,
  enabled: boolean,
  nowMs: number,
): LiveBodyUsageOverlay {
  if (!enabled || record === undefined) {
    return {
      createdMs,
      contextUsed: null,
      contextCapacity: null,
      rateLabel: null,
    };
  }
  return {
    createdMs,
    contextUsed: record.contextUsed,
    contextCapacity: record.contextUsed !== null ? record.contextCapacity : null,
    rateLabel: formatOutputRateLabel(record.recentAnswers, nowMs),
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
  private readonly lastPollAtByMachineKey = new Map<string, number>();
  private enabled = false;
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
      targets.length === 0
        ? !this.hasPolledConfigRecently(nowMs)
        : targets.some((t) => this.isMachineDue(t.machineKey, nowMs));
    if (!hasDueMachine) {
      return false;
    }

    this.inFlight = true;
    host.spawn(async (asyncHost) => {
      try {
        await this.runPollPass(targets, asyncHost);
      } finally {
        this.inFlight = false;
      }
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
    host: FactoryLoaderHost,
  ): Promise<void> {
    const checkAt = this.deps.now();
    this.lastConfigCheckMs = checkAt;
    const nextEnabled = await loadAgentUsageEnabled(this.deps);
    if (this.closed) return;

    let changed = false;
    if (!nextEnabled) {
      if (this.enabled || this.recordByAddress.size > 0) {
        this.enabled = false;
        this.recordByAddress.clear();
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
    if (dueTargets.length === 0) {
      if (changed) {
        this.rev += 1;
        host.notify();
      }
      return;
    }

    const pidsByMachine = new Map<
      string,
      { machineKey: string | null; addressesByPid: Map<number, string[]> }
    >();

    for (const target of dueTargets) {
      if (this.closed) return;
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
      if (this.closed) return;
      this.lastPollAtByMachineKey.set(bKey, pollStamp);

      const polledAddresses = dueTargets
        .filter((t) => machineIdOf(t.machineKey) === bKey)
        .map((t) => t.address);

      if (
        (bucket.machineKey === null && this.deps.localPlatform() === 'windows') ||
        bucket.addressesByPid.size === 0
      ) {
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
        if (res.code === 0 && res.stdout.length > 0) {
          parsedByPid = parseAgentUsageStdout(res.stdout);
        }
      } catch {
        // Remote or local Windows / unavailable sh -> not reported.
      }

      const matchedAddresses = new Set<string>();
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
        }
      }

      for (const addr of polledAddresses) {
        if (!matchedAddresses.has(addr) && this.recordByAddress.delete(addr)) {
          changed = true;
        }
      }
    }

    if (!this.closed && changed) {
      this.rev += 1;
      host.notify();
    }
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

function sameParsedPidUsageRecord(
  a: ParsedPidUsageRecord | undefined,
  b: ParsedPidUsageRecord,
): boolean {
  if (a === undefined) return false;
  if (
    a.pid !== b.pid ||
    a.latestAtMs !== b.latestAtMs ||
    a.contextUsed !== b.contextUsed ||
    a.contextCapacity !== b.contextCapacity ||
    a.recentAnswers.length !== b.recentAnswers.length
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
      x.outputTokens !== y.outputTokens
    ) {
      return false;
    }
  }
  return true;
}
