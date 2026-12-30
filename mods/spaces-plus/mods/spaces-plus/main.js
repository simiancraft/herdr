// Built from TypeScript: edit src/mods/spaces-plus/main.ts, not this file.
// https://github.com/simiancraft/herdr

// src/mods/spaces-plus/main.ts
import { InputState, ScrollHandle, VirtualListScrollHandle } from "gpui-base";
import { image as image3, View } from "gpui-kit";

// src/mods/spaces-plus/io/commands.ts
import { closeOverlay, openOverlay, run } from "herdr";
var HTTP_URL_PREFIX = /^https?:\/\//i;
var ERROR_PIN_UNAVAILABLE = "Pinned state unavailable for this terminal";
var ERROR_INVALID_URL = "URL must start with http:// or https://";
function errorMessage(err) {
  if (err instanceof Error && err.message.length > 0) return err.message;
  if (typeof err === "string" && err.length > 0) return err;
  return String(err);
}
function closeIfPresent(overlayId) {
  if (overlayId !== null && overlayId.length > 0) {
    closeOverlay(overlayId);
  }
}
function closeModOverlay(overlayId) {
  if (overlayId === null || overlayId.length === 0) {
    return { data: false, error: null };
  }
  try {
    closeOverlay(overlayId);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}
function peekTerminal(body, overlayId) {
  try {
    closeIfPresent(overlayId);
    run("terminal.peek", { terminal: body.address });
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}
function assistTerminal(body, overlayId) {
  try {
    closeIfPresent(overlayId);
    openOverlay({
      kind: "window",
      key: `spaces-plus-assist-${body.address}`,
      width: 780,
      height: 520,
      layout: {
        type: "column",
        children: [
          {
            type: "block",
            size: { px: 32 },
            content: { mod: "peek", props: { terminal: body.address } }
          },
          {
            type: "block",
            content: { terminal: body.address }
          }
        ]
      }
    });
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}
function focusTerminal(body, overlayId) {
  try {
    closeIfPresent(overlayId);
    if (body.paneId !== null) {
      run("agent.focus", { terminal: body.address });
    } else {
      run("terminal.peek", { terminal: body.address });
    }
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}
function pinTerminal(body) {
  if (body.pinned === null) {
    return { data: null, error: ERROR_PIN_UNAVAILABLE };
  }
  try {
    run("terminal.pin", { terminal: body.address, pinned: !body.pinned });
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}
function openExternalUrl(url, cx) {
  if (!HTTP_URL_PREFIX.test(url)) {
    return { data: null, error: ERROR_INVALID_URL };
  }
  try {
    cx.open_url(url);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}

// src/mods/spaces-plus/io/herdr.ts
import { agents, checking, window as herdrWindow, machines, panes, spaces, terminals } from "herdr";

// src/mods/spaces-plus/model/format.ts
function formatAge(sinceMs, nowMs) {
  if (sinceMs === null) return null;
  const diffSec = Math.max(0, Math.floor((nowMs - sinceMs) / 1e3));
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}
function formatAgeLabel(sinceMs, nowMs, source) {
  const age = formatAge(sinceMs, nowMs);
  if (age === null) return "unknown";
  if (source === "terminal") return `~${age} (est.)`;
  return age;
}
function formatShortAge(sinceMs, nowMs, source) {
  if (sinceMs === null) return null;
  const diffSec = Math.max(0, Math.floor((nowMs - sinceMs) / 1e3));
  let unit;
  if (diffSec < 60) {
    unit = `${diffSec}s`;
  } else {
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) {
      unit = `${mins}m`;
    } else {
      const roundedHours = Math.round(mins / 60);
      if (roundedHours < 24) {
        unit = `${roundedHours}h`;
      } else {
        unit = `${Math.max(1, Math.round(roundedHours / 24))}d`;
      }
    }
  }
  return source === "terminal" ? `~${unit}` : unit;
}
function formatAgeAgo(sinceMs, nowMs) {
  const age = formatAge(sinceMs, nowMs);
  return age === null ? null : `${age} ago`;
}
function formatClock(atMs) {
  const d = new Date(atMs);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}
function formatTokens(count) {
  const clamped = Math.max(0, count);
  if (clamped >= 1e6) return `${(clamped / 1e6).toFixed(1)}M`;
  if (clamped >= 1e3) return `${Math.round(clamped / 1e3)}k`;
  return String(clamped);
}
function bodyLabel(body) {
  switch (body.role) {
    case "moon":
      return `☾ ${body.label}`;
    case "planet":
      return body.label;
  }
}
function formatRoleHeading(role) {
  switch (role) {
    case "planet":
      return "Selected planet";
    case "moon":
      return "Selected moon";
  }
}
function formatModel(body) {
  const modelName = body.modelName?.trim() ?? "";
  if (modelName.length === 0) return "unknown";
  const size = body.modelSizeLabel?.trim() ?? "";
  const sizePart = size.length > 0 ? ` · ${size}` : "";
  const sourcePart = body.modelSource === "launch-command" ? " (launch)" : "";
  return `${modelName}${sizePart}${sourcePart}`;
}
function formatSoftwareLine(body) {
  const software = body.software?.trim() ?? "";
  const hasModel = (body.modelName?.trim() ?? "").length > 0;
  if (software.length === 0 && !hasModel) return "unknown";
  if (software.length === 0) return `unknown · ${formatModel(body)}`;
  if (!hasModel) return `${software} · model unknown`;
  return `${software} · ${formatModel(body)}`;
}
function formatCardNumber(num) {
  return num !== null ? `#${num}` : "Draft";
}
function formatLocation(body) {
  return `${body.machineName} / ${body.systemName} / ${body.address}`;
}
function formatConnection(connection, lastSeenMs, nowMs) {
  switch (connection) {
    case "connected":
      return "Connected";
    case "offline": {
      const ago = formatAgeAgo(lastSeenMs, nowMs);
      return ago === null ? "Offline" : `Offline · ${ago}`;
    }
    case "loading":
      return "Loading layout…";
    case "unknown":
      return "Unknown";
  }
}
function formatPauseBanner(reason) {
  if (reason === null) return "⏸ LINE PAUSED";
  const trimmed = reason.trim();
  return trimmed.length > 0 ? `⏸ LINE PAUSED · ${trimmed}` : "⏸ LINE PAUSED";
}
function formatPresenceNote(presence) {
  switch (presence) {
    case "board-and-blueprint":
      return null;
    case "board-only":
      return {
        title: "UNMATCHED BY BLUEPRINT",
        detail: "This station exists on the board but is not defined in the current blueprint."
      };
    case "blueprint-only":
      return {
        title: "UNAVAILABLE ON BOARD",
        detail: "This station is defined in the blueprint but has no matching column on the board."
      };
  }
}
function messageLine(message, fallback) {
  if (message === null) return fallback;
  const trimmed = message.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

// src/mods/spaces-plus/model/live.ts
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function readNonEmptyString(record, key) {
  const value = record[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}
function readTrimmedString(record, key) {
  const value = record[key];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
function readFiniteNumber(record, key) {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function parseAgentStatus(value) {
  if (value === "working" || value === "blocked" || value === "done" || value === "idle" || value === "error") {
    return value;
  }
  return null;
}
function parseBlockedKind(value) {
  if (value === "permission" || value === "question" || value === "auth") {
    return value;
  }
  return null;
}
function parseTerminalState(value) {
  if (value === "live" || value === "finished") {
    return value;
  }
  return "unknown";
}
function parseStringArray(value) {
  if (!Array.isArray(value)) return [];
  const args = [];
  for (const item of value) {
    if (typeof item === "string") {
      args.push(item);
    }
  }
  return args;
}
function extractLabel(labels, targetKey) {
  if (isRecord(labels)) {
    return readTrimmedString(labels, targetKey);
  }
  if (Array.isArray(labels)) {
    const prefix = `${targetKey}=`;
    for (const item of labels) {
      if (typeof item === "string" && item.startsWith(prefix)) {
        const val = item.slice(prefix.length).trim();
        if (val.length > 0) return val;
      }
    }
  }
  return null;
}
function extractProgramName(program) {
  if (!isRecord(program)) return null;
  return readTrimmedString(program, "name");
}
function parseRawTerminal(entry) {
  if (!isRecord(entry)) return null;
  const address = readTrimmedString(entry, "address");
  if (address === null) return null;
  const statusField = entry.status;
  const statusObj = isRecord(statusField) ? statusField : null;
  const reportObj = isRecord(entry.report) ? entry.report : null;
  const foregroundObj = isRecord(entry.foreground) ? entry.foreground : null;
  const status = parseAgentStatus(statusField) ?? (statusObj !== null ? parseAgentStatus(statusObj.state) : null) ?? (reportObj !== null ? parseAgentStatus(reportObj.state) : null);
  const app = (reportObj !== null ? readTrimmedString(reportObj, "app") : null) ?? (statusObj !== null ? readTrimmedString(statusObj, "app") : null) ?? readTrimmedString(entry, "agent") ?? readTrimmedString(entry, "app");
  const statusMessage = (reportObj !== null ? readTrimmedString(reportObj, "msg") ?? readTrimmedString(reportObj, "message") : null) ?? (statusObj !== null ? readTrimmedString(statusObj, "msg") ?? readTrimmedString(statusObj, "message") : null);
  const blockedKind = (reportObj !== null ? parseBlockedKind(reportObj.kind) : null) ?? (statusObj !== null ? parseBlockedKind(statusObj.kind) : null);
  const statusMs = readFiniteNumber(entry, "status_ms") ?? readFiniteNumber(entry, "since_ms") ?? (reportObj !== null ? readFiniteNumber(reportObj, "status_ms") ?? readFiniteNumber(reportObj, "since_ms") ?? readFiniteNumber(reportObj, "since") : null) ?? (statusObj !== null ? readFiniteNumber(statusObj, "status_ms") ?? readFiniteNumber(statusObj, "since_ms") ?? readFiniteNumber(statusObj, "since") : null);
  const reportedTitle = (reportObj !== null ? readTrimmedString(reportObj, "title") : null) ?? (statusObj !== null ? readTrimmedString(statusObj, "title") : null);
  const argv = parseStringArray(entry.argv);
  const foregroundArgv = foregroundObj !== null ? parseStringArray(foregroundObj.argv) : [];
  const cwd = readNonEmptyString(entry, "cwd");
  const foregroundCwd = foregroundObj !== null ? readNonEmptyString(foregroundObj, "cwd") : null;
  return {
    address,
    state: parseTerminalState(entry.state),
    name: readTrimmedString(entry, "name"),
    template: readTrimmedString(entry, "template"),
    title: reportedTitle ?? readTrimmedString(entry, "title"),
    parent: readTrimmedString(entry, "parent"),
    cwd,
    foregroundCwd,
    status,
    app,
    statusMessage,
    blockedKind,
    statusMs,
    programName: extractProgramName(entry.program),
    spaceLabel: extractLabel(entry.labels, "herdr.space"),
    tabLabel: extractLabel(entry.labels, "herdr.tab"),
    argv,
    foregroundArgv
  };
}
var BARE_TERMINAL_ID_RE = /^t\d[0-9a-z]*$/i;
var MAX_LIVE_EVENTS = 50;
function machineKeyFromAddress(address) {
  const slash = address.indexOf("/");
  return slash > 0 ? address.slice(0, slash) : null;
}
function machineIdOf(machineKey) {
  return machineKey === null ? "machine:local" : `machine:${machineKey}`;
}
function machineLabelOf(machineKey) {
  return machineKey === null ? "This computer" : machineKey;
}
function unassignedSystemIdOf(machineId) {
  return `sys:unassigned:${machineId}`;
}
function cleanTerminalTitle(title, address) {
  if (title === null) return null;
  const trimmed = title.trim();
  if (trimmed.length === 0) return null;
  if (trimmed === address) return null;
  const slash = address.indexOf("/");
  const localPart = slash > 0 ? address.slice(slash + 1) : address;
  if (trimmed === localPart) return null;
  if (BARE_TERMINAL_ID_RE.test(trimmed)) return null;
  return trimmed;
}
function chooseLabel(paneName, hcName, template, title, address) {
  const explicitName = paneName ?? hcName;
  if (explicitName !== null && explicitName.length > 0) {
    return { label: explicitName, labelKind: "name" };
  }
  if (template !== null && template.length > 0) {
    return { label: template, labelKind: "role" };
  }
  if (title !== null && title.length > 0) {
    return { label: title, labelKind: "title" };
  }
  return { label: address, labelKind: "address" };
}
function extractModelFromArgv(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === void 0) continue;
    if (arg === "--model") {
      const next = argv[i + 1];
      if (typeof next === "string") {
        const trimmed = next.trim();
        if (trimmed.length > 0 && !trimmed.startsWith("-")) {
          return trimmed;
        }
      }
    } else if (arg.startsWith("--model=")) {
      const val = arg.slice("--model=".length).trim();
      if (val.length > 0 && !val.startsWith("-")) {
        return val;
      }
    }
  }
  return null;
}
function resolveParentAddress(childAddress, rawParent, bodyMap) {
  if (rawParent === null || rawParent.length === 0) return null;
  if (rawParent === childAddress) return null;
  if (bodyMap.has(rawParent)) {
    return rawParent;
  }
  if (!rawParent.includes("/")) {
    const childMachine = machineKeyFromAddress(childAddress);
    if (childMachine !== null) {
      const qualified = `${childMachine}/${rawParent}`;
      if (qualified !== childAddress && bodyMap.has(qualified)) {
        return qualified;
      }
    }
  }
  return null;
}
function createsCycle(childAddress, candidateParent, bodyMap) {
  const visited = /* @__PURE__ */ new Set([childAddress]);
  let current = candidateParent;
  while (current !== null) {
    if (visited.has(current)) return true;
    visited.add(current);
    const node = bodyMap.get(current);
    current = node?.parentAddress ?? null;
  }
  return false;
}
function resolveDirectSpace(draft, spaceById) {
  const { machineKey, agentSpace, spaceLabel } = draft;
  if (agentSpace !== null && agentSpace.length > 0) {
    const exact = spaceById.get(agentSpace);
    if (exact !== void 0) return exact;
    if (machineKey !== null && !agentSpace.includes("/")) {
      const prefixed = spaceById.get(`${machineKey}/${agentSpace}`);
      if (prefixed !== void 0) return prefixed;
    }
  }
  if (spaceLabel !== null && spaceLabel.length > 0) {
    if (spaceLabel.includes("/")) {
      const exact = spaceById.get(spaceLabel);
      if (exact !== void 0) return exact;
    } else if (machineKey !== null) {
      const prefixed = spaceById.get(`${machineKey}/${spaceLabel}`);
      if (prefixed !== void 0) return prefixed;
      const unprefixed = spaceById.get(spaceLabel);
      if (unprefixed !== void 0 && unprefixed.machine === machineKey) {
        return unprefixed;
      }
    } else {
      const localSpace = spaceById.get(spaceLabel);
      if (localSpace !== void 0 && localSpace.machine === null) {
        return localSpace;
      }
    }
  }
  return null;
}
function resolveInheritedSpace(draft, bodyMap, directSpaceByAddress) {
  const direct = directSpaceByAddress.get(draft.body.address) ?? null;
  if (direct !== null) return direct;
  const visited = /* @__PURE__ */ new Set([draft.body.address]);
  let parentAddr = draft.parentAddress;
  while (parentAddr !== null) {
    if (visited.has(parentAddr)) break;
    visited.add(parentAddr);
    const ancestorSpace = directSpaceByAddress.get(parentAddr) ?? null;
    if (ancestorSpace !== null) return ancestorSpace;
    const ancestor = bodyMap.get(parentAddr);
    parentAddr = ancestor?.parentAddress ?? null;
  }
  return null;
}
function connectionStateOf(rawMachine) {
  if (rawMachine === void 0) return "unknown";
  switch (rawMachine.layout) {
    case "ready":
      return "connected";
    case "loading":
      return "loading";
    case "unavailable":
      return "offline";
  }
}
function buildRecentActivity(attentionCount, workingCount, bodyCount) {
  if (attentionCount > 0) return `${attentionCount} needing input`;
  if (workingCount > 0) return `${workingCount} working`;
  if (bodyCount > 0) return "quiet";
  return "no agents";
}
function createDraftFromTerminal(term, agent, pane) {
  const status = term.status;
  if (status === null) {
    throw new Error("Expected terminal with non-null agent status");
  }
  const machineKey = machineKeyFromAddress(term.address);
  const machineId = machineIdOf(machineKey);
  const machineName = machineLabelOf(machineKey);
  const title = cleanTerminalTitle(term.title ?? agent?.title ?? pane?.title ?? null, term.address);
  const { label, labelKind } = chooseLabel(
    agent?.paneName ?? pane?.name ?? null,
    term.name,
    term.template,
    title,
    term.address
  );
  const software = term.app ?? agent?.app ?? term.programName ?? agent?.programName ?? null;
  const launchModel = extractModelFromArgv(term.argv);
  const foregroundModel = launchModel === null ? extractModelFromArgv(term.foregroundArgv) : null;
  const modelName = launchModel ?? foregroundModel;
  const modelSource = launchModel !== null ? "launch-command" : foregroundModel !== null ? "reported" : null;
  const agentSince = agent?.sinceMs ?? null;
  const termSince = term.statusMs;
  const sinceMs = agentSince ?? termSince;
  const sinceSource = agentSince !== null ? "agent" : termSince !== null ? "terminal" : null;
  const isBlocked = status === "blocked";
  const statusMsg = term.statusMessage !== null && term.statusMessage.trim().length > 0 ? term.statusMessage.trim() : null;
  const unreadCompletion = status !== "done" ? false : agent === void 0 ? null : agent.status === "done";
  const body = {
    id: `planet:${term.address}`,
    address: term.address,
    machineId,
    machineName,
    systemId: unassignedSystemIdOf(machineId),
    systemName: "Unassigned",
    paneId: agent?.pane ?? pane?.pane ?? null,
    tabId: agent?.tab ?? pane?.tab ?? term.tabLabel ?? null,
    role: "planet",
    parentId: null,
    label,
    labelKind,
    title,
    software,
    modelName,
    modelSource,
    modelSizeLabel: null,
    sizeBand: "unknown",
    account: null,
    accountInferred: false,
    status,
    sinceMs,
    sinceSource,
    pinned: agent !== void 0 ? agent.pinned : null,
    focused: agent?.focused ?? pane?.focused ?? false,
    unreadCompletion,
    currentTask: !isBlocked ? statusMsg : null,
    lastAction: null,
    lastActionAtMs: null,
    blockedKind: isBlocked ? term.blockedKind : null,
    blockedRequest: isBlocked ? statusMsg : null,
    rateLabel: null,
    intensity: null,
    contextUsed: null,
    contextCapacity: null,
    cwd: term.foregroundCwd ?? pane?.cwd ?? term.cwd ?? null,
    branch: pane?.branch ?? null,
    workstationId: null,
    cardNumber: null,
    cardTitle: null,
    factoryId: null,
    moonIds: [],
    processes: [],
    history: []
  };
  return {
    body,
    parentAddress: null,
    machineKey,
    rawParent: term.parent,
    agentSpace: agent?.space ?? null,
    spaceLabel: term.spaceLabel
  };
}
function createDraftFromAgentFallback(agent, pane) {
  const machineKey = machineKeyFromAddress(agent.address);
  const machineId = machineIdOf(machineKey);
  const machineName = machineLabelOf(machineKey);
  const title = cleanTerminalTitle(agent.title ?? pane?.title ?? null, agent.address);
  const { label, labelKind } = chooseLabel(
    agent.paneName ?? pane?.name ?? null,
    null,
    null,
    title,
    agent.address
  );
  const software = agent.app ?? agent.programName ?? null;
  const body = {
    id: `planet:${agent.address}`,
    address: agent.address,
    machineId,
    machineName,
    systemId: unassignedSystemIdOf(machineId),
    systemName: "Unassigned",
    paneId: agent.pane ?? pane?.pane ?? null,
    tabId: agent.tab ?? pane?.tab ?? null,
    role: "planet",
    parentId: null,
    label,
    labelKind,
    title,
    software,
    modelName: null,
    modelSource: null,
    modelSizeLabel: null,
    sizeBand: "unknown",
    account: null,
    accountInferred: false,
    status: agent.status,
    sinceMs: agent.sinceMs,
    sinceSource: agent.sinceMs !== null ? "agent" : null,
    pinned: agent.pinned,
    focused: agent.focused,
    unreadCompletion: agent.status === "done",
    currentTask: null,
    lastAction: null,
    lastActionAtMs: null,
    blockedKind: null,
    blockedRequest: null,
    rateLabel: null,
    intensity: null,
    contextUsed: null,
    contextCapacity: null,
    cwd: pane?.cwd ?? null,
    branch: pane?.branch ?? null,
    workstationId: null,
    cardNumber: null,
    cardTitle: null,
    factoryId: null,
    moonIds: [],
    processes: [],
    history: []
  };
  return {
    body,
    parentAddress: null,
    machineKey,
    rawParent: null,
    agentSpace: agent.space,
    spaceLabel: null
  };
}
function buildLiveSnapshot(input, nowMs) {
  const paneByTerminal = /* @__PURE__ */ new Map();
  for (const pane of input.panes) {
    if (pane.terminal !== null && !paneByTerminal.has(pane.terminal)) {
      paneByTerminal.set(pane.terminal, pane);
    }
  }
  const agentByAddress = /* @__PURE__ */ new Map();
  for (const agent of input.agents) {
    if (!agentByAddress.has(agent.address)) {
      agentByAddress.set(agent.address, agent);
    }
  }
  const spaceById = /* @__PURE__ */ new Map();
  for (const space of input.spaces) {
    if (!spaceById.has(space.id)) {
      spaceById.set(space.id, space);
    }
  }
  const machineByKey = /* @__PURE__ */ new Map();
  for (const machine of input.machines) {
    if (!machineByKey.has(machine.name)) {
      machineByKey.set(machine.name, machine);
    }
  }
  const seenTerminalAddresses = /* @__PURE__ */ new Set();
  const bodyMap = /* @__PURE__ */ new Map();
  const statuslessLiveTerminals = [];
  for (const term of input.terminals) {
    if (seenTerminalAddresses.has(term.address)) continue;
    seenTerminalAddresses.add(term.address);
    if (term.state !== "live") continue;
    if (term.status === null) {
      statuslessLiveTerminals.push(term);
      continue;
    }
    const agent = agentByAddress.get(term.address);
    const pane = paneByTerminal.get(term.address);
    bodyMap.set(term.address, createDraftFromTerminal(term, agent, pane));
  }
  for (const agent of input.agents) {
    if (seenTerminalAddresses.has(agent.address) || bodyMap.has(agent.address)) continue;
    const pane = paneByTerminal.get(agent.address);
    bodyMap.set(agent.address, createDraftFromAgentFallback(agent, pane));
  }
  for (const draft of bodyMap.values()) {
    const resolved = resolveParentAddress(draft.body.address, draft.rawParent, bodyMap);
    if (resolved !== null && !createsCycle(draft.body.address, resolved, bodyMap)) {
      draft.body.role = "moon";
      draft.parentAddress = resolved;
      draft.body.parentId = `planet:${resolved}`;
    }
  }
  for (const draft of bodyMap.values()) {
    const parentAddr = draft.parentAddress;
    if (parentAddr !== null) {
      const parentDraft = bodyMap.get(parentAddr);
      if (parentDraft !== void 0) {
        parentDraft.body.moonIds.push(draft.body.id);
      }
    }
  }
  for (const term of statuslessLiveTerminals) {
    const parentAddr = resolveParentAddress(term.address, term.parent, bodyMap);
    if (parentAddr === null) continue;
    const parentDraft = bodyMap.get(parentAddr);
    if (parentDraft === void 0) continue;
    const pane = paneByTerminal.get(term.address);
    parentDraft.body.processes.push({
      address: term.address,
      label: term.name ?? term.programName ?? term.address,
      cwd: term.foregroundCwd ?? pane?.cwd ?? term.cwd ?? null
    });
  }
  const directSpaceByAddress = /* @__PURE__ */ new Map();
  for (const draft of bodyMap.values()) {
    directSpaceByAddress.set(draft.body.address, resolveDirectSpace(draft, spaceById));
  }
  const unassignedMachines = /* @__PURE__ */ new Set();
  for (const draft of bodyMap.values()) {
    const resolvedSpace = resolveInheritedSpace(draft, bodyMap, directSpaceByAddress);
    if (resolvedSpace !== null) {
      draft.body.systemId = `sys:${resolvedSpace.id}`;
      draft.body.systemName = resolvedSpace.name;
    } else {
      draft.body.systemId = unassignedSystemIdOf(draft.body.machineId);
      draft.body.systemName = "Unassigned";
      unassignedMachines.add(draft.machineKey);
    }
  }
  const allBodies = Array.from(bodyMap.values(), (d) => d.body);
  const bodyById = new Map(allBodies.map((b) => [b.id, b]));
  const systemCounts = /* @__PURE__ */ new Map();
  const machineCounts = /* @__PURE__ */ new Map();
  for (const b of allBodies) {
    let sc = systemCounts.get(b.systemId);
    if (sc === void 0) {
      sc = { planetIds: [], moonCount: 0, workingCount: 0, attentionCount: 0, totalCount: 0 };
      systemCounts.set(b.systemId, sc);
    }
    sc.totalCount += 1;
    if (b.role === "planet") {
      sc.planetIds.push(b.id);
    } else {
      sc.moonCount += 1;
    }
    if (b.status === "working") sc.workingCount += 1;
    if (b.status === "blocked") sc.attentionCount += 1;
    let mc = machineCounts.get(b.machineId);
    if (mc === void 0) {
      mc = { workingCount: 0, attentionCount: 0, totalAgents: 0 };
      machineCounts.set(b.machineId, mc);
    }
    mc.totalAgents += 1;
    if (b.status === "working") mc.workingCount += 1;
    if (b.status === "blocked") mc.attentionCount += 1;
  }
  const discoveredMachineKeys = /* @__PURE__ */ new Set();
  for (const m of input.machines) discoveredMachineKeys.add(m.name);
  for (const s of input.spaces) discoveredMachineKeys.add(s.machine);
  for (const d of bodyMap.values()) discoveredMachineKeys.add(d.machineKey);
  const orderedMachineKeys = [];
  if (discoveredMachineKeys.has(null)) {
    orderedMachineKeys.push(null);
  }
  for (const key of discoveredMachineKeys) {
    if (key !== null) {
      orderedMachineKeys.push(key);
    }
  }
  const systems = input.spaces.map((space) => {
    const sysId = `sys:${space.id}`;
    const machineId = machineIdOf(space.machine);
    const machineName = machineLabelOf(space.machine);
    const counts = systemCounts.get(sysId);
    const planetIds = counts?.planetIds ?? [];
    const moonCount = counts?.moonCount ?? 0;
    const workingCount = counts?.workingCount ?? 0;
    const attentionCount = counts?.attentionCount ?? 0;
    const totalCount = counts?.totalCount ?? 0;
    const folder = space.folder !== null && space.folder.length > 0 ? space.folder : null;
    return {
      id: sysId,
      machineId,
      machineName,
      name: space.name,
      named: space.named,
      unassigned: false,
      folder,
      branch: space.branch,
      active: space.active,
      planetIds,
      moonCount,
      workingCount,
      attentionCount,
      recentActivity: buildRecentActivity(attentionCount, workingCount, totalCount)
    };
  });
  for (const machineKey of orderedMachineKeys) {
    if (!unassignedMachines.has(machineKey)) continue;
    const machineId = machineIdOf(machineKey);
    const machineName = machineLabelOf(machineKey);
    const sysId = unassignedSystemIdOf(machineId);
    const counts = systemCounts.get(sysId);
    const planetIds = counts?.planetIds ?? [];
    const moonCount = counts?.moonCount ?? 0;
    const workingCount = counts?.workingCount ?? 0;
    const attentionCount = counts?.attentionCount ?? 0;
    const totalCount = counts?.totalCount ?? 0;
    systems.push({
      id: sysId,
      machineId,
      machineName,
      name: "Unassigned",
      named: false,
      unassigned: true,
      folder: null,
      branch: null,
      active: false,
      planetIds,
      moonCount,
      workingCount,
      attentionCount,
      recentActivity: buildRecentActivity(attentionCount, workingCount, totalCount)
    });
  }
  const systemIdsByMachine = /* @__PURE__ */ new Map();
  for (const sys of systems) {
    const list = systemIdsByMachine.get(sys.machineId);
    if (list !== void 0) {
      list.push(sys.id);
    } else {
      systemIdsByMachine.set(sys.machineId, [sys.id]);
    }
  }
  const machinesOut = orderedMachineKeys.map((machineKey) => {
    const machineId = machineIdOf(machineKey);
    const connection = connectionStateOf(machineByKey.get(machineKey));
    const counts = machineCounts.get(machineId);
    return {
      id: machineId,
      machineKey,
      displayName: machineLabelOf(machineKey),
      connection,
      lastSeenMs: null,
      systemIds: systemIdsByMachine.get(machineId) ?? [],
      workingCount: counts?.workingCount ?? 0,
      attentionCount: counts?.attentionCount ?? 0,
      totalAgents: counts?.totalAgents ?? 0,
      gpuUtilization: null
    };
  });
  const attentionQueue = allBodies.filter((b) => b.status === "blocked").sort((a, b) => {
    if (a.sinceMs === null && b.sinceMs === null) return a.address.localeCompare(b.address);
    if (a.sinceMs === null) return 1;
    if (b.sinceMs === null) return -1;
    if (a.sinceMs !== b.sinceMs) return a.sinceMs - b.sinceMs;
    return a.address.localeCompare(b.address);
  }).map((b) => {
    const parent = b.parentId !== null ? bodyById.get(b.parentId) : void 0;
    return {
      id: `att:${b.id}`,
      bodyId: b.id,
      address: b.address,
      name: b.label,
      role: b.role,
      parentName: parent?.label ?? null,
      machineId: b.machineId,
      machineName: b.machineName,
      systemId: b.systemId,
      systemName: b.systemName,
      waitingSinceMs: b.sinceMs,
      blockedKind: b.blockedKind,
      requestSummary: b.blockedRequest,
      lastExchange: null
    };
  });
  const events = allBodies.filter((b) => b.sinceMs !== null).sort((a, b) => {
    if (b.sinceMs !== a.sinceMs) return b.sinceMs - a.sinceMs;
    return a.address.localeCompare(b.address);
  }).slice(0, MAX_LIVE_EVENTS).map((b) => ({
    id: `live-ev-${b.id}`,
    atMs: b.sinceMs,
    kind: b.status === "blocked" ? "attention" : b.status === "done" ? "completion" : "transition",
    title: `${b.label} (${b.status})`,
    detail: formatLocation(b),
    bodyId: b.id,
    cardNumber: null,
    systemId: b.systemId
  }));
  return {
    mode: "live",
    capturedAtMs: nowMs,
    machines: machinesOut,
    systems,
    bodies: allBodies,
    exchanges: [],
    workstations: [],
    attentionQueue,
    factories: [],
    events
  };
}

// src/mods/spaces-plus/io/herdr.ts
function trimToNull(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
function nonEmptyToNull(value) {
  return typeof value === "string" && value.length > 0 ? value : null;
}
function isChecking() {
  return checking();
}
function isWindowVisible() {
  return herdrWindow()?.visible !== false;
}
function readHerdrInput() {
  const rawMachines = machines().map((m) => ({
    name: trimToNull(m.name),
    layout: m.layout
  }));
  const rawSpaces = spaces().map((s) => ({
    id: s.id,
    name: s.name,
    named: s.named,
    folder: nonEmptyToNull(s.folder),
    machine: trimToNull(s.machine),
    branch: trimToNull(s.branch),
    active: s.active
  }));
  const rawAgents = [];
  for (const a of agents()) {
    const status = parseAgentStatus(a.status);
    if (status === null) continue;
    rawAgents.push({
      address: a.address,
      pane: trimToNull(a.pane),
      space: trimToNull(a.space),
      spaceName: trimToNull(a.space_name),
      tab: trimToNull(a.tab),
      status,
      sinceMs: typeof a.since === "number" && Number.isFinite(a.since) ? a.since : null,
      app: trimToNull(a.app),
      programName: extractProgramName(a.program),
      title: trimToNull(a.title),
      paneName: trimToNull(a.pane_name),
      pinned: a.pinned,
      focused: a.focused
    });
  }
  const rawPanes = panes().map((p) => ({
    pane: p.pane,
    terminal: trimToNull(p.terminal),
    tab: p.tab,
    title: trimToNull(p.title),
    name: trimToNull(p.name),
    cwd: nonEmptyToNull(p.cwd),
    branch: trimToNull(p.branch),
    focused: p.focused
  }));
  const rawTerminals = [];
  const terminalEntries = terminals();
  for (const entry of terminalEntries) {
    const parsed = parseRawTerminal(entry);
    if (parsed !== null) {
      rawTerminals.push(parsed);
    }
  }
  return {
    machines: rawMachines,
    spaces: rawSpaces,
    agents: rawAgents,
    panes: rawPanes,
    terminals: rawTerminals
  };
}

// src/mods/spaces-plus/io/props.ts
import * as herdr from "herdr";
var DEFAULT_MOD_PROPS = {
  demo: false,
  overlay: null,
  initialTab: null,
  initialScale: null
};
function parseTopTab(raw) {
  if (raw === "universe" || raw === "factories" || raw === "agents" || raw === "events") {
    return raw;
  }
  return null;
}
function parseUniverseScale(raw) {
  if (raw === "all" || raw === "universe") {
    return "all";
  }
  if (raw === "galaxy" || raw === "system" || raw === "planet") {
    return raw;
  }
  return null;
}
function parseModProps(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ...DEFAULT_MOD_PROPS };
  }
  const rec = raw;
  const demo = rec.demo === true;
  const overlay = typeof rec.overlay === "string" && rec.overlay.trim().length > 0 ? rec.overlay : null;
  const initialTab = parseTopTab(rec.tab);
  const initialScale = parseUniverseScale(rec.scale);
  return { demo, overlay, initialTab, initialScale };
}
function readModProps() {
  return parseModProps(herdr.props());
}

// src/mods/spaces-plus/model/assets.ts
var ART = {
  sky: "mods/spaces-plus/sky.jpg",
  galaxy: "mods/spaces-plus/galaxy.webp",
  system: "mods/spaces-plus/system.png",
  orbit: "mods/spaces-plus/orbit.svg",
  galaxyVariants: [
    "mods/spaces-plus/galaxy.webp",
    "mods/spaces-plus/galaxy-14.webp",
    "mods/spaces-plus/galaxy-15.webp",
    "mods/spaces-plus/galaxy-16.webp"
  ],
  clouds: [
    "mods/spaces-plus/clouds-11.webp",
    "mods/spaces-plus/clouds-12.webp",
    "mods/spaces-plus/clouds-13.webp"
  ],
  rings: ["mods/spaces-plus/rings-9.png", "mods/spaces-plus/rings-10.png"]
};
var ICONS = {
  universe: "mods/spaces-plus/universe.svg",
  agents: "mods/spaces-plus/agents.svg",
  factory: "mods/spaces-plus/factory.svg",
  activity: "mods/spaces-plus/activity.svg",
  attention: "mods/spaces-plus/attention.svg",
  back: "mods/spaces-plus/back.svg",
  close: "mods/spaces-plus/close.svg",
  pin: "mods/spaces-plus/pin.svg",
  peek: "mods/spaces-plus/peek.svg",
  focus: "mods/spaces-plus/focus.svg",
  assist: "mods/spaces-plus/assist.svg",
  replay: "mods/spaces-plus/replay.svg",
  live: "mods/spaces-plus/live.svg"
};
var PLANET_COUNT = 6;
function stableHash(seed) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
function planetArtPath(seed) {
  const index = stableHash(seed) % PLANET_COUNT;
  return `mods/spaces-plus/planet-${index}.webp`;
}
function planetThumbPath(seed) {
  return `mods/spaces-plus/thumb-${stableHash(seed) % PLANET_COUNT}.png`;
}

// src/mods/spaces-plus/model/select.ts
var STATUS_PRIORITY = {
  blocked: 0,
  error: 1,
  done: 2,
  working: 3,
  idle: 4
};
function summarizeBodies(bodies) {
  let working = 0;
  let attention = 0;
  let moons = 0;
  for (const body of bodies) {
    if (body.status === "working") working += 1;
    if (body.status === "blocked") attention += 1;
    if (body.role === "moon") moons += 1;
  }
  return {
    total: bodies.length,
    working,
    attention,
    moons
  };
}
function orderedBodies(bodies) {
  return [...bodies].sort((a, b) => {
    const aPinned = a.pinned === true;
    const bPinned = b.pinned === true;
    if (aPinned !== bPinned) return aPinned ? -1 : 1;
    const pa = STATUS_PRIORITY[a.status];
    const pb = STATUS_PRIORITY[b.status];
    if (pa !== pb) return pa - pb;
    const sa = a.sinceMs ?? Number.MAX_SAFE_INTEGER;
    const sb = b.sinceMs ?? Number.MAX_SAFE_INTEGER;
    if (sa !== sb) return sa - sb;
    return a.address.localeCompare(b.address);
  });
}
function sampleWithPriority(items, limit, isPriority, options) {
  const cap = Math.max(0, Math.floor(limit));
  if (cap === 0 || items.length === 0) {
    return { shown: [], remainder: items.length };
  }
  const selected = [];
  const priority = [];
  const regular = [];
  for (const item of items) {
    if (options?.isSelected?.(item) === true) {
      selected.push(item);
    } else if (isPriority(item)) {
      priority.push(item);
    } else {
      regular.push(item);
    }
  }
  if (options?.comparePriority && priority.length > 1) {
    priority.sort(options.comparePriority);
  }
  const shown = [...selected, ...priority];
  for (const item of regular) {
    if (shown.length >= cap) break;
    shown.push(item);
  }
  return {
    shown,
    remainder: items.length - shown.length
  };
}
function sampleBodiesWithCap(bodies, limit, selectedBodyId) {
  return sampleWithPriority(
    bodies,
    limit,
    (body) => body.status === "blocked" || body.status === "error",
    {
      isSelected: (body) => selectedBodyId !== null && body.id === selectedBodyId,
      comparePriority: (a, b) => (a.sinceMs ?? Number.MAX_SAFE_INTEGER) - (b.sinceMs ?? Number.MAX_SAFE_INTEGER)
    }
  );
}
function contextBand(used, capacity) {
  if (used === null || capacity === null || !Number.isFinite(used) || !Number.isFinite(capacity) || capacity <= 0 || used < 0) {
    return "unknown";
  }
  const ratio = used / capacity;
  if (ratio >= 0.85) return "full";
  if (ratio >= 0.65) return "warm";
  return "ok";
}
function scanEmphasis(scan, body, hasBlockedMoon) {
  switch (scan) {
    case "attention":
      return body.status === "blocked" || body.status === "error" || hasBlockedMoon ? 1 : 0.34;
    case "context": {
      if (body.contextUsed === null || body.contextCapacity === null || !Number.isFinite(body.contextUsed) || !Number.isFinite(body.contextCapacity) || body.contextCapacity <= 0 || body.contextUsed < 0) {
        return 0.55;
      }
      return body.contextUsed / body.contextCapacity >= 0.7 ? 1 : 0.5;
    }
    case "activity":
    case "communication":
    case "consumption":
    case "ownership":
      return 1;
  }
}
function buildCardSearchText(card) {
  const parts = [card.number !== null ? `#${card.number}` : "draft", card.title];
  if (card.waitReason !== null) parts.push(card.waitReason);
  if (card.discrepancy !== null) parts.push(card.discrepancy);
  return parts.join(" ").toLowerCase();
}
function indexFactory(factory) {
  const stationById = /* @__PURE__ */ new Map();
  for (const station of factory.stations) {
    stationById.set(station.id, station);
  }
  const cardById = /* @__PURE__ */ new Map();
  const cardByNumber = /* @__PURE__ */ new Map();
  const cardSearchText = /* @__PURE__ */ new Map();
  for (const card of factory.cards) {
    cardById.set(card.id, card);
    if (card.number !== null) {
      cardByNumber.set(card.number, card);
    }
    cardSearchText.set(card.id, buildCardSearchText(card));
  }
  const cardsByStation = /* @__PURE__ */ new Map();
  for (const station of factory.stations) {
    const resolved = [];
    for (const cardId of station.cardIds) {
      const card = cardById.get(cardId);
      if (card !== void 0) {
        resolved.push(card);
      }
    }
    cardsByStation.set(station.id, resolved);
  }
  const unclassifiedCards = [];
  for (const cardId of factory.unclassifiedCardIds) {
    const card = cardById.get(cardId);
    if (card !== void 0) {
      unclassifiedCards.push(card);
    }
  }
  return {
    stationById,
    cardById,
    cardByNumber,
    cardsByStation,
    unclassifiedCards,
    cardSearchText
  };
}
function indexSnapshot(snapshot) {
  const machineById = /* @__PURE__ */ new Map();
  for (const machine of snapshot.machines) {
    machineById.set(machine.id, machine);
  }
  const systemById = /* @__PURE__ */ new Map();
  const systemsByMachine = /* @__PURE__ */ new Map();
  for (const system of snapshot.systems) {
    systemById.set(system.id, system);
    const group = systemsByMachine.get(system.machineId);
    if (group !== void 0) {
      group.push(system);
    } else {
      systemsByMachine.set(system.machineId, [system]);
    }
  }
  const bodyById = /* @__PURE__ */ new Map();
  const moonsByParent = /* @__PURE__ */ new Map();
  const peersBySystem = /* @__PURE__ */ new Map();
  for (const body of snapshot.bodies) {
    bodyById.set(body.id, body);
    if (body.role === "moon" && body.parentId !== null) {
      const moons = moonsByParent.get(body.parentId);
      if (moons !== void 0) {
        moons.push(body);
      } else {
        moonsByParent.set(body.parentId, [body]);
      }
    } else if (body.role === "planet") {
      const peers = peersBySystem.get(body.systemId);
      if (peers !== void 0) {
        peers.push(body);
      } else {
        peersBySystem.set(body.systemId, [body]);
      }
    }
  }
  const factoryById = /* @__PURE__ */ new Map();
  const factoryIndexById = /* @__PURE__ */ new Map();
  for (const factory of snapshot.factories) {
    factoryById.set(factory.id, factory);
    factoryIndexById.set(factory.id, indexFactory(factory));
  }
  const exchangeById = /* @__PURE__ */ new Map();
  for (const exchange of snapshot.exchanges) {
    exchangeById.set(exchange.id, exchange);
  }
  const workstationById = /* @__PURE__ */ new Map();
  for (const workstation of snapshot.workstations) {
    workstationById.set(workstation.id, workstation);
  }
  const eventById = /* @__PURE__ */ new Map();
  for (const event of snapshot.events) {
    eventById.set(event.id, event);
  }
  const sortedBodies = orderedBodies(snapshot.bodies);
  const eventsDesc = [...snapshot.events].sort(
    (a, b) => b.atMs - a.atMs || a.id.localeCompare(b.id)
  );
  const eventsAsc = [...snapshot.events].sort(
    (a, b) => a.atMs - b.atMs || a.id.localeCompare(b.id)
  );
  return {
    machineById,
    systemById,
    systemsByMachine,
    bodyById,
    moonsByParent,
    peersBySystem,
    factoryById,
    factoryIndexById,
    exchangeById,
    workstationById,
    eventById,
    orderedBodies: sortedBodies,
    eventsDesc,
    eventsAsc
  };
}
function activeFactory(snapshot, index, factoryId) {
  if (factoryId !== null) {
    const found = index.factoryById.get(factoryId);
    if (found !== void 0) return found;
  }
  return snapshot.factories[0] ?? null;
}
function resolveSelection(selection, snapshot, index) {
  switch (selection.kind) {
    case "none":
      return { kind: "none" };
    case "machine": {
      const machine = index.machineById.get(selection.machineId);
      return machine !== void 0 ? { kind: "machine", machine } : { kind: "gone", what: "Machine" };
    }
    case "system": {
      const system = index.systemById.get(selection.systemId);
      return system !== void 0 ? { kind: "system", system } : { kind: "gone", what: "System" };
    }
    case "body": {
      const body = index.bodyById.get(selection.bodyId);
      return body !== void 0 ? { kind: "body", body } : { kind: "gone", what: "Agent" };
    }
    case "exchange": {
      const exchange = index.exchangeById.get(selection.exchangeId);
      return exchange !== void 0 ? { kind: "exchange", exchange } : { kind: "gone", what: "Exchange" };
    }
    case "workstation": {
      const workstation = index.workstationById.get(selection.workstationId);
      return workstation !== void 0 ? { kind: "workstation", workstation } : { kind: "gone", what: "Workstation" };
    }
    case "station": {
      const factory = index.factoryById.get(selection.factoryId);
      const factoryIndex = index.factoryIndexById.get(selection.factoryId);
      if (factory === void 0 || factoryIndex === void 0) {
        return { kind: "gone", what: "Station" };
      }
      if (selection.stationId === "UNCLASSIFIED") {
        return {
          kind: "station",
          factory,
          factoryIndex,
          station: null,
          cards: factoryIndex.unclassifiedCards,
          unclassified: true
        };
      }
      const station = factoryIndex.stationById.get(selection.stationId);
      if (station === void 0) {
        return { kind: "gone", what: "Station" };
      }
      return {
        kind: "station",
        factory,
        factoryIndex,
        station,
        cards: factoryIndex.cardsByStation.get(station.id) ?? [],
        unclassified: false
      };
    }
    case "unclassified": {
      const factory = index.factoryById.get(selection.factoryId);
      const factoryIndex = index.factoryIndexById.get(selection.factoryId);
      if (factory === void 0 || factoryIndex === void 0) {
        return { kind: "gone", what: "Factory" };
      }
      return {
        kind: "unclassified",
        factory,
        factoryIndex,
        cards: factoryIndex.unclassifiedCards
      };
    }
    case "card": {
      const factory = index.factoryById.get(selection.factoryId);
      const factoryIndex = index.factoryIndexById.get(selection.factoryId);
      if (factory === void 0 || factoryIndex === void 0) {
        return { kind: "gone", what: "Card" };
      }
      const card = factoryIndex.cardById.get(selection.cardId);
      if (card === void 0) {
        return { kind: "gone", what: "Card" };
      }
      const fromStation = selection.fromStationId !== null ? factoryIndex.stationById.get(selection.fromStationId) ?? null : null;
      return {
        kind: "card",
        factory,
        factoryIndex,
        card,
        fromStation
      };
    }
    case "attention":
      return { kind: "attention", items: snapshot.attentionQueue };
    case "event": {
      const event = index.eventById.get(selection.eventId);
      return event !== void 0 ? { kind: "event", event } : { kind: "gone", what: "Event" };
    }
  }
}
function sameStringArray(a, b) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}
function sameArray(a, b, sameItem) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (x === void 0 || y === void 0 || !sameItem(x, y)) return false;
  }
  return true;
}
function sameMachine(a, b) {
  if (a === b) return true;
  return a.name === b.name && a.layout === b.layout;
}
function sameSpace(a, b) {
  if (a === b) return true;
  return a.id === b.id && a.name === b.name && a.named === b.named && a.folder === b.folder && a.machine === b.machine && a.branch === b.branch && a.active === b.active;
}
function sameAgent(a, b) {
  if (a === b) return true;
  return a.address === b.address && a.pane === b.pane && a.space === b.space && a.spaceName === b.spaceName && a.tab === b.tab && a.status === b.status && a.sinceMs === b.sinceMs && a.app === b.app && a.programName === b.programName && a.title === b.title && a.paneName === b.paneName && a.pinned === b.pinned && a.focused === b.focused;
}
function samePane(a, b) {
  if (a === b) return true;
  return a.pane === b.pane && a.terminal === b.terminal && a.tab === b.tab && a.title === b.title && a.name === b.name && a.cwd === b.cwd && a.branch === b.branch && a.focused === b.focused;
}
function sameTerminal(a, b) {
  if (a === b) return true;
  return a.address === b.address && a.state === b.state && a.name === b.name && a.template === b.template && a.title === b.title && a.parent === b.parent && a.cwd === b.cwd && a.foregroundCwd === b.foregroundCwd && a.status === b.status && a.app === b.app && a.statusMessage === b.statusMessage && a.blockedKind === b.blockedKind && a.statusMs === b.statusMs && a.programName === b.programName && a.spaceLabel === b.spaceLabel && a.tabLabel === b.tabLabel && sameStringArray(a.argv, b.argv) && sameStringArray(a.foregroundArgv, b.foregroundArgv);
}
function sameLiveInput(a, b) {
  if (a === b) return true;
  return sameArray(a.machines, b.machines, sameMachine) && sameArray(a.spaces, b.spaces, sameSpace) && sameArray(a.agents, b.agents, sameAgent) && sameArray(a.panes, b.panes, samePane) && sameArray(a.terminals, b.terminals, sameTerminal);
}

// src/mods/spaces-plus/model/demo.ts
function demoBody(partial) {
  return {
    paneId: null,
    tabId: null,
    role: "planet",
    parentId: null,
    labelKind: "role",
    title: null,
    software: null,
    modelName: null,
    modelSource: null,
    modelSizeLabel: null,
    sizeBand: "unknown",
    account: null,
    accountInferred: false,
    sinceMs: null,
    sinceSource: "agent",
    pinned: false,
    focused: false,
    unreadCompletion: false,
    currentTask: null,
    lastAction: null,
    lastActionAtMs: null,
    blockedKind: null,
    blockedRequest: null,
    rateLabel: null,
    intensity: null,
    contextUsed: null,
    contextCapacity: null,
    cwd: null,
    branch: null,
    workstationId: null,
    cardNumber: null,
    cardTitle: null,
    factoryId: null,
    moonIds: [],
    processes: [],
    history: [],
    ...partial
  };
}
function buildDemoSnapshot(nowMs) {
  const mins = (m) => nowMs - m * 6e4;
  const { factory, epicCard, schemaCheckCard, designerCard, reviewerCard, landingCard } = buildSynthetic100Factory(nowMs);
  const planetArch = demoBody({
    id: "planet-arch",
    address: "orbital-west/t1",
    machineId: "mach-orbital",
    machineName: "orbital-west",
    systemId: "sys-nav",
    systemName: "Navigation Core",
    paneId: "pane-1",
    tabId: "tab-1",
    label: "Architect",
    title: "claude · nebula-core",
    software: "Claude Code",
    modelName: "Frontier-L",
    modelSource: "reported",
    modelSizeLabel: "undisclosed",
    sizeBand: "large",
    account: "team-primary",
    status: "working",
    sinceMs: mins(14),
    pinned: true,
    currentTask: "Reviewing navigation protocol types and factory reconciliation contracts",
    lastAction: "Published model interfaces for factory stations",
    lastActionAtMs: mins(2),
    rateLabel: "38 tok/s out (5m)",
    intensity: 0.72,
    contextUsed: 168e3,
    contextCapacity: 2e5,
    cwd: "~/work/nebula-core",
    branch: "feat/spaces-plus",
    workstationId: "ws-nav-main",
    processes: [
      {
        address: "orbital-west/t1p1",
        label: "bun test",
        cwd: "~/work/nebula-core"
      }
    ],
    history: [
      {
        id: "h-arch-1",
        atMs: mins(18),
        source: "herdr",
        summary: "Assigned to Navigation Core contract review",
        kind: "assignment"
      },
      {
        id: "h-arch-2",
        atMs: mins(7),
        source: "hc",
        summary: "Spawned subordinate moon Schema Check in shared worktree",
        kind: "state"
      },
      {
        id: "h-arch-3",
        atMs: mins(2),
        source: "hc",
        summary: "Sent interface update to Designer",
        kind: "message"
      }
    ]
  });
  const moonSchema = demoBody({
    id: "moon-schema",
    address: "orbital-west/t1m1",
    machineId: "mach-orbital",
    machineName: "orbital-west",
    systemId: "sys-nav",
    systemName: "Navigation Core",
    tabId: "tab-1",
    role: "moon",
    parentId: "planet-arch",
    label: "Schema Check",
    title: "codex · schema-check",
    software: "Codex",
    modelName: "Coder-M",
    modelSource: "reported",
    modelSizeLabel: "32B active",
    sizeBand: "medium",
    account: "team-primary",
    status: "blocked",
    sinceMs: mins(4),
    currentTask: "Validating migration against legacy blueprint snapshot",
    lastAction: "Requested operator confirmation before pruning stale test fixture",
    lastActionAtMs: mins(4),
    blockedKind: "question",
    blockedRequest: "Confirm whether legacy fixture board-v1.json should be kept for version-mismatch tests or regenerated.",
    rateLabel: "0 tok/s out (5m)",
    intensity: 0.12,
    contextUsed: 44e3,
    contextCapacity: 128e3,
    cwd: "~/work/nebula-core",
    branch: "feat/spaces-plus",
    workstationId: "ws-nav-main",
    history: [
      {
        id: "h-moon-1",
        atMs: mins(7),
        source: "hc",
        summary: "Started by Architect (orbital-west/t1)",
        kind: "assignment"
      },
      {
        id: "h-moon-2",
        atMs: mins(5),
        source: "hc",
        summary: "Found 36-lane snapshot vs 37-lane blueprint mismatch",
        kind: "message"
      },
      {
        id: "h-moon-3",
        atMs: mins(4),
        source: "osc-7501",
        summary: "Blocked: waiting on operator decision for legacy fixture",
        kind: "state"
      }
    ]
  });
  const planetDesign = demoBody({
    id: "planet-design",
    address: "orbital-west/t2",
    machineId: "mach-orbital",
    machineName: "orbital-west",
    systemId: "sys-nav",
    systemName: "Navigation Core",
    paneId: "pane-2",
    tabId: "tab-1",
    label: "Designer",
    title: "codex · nebula-ui",
    software: "Codex",
    modelName: "Astra-6",
    modelSource: "reported",
    modelSizeLabel: "undisclosed",
    sizeBand: "large",
    account: "studio-design",
    status: "working",
    sinceMs: mins(9),
    focused: true,
    currentTask: "Rendering procedural planet sprites and verifying contrast across panels",
    lastAction: "Exported planet-0..5.webp and sky.jpg",
    lastActionAtMs: mins(1),
    rateLabel: "54 tok/s out (5m)",
    intensity: 0.88,
    contextUsed: 76e3,
    contextCapacity: 2e5,
    cwd: "~/work/nebula-ui",
    branch: "feat/spaces-plus",
    workstationId: "ws-nav-ui",
    history: [
      {
        id: "h-des-1",
        atMs: mins(12),
        source: "herdr",
        summary: "Opened visual review for Navigation Core overlay",
        kind: "assignment"
      },
      {
        id: "h-des-2",
        atMs: mins(1),
        source: "hc",
        summary: "Delivered procedural sprites to workspace",
        kind: "message"
      }
    ]
  });
  const planetReview = demoBody({
    id: "planet-review",
    address: "orbital-west/t3",
    machineId: "mach-orbital",
    machineName: "orbital-west",
    systemId: "sys-nav",
    systemName: "Navigation Core",
    paneId: "pane-3",
    tabId: "tab-1",
    label: "Reviewer",
    title: "pi · contrast-audit",
    software: "Pi",
    modelName: "Local-14B",
    modelSource: "reported",
    modelSizeLabel: "14B total",
    sizeBand: "small",
    account: "local-ollama",
    status: "done",
    sinceMs: mins(3),
    unreadCompletion: true,
    currentTask: "Completed strict TypeScript and accessibility contrast audit",
    lastAction: "Reported zero errors across 11 UI modules",
    lastActionAtMs: mins(3),
    rateLabel: "92 tok/s out (5m)",
    intensity: 0.92,
    contextUsed: 24e3,
    contextCapacity: 64e3,
    cwd: "~/work/nebula-ui",
    branch: "feat/spaces-plus",
    workstationId: "ws-nav-ui",
    history: [
      {
        id: "h-rev-1",
        atMs: mins(3),
        source: "osc-7501",
        summary: "Finished audit with unread summary",
        kind: "state"
      }
    ]
  });
  const planetTel = demoBody({
    id: "planet-tel",
    address: "orbital-west/t4",
    machineId: "mach-orbital",
    machineName: "orbital-west",
    systemId: "sys-telemetry",
    systemName: "Telemetry Array",
    paneId: "pane-4",
    tabId: "tab-2",
    label: "Ingest Worker",
    labelKind: "title",
    title: "claude · nebula-telemetry",
    software: "Claude Code",
    modelName: "Frontier-L",
    modelSource: "reported",
    modelSizeLabel: "undisclosed",
    sizeBand: "large",
    account: "team-primary",
    accountInferred: true,
    status: "idle",
    sinceMs: mins(22),
    currentTask: "Idle after backfill; context nearly full",
    lastAction: "Flushed event timeline ring buffer",
    lastActionAtMs: mins(22),
    rateLabel: "0 tok/s out (5m)",
    intensity: 0.08,
    contextUsed: 186e3,
    contextCapacity: 2e5,
    cwd: "~/work/nebula-telemetry",
    branch: "main",
    workstationId: "ws-telemetry",
    history: [
      {
        id: "h-tel-1",
        atMs: mins(22),
        source: "osc-7501",
        summary: "Returned to idle at 93% context",
        kind: "state"
      }
    ]
  });
  const planetForge = demoBody({
    id: "planet-forge",
    address: "forge-east/t9",
    machineId: "mach-forge",
    machineName: "forge-east",
    systemId: "sys-build",
    systemName: "Release Pipeline",
    paneId: "pane-9",
    tabId: "tab-9",
    label: "Landing Driver",
    title: "codex · merge-queue",
    software: "Codex",
    modelName: "Coder-M",
    modelSource: "reported",
    modelSizeLabel: "32B active / 128B total",
    sizeBand: "medium",
    account: "ci-runner",
    status: "working",
    sinceMs: mins(6),
    currentTask: `Running serial merge checks for approved PR #${landingCard.prNumber ?? 410}`,
    lastAction: "Rebased candidate onto main; waiting for test suite",
    lastActionAtMs: mins(1),
    rateLabel: "64 tok/s out (5m)",
    intensity: 0.78,
    cwd: "~/work/nebula-release",
    branch: "release/0.2",
    workstationId: "ws-forge-rel",
    history: [
      {
        id: "h-f-1",
        atMs: mins(6),
        source: "herdr",
        summary: `Claimed Checks pending issue #${landingCard.number ?? 0}`,
        kind: "assignment"
      }
    ]
  });
  const assignments = [
    [planetArch, epicCard],
    [moonSchema, schemaCheckCard],
    [planetDesign, designerCard],
    [planetReview, reviewerCard],
    [planetForge, landingCard]
  ];
  for (const [body, card] of assignments) {
    body.cardNumber = card.number;
    body.cardTitle = card.title;
    body.factoryId = factory.id;
    card.bodyId = body.id;
    card.seatLabel = body.label;
    card.worktreePath = body.cwd;
  }
  const bodies = [
    planetArch,
    moonSchema,
    planetDesign,
    planetReview,
    planetTel,
    planetForge
  ];
  for (const body of bodies) {
    if (body.role === "planet") {
      body.moonIds = bodies.filter((candidate) => candidate.parentId === body.id).map((moon) => moon.id);
    }
  }
  const systemSpecs = [
    {
      id: "sys-nav",
      machineId: "mach-orbital",
      machineName: "orbital-west",
      name: "Navigation Core",
      named: true,
      unassigned: false,
      folder: "~/work/nebula-ui",
      branch: "feat/spaces-plus",
      active: true,
      recentActivity: "2m ago · interface handoff"
    },
    {
      id: "sys-telemetry",
      machineId: "mach-orbital",
      machineName: "orbital-west",
      name: "Telemetry Array",
      named: true,
      unassigned: false,
      folder: "~/work/nebula-telemetry",
      branch: "main",
      active: false,
      recentActivity: "22m ago · quiet (93% ctx)"
    },
    {
      id: "sys-build",
      machineId: "mach-forge",
      machineName: "forge-east",
      name: "Release Pipeline",
      named: true,
      unassigned: false,
      folder: "~/work/nebula-release",
      branch: "release/0.2",
      active: false,
      recentActivity: "1m ago · checks pending"
    },
    {
      id: "sys-archive",
      machineId: "mach-relay",
      machineName: "relay-north",
      name: "Docs Staging",
      named: true,
      unassigned: false,
      folder: "~/work/nebula-docs",
      branch: "main",
      active: false,
      recentActivity: "last seen 42m ago"
    }
  ];
  const systems = systemSpecs.map((spec) => {
    const systemBodies = bodies.filter((body) => body.systemId === spec.id);
    const summary = summarizeBodies(systemBodies);
    return {
      ...spec,
      planetIds: systemBodies.filter((body) => body.role === "planet").map((body) => body.id),
      moonCount: summary.moons,
      workingCount: summary.working,
      attentionCount: summary.attention
    };
  });
  const machineSpecs = [
    {
      id: "mach-orbital",
      machineKey: null,
      displayName: "orbital-west",
      connection: "connected",
      lastSeenMs: nowMs,
      gpuUtilization: "61% VRAM · 48% compute"
    },
    {
      id: "mach-forge",
      machineKey: "forge-east",
      displayName: "forge-east",
      connection: "connected",
      lastSeenMs: nowMs,
      gpuUtilization: "24% VRAM · 19% compute"
    },
    {
      id: "mach-relay",
      machineKey: "relay-north",
      displayName: "relay-north",
      connection: "offline",
      lastSeenMs: mins(42),
      gpuUtilization: null
    }
  ];
  const machines2 = machineSpecs.map((spec) => {
    const machineBodies = bodies.filter((body) => body.machineId === spec.id);
    const summary = summarizeBodies(machineBodies);
    return {
      ...spec,
      systemIds: systems.filter((sys) => sys.machineId === spec.id).map((sys) => sys.id),
      workingCount: summary.working,
      attentionCount: summary.attention,
      totalAgents: summary.total
    };
  });
  const exchanges = [
    {
      id: "ex-1",
      atMs: mins(2),
      fromId: "planet-arch",
      fromLabel: "Architect",
      toId: "planet-design",
      toLabel: "Designer",
      systemId: "sys-nav",
      summary: "Published strict station & reconciliation types",
      body: "Types for Station, discrepancy flags, and body metrics are frozen for pass 1."
    },
    {
      id: "ex-2",
      atMs: mins(4),
      fromId: "moon-schema",
      fromLabel: "Schema Check (moon)",
      toId: "planet-arch",
      toLabel: "Architect",
      systemId: "sys-nav",
      summary: "Blocked on legacy fixture decision",
      body: "board-v1.json has 36 lanes (missing Panel review). Keep for mismatch tests or regenerate?"
    },
    {
      id: "ex-3",
      atMs: mins(6),
      fromId: "planet-design",
      fromLabel: "Designer",
      toId: "planet-review",
      toLabel: "Reviewer",
      systemId: "sys-nav",
      summary: "Requested contrast & reduced-motion audit",
      body: "Verify hot small model, full idle model, and blocked moon stay distinct without motion."
    }
  ];
  const workstationSpecs = [
    {
      id: "ws-nav-main",
      machineName: "orbital-west",
      repository: "example/nebula-core",
      path: "~/work/nebula-core",
      branch: "feat/spaces-plus",
      revision: "a84c21f",
      changedFiles: 6,
      hasConflicts: false,
      activeProcesses: ["bun test --watch"]
    },
    {
      id: "ws-nav-ui",
      machineName: "orbital-west",
      repository: "example/nebula-ui",
      path: "~/work/nebula-ui",
      branch: "feat/spaces-plus",
      revision: "f31b90e",
      changedFiles: 11,
      hasConflicts: false,
      activeProcesses: ["tsc --noEmit"]
    },
    {
      id: "ws-telemetry",
      machineName: "orbital-west",
      repository: "example/nebula-telemetry",
      path: "~/work/nebula-telemetry",
      branch: "main",
      revision: "4c20e8a",
      changedFiles: 0,
      hasConflicts: false,
      activeProcesses: []
    },
    {
      id: "ws-forge-rel",
      machineName: "forge-east",
      repository: "example/nebula-core",
      path: "~/work/nebula-release",
      branch: "release/0.2",
      revision: "91de04b",
      changedFiles: 0,
      hasConflicts: false,
      activeProcesses: ["cargo test --workspace"]
    }
  ];
  const workstations = workstationSpecs.map((spec) => ({
    ...spec,
    bodyIds: bodies.filter((body) => body.workstationId === spec.id).map((body) => body.id)
  }));
  const attentionQueue = [
    {
      id: "att-moon-schema",
      bodyId: "moon-schema",
      address: "orbital-west/t1m1",
      name: "Schema Check",
      role: "moon",
      parentName: "Architect",
      machineId: "mach-orbital",
      machineName: "orbital-west",
      systemId: "sys-nav",
      systemName: "Navigation Core",
      waitingSinceMs: mins(4),
      blockedKind: "question",
      requestSummary: "Confirm whether to preserve legacy 36-lane fixture for mismatch tests.",
      lastExchange: "Schema Check -> Architect (4m ago): board-v1.json lacks Panel review lane."
    }
  ];
  const events = [
    {
      id: "ev-1",
      atMs: mins(1),
      kind: "exchange",
      title: "Procedural sprites delivered",
      detail: "Designer exported sky.jpg, galaxy.webp, system.png, and planet-0..5.webp.",
      bodyId: planetDesign.id,
      cardNumber: designerCard.number,
      systemId: "sys-nav"
    },
    {
      id: "ev-2",
      atMs: mins(3),
      kind: "completion",
      title: "Reviewer finished contrast audit",
      detail: "Unread completion: all three test agents distinguishable with motion off.",
      bodyId: planetReview.id,
      cardNumber: reviewerCard.number,
      systemId: "sys-nav"
    },
    {
      id: "ev-3",
      atMs: mins(4),
      kind: "attention",
      title: "Schema Check (moon) requested input",
      detail: "Subordinate of Architect waiting on legacy board fixture confirmation.",
      bodyId: moonSchema.id,
      cardNumber: schemaCheckCard.number,
      systemId: "sys-nav"
    },
    {
      id: "ev-4",
      atMs: mins(11),
      kind: "transition",
      title: `Issue #${landingCard.number ?? 0} moved Approved -> Checks pending`,
      detail: "Landing Driver claimed serial merge queue slot on forge-east.",
      bodyId: planetForge.id,
      cardNumber: landingCard.number,
      systemId: "sys-build"
    },
    {
      id: "ev-5",
      atMs: mins(16),
      kind: "gap",
      title: "Capture gap (2m)",
      detail: "Telemetry collector paused during host sleep; intermediate moves unobserved.",
      bodyId: null,
      cardNumber: null,
      systemId: null
    }
  ];
  return {
    mode: "demo",
    capturedAtMs: nowMs,
    machines: machines2,
    systems,
    bodies,
    exchanges,
    workstations,
    attentionQueue,
    factories: [factory],
    events
  };
}
function buildSynthetic100Factory(nowMs) {
  const mins = (m) => nowMs - m * 6e4;
  const cards = [];
  let nextNum = 101;
  const kinds = ["feature", "fix", "test", "refactor", "docs", "unknown"];
  const kindSources = [
    "issue-type",
    "label",
    "title-prefix",
    "label",
    "title-prefix",
    null
  ];
  const epicNumber = nextNum;
  nextNum += 1;
  const epicChildNumbers = [];
  const pushCard = (spec) => {
    const num = spec.explicitNumber ?? nextNum++;
    if (spec.parentNumber === epicNumber) {
      epicChildNumbers.push(num);
    }
    const prNumber = spec.prNumber ?? null;
    const card = {
      id: `iss-${num}`,
      number: num,
      title: spec.title,
      kind: spec.kind,
      kindSource: spec.kindSource,
      stationId: spec.stationId,
      trackerState: spec.trackerState ?? "open",
      discrepancy: spec.discrepancy ?? null,
      urgent: spec.urgent ?? false,
      isParent: spec.isParent ?? false,
      parentNumber: spec.parentNumber ?? null,
      childNumbers: [],
      childrenReported: spec.childrenReported ?? null,
      blockedByNumbers: [],
      waitReason: spec.waitReason ?? null,
      placedAtMs: spec.placedMins !== void 0 && spec.placedMins !== null ? mins(spec.placedMins) : null,
      seatLabel: null,
      bodyId: null,
      worktreePath: null,
      prNumber,
      prUrl: prNumber !== null ? `https://github.com/example/nebula-factory/pull/${prNumber}` : null,
      url: `https://github.com/example/nebula-factory/issues/${num}`,
      latestEvidence: spec.evidence ?? null
    };
    cards.push(card);
    return card;
  };
  const epicCard = pushCard({
    explicitNumber: epicNumber,
    stationId: "C5",
    title: "Epic: Reconcile factory statechart lanes and family views",
    kind: "feature",
    kindSource: "issue-type",
    isParent: true,
    waitReason: "10 child issues active across Inbox, Ready, and Parked",
    placedMins: 46,
    evidence: "Carved into 10 tracked work orders; 5 ready for coding dispatch."
  });
  for (let i = 0; i < 3; i += 1) {
    pushCard({
      stationId: "C5",
      title: `Epic: Parallel telemetry collector phase ${i + 2}`,
      kind: "feature",
      kindSource: "title-prefix",
      isParent: false,
      waitReason: "Waiting on child rollups",
      placedMins: 90 + i * 25
    });
  }
  const inboxEpicTitles = [
    "feat: surface unavailable stations distinctly from empty lanes",
    "test: verify family filter counts parent separately from children",
    "docs: document burndown blueprint version comparison rules",
    "refactor: isolate board discrepancy reporting from alerts"
  ];
  for (let i = 0; i < 4; i += 1) {
    pushCard({
      stationId: "A1",
      title: inboxEpicTitles[i] ?? "Child intake item",
      kind: kinds[i % 4] ?? "feature",
      kindSource: kindSources[i % 4] ?? "title-prefix",
      parentNumber: epicNumber,
      waitReason: "Awaiting appraisal",
      placedMins: 18 + i * 7
    });
  }
  for (let i = 0; i < 4; i += 1) {
    pushCard({
      stationId: "A1",
      title: `Intake work order #${i + 1}: evaluate remote machine reconnection`,
      kind: kinds[(i + 1) % kinds.length] ?? "unknown",
      kindSource: kindSources[(i + 1) % kindSources.length] ?? null,
      waitReason: "Unappraised",
      placedMins: 35 + i * 9
    });
  }
  const schemaCheckCard = pushCard({
    stationId: "B1",
    title: "fix: preserve unavailable blueprint lanes on 36-status boards",
    kind: "fix",
    kindSource: "title-prefix",
    parentNumber: epicNumber,
    waitReason: "Eligible for coding seat (WIP limit shared)",
    placedMins: 12,
    evidence: "Reproduced mismatch between 36-lane board and 37-lane blueprint."
  });
  const designerCard = pushCard({
    stationId: "B1",
    title: "feat: render stellar canvas and rail shell for overlay",
    kind: "feature",
    kindSource: "title-prefix",
    parentNumber: epicNumber,
    waitReason: "Eligible for coding seat (WIP limit shared)",
    placedMins: 18,
    evidence: "Appraised and ready for dispatch."
  });
  const reviewerCard = pushCard({
    stationId: "B1",
    title: "test: verify reduced-motion visual indicators across cards",
    kind: "test",
    kindSource: "title-prefix",
    parentNumber: epicNumber,
    waitReason: "Eligible for coding seat (WIP limit shared)",
    placedMins: 24,
    evidence: "Appraised and ready for dispatch."
  });
  pushCard({
    stationId: "B1",
    title: "feat: add searchable lane drawer with filtered totals",
    kind: "feature",
    kindSource: "title-prefix",
    parentNumber: epicNumber,
    waitReason: "Eligible for coding seat (WIP limit shared)",
    placedMins: 30,
    evidence: "Appraised and ready for dispatch."
  });
  pushCard({
    stationId: "B1",
    title: "refactor: keep closed parked issues in recorded lane",
    kind: "refactor",
    kindSource: "title-prefix",
    parentNumber: epicNumber,
    waitReason: "Eligible for coding seat (WIP limit shared)",
    placedMins: 36,
    evidence: "Appraised and ready for dispatch."
  });
  pushCard({
    stationId: "B1",
    title: "fix: trim trailing whitespace in terminal copy helper",
    kind: "fix",
    kindSource: "label",
    waitReason: "Unrelated ready item",
    placedMins: 28
  });
  pushCard({
    stationId: "C1",
    title: "feat: multi-machine event replay compaction",
    kind: "feature",
    kindSource: "label",
    isParent: false,
    waitReason: "Queued for carving",
    placedMins: 52
  });
  pushCard({
    stationId: "F1",
    title: "feat: serial merge queue check runner",
    kind: "feature",
    kindSource: "title-prefix",
    prNumber: 412,
    waitReason: "Queued for serial merge",
    placedMins: 14
  });
  pushCard({
    stationId: "F1",
    title: "fix: keep pane focus after dismissing peek overlay",
    kind: "fix",
    kindSource: "title-prefix",
    prNumber: 415,
    waitReason: "Waiting behind #412 in merge queue",
    placedMins: 9
  });
  const landingCard = pushCard({
    stationId: "F3",
    title: "feat: hardware-accelerated canvas background layer",
    kind: "feature",
    kindSource: "title-prefix",
    prNumber: 410,
    waitReason: "CI checks running on forge-east",
    placedMins: 6,
    evidence: "18 of 20 checks green; integration suite active."
  });
  for (let i = 0; i < 5; i += 1) {
    pushCard({
      stationId: "W1",
      title: `feat: downstream consumer step ${i + 1}`,
      kind: i % 2 === 0 ? "feature" : "test",
      kindSource: "label",
      waitReason: "Waiting on sibling PR merge",
      placedMins: 40 + i * 11
    });
  }
  for (let i = 0; i < 2; i += 1) {
    pushCard({
      stationId: "W2",
      title: `refactor: follow-up cleanup batch ${i + 1}`,
      kind: "refactor",
      kindSource: "title-prefix",
      waitReason: "Paused while parent epic revisits cut",
      placedMins: 65 + i * 15
    });
  }
  pushCard({
    stationId: "Q1",
    title: "feat: ambiguous scope split on legacy sync",
    kind: "unknown",
    kindSource: null,
    urgent: true,
    waitReason: "Carve retries exhausted (3/3)",
    placedMins: 112
  });
  pushCard({
    stationId: "Q2",
    title: "fix: flaky race during concurrent checkout cleanup",
    kind: "fix",
    kindSource: "label",
    urgent: true,
    prNumber: 398,
    waitReason: "Catch-up retries exhausted after base conflict",
    placedMins: 84
  });
  for (let i = 0; i < 3; i += 1) {
    pushCard({
      stationId: "H1",
      title: `Decision: retention policy for event bodies #${i + 1}`,
      kind: "docs",
      kindSource: "label",
      urgent: true,
      waitReason: "Operator policy choice required",
      placedMins: 55 + i * 20
    });
  }
  for (let i = 0; i < 2; i += 1) {
    pushCard({
      stationId: "H2",
      title: `Manual check: external webhook credentials #${i + 1}`,
      kind: "fix",
      kindSource: "label",
      urgent: true,
      waitReason: "Requires manual credential rotation",
      placedMins: 70 + i * 18
    });
  }
  pushCard({
    stationId: "P1",
    title: "feat: optional animated shuttle trails for high-DPI displays",
    kind: "feature",
    kindSource: "title-prefix",
    parentNumber: epicNumber,
    waitReason: "Deferred until static mode verified",
    placedMins: 240
  });
  for (let i = 0; i < 2; i += 1) {
    pushCard({
      stationId: "P1",
      title: `fix: legacy layout workaround #${i + 1} (closed on GitHub)`,
      kind: "fix",
      kindSource: "label",
      trackerState: "closed",
      discrepancy: "Issue is Closed in GitHub tracker but still recorded in Parked on the board. Kept here without double-counting in Done.",
      waitReason: "Board discrepancy (closed in tracker)",
      placedMins: 480 + i * 60
    });
  }
  for (let i = 0; i < 4; i += 1) {
    pushCard({
      stationId: "P1",
      title: `Parked proposal #${i + 1}: secondary theme presets`,
      kind: i % 2 === 0 ? "docs" : "feature",
      kindSource: "label",
      waitReason: "Deliberate hold",
      placedMins: 320 + i * 30
    });
  }
  const unclassifiedCardIds = [];
  for (let i = 0; i < 2; i += 1) {
    const unc = pushCard({
      stationId: null,
      title: `Unplaced card #${i + 1}: missing board Status field`,
      kind: "unknown",
      kindSource: null,
      waitReason: "No status or phase recorded on board",
      placedMins: 150 + i * 25
    });
    unclassifiedCardIds.push(unc.id);
  }
  for (let i = 0; i < 40; i += 1) {
    pushCard({
      stationId: "T1",
      title: `Delivered change #${i + 1}`,
      kind: kinds[i % 5] ?? "feature",
      kindSource: kindSources[i % 5] ?? "title-prefix",
      trackerState: "closed"
    });
  }
  for (let i = 0; i < 15; i += 1) {
    pushCard({
      stationId: "T2",
      title: `Closed without code #${i + 1}`,
      kind: "docs",
      kindSource: "label",
      trackerState: "closed"
    });
  }
  epicCard.childNumbers = epicChildNumbers;
  epicCard.childrenReported = epicChildNumbers.length;
  const byStation = (stationId) => cards.filter((card) => card.stationId === stationId).map((card) => card.id);
  const oldestPlacedAt = (stationId) => {
    let oldest = null;
    for (const card of cards) {
      if (card.stationId !== stationId || card.placedAtMs === null) continue;
      if (oldest === null || card.placedAtMs < oldest) oldest = card.placedAtMs;
    }
    return oldest;
  };
  const stations = [
    // Carving & Dependencies (left column)
    {
      id: "C1",
      code: "C1",
      label: "To carve",
      phaseId: "phase-carving",
      column: "carving",
      presence: "board-and-blueprint",
      role: "work",
      cardIds: byStation("C1"),
      oldestPlacedAtMs: oldestPlacedAt("C1"),
      exits: [{ toStationId: "C5", label: "Carve & spawn", condition: "Cut confirmed" }],
      metrics: { arrivals: 3, departures: 2, retries: 0, waitingShare: "68% wait" }
    },
    {
      id: "C5",
      code: "C5",
      label: "Epic in flight",
      phaseId: "phase-carving",
      column: "carving",
      presence: "board-and-blueprint",
      role: "work",
      cardIds: byStation("C5"),
      oldestPlacedAtMs: oldestPlacedAt("C5"),
      exits: [{ toStationId: "T2", label: "Roll up", condition: "All children done" }],
      metrics: { arrivals: 4, departures: 1, retries: 0, waitingShare: "82% wait" }
    },
    {
      id: "W1",
      code: "W1",
      label: "Blocked by sibling",
      phaseId: "phase-waits",
      column: "carving",
      presence: "board-and-blueprint",
      role: "work",
      cardIds: byStation("W1"),
      oldestPlacedAtMs: oldestPlacedAt("W1"),
      exits: [{ toStationId: "B1", label: "Unblock", condition: "Blocking sibling merged" }],
      metrics: { arrivals: 7, departures: 2, retries: 0, waitingShare: "100% wait" }
    },
    {
      id: "W2",
      code: "W2",
      label: "Paused by epic",
      phaseId: "phase-waits",
      column: "carving",
      presence: "board-and-blueprint",
      role: "work",
      cardIds: byStation("W2"),
      oldestPlacedAtMs: oldestPlacedAt("W2"),
      exits: [{ toStationId: "B1", label: "Resume", condition: "Parent epic resumed" }],
      metrics: { arrivals: 2, departures: 0, retries: 0, waitingShare: "100% wait" }
    },
    // Main Delivery Path (center column, top-to-bottom)
    {
      id: "A1",
      code: "A1",
      label: "Inbox",
      phaseId: "phase-intake",
      column: "delivery",
      presence: "board-and-blueprint",
      role: "work",
      cardIds: byStation("A1"),
      oldestPlacedAtMs: oldestPlacedAt("A1"),
      exits: [
        { toStationId: "B1", label: "Appraise -> Ready", condition: "Scoped single issue" },
        { toStationId: "C1", label: "Appraise -> To carve", condition: "Needs epic split" }
      ],
      metrics: { arrivals: 14, departures: 6, retries: 0, waitingShare: "74% wait" }
    },
    {
      id: "B1",
      code: "B1",
      label: "Ready",
      phaseId: "phase-intake",
      column: "delivery",
      presence: "board-and-blueprint",
      role: "work",
      cardIds: byStation("B1"),
      oldestPlacedAtMs: oldestPlacedAt("B1"),
      exits: [
        { toStationId: "D1", label: "Dispatch to Coding", condition: "WIP slot available" },
        { toStationId: "W1", label: "Blocked by sibling", condition: "Dependency unmet" }
      ],
      metrics: { arrivals: 12, departures: 6, retries: 1, waitingShare: "61% wait" }
    },
    {
      id: "D1",
      code: "D1",
      label: "Coding & Proving",
      phaseId: "phase-build",
      column: "delivery",
      presence: "board-and-blueprint",
      role: "work",
      cardIds: byStation("D1"),
      oldestPlacedAtMs: oldestPlacedAt("D1"),
      exits: [{ toStationId: "E1", label: "Submit proof", condition: "Tests & evidence green" }],
      metrics: { arrivals: 9, departures: 9, retries: 2, waitingShare: "14% wait" }
    },
    {
      id: "E1",
      code: "E1",
      label: "Review",
      phaseId: "phase-review",
      column: "delivery",
      presence: "board-and-blueprint",
      role: "work",
      cardIds: byStation("E1"),
      oldestPlacedAtMs: oldestPlacedAt("E1"),
      exits: [
        { toStationId: "F1", label: "Approve", condition: "Reviewer signs off" },
        { toStationId: "D1", label: "Send back (rework)", condition: "Proof or fix requested" }
      ],
      metrics: { arrivals: 10, departures: 10, retries: 2, waitingShare: "22% wait" }
    },
    {
      id: "E3",
      code: "E3",
      label: "Panel review",
      phaseId: "phase-review",
      column: "delivery",
      presence: "blueprint-only",
      role: "work",
      cardIds: [],
      oldestPlacedAtMs: null,
      exits: [],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null }
    },
    {
      id: "F1",
      code: "F1",
      label: "Approved",
      phaseId: "phase-landing",
      column: "delivery",
      presence: "board-and-blueprint",
      role: "work",
      cardIds: byStation("F1"),
      oldestPlacedAtMs: oldestPlacedAt("F1"),
      exits: [
        { toStationId: "F3", label: "Enter merge checks", condition: "Serial merge slot free" }
      ],
      metrics: { arrivals: 8, departures: 6, retries: 1, waitingShare: "54% wait" }
    },
    {
      id: "F3",
      code: "F3",
      label: "Checks pending",
      phaseId: "phase-landing",
      column: "delivery",
      presence: "board-and-blueprint",
      role: "work",
      cardIds: byStation("F3"),
      oldestPlacedAtMs: oldestPlacedAt("F3"),
      exits: [
        { toStationId: "T1", label: "Merge", condition: "Checks green & up to date" },
        { toStationId: "Q2", label: "Landing DLQ", condition: "Retries exhausted" }
      ],
      metrics: { arrivals: 6, departures: 5, retries: 1, waitingShare: "31% wait" }
    },
    {
      id: "T1",
      code: "T1",
      label: "Merged",
      phaseId: "phase-done",
      column: "delivery",
      presence: "board-and-blueprint",
      role: "done",
      cardIds: byStation("T1"),
      oldestPlacedAtMs: null,
      exits: [],
      metrics: { arrivals: 40, departures: 0, retries: 0, waitingShare: null }
    },
    {
      id: "T2",
      code: "T2",
      label: "Closed without code",
      phaseId: "phase-done",
      column: "delivery",
      presence: "board-and-blueprint",
      role: "done",
      cardIds: byStation("T2"),
      oldestPlacedAtMs: null,
      exits: [],
      metrics: { arrivals: 15, departures: 0, retries: 0, waitingShare: null }
    },
    // Human Decisions & Recovery (right column)
    {
      id: "H1",
      code: "H1",
      label: "Needs decision",
      phaseId: "phase-human",
      column: "decisions",
      presence: "board-and-blueprint",
      role: "decision",
      cardIds: byStation("H1"),
      oldestPlacedAtMs: oldestPlacedAt("H1"),
      exits: [{ toStationId: "A1", label: "Return with ruling", condition: "Operator decides" }],
      metrics: { arrivals: 4, departures: 1, retries: 0, waitingShare: "100% wait" }
    },
    {
      id: "H2",
      code: "H2",
      label: "Needs human",
      phaseId: "phase-human",
      column: "decisions",
      presence: "board-and-blueprint",
      role: "decision",
      cardIds: byStation("H2"),
      oldestPlacedAtMs: oldestPlacedAt("H2"),
      exits: [{ toStationId: "B1", label: "Resume automation", condition: "Manual step done" }],
      metrics: { arrivals: 3, departures: 1, retries: 0, waitingShare: "100% wait" }
    },
    {
      id: "Q1",
      code: "Q1",
      label: "Carve DLQ",
      phaseId: "phase-dlq",
      column: "decisions",
      presence: "board-and-blueprint",
      role: "dlq",
      cardIds: byStation("Q1"),
      oldestPlacedAtMs: oldestPlacedAt("Q1"),
      exits: [{ toStationId: "C1", label: "Retry carve", condition: "Scope clarified" }],
      metrics: { arrivals: 1, departures: 0, retries: 3, waitingShare: "100% wait" }
    },
    {
      id: "Q2",
      code: "Q2",
      label: "Landing DLQ",
      phaseId: "phase-dlq",
      column: "decisions",
      presence: "board-and-blueprint",
      role: "dlq",
      cardIds: byStation("Q2"),
      oldestPlacedAtMs: oldestPlacedAt("Q2"),
      exits: [{ toStationId: "F1", label: "Re-queue landing", condition: "Conflict resolved" }],
      metrics: { arrivals: 1, departures: 0, retries: 3, waitingShare: "100% wait" }
    },
    {
      id: "P1",
      code: "P1",
      label: "Parked",
      phaseId: "phase-parked",
      column: "decisions",
      presence: "board-and-blueprint",
      role: "parked",
      cardIds: byStation("P1"),
      oldestPlacedAtMs: oldestPlacedAt("P1"),
      exits: [{ toStationId: "A1", label: "Unpark", condition: "Reprioritized" }],
      metrics: { arrivals: 7, departures: 0, retries: 0, waitingShare: "100% wait" }
    }
  ];
  const phases = [
    {
      id: "phase-carving",
      label: "Carving & Epics",
      column: "carving",
      stationIds: ["C1", "C5"],
      collapsedByDefault: false
    },
    {
      id: "phase-waits",
      label: "Dependency Waits",
      column: "carving",
      stationIds: ["W1", "W2"],
      collapsedByDefault: false
    },
    {
      id: "phase-intake",
      label: "Intake & Dispatch",
      column: "delivery",
      stationIds: ["A1", "B1"],
      collapsedByDefault: false
    },
    {
      id: "phase-build",
      label: "Build & Proof",
      column: "delivery",
      stationIds: ["D1"],
      collapsedByDefault: false
    },
    {
      id: "phase-review",
      label: "Review",
      column: "delivery",
      stationIds: ["E1", "E3"],
      collapsedByDefault: false
    },
    {
      id: "phase-landing",
      label: "Serial Landing",
      column: "delivery",
      stationIds: ["F1", "F3"],
      collapsedByDefault: false
    },
    {
      id: "phase-done",
      label: "Done",
      column: "delivery",
      stationIds: ["T1", "T2"],
      collapsedByDefault: true
    },
    {
      id: "phase-human",
      label: "Human Decisions",
      column: "decisions",
      stationIds: ["H1", "H2"],
      collapsedByDefault: false
    },
    {
      id: "phase-dlq",
      label: "Recovery (DLQ)",
      column: "decisions",
      stationIds: ["Q1", "Q2"],
      collapsedByDefault: false
    },
    {
      id: "phase-parked",
      label: "Parked Holds",
      column: "decisions",
      stationIds: ["P1"],
      collapsedByDefault: false
    }
  ];
  const decisionStationIds = new Set(
    stations.filter((station) => station.role === "decision").map((station) => station.id)
  );
  const decisionCount = cards.filter(
    (card) => card.stationId !== null && decisionStationIds.has(card.stationId)
  ).length;
  const discrepancyCount = cards.filter((card) => card.discrepancy !== null).length;
  return {
    factory: {
      id: "fac-nebula",
      name: "Nebula Core Burndown",
      repository: "example/nebula-factory",
      boardLabel: "Synthetic Board · 100 cards",
      blueprintVersion: "burndown v2 (comparison)",
      blueprintMismatchNote: "Board lacks Panel review lane from blueprint v2; shown distinctly as unavailable.",
      sourceLabel: "Synthetic GitHub snapshot (read-only)",
      refreshedAtMs: nowMs - 45e3,
      boardUpdatedAtMs: nowMs - 3e5,
      staleError: null,
      lineState: "active",
      pauseReason: null,
      driverLabel: "Landing Driver · forge-east/t9",
      workforceOccupied: 3,
      workforceCapacity: 4,
      phases,
      stations,
      cards,
      unclassifiedCardIds,
      decisionCount,
      discrepancyCount
    },
    epicCard,
    schemaCheckCard,
    designerCard,
    reviewerCard,
    landingCard
  };
}

// src/mods/spaces-plus/model/kind.ts
var ISSUE_TYPE_MAP = {
  feature: "feature",
  enhancement: "feature",
  story: "feature",
  epic: "feature",
  bug: "fix",
  fix: "fix",
  defect: "fix",
  incident: "fix",
  regression: "fix",
  test: "test",
  tests: "test",
  testing: "test",
  qa: "test",
  refactor: "refactor",
  refactoring: "refactor",
  cleanup: "refactor",
  "tech-debt": "refactor",
  "tech debt": "refactor",
  docs: "docs",
  doc: "docs",
  documentation: "docs"
};
var LABEL_TERM_MAP = {
  ...ISSUE_TYPE_MAP,
  feat: "feature",
  bugfix: "fix",
  hotfix: "fix"
};

// src/mods/spaces-plus/model/factory.ts
function stationView(factory, station, options) {
  let cards;
  if (options.cardsByStation !== void 0) {
    cards = options.cardsByStation.get(station.id) ?? [];
  } else if (station.cardIds.length === 0) {
    cards = [];
  } else {
    const cardById = /* @__PURE__ */ new Map();
    for (const card of factory.cards) {
      cardById.set(card.id, card);
    }
    const resolved = [];
    for (const id of station.cardIds) {
      const card = cardById.get(id);
      if (card !== void 0) {
        resolved.push(card);
      }
    }
    cards = resolved;
  }
  const family = options.family ?? null;
  const parentIssueId = family?.parentIssueId ?? null;
  const familyChildIds = family !== null ? new Set(family.childIssueIds) : null;
  let familyCount = 0;
  let hasParent = false;
  let discrepancies = 0;
  for (const card of cards) {
    if (card.discrepancy !== null) {
      discrepancies += 1;
    }
    if (family !== null) {
      if (parentIssueId !== null && card.id === parentIssueId) {
        hasParent = true;
      } else if (familyChildIds?.has(card.id)) {
        familyCount += 1;
      }
    }
  }
  const maxShown = Math.max(0, Math.floor(options.limit));
  const selectedId = options.selectedCardId ?? null;
  const shown = [];
  const pickedIds = /* @__PURE__ */ new Set();
  if (selectedId !== null && maxShown > 0) {
    for (const card of cards) {
      if (card.id === selectedId) {
        shown.push(card);
        pickedIds.add(card.id);
        break;
      }
    }
  }
  if (family !== null && shown.length < maxShown) {
    for (const card of cards) {
      if (shown.length >= maxShown) break;
      if (pickedIds.has(card.id)) continue;
      const isParentCard = parentIssueId !== null && card.id === parentIssueId;
      const isChildCard = familyChildIds?.has(card.id) ?? false;
      if (isParentCard || isChildCard) {
        shown.push(card);
        pickedIds.add(card.id);
      }
    }
  }
  if (shown.length < maxShown) {
    for (const card of cards) {
      if (shown.length >= maxShown) break;
      if (pickedIds.has(card.id)) continue;
      shown.push(card);
      pickedIds.add(card.id);
    }
  }
  return {
    cards,
    shown,
    remainder: Math.max(0, cards.length - shown.length),
    familyCount,
    hasParent,
    discrepancies
  };
}
function filterLane(cards, query, searchTextById) {
  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) {
    return [...cards];
  }
  const out = [];
  for (const card of cards) {
    const precomputed = searchTextById?.get(card.id);
    if (precomputed !== void 0) {
      if (precomputed.includes(normalized)) {
        out.push(card);
      }
      continue;
    }
    const numText = card.number !== null ? `#${card.number}` : "draft";
    if (numText.includes(normalized) || card.title.toLowerCase().includes(normalized) || (card.waitReason?.toLowerCase().includes(normalized) ?? false)) {
      out.push(card);
    }
  }
  return out;
}
var STATION_QUEUE_TARGET_H = 160;
var STATION_QUEUE_ONE_ROW_H = 48;
var STATION_QUEUE_SHORT_FLOOR_H = 64;
var STATION_HEADER_H = 65;
var STATION_SUMMARY_MIN_H = 60;
var STATION_SUMMARY_COMPACT_H = 84;
var STATION_SUMMARY_FEW_EXITS_H = 156;
var STATION_SUMMARY_MANY_EXITS_MAX_H = 240;
var STATION_SUMMARY_MANY_EXITS_THRESHOLD = 4;
var STATION_SUMMARY_DIVIDER_H = 1;
var STATION_SEARCH_BAR_H = 77;
var STATION_QUEUE_PADDING_H = 16;
function computeStationQueueHeight(input) {
  const safeCanvasH = Math.max(0, Math.floor(input.canvasHeight));
  const fixedHeight = STATION_HEADER_H + STATION_SEARCH_BAR_H + STATION_QUEUE_PADDING_H;
  const room = Math.max(0, safeCanvasH - fixedHeight);
  let desiredSummary = 0;
  if (input.hasStation) {
    if (input.exitCount >= STATION_SUMMARY_MANY_EXITS_THRESHOLD) {
      desiredSummary = STATION_SUMMARY_MANY_EXITS_MAX_H;
    } else if (input.hasPresenceNote || input.exitCount > 0) {
      desiredSummary = STATION_SUMMARY_FEW_EXITS_H;
    } else {
      desiredSummary = STATION_SUMMARY_COMPACT_H;
    }
  }
  const minSummaryRoom = STATION_SUMMARY_MIN_H + STATION_SUMMARY_DIVIDER_H + STATION_QUEUE_ONE_ROW_H;
  const maxSummaryPreservingTarget = Math.max(
    0,
    room - STATION_SUMMARY_DIVIDER_H - STATION_QUEUE_TARGET_H
  );
  const summaryCap = desiredSummary > 0 && room >= minSummaryRoom ? Math.min(desiredSummary, Math.max(STATION_SUMMARY_MIN_H, maxSummaryPreservingTarget)) : 0;
  const dividerH = summaryCap > 0 ? STATION_SUMMARY_DIVIDER_H : 0;
  const availableHeight = Math.max(0, room - summaryCap - dividerH);
  const listHeight = availableHeight === 0 ? 0 : Math.min(
    availableHeight,
    Math.max(
      Math.min(STATION_QUEUE_SHORT_FLOOR_H, availableHeight),
      input.totalContentHeight
    )
  );
  return {
    fixedHeight,
    summaryCap,
    availableHeight,
    listHeight
  };
}
function findLaneAnchorIndex(cards, query, anchorCardId, searchTextById) {
  if (anchorCardId === null) return -1;
  const filtered = filterLane(cards, query, searchTextById);
  return filtered.findIndex((card) => card.id === anchorCardId);
}
function factoryTotals(factory) {
  let placedCards = 0;
  let doneCards = 0;
  let decisionCount = 0;
  for (const station of factory.stations) {
    const count = station.cardIds.length;
    placedCards += count;
    if (station.role === "done") {
      doneCards += count;
    } else if (station.role === "decision") {
      decisionCount += count;
    }
  }
  let closedCards = 0;
  let discrepancyCount = 0;
  for (const card of factory.cards) {
    if (card.trackerState === "closed") {
      closedCards += 1;
    }
    if (card.discrepancy !== null) {
      discrepancyCount += 1;
    }
  }
  return {
    totalCards: factory.cards.length,
    placedCards,
    unclassifiedCount: factory.unclassifiedCardIds.length,
    closedCards,
    doneCards,
    decisionCount,
    discrepancyCount
  };
}
function defaultCollapsedPhases(factory) {
  const collapsed = /* @__PURE__ */ new Set();
  for (const phase of factory.phases) {
    if (phase.collapsedByDefault) {
      collapsed.add(phase.id);
    }
  }
  return collapsed;
}
function firstDecisionStationId(factory) {
  for (const station of factory.stations) {
    if (station.role === "decision") {
      return station.id;
    }
  }
  return null;
}
var RIGHT_COLUMN_ORDER = {
  "phase-human": 0,
  "phase-panel": 1,
  "phase-dead-letters": 2
};
function orderedDiagramPhases(factory) {
  const carving = [];
  const delivery = [];
  const decisions = [];
  for (const phase of factory.phases) {
    if (phase.column === "carving") carving.push(phase);
    else if (phase.column === "delivery") delivery.push(phase);
    else decisions.push(phase);
  }
  decisions.sort((a, b) => {
    const rankA = RIGHT_COLUMN_ORDER[a.id] ?? 100;
    const rankB = RIGHT_COLUMN_ORDER[b.id] ?? 100;
    return rankA - rankB;
  });
  return [...carving, ...delivery, ...decisions];
}
function collectInterPhaseStationPairs(stations, stationById) {
  const seenPairs = /* @__PURE__ */ new Set();
  const buckets = /* @__PURE__ */ new Map();
  for (const source of stations) {
    for (const exit of source.exits) {
      const target = stationById.get(exit.toStationId);
      if (target === void 0) continue;
      if (source.id === target.id) continue;
      if (source.phaseId === target.phaseId) continue;
      const pairKey = `${source.id}->${target.id}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      const unavailable = source.presence === "blueprint-only" || target.presence === "blueprint-only";
      const phaseKey = `${source.phaseId}->${target.phaseId}`;
      const existing = buckets.get(phaseKey);
      if (existing === void 0) {
        buckets.set(phaseKey, {
          from: source.phaseId,
          to: target.phaseId,
          stationPairs: 1,
          allUnavailable: unavailable
        });
      } else {
        existing.stationPairs += 1;
        existing.allUnavailable = existing.allUnavailable && unavailable;
      }
    }
  }
  return buckets;
}
function selectDiagramEdges(factory, options) {
  const stationById = /* @__PURE__ */ new Map();
  for (const station of factory.stations) {
    stationById.set(station.id, station);
  }
  const focusStationId = options?.focusStationId ?? null;
  if (focusStationId !== null) {
    const station = stationById.get(focusStationId);
    if (station === void 0) return [];
    const buckets2 = collectInterPhaseStationPairs([station], stationById);
    return [...buckets2.values()].map((b) => ({
      from: b.from,
      to: b.to,
      stationPairs: b.stationPairs,
      subdued: b.allUnavailable
    }));
  }
  const focusPhaseId = options?.focusPhaseId ?? null;
  if (focusPhaseId !== null) {
    const phaseStations = factory.stations.filter((s) => s.phaseId === focusPhaseId);
    const buckets2 = collectInterPhaseStationPairs(phaseStations, stationById);
    return [...buckets2.values()].map((b) => ({
      from: b.from,
      to: b.to,
      stationPairs: b.stationPairs,
      subdued: b.allUnavailable
    }));
  }
  const buckets = collectInterPhaseStationPairs(factory.stations, stationById);
  const phases = orderedDiagramPhases(factory);
  const deliveryPhases = phases.filter((p) => p.column === "delivery");
  const sidePhases = phases.filter((p) => p.column !== "delivery");
  const edges = [];
  for (let i = 0; i < deliveryPhases.length - 1; i += 1) {
    const current = deliveryPhases[i];
    const next = deliveryPhases[i + 1];
    if (current === void 0 || next === void 0) continue;
    const agg = buckets.get(`${current.id}->${next.id}`);
    if (agg !== void 0) {
      edges.push({
        from: agg.from,
        to: agg.to,
        stationPairs: agg.stationPairs,
        subdued: agg.allUnavailable
      });
    }
  }
  for (const side of sidePhases) {
    let bestIn = null;
    let bestOut = null;
    for (const del of deliveryPhases) {
      const incoming = buckets.get(`${del.id}->${side.id}`);
      if (incoming !== void 0 && (bestIn === null || incoming.stationPairs > bestIn.stationPairs)) {
        bestIn = incoming;
      }
      const outgoing = buckets.get(`${side.id}->${del.id}`);
      if (outgoing !== void 0 && (bestOut === null || outgoing.stationPairs > bestOut.stationPairs)) {
        bestOut = outgoing;
      }
    }
    if (bestIn !== null) {
      edges.push({
        from: bestIn.from,
        to: bestIn.to,
        stationPairs: bestIn.stationPairs,
        subdued: bestIn.allUnavailable
      });
    }
    if (bestOut !== null) {
      edges.push({
        from: bestOut.from,
        to: bestOut.to,
        stationPairs: bestOut.stationPairs,
        subdued: bestOut.allUnavailable
      });
    }
  }
  return edges;
}
var PHASE_HEADER_H = 34;
var STATION_ROW_H = 32;
var EMPTY_STRIP_H = 26;
var PHASE_BODY_PAD_Y = 8;
function partitionPhaseStations(stations, cardsByStation, selection, family) {
  const allUnavailable = stations.length > 0 && stations.every((s) => s.presence === "blueprint-only");
  if (allUnavailable) {
    return { allUnavailable: true, fullStations: [], emptyStations: [] };
  }
  const selectedCardId = selection.kind === "card" ? selection.cardId : null;
  const familyChildIds = family !== null ? new Set(family.childIssueIds) : null;
  const parentIssueId = family?.parentIssueId ?? null;
  const parentStationId = family?.parentStationId ?? null;
  const fullStations = [];
  const emptyStations = [];
  for (const s of stations) {
    const cards = cardsByStation !== void 0 ? cardsByStation.get(s.id) ?? [] : null;
    const cardCount = cards !== null ? cards.length : s.cardIds.length;
    const selected = selection.kind === "station" && selection.stationId === s.id;
    const containsSelectedCard = selectedCardId !== null && (cards !== null ? cards.some((c) => c.id === selectedCardId) : s.cardIds.includes(selectedCardId));
    const hasFamilyMatch = family !== null && (parentStationId !== null && parentStationId === s.id || parentIssueId !== null && s.cardIds.includes(parentIssueId) || familyChildIds !== null && s.cardIds.some((id) => familyChildIds.has(id)));
    if (cardCount > 0 || selected || containsSelectedCard || hasFamilyMatch || s.presence === "board-only" || s.presence === "blueprint-only") {
      fullStations.push(s);
    } else {
      emptyStations.push(s);
    }
  }
  return { allUnavailable: false, fullStations, emptyStations };
}
function estimatePhaseBlockHeight(stations, cardsByStation, opts) {
  const headerPlusBorder = PHASE_HEADER_H + 2;
  if (opts.collapsed || stations.length === 0) {
    return headerPlusBorder;
  }
  const { allUnavailable, fullStations, emptyStations } = partitionPhaseStations(
    stations,
    cardsByStation,
    opts.selection,
    opts.family
  );
  if (allUnavailable) {
    return headerPlusBorder;
  }
  return headerPlusBorder + PHASE_BODY_PAD_Y + fullStations.length * STATION_ROW_H + (emptyStations.length > 0 ? EMPTY_STRIP_H : 0);
}
function resolveStationExitTarget(exit, stationById) {
  const target = stationById.get(exit.toStationId);
  if (target === void 0) {
    return { kind: "routing-step", targetId: exit.toStationId };
  }
  if (target.presence === "blueprint-only") {
    return { kind: "unavailable", station: target };
  }
  return { kind: "station", station: target };
}

// src/mods/spaces-plus/model/mode.ts
var LIVE_SCAN_IDS = /* @__PURE__ */ new Set(["activity", "attention"]);
var DEMO_SCAN_IDS = /* @__PURE__ */ new Set([
  "activity",
  "attention",
  "communication",
  "consumption",
  "context",
  "ownership"
]);
var DEMO_UNAVAILABLE_REASON = "Unavailable in synthetic demo mode";
function actionTooltip(state) {
  return state.available ? state.tooltip : state.reason;
}
function bodyActions(body, mode, isReplay) {
  const isDemo = mode === "demo";
  const peek = isDemo ? { available: false, reason: DEMO_UNAVAILABLE_REASON } : isReplay ? { available: false, reason: "Return to Live before peeking at a terminal" } : { available: true, tooltip: "Temporarily peek at this live terminal" };
  const assist = isDemo ? { available: false, reason: DEMO_UNAVAILABLE_REASON } : isReplay ? { available: false, reason: "Return to Live before assisting a terminal" } : { available: true, tooltip: "Open live terminal window over scene to respond" };
  const focus = isDemo ? { available: false, reason: DEMO_UNAVAILABLE_REASON } : isReplay ? { available: false, reason: "Return to Live before focusing an agent" } : body.paneId === null ? { available: false, reason: "Moon has no pane; use Peek or Assist" } : { available: true, tooltip: "Focus this agent in its workspace" };
  const pinAvailability = isDemo ? { available: false, reason: DEMO_UNAVAILABLE_REASON } : isReplay ? { available: false, reason: "Return to Live before pinning an agent" } : body.pinned === null ? { available: false, reason: "Pin is unavailable for agents without a pane" } : { available: true, tooltip: "Pin agent to top of agent lists" };
  return {
    peek,
    assist,
    focus,
    pin: {
      label: body.pinned === true ? "Unpin" : "Pin",
      active: body.pinned === true,
      availability: pinAvailability
    }
  };
}
var GITHUB_HTTPS_URL = /^https:\/\/github\.com\/[^\s/?#][^\s]*$/i;
function isValidGithubHttpsUrl(raw) {
  return GITHUB_HTTPS_URL.test(raw);
}
function externalUrlAction(url, mode, isReplay) {
  if (mode === "demo") {
    return { available: false, reason: DEMO_UNAVAILABLE_REASON };
  }
  if (url === null) {
    return { available: false, reason: "No URL recorded" };
  }
  if (!isValidGithubHttpsUrl(url)) {
    return { available: false, reason: "Invalid GitHub URL" };
  }
  if (isReplay) {
    return {
      available: true,
      tooltip: "Opens the current GitHub page. The card may have changed since this event."
    };
  }
  return { available: true, tooltip: url };
}
function attentionAssistAction(bodyPresent, mode, isReplay) {
  if (mode === "demo") {
    return { available: false, reason: DEMO_UNAVAILABLE_REASON };
  }
  if (isReplay) {
    return { available: false, reason: "Return to Live first" };
  }
  if (!bodyPresent) {
    return { available: false, reason: "Open live terminal to answer" };
  }
  return { available: true, tooltip: "Open live terminal to answer" };
}
var LIVE_SHELL_PRESENTATION = {
  modeBadgeLabel: "LIVE",
  modeToggleActive: false,
  returnFromEventLabel: "Back to live",
  allowedScanIds: LIVE_SCAN_IDS,
  cycleScansOnNarrow: false,
  preferDirectoriesWhenEmpty: true
};
var DEMO_SHELL_PRESENTATION = {
  modeBadgeLabel: "DEMO",
  modeToggleActive: true,
  returnFromEventLabel: "Back to demo",
  allowedScanIds: DEMO_SCAN_IDS,
  cycleScansOnNarrow: true,
  preferDirectoriesWhenEmpty: false
};
function shellModePresentation(mode) {
  return mode === "demo" ? DEMO_SHELL_PRESENTATION : LIVE_SHELL_PRESENTATION;
}

// src/mods/spaces-plus/model/nav.ts
var MAX_HISTORY_ENTRIES = 40;
var EMPTY_PHASE_SET = /* @__PURE__ */ new Set();
function cloneCollapsedPhases(byFactory) {
  const copy = {};
  for (const [factoryId, phaseIds] of Object.entries(byFactory)) {
    copy[factoryId] = [...phaseIds];
  }
  return copy;
}
function makeHistoryEntry(state, laneScrollAnchorOverride) {
  return {
    camera: state.camera,
    scan: state.scan,
    selection: state.selection,
    familyEpicNumber: state.familyEpicNumber,
    laneFilter: state.laneFilter,
    laneScrollAnchorId: laneScrollAnchorOverride !== void 0 ? laneScrollAnchorOverride : state.laneScrollAnchorId,
    narrowFactoryBranch: state.narrowFactoryBranch,
    focusedPhaseId: state.focusedPhaseId,
    eventFilter: state.eventFilter,
    collapsedPhasesByFactory: cloneCollapsedPhases(state.collapsedPhasesByFactory)
  };
}
function pushHistory(state, laneScrollAnchorOverride) {
  const next = [...state.history, makeHistoryEntry(state, laneScrollAnchorOverride)];
  if (next.length > MAX_HISTORY_ENTRIES) {
    return next.slice(next.length - MAX_HISTORY_ENTRIES);
  }
  return next;
}
function defaultCameraForTab(tab) {
  switch (tab) {
    case "universe":
      return { tab: "universe", scale: "all" };
    case "factories":
      return { tab: "factories", factoryId: null };
    case "agents":
      return { tab: "agents" };
    case "events":
      return { tab: "events" };
  }
}
function currentMachineId(camera) {
  if (camera.tab !== "universe") return null;
  switch (camera.scale) {
    case "all":
      return null;
    case "galaxy":
    case "system":
    case "planet":
      return camera.machineId;
  }
}
function currentSystemId(camera) {
  if (camera.tab !== "universe") return null;
  switch (camera.scale) {
    case "all":
    case "galaxy":
      return null;
    case "system":
    case "planet":
      return camera.systemId;
  }
}
function currentFactoryId(camera) {
  return camera.tab === "factories" ? camera.factoryId : null;
}
function isInspectorExpandedKey(key) {
  return key.startsWith("insp-") || key === "attention";
}
function createInitialNavState(opts) {
  const tab = opts.initialTab ?? "universe";
  const camera = tab === "universe" && opts.initialScale !== null ? { tab: "universe", scale: "all" } : defaultCameraForTab(tab);
  return {
    demoMode: opts.demo,
    camera,
    scan: "activity",
    selection: { kind: "none" },
    familyEpicNumber: null,
    laneFilter: "",
    laneScrollAnchorId: null,
    narrowFactoryBranch: "delivery",
    focusedPhaseId: null,
    eventFilter: "all",
    replayEventId: null,
    reducedMotion: false,
    expandedLists: [],
    collapsedPhasesByFactory: {},
    history: []
  };
}
function universeCameraFields(camera) {
  switch (camera.scale) {
    case "all":
      return {
        tab: "universe",
        scale: "all",
        machineId: null,
        systemId: null,
        planetId: null,
        factoryId: null
      };
    case "galaxy":
      return {
        tab: "universe",
        scale: "galaxy",
        machineId: camera.machineId,
        systemId: null,
        planetId: null,
        factoryId: null
      };
    case "system":
      return {
        tab: "universe",
        scale: "system",
        machineId: camera.machineId,
        systemId: camera.systemId,
        planetId: null,
        factoryId: null
      };
    case "planet":
      return {
        tab: "universe",
        scale: "planet",
        machineId: camera.machineId,
        systemId: camera.systemId,
        planetId: camera.bodyId,
        factoryId: null
      };
  }
}
function selectionSubjectKey(selection) {
  switch (selection.kind) {
    case "none":
      return "none";
    case "machine":
      return `machine:${selection.machineId}`;
    case "system":
      return `system:${selection.systemId}`;
    case "body":
      return `body:${selection.bodyId}`;
    case "exchange":
      return `exchange:${selection.exchangeId}`;
    case "workstation":
      return `workstation:${selection.workstationId}`;
    case "station":
      return `station:${selection.factoryId}:${selection.stationId}`;
    case "unclassified":
      return `unclassified:${selection.factoryId}`;
    case "card":
      return `card:${selection.factoryId}:${selection.cardId}`;
    case "attention":
      return "attention";
    case "event":
      return `event:${selection.eventId}`;
  }
}
function cameraFields(camera) {
  switch (camera.tab) {
    case "universe":
      return universeCameraFields(camera);
    case "factories":
      return {
        tab: "factories",
        scale: "all",
        machineId: null,
        systemId: null,
        planetId: null,
        factoryId: camera.factoryId
      };
    case "agents":
      return {
        tab: "agents",
        scale: "all",
        machineId: null,
        systemId: null,
        planetId: null,
        factoryId: null
      };
    case "events":
      return {
        tab: "events",
        scale: "all",
        machineId: null,
        systemId: null,
        planetId: null,
        factoryId: null
      };
  }
}
function collapsedPhasesFor(state, factory) {
  if (factory === null) {
    return EMPTY_PHASE_SET;
  }
  const recorded = state.collapsedPhasesByFactory[factory.id];
  if (recorded !== void 0) {
    return new Set(recorded);
  }
  return defaultCollapsedPhases(factory);
}
function resolveEscape(state) {
  if (state.replayEventId !== null) {
    return {
      nextState: { ...state, replayEventId: null },
      shouldCloseOverlay: false
    };
  }
  if (state.selection.kind !== "none") {
    return {
      nextState: {
        ...state,
        selection: { kind: "none" },
        expandedLists: state.expandedLists.filter((key) => !isInspectorExpandedKey(key))
      },
      shouldCloseOverlay: false
    };
  }
  if (state.focusedPhaseId !== null) {
    return {
      nextState: { ...state, focusedPhaseId: null },
      shouldCloseOverlay: false
    };
  }
  return {
    nextState: state,
    shouldCloseOverlay: true
  };
}
function navigate(state, action, snapshot, index) {
  switch (action.type) {
    case "switch-tab": {
      if (state.camera.tab === action.tab) {
        return state;
      }
      return {
        ...state,
        camera: defaultCameraForTab(action.tab),
        selection: { kind: "none" },
        focusedPhaseId: null,
        expandedLists: [],
        history: pushHistory(state)
      };
    }
    case "select-scan": {
      if (state.scan === action.scan) {
        return state;
      }
      return { ...state, scan: action.scan };
    }
    case "back": {
      if (state.history.length === 0) {
        return state;
      }
      const prev = state.history[state.history.length - 1];
      if (prev === void 0) {
        return state;
      }
      return {
        ...state,
        camera: prev.camera,
        scan: prev.scan,
        selection: prev.selection,
        familyEpicNumber: prev.familyEpicNumber,
        laneFilter: prev.laneFilter,
        laneScrollAnchorId: prev.laneScrollAnchorId,
        narrowFactoryBranch: prev.narrowFactoryBranch,
        focusedPhaseId: prev.focusedPhaseId,
        eventFilter: prev.eventFilter,
        collapsedPhasesByFactory: cloneCollapsedPhases(prev.collapsedPhasesByFactory),
        expandedLists: [],
        history: state.history.slice(0, -1)
      };
    }
    case "crumb-universe": {
      return {
        ...state,
        camera: { tab: "universe", scale: "all" },
        selection: { kind: "none" },
        expandedLists: [],
        history: pushHistory(state)
      };
    }
    case "crumb-machine": {
      return {
        ...state,
        camera: { tab: "universe", scale: "galaxy", machineId: action.machineId },
        selection: { kind: "none" },
        expandedLists: [],
        history: pushHistory(state)
      };
    }
    case "crumb-system": {
      return {
        ...state,
        camera: {
          tab: "universe",
          scale: "system",
          machineId: index.systemById.get(action.systemId)?.machineId ?? null,
          systemId: action.systemId
        },
        selection: { kind: "none" },
        expandedLists: [],
        history: pushHistory(state)
      };
    }
    case "select-machine": {
      return {
        ...state,
        selection: { kind: "machine", machineId: action.machineId }
      };
    }
    case "zoom-machine": {
      return {
        ...state,
        camera: { tab: "universe", scale: "galaxy", machineId: action.machineId },
        selection: { kind: "none" },
        expandedLists: [],
        history: pushHistory(state)
      };
    }
    case "select-system": {
      return {
        ...state,
        selection: { kind: "system", systemId: action.systemId }
      };
    }
    case "zoom-system": {
      const machineId = index.systemById.get(action.systemId)?.machineId ?? currentMachineId(state.camera);
      return {
        ...state,
        camera: {
          tab: "universe",
          scale: "system",
          machineId,
          systemId: action.systemId
        },
        selection: { kind: "none" },
        expandedLists: [],
        history: pushHistory(state)
      };
    }
    case "select-body": {
      return {
        ...state,
        selection: { kind: "body", bodyId: action.bodyId }
      };
    }
    case "zoom-body": {
      const body = index.bodyById.get(action.bodyId);
      const machineId = body?.machineId ?? currentMachineId(state.camera);
      const systemId = body?.systemId ?? currentSystemId(state.camera);
      return {
        ...state,
        camera: {
          tab: "universe",
          scale: "planet",
          machineId,
          systemId,
          bodyId: action.bodyId
        },
        selection: { kind: "body", bodyId: action.bodyId },
        expandedLists: [],
        history: pushHistory(state)
      };
    }
    case "step-peer": {
      if (state.camera.tab !== "universe" || state.camera.scale !== "planet") {
        return state;
      }
      const current = index.bodyById.get(state.camera.bodyId);
      if (current === void 0) {
        return state;
      }
      const peers = current.role === "planet" ? index.peersBySystem.get(current.systemId) ?? [] : current.parentId !== null ? index.moonsByParent.get(current.parentId) ?? [] : [];
      if (peers.length <= 1) {
        return state;
      }
      const idx = peers.findIndex((peer) => peer.id === current.id);
      if (idx < 0) {
        return state;
      }
      const nextIdx = (idx + action.delta + peers.length) % peers.length;
      const next = peers[nextIdx];
      if (next === void 0) {
        return state;
      }
      return {
        ...state,
        camera: {
          tab: "universe",
          scale: "planet",
          machineId: next.machineId,
          systemId: next.systemId,
          bodyId: next.id
        },
        selection: { kind: "body", bodyId: next.id }
      };
    }
    case "select-exchange": {
      return {
        ...state,
        selection: { kind: "exchange", exchangeId: action.exchangeId }
      };
    }
    case "select-workstation": {
      return {
        ...state,
        selection: { kind: "workstation", workstationId: action.workstationId }
      };
    }
    case "select-factory": {
      const sameFactory = state.camera.tab === "factories" && state.camera.factoryId === action.factoryId;
      return {
        ...state,
        camera: { tab: "factories", factoryId: action.factoryId },
        selection: { kind: "none" },
        focusedPhaseId: sameFactory ? state.focusedPhaseId : null,
        laneScrollAnchorId: sameFactory ? state.laneScrollAnchorId : null
      };
    }
    case "select-station": {
      const sameStation = state.selection.kind === "station" && state.selection.factoryId === action.factoryId && state.selection.stationId === action.stationId;
      const camera = state.camera.tab === "factories" ? { tab: "factories", factoryId: action.factoryId } : state.camera;
      const targetStation = index.factoryIndexById.get(action.factoryId)?.stationById.get(action.stationId);
      return {
        ...state,
        camera,
        narrowFactoryBranch: targetStation?.column ?? state.narrowFactoryBranch,
        focusedPhaseId: null,
        selection: { kind: "station", factoryId: action.factoryId, stationId: action.stationId },
        laneScrollAnchorId: sameStation ? state.laneScrollAnchorId : null
      };
    }
    case "back-to-station": {
      const camera = state.camera.tab === "factories" ? { tab: "factories", factoryId: action.factoryId } : state.camera;
      const targetStation = index.factoryIndexById.get(action.factoryId)?.stationById.get(action.stationId);
      return {
        ...state,
        camera,
        narrowFactoryBranch: targetStation?.column ?? state.narrowFactoryBranch,
        focusedPhaseId: null,
        selection: { kind: "station", factoryId: action.factoryId, stationId: action.stationId },
        laneScrollAnchorId: action.anchorCardId
      };
    }
    case "select-unclassified": {
      const sameUnclassified = state.selection.kind === "unclassified" && state.selection.factoryId === action.factoryId;
      const camera = state.camera.tab === "factories" ? { tab: "factories", factoryId: action.factoryId } : state.camera;
      return {
        ...state,
        camera,
        focusedPhaseId: null,
        selection: { kind: "unclassified", factoryId: action.factoryId },
        laneScrollAnchorId: sameUnclassified ? state.laneScrollAnchorId : null
      };
    }
    case "select-card": {
      const camera = state.camera.tab === "factories" && state.camera.factoryId === action.factoryId ? state.camera : { tab: "factories", factoryId: action.factoryId };
      return {
        ...state,
        camera,
        focusedPhaseId: null,
        selection: {
          kind: "card",
          factoryId: action.factoryId,
          cardId: action.cardId,
          fromStationId: action.fromStationId
        },
        history: pushHistory(state, action.cardId)
      };
    }
    case "jump-to-card": {
      const factory = index.factoryById.get(action.factoryId);
      const factoryIndex = index.factoryIndexById.get(action.factoryId);
      const card = factoryIndex?.cardByNumber.get(action.cardNumber);
      if (factory === void 0 || card === void 0) {
        return state;
      }
      return {
        ...state,
        camera: { tab: "factories", factoryId: factory.id },
        selection: {
          kind: "card",
          factoryId: factory.id,
          cardId: card.id,
          fromStationId: null
        },
        expandedLists: [],
        history: pushHistory(state)
      };
    }
    case "toggle-phase": {
      const existing = state.collapsedPhasesByFactory[action.factoryId];
      let currentPhases;
      if (existing !== void 0) {
        currentPhases = existing;
      } else {
        const factory = index.factoryById.get(action.factoryId);
        currentPhases = factory !== void 0 ? [...defaultCollapsedPhases(factory)] : [];
      }
      const nextPhases = currentPhases.includes(action.phaseId) ? currentPhases.filter((id) => id !== action.phaseId) : [...currentPhases, action.phaseId];
      return {
        ...state,
        collapsedPhasesByFactory: {
          ...state.collapsedPhasesByFactory,
          [action.factoryId]: nextPhases
        }
      };
    }
    case "focus-phase": {
      const nextPhaseId = state.focusedPhaseId === action.phaseId ? null : action.phaseId;
      const camera = state.camera.tab === "factories" ? { tab: "factories", factoryId: action.factoryId } : state.camera;
      return {
        ...state,
        camera,
        focusedPhaseId: nextPhaseId,
        selection: { kind: "none" },
        history: pushHistory(state)
      };
    }
    case "select-factory-branch": {
      if (state.narrowFactoryBranch === action.branch) {
        return state;
      }
      return { ...state, narrowFactoryBranch: action.branch };
    }
    case "set-lane-filter": {
      if (state.laneFilter === action.value) {
        return state;
      }
      return { ...state, laneFilter: action.value };
    }
    case "toggle-family": {
      return {
        ...state,
        familyEpicNumber: state.familyEpicNumber === action.epicNumber ? null : action.epicNumber
      };
    }
    case "clear-family": {
      if (state.familyEpicNumber === null) {
        return state;
      }
      return { ...state, familyEpicNumber: null };
    }
    case "open-needs-you": {
      if (state.selection.kind === "attention") {
        return {
          ...state,
          selection: { kind: "none" },
          expandedLists: state.expandedLists.filter((key) => key !== "attention")
        };
      }
      return {
        ...state,
        selection: { kind: "attention" }
      };
    }
    case "open-factory-decisions": {
      const fac = activeFactory(snapshot, index, currentFactoryId(state.camera));
      if (fac === null) {
        return state;
      }
      const decisionStationId = firstDecisionStationId(fac);
      const decisionStation = decisionStationId !== null ? index.factoryIndexById.get(fac.id)?.stationById.get(decisionStationId) : void 0;
      return {
        ...state,
        camera: { tab: "factories", factoryId: fac.id },
        narrowFactoryBranch: decisionStation?.column ?? "decisions",
        focusedPhaseId: null,
        selection: decisionStationId !== null ? { kind: "station", factoryId: fac.id, stationId: decisionStationId } : { kind: "none" },
        laneScrollAnchorId: null,
        expandedLists: [],
        history: pushHistory(state)
      };
    }
    case "select-event": {
      return {
        ...state,
        selection: { kind: "event", eventId: action.eventId }
      };
    }
    case "toggle-replay-event": {
      return {
        ...state,
        replayEventId: state.replayEventId === action.eventId ? null : action.eventId,
        selection: { kind: "event", eventId: action.eventId }
      };
    }
    case "return-to-live": {
      if (state.replayEventId === null) {
        return state;
      }
      return { ...state, replayEventId: null };
    }
    case "filter-event-kind": {
      if (state.eventFilter === action.kind) {
        return state;
      }
      return { ...state, eventFilter: action.kind };
    }
    case "toggle-demo": {
      return {
        ...state,
        demoMode: !state.demoMode,
        camera: { tab: "universe", scale: "all" },
        selection: { kind: "none" },
        familyEpicNumber: null,
        laneFilter: "",
        laneScrollAnchorId: null,
        narrowFactoryBranch: "delivery",
        focusedPhaseId: null,
        eventFilter: "all",
        replayEventId: null,
        expandedLists: [],
        collapsedPhasesByFactory: {},
        history: []
      };
    }
    case "toggle-reduced-motion": {
      return { ...state, reducedMotion: !state.reducedMotion };
    }
    case "toggle-expanded-list": {
      const expandedLists = state.expandedLists.includes(action.key) ? state.expandedLists.filter((key) => key !== action.key) : [...state.expandedLists, action.key];
      return { ...state, expandedLists };
    }
    case "close-inspector": {
      const expandedLists = state.expandedLists.filter((key) => !isInspectorExpandedKey(key));
      if (state.selection.kind === "none" && expandedLists.length === state.expandedLists.length) {
        return state;
      }
      return {
        ...state,
        selection: { kind: "none" },
        expandedLists
      };
    }
  }
}

// src/mods/spaces-plus/ui/agents.ts
import { h_flex as h_flex3, Scrollbar, v_flex as v_flex2, v_virtual_list } from "gpui-base";
import { div as div3, svg } from "gpui-kit";

// src/mods/spaces-plus/ui/parts/badge.ts
import { h_flex, v_flex } from "gpui-base";
import { div } from "gpui-kit";

// src/mods/spaces-plus/ui/meta.ts
function planetDiameter(band) {
  switch (band) {
    case "small":
      return 74;
    case "medium":
      return 92;
    case "large":
      return 112;
    case "unknown":
      return 88;
  }
}
var STATUS_META = {
  working: {
    glyph: "◈",
    label: "Working",
    color: (t) => t.working,
    fill: (t) => t.workingFill
  },
  blocked: {
    glyph: "!",
    label: "Needs you",
    color: (t) => t.blocked,
    fill: (t) => t.blockedFill
  },
  done: {
    glyph: "●",
    label: "Finished",
    color: (t) => t.done,
    fill: (t) => t.doneFill
  },
  idle: {
    glyph: "○",
    label: "Idle",
    color: (t) => t.idle,
    fill: (t) => t.cardBg
  },
  error: {
    glyph: "✕",
    label: "Error",
    color: (t) => t.error,
    fill: (t) => t.errorFill
  }
};
var ISSUE_GLYPH_META = {
  feature: { glyph: "◆", label: "Feature", color: (t) => t.link },
  fix: { glyph: "●", label: "Fix", color: (t) => t.working },
  test: { glyph: "▲", label: "Test", color: (t) => t.done },
  refactor: { glyph: "⬡", label: "Refactor", color: (t) => t.kindRefactor },
  docs: { glyph: "▤", label: "Docs", color: (t) => t.textMuted },
  unknown: { glyph: "○", label: "unknown", color: (t) => t.textDim }
};
var SCAN_MODES = [
  { id: "activity", label: "Activity", legend: "Live working state, tasks, and atmosphere" },
  {
    id: "attention",
    label: "Attention",
    legend: "Dims quiet planets; highlights requests and paths"
  },
  { id: "communication", label: "Communication", legend: "Emphasizes observed message routes" },
  {
    id: "consumption",
    label: "Consumption",
    legend: "Compares token rates over the same interval"
  },
  { id: "context", label: "Context", legend: "Highlights remaining context window capacity" },
  { id: "ownership", label: "Ownership", legend: "Highlights accounts, software, and providers" }
];
var EVENT_KIND_META = {
  attention: { label: "NEEDS YOU", color: (t) => t.blocked },
  completion: { label: "COMPLETION", color: (t) => t.done },
  exchange: { label: "EXCHANGE", color: (t) => t.link },
  transition: { label: "TRANSITION", color: (t) => t.textMuted },
  gap: { label: "GAP", color: (t) => t.error }
};
var EVENT_FILTERS = [
  { id: "all", label: "All" },
  { id: "attention", label: "Needs you" },
  { id: "completion", label: "Completions" },
  { id: "exchange", label: "Exchanges" },
  { id: "transition", label: "Transitions" },
  { id: "gap", label: "Gaps" }
];
var LINE_STATE_META = {
  active: { label: "ACTIVE", color: (t) => t.working },
  finishing: { label: "FINISHING", color: (t) => t.done },
  paused: { label: "PAUSED", color: (t) => t.paused },
  unknown: { label: "UNKNOWN", color: (t) => t.textMuted }
};
var TRACKER_STATE_LABEL = {
  open: "Open",
  closed: "Closed",
  unknown: "Unknown"
};
var KIND_SOURCE_LABEL = {
  "issue-type": "issue type",
  label: "label",
  "title-prefix": "title prefix"
};
var SCALE_TITLE = {
  all: "UNIVERSE",
  galaxy: "GALAXY",
  system: "SYSTEM",
  planet: "PLANET"
};
var TAB_TITLE = {
  factories: "FACTORY",
  agents: "AGENTS",
  events: "EVENTS"
};
function viewTitleFor(tab, scale) {
  return tab === "universe" ? SCALE_TITLE[scale] : TAB_TITLE[tab];
}

// src/mods/spaces-plus/ui/parts/badge.ts
function statusBadge(t, status, options) {
  const meta = STATUS_META[status];
  const color = meta.color(t);
  const fill = meta.fill(t);
  const text = options?.suffix ? `${meta.label} · ${options.suffix}` : meta.label;
  return h_flex().flex_none().items_center().gap(5).px(options?.compact ? 5 : 7).py(2).bg(fill).border(1).border_color(color).text_size(11.5).font_semibold().text_color(color).when(Boolean(options?.tooltip), (el) => el.tooltip(options?.tooltip ?? "")).child(meta.glyph).child(text);
}
function blockedKindBadge(t, kind) {
  return div().px(6).py(1).border(1).border_color(t.blocked).text_size(10.5).font_semibold().text_color(t.blocked).child(kind.toUpperCase());
}
function metricPill(t, glyph, value, label, accent) {
  return h_flex().items_center().gap(4).text_size(12).child(
    div().text_color(accent ?? t.textDim).child(glyph)
  ).child(
    div().font_semibold().text_color(accent ?? t.text).child(value)
  ).child(div().text_size(11).text_color(t.textDim).child(label));
}
function contextMeter(t, used, capacity, compact = false) {
  const band = contextBand(used, capacity);
  const known = band !== "unknown" && used !== null && capacity !== null;
  const ratio = known ? Math.min(1, Math.max(0, used / capacity)) : 0;
  const segments = compact ? 6 : 10;
  const filled = known ? Math.round(ratio * segments) : 0;
  const barColor = band === "unknown" ? t.textDim : band === "full" ? t.contextFull : band === "warm" ? t.cyan : t.working;
  const label = known ? `${formatTokens(used)} / ${formatTokens(capacity)}` : "unknown";
  const segNodes = [];
  for (let i = 0; i < segments; i += 1) {
    const active = known && i < filled;
    segNodes.push(
      div().h(compact ? 4 : 5).flex_1().border(1).border_color(active ? barColor : t.hairline).when(active, (el) => el.bg(barColor))
    );
  }
  return v_flex().w_full().gap(3).child(
    h_flex().w_full().justify_between().text_size(11).child(div().text_color(t.textDim).child("CTX")).child(
      div().font_medium().text_color(known ? t.textMuted : t.textDim).child(label)
    )
  ).child(h_flex().w_full().gap(2).children(segNodes));
}
function issueGlyphChip(t, issue, options) {
  const meta = ISSUE_GLYPH_META[issue.kind];
  const color = options.selected ? t.cyan : options.highlighted ? t.familyHighlight : meta.color(t);
  const bg = options.selected ? t.cyanFill : options.highlighted ? t.familyFill : t.cardBg;
  const border = options.selected ? t.cyan : options.highlighted ? t.familyHighlight : issue.urgent ? t.urgent : t.hairline;
  return h_flex().id(`glyph-${issue.id}`).h(20).px(5).gap(3).items_center().bg(bg).border(1).border_color(border).text_size(11).text_color(color).cursor_pointer().when(options.dimmed, (el) => el.opacity(0.28)).hover((s) => s.border_color(t.cyan).bg(t.hoverBg)).tooltip(
    `${formatCardNumber(issue.number)} ${issue.title} (${meta.label}${issue.kindSource !== null ? ` · ${issue.kindSource}` : ""})`
  ).on_click((_e, cx) => {
    cx.stop_propagation();
    options.onClick(cx);
  }).child(meta.glyph).when(issue.isParent, (el) => el.child(div().text_size(9.5).text_color(t.link).child("⑂"))).when(
    issue.urgent,
    (el) => el.child(div().text_size(10).font_bold().text_color(t.urgent).child("!"))
  );
}

// src/mods/spaces-plus/ui/parts/chrome.ts
import { h_flex as h_flex2 } from "gpui-base";
import { div as div2 } from "gpui-kit";
function hairlineH(t) {
  return div2().w_full().h(1).flex_none().bg(t.hairline);
}
function sectionEyebrow(t, title, rightText) {
  return h_flex2().w_full().items_center().justify_between().pb(4).child(div2().text_size(11).font_semibold().text_color(t.textMuted).child(title.toUpperCase())).when(
    Boolean(rightText),
    (el) => el.child(
      div2().text_size(11).text_color(t.textDim).child(rightText ?? "")
    )
  );
}
function kvRow(t, label, value, muted = false) {
  return h_flex2().w_full().justify_between().gap(12).text_size(12).child(div2().flex_none().text_color(t.textDim).child(label)).child(
    div2().text_color(muted ? t.textDim : t.textMuted).truncate().child(value)
  );
}
function reportedMessage(t, value, fallback, options) {
  const known = value !== null && value.trim().length > 0;
  const fallbackColor = options?.mutedTone === "muted" ? t.textMuted : t.textDim;
  return div2().text_size(options?.size ?? 14).text_color(known ? t.text : fallbackColor).child(messageLine(value, fallback));
}

// src/mods/spaces-plus/ui/agents.ts
var AGENTS_COMPACT_BREAKPOINT_W = 900;
var AGENT_ROW_COMPACT_H = 92;
var AGENT_ROW_WIDE_H = 66;
function formatAgentNowCell(body) {
  if (body.status === "blocked") {
    const kindPrefix = body.blockedKind !== null ? `[${body.blockedKind}] ` : "";
    if (body.blockedRequest !== null) {
      return { text: `${kindPrefix}${body.blockedRequest}`, muted: false };
    }
    return { text: `${kindPrefix}No message reported`, muted: true };
  }
  if (body.currentTask !== null) {
    return { text: body.currentTask, muted: false };
  }
  if (body.title !== null) {
    return { text: `Title: ${body.title}`, muted: true };
  }
  return { text: "No status reported", muted: true };
}
function renderAgentRow(t, p, selection, nowMs, compact, rowHeight) {
  const selected = selection.kind === "body" && selection.bodyId === p.id;
  const nowCell = formatAgentNowCell(p);
  const row = h_flex3().w_full().h(rowHeight).flex_none().px(12).gap(12).items_center().border_b(1).border_color(t.hairline).when(selected, (el) => el.bg(t.cyanFill).border_l(2).border_color(t.cyan)).when(!selected && p.status === "blocked", (el) => el.border_l(2).border_color(t.blocked)).when(!selected && p.status !== "blocked", (el) => el.border_l(2).border_color(t.transparent)).cursor_pointer().hover((s) => selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg));
  const name = v_flex2().when(compact, (el) => el.flex_1()).when(!compact, (el) => el.w(210)).min_w(0).gap(2).child(
    h_flex3().items_center().gap(6).when(
      p.pinned === true,
      (el) => el.child(svg(ICONS.pin).size(13).flex_none().text_color(t.cyan))
    ).child(
      div3().text_size(13.5).font_semibold().text_color(selected ? t.cyan : t.text).truncate().child(bodyLabel(p))
    )
  ).child(
    div3().text_size(11.5).text_color(t.textDim).truncate().child(`${p.address} · ${compact ? p.systemName : formatSoftwareLine(p)}`)
  );
  const shortAge = p.status === "blocked" ? formatShortAge(p.sinceMs, nowMs, p.sinceSource) : null;
  const fullAge = p.status === "blocked" && p.sinceMs !== null ? formatAgeLabel(p.sinceMs, nowMs, p.sinceSource) : null;
  const badge = div3().flex_none().w(140).overflow_hidden().child(
    statusBadge(t, p.status, {
      compact: true,
      ...shortAge !== null ? { suffix: shortAge } : {},
      ...fullAge !== null ? { tooltip: `Needs you · ${fullAge}` } : {}
    })
  );
  const now = div3().when(!compact, (el) => el.flex_1()).min_w(0).text_size(13).text_color(
    p.status === "blocked" ? nowCell.muted ? t.textMuted : t.blocked : nowCell.muted ? t.textDim : t.textMuted
  ).truncate().child(nowCell.text);
  if (compact) {
    return row.child(
      v_flex2().w_full().gap(5).child(h_flex3().w_full().items_center().gap(8).child(name).child(badge)).child(now)
    );
  }
  return row.child(name).child(
    v_flex2().w(160).min_w(0).gap(2).child(div3().text_size(12.5).text_color(t.textMuted).truncate().child(p.systemName)).child(div3().text_size(11.5).text_color(t.textDim).truncate().child(p.machineName))
  ).child(badge).child(
    div3().w(130).child(contextMeter(t, p.contextUsed, p.contextCapacity, true))
  ).child(now);
}
function renderAgentsTab(t, index, selection, nowMs, handlers, canvasWidth, canvasHeight) {
  const compact = canvasWidth < AGENTS_COMPACT_BREAKPOINT_W;
  const rowHeight = compact ? AGENT_ROW_COMPACT_H : AGENT_ROW_WIDE_H;
  const sorted = index.orderedBodies;
  let pinnedCount = 0;
  let blockedCount = 0;
  for (const p of sorted) {
    if (p.pinned === true) pinnedCount += 1;
    if (p.status === "blocked") blockedCount += 1;
  }
  const listHeight = Math.max(200, canvasHeight - (compact ? 96 : 132));
  return v_flex2().w_full().flex_1().min_h(0).px(24).py(20).gap(14).child(
    sectionEyebrow(
      t,
      "Agents",
      `${sorted.length} total · ${blockedCount} needs you · ${pinnedCount} pinned`
    )
  ).child(
    v_flex2().w_full().bg(t.panelDenseBg).border(1).border_color(t.hairline).when(
      !compact,
      (el) => el.child(
        h_flex3().w_full().px(14).py(8).gap(12).text_size(11).font_semibold().text_color(t.textDim).child(div3().w(210).child("AGENT / ADDRESS")).child(div3().w(160).child("LOCATION")).child(div3().w(140).child("STATUS")).child(div3().w(130).child("CONTEXT")).child(div3().flex_1().child("NOW"))
      ).child(hairlineH(t))
    ).child(
      sorted.length > 0 ? v_flex2().relative().w_full().h(listHeight).child(
        v_virtual_list(
          "agents-list",
          sorted.length,
          rowHeight,
          (idx) => sorted[idx]?.id ?? String(idx),
          (range) => sorted.slice(range.start, range.end).map((p) => renderAgentRow(t, p, selection, nowMs, compact, rowHeight))
        ).size_full().on_item_click((bodyId, cx) => handlers.onClickAgentRow(bodyId, cx))
      ).child(Scrollbar.vertical("agents-list").absolute().inset_0()) : div3().p(18).text_size(13.5).text_color(t.textMuted).child("No live agents detected.")
    )
  );
}

// src/mods/spaces-plus/ui/events.ts
import { h_flex as h_flex5, Scrollbar as Scrollbar2, v_flex as v_flex3, v_virtual_list as v_virtual_list2 } from "gpui-base";
import { div as div4 } from "gpui-kit";

// src/mods/spaces-plus/ui/parts/button.ts
import { h_flex as h_flex4 } from "gpui-base";
import { svg as svg2 } from "gpui-kit";
function actionButton(t, options) {
  const hasIcon = options.icon !== void 0;
  const disabled = options.disabled ?? false;
  const active = options.active ?? false;
  const danger = options.danger ?? false;
  const borderColor = disabled ? t.hairline : active ? t.cyan : danger ? t.blocked : hasIcon ? t.hairline : t.borderStrong;
  const textColor = disabled ? t.textDim : active ? t.cyan : danger ? t.blocked : t.text;
  const bgColor = disabled ? t.panelBg : active ? t.cyanFill : danger && hasIcon ? t.blockedFill : t.cardBg;
  return h_flex4().id(options.id).flex_1().h(hasIcon ? 32 : 30).px(hasIcon ? 6 : 8).gap(5).items_center().justify_center().bg(bgColor).border(1).border_color(borderColor).text_size(12).font_medium().text_color(textColor).when(Boolean(options.tooltip), (el) => el.tooltip(options.tooltip ?? "")).when(
    !disabled,
    (el) => el.cursor_pointer().hover(
      (s) => active ? s.bg(t.cyanFill) : danger ? s.bg(hasIcon ? t.blockedFill : t.hoverBg).border_color(t.blocked) : s.bg(t.hoverBg).border_color(hasIcon ? t.borderStrong : t.cyan)
    ).on_click((_e, cx) => {
      cx.stop_propagation();
      options.onClick(cx);
    })
  ).when(disabled, (el) => el.opacity(hasIcon ? 0.45 : 0.55)).when(
    hasIcon,
    (el) => options.icon !== void 0 ? el.child(svg2(options.icon).size(15).flex_none().text_color(textColor)) : el
  ).child(options.label);
}
function toggleChip(t, options) {
  const { active, compact = false } = options;
  const icon = options.icon ?? null;
  return h_flex4().id(options.id).when(compact, (el) => el.h(26).px(8).gap(5).text_size(11.5)).when(!compact, (el) => el.px(10).py(5).gap(5).text_size(12)).items_center().bg(active ? t.cyanFill : t.panelBg).border(1).border_color(active ? t.cyan : t.hairline).font_medium().text_color(active ? t.cyan : t.textMuted).cursor_pointer().when(Boolean(options.tooltip), (el) => el.tooltip(options.tooltip ?? "")).hover(
    (st) => active ? st.bg(t.cyanFill) : st.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text)
  ).on_click((_e, cx) => {
    cx.stop_propagation();
    options.onClick(cx);
  }).when(
    icon !== null,
    (el) => icon !== null ? el.child(
      svg2(icon).size(14).flex_none().text_color(active ? t.cyan : t.textMuted)
    ) : el
  ).child(options.label);
}

// src/mods/spaces-plus/ui/events.ts
var EVENT_ROW_H = 74;
function renderEventRow(t, ev, selection, nowMs) {
  const selected = selection.kind === "event" && selection.eventId === ev.id;
  const evMeta = EVENT_KIND_META[ev.kind];
  const badgeColor = evMeta.color(t);
  const ago = formatAgeAgo(ev.atMs, nowMs);
  const timeText = ago !== null ? `${formatClock(ev.atMs)} · ${ago}` : formatClock(ev.atMs);
  return v_flex3().w_full().h(EVENT_ROW_H).flex_none().justify_center().px(14).gap(5).border_b(1).border_color(t.hairline).when(selected, (el) => el.bg(t.cyanFill).border_l(2).border_color(t.cyan)).when(!selected, (el) => el.border_l(2).border_color(t.transparent)).cursor_pointer().hover((s) => selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)).child(
    h_flex5().w_full().items_center().justify_between().gap(12).child(
      h_flex5().items_center().gap(8).min_w(0).child(
        div4().flex_none().px(6).py(1).border(1).border_color(badgeColor).text_size(10.5).font_semibold().text_color(badgeColor).child(evMeta.label)
      ).child(
        div4().text_size(14).font_semibold().text_color(selected ? t.cyan : t.text).truncate().child(ev.title)
      )
    ).child(div4().flex_none().text_size(12).text_color(t.textDim).child(timeText))
  ).child(div4().text_size(13).text_color(t.textMuted).truncate().child(ev.detail));
}
function renderEventsTab(t, index, selection, filterKind, nowMs, handlers, canvasHeight) {
  const allEvents = index.eventsDesc;
  const items = filterKind === "all" ? allEvents : allEvents.filter((ev) => ev.kind === filterKind);
  const listHeight = Math.max(200, canvasHeight - 144);
  return v_flex3().w_full().flex_1().min_h(0).px(24).py(20).gap(14).child(
    sectionEyebrow(
      t,
      "Tasks & Events (What Changed While Away)",
      `${items.length} of ${allEvents.length} observed`
    )
  ).child(
    h_flex5().gap(6).flex_wrap().children(
      EVENT_FILTERS.map(
        (f) => toggleChip(t, {
          id: `ev-filter-${f.id}`,
          label: f.label,
          active: filterKind === f.id,
          onClick: (cx) => handlers.onFilterEventKind(f.id, cx)
        })
      )
    )
  ).child(
    v_flex3().w_full().bg(t.panelDenseBg).border(1).border_color(t.hairline).child(
      items.length > 0 ? v_flex3().relative().w_full().h(listHeight).child(
        v_virtual_list2(
          "events-list",
          items.length,
          EVENT_ROW_H,
          (idx) => items[idx]?.id ?? String(idx),
          (range) => items.slice(range.start, range.end).map((ev) => renderEventRow(t, ev, selection, nowMs))
        ).size_full().on_item_click((eventId, cx) => handlers.onSelectEvent(eventId, cx))
      ).child(Scrollbar2.vertical("events-list").absolute().inset_0()) : div4().p(18).text_size(13.5).text_color(t.textDim).child("No events matching this filter.")
    )
  );
}

// src/mods/spaces-plus/ui/factory/index.ts
import { h_flex as h_flex9, v_flex as v_flex7 } from "gpui-base";
import { div as div8 } from "gpui-kit";

// src/mods/spaces-plus/model/family.ts
function computeFamily(factory, epicNumber) {
  const parentCard = factory.cards.find((card) => card.number === epicNumber) ?? null;
  const parentIssueId = parentCard ? parentCard.id : null;
  const parentStationId = parentCard ? parentCard.stationId : null;
  const parentChildNumbers = new Set(parentCard ? parentCard.childNumbers : []);
  const childIssueIds = [];
  const childIssueIdSet = /* @__PURE__ */ new Set();
  const childCards = [];
  for (const card of factory.cards) {
    if (parentCard !== null && card.id === parentCard.id) continue;
    if (card.number === epicNumber) continue;
    const matchesByParentField = card.parentNumber === epicNumber;
    const matchesByParentList = card.number !== null && parentChildNumbers.has(card.number);
    if ((matchesByParentField || matchesByParentList) && !childIssueIdSet.has(card.id)) {
      childIssueIdSet.add(card.id);
      childIssueIds.push(card.id);
      childCards.push(card);
    }
  }
  const blockingSet = /* @__PURE__ */ new Set();
  if (parentCard !== null) {
    for (const blocker of parentCard.blockedByNumbers) {
      blockingSet.add(blocker);
    }
  }
  for (const child of childCards) {
    for (const blocker of child.blockedByNumbers) {
      blockingSet.add(blocker);
    }
  }
  const blockingNumbers = [...blockingSet].sort((a, b) => a - b);
  const byStation = [];
  for (const station of factory.stations) {
    let highlighted = 0;
    for (const cardId of station.cardIds) {
      if (childIssueIdSet.has(cardId)) {
        highlighted += 1;
      }
    }
    const containsParent = parentCard !== null && parentStationId === station.id;
    if (highlighted > 0 || containsParent) {
      byStation.push({
        stationId: station.id,
        stationLabel: station.label,
        highlighted,
        total: station.cardIds.length,
        containsParent
      });
    }
  }
  let unclassifiedHighlighted = 0;
  for (const cardId of factory.unclassifiedCardIds) {
    if (childIssueIdSet.has(cardId)) {
      unclassifiedHighlighted += 1;
    }
  }
  const unclassifiedContainsParent = parentCard !== null && parentStationId === null && factory.unclassifiedCardIds.includes(parentCard.id);
  if (unclassifiedHighlighted > 0 || unclassifiedContainsParent) {
    byStation.push({
      stationId: null,
      stationLabel: "Unclassified",
      highlighted: unclassifiedHighlighted,
      total: factory.unclassifiedCardIds.length,
      containsParent: unclassifiedContainsParent
    });
  }
  return {
    epicNumber,
    parentIssueId,
    parentStationId,
    childIssueIds,
    blockingNumbers,
    byStation
  };
}

// src/mods/spaces-plus/model/geometry.ts
var COLUMNS = ["carving", "delivery", "decisions"];
var MARGIN = 18;
var GAP = 34;
var FACTORY_DIAGRAM_PAD_X = 40;
var NARROW_DIAGRAM_BREAKPOINT_W = 760;
var STATION_LABEL_MIN_BUDGET_W = 220;
var STATION_GLYPH_SLOT_W = 20;
var MAX_STATION_GLYPHS = 7;
function computeDiagramWidth(canvasWidth) {
  return Math.max(300, Math.floor(canvasWidth) - FACTORY_DIAGRAM_PAD_X);
}
function isNarrowDiagram(diagramWidth) {
  return diagramWidth < NARROW_DIAGRAM_BREAKPOINT_W;
}
function stationGlyphLimit(boxWidth) {
  if (boxWidth < STATION_LABEL_MIN_BUDGET_W) {
    return 0;
  }
  const extra = Math.floor((boxWidth - STATION_LABEL_MIN_BUDGET_W) / STATION_GLYPH_SLOT_W);
  return Math.min(MAX_STATION_GLYPHS, Math.max(0, extra));
}
function span(items) {
  return items.reduce((h, block) => h + block.height, 0) + Math.max(0, items.length - 1) * GAP;
}
function layoutFactoryDiagram(blocks, width, edges, requestedBranch) {
  const branch = requestedBranch ?? (isNarrowDiagram(width) ? "delivery" : void 0);
  const visible = branch !== void 0 ? [branch] : COLUMNS;
  const groups = visible.map((column) => blocks.filter((b) => b.column === column));
  const gutter = Math.round(Math.min(84, Math.max(40, width * 0.055)));
  const boxWidth = Math.floor(
    (width - 2 * MARGIN - gutter * (visible.length - 1)) / visible.length
  );
  const height = Math.max(0, ...groups.map(span)) + 2 * MARGIN;
  const boxes = /* @__PURE__ */ new Map();
  for (const [i, items] of groups.entries()) {
    const air = height - 2 * MARGIN - span(items);
    const extra = Math.floor(air / Math.max(1, items.length + 1));
    let top = MARGIN + Math.min(extra, i === 1 ? 0 : GAP);
    for (const block of items) {
      boxes.set(block.id, {
        ...block,
        top,
        left: MARGIN + i * (boxWidth + gutter),
        width: boxWidth
      });
      top += block.height + GAP + extra;
    }
  }
  const routes = [];
  for (const { from, to } of edges) {
    if (from === to) continue;
    const a = boxes.get(from);
    const b = boxes.get(to);
    if (a !== void 0 && b !== void 0) {
      routes.push({ from, to, points: waypoints(a, b, boxes, gutter) });
    }
  }
  return { boxes, routes, width, height };
}
function waypoints(a, b, boxes, gutter) {
  const ax = a.left;
  const bx = b.left;
  const ay = a.top + 11;
  const by = b.top + 22;
  const w = a.width;
  if (ax === bx) {
    const bottom = a.top + a.height;
    const adjacent = bottom < b.top && ![...boxes.values()].some((o) => o.left === ax && o.top > bottom && o.top < b.top);
    if (adjacent) {
      return [
        [ax + w / 2, bottom],
        [ax + w / 2, b.top - 3]
      ];
    }
    const sign = a.column === "decisions" ? -1 : 1;
    const x2 = ax + (sign > 0 ? w : 0);
    const lane2 = x2 + sign * 12;
    return [
      [x2, ay],
      [lane2, ay],
      [lane2, by],
      [x2 + 3 * sign, by]
    ];
  }
  const dir = Math.sign(bx - ax);
  const x = ax + (dir > 0 ? w : 0);
  const end = bx + (dir > 0 ? 0 : w);
  if (Math.abs(bx - ax) > w + gutter) {
    const startLane = x + dir * gutter / 2;
    const endLane = end - dir * gutter / 2;
    return [
      [x, ay],
      [startLane, ay],
      [startLane, 8],
      [endLane, 8],
      [endLane, by],
      [end - 3 * dir, by]
    ];
  }
  const lane = x + dir * gutter * 0.4;
  if (ay === by) {
    return [
      [x, ay],
      [end - 3 * dir, by]
    ];
  }
  return [
    [x, ay],
    [lane, ay],
    [lane, by],
    [end - 3 * dir, by]
  ];
}

// src/mods/spaces-plus/ui/factory/card.ts
import { h_flex as h_flex6, v_flex as v_flex4 } from "gpui-base";
import { div as div5 } from "gpui-kit";
var UNCLASSIFIED_CHIP_LIMIT = 16;
function renderInlineCardGlyphs(t, factoryId, stationId, shown, remainder, opts) {
  return h_flex6().items_center().gap(2).children(
    shown.map((card) => {
      const meta = ISSUE_GLYPH_META[card.kind];
      const selected = opts.selectedCardId === card.id;
      const inFamily = opts.familyCardIds?.has(card.id) ?? false;
      const dimmed = opts.familyCardIds !== null && !inFamily;
      const color = card.discrepancy !== null ? t.discrepancy : card.urgent ? t.urgent : inFamily ? t.familyHighlight : meta.color(t);
      const tip = `${formatCardNumber(card.number)} · ${card.title}${card.urgent ? " [URGENT]" : ""}`;
      return div5().id(`fg-${card.id}`).w(16).h(18).flex().items_center().justify_center().text_size(11.5).text_color(color).cursor_pointer().tooltip(tip).when(inFamily, (el) => el.bg(t.familyFill)).when(selected && !inFamily, (el) => el.bg(t.cyanFill)).when(selected, (el) => el.border(1).border_color(t.cyan)).when(dimmed, (el) => el.opacity(0.32)).hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
        cx.stop_propagation();
        opts.onSelectIssue(factoryId, card.id, stationId, cx);
      }).child(meta.glyph);
    })
  ).when(
    remainder > 0,
    (el) => el.child(div5().pl(2).text_size(10.5).text_color(t.textDim).child(`+${remainder}`))
  );
}
function renderUnclassifiedTray(t, factory, unclassifiedCards, opts) {
  const { shown, remainder } = sampleWithPriority(
    unclassifiedCards,
    UNCLASSIFIED_CHIP_LIMIT,
    (card) => opts.familyCardIds?.has(card.id) ?? false,
    { isSelected: (card) => opts.selectedCardId !== null && card.id === opts.selectedCardId }
  );
  const countWord = unclassifiedCards.length === 1 ? "card" : "cards";
  return v_flex4().id(`station-unclassified-${factory.id}`).w_full().bg(t.panelBg).border(opts.selected ? 2 : 1).border_color(opts.selected ? t.cyan : t.discrepancy).p(10).gap(8).cursor_pointer().hover((s) => s.bg(t.panelDenseBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    opts.handlers.onSelectUnclassified(factory.id, cx);
  }).child(
    h_flex6().w_full().items_center().justify_between().gap(8).child(
      div5().text_size(12).font_semibold().text_color(t.discrepancy).child(
        `◆ STATION: UNCLASSIFIED · ${unclassifiedCards.length} ${countWord} with no status`
      )
    ).child(
      div5().id(`inspect-unclassified-${factory.id}`).flex_none().px(8).py(2).border(1).border_color(opts.selected ? t.cyan : t.hairline).text_size(11).text_color(opts.selected ? t.cyan : t.textMuted).cursor_pointer().hover((s) => s.border_color(t.borderStrong).text_color(t.text)).on_click((_e, cx) => {
        cx.stop_propagation();
        opts.handlers.onSelectUnclassified(factory.id, cx);
      }).child("Inspect tray")
    )
  ).child(
    h_flex6().w_full().flex_wrap().gap(6).children(
      shown.map((card) => {
        const inFamily = opts.familyCardIds?.has(card.id) ?? false;
        return issueGlyphChip(t, card, {
          highlighted: inFamily,
          dimmed: opts.familyCardIds !== null && !inFamily,
          selected: opts.selectedCardId === card.id,
          onClick: (cx) => opts.handlers.onSelectIssue(factory.id, card.id, null, cx)
        });
      })
    ).when(
      remainder > 0,
      (el) => el.child(
        div5().id(`unclassified-more-${factory.id}`).px(5).h(20).flex().items_center().bg(t.panelDenseBg).border(1).border_color(t.hairline).text_size(11).text_color(t.link).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.hoverBg)).on_click((_e, cx) => {
          cx.stop_propagation();
          opts.handlers.onSelectUnclassified(factory.id, cx);
        }).child(`+${remainder}`)
      )
    )
  );
}

// src/mods/spaces-plus/ui/factory/connectors.ts
import { PathBuilder } from "gpui-kit";
function routeColor(t, route, edge, phaseById, focused) {
  if (edge?.subdued === true) {
    return t.textDim;
  }
  if (focused) {
    return t.cyan;
  }
  const fromPhase = phaseById.get(route.from);
  const toPhase = phaseById.get(route.to);
  const involvesDeadLetters = route.from === "phase-dead-letters" || route.to === "phase-dead-letters" || route.from === "phase-dlq" || route.to === "phase-dlq";
  if (involvesDeadLetters) {
    return t.discrepancy;
  }
  const involvesHoldOrDecision = route.from === "phase-human" || route.to === "phase-human" || route.from === "phase-waits" || route.to === "phase-waits" || route.from === "phase-parked" || route.to === "phase-parked" || fromPhase?.column === "decisions" || toPhase?.column === "decisions";
  if (involvesHoldOrDecision) {
    return t.decision;
  }
  return t.cyanMuted;
}
function renderDiagramConnectors(t, routes, edgeByKey, phaseById, focused) {
  const byColor = /* @__PURE__ */ new Map();
  for (const route of routes) {
    const edge = edgeByKey.get(`${route.from}->${route.to}`);
    const color = routeColor(t, route, edge, phaseById, focused);
    const bucket = byColor.get(color);
    if (bucket !== void 0) {
      bucket.push(route);
    } else {
      byColor.set(color, [route]);
    }
  }
  const layers = [];
  for (const [color, group] of byColor.entries()) {
    const path = PathBuilder.stroke(1.5);
    let hasSegment = false;
    for (const route of group) {
      const first = route.points[0];
      const end = route.points.at(-1);
      const prior = route.points.at(-2);
      if (!(first && end && prior)) continue;
      hasSegment = true;
      path.move_to(first[0], first[1]);
      for (const [x2, y2] of route.points.slice(1)) {
        path.line_to(x2, y2);
      }
      const [x, y] = end;
      const dx = Math.sign(x - prior[0]);
      const dy = Math.sign(y - prior[1]);
      path.move_to(x - dx * 6 + dy * 4, y - dy * 6 + dx * 4).line_to(x, y).line_to(x - dx * 6 - dy * 4, y - dy * 6 - dx * 4);
    }
    if (hasSegment) {
      layers.push(globalThis.window.paint_path(path.build(), color).absolute().inset_0());
    }
  }
  return layers;
}

// src/mods/spaces-plus/ui/factory/layout.ts
import { h_flex as h_flex7, v_flex as v_flex5 } from "gpui-base";
import { div as div6 } from "gpui-kit";
function factoryWorkspaceLayout(zones) {
  return v_flex5().w_full().flex_1().min_h(0).overflow_y_scrollbar().px(20).py(16).gap(12).when(
    zones.pauseBannerZone !== null,
    (el) => zones.pauseBannerZone ? el.child(zones.pauseBannerZone) : el
  ).when(
    zones.statusBannerZone !== null,
    (el) => zones.statusBannerZone ? el.child(zones.statusBannerZone) : el
  ).child(zones.headerZone).when(
    zones.familyBannerZone !== null,
    (el) => zones.familyBannerZone ? el.child(zones.familyBannerZone) : el
  ).when(
    zones.branchTabsZone !== null,
    (el) => zones.branchTabsZone ? el.child(zones.branchTabsZone) : el
  ).child(zones.diagramZone).when(
    zones.unclassifiedZone !== null,
    (el) => zones.unclassifiedZone ? el.child(zones.unclassifiedZone) : el
  ).child(zones.legendZone);
}
function factoryStateCardLayout(t, content) {
  return v_flex5().size_full().items_center().justify_center().p(24).child(
    h_flex7().w_full().max_w(460).bg(t.panelDenseBg).border(1).border_color(t.hairline).p(20).child(div6().w_full().min_w(0).child(content))
  );
}

// src/mods/spaces-plus/ui/factory/station.ts
import { h_flex as h_flex8, v_flex as v_flex6 } from "gpui-base";
import { div as div7 } from "gpui-kit";
function isDeadLetterPhase(phaseId) {
  return phaseId === "phase-dead-letters" || phaseId === "phase-dlq";
}
function isDecisionOrWaitPhase(phaseId) {
  return phaseId === "phase-human" || phaseId === "phase-waits" || phaseId === "phase-parked";
}
function stationCountColor(t, station) {
  switch (station.role) {
    case "decision":
      return t.decision;
    case "dlq":
      return t.error;
    case "parked":
      return t.textDim;
    case "work":
    case "done":
      return t.text;
  }
}
function renderPhaseBlock(props2) {
  const {
    t,
    factory,
    fIdx,
    phase,
    stations,
    box,
    collapsed,
    focusedPhase,
    selection,
    family,
    familyCardIds,
    handlers
  } = props2;
  const { allUnavailable, fullStations, emptyStations } = partitionPhaseStations(
    stations,
    fIdx?.cardsByStation,
    selection,
    family
  );
  const selectedCardId = selection.kind === "card" ? selection.cardId : null;
  const glyphLimit = stationGlyphLimit(box.width);
  let selectedInPhase = false;
  let phaseTotal = 0;
  let phaseFamilyTotal = 0;
  let phaseHasParent = false;
  const viewByStationId = /* @__PURE__ */ new Map();
  for (const st of stations) {
    const view = stationView(factory, st, {
      family,
      selectedCardId,
      limit: glyphLimit,
      ...fIdx !== void 0 ? { cardsByStation: fIdx.cardsByStation } : {}
    });
    viewByStationId.set(st.id, view);
    phaseTotal += view.cards.length;
    phaseFamilyTotal += view.familyCount;
    if (view.hasParent) {
      phaseHasParent = true;
    }
    if (selection.kind === "station" && selection.stationId === st.id || selectedCardId !== null && view.cards.some((c) => c.id === selectedCardId)) {
      selectedInPhase = true;
    }
  }
  const deadLetter = isDeadLetterPhase(phase.id);
  const decisionOrWait = isDecisionOrWaitPhase(phase.id);
  const hasFamilyInPhase = family !== null && (phaseFamilyTotal > 0 || phaseHasParent);
  const phaseBorderColor = selectedInPhase || focusedPhase ? t.cyan : hasFamilyInPhase ? t.familyHighlight : allUnavailable ? t.hairline : deadLetter ? t.discrepancy : decisionOrWait ? t.decision : t.borderStrong;
  const headerTitleColor = allUnavailable ? t.textDim : selectedInPhase || focusedPhase ? t.cyan : deadLetter ? t.discrepancy : decisionOrWait ? t.decision : t.textMuted;
  const phaseTotalColor = phaseTotal === 0 ? t.textDim : deadLetter ? t.discrepancy : decisionOrWait ? t.decision : t.text;
  const familyBadgeText = hasFamilyInPhase ? phaseHasParent && phaseFamilyTotal > 0 ? `⑂ parent + ${phaseFamilyTotal}` : phaseHasParent ? "⑂ parent" : `⑂ ${phaseFamilyTotal}` : null;
  const showBody = !(collapsed || allUnavailable) && stations.length > 0;
  return v_flex6().absolute().left(box.left).top(box.top).w(box.width).h(box.height).overflow_hidden().bg(t.panelDenseBg).border(1).border_color(phaseBorderColor).child(
    h_flex8().id(`phase-header-${phase.id}`).w_full().h(PHASE_HEADER_H).flex_none().px(10).gap(6).items_center().justify_between().cursor_pointer().when(showBody, (el) => el.border_b(1).border_color(t.hairline)).hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
      cx.stop_propagation();
      const firstStation = stations[0];
      if (allUnavailable && firstStation !== void 0) {
        handlers.onSelectStation(factory.id, firstStation.id, cx);
        return;
      }
      handlers.onTogglePhase(phase.id, cx);
    }).child(
      h_flex8().items_center().gap(6).min_w(0).when(
        !allUnavailable,
        (el) => el.child(
          div7().flex_none().text_size(11).text_color(t.textDim).child(collapsed ? "▸" : "▾")
        )
      ).child(
        div7().text_size(11.5).font_semibold().text_color(headerTitleColor).truncate().child(phase.label.toUpperCase())
      )
    ).child(
      h_flex8().items_center().gap(6).flex_none().when(
        familyBadgeText !== null,
        (el) => el.child(
          div7().px(5).py(1).bg(t.familyFill).border(1).border_color(t.familyHighlight).text_size(10.5).font_semibold().text_color(t.familyHighlight).child(familyBadgeText ?? "")
        )
      ).when(
        !allUnavailable,
        (el) => el.child(
          div7().id(`phase-focus-${phase.id}`).px(5).py(1).bg(focusedPhase ? t.cyanFill : t.panelBg).border(1).border_color(focusedPhase ? t.cyan : t.hairline).text_size(10).font_medium().text_color(focusedPhase ? t.cyan : t.textDim).cursor_pointer().tooltip(
            focusedPhase ? "Clear phase route focus (Esc)" : `Show all outgoing routes from ${phase.label}`
          ).hover((s) => s.border_color(t.cyan).text_color(t.cyan).bg(t.cyanFill)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => {
            cx.stop_propagation();
            handlers.onFocusPhase(phase.id, cx);
          }).child("Exits")
        )
      ).child(
        allUnavailable ? div7().text_size(11.5).text_color(t.textDim).child("Unavailable") : div7().text_size(13).font_semibold().text_color(phaseTotalColor).child(String(phaseTotal))
      )
    )
  ).when(
    showBody,
    (el) => el.child(
      v_flex6().w_full().py(4).children(
        fullStations.map((st) => {
          const view = viewByStationId.get(st.id);
          const cards = view?.cards ?? [];
          const shown = view?.shown ?? [];
          const remainder = view?.remainder ?? 0;
          const discrepancies = view?.discrepancies ?? 0;
          const hasFamilyMatch = family !== null && view !== void 0 && (view.familyCount > 0 || view.hasParent);
          const isSelected = selection.kind === "station" && selection.stationId === st.id;
          const isUnavailable = st.presence === "blueprint-only";
          const isBoardOnly = st.presence === "board-only";
          const isSubdued = st.role === "parked" || isUnavailable;
          return h_flex8().id(`station-${st.id}`).w_full().h(STATION_ROW_H).flex_none().px(10).items_center().justify_between().gap(6).cursor_pointer().when(isSelected, (row) => row.bg(t.cyanFill).border_l(2).border_color(t.cyan)).when(
            !isSelected && hasFamilyMatch,
            (row) => row.border_l(2).border_color(t.familyHighlight)
          ).when(
            !(isSelected || hasFamilyMatch),
            (row) => row.border_l(2).border_color(t.transparent)
          ).hover((s) => isSelected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)).on_click((_e, cx) => {
            cx.stop_propagation();
            handlers.onSelectStation(factory.id, st.id, cx);
          }).child(
            h_flex8().items_center().gap(6).min_w(0).flex_1().child(div7().flex_none().text_size(10.5).text_color(t.textDim).child(st.code)).child(
              div7().text_size(12).text_color(isSelected ? t.cyan : isSubdued ? t.textDim : t.text).truncate().child(st.label)
            ).when(
              isBoardOnly,
              (left) => left.child(
                div7().flex_none().px(4).py(1).bg(t.discrepancyFill).border(1).border_color(t.discrepancy).text_size(9.5).font_semibold().text_color(t.discrepancy).child("board-only")
              )
            )
          ).child(
            h_flex8().flex_none().items_center().gap(6).when(
              isUnavailable,
              (right) => right.child(div7().text_size(11).text_color(t.textDim).child("Unavailable"))
            ).when(
              !isUnavailable && cards.length === 0,
              (right) => right.child(div7().text_size(11).text_color(t.textDim).child("Empty"))
            ).when(
              !isUnavailable && cards.length > 0,
              (right) => right.when(
                shown.length > 0,
                (g) => g.child(
                  renderInlineCardGlyphs(t, factory.id, st.id, shown, remainder, {
                    selectedCardId,
                    familyCardIds,
                    onSelectIssue: handlers.onSelectIssue
                  })
                )
              ).when(
                discrepancies > 0,
                (d) => d.child(
                  div7().text_size(10.5).font_semibold().text_color(t.discrepancy).child(`◆${discrepancies}`)
                )
              ).child(
                div7().text_size(12).font_semibold().text_color(stationCountColor(t, st)).child(String(cards.length))
              )
            )
          );
        })
      ).when(
        emptyStations.length > 0,
        (body) => body.child(
          h_flex8().w_full().h(EMPTY_STRIP_H).flex_none().px(10).gap(6).items_center().overflow_hidden().child(div7().flex_none().text_size(11).text_color(t.textDim).child("Empty")).children(
            emptyStations.map(
              (st) => div7().id(`station-${st.id}`).flex_none().px(5).py(1).bg(t.cardBg).border(1).border_color(t.hairline).text_size(10.5).text_color(t.textDim).cursor_pointer().tooltip(`${st.code} · ${st.label} (Empty)`).hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text)).on_click((_e, cx) => {
                cx.stop_propagation();
                handlers.onSelectStation(factory.id, st.id, cx);
              }).child(st.code)
            )
          )
        )
      )
    )
  );
}

// src/mods/spaces-plus/ui/factory/index.ts
var LEGEND_TEXT = "◆ feature · ● fix · ▲ test · ⬡ refactor · ▤ docs · ○ unknown · ⑂ parent · ! urgent · ◆ discrepancy";
function renderFactoryCanvas(props2) {
  const { t, loadState, nowMs } = props2;
  switch (loadState.kind) {
    case "never-loaded":
      return factoryStateCardLayout(
        t,
        renderStateMessage(
          t,
          "No factory board configured",
          "No factory board is set for this workspace."
        )
      );
    case "loading": {
      if (loadState.previous !== null) {
        const statusBanner = h_flex9().w_full().px(12).py(6).bg(t.cyanFill).border(1).border_color(t.cyan).items_center().justify_between().child(div8().text_size(12).font_medium().text_color(t.cyan).child("Refreshing board…"));
        return renderReadyFactory(
          props2,
          loadState.previous.factory,
          loadState.previous.fetchedAtMs,
          statusBanner
        );
      }
      return factoryStateCardLayout(
        t,
        renderStateMessage(
          t,
          "Loading factory board…",
          "Fetching GitHub Projects v2 board columns and items."
        )
      );
    }
    case "failed":
      return factoryStateCardLayout(
        t,
        renderStateMessage(t, "Could not load factory board", loadState.failure, "error")
      );
    case "stale": {
      const snapshotAge = formatAgeAgo(loadState.current.fetchedAtMs, nowMs) ?? "Unknown";
      const staleBanner = v_flex7().w_full().min_w(0).px(12).py(8).gap(4).bg(t.errorFill).border(1).border_color(t.error).child(
        div8().w_full().min_w(0).whitespace_normal().text_size(12).font_medium().text_color(t.error).tooltip(loadState.failure).child(`Refresh failed: ${loadState.failure}`)
      ).child(
        div8().w_full().min_w(0).whitespace_normal().text_size(11.5).text_color(t.textMuted).child(`Showing last complete snapshot (${snapshotAge})`)
      );
      return renderReadyFactory(
        props2,
        loadState.current.factory,
        loadState.current.fetchedAtMs,
        staleBanner
      );
    }
    case "ready": {
      const { factory, fetchedAtMs } = loadState.current;
      if (factory.stations.length === 0 && factory.cards.length === 0) {
        const refreshedAgo = formatAgeAgo(fetchedAtMs, nowMs) ?? "Unknown";
        return factoryStateCardLayout(
          t,
          renderStateMessage(
            t,
            "Board is empty",
            `${factory.name} · Refreshed ${refreshedAgo}. No statuses or items were returned by the board.`
          )
        );
      }
      return renderReadyFactory(props2, factory, fetchedAtMs, null);
    }
  }
}
function renderStateMessage(t, title, detail, tone = "neutral") {
  return v_flex7().w_full().gap(8).child(
    div8().text_size(17).font_semibold().text_color(tone === "error" ? t.error : t.text).child(title)
  ).child(div8().text_size(13).text_color(t.textMuted).child(detail));
}
function renderReadyFactory(props2, factory, fetchedAtMs, statusBannerZone) {
  const {
    t,
    index,
    selection,
    collapsedPhases,
    focusedPhaseId,
    narrowBranch,
    familyEpicNumber,
    canvasWidth,
    nowMs,
    handlers
  } = props2;
  const fIdx = index.factoryIndexById.get(factory.id);
  const totals = factoryTotals(factory);
  const phases = orderedDiagramPhases(factory);
  const phaseById = new Map(phases.map((phase) => [phase.id, phase]));
  const stationById = fIdx?.stationById ?? new Map(factory.stations.map((st) => [st.id, st]));
  const stationsByPhaseId = /* @__PURE__ */ new Map();
  for (const phase of phases) {
    const ordered = [];
    for (const stationId of phase.stationIds) {
      const station = stationById.get(stationId);
      if (station !== void 0) {
        ordered.push(station);
      }
    }
    stationsByPhaseId.set(phase.id, ordered);
  }
  const family = familyEpicNumber !== null ? computeFamily(factory, familyEpicNumber) : null;
  const familyCardIds = family !== null ? /* @__PURE__ */ new Set([
    ...family.parentIssueId !== null ? [family.parentIssueId] : [],
    ...family.childIssueIds
  ]) : null;
  const unclassifiedCards = fIdx?.unclassifiedCards ?? [];
  const focusStationId = selection.kind === "station" ? selection.stationId : selection.kind === "card" ? selection.fromStationId : null;
  const focusStation = focusStationId !== null ? stationById.get(focusStationId) ?? null : null;
  const activeFocusedPhase = focusStationId === null && focusedPhaseId !== null ? phaseById.get(focusedPhaseId) ?? null : null;
  const edges = selectDiagramEdges(
    factory,
    focusStationId !== null ? { focusStationId } : activeFocusedPhase !== null ? { focusPhaseId: activeFocusedPhase.id } : void 0
  );
  const edgeByKey = new Map(edges.map((e) => [`${e.from}->${e.to}`, e]));
  const blocks = phases.map((phase) => {
    const stations = stationsByPhaseId.get(phase.id) ?? [];
    return {
      id: phase.id,
      column: phase.column,
      height: estimatePhaseBlockHeight(stations, fIdx?.cardsByStation, {
        collapsed: collapsedPhases.has(phase.id),
        selection,
        family
      })
    };
  });
  const diagramWidth = computeDiagramWidth(canvasWidth);
  const isNarrow = isNarrowDiagram(diagramWidth);
  const diagram = layoutFactoryDiagram(
    blocks,
    diagramWidth,
    edges,
    isNarrow ? narrowBranch : void 0
  );
  const pauseBannerZone = factory.lineState === "paused" ? h_flex9().w_full().px(12).py(8).bg(t.pausedFill).border(1).border_color(t.paused).items_center().justify_between().gap(10).child(
    div8().text_size(12.5).font_semibold().text_color(t.paused).child(formatPauseBanner(factory.pauseReason))
  ).child(
    div8().text_size(11.5).text_color(t.textMuted).child("Recorded station placements preserved")
  ) : null;
  const refreshedAge = formatAgeAgo(fetchedAtMs, nowMs) ?? "Unknown";
  const boardUpdatedAge = formatAgeAgo(factory.boardUpdatedAtMs, nowMs) ?? "Unknown";
  const headerZone = h_flex9().w_full().flex_wrap().items_center().justify_between().gap(10).pb(4).child(
    h_flex9().flex_wrap().items_center().gap(12).child(div8().text_size(17).font_semibold().text_color(t.text).child("Production flow")).child(
      div8().text_size(12).font_medium().text_color(t.cyanMuted).child(`${totals.totalCards} cards`)
    ).when(
      totals.discrepancyCount > 0,
      (el) => el.child(
        div8().text_size(12).font_medium().text_color(t.discrepancy).child(`${totals.discrepancyCount} discrepancies`)
      )
    ).when(
      totals.unclassifiedCount > 0,
      (el) => el.child(
        div8().id("top-unclassified-jump").text_size(12).font_medium().text_color(t.discrepancy).cursor_pointer().hover((s) => s.text_color(t.text)).on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onSelectUnclassified(factory.id, cx);
        }).child(`${totals.unclassifiedCount} unclassified`)
      )
    ).child(div8().text_size(11.5).text_color(t.textDim).child(`Refreshed ${refreshedAge}`)).child(
      div8().text_size(11.5).text_color(t.textDim).child(`Board updated ${boardUpdatedAge}`)
    )
  ).child(
    div8().text_size(11.5).text_color(focusStation !== null || activeFocusedPhase !== null ? t.cyanMuted : t.textDim).child(
      focusStation !== null ? `Exits from ${focusStation.code} · ${focusStation.label}` : activeFocusedPhase !== null ? `Exits from ${activeFocusedPhase.label} phase` : "Selected routes · Inspect a station for all exits"
    )
  );
  const familyBannerZone = family !== null ? h_flex9().w_full().px(12).py(7).bg(t.familyFill).border(1).border_color(t.familyHighlight).items_center().justify_between().gap(10).child(
    div8().text_size(12.5).font_semibold().text_color(t.familyHighlight).truncate().child(
      `⑂ Family filter · Parent #${family.epicNumber} (${family.childIssueIds.length} children highlighted; unrelated work dimmed)`
    )
  ).child(
    div8().id("clear-family-filter").flex_none().px(8).py(3).bg(t.panelDenseBg).border(1).border_color(t.familyHighlight).text_size(11.5).text_color(t.text).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onClearFamily(cx);
    }).child("Clear family")
  ) : null;
  let branchTabsZone = null;
  if (isNarrow) {
    let deliveryCount = 0;
    let carvingCount = 0;
    let decisionsCount = 0;
    for (const phase of phases) {
      const phaseStations = stationsByPhaseId.get(phase.id) ?? [];
      let count = 0;
      for (const st of phaseStations) {
        count += st.cardIds.length;
      }
      if (phase.column === "delivery") deliveryCount += count;
      else if (phase.column === "carving") carvingCount += count;
      else decisionsCount += count;
    }
    branchTabsZone = h_flex9().w_full().flex_wrap().items_center().gap(8).child(
      toggleChip(t, {
        id: "branch-tab-delivery",
        label: `Delivery (${deliveryCount})`,
        active: narrowBranch === "delivery",
        compact: true,
        onClick: (cx) => handlers.onSelectBranch("delivery", cx)
      })
    ).child(
      toggleChip(t, {
        id: "branch-tab-carving",
        label: `Carving (${carvingCount})`,
        active: narrowBranch === "carving",
        compact: true,
        onClick: (cx) => handlers.onSelectBranch("carving", cx)
      })
    ).child(
      toggleChip(t, {
        id: "branch-tab-decisions",
        label: `Decisions + recovery (${decisionsCount})`,
        active: narrowBranch === "decisions",
        compact: true,
        onClick: (cx) => handlers.onSelectBranch("decisions", cx)
      })
    );
  }
  const connectorLayers = renderDiagramConnectors(
    t,
    diagram.routes,
    edgeByKey,
    phaseById,
    focusStationId !== null || activeFocusedPhase !== null
  );
  const visiblePhaseBlocks = [];
  for (const phase of phases) {
    const box = diagram.boxes.get(phase.id);
    if (box === void 0) continue;
    const stations = stationsByPhaseId.get(phase.id) ?? [];
    visiblePhaseBlocks.push(
      renderPhaseBlock({
        t,
        factory,
        fIdx,
        phase,
        stations,
        box,
        collapsed: collapsedPhases.has(phase.id),
        focusedPhase: activeFocusedPhase?.id === phase.id,
        selection,
        family,
        familyCardIds,
        handlers
      })
    );
  }
  const diagramZone = div8().relative().w(diagram.width).h(diagram.height).flex_none().children([...connectorLayers, ...visiblePhaseBlocks]);
  const selectedCardId = selection.kind === "card" ? selection.cardId : null;
  const unclassifiedSelected = selection.kind === "unclassified" && selection.factoryId === factory.id || selection.kind === "station" && selection.factoryId === factory.id && selection.stationId === "UNCLASSIFIED";
  const unclassifiedZone = unclassifiedCards.length > 0 ? renderUnclassifiedTray(t, factory, unclassifiedCards, {
    selected: unclassifiedSelected,
    selectedCardId,
    familyCardIds,
    handlers
  }) : null;
  const legendZone = v_flex7().w_full().gap(8).pt(4).child(hairlineH(t)).child(
    h_flex9().w_full().flex_wrap().items_center().justify_between().gap(10).child(div8().text_size(11).text_color(t.textDim).child(LEGEND_TEXT)).child(
      div8().text_size(11).text_color(factory.blueprintMismatchNote !== null ? t.decision : t.textDim).truncate().child(factory.blueprintMismatchNote ?? factory.blueprintVersion)
    )
  );
  return factoryWorkspaceLayout({
    pauseBannerZone,
    statusBannerZone,
    headerZone,
    familyBannerZone,
    branchTabsZone,
    diagramZone,
    unclassifiedZone,
    legendZone
  });
}

// src/mods/spaces-plus/ui/inspector/index.ts
import { div as div20 } from "gpui-kit";

// src/mods/spaces-plus/ui/demo/exchange.ts
import { h_flex as h_flex12, v_flex as v_flex10 } from "gpui-base";
import { div as div11 } from "gpui-kit";

// src/mods/spaces-plus/ui/inspector/layout.ts
import { h_flex as h_flex11, v_flex as v_flex9 } from "gpui-base";
import { div as div10, svg as svg3 } from "gpui-kit";

// src/mods/spaces-plus/ui/layout.ts
import { h_flex as h_flex10, v_flex as v_flex8 } from "gpui-base";
import { div as div9 } from "gpui-kit";
function stopPointer(_event, cx) {
  cx.stop_propagation();
}
var RAIL_W = 232;
var RAIL_NARROW_W = 196;
var INSPECTOR_W = 372;
var TOP_BAR_H = 46;
var BOTTOM_BAR_H = 40;
var NARROW_BREAKPOINT_W = 960;
var SKY_ASPECT = 1920 / 1080;
function computeCanvasBudget(viewportWidth, viewportHeight, inspectorOpen) {
  const narrowWindow = viewportWidth < NARROW_BREAKPOINT_W;
  const railWidth = narrowWindow ? RAIL_NARROW_W : RAIL_W;
  const inspectorWidth = inspectorOpen && !narrowWindow ? INSPECTOR_W : 0;
  const canvasWidth = Math.max(320, viewportWidth - railWidth - inspectorWidth);
  const canvasHeight = Math.max(240, viewportHeight - TOP_BAR_H - BOTTOM_BAR_H);
  return { narrowWindow, railWidth, inspectorWidth, canvasWidth, canvasHeight };
}
function computeSkyCover(viewportWidth, viewportHeight) {
  const width = Math.max(viewportWidth, Math.ceil(viewportHeight * SKY_ASPECT));
  const height = Math.max(viewportHeight, Math.ceil(viewportWidth / SKY_ASPECT));
  return {
    left: Math.round((viewportWidth - width) / 2),
    top: Math.round((viewportHeight - height) / 2),
    width,
    height
  };
}
function workspaceLayout(zones) {
  const { t, narrowWindow, inspectorZone } = zones;
  return div9().relative().size_full().overflow_hidden().bg(t.canvasBg).border(1).border_color(t.borderStrong).child(zones.skyZone).child(div9().absolute().inset_0().bg(t.skyVignette)).child(
    v_flex8().relative().size_full().child(zones.topBarZone).child(
      h_flex10().w_full().flex_1().min_h(0).items_stretch().relative().child(zones.railZone).child(v_flex8().flex_1().min_w(0).h_full().child(zones.canvasZone)).when(
        inspectorZone !== null,
        (el) => inspectorZone ? el.child(
          narrowWindow ? div9().id("narrow-inspector-overlay").absolute().top(0).bottom(0).right(0).w(INSPECTOR_W).bg(t.panelDenseBg).on_mouse_down("left", stopPointer).on_mouse_down("right", stopPointer).on_mouse_down("middle", stopPointer).on_mouse_up("left", stopPointer).on_mouse_up("right", stopPointer).on_mouse_up("middle", stopPointer).on_click(stopPointer).on_scroll_wheel(stopPointer).child(inspectorZone) : inspectorZone
        ) : el
      )
    ).child(zones.bottomBarZone)
  );
}

// src/mods/spaces-plus/ui/inspector/layout.ts
var MAX_INSPECTOR_ROWS = 16;
function inspectorHeader(props2, title, subtitle) {
  const { t, handlers } = props2;
  return h_flex11().w_full().h(64).flex_none().px(16).items_center().justify_between().gap(10).child(
    v_flex9().flex_1().min_w(0).gap(3).child(div10().text_size(17).font_semibold().text_color(t.text).truncate().child(title)).child(div10().text_size(12).text_color(t.textDim).truncate().child(subtitle))
  ).child(
    h_flex11().id("inspector-close").w(28).h(28).items_center().justify_center().cursor_pointer().tooltip("Close inspector (Esc)").hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onCloseInspector(cx);
    }).child(svg3(ICONS.close).size(15).flex_none().text_color(t.textMuted))
  );
}
function inspectorFrame(props2, title, subtitle, body, footer) {
  const { t } = props2;
  const scrollHandle = props2.inspectorScrollHandle ?? null;
  return v_flex9().w(INSPECTOR_W).h_full().flex_none().bg(t.panelDenseBg).border_l(1).border_color(t.hairline).child(inspectorHeader(props2, title, subtitle)).child(hairlineH(t)).child(
    v_flex9().id("inspector-body-scroll").w_full().flex_1().min_h(0).overflow_y_scrollbar().when(scrollHandle !== null, (el) => scrollHandle ? el.track_scroll(scrollHandle) : el).p(16).gap(14).children(body)
  ).when(
    footer !== void 0,
    (el) => el.child(hairlineH(t)).child(
      div10().w_full().p(12).bg(t.panelBg).child(footer ?? div10())
    )
  );
}

// src/mods/spaces-plus/ui/demo/exchange.ts
function renderExchangeInspector(props2, ex) {
  const { t, nowMs, handlers } = props2;
  const obsAgo = formatAgeAgo(ex.atMs, nowMs);
  const obsText = obsAgo !== null ? `${formatClock(ex.atMs)} (${obsAgo})` : formatClock(ex.atMs);
  const body = [
    v_flex10().gap(6).child(kvRow(t, "From", ex.fromLabel)).child(kvRow(t, "To", ex.toLabel)).child(kvRow(t, "Observed", obsText)),
    hairlineH(t),
    v_flex10().gap(6).child(sectionEyebrow(t, "Summary")).child(div11().text_size(14).text_color(t.text).child(ex.summary)),
    hairlineH(t),
    v_flex10().gap(6).child(sectionEyebrow(t, "Payload")).child(
      div11().text_size(13).text_color(ex.body ? t.textMuted : t.textDim).child(ex.body ?? "Message body not retained under current recording policy.")
    )
  ];
  const footer = h_flex12().w_full().gap(6).child(
    actionButton(t, {
      id: "ex-goto-from",
      label: "Sender",
      onClick: (cx) => handlers.onSelectPlanet(ex.fromId, cx)
    })
  ).child(
    actionButton(t, {
      id: "ex-goto-to",
      label: "Recipient",
      onClick: (cx) => handlers.onSelectPlanet(ex.toId, cx)
    })
  );
  return inspectorFrame(
    props2,
    "Observed Shuttle",
    `${ex.fromLabel} -> ${ex.toLabel}`,
    body,
    footer
  );
}

// src/mods/spaces-plus/ui/demo/workstation.ts
import { h_flex as h_flex13, v_flex as v_flex11 } from "gpui-base";
import { div as div12 } from "gpui-kit";
function renderWorkstationInspector(props2, ws) {
  const { t, index, handlers } = props2;
  const associated = [];
  for (const id of ws.bodyIds) {
    const b = index.bodyById.get(id);
    if (b !== void 0) associated.push(b);
  }
  const conflictsLabel = ws.hasConflicts === null ? "Unknown" : ws.hasConflicts ? "Yes" : "None";
  const body = [
    v_flex11().gap(6).child(kvRow(t, "Machine", ws.machineName)).child(kvRow(t, "Repository", ws.repository)).child(kvRow(t, "Path", ws.path)).child(kvRow(t, "Branch", ws.branch ?? "detached", ws.branch === null)).child(kvRow(t, "Revision", ws.revision ?? "Unknown", ws.revision === null)).child(
      kvRow(
        t,
        "Changed files",
        ws.changedFiles !== null ? String(ws.changedFiles) : "Unknown",
        ws.changedFiles === null
      )
    ).child(kvRow(t, "Conflicts", conflictsLabel, ws.hasConflicts === null)),
    hairlineH(t),
    v_flex11().gap(6).child(sectionEyebrow(t, "Active Processes (Non-Agent)", String(ws.activeProcesses.length))).children(
      ws.activeProcesses.length > 0 ? ws.activeProcesses.map(
        (proc) => div12().px(8).py(6).bg(t.cardBg).text_size(12).text_color(t.textMuted).child(proc)
      ) : [
        div12().text_size(12).text_color(t.textDim).child("No background build processes observed")
      ]
    ),
    hairlineH(t),
    v_flex11().gap(6).child(sectionEyebrow(t, "Associated Agents", String(associated.length))).children(
      associated.map(
        (p) => h_flex13().id(`ws-agent-${p.id}`).px(8).py(7).justify_between().items_center().bg(t.cardBg).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onSelectPlanet(p.id, cx);
        }).child(div12().text_size(12.5).font_medium().text_color(t.text).child(bodyLabel(p))).child(statusBadge(t, p.status, { compact: true }))
      )
    )
  ];
  return inspectorFrame(props2, ws.repository, `Workstation · ${ws.branch ?? "detached"}`, body);
}

// src/mods/spaces-plus/ui/inspector/attention.ts
import { h_flex as h_flex14, v_flex as v_flex12 } from "gpui-base";
import { div as div13 } from "gpui-kit";
var MAX_ATTENTION_ITEMS = 12;
function renderAttentionInspector(props2, items) {
  const { t, index, nowMs, expandedLists, handlers } = props2;
  const showAllAttention = expandedLists.has("attention");
  const visibleItems = showAllAttention ? items : items.slice(0, MAX_ATTENTION_ITEMS);
  const hiddenCount = items.length - visibleItems.length;
  const body = [
    div13().text_size(12.5).text_color(t.textMuted).child(
      "Distinct agents explicitly requesting input, ordered oldest first. Factory decisions are tracked separately."
    ),
    ...visibleItems.length > 0 ? visibleItems.map((item) => {
      const planet = index.bodyById.get(item.bodyId);
      const assist = props2.attentionAssistFor(planet !== void 0);
      return v_flex12().id(`needs-item-${item.id}`).p(11).gap(7).bg(t.cardBg).border_l(2).border_color(t.blocked).child(
        h_flex14().justify_between().items_center().gap(8).child(
          h_flex14().items_center().gap(6).min_w(0).child(
            div13().text_size(14).font_semibold().text_color(t.text).truncate().child(bodyLabel({ label: item.name, role: item.role }))
          ).when(
            item.blockedKind !== null,
            (badgeEl) => badgeEl.child(blockedKindBadge(t, item.blockedKind ?? "question"))
          )
        ).child(
          div13().flex_none().text_size(11.5).font_semibold().text_color(t.blocked).child(`waiting ${formatAgeLabel(item.waitingSinceMs, nowMs)}`)
        )
      ).child(
        div13().text_size(11.5).text_color(t.textDim).child(
          `${item.machineName} / ${item.systemName}${item.parentName ? ` · parent: ${item.parentName}` : ""} · ${item.address}`
        )
      ).child(
        reportedMessage(t, item.requestSummary, "No message reported", {
          size: 13.5,
          mutedTone: "muted"
        })
      ).when(
        item.lastExchange !== null,
        (el) => el.child(
          div13().text_size(12).text_color(t.textMuted).child(item.lastExchange ?? "")
        )
      ).child(
        h_flex14().gap(6).pt(2).child(
          actionButton(t, {
            id: `needs-inspect-${item.id}`,
            label: "Inspect",
            onClick: (cx) => handlers.onZoomPlanet(item.bodyId, cx)
          })
        ).child(
          actionButton(t, {
            id: `needs-assist-${item.id}`,
            icon: ICONS.assist,
            label: "Assist",
            danger: true,
            disabled: !assist.available,
            tooltip: actionTooltip(assist),
            onClick: (cx) => {
              if (planet) handlers.onAssistAgent(planet, cx);
            }
          })
        )
      );
    }) : [
      div13().py(14).text_size(13.5).text_color(t.working).child("All quiet. No agents are waiting on you right now.")
    ],
    ...hiddenCount > 0 ? [
      actionButton(t, {
        id: "needs-show-all",
        label: `+${hiddenCount} more waiting · Show all`,
        onClick: (cx) => handlers.onToggleExpandedList("attention", cx)
      })
    ] : showAllAttention && items.length > MAX_ATTENTION_ITEMS ? [
      actionButton(t, {
        id: "needs-show-less",
        label: `Show top ${MAX_ATTENTION_ITEMS} oldest`,
        onClick: (cx) => handlers.onToggleExpandedList("attention", cx)
      })
    ] : []
  ];
  return inspectorFrame(props2, `Needs You (${items.length})`, "Oldest agent requests first", body);
}

// src/mods/spaces-plus/ui/inspector/body.ts
import { h_flex as h_flex15, v_flex as v_flex13 } from "gpui-base";
import { div as div14, svg as svg4 } from "gpui-kit";
function renderBodyInspector(props2, planet) {
  const { t, snapshot, index, nowMs, handlers } = props2;
  const isZoomed = props2.isZoomed ?? false;
  const moons = index.moonsByParent.get(planet.id) ?? [];
  const parent = planet.parentId !== null ? index.bodyById.get(planet.parentId) ?? null : null;
  const ws = planet.workstationId !== null ? index.workstationById.get(planet.workstationId) ?? null : null;
  const recentExchanges = snapshot.exchanges.filter(
    (ex) => ex.fromId === planet.id || ex.toId === planet.id
  );
  const actions = props2.bodyActionsFor(planet);
  const hasRelatedWork = parent !== null || moons.length > 0 || planet.processes.length > 0 || planet.cardNumber !== null && planet.factoryId !== null || ws !== null || recentExchanges.length > 0;
  const lastActionAgo = formatAgeAgo(planet.lastActionAtMs, nowMs);
  const lastActionLabel = lastActionAgo !== null ? `Last action (${lastActionAgo}): ${planet.lastAction ?? ""}` : `Last action: ${planet.lastAction ?? ""}`;
  const body = [
    // Identity & Status (open flow, no heavy outer card box)
    v_flex13().gap(8).child(
      h_flex15().w_full().items_center().justify_between().child(
        statusBadge(t, planet.status, {
          ...planet.sinceMs !== null ? { suffix: formatAgeLabel(planet.sinceMs, nowMs, planet.sinceSource) } : {}
        })
      ).when(
        !isZoomed,
        (el) => el.child(
          h_flex15().id("insp-zoom-planet").h(26).px(9).items_center().border(1).border_color(t.hairline).text_size(12).text_color(t.text).cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong)).on_click((_e, cx) => {
            cx.stop_propagation();
            handlers.onZoomPlanet(planet.id, cx);
          }).child("Zoom")
        )
      )
    ).child(
      v_flex13().gap(6).pt(2).child(kvRow(t, "Software", planet.software ?? "Unknown", planet.software === null)).child(kvRow(t, "Model", formatModel(planet), planet.modelName === null)).child(
        kvRow(
          t,
          "Account",
          planet.account ? `${planet.account}${planet.accountInferred ? " (inferred)" : ""}` : "Unknown",
          planet.account === null
        )
      ).child(kvRow(t, "Location", formatLocation(planet))).when(planet.cwd !== null, (el) => el.child(kvRow(t, "Directory", planet.cwd ?? "")))
    ),
    hairlineH(t),
    // Now: blocked request callout first when blocked; currentTask distinct from terminal title
    v_flex13().gap(8).child(sectionEyebrow(t, "Now")).when(
      planet.status === "blocked",
      (el) => el.child(
        v_flex13().p(10).gap(6).bg(t.blockedFill).border_l(2).border_color(t.blocked).child(
          h_flex15().w_full().items_center().justify_between().gap(8).child(
            h_flex15().items_center().gap(6).child(svg4(ICONS.attention).size(15).flex_none().text_color(t.blocked)).child(
              div14().text_size(11.5).font_semibold().text_color(t.blocked).child("NEEDS YOU")
            )
          ).when(
            planet.blockedKind !== null,
            (badgeEl) => badgeEl.child(blockedKindBadge(t, planet.blockedKind ?? "question"))
          )
        ).child(
          reportedMessage(t, planet.blockedRequest, "No message reported", {
            mutedTone: "muted"
          })
        )
      )
    ).when(
      planet.status !== "blocked" || planet.currentTask !== null && planet.currentTask !== planet.blockedRequest,
      (el) => el.child(reportedMessage(t, planet.currentTask, "No status message reported"))
    ).when(planet.title !== null, (el) => el.child(kvRow(t, "Title", planet.title ?? ""))).when(
      planet.lastAction !== null,
      (el) => el.child(div14().text_size(12).text_color(t.textMuted).child(lastActionLabel))
    ),
    hairlineH(t),
    // Resources
    v_flex13().gap(8).child(sectionEyebrow(t, "Resources")).child(contextMeter(t, planet.contextUsed, planet.contextCapacity, false)).child(kvRow(t, "Token rate", planet.rateLabel ?? "Unknown", planet.rateLabel === null)).child(
      kvRow(t, "Model size", planet.modelSizeLabel ?? "Unknown", planet.modelSizeLabel === null)
    )
  ];
  const showAllMoons = props2.expandedLists.has("insp-moons");
  const showAllProcesses = props2.expandedLists.has("insp-processes");
  const selectedBodyId = props2.selection.kind === "body" ? props2.selection.bodyId : null;
  const moonsSample = showAllMoons ? { shown: moons, remainder: 0 } : sampleBodiesWithCap(moons, MAX_INSPECTOR_ROWS, selectedBodyId);
  const visibleProcesses = showAllProcesses ? planet.processes : planet.processes.slice(0, MAX_INSPECTOR_ROWS);
  const hiddenProcesses = planet.processes.length - visibleProcesses.length;
  if (hasRelatedWork) {
    body.push(
      hairlineH(t),
      v_flex13().gap(8).child(sectionEyebrow(t, "Related Work")).when(
        parent !== null,
        (el) => el.child(
          h_flex15().id("insp-parent-link").px(8).py(7).justify_between().items_center().bg(t.cardBg).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
            cx.stop_propagation();
            if (parent) handlers.onSelectPlanet(parent.id, cx);
          }).child(
            div14().text_size(12.5).text_color(t.text).truncate().child(`Parent · ${parent?.label ?? ""}`)
          ).child(div14().flex_none().text_size(12).text_color(t.textMuted).child("Inspect"))
        )
      ).children(
        moonsSample.shown.map(
          (m) => h_flex15().id(`insp-moon-${m.id}`).px(8).py(7).justify_between().items_center().bg(t.cardBg).when(m.status === "blocked", (mEl) => mEl.border_l(2).border_color(t.blocked)).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
            cx.stop_propagation();
            handlers.onSelectPlanet(m.id, cx);
          }).child(div14().text_size(12.5).font_medium().text_color(t.text).child(bodyLabel(m))).child(statusBadge(t, m.status, { compact: true }))
        )
      ).when(
        moonsSample.remainder > 0 || showAllMoons && moons.length > MAX_INSPECTOR_ROWS,
        (el) => el.child(
          actionButton(t, {
            id: "insp-moons-toggle",
            label: moonsSample.remainder > 0 ? `+${moonsSample.remainder} more · Show all ${moons.length} moons` : `Show top ${MAX_INSPECTOR_ROWS} moons`,
            onClick: (cx) => handlers.onToggleExpandedList("insp-moons", cx)
          })
        )
      ).when(
        planet.processes.length > 0,
        (el) => el.child(
          v_flex13().gap(5).pt(2).child(sectionEyebrow(t, "Processes (Non-Agent)", String(planet.processes.length))).children(
            visibleProcesses.map(
              (proc) => v_flex13().px(8).py(6).gap(2).bg(t.cardBg).child(
                h_flex15().w_full().justify_between().gap(8).child(
                  div14().text_size(12.5).font_medium().text_color(t.text).truncate().child(proc.label)
                ).child(
                  div14().flex_none().text_size(11.5).text_color(t.textDim).child(proc.address)
                )
              ).when(
                proc.cwd !== null && proc.cwd.length > 0,
                (cwdEl) => cwdEl.child(
                  div14().text_size(11.5).text_color(t.textMuted).truncate().child(proc.cwd ?? "")
                )
              )
            )
          ).when(
            hiddenProcesses > 0 || showAllProcesses && planet.processes.length > MAX_INSPECTOR_ROWS,
            (moreEl) => moreEl.child(
              actionButton(t, {
                id: "insp-processes-toggle",
                label: hiddenProcesses > 0 ? `+${hiddenProcesses} more · Show all ${planet.processes.length}` : `Show top ${MAX_INSPECTOR_ROWS} processes`,
                onClick: (cx) => handlers.onToggleExpandedList("insp-processes", cx)
              })
            )
          )
        )
      ).when(
        planet.cardNumber !== null && planet.factoryId !== null,
        (el) => el.child(
          h_flex15().id("insp-issue-link").px(8).py(7).justify_between().items_center().bg(t.cardBg).border_l(2).border_color(t.link).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
            cx.stop_propagation();
            if (planet.factoryId && planet.cardNumber !== null) {
              handlers.onJumpToIssue(planet.factoryId, planet.cardNumber, cx);
            }
          }).child(
            div14().text_size(12.5).text_color(t.link).truncate().child(
              `Factory ${formatCardNumber(planet.cardNumber)} · ${planet.cardTitle ?? ""}`
            )
          ).child(div14().flex_none().text_size(12).text_color(t.textMuted).child("Open"))
        )
      ).when(
        ws !== null,
        (el) => el.child(
          h_flex15().id("insp-ws-link").px(8).py(7).justify_between().items_center().bg(t.cardBg).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
            cx.stop_propagation();
            if (ws) handlers.onSelectWorkstation(ws.id, cx);
          }).child(
            div14().text_size(12.5).text_color(t.textMuted).truncate().child(`Worktree · ${ws?.branch ?? ws?.path ?? ""}`)
          ).child(div14().flex_none().text_size(12).text_color(t.textMuted).child("Details"))
        )
      ).children(
        recentExchanges.slice(0, 2).map((ex) => {
          const exAgo = formatAgeAgo(ex.atMs, nowMs);
          return v_flex13().id(`insp-ex-${ex.id}`).px(8).py(7).gap(3).bg(t.cardBg).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
            cx.stop_propagation();
            handlers.onSelectExchange(ex.id, cx);
          }).child(
            div14().text_size(11.5).text_color(t.textDim).child(`${ex.fromLabel} -> ${ex.toLabel}${exAgo !== null ? ` · ${exAgo}` : ""}`)
          ).child(div14().text_size(12.5).text_color(t.textMuted).truncate().child(ex.summary));
        })
      )
    );
  }
  if (planet.history.length > 0) {
    body.push(
      hairlineH(t),
      v_flex13().gap(8).child(sectionEyebrow(t, "History", String(planet.history.length))).children(
        planet.history.map(
          (h) => v_flex13().gap(2).py(3).child(
            h_flex15().justify_between().text_size(11).child(div14().text_color(t.textDim).child(h.source)).child(div14().text_color(t.textDim).child(formatClock(h.atMs)))
          ).child(div14().text_size(12.5).text_color(t.textMuted).child(h.summary))
        )
      )
    );
  }
  const footer = h_flex15().w_full().gap(6).child(
    actionButton(t, {
      id: "act-peek",
      icon: ICONS.peek,
      label: "Peek",
      disabled: !actions.peek.available,
      tooltip: actionTooltip(actions.peek),
      onClick: (cx) => handlers.onPeekAgent(planet, cx)
    })
  ).child(
    actionButton(t, {
      id: "act-assist",
      icon: ICONS.assist,
      label: "Assist",
      danger: planet.status === "blocked",
      disabled: !actions.assist.available,
      tooltip: actionTooltip(actions.assist),
      onClick: (cx) => handlers.onAssistAgent(planet, cx)
    })
  ).child(
    actionButton(t, {
      id: "act-focus",
      icon: ICONS.focus,
      label: "Focus",
      disabled: !actions.focus.available,
      tooltip: actionTooltip(actions.focus),
      onClick: (cx) => handlers.onFocusAgent(planet, cx)
    })
  ).child(
    actionButton(t, {
      id: "act-pin",
      icon: ICONS.pin,
      label: actions.pin.label,
      active: actions.pin.active,
      disabled: !actions.pin.availability.available,
      tooltip: actionTooltip(actions.pin.availability),
      onClick: (cx) => handlers.onTogglePinAgent(planet, cx)
    })
  );
  return inspectorFrame(
    props2,
    bodyLabel(planet),
    `${formatRoleHeading(planet.role)} · ${planet.address}`,
    body,
    footer
  );
}

// src/mods/spaces-plus/ui/inspector/card.ts
import { h_flex as h_flex16, v_flex as v_flex14 } from "gpui-base";
import { div as div15, svg as svg5 } from "gpui-kit";
function renderCardInspector(props2, factory, factoryIndex, card, fromStation) {
  const { t, nowMs, handlers } = props2;
  const meta = ISSUE_GLYPH_META[card.kind];
  const station = card.stationId !== null ? factoryIndex.stationById.get(card.stationId) ?? null : null;
  const parentCard = card.parentNumber !== null ? factoryIndex.cardByNumber.get(card.parentNumber) ?? null : null;
  const familyTargetNumber = card.isParent ? card.number : card.parentNumber;
  const stationLabel = station ? `${station.code} · ${station.label}` : "Unclassified";
  const kindValue = card.kindSource !== null ? `${meta.glyph} ${meta.label} (${KIND_SOURCE_LABEL[card.kindSource]})` : `${meta.glyph} ${meta.label}`;
  const placedAgo = formatAgeAgo(card.placedAtMs, nowMs);
  const body = [];
  if (fromStation !== null) {
    body.push(
      h_flex16().id("issue-back-lane").px(8).py(6).gap(6).items_center().bg(t.cardBg).text_size(12).text_color(t.textMuted).cursor_pointer().hover((s) => s.bg(t.hoverBg).text_color(t.text)).on_click((_e, cx) => {
        cx.stop_propagation();
        handlers.onBackToStation(factory.id, fromStation.id, card.id, cx);
      }).child(svg5(ICONS.back).size(15).flex_none().text_color(t.textMuted)).child(`Back to ${fromStation.label} station`)
    );
  }
  if (card.discrepancy !== null) {
    body.push(
      v_flex14().p(10).gap(4).bg(t.discrepancyFill).border_l(2).border_color(t.discrepancy).child(
        div15().text_size(11).font_semibold().text_color(t.discrepancy).child("◆ BOARD DISCREPANCY")
      ).child(div15().text_size(12.5).text_color(t.text).child(card.discrepancy))
    );
  }
  body.push(
    v_flex14().gap(7).child(div15().text_size(15).font_semibold().text_color(t.text).child(card.title)).child(kvRow(t, "Station", stationLabel, card.stationId === null)).child(kvRow(t, "Tracker state", TRACKER_STATE_LABEL[card.trackerState])).child(kvRow(t, "Kind", kindValue, card.kind === "unknown")).child(kvRow(t, "Placed", placedAgo ?? "Unknown", placedAgo === null)).child(kvRow(t, "Seat", card.seatLabel ?? "unassigned", card.seatLabel === null)).child(kvRow(t, "Worktree", card.worktreePath ?? "none", card.worktreePath === null)).child(
      kvRow(
        t,
        "Pull request",
        card.prNumber !== null ? `#${card.prNumber}` : "none",
        card.prNumber === null
      )
    )
  );
  if (parentCard) {
    body.push(
      hairlineH(t),
      h_flex16().id("issue-parent-btn").px(8).py(8).justify_between().items_center().bg(t.cardBg).border_l(2).border_color(t.familyHighlight).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
        cx.stop_propagation();
        handlers.onSelectIssue(factory.id, parentCard.id, null, cx);
      }).child(
        div15().text_size(12.5).text_color(t.familyHighlight).truncate().child(`Parent ${formatCardNumber(parentCard.number)} · ${parentCard.title}`)
      ).child(div15().flex_none().text_size(12).text_color(t.textMuted).child("Open"))
    );
  }
  if (card.childNumbers.length > 0) {
    body.push(
      hairlineH(t),
      v_flex14().gap(5).child(sectionEyebrow(t, "Child Cards", `${card.childNumbers.length} linked`)).child(
        div15().text_size(12.5).text_color(t.textMuted).child(card.childNumbers.map((n) => `#${n}`).join(", "))
      )
    );
  }
  if (card.latestEvidence) {
    body.push(
      hairlineH(t),
      v_flex14().gap(5).child(sectionEyebrow(t, "Latest Evidence")).child(div15().text_size(13).text_color(t.textMuted).child(card.latestEvidence))
    );
  }
  const ghAction = props2.externalUrlActionFor(card.url);
  const footer = h_flex16().w_full().gap(6).child(
    actionButton(t, {
      id: "iss-show-family",
      label: "Show family",
      active: familyTargetNumber !== null && props2.familyEpicNumber === familyTargetNumber,
      disabled: familyTargetNumber === null,
      tooltip: familyTargetNumber === null ? "Card has no parent or child family on this board" : `Highlight parent #${familyTargetNumber} and its children across stations`,
      onClick: (cx) => {
        if (familyTargetNumber !== null) handlers.onShowFamily(familyTargetNumber, cx);
      }
    })
  ).child(
    actionButton(t, {
      id: "iss-locate-agent",
      label: "Locate agent",
      disabled: card.bodyId === null,
      tooltip: card.bodyId === null ? "No live agent assigned to this card" : "Visit agent planet",
      onClick: (cx) => {
        if (card.bodyId) handlers.onZoomPlanet(card.bodyId, cx);
      }
    })
  ).child(
    actionButton(t, {
      id: "iss-open-gh",
      label: "GitHub",
      disabled: !ghAction.available,
      tooltip: actionTooltip(ghAction),
      onClick: (cx) => {
        if (card.url) handlers.onOpenExternalUrl(card.url, cx);
      }
    })
  );
  return inspectorFrame(
    props2,
    formatCardNumber(card.number),
    `${factory.repository} · ${station?.label ?? "Unclassified"}`,
    body,
    footer
  );
}

// src/mods/spaces-plus/ui/inspector/event.ts
import { v_flex as v_flex15 } from "gpui-base";
import { div as div16 } from "gpui-kit";
function renderEventInspector(props2, ev) {
  const { t, nowMs, handlers } = props2;
  const evAgo = formatAgeAgo(ev.atMs, nowMs);
  const obsText = evAgo !== null ? `${formatClock(ev.atMs)} (${evAgo})` : formatClock(ev.atMs);
  const body = [
    v_flex15().gap(6).child(kvRow(t, "Type", EVENT_KIND_META[ev.kind].label)).child(kvRow(t, "Observed", obsText)),
    hairlineH(t),
    div16().text_size(14).text_color(t.text).child(ev.detail)
  ];
  const footer = ev.bodyId !== null ? actionButton(t, {
    id: "ev-goto-agent",
    label: "Inspect agent",
    onClick: (cx) => {
      if (ev.bodyId) handlers.onSelectPlanet(ev.bodyId, cx);
    }
  }) : void 0;
  return inspectorFrame(props2, ev.title, `Timeline Event · ${formatClock(ev.atMs)}`, body, footer);
}

// src/mods/spaces-plus/ui/inspector/machine.ts
import { h_flex as h_flex17, v_flex as v_flex16 } from "gpui-base";
import { div as div17 } from "gpui-kit";
function renderMachineInspector(props2, machine) {
  const { t, index, nowMs, handlers } = props2;
  const systems = index.systemsByMachine.get(machine.id) ?? [];
  const connLabel = formatConnection(machine.connection, machine.lastSeenMs, nowMs);
  const connMuted = machine.connection !== "connected";
  const showAllSystems = props2.expandedLists.has("insp-machine-systems");
  const selectedSystemId = props2.selection.kind === "system" ? props2.selection.systemId : null;
  const systemsSample = showAllSystems ? { shown: systems, remainder: 0 } : sampleWithPriority(systems, MAX_INSPECTOR_ROWS, (sys) => sys.attentionCount > 0, {
    isSelected: (sys) => selectedSystemId !== null && sys.id === selectedSystemId
  });
  const body = [
    v_flex16().gap(6).child(kvRow(t, "Connection", connLabel, connMuted)).child(kvRow(t, "Working agents", String(machine.workingCount))).child(kvRow(t, "Needs you", String(machine.attentionCount))).child(kvRow(t, "GPU", machine.gpuUtilization ?? "Unknown", machine.gpuUtilization === null)),
    hairlineH(t),
    v_flex16().gap(6).child(sectionEyebrow(t, "Systems on Machine", String(systems.length))).children(
      systemsSample.shown.map(
        (sys) => h_flex17().id(`insp-m-sys-${sys.id}`).px(8).py(8).justify_between().items_center().bg(t.cardBg).when(sys.attentionCount > 0, (el) => el.border_l(2).border_color(t.blocked)).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onZoomSystem(sys.id, cx);
        }).child(
          v_flex16().min_w(0).gap(2).child(
            div17().text_size(13).font_semibold().text_color(t.text).truncate().child(sys.name)
          ).child(
            div17().text_size(11.5).text_color(t.textDim).truncate().child(sys.recentActivity ?? "Quiet")
          )
        ).child(div17().flex_none().text_size(12).text_color(t.textMuted).child("Open"))
      )
    ).when(
      systemsSample.remainder > 0 || showAllSystems && systems.length > MAX_INSPECTOR_ROWS,
      (el) => el.child(
        actionButton(t, {
          id: "insp-systems-toggle",
          label: systemsSample.remainder > 0 ? `+${systemsSample.remainder} more · Show all ${systems.length} systems` : `Show top ${MAX_INSPECTOR_ROWS} systems`,
          onClick: (cx) => handlers.onToggleExpandedList("insp-machine-systems", cx)
        })
      )
    )
  ];
  const footer = actionButton(t, {
    id: "insp-zoom-machine",
    label: "View machine",
    onClick: (cx) => handlers.onZoomMachine(machine.id, cx)
  });
  return inspectorFrame(
    props2,
    machine.displayName,
    `Machine · ${systems.length} ${systems.length === 1 ? "system" : "systems"}`,
    body,
    footer
  );
}

// src/mods/spaces-plus/ui/inspector/station.ts
import { h_flex as h_flex18, Input, Scrollbar as Scrollbar3, v_flex as v_flex17, v_virtual_list as v_virtual_list3 } from "gpui-base";
import { div as div18 } from "gpui-kit";
var LANE_ROW_COMPACT_H = 48;
var LANE_ROW_DETAIL_H = 66;
function renderStationInspector(props2, factory, factoryIndex, station, allLaneCards, isUnclassified) {
  const { t, laneFilter, laneSearchInput, familyEpicNumber, nowMs, handlers } = props2;
  const filtered = filterLane(allLaneCards, laneFilter, factoryIndex.cardSearchText);
  const family = familyEpicNumber !== null ? computeFamily(factory, familyEpicNumber) : null;
  const familyIdSet = family !== null ? /* @__PURE__ */ new Set([
    ...family.parentIssueId !== null ? [family.parentIssueId] : [],
    ...family.childIssueIds
  ]) : null;
  const presenceNote = station ? formatPresenceNote(station.presence) : null;
  const summaryParts = [];
  if (station) {
    if (presenceNote !== null) {
      summaryParts.push(
        v_flex17().p(8).gap(3).bg(station.presence === "board-only" ? t.discrepancyFill : t.cardBg).border_l(2).border_color(station.presence === "board-only" ? t.discrepancy : t.borderStrong).child(
          div18().text_size(11).font_semibold().text_color(station.presence === "board-only" ? t.discrepancy : t.textMuted).child(presenceNote.title)
        ).child(div18().text_size(12).text_color(t.text).child(presenceNote.detail))
      );
    }
    const flowKnown = station.metrics.arrivals !== null && station.metrics.departures !== null;
    summaryParts.push(
      v_flex17().gap(4).child(
        kvRow(
          t,
          "Flow (arr / exit)",
          flowKnown ? `${station.metrics.arrivals} / ${station.metrics.departures}` : "Unknown",
          !flowKnown
        )
      ).child(
        kvRow(
          t,
          "Retries",
          station.metrics.retries !== null ? String(station.metrics.retries) : "Unknown",
          station.metrics.retries === null
        )
      ).child(
        kvRow(
          t,
          "Wait share",
          station.metrics.waitingShare ?? "Unknown",
          station.metrics.waitingShare === null
        )
      )
    );
    if (station.exits.length > 0) {
      summaryParts.push(
        hairlineH(t),
        v_flex17().gap(4).child(sectionEyebrow(t, `Legal exits (${station.exits.length})`)).children(
          station.exits.map((ex, idx) => {
            const target = resolveStationExitTarget(ex, factoryIndex.stationById);
            if (target.kind === "station") {
              return h_flex18().id(`exit-link-${station.id}-${idx}`).py(2).px(4).justify_between().gap(8).text_size(11.5).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
                cx.stop_propagation();
                handlers.onSelectStation(factory.id, target.station.id, cx);
              }).child(div18().flex_none().text_color(t.link).child(`-> ${ex.label}`)).child(
                div18().min_w(0).text_color(t.textDim).truncate().tooltip(ex.condition).child(ex.condition)
              );
            }
            if (target.kind === "unavailable") {
              return h_flex18().py(2).px(4).justify_between().gap(8).text_size(11.5).child(
                h_flex18().flex_none().items_center().gap(5).child(div18().text_color(t.textDim).child(`-> ${ex.label}`)).child(div18().text_size(10).text_color(t.textDim).child("(Unavailable)"))
              ).child(
                div18().min_w(0).text_color(t.textDim).truncate().tooltip(ex.condition).child(ex.condition)
              );
            }
            return h_flex18().py(2).px(4).justify_between().gap(8).text_size(11.5).child(div18().flex_none().text_color(t.textMuted).child(`-> ${ex.label}`)).child(
              div18().min_w(0).text_color(t.textDim).truncate().tooltip(ex.condition).child(ex.condition)
            );
          })
        )
      );
    }
  }
  const fromStationId = station?.id ?? null;
  const emptyLaneText = station?.presence === "blueprint-only" ? "Unavailable on this board." : "No cards match the filter.";
  const rowHeights = filtered.map(
    (card) => card.waitReason !== null || card.discrepancy !== null ? LANE_ROW_DETAIL_H : LANE_ROW_COMPACT_H
  );
  let totalLaneHeight = 0;
  for (const h of rowHeights) totalLaneHeight += h;
  const { summaryCap, listHeight: laneListHeight } = computeStationQueueHeight({
    canvasHeight: props2.canvasHeight,
    hasStation: station !== null,
    hasPresenceNote: presenceNote !== null,
    exitCount: station?.exits.length ?? 0,
    totalContentHeight: totalLaneHeight
  });
  const laneScrollHandle = props2.laneScrollHandle ?? null;
  const subtitle = station?.presence === "blueprint-only" ? `${factory.name} · Unavailable on board` : `${factory.name} · ${allLaneCards.length} recorded cards`;
  return v_flex17().w(INSPECTOR_W).h_full().flex_none().bg(t.panelDenseBg).border_l(1).border_color(t.hairline).child(
    inspectorHeader(
      props2,
      isUnclassified ? "Station: Unclassified" : `${station?.code ?? ""} · ${station?.label ?? ""}`,
      subtitle
    )
  ).child(hairlineH(t)).when(
    summaryParts.length > 0 && summaryCap > 0,
    (el) => el.child(
      v_flex17().id("station-summary-scroll").w_full().flex_none().h(summaryCap).overflow_y_scrollbar().px(16).py(10).gap(8).children(summaryParts)
    ).child(hairlineH(t))
  ).child(
    v_flex17().w_full().h(76).flex_none().justify_center().px(16).gap(6).child(
      sectionEyebrow(t, "Station Queue", `${filtered.length} of ${allLaneCards.length} shown`)
    ).child(
      div18().w_full().px(9).py(6).bg(t.cardBg).border(1).border_color(t.borderStrong).text_size(12.5).text_color(t.text).child(Input.new(laneSearchInput))
    )
  ).child(hairlineH(t)).child(
    v_flex17().w_full().flex_1().min_h(0).px(16).py(8).child(
      filtered.length > 0 && laneListHeight > 0 ? v_flex17().relative().w_full().h(laneListHeight).child(
        v_virtual_list3(
          "station-lane-rows",
          filtered.length,
          rowHeights,
          (idx) => filtered[idx]?.id ?? String(idx),
          (range) => filtered.slice(range.start, range.end).map(
            (card, offset) => renderLaneRow(
              t,
              card,
              rowHeights[range.start + offset] ?? LANE_ROW_COMPACT_H,
              familyIdSet,
              nowMs
            )
          )
        ).size_full().when(
          laneScrollHandle !== null,
          (el) => laneScrollHandle ? el.track_scroll(laneScrollHandle) : el
        ).on_item_click((cardId, cx) => {
          cx.stop_propagation();
          handlers.onSelectIssue(factory.id, cardId, fromStationId, cx);
        })
      ).child(Scrollbar3.vertical("station-lane-rows").absolute().inset_0()) : div18().text_size(12.5).text_color(t.textDim).child(emptyLaneText)
    )
  );
}
function renderLaneRow(t, card, rowHeight, familyIdSet, nowMs) {
  const meta = ISSUE_GLYPH_META[card.kind];
  const inFamily = familyIdSet?.has(card.id) ?? false;
  const dimmed = familyIdSet !== null && !inFamily;
  const hasDiscrepancy = card.discrepancy !== null;
  return v_flex17().w_full().h(rowHeight).flex_none().pb(6).child(
    v_flex17().w_full().flex_1().justify_center().px(9).gap(3).bg(inFamily ? t.familyFill : t.cardBg).when(inFamily, (el) => el.border_l(2).border_color(t.familyHighlight)).when(!inFamily && hasDiscrepancy, (el) => el.border_l(2).border_color(t.discrepancy)).when(
      !(inFamily || hasDiscrepancy) && card.urgent,
      (el) => el.border_l(2).border_color(t.urgent)
    ).when(dimmed, (el) => el.opacity(0.42)).cursor_pointer().hover((s) => s.bg(t.hoverBg)).child(
      h_flex18().w_full().items_center().justify_between().gap(6).child(
        h_flex18().items_center().gap(6).min_w(0).child(div18().text_size(12).text_color(meta.color(t)).child(meta.glyph)).child(
          div18().flex_none().text_size(12).font_semibold().text_color(t.textMuted).child(formatCardNumber(card.number))
        ).child(div18().text_size(13).text_color(t.text).truncate().child(card.title))
      ).when(
        card.placedAtMs !== null,
        (w) => w.child(
          div18().flex_none().text_size(11).text_color(t.textDim).child(`Placed ${formatAgeLabel(card.placedAtMs, nowMs)}`)
        )
      )
    ).when(
      card.waitReason !== null || hasDiscrepancy,
      (w) => w.child(
        div18().text_size(11.5).text_color(hasDiscrepancy ? t.discrepancy : t.textDim).truncate().child(card.waitReason ?? "◆ Board discrepancy")
      )
    )
  );
}

// src/mods/spaces-plus/ui/inspector/system.ts
import { h_flex as h_flex19, v_flex as v_flex18 } from "gpui-base";
import { div as div19 } from "gpui-kit";
function renderSystemInspector(props2, sys) {
  const { t, index, handlers } = props2;
  const peers = index.peersBySystem.get(sys.id) ?? [];
  const showAllSystemPeers = props2.expandedLists.has("insp-system-peers");
  const selectedBodyId = props2.selection.kind === "body" ? props2.selection.bodyId : null;
  const peersSample = showAllSystemPeers ? { shown: peers, remainder: 0 } : sampleBodiesWithCap(peers, MAX_INSPECTOR_ROWS, selectedBodyId);
  const body = [
    v_flex18().gap(6).child(kvRow(t, "Machine", sys.machineName)).child(kvRow(t, "Folder", sys.folder ?? "Unknown", sys.folder === null)).child(kvRow(t, "Branch", sys.branch ?? "none", sys.branch === null)).child(kvRow(t, "Moons", String(sys.moonCount))),
    hairlineH(t),
    v_flex18().gap(6).child(sectionEyebrow(t, "Planets", String(peers.length))).children(
      peersSample.shown.map(
        (p) => h_flex19().id(`insp-s-peer-${p.id}`).px(8).py(8).justify_between().items_center().bg(t.cardBg).when(p.status === "blocked", (el) => el.border_l(2).border_color(t.blocked)).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onSelectPlanet(p.id, cx);
        }).child(
          v_flex18().min_w(0).gap(2).child(
            div19().text_size(13).font_semibold().text_color(t.text).truncate().child(p.label)
          ).child(div19().text_size(11.5).text_color(t.textDim).truncate().child(p.address))
        ).child(statusBadge(t, p.status, { compact: true }))
      )
    ).when(
      peersSample.remainder > 0 || showAllSystemPeers && peers.length > MAX_INSPECTOR_ROWS,
      (el) => el.child(
        actionButton(t, {
          id: "insp-peers-toggle",
          label: peersSample.remainder > 0 ? `+${peersSample.remainder} more · Show all ${peers.length} planets` : `Show top ${MAX_INSPECTOR_ROWS} planets`,
          onClick: (cx) => handlers.onToggleExpandedList("insp-system-peers", cx)
        })
      )
    )
  ];
  const footer = actionButton(t, {
    id: "insp-zoom-sys",
    label: "Open system",
    onClick: (cx) => handlers.onZoomSystem(sys.id, cx)
  });
  return inspectorFrame(props2, sys.name, `System · ${sys.machineName}`, body, footer);
}

// src/mods/spaces-plus/ui/inspector/index.ts
function renderInspector(props2) {
  const { t, selection, snapshot, index } = props2;
  const resolved = resolveSelection(selection, snapshot, index);
  switch (resolved.kind) {
    case "none":
      return null;
    case "gone":
      return inspectorFrame(props2, `${resolved.what} unavailable`, "No longer present", [
        div20().text_size(13.5).text_color(t.textMuted).child(
          `This ${resolved.what.toLowerCase()} is no longer present in the current snapshot.`
        )
      ]);
    case "machine":
      return renderMachineInspector(props2, resolved.machine);
    case "system":
      return renderSystemInspector(props2, resolved.system);
    case "body":
      return renderBodyInspector(props2, resolved.body);
    case "exchange":
      return renderExchangeInspector(props2, resolved.exchange);
    case "workstation":
      return renderWorkstationInspector(props2, resolved.workstation);
    case "station":
      return renderStationInspector(
        props2,
        resolved.factory,
        resolved.factoryIndex,
        resolved.station,
        resolved.cards,
        resolved.unclassified
      );
    case "unclassified":
      return renderStationInspector(
        props2,
        resolved.factory,
        resolved.factoryIndex,
        null,
        resolved.cards,
        true
      );
    case "card":
      return renderCardInspector(
        props2,
        resolved.factory,
        resolved.factoryIndex,
        resolved.card,
        resolved.fromStation
      );
    case "attention":
      return renderAttentionInspector(props2, resolved.items);
    case "event":
      return renderEventInspector(props2, resolved.event);
  }
}

// src/mods/spaces-plus/ui/shell.ts
import { h_flex as h_flex20, v_flex as v_flex19 } from "gpui-base";
import { div as div21, svg as svg6 } from "gpui-kit";
var NAV_ITEMS = [
  {
    id: "universe",
    icon: ICONS.universe,
    label: "Universe",
    tip: "Machines, systems, planets, and moons (1)"
  },
  {
    id: "factories",
    icon: ICONS.factory,
    label: "Factories",
    tip: "Burndown production lines and work orders (2)"
  },
  {
    id: "agents",
    icon: ICONS.agents,
    label: "Agents",
    tip: "Priority table across all machines (3)"
  },
  {
    id: "events",
    icon: ICONS.replay,
    label: "Events",
    tip: "What changed while you were away (4)"
  }
];
function scanIconPath(scanId) {
  if (scanId === "activity") return ICONS.activity;
  if (scanId === "attention") return ICONS.attention;
  return null;
}
function renderTopBar(props2) {
  const {
    t,
    snapshot,
    index,
    tab,
    scale,
    scan,
    machineId,
    systemId,
    planetId,
    canGoBack,
    handlers
  } = props2;
  const machine = machineId !== null ? index.machineById.get(machineId) ?? null : null;
  const sys = systemId !== null ? index.systemById.get(systemId) ?? null : null;
  const planet = planetId !== null ? index.bodyById.get(planetId) ?? null : null;
  const needsCount = snapshot.attentionQueue.length;
  const decisionCount = snapshot.factories.reduce((sum, f) => sum + f.decisionCount, 0);
  const visibleScans = SCAN_MODES.filter((s) => props2.modePresentation.allowedScanIds.has(s.id));
  const activeScan = visibleScans.find((s) => s.id === scan) ?? visibleScans[0];
  const cycleScans = props2.modePresentation.cycleScansOnNarrow && props2.narrowWindow;
  const nextScan = visibleScans[(visibleScans.findIndex((s) => s.id === scan) + 1) % visibleScans.length];
  const viewTitle = viewTitleFor(tab, scale);
  return h_flex20().w_full().h(TOP_BAR_H).flex_none().px(14).gap(12).items_center().justify_between().bg(t.panelDenseBg).border_b(1).border_color(t.hairline).child(
    h_flex20().items_center().gap(10).min_w(0).overflow_hidden().child(
      h_flex20().id("top-back").h(28).px(8).gap(5).items_center().border(1).border_color(t.hairline).text_size(12).text_color(canGoBack ? t.text : t.textDim).when(
        canGoBack,
        (el) => el.cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong)).on_click((_e, cx) => handlers.onBack(cx))
      ).when(!canGoBack, (el) => el.opacity(0.4)).child(
        svg6(ICONS.back).size(15).flex_none().text_color(canGoBack ? t.text : t.textDim)
      ).tooltip("Back").when(!props2.narrowWindow, (el) => el.child("Back"))
    ).child(div21().text_size(13).font_semibold().text_color(t.text).child(viewTitle)).when(
      tab === "universe" && !props2.narrowWindow,
      (el) => el.child(
        h_flex20().items_center().gap(6).text_size(12).text_color(t.textMuted).child(
          div21().id("crumb-universe").cursor_pointer().hover((s) => s.text_color(t.text)).on_click((_e, cx) => handlers.onCrumbUniverse(cx)).child("All")
        ).when(
          machine !== null && scale !== "all",
          (mEl) => mEl.child(div21().text_color(t.textDim).child("/")).child(
            div21().id("crumb-machine").cursor_pointer().hover((s) => s.text_color(t.text)).on_click((_e, cx) => {
              if (machine) handlers.onCrumbMachine(machine.id, cx);
            }).child(machine?.displayName ?? "")
          )
        ).when(
          sys !== null && (scale === "system" || scale === "planet"),
          (sEl) => sEl.child(div21().text_color(t.textDim).child("/")).child(
            div21().id("crumb-system").cursor_pointer().hover((s) => s.text_color(t.text)).on_click((_e, cx) => {
              if (sys) handlers.onCrumbSystem(sys.id, cx);
            }).child(sys?.name ?? "")
          )
        ).when(
          planet !== null && scale === "planet",
          (pEl) => pEl.child(div21().text_color(t.textDim).child("/")).child(
            div21().text_color(t.text).font_medium().child(planet ? bodyLabel(planet) : "")
          )
        )
      )
    )
  ).when(
    tab === "universe",
    (el) => el.child(
      h_flex20().items_center().gap(4).tooltip(activeScan?.legend ?? "").children(
        visibleScans.filter((s) => !cycleScans || s.id === activeScan?.id).map(
          (s) => toggleChip(t, {
            id: `scan-${s.id}`,
            label: cycleScans ? `${s.label} ›` : s.label,
            active: scan === s.id,
            icon: scanIconPath(s.id),
            compact: true,
            tooltip: cycleScans ? `Next scan · ${nextScan?.label ?? ""}` : s.legend,
            onClick: (cx) => handlers.onSelectScan(cycleScans && nextScan ? nextScan.id : s.id, cx)
          })
        )
      )
    )
  ).child(
    h_flex20().items_center().gap(8).flex_none().child(
      h_flex20().id("top-needs-you").w(props2.narrowWindow ? 59 : 122).h(28).px(8).gap(6).items_center().justify_center().bg(needsCount > 0 ? t.blockedFill : t.panelBg).border(1).border_color(needsCount > 0 ? t.blocked : t.hairline).text_size(12).font_semibold().text_color(needsCount > 0 ? t.blocked : t.textMuted).cursor_pointer().tooltip("Distinct agents waiting on your input (oldest first)").hover(
        (s) => s.bg(needsCount > 0 ? t.blockedFill : t.hoverBg).border_color(t.blocked)
      ).on_click((_e, cx) => handlers.onOpenNeedsYou(cx)).child(
        svg6(ICONS.attention).size(15).flex_none().text_color(needsCount > 0 ? t.blocked : t.textMuted)
      ).child(props2.narrowWindow ? String(needsCount) : `Needs you ${needsCount}`)
    ).when(
      snapshot.factories.length > 0,
      (el) => el.child(
        h_flex20().id("top-factory-decisions").w(props2.narrowWindow ? 62 : 118).h(28).px(8).gap(5).items_center().justify_center().bg(decisionCount > 0 ? t.decisionFill : t.panelBg).border(1).border_color(decisionCount > 0 ? t.decision : t.hairline).text_size(11.5).text_color(decisionCount > 0 ? t.decision : t.textDim).cursor_pointer().tooltip("Factory cards awaiting decision (kept separate from live agent alerts)").hover((s) => s.bg(t.hoverBg).border_color(t.decision)).on_click((_e, cx) => handlers.onOpenFactoryDecisions(cx)).child(
          svg6(ICONS.factory).size(14).flex_none().text_color(decisionCount > 0 ? t.decision : t.textDim)
        ).child(props2.narrowWindow ? String(decisionCount) : `Decisions ${decisionCount}`)
      )
    ).child(
      h_flex20().id("top-demo-toggle").w(66).h(28).items_center().justify_center().bg(props2.modePresentation.modeToggleActive ? t.cyanFill : t.panelBg).border(1).border_color(props2.modePresentation.modeToggleActive ? t.cyan : t.hairline).text_size(11.5).font_semibold().text_color(props2.modePresentation.modeToggleActive ? t.cyan : t.textMuted).cursor_pointer().tooltip("Switch between live Herdr data and private-free synthetic demo").hover(
        (s) => props2.modePresentation.modeToggleActive ? s.bg(t.cyanFill) : s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text)
      ).on_click((_e, cx) => handlers.onToggleDemo(cx)).child(props2.modePresentation.modeBadgeLabel)
    ).when(
      props2.isOverlay,
      (el) => el.child(
        h_flex20().id("top-close-overlay").w(28).h(28).items_center().justify_center().border(1).border_color(t.hairline).cursor_pointer().tooltip("Close Spaces Plus overlay (Esc)").hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong)).on_click((_e, cx) => handlers.onCloseOverlay(cx)).child(svg6(ICONS.close).size(15).flex_none().text_color(t.textMuted))
      )
    )
  );
}
function renderLeftRail(props2) {
  const {
    t,
    snapshot,
    index,
    tab,
    scale,
    planetId,
    factoryId,
    narrowWindow,
    inspectorOpen,
    nowMs,
    handlers
  } = props2;
  const connectedMachines = snapshot.machines.filter((m) => m.connection === "connected");
  const unknownMachines = snapshot.machines.filter((m) => m.connection === "unknown");
  const loadingMachines = snapshot.machines.filter((m) => m.connection === "loading");
  const liveMachines = snapshot.machines.filter((m) => m.connection !== "offline");
  const workingTotal = liveMachines.reduce((sum, m) => sum + m.workingCount, 0);
  const attentionTotal = snapshot.attentionQueue.length;
  const currentFactory = activeFactory(snapshot, index, factoryId);
  const machineCountLabel = unknownMachines.length > 0 ? `online · ${unknownMachines.length} unknown` : loadingMachines.length > 0 ? `online · ${loadingMachines.length} loading` : "online machines";
  const here = snapshot.systems.find((s) => s.active);
  const showLowerCards = !(narrowWindow && inspectorOpen);
  return v_flex19().w(narrowWindow ? RAIL_NARROW_W : RAIL_W).flex_none().p(12).gap(0).child(
    v_flex19().w_full().bg(t.panelDenseBg).border(1).border_color(t.hairline).p(12).gap(12).child(
      h_flex20().w_full().gap(4).children(
        NAV_ITEMS.map((item) => {
          const active = tab === item.id;
          return v_flex19().id(`nav-${item.id}`).flex_1().py(7).items_center().gap(4).when(active, (el) => el.bg(t.cyanFill).border_b(1).border_color(t.cyan)).when(!active, (el) => el.border(1).border_color(t.transparent)).cursor_pointer().tooltip(item.tip).hover((s) => active ? s.bg(t.cyanFill) : s.bg(t.hoverBg)).on_click((_e, cx) => handlers.onSelectTab(item.id, cx)).child(
            svg6(item.icon).size(21).flex_none().text_color(active ? t.cyan : t.textMuted)
          ).child(
            div21().text_size(10).font_medium().text_color(active ? t.cyan : t.textDim).child(narrowWindow ? "" : item.label)
          );
        })
      )
    ).child(hairlineH(t)).child(
      v_flex19().gap(6).child(
        metricPill(
          t,
          "◎",
          String(connectedMachines.length),
          machineCountLabel,
          connectedMachines.length > 0 ? t.text : t.textMuted
        )
      ).child(metricPill(t, "◈", String(workingTotal), "working agents", t.working)).child(
        metricPill(
          t,
          "!",
          String(attentionTotal),
          attentionTotal === 1 ? "needs you" : "need you",
          attentionTotal > 0 ? t.blocked : t.textDim
        )
      )
    )
  ).when(
    tab === "universe" && scale === "all" && Boolean(here),
    (el) => el.child(
      v_flex19().id("current-system").p(12).gap(5).bg(t.panelBg).border(1).border_color(t.hairline).cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.cyan)).on_click((_, cx) => {
        if (here) handlers.onCrumbSystem(here.id, cx);
      }).child(sectionEyebrow(t, "Current system")).child(
        div21().text_size(14).text_color(t.text).truncate().child(here?.name ?? "")
      ).child(div21().text_size(12).text_color(t.link).child("Open system  →"))
    )
  ).when(
    showLowerCards && tab === "universe",
    (el) => el.child(renderUniverseRailCard(t, index, scale, planetId, handlers))
  ).when(
    showLowerCards && tab === "factories" && currentFactory !== null,
    (el) => el.child(
      renderFactoryRailCard(t, snapshot.factories, currentFactory, nowMs, handlers)
    )
  );
}
function renderUniverseRailCard(t, index, scale, planetId, handlers) {
  const activePlanet = planetId !== null ? index.bodyById.get(planetId) ?? null : null;
  if (scale === "planet" && activePlanet) {
    return v_flex19().w_full().bg(t.panelBg).border(1).border_color(t.hairline).p(12).gap(10).child(sectionEyebrow(t, formatRoleHeading(activePlanet.role))).child(
      v_flex19().gap(3).child(
        div21().text_size(14).font_semibold().text_color(t.text).truncate().child(bodyLabel(activePlanet))
      ).child(
        div21().text_size(12).text_color(t.textMuted).truncate().child(formatSoftwareLine(activePlanet))
      )
    ).child(hairlineH(t)).child(
      h_flex20().w_full().gap(6).child(
        h_flex20().id("rail-peer-prev").flex_1().h(28).items_center().justify_center().border(1).border_color(t.hairline).text_size(12).text_color(t.text).cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong)).on_click((_e, cx) => handlers.onPeerPrev(cx)).child("Prev")
      ).child(
        h_flex20().id("rail-peer-next").flex_1().h(28).items_center().justify_center().border(1).border_color(t.hairline).text_size(12).text_color(t.text).cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong)).on_click((_e, cx) => handlers.onPeerNext(cx)).child("Next")
      )
    );
  }
  return v_flex19().w_full().bg(t.panelBg).border(1).border_color(t.hairline).p(12).gap(7).child(sectionEyebrow(t, "Legend & Signals")).child(div21().text_size(12).text_color(t.working).child("◈ Working")).child(div21().text_size(12).text_color(t.blocked).child("! Waiting for you")).child(div21().text_size(12).text_color(t.done).child("● Finished · unseen result")).child(div21().text_size(12).text_color(t.textDim).child("☾ Moon · child agent")).child(hairlineH(t)).child(
    div21().text_size(11.5).text_color(t.textDim).child("Planet surfaces identify agents. Click to inspect or double-click to zoom.")
  );
}
function renderFactoryRailCard(t, factories, active, nowMs, handlers) {
  return v_flex19().w_full().bg(t.panelBg).border(1).border_color(t.hairline).p(12).gap(10).child(sectionEyebrow(t, "Factory Scope", `${factories.length} board`)).child(
    v_flex19().gap(4).children(
      factories.map((f) => {
        const selected = f.id === active.id;
        return v_flex19().id(`rail-fac-${f.id}`).px(8).py(6).gap(2).when(selected, (el) => el.bg(t.cyanFill).border_l(2).border_color(t.cyan)).when(!selected, (el) => el.border_l(2).border_color(t.transparent)).cursor_pointer().hover((s) => selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)).on_click((_e, cx) => handlers.onSelectFactory(f.id, cx)).child(
          div21().text_size(12.5).font_semibold().text_color(selected ? t.cyan : t.text).truncate().child(f.name)
        ).child(div21().text_size(11.5).text_color(t.textDim).truncate().child(f.repository));
      })
    )
  ).child(hairlineH(t)).child(
    v_flex19().gap(5).text_size(12).child(
      h_flex20().justify_between().child(div21().text_color(t.textDim).child("Line state")).child(
        div21().font_semibold().text_color(LINE_STATE_META[active.lineState].color(t)).child(LINE_STATE_META[active.lineState].label)
      )
    ).child(
      h_flex20().justify_between().child(div21().text_color(t.textDim).child("Workforce")).child(
        div21().text_color(t.textMuted).child(
          active.workforceOccupied !== null && active.workforceCapacity !== null ? `${active.workforceOccupied} / ${active.workforceCapacity} WIP` : "unknown"
        )
      )
    ).child(
      h_flex20().justify_between().child(div21().text_color(t.textDim).child("Decisions")).child(
        div21().text_color(active.decisionCount > 0 ? t.decision : t.textDim).child(String(active.decisionCount))
      )
    ).child(
      h_flex20().justify_between().child(div21().text_color(t.textDim).child("Refreshed")).child(
        div21().text_color(t.textDim).child(formatAgeAgo(active.refreshedAtMs, nowMs) ?? "Unknown")
      )
    ).child(
      h_flex20().justify_between().child(div21().text_color(t.textDim).child("Board changed")).child(
        div21().text_color(t.textDim).child(formatAgeAgo(active.boardUpdatedAtMs, nowMs) ?? "Unknown")
      )
    )
  ).child(hairlineH(t)).child(
    v_flex19().gap(3).text_size(11.5).text_color(t.textDim).child("◆ feat · ● fix · ▲ test").child("⬡ refactor · ▤ docs · ○ unknown · ⑂ parent")
  );
}
function renderBottomBar(props2) {
  const { t, index, replayEventId, reducedMotion, nowMs, handlers } = props2;
  const replayEvent = replayEventId !== null ? index.eventById.get(replayEventId) ?? null : null;
  const isInspectingEvent = replayEvent !== null;
  const eventsAsc = index.eventsAsc;
  return h_flex20().w_full().h(BOTTOM_BAR_H).flex_none().px(14).gap(12).items_center().justify_between().bg(isInspectingEvent ? t.eventInspectionFill : t.panelDenseBg).border_t(1).border_color(isInspectingEvent ? t.eventInspection : t.hairline).child(
    h_flex20().items_center().gap(8).flex_none().child(
      h_flex20().h(26).px(8).gap(5).items_center().bg(isInspectingEvent ? t.eventInspection : t.workingFill).border(1).border_color(isInspectingEvent ? t.eventInspection : t.working).text_size(11.5).font_semibold().text_color(isInspectingEvent ? t.onAccent : t.working).child(
        svg6(isInspectingEvent ? ICONS.replay : ICONS.live).size(14).flex_none().text_color(isInspectingEvent ? t.onAccent : t.working)
      ).child(
        isInspectingEvent ? `INSPECTING EVENT · ${formatClock(replayEvent.atMs)}` : props2.modePresentation.modeBadgeLabel
      )
    ).when(
      isInspectingEvent,
      (el) => el.child(
        h_flex20().id("return-to-live").h(26).px(8).gap(5).items_center().bg(t.panelDenseBg).border(1).border_color(t.borderStrong).text_size(11.5).font_medium().text_color(t.text).cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.text)).on_click((_e, cx) => handlers.onReturnToLive(cx)).child(svg6(ICONS.live).size(14).flex_none().text_color(t.working)).child(props2.modePresentation.returnFromEventLabel)
      )
    )
  ).child(
    h_flex20().flex_1().min_w(0).items_center().gap(6).overflow_hidden().children(
      eventsAsc.length > 0 ? eventsAsc.slice(-6).map((ev) => {
        const selected = replayEventId === ev.id;
        const dotColor = EVENT_KIND_META[ev.kind].color(t);
        return h_flex20().id(`tl-pip-${ev.id}`).h(26).px(8).gap(6).items_center().when(selected, (el) => el.bg(t.cyanFill).border(1).border_color(t.cyan)).when(!selected, (el) => el.border(1).border_color(t.transparent)).text_size(11.5).text_color(selected ? t.cyan : t.textMuted).cursor_pointer().tooltip(`${formatClock(ev.atMs)} · ${ev.title}`).hover(
          (s) => selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg).text_color(t.text)
        ).on_click((_e, cx) => handlers.onSelectReplayEvent(ev.id, cx)).child(div21().w(6).h(6).rounded(3).flex_none().bg(dotColor)).child(div21().max_w(140).truncate().child(ev.title));
      }) : [
        div21().text_size(11.5).text_color(t.textDim).child("Live observation · no events recorded yet")
      ]
    )
  ).child(
    h_flex20().items_center().gap(10).flex_none().child(
      h_flex20().id("toggle-reduced-motion").w(64).h(26).items_center().justify_center().bg(reducedMotion ? t.cyanFill : t.panelBg).border(1).border_color(reducedMotion ? t.cyan : t.hairline).text_size(11.5).text_color(reducedMotion ? t.cyan : t.textDim).cursor_pointer().tooltip("Toggle static alternative to motion (M)").hover(
        (s) => reducedMotion ? s.bg(t.cyanFill) : s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.textMuted)
      ).on_click((_e, cx) => handlers.onToggleReducedMotion(cx)).child(reducedMotion ? "Static" : "Motion")
    ).child(div21().text_size(11.5).text_color(t.textDim).child(formatClock(nowMs)))
  );
}

// src/mods/spaces-plus/ui/theme.ts
import { theme } from "herdr";
function asHex(value, fallback) {
  if (typeof value === "string" && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(value)) {
    return value;
  }
  return fallback;
}
function withAlpha(hex, alphaHex) {
  const base = hex.length >= 7 ? hex.slice(0, 7) : hex;
  return `${base}${alphaHex}`;
}
var cachedThemeKey = "";
var cachedTokens = null;
function uiTokens() {
  const raw = theme();
  const key = `${raw.working ?? ""}|${raw.blocked ?? ""}|${raw.done ?? ""}|${raw.ansi1 ?? ""}`;
  if (cachedTokens !== null && key === cachedThemeKey) {
    return cachedTokens;
  }
  const working = asHex(raw.working, "#4cd49b");
  const blocked = asHex(raw.blocked, "#f2a93b");
  const done = asHex(raw.done, "#69a7ff");
  const error = asHex(raw.ansi1, "#e85c68");
  const cyan = "#38d9f5";
  const link = "#88e6f7";
  const decision = "#ffc072";
  const urgent = "#ff96a8";
  const discrepancy = "#e5abff";
  const paused = "#bac5d6";
  const eventInspection = "#a9befd";
  const familyHighlight = "#f5d26b";
  const kindRefactor = "#a4d8c0";
  const contextFull = "#ff9668";
  cachedThemeKey = key;
  cachedTokens = {
    canvasBg: "#060913",
    panelBg: "#0b101ec2",
    panelDenseBg: "#0a1120d8",
    cardBg: "#121b2e99",
    hoverBg: "#1b2944cc",
    hairline: "#7191a64a",
    borderStrong: "#435d85b8",
    transparent: "#00000000",
    onAccent: "#080b12",
    skyVignette: "#05081255",
    scrimSoft: "#03091929",
    scrimHover: "#07152666",
    scrimSelected: "#07152677",
    scrimCard: "#050b1844",
    scrimCardHover: "#101d3366",
    scrimPlanetSelected: "#07122160",
    scrimPlate: "#07102077",
    cyan,
    cyanFill: withAlpha(cyan, "22"),
    cyanMuted: link,
    link,
    text: "#efe8d8",
    textMuted: "#d2c9ba",
    textDim: "#a5b1bf",
    working,
    workingFill: withAlpha(working, "24"),
    blocked,
    blockedFill: withAlpha(blocked, "28"),
    done,
    doneFill: withAlpha(done, "24"),
    idle: "#8f98a8",
    error,
    errorFill: withAlpha(error, "28"),
    decision,
    decisionFill: withAlpha(decision, "24"),
    urgent,
    urgentFill: withAlpha(urgent, "24"),
    discrepancy,
    discrepancyFill: withAlpha(discrepancy, "24"),
    paused,
    pausedFill: withAlpha(paused, "22"),
    eventInspection,
    eventInspectionFill: withAlpha(eventInspection, "24"),
    familyHighlight,
    familyFill: withAlpha(familyHighlight, "26"),
    kindRefactor,
    contextFull
  };
  return cachedTokens;
}

// src/mods/spaces-plus/ui/universe/galaxy.ts
import { h_flex as h_flex22, v_flex as v_flex21 } from "gpui-base";
import { div as div23, image, svg as svg8 } from "gpui-kit";

// src/mods/spaces-plus/ui/universe/layout.ts
import { h_flex as h_flex21, v_flex as v_flex20 } from "gpui-base";
import { div as div22, svg as svg7 } from "gpui-kit";
function universeScene(t, title, detail, cards, empty) {
  return v_flex20().w_full().flex_1().min_h(0).overflow_y_scrollbar().px(20).py(18).gap(12).child(
    h_flex21().w_full().items_center().justify_between().pb(9).gap(10).border_b(1).border_color(t.hairline).child(div22().flex_1().min_w(0).text_size(20).text_color(t.text).truncate().child(title)).child(div22().text_size(13).text_color(t.textMuted).child(detail))
  ).child(
    h_flex21().w_full().flex_wrap().flex_grow(1).flex_shrink(0).justify_center().items_center().gap(16).children(cards.length ? cards : [div22().text_color(t.textMuted).child(empty)])
  );
}
function requestMark(t, count) {
  return div22().bg(t.blockedFill).px(7).py(3).text_size(12).text_color(t.blocked).child(`!  ${count} ${count === 1 ? "needs" : "need"} you`);
}
function drillButton(t, id, what, action) {
  return h_flex21().id(id).items_center().justify_center().py(5).px(9).gap(6).cursor_pointer().text_color(t.text).hover((s) => s.bg(t.cyanFill).text_color(t.cyan)).on_click((_, cx) => {
    cx.stop_propagation();
    action(cx);
  }).child(svg7("mods/spaces-plus/focus.svg").size(16)).child(div22().text_size(13).child(what));
}

// src/mods/spaces-plus/ui/universe/galaxy.ts
function renderUniverseScale(props2) {
  const { t, snapshot, index } = props2;
  const online = snapshot.machines.filter((m) => m.connection === "connected").length;
  return universeScene(
    t,
    "Universe",
    `${online} of ${snapshot.machines.length} machines online`,
    snapshot.machines.map(
      (machine, idx) => renderMachineCard(props2, machine, index.systemsByMachine.get(machine.id) ?? [], idx)
    ),
    "Waiting for Herdr to report a machine."
  );
}
function renderMachineCard(props2, machine, systems, index) {
  const { t, selection, handlers, scan, nowMs } = props2;
  const active = selection.kind === "machine" && selection.machineId === machine.id;
  const connected = machine.connection === "connected";
  const zoom = (cx) => handlers.onZoomMachine(machine.id, cx);
  const caption = formatConnection(machine.connection, machine.lastSeenMs, nowMs);
  const highlighted = [...systems].sort(
    (a, b) => b.attentionCount - a.attentionCount || Number(b.active) - Number(a.active) || b.workingCount - a.workingCount
  );
  const columns = Math.min(4, Math.max(1, props2.snapshot.machines.length));
  const available = Math.floor(((props2.canvasWidth ?? 1280) - 42) / columns) - 54;
  const side = available >= 213 ? Math.min(350, available) : 240;
  return v_flex21().id(`machine-card-${machine.id}`).w(side + 38).flex_none().items_center().p(10).gap(5).bg(active ? t.scrimSelected : t.transparent).border(1).border_color(active ? t.cyan : t.transparent).when(scan === "attention" && machine.attentionCount === 0, (el) => el.opacity(0.54)).cursor_pointer().hover((s) => s.border_color(t.borderStrong).bg(t.scrimHover)).on_click((event, cx) => {
    if (connected && event.click_count >= 2) zoom(cx);
    else handlers.onSelectMachine(machine.id, cx);
  }).child(div23().max_w(side).truncate().text_size(21).text_color(t.text).child(machine.displayName)).child(
    h_flex22().h(24).items_center().gap(10).text_size(12).text_color(t.textMuted).child(caption).when(
      connected && machine.attentionCount > 0,
      (el) => el.child(requestMark(t, machine.attentionCount))
    )
  ).child(
    div23().relative().size(side).flex_none().child(
      image(ART.galaxyVariants[index % ART.galaxyVariants.length] ?? ART.galaxy).size(side).opacity(connected ? 1 : 0.32)
    ).child(
      svg8(ART.orbit).absolute().inset_0().size(side).text_color(active ? t.cyan : t.textMuted).opacity(active ? 0.77 : 0.36)
    )
  ).child(
    h_flex22().w_full().justify_center().items_center().gap(12).child(
      metricPill(
        t,
        "◎",
        String(systems.length),
        systems.length === 1 ? "system" : "systems",
        t.textMuted
      )
    ).child(
      metricPill(
        t,
        "●",
        String(machine.totalAgents),
        machine.totalAgents === 1 ? "agent" : "agents",
        t.text
      )
    ).when(
      connected,
      (el) => el.child(metricPill(t, "◈", String(machine.workingCount), "working", t.working))
    )
  ).child(
    v_flex21().w_full().h(90).gap(1).mt(8).children(highlighted.slice(0, 3).map((sys) => systemRow(t, sys, handlers, connected)))
  ).child(
    h_flex22().w_full().h(32).justify_between().items_center().border_t(1).border_color(t.hairline).child(
      systems.length > 3 && connected ? div23().id(`machine-more-${machine.id}`).text_size(12).text_color(t.link).cursor_pointer().hover((s) => s.text_color(t.cyan)).on_click((_e, cx) => {
        cx.stop_propagation();
        zoom(cx);
      }).child(`+${systems.length - 3} more`) : div23().text_size(12).text_color(t.textMuted).child(
        systems.length > 3 ? `+${systems.length - 3} more` : machine.gpuUtilization ?? ""
      )
    ).when(
      connected,
      (el) => el.child(drillButton(t, `zoom-${machine.id}`, "View machine", zoom))
    )
  );
}
function systemRow(t, sys, handlers, connected) {
  return h_flex22().id(`m-sys-${sys.id}`).w_full().h(29).items_center().gap(7).px(7).bg(t.panelBg).text_size(13).text_color(t.text).when(
    connected,
    (el) => el.hover((s) => s.bg(t.hoverBg).text_color(t.cyan)).on_click((_, cx) => {
      cx.stop_propagation();
      handlers.onZoomSystem(sys.id, cx);
    })
  ).child(div23().flex_1().min_w(0).truncate().child(sys.name)).when(
    sys.attentionCount > 0 && connected,
    (el) => el.child(div23().text_color(t.blocked).child(`! ${sys.attentionCount}`))
  ).child(div23().text_color(t.textMuted).child(String(sys.planetIds.length)));
}
function renderGalaxyScale(props2) {
  const { index, machineId, t } = props2;
  const machine = machineId !== null ? index.machineById.get(machineId) : void 0;
  if (!machine) return universeScene(t, "Machine", "", [], "Select a machine in Universe.");
  const systems = index.systemsByMachine.get(machine.id) ?? [];
  return universeScene(
    t,
    machine.displayName,
    `${systems.length} ${systems.length === 1 ? "system" : "systems"}`,
    systems.map((sys) => renderSystemSummaryCard(props2, sys)),
    "No systems reported on this machine."
  );
}
function renderSystemSummaryCard(props2, sys) {
  const { selection, handlers, t, scan, index } = props2;
  const selected = selection.kind === "system" && selection.systemId === sys.id;
  const zoom = (cx) => handlers.onZoomSystem(sys.id, cx);
  const peers = index.peersBySystem.get(sys.id) ?? [];
  const selectedBodyId = selection.kind === "body" ? selection.bodyId : null;
  const { shown: orbitSample } = sampleBodiesWithCap(peers, 9, selectedBodyId);
  return v_flex21().id(`system-card-${sys.id}`).w(264).flex_none().p(10).gap(6).border(1).border_color(selected ? t.cyan : t.hairline).bg(selected ? t.cyanFill : t.scrimCard).cursor_pointer().when(scan === "attention" && !sys.attentionCount, (el) => el.opacity(0.48)).hover((s) => s.border_color(t.cyan).bg(t.scrimCardHover)).on_click((e, cx) => {
    if (e.click_count >= 2) zoom(cx);
    else handlers.onSelectSystem(sys.id, cx);
  }).child(div23().text_size(17).text_color(t.text).truncate().child(sys.name)).child(
    div23().text_size(12).text_color(t.textMuted).truncate().child(sys.branch ?? sys.folder ?? sys.machineName)
  ).child(
    h_flex22().items_center().gap(8).child(
      div23().relative().size(118).flex_none().child(image(ART.system).size(118)).child(
        div23().absolute().top(16).left(16).size(86).rounded(43).border(1).border_color(t.borderStrong)
      ).children(
        orbitSample.map((planet, i) => {
          const angle = i * 2 * Math.PI / orbitSample.length - 0.64;
          const borderColor = planet.status === "blocked" ? t.blocked : planet.status === "error" ? t.error : t.borderStrong;
          return div23().absolute().left(50 + 43 * Math.cos(angle)).top(50 + 43 * Math.sin(angle)).size(18).rounded(9).border(1).border_color(borderColor).child(image(planetThumbPath(planet.id)).size(16));
        })
      )
    ).child(
      v_flex21().gap(7).child(metricPill(t, "●", String(peers.length), "planets", t.text)).child(metricPill(t, "◈", String(sys.workingCount), "working", t.working)).child(metricPill(t, "☾", String(sys.moonCount), "moons", t.textMuted))
    )
  ).child(
    h_flex22().items_center().justify_between().w_full().border_t(1).border_color(t.hairline).child(sys.attentionCount ? requestMark(t, sys.attentionCount) : div23()).child(drillButton(t, `zoom-${sys.id}`, "Open system", zoom))
  );
}

// src/mods/spaces-plus/ui/universe/planet.ts
import { h_flex as h_flex24, v_flex as v_flex22 } from "gpui-base";
import { div as div25 } from "gpui-kit";

// src/mods/spaces-plus/ui/parts/planet-visual.ts
import { h_flex as h_flex23 } from "gpui-base";
import { div as div24, image as image2, svg as svg9 } from "gpui-kit";
function planetVisual(t, planet, options) {
  const zoom = options.scale === "zoom";
  const ratio = planetDiameter(planet.sizeBand) / 88;
  const frame = options.frameSize ?? (zoom ? 520 : 192);
  const size = Math.round(frame * (zoom ? 0.83 : 0.71) * Math.sqrt(ratio));
  const seed = stableHash(planet.id);
  const cloud = (seed >>> 8) % 4;
  const rings = (seed >>> 11) % 5;
  const cloudArt = cloud !== 0 ? ART.clouds[cloud - 1] : void 0;
  const ringArt = rings === 0 ? ART.rings[0] : rings === 4 ? ART.rings[1] : void 0;
  const alert = planet.status === "blocked" || planet.status === "error";
  const accent = STATUS_META[planet.status].color(t);
  const track = Math.round(size * 1.13);
  const satellites = options.moons ?? options.blockedMoons;
  const visible = satellites.slice(0, zoom ? 10 : 5);
  const blocked = options.blockedMoons[0];
  const art = (path, width) => image2(path).size(width).absolute().top((frame - width) / 2).left((frame - width) / 2);
  const group = div24().relative().size(frame).flex_none().child(art(planetArtPath(planet.id), size)).when(cloudArt !== void 0, (el) => cloudArt ? el.child(art(cloudArt, size)) : el).when(ringArt !== void 0, (el) => ringArt ? el.child(art(ringArt, size * 1.8)) : el).child(
    svg9(ART.orbit).size(track).absolute().left((frame - track) / 2).top((frame - track) / 2).text_color(
      alert || planet.status === "working" || planet.unreadCompletion === true ? accent : options.selected ? t.cyan : t.textMuted
    ).opacity(alert ? 1 : 0.65).when(
      !options.reducedMotion && planet.status === "working",
      (el) => el.loop("opacity", { from: 0.45, to: 1, period: 2600 })
    )
  ).when(
    alert || planet.unreadCompletion === true,
    (el) => el.child(
      div24().absolute().top(5).left(5).size(alert ? 22 : 9).rounded(12).bg(accent).flex().items_center().justify_center().text_size(14).font_bold().text_color(t.canvasBg).child(alert ? "!" : "")
    )
  );
  for (const [index, moon] of visible.entries()) {
    const theta = -0.66 + index * 2 * Math.PI / visible.length;
    const diameter = zoom ? 46 : 26;
    const radius = (frame - diameter) / 2;
    const ready = moon.status === "blocked" || moon.status === "error";
    group.child(
      div24().id(`satellite-${planet.id}-${moon.id}`).absolute().left(Math.round(radius * (1 + Math.cos(theta)))).top(Math.round(radius * (1 + Math.sin(theta)))).size(diameter).rounded(diameter / 2).bg(t.canvasBg).border(ready ? 2 : 1).border_color(STATUS_META[moon.status].color(t)).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.hoverBg)).tooltip(`${moon.label} · ${STATUS_META[moon.status].label}`).on_click((_, cx) => {
        cx.stop_propagation();
        options.onSelectMoon?.(moon.id, cx);
      }).child(image2(planetThumbPath(moon.id)).size(diameter - (ready ? 4 : 2))).when(
        ready,
        (el) => el.child(
          div24().absolute().right(-4).top(-4).size(14).rounded(7).bg(STATUS_META[moon.status].color(t)).text_color(t.canvasBg).flex().items_center().justify_center().text_size(11).font_bold().child("!")
        )
      )
    );
  }
  if (options.totalMoons) {
    group.child(
      h_flex23().absolute().bottom(0).right(0).px(5).h(21).bg(t.panelDenseBg).items_center().text_size(11).text_color(blocked ? t.blocked : t.textMuted).child(`${options.totalMoons} ${options.totalMoons === 1 ? "moon" : "moons"}`).when(
        Boolean(blocked),
        (el) => el.id(`moon-request-${planet.id}`).gap(4).child(`! ${options.blockedMoons.length}`).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_, cx) => {
          cx.stop_propagation();
          if (blocked) options.onSelectMoon?.(blocked.id, cx);
        })
      )
    );
  }
  return group;
}

// src/mods/spaces-plus/ui/universe/planet.ts
function renderPlanetScale(props2) {
  const { t, index, planetId, reducedMotion, nowMs, handlers } = props2;
  const planet = planetId !== null ? index.bodyById.get(planetId) : void 0;
  if (!planet) {
    return v_flex22().size_full().items_center().justify_center().child(div25().text_size(14).text_color(t.textMuted).child("No planet selected."));
  }
  const moons = index.moonsByParent.get(planet.id) ?? [];
  const blockedMoons = moons.filter((m) => m.status === "blocked");
  const parent = planet.parentId !== null ? index.bodyById.get(planet.parentId) ?? null : null;
  const softwareSubtitle = planet.account ? `${formatSoftwareLine(planet)} · ${planet.account}` : formatSoftwareLine(planet);
  return v_flex22().w_full().flex_1().min_h(0).overflow_y_scrollbar().items_center().p(24).gap(18).child(
    v_flex22().items_center().gap(4).child(div25().text_size(22).font_semibold().text_color(t.text).child(bodyLabel(planet))).child(div25().text_size(12.5).text_color(t.textMuted).child(softwareSubtitle)).child(div25().text_size(12).text_color(t.textDim).child(formatLocation(planet)))
  ).child(
    planetVisual(t, planet, {
      scale: "zoom",
      frameSize: Math.max(
        220,
        Math.min(820, (props2.canvasWidth ?? 920) * 0.76, (props2.canvasHeight ?? 800) - 210)
      ),
      selected: true,
      reducedMotion,
      moons,
      blockedMoons,
      totalMoons: moons.length,
      onSelectMoon: (moonId, cx) => handlers.onZoomPlanet(moonId, cx)
    })
  ).when(
    parent !== null,
    (el) => el.child(
      h_flex24().id("jump-parent-planet").px(10).py(5).gap(6).bg(t.panelBg).border(1).border_color(t.borderStrong).text_size(12).text_color(t.cyanMuted).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.cyanFill)).on_click((_e, cx) => {
        if (parent) handlers.onZoomPlanet(parent.id, cx);
      }).child(`Parent planet: ${parent?.label ?? ""} (${parent?.address ?? ""}) ->`)
    )
  ).when(
    moons.length > 0,
    (el) => el.child(
      v_flex22().items_center().gap(6).child(
        div25().text_size(11).font_semibold().text_color(t.textMuted).child(`MOONS (${moons.length})`)
      ).child(
        h_flex24().gap(10).flex_wrap().justify_center().children(
          moons.map(
            (m) => h_flex24().id(`orbit-moon-${m.id}`).px(10).py(6).gap(8).items_center().bg(t.panelDenseBg).border(1).border_color(m.status === "blocked" ? t.blocked : t.hairline).cursor_pointer().hover((s) => s.border_color(t.cyan)).on_click((_e, cx) => handlers.onZoomPlanet(m.id, cx)).child(
              div25().text_size(12.5).font_semibold().text_color(t.text).child(bodyLabel(m))
            ).child(
              statusBadge(t, m.status, {
                compact: true,
                ...m.status === "blocked" && m.sinceMs !== null ? { suffix: formatAgeLabel(m.sinceMs, nowMs, m.sinceSource) } : {}
              })
            )
          )
        )
      )
    )
  );
}

// src/mods/spaces-plus/ui/universe/system.ts
import { h_flex as h_flex26, v_flex as v_flex24 } from "gpui-base";
import { div as div27 } from "gpui-kit";

// src/mods/spaces-plus/ui/demo/dock.ts
import { h_flex as h_flex25, v_flex as v_flex23 } from "gpui-base";
import { div as div26 } from "gpui-kit";
var MAX_DOCK_ITEMS = 6;
var MAX_DOCK_EXCHANGES = 3;
function renderSystemDemoDock(props2) {
  const {
    t,
    sysExchanges,
    assignedPeers,
    sysWorkstations,
    expandedLists,
    selection,
    nowMs,
    handlers
  } = props2;
  const showAllExchanges = expandedLists?.has("dock-exchanges") === true;
  const showAllAssignments = expandedLists?.has("dock-assignments") === true;
  const showAllWorkstations = expandedLists?.has("dock-workstations") === true;
  const visibleExchanges = showAllExchanges ? sysExchanges : sysExchanges.slice(0, MAX_DOCK_EXCHANGES);
  const hiddenExchanges = sysExchanges.length - visibleExchanges.length;
  const visibleAssignments = showAllAssignments ? assignedPeers : assignedPeers.slice(0, MAX_DOCK_ITEMS);
  const hiddenAssignments = assignedPeers.length - visibleAssignments.length;
  const visibleWorkstations = showAllWorkstations ? sysWorkstations : sysWorkstations.slice(0, MAX_DOCK_ITEMS);
  const hiddenWorkstations = sysWorkstations.length - visibleWorkstations.length;
  return h_flex25().w_full().items_start().gap(14).child(
    v_flex23().flex_1().min_w(0).gap(6).child(sectionEyebrow(t, "Recent Exchanges", String(sysExchanges.length))).children(
      sysExchanges.length > 0 ? [
        ...visibleExchanges.map((ex) => {
          const sel = selection.kind === "exchange" && selection.exchangeId === ex.id;
          return v_flex23().id(`dock-ex-${ex.id}`).p(8).gap(3).bg(t.panelBg).border(1).border_color(sel ? t.cyan : t.hairline).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg)).on_click((_e, cx) => handlers.onSelectExchange(ex.id, cx)).child(
            h_flex25().justify_between().text_size(11.5).child(
              div26().font_semibold().text_color(t.cyanMuted).truncate().child(`${ex.fromLabel} -> ${ex.toLabel}`)
            ).child(
              div26().text_color(t.textDim).child(formatAgeAgo(ex.atMs, nowMs) ?? "unknown")
            )
          ).child(
            div26().text_size(12).text_color(t.textMuted).truncate().child(ex.summary)
          );
        }),
        ...hiddenExchanges > 0 || showAllExchanges && sysExchanges.length > MAX_DOCK_EXCHANGES ? [
          dockExpandButton(
            t,
            "dock-ex-toggle",
            hiddenExchanges > 0 ? `+${hiddenExchanges} more · Show all ${sysExchanges.length}` : `Show top ${MAX_DOCK_EXCHANGES}`,
            (cx) => handlers.onToggleExpandedList?.("dock-exchanges", cx)
          )
        ] : []
      ] : [
        div26().p(8).bg(t.panelBg).border(1).border_color(t.hairline).text_size(12).text_color(t.textDim).child("No observed exchanges yet")
      ]
    )
  ).child(
    v_flex23().flex_1().min_w(0).gap(6).child(sectionEyebrow(t, "Assignments", String(assignedPeers.length))).children(
      assignedPeers.length > 0 ? [
        ...visibleAssignments.map(
          (p) => v_flex23().id(`dock-asgn-${p.id}`).p(8).gap(3).bg(t.panelBg).border(1).border_color(t.hairline).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg)).on_click((_e, cx) => {
            if (p.factoryId && p.cardNumber !== null) {
              handlers.onJumpToIssue(p.factoryId, p.cardNumber, cx);
            }
          }).child(
            h_flex25().justify_between().text_size(11.5).child(
              div26().font_semibold().text_color(t.link).child(formatCardNumber(p.cardNumber))
            ).child(div26().text_color(t.textDim).child(p.label))
          ).child(
            div26().text_size(12).text_color(t.textMuted).truncate().child(p.cardTitle ?? "Assigned work order")
          )
        ),
        ...hiddenAssignments > 0 || showAllAssignments && assignedPeers.length > MAX_DOCK_ITEMS ? [
          dockExpandButton(
            t,
            "dock-asgn-toggle",
            hiddenAssignments > 0 ? `+${hiddenAssignments} more · Show all ${assignedPeers.length}` : `Show top ${MAX_DOCK_ITEMS}`,
            (cx) => handlers.onToggleExpandedList?.("dock-assignments", cx)
          )
        ] : []
      ] : [
        div26().p(8).bg(t.panelBg).border(1).border_color(t.hairline).text_size(12).text_color(t.textDim).child("No linked factory assignments")
      ]
    )
  ).child(
    v_flex23().flex_1().min_w(0).gap(6).child(sectionEyebrow(t, "Workstations", String(sysWorkstations.length))).children(
      sysWorkstations.length > 0 ? [
        ...visibleWorkstations.map((ws) => {
          const sel = selection.kind === "workstation" && selection.workstationId === ws.id;
          return v_flex23().id(`dock-ws-${ws.id}`).p(8).gap(3).bg(t.panelBg).border(1).border_color(sel ? t.cyan : t.hairline).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg)).on_click((_e, cx) => handlers.onSelectWorkstation(ws.id, cx)).child(
            h_flex25().justify_between().text_size(11.5).child(
              div26().font_semibold().text_color(t.text).truncate().child(ws.repository)
            ).child(
              div26().text_color(t.cyanMuted).child(ws.branch ?? "")
            )
          ).child(
            div26().text_size(11.5).text_color(t.textDim).truncate().child(
              `${ws.path}${ws.changedFiles !== null ? ` · ${ws.changedFiles} changed` : ""}`
            )
          );
        }),
        ...hiddenWorkstations > 0 || showAllWorkstations && sysWorkstations.length > MAX_DOCK_ITEMS ? [
          dockExpandButton(
            t,
            "dock-ws-toggle",
            hiddenWorkstations > 0 ? `+${hiddenWorkstations} more · Show all ${sysWorkstations.length}` : `Show top ${MAX_DOCK_ITEMS}`,
            (cx) => handlers.onToggleExpandedList?.("dock-workstations", cx)
          )
        ] : []
      ] : [
        div26().p(8).bg(t.panelBg).border(1).border_color(t.hairline).text_size(12).text_color(t.textDim).child("No checkout data reported")
      ]
    )
  );
}
function dockExpandButton(t, id, label, onClick) {
  return div26().id(id).px(8).py(5).bg(t.panelBg).border(1).border_color(t.hairline).text_size(11.5).text_color(t.link).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.hoverBg)).on_click((_e, cx) => onClick(cx)).child(label);
}
function renderShuttleLink(t, ex, reverse, selected, emphasized, nowMs, handlers) {
  return v_flex23().id(`shuttle-${ex.id}`).px(6).py(4).items_center().gap(2).bg(selected || emphasized ? t.cyanFill : t.panelBg).border(1).border_color(selected || emphasized ? t.cyan : t.hairline).cursor_pointer().tooltip(`${ex.fromLabel} -> ${ex.toLabel}: ${ex.summary}`).hover((s) => s.border_color(t.cyan)).on_click((_e, cx) => handlers.onSelectExchange(ex.id, cx)).child(
    div26().text_size(13).text_color(t.cyanMuted).child(reverse ? "◁ · ·" : "· · ▷")
  ).child(div26().text_size(10).text_color(t.textDim).child(formatAgeLabel(ex.atMs, nowMs)));
}

// src/mods/spaces-plus/ui/universe/system.ts
var MAX_SYSTEM_PEERS = 12;
function renderSystemScale(props2) {
  const { t, snapshot, index, systemId, selection, scan, reducedMotion, nowMs, handlers } = props2;
  const sys = systemId !== null ? index.systemById.get(systemId) : void 0;
  if (!sys) {
    return v_flex24().size_full().items_center().justify_center().child(
      div27().text_size(14).text_color(t.textMuted).child("Select a system to inspect its agents.")
    );
  }
  const peers = index.peersBySystem.get(sys.id) ?? [];
  const width = props2.canvasWidth ?? 1140;
  const height = props2.canvasHeight ?? 800;
  const rowCount = Math.max(1, Math.min(4, peers.length));
  const frameSize = Math.floor(
    Math.max(162, Math.min(320, height - 530, (width - 48) / rowCount - 109))
  );
  const peerIds = new Set(peers.map((p) => p.id));
  const sysExchanges = snapshot.exchanges.filter((e) => e.systemId === sys.id);
  const sysWorkstations = snapshot.workstations.filter(
    (ws) => ws.bodyIds.some((bid) => peerIds.has(bid))
  );
  const assignedPeers = peers.filter((p) => p.cardNumber !== null && p.factoryId !== null);
  const selectedBodyId = selection.kind === "body" ? selection.bodyId : null;
  const showAllPeers = props2.expandedLists?.has("system-peers") === true;
  const { shown: visiblePeers, remainder: hiddenPeers } = showAllPeers ? { shown: peers, remainder: 0 } : sampleBodiesWithCap(peers, MAX_SYSTEM_PEERS, selectedBodyId);
  return v_flex24().w_full().flex_1().min_h(0).overflow_y_scrollbar().px(20).py(14).gap(16).child(
    h_flex26().w_full().items_center().justify_center().flex_grow(1).flex_shrink(0).flex_wrap().gap(14).children(
      visiblePeers.length > 0 ? [
        ...visiblePeers.map((peer, idx) => {
          const moons = index.moonsByParent.get(peer.id) ?? [];
          const blockedMoons = moons.filter((m) => m.status === "blocked");
          const selected = selection.kind === "body" && selection.bodyId === peer.id;
          const nextPeer = visiblePeers[idx + 1];
          const shuttleBetween = nextPeer ? sysExchanges.find(
            (ex) => ex.fromId === peer.id && ex.toId === nextPeer.id || ex.fromId === nextPeer.id && ex.toId === peer.id
          ) : void 0;
          const row = h_flex26().items_center().gap(10).child(
            renderPeerColumn(t, peer, {
              frameSize,
              selected,
              scan,
              reducedMotion,
              moons,
              blockedMoons,
              nowMs,
              handlers
            })
          );
          if (shuttleBetween) {
            return row.child(
              renderShuttleLink(
                t,
                shuttleBetween,
                shuttleBetween.toId === peer.id,
                selection.kind === "exchange" && selection.exchangeId === shuttleBetween.id,
                scan === "communication",
                nowMs,
                handlers
              )
            );
          }
          return row;
        }),
        ...hiddenPeers > 0 ? [
          v_flex24().id("system-peers-more").w(frameSize + 54).py(28).px(16).gap(6).items_center().justify_center().bg(t.panelBg).border(1).border_color(t.hairline).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.hoverBg)).on_click((_e, cx) => handlers.onToggleExpandedList?.("system-peers", cx)).child(
            div27().text_size(22).font_semibold().text_color(t.link).child(`+${hiddenPeers}`)
          ).child(
            div27().text_size(12.5).text_color(t.textMuted).child(`Show all ${peers.length} agents`)
          )
        ] : showAllPeers && peers.length > MAX_SYSTEM_PEERS ? [
          v_flex24().id("system-peers-fewer").px(14).py(10).items_center().justify_center().bg(t.panelBg).border(1).border_color(t.hairline).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.hoverBg)).on_click(
            (_e, cx) => handlers.onToggleExpandedList?.("system-peers", cx)
          ).child(
            div27().text_size(12).text_color(t.textMuted).child(`Show top ${MAX_SYSTEM_PEERS}`)
          )
        ] : []
      ] : [
        div27().p(20).bg(t.panelBg).border(1).border_color(t.hairline).text_size(13).text_color(t.textMuted).child("No active agents in this working group.")
      ]
    )
  ).child(hairlineH(t)).child(
    props2.preferDirectoriesWhenEmpty && !sysExchanges.length && !assignedPeers.length && !sysWorkstations.length ? renderDirectories(t, visiblePeers, handlers) : renderSystemDemoDock({
      t,
      sysExchanges,
      assignedPeers,
      sysWorkstations,
      expandedLists: props2.expandedLists,
      selection,
      nowMs,
      handlers
    })
  );
}
function renderDirectories(t, peers, handlers) {
  const located = peers.filter((p) => p.cwd || p.branch);
  return v_flex24().w_full().gap(7).child(sectionEyebrow(t, "Working directories", String(located.length))).when(
    !located.length,
    (el) => el.child(div27().text_size(12).text_color(t.textDim).child("No directory reported"))
  ).child(
    h_flex26().w_full().flex_wrap().gap(8).children(
      located.map((p) => {
        const path = p.cwd ?? "";
        const parts = path.split(/[\\/]/).filter(Boolean);
        const short = parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : path;
        return v_flex24().id(`directory-${p.id}`).min_w(0).w(244).flex_grow(1).gap(4).px(10).py(8).bg(t.panelBg).border(1).border_color(t.hairline).cursor_pointer().hover((st) => st.bg(t.hoverBg).border_color(t.cyan)).tooltip([path, p.branch].filter(Boolean).join(" · ")).on_click((_e, cx) => handlers.onSelectPlanet(p.id, cx)).child(
          div27().text_size(12).text_color(t.cyanMuted).truncate().child([p.address, p.branch].filter(Boolean).join(" · "))
        ).child(
          div27().text_size(13).text_color(t.text).truncate().child(short || "Directory unavailable")
        );
      })
    )
  );
}
function renderPeerColumn(t, planet, opts) {
  const opacity = scanEmphasis(opts.scan, planet, opts.blockedMoons.length > 0);
  const borderColor = opts.selected ? t.cyan : planet.status === "blocked" ? t.blocked : planet.status === "error" ? t.error : t.transparent;
  const heading = planet.labelKind === "title" && planet.software ? planet.software : planet.label;
  const modelRow = planet.modelName !== null || planet.software !== null ? formatSoftwareLine(planet) : planet.title ?? "Agent";
  return v_flex24().id(`peer-col-${planet.id}`).w(opts.frameSize + 54).bg(opts.selected ? t.scrimPlanetSelected : t.scrimSoft).border(1).border_color(borderColor).p(12).gap(10).items_center().cursor_pointer().opacity(opacity).hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg)).on_click((e, cx) => {
    if (e.click_count >= 2) {
      opts.handlers.onZoomPlanet(planet.id, cx);
    } else {
      opts.handlers.onSelectPlanet(planet.id, cx);
    }
  }).child(
    v_flex24().w_full().items_center().gap(2).child(
      h_flex26().items_center().gap(5).child(div27().max_w(196).text_size(19).text_color(t.text).truncate().child(heading)).when(
        planet.pinned === true,
        (el) => el.child(div27().text_size(11).text_color(t.cyan).child("★"))
      )
    ).child(
      div27().text_size(11).text_color(t.textDim).truncate().child(`${planet.address} · ${planet.labelKind === "title" ? "terminal" : "planet"}`)
    )
  ).child(
    v_flex24().w_full().gap(5).px(10).py(6).bg(t.scrimPlate).child(
      div27().text_size(13).text_color(opts.scan === "ownership" ? t.cyanMuted : t.textMuted).truncate().child(
        opts.scan === "ownership" ? `${planet.software ?? "Agent"} · ${planet.account ?? "account unknown"}` : modelRow
      )
    ).child(
      h_flex26().w_full().justify_between().text_size(11).child(
        div27().text_color(opts.scan === "consumption" ? t.cyan : t.textDim).truncate().child(
          planet.rateLabel ?? (planet.sinceSource === "terminal" ? "Terminal status" : "In this state")
        )
      ).child(
        div27().text_color(t.textDim).child(formatAgeLabel(planet.sinceMs, opts.nowMs, planet.sinceSource))
      )
    ).when(
      planet.contextCapacity !== null || opts.scan === "context",
      (el) => el.child(contextMeter(t, planet.contextUsed, planet.contextCapacity, true))
    )
  ).child(
    planetVisual(t, planet, {
      scale: "card",
      frameSize: opts.frameSize,
      selected: opts.selected,
      reducedMotion: opts.reducedMotion,
      moons: opts.moons,
      blockedMoons: opts.blockedMoons,
      totalMoons: opts.moons.length,
      onSelectMoon: (moonId, cx) => opts.handlers.onSelectPlanet(moonId, cx)
    })
  ).child(
    div27().w_full().h(44).overflow_hidden().text_size(13).text_color(t.text).child(planet.blockedRequest ?? planet.currentTask ?? planet.lastAction ?? "")
  ).child(
    h_flex26().w_full().items_center().justify_between().child(
      statusBadge(t, planet.status, {
        compact: true,
        ...planet.status === "blocked" && planet.sinceMs !== null ? { suffix: formatAgeLabel(planet.sinceMs, opts.nowMs, planet.sinceSource) } : {}
      })
    ).child(
      div27().id(`zoom-planet-${planet.id}`).px(6).py(2).border(1).border_color(t.borderStrong).text_size(11).text_color(t.cyanMuted).hover((s) => s.border_color(t.cyan).bg(t.cyanFill)).on_click((_e, cx) => {
        cx.stop_propagation();
        opts.handlers.onZoomPlanet(planet.id, cx);
      }).child("Zoom")
    )
  );
}

// src/mods/spaces-plus/ui/universe/index.ts
function renderUniverseCanvas(props2) {
  const { scale } = props2;
  switch (scale) {
    case "all":
      return renderUniverseScale(props2);
    case "galaxy":
      return renderGalaxyScale(props2);
    case "system":
      return renderSystemScale(props2);
    case "planet":
      return renderPlanetScale(props2);
  }
}

// src/mods/spaces-plus/main.ts
var SIZE_BUCKET_PX = 32;
var NARROW_WINDOW_W = 960;
var DOUBLE_CLICK_MS = 350;
function quantizeSize(px) {
  return Math.max(SIZE_BUCKET_PX, Math.round(px / SIZE_BUCKET_PX) * SIZE_BUCKET_PX);
}
var SpacesPlus = class extends View {
  modProps = {
    demo: false,
    overlay: null,
    initialTab: null,
    initialScale: null
  };
  nav = createInitialNavState(this.modProps);
  focusHandle = null;
  laneSearchInput = null;
  inspectorScrollHandle = null;
  laneScrollHandle = null;
  clockTask = null;
  syncingFilterInput = false;
  viewportWidth = 1600;
  viewportHeight = 960;
  nowMs = Date.now();
  cachedLiveInput = null;
  cachedLiveSnapshot = null;
  cachedLiveIndex = null;
  cachedDemoSnapshot = null;
  cachedDemoIndex = null;
  lastAgentClick = null;
  universeHandlers = {
    onSelectMachine: (machineId, cx) => this.dispatch({ type: "select-machine", machineId }, cx),
    onZoomMachine: (machineId, cx) => this.dispatch({ type: "zoom-machine", machineId }, cx),
    onSelectSystem: (systemId, cx) => this.dispatch({ type: "select-system", systemId }, cx),
    onZoomSystem: (systemId, cx) => this.dispatch({ type: "zoom-system", systemId }, cx),
    onSelectPlanet: (bodyId, cx) => this.dispatch({ type: "select-body", bodyId }, cx),
    onZoomPlanet: (bodyId, cx) => this.dispatch({ type: "zoom-body", bodyId }, cx),
    onSelectExchange: (exchangeId, cx) => this.dispatch({ type: "select-exchange", exchangeId }, cx),
    onSelectWorkstation: (workstationId, cx) => this.dispatch({ type: "select-workstation", workstationId }, cx),
    onJumpToIssue: (factoryId, cardNumber, cx) => this.dispatch({ type: "jump-to-card", factoryId, cardNumber }, cx),
    onToggleExpandedList: (key, cx) => this.dispatch({ type: "toggle-expanded-list", key }, cx)
  };
  factoryHandlers = {
    onSelectStation: (factoryId, stationId, cx) => this.dispatch({ type: "select-station", factoryId, stationId }, cx),
    onSelectUnclassified: (factoryId, cx) => this.dispatch({ type: "select-unclassified", factoryId }, cx),
    onSelectIssue: (factoryId, cardId, fromStationId, cx) => this.dispatch({ type: "select-card", factoryId, cardId, fromStationId }, cx),
    onTogglePhase: (phaseId, cx) => {
      const { snapshot, index } = this.currentData();
      const fac = activeFactory(snapshot, index, cameraFields(this.nav.camera).factoryId);
      if (fac === null) return;
      this.dispatch({ type: "toggle-phase", factoryId: fac.id, phaseId }, cx);
    },
    onFocusPhase: (phaseId, cx) => {
      const { snapshot, index } = this.currentData();
      const fac = activeFactory(snapshot, index, cameraFields(this.nav.camera).factoryId);
      if (fac === null) return;
      this.dispatch({ type: "focus-phase", factoryId: fac.id, phaseId }, cx);
    },
    onSelectBranch: (branch, cx) => this.dispatch({ type: "select-factory-branch", branch }, cx),
    onClearFamily: (cx) => this.dispatch({ type: "clear-family" }, cx)
  };
  shellHandlers = {
    onSelectTab: (tab, cx) => this.dispatch({ type: "switch-tab", tab }, cx),
    onSelectScan: (scan, cx) => this.dispatch({ type: "select-scan", scan }, cx),
    onBack: (cx) => this.dispatch({ type: "back" }, cx),
    onCrumbUniverse: (cx) => this.dispatch({ type: "crumb-universe" }, cx),
    onCrumbMachine: (machineId, cx) => this.dispatch({ type: "crumb-machine", machineId }, cx),
    onCrumbSystem: (systemId, cx) => this.dispatch({ type: "crumb-system", systemId }, cx),
    onOpenNeedsYou: (cx) => this.dispatch({ type: "open-needs-you" }, cx),
    onOpenFactoryDecisions: (cx) => this.dispatch({ type: "open-factory-decisions" }, cx),
    onToggleDemo: (cx) => this.dispatch({ type: "toggle-demo" }, cx),
    onCloseOverlay: (_cx) => {
      closeModOverlay(this.modProps.overlay);
    },
    onPeerPrev: (cx) => this.dispatch({ type: "step-peer", delta: -1 }, cx),
    onPeerNext: (cx) => this.dispatch({ type: "step-peer", delta: 1 }, cx),
    onSelectFactory: (factoryId, cx) => this.dispatch({ type: "select-factory", factoryId }, cx),
    onSelectReplayEvent: (eventId, cx) => this.dispatch({ type: "toggle-replay-event", eventId }, cx),
    onReturnToLive: (cx) => this.dispatch({ type: "return-to-live" }, cx),
    onToggleReducedMotion: (cx) => this.dispatch({ type: "toggle-reduced-motion" }, cx)
  };
  inspectorHandlers = {
    onCloseInspector: (cx) => this.dispatch({ type: "close-inspector" }, cx),
    onZoomMachine: this.universeHandlers.onZoomMachine,
    onZoomSystem: this.universeHandlers.onZoomSystem,
    onZoomPlanet: this.universeHandlers.onZoomPlanet,
    onSelectPlanet: this.universeHandlers.onSelectPlanet,
    onSelectExchange: this.universeHandlers.onSelectExchange,
    onSelectWorkstation: this.universeHandlers.onSelectWorkstation,
    onSelectIssue: this.factoryHandlers.onSelectIssue,
    onSelectStation: this.factoryHandlers.onSelectStation,
    onBackToStation: (factoryId, stationId, anchorCardId, cx) => this.dispatch({ type: "back-to-station", factoryId, stationId, anchorCardId }, cx),
    onJumpToIssue: this.universeHandlers.onJumpToIssue,
    onShowFamily: (epicNumber, cx) => this.dispatch({ type: "toggle-family", epicNumber }, cx),
    onPeekAgent: (body, _cx) => {
      if (!bodyActions(body, this.currentMode(), this.isReplaying()).peek.available) return;
      peekTerminal(body, this.modProps.overlay);
    },
    onAssistAgent: (body, _cx) => {
      if (!bodyActions(body, this.currentMode(), this.isReplaying()).assist.available) return;
      assistTerminal(body, this.modProps.overlay);
    },
    onFocusAgent: (body, _cx) => {
      if (!bodyActions(body, this.currentMode(), this.isReplaying()).focus.available) return;
      focusTerminal(body, this.modProps.overlay);
    },
    onTogglePinAgent: (body, cx) => {
      if (!bodyActions(body, this.currentMode(), this.isReplaying()).pin.availability.available) {
        return;
      }
      const result = pinTerminal(body);
      if (result.error === null) cx.notify();
    },
    onOpenExternalUrl: (url, cx) => {
      if (!externalUrlAction(url, this.currentMode(), this.isReplaying()).available) return;
      openExternalUrl(url, cx);
    },
    onToggleExpandedList: (key, cx) => this.dispatch({ type: "toggle-expanded-list", key }, cx)
  };
  secondaryHandlers = {
    onClickAgentRow: (bodyId, cx) => {
      const now = Date.now();
      if (this.lastAgentClick !== null && this.lastAgentClick.id === bodyId && now - this.lastAgentClick.atMs <= DOUBLE_CLICK_MS) {
        this.lastAgentClick = null;
        this.dispatch({ type: "zoom-body", bodyId }, cx);
      } else {
        this.lastAgentClick = { id: bodyId, atMs: now };
        this.dispatch({ type: "select-body", bodyId }, cx);
      }
    },
    onSelectEvent: (eventId, cx) => this.dispatch({ type: "select-event", eventId }, cx),
    onFilterEventKind: (kind, cx) => this.dispatch({ type: "filter-event-kind", kind }, cx)
  };
  init(_props, cx) {
    this.modProps = readModProps();
    this.nav = createInitialNavState(this.modProps);
    this.focusHandle = cx.focus_handle();
    if (!isChecking() && this.modProps.overlay !== null) {
      this.focusHandle.focus();
    }
    this.inspectorScrollHandle = ScrollHandle.new();
    this.laneScrollHandle = VirtualListScrollHandle.new();
    this.laneSearchInput = InputState.new({ placeholder: "Filter cards by #, title, or wait..." });
    this.laneSearchInput.on("change", (_e, innerCx) => {
      if (this.syncingFilterInput) return;
      const value = this.laneSearchInput?.value() ?? "";
      this.dispatch({ type: "set-lane-filter", value }, innerCx);
    });
    if (!isChecking()) {
      this.clockTask = cx.timer.every(15e3, (tickCx) => {
        if (!isWindowVisible()) return;
        this.nowMs = Date.now();
        tickCx.notify();
      });
    }
  }
  close(_cx) {
    if (this.clockTask !== null) {
      this.clockTask.cancel();
      this.clockTask = null;
    }
    this.inspectorScrollHandle?.release();
    this.inspectorScrollHandle = null;
    this.laneScrollHandle?.release();
    this.laneScrollHandle = null;
  }
  currentData() {
    if (this.nav.demoMode) {
      if (this.cachedDemoSnapshot !== null && this.cachedDemoIndex !== null) {
        return { snapshot: this.cachedDemoSnapshot, index: this.cachedDemoIndex };
      }
      const nextDemo = buildDemoSnapshot(this.nowMs);
      const nextIndex2 = indexSnapshot(nextDemo);
      this.cachedDemoSnapshot = nextDemo;
      this.cachedDemoIndex = nextIndex2;
      return { snapshot: nextDemo, index: nextIndex2 };
    }
    const input = readHerdrInput();
    if (this.cachedLiveInput !== null && this.cachedLiveSnapshot !== null && this.cachedLiveIndex !== null && sameLiveInput(this.cachedLiveInput, input)) {
      return { snapshot: this.cachedLiveSnapshot, index: this.cachedLiveIndex };
    }
    const nextLive = buildLiveSnapshot(input, this.nowMs);
    const nextIndex = indexSnapshot(nextLive);
    this.cachedLiveInput = input;
    this.cachedLiveSnapshot = nextLive;
    this.cachedLiveIndex = nextIndex;
    return { snapshot: nextLive, index: nextIndex };
  }
  currentMode() {
    return this.nav.demoMode ? "demo" : "live";
  }
  isReplaying() {
    return this.nav.replayEventId !== null;
  }
  syncFilterInput(nextFilter) {
    if (this.laneSearchInput === null) return;
    if (this.laneSearchInput.value() === nextFilter) return;
    this.syncingFilterInput = true;
    try {
      this.laneSearchInput.set_value(nextFilter);
    } finally {
      this.syncingFilterInput = false;
    }
  }
  syncLaneScroll(prev, next, index) {
    const prevKey = selectionSubjectKey(prev.selection);
    const nextKey = selectionSubjectKey(next.selection);
    const subjectChanged = prevKey !== nextKey;
    if (subjectChanged && next.selection.kind !== "none") {
      this.inspectorScrollHandle?.scroll_to_item(0);
    }
    if (next.selection.kind !== "station" && next.selection.kind !== "unclassified") {
      return;
    }
    const fIdx = index.factoryIndexById.get(next.selection.factoryId);
    if (!fIdx) return;
    const cards = next.selection.kind === "station" ? fIdx.cardsByStation.get(next.selection.stationId) ?? [] : fIdx.unclassifiedCards;
    if (next.laneScrollAnchorId !== null) {
      const anchorIdx = findLaneAnchorIndex(
        cards,
        next.laneFilter,
        next.laneScrollAnchorId,
        fIdx.cardSearchText
      );
      if (anchorIdx >= 0) {
        this.laneScrollHandle?.scroll_to_item(anchorIdx, "center");
        return;
      }
    }
    if (subjectChanged) {
      this.laneScrollHandle?.scroll_to_item(0, "top");
    }
  }
  dispatch(action, cx) {
    const { snapshot, index } = this.currentData();
    const prev = this.nav;
    const next = navigate(prev, action, snapshot, index);
    if (next === prev) return;
    this.nav = next;
    if (next.laneFilter !== prev.laneFilter) {
      this.syncFilterInput(next.laneFilter);
    }
    this.syncLaneScroll(prev, next, index);
    cx.notify();
  }
  handleKeyDown(event, cx) {
    if (!this.focusHandle?.is_focused()) {
      if (event.key === "escape") {
        this.laneSearchInput?.blur();
        this.focusHandle?.focus();
        cx.stop_propagation();
      }
      return;
    }
    if (event.key === "escape") {
      const { nextState, shouldCloseOverlay } = resolveEscape(this.nav);
      if (nextState !== this.nav) {
        this.nav = nextState;
        cx.notify();
      } else if (shouldCloseOverlay) {
        closeModOverlay(this.modProps.overlay);
      }
      return;
    }
    if (event.key === "backspace" && this.nav.history.length > 0) {
      this.dispatch({ type: "back" }, cx);
      return;
    }
    if (event.key === "1") {
      this.dispatch({ type: "switch-tab", tab: "universe" }, cx);
    } else if (event.key === "2") {
      this.dispatch({ type: "switch-tab", tab: "factories" }, cx);
    } else if (event.key === "3") {
      this.dispatch({ type: "switch-tab", tab: "agents" }, cx);
    } else if (event.key === "4") {
      this.dispatch({ type: "switch-tab", tab: "events" }, cx);
    } else if (event.key === "m") {
      this.dispatch({ type: "toggle-reduced-motion" }, cx);
    } else if (event.key === "[") {
      this.dispatch({ type: "step-peer", delta: -1 }, cx);
    } else if (event.key === "]") {
      this.dispatch({ type: "step-peer", delta: 1 }, cx);
    }
  }
  handleResize(rawW, rawH, cx) {
    if (rawW <= 0 || rawH <= 0) return;
    const prevNarrow = this.viewportWidth < NARROW_WINDOW_W;
    const nextNarrow = rawW < NARROW_WINDOW_W;
    const nextW = nextNarrow !== prevNarrow ? Math.round(rawW) : quantizeSize(rawW);
    const nextH = quantizeSize(rawH);
    if (nextNarrow !== prevNarrow || nextW !== this.viewportWidth || nextH !== this.viewportHeight) {
      this.viewportWidth = nextW;
      this.viewportHeight = nextH;
      cx.notify();
    }
  }
  render() {
    const t = uiTokens();
    const { snapshot, index } = this.currentData();
    const cam = cameraFields(this.nav.camera);
    const currentFactory = activeFactory(snapshot, index, cam.factoryId);
    const collapsedPhases = collapsedPhasesFor(this.nav, currentFactory);
    const expandedSet = new Set(this.nav.expandedLists);
    const isReplay = this.isReplaying();
    const modePresentation = shellModePresentation(snapshot.mode);
    const bodyActionsFor = (body) => bodyActions(body, snapshot.mode, isReplay);
    const attentionAssistFor = (bodyPresent) => attentionAssistAction(bodyPresent, snapshot.mode, isReplay);
    const externalUrlActionFor = (url) => externalUrlAction(url, snapshot.mode, isReplay);
    const inspectorOpen = this.nav.selection.kind !== "none";
    const budget = computeCanvasBudget(this.viewportWidth, this.viewportHeight, inspectorOpen);
    const { narrowWindow, canvasWidth, canvasHeight } = budget;
    const sky = computeSkyCover(this.viewportWidth, this.viewportHeight);
    const shellProps = {
      t,
      snapshot,
      index,
      tab: cam.tab,
      scale: cam.scale,
      scan: this.nav.scan,
      machineId: cam.machineId,
      systemId: cam.systemId,
      planetId: cam.planetId,
      factoryId: currentFactory?.id ?? null,
      canGoBack: this.nav.history.length > 0,
      isOverlay: this.modProps.overlay !== null,
      narrowWindow,
      inspectorOpen,
      replayEventId: this.nav.replayEventId,
      reducedMotion: this.nav.reducedMotion,
      modePresentation,
      nowMs: this.nowMs,
      handlers: this.shellHandlers
    };
    const isZoomedPlanet = cam.scale === "planet" && this.nav.selection.kind === "body" && this.nav.selection.bodyId === cam.planetId;
    const mainCanvas = cam.tab === "universe" ? renderUniverseCanvas({
      canvasWidth,
      canvasHeight,
      expandedLists: expandedSet,
      t,
      snapshot,
      index,
      scale: cam.scale,
      scan: this.nav.scan,
      machineId: cam.machineId,
      systemId: cam.systemId,
      planetId: cam.planetId,
      selection: this.nav.selection,
      reducedMotion: this.nav.reducedMotion,
      preferDirectoriesWhenEmpty: modePresentation.preferDirectoriesWhenEmpty,
      nowMs: this.nowMs,
      handlers: this.universeHandlers
    }) : cam.tab === "factories" ? renderFactoryCanvas({
      t,
      loadState: currentFactory !== null ? {
        kind: "ready",
        current: {
          factory: currentFactory,
          fetchedAtMs: currentFactory.refreshedAtMs
        }
      } : { kind: "never-loaded" },
      index,
      selection: this.nav.selection,
      collapsedPhases,
      focusedPhaseId: this.nav.focusedPhaseId,
      narrowBranch: this.nav.narrowFactoryBranch,
      familyEpicNumber: this.nav.familyEpicNumber,
      canvasWidth,
      nowMs: this.nowMs,
      handlers: this.factoryHandlers
    }) : cam.tab === "agents" ? renderAgentsTab(
      t,
      index,
      this.nav.selection,
      this.nowMs,
      this.secondaryHandlers,
      canvasWidth,
      canvasHeight
    ) : renderEventsTab(
      t,
      index,
      this.nav.selection,
      this.nav.eventFilter,
      this.nowMs,
      this.secondaryHandlers,
      canvasHeight
    );
    const inspector = this.laneSearchInput !== null ? renderInspector({
      t,
      snapshot,
      index,
      selection: this.nav.selection,
      bodyActionsFor,
      attentionAssistFor,
      externalUrlActionFor,
      isZoomed: isZoomedPlanet,
      nowMs: this.nowMs,
      canvasHeight,
      expandedLists: expandedSet,
      laneFilter: this.nav.laneFilter,
      laneSearchInput: this.laneSearchInput,
      inspectorScrollHandle: this.inspectorScrollHandle,
      laneScrollHandle: this.laneScrollHandle,
      familyEpicNumber: this.nav.familyEpicNumber,
      handlers: this.inspectorHandlers
    }) : null;
    return workspaceLayout({
      t,
      narrowWindow,
      skyZone: image3(ART.sky).absolute().left(sky.left).top(sky.top).w(sky.width).h(sky.height),
      topBarZone: renderTopBar(shellProps),
      railZone: renderLeftRail(shellProps),
      canvasZone: mainCanvas,
      inspectorZone: inspector,
      bottomBarZone: renderBottomBar(shellProps)
    }).id("spaces-plus-root").when(
      this.focusHandle !== null,
      (el) => this.focusHandle ? el.track_focus(this.focusHandle) : el
    ).on_key_down((e, cx) => this.handleKeyDown(e, cx)).on_size_change((size, cx) => this.handleResize(size.width, size.height, cx));
  }
};
export {
  SpacesPlus as default
};
