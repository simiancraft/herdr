// Built from TypeScript: edit src/mods/simian-space/main.ts, not this file.
// https://github.com/simiancraft/herdr

// src/mods/simian-space/main.ts
import { InputState, ScrollHandle, VirtualListScrollHandle } from "gpui-base";
import { View } from "gpui-kit";

// src/mods/simian-space/io/commands.ts
import { agents as agents2, closeOverlay, openOverlay, run, terminals as terminals2 } from "herdr";

// src/mods/simian-space/model/geometry.ts
var COLUMNS = ["carving", "delivery", "decisions"];
var MARGIN = 18;
var GAP = 34;
var FACTORY_DIAGRAM_PAD_X = 40;
var NARROW_DIAGRAM_BREAKPOINT_W = 760;
var STATION_LABEL_MIN_BUDGET_W = 220;
var STATION_GLYPH_SLOT_W = 20;
var MAX_STATION_GLYPHS = 7;
var VIEWPORT_BUCKET_PX = 32;
var EXACT_VIEWPORT_WIDTH_MAX = 1080;
var EXACT_VIEWPORT_HEIGHT_MAX = 560;
var RAIL_NAV_MIN_SLOT_W = 60;
var ASSIST_MAX_WIDTH = 780;
var ASSIST_MAX_HEIGHT = 520;
var ASSIST_MARGIN_X = 48;
var ASSIST_MARGIN_Y = 48;
var ASSIST_MIN_WIDTH = 480;
var ASSIST_MIN_HEIGHT = 300;
var ASSIST_WINDOW_SHARE = 0.9;
function isValidViewportSize(size) {
  return size !== null && size !== void 0 && Number.isFinite(size.width) && Number.isFinite(size.height) && size.width > 0 && size.height > 0;
}
function computeAssistOverlaySize(windowSize, paneSize) {
  if (isValidViewportSize(windowSize)) {
    const availW2 = Math.floor(windowSize.width) - ASSIST_MARGIN_X;
    const availH2 = Math.floor(windowSize.height) - ASSIST_MARGIN_Y;
    return {
      width: availW2 > 1 ? Math.min(ASSIST_MAX_WIDTH, availW2) : ASSIST_WINDOW_SHARE,
      height: availH2 > 1 ? Math.min(ASSIST_MAX_HEIGHT, availH2) : ASSIST_WINDOW_SHARE
    };
  }
  if (!isValidViewportSize(paneSize)) {
    return { width: ASSIST_WINDOW_SHARE, height: ASSIST_WINDOW_SHARE };
  }
  const availW = Math.floor(paneSize.width) - ASSIST_MARGIN_X;
  const availH = Math.floor(paneSize.height) - ASSIST_MARGIN_Y;
  const width = availW >= ASSIST_MIN_WIDTH ? Math.min(ASSIST_MAX_WIDTH, availW) : ASSIST_WINDOW_SHARE;
  const height = availH >= ASSIST_MIN_HEIGHT ? Math.min(ASSIST_MAX_HEIGHT, availH) : ASSIST_WINDOW_SHARE;
  return { width, height };
}
function railNavLayout(railWidth) {
  const inner = Math.max(0, Math.floor(railWidth) - 48);
  const fourSlot = Math.floor((inner - 12) / 4);
  if (fourSlot >= RAIL_NAV_MIN_SLOT_W) {
    return { columns: 4, slotWidth: fourSlot };
  }
  return { columns: 2, slotWidth: Math.floor((inner - 4) / 2) };
}
function quantizeViewport(rawW, rawH) {
  const safeW = Math.max(VIEWPORT_BUCKET_PX, Math.floor(rawW));
  const safeH = Math.max(VIEWPORT_BUCKET_PX, Math.floor(rawH));
  return {
    width: safeW < EXACT_VIEWPORT_WIDTH_MAX ? safeW : Math.floor(safeW / VIEWPORT_BUCKET_PX) * VIEWPORT_BUCKET_PX,
    height: safeH < EXACT_VIEWPORT_HEIGHT_MAX ? safeH : Math.floor(safeH / VIEWPORT_BUCKET_PX) * VIEWPORT_BUCKET_PX
  };
}
var SYSTEM_CARD_CHROME_W = 54;
var SYSTEM_MIN_FRAME_SIZE = 120;
var SYSTEM_MAX_FRAME_SIZE = 320;
var SYSTEM_MIN_CARD_W = SYSTEM_MIN_FRAME_SIZE + SYSTEM_CARD_CHROME_W;
var SYSTEM_ROW_SAFETY_MARGIN_W = 24;
var SYSTEM_INLINE_SHUTTLE_MIN_W = 900;
var SYSTEM_SHUTTLE_SLOT_W = 84;
function computeSystemPeerLayout(opts) {
  const peerCount = Math.max(0, Math.floor(opts.peerCount));
  const shuttleCount = Math.max(0, Math.floor(opts.shuttleCount ?? 0));
  const narrow = opts.canvasWidth < 740;
  const padX = narrow ? 16 : 20;
  const gap = narrow ? 10 : 14;
  const inlineShuttles = shuttleCount > 0 && opts.canvasWidth >= SYSTEM_INLINE_SHUTTLE_MIN_W;
  const effectiveShuttles = inlineShuttles ? shuttleCount : 0;
  const innerWidth = Math.max(
    SYSTEM_MIN_CARD_W,
    Math.floor(opts.canvasWidth) - padX * 2 - SYSTEM_ROW_SAFETY_MARGIN_W
  );
  if (peerCount === 0) {
    return {
      frameSize: 180,
      cardWidth: 180 + SYSTEM_CARD_CHROME_W,
      padX,
      gap,
      compactCard: false,
      inlineShuttles: false,
      columnsPerRow: 1,
      wrappedCount: 0
    };
  }
  const maxRowTarget = Math.min(4, peerCount);
  let columnsPerRow = 1;
  for (let cols = maxRowTarget; cols >= 1; cols -= 1) {
    const rowShuttles2 = Math.min(effectiveShuttles, Math.max(0, cols - 1));
    const neededMin = cols * SYSTEM_MIN_CARD_W + Math.max(0, cols - 1) * gap + rowShuttles2 * SYSTEM_SHUTTLE_SLOT_W;
    if (neededMin <= innerWidth) {
      columnsPerRow = cols;
      break;
    }
  }
  const rowShuttles = Math.min(effectiveShuttles, Math.max(0, columnsPerRow - 1));
  const widthForCards = innerWidth - Math.max(0, columnsPerRow - 1) * gap - rowShuttles * SYSTEM_SHUTTLE_SLOT_W;
  const maxCardWByWidth = Math.floor(widthForCards / columnsPerRow);
  const maxFrameByWidth = maxCardWByWidth - SYSTEM_CARD_CHROME_W;
  const maxFrameByHeight = Math.floor(opts.canvasHeight - 280);
  const frameSize = Math.max(
    SYSTEM_MIN_FRAME_SIZE,
    Math.min(
      SYSTEM_MAX_FRAME_SIZE,
      maxFrameByWidth,
      Math.max(SYSTEM_MIN_FRAME_SIZE, maxFrameByHeight)
    )
  );
  const cardWidth = frameSize + SYSTEM_CARD_CHROME_W;
  const wrappedCount = Math.max(0, peerCount - columnsPerRow);
  return {
    frameSize,
    cardWidth,
    padX,
    gap,
    compactCard: frameSize < 150,
    inlineShuttles,
    columnsPerRow,
    wrappedCount
  };
}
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
    const bBottom = b.top + b.height;
    if (a.top > bBottom) {
      const uphillX = ax + Math.round(w * 0.72);
      const adjacentUp = ![...boxes.values()].some(
        (o) => o.left === ax && o.top >= bBottom && o.top + o.height <= a.top
      );
      if (adjacentUp) {
        return [
          [uphillX, a.top],
          [uphillX, bBottom + 3]
        ];
      }
      const sign2 = a.column === "decisions" ? -1 : 1;
      const x3 = ax + (sign2 > 0 ? w : 0);
      const lane3 = x3 + sign2 * 12;
      const gapY = bBottom + Math.min(12, Math.floor(GAP / 2));
      return [
        [x3, ay],
        [lane3, ay],
        [lane3, gapY],
        [uphillX, gapY],
        [uphillX, bBottom + 3]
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
var MOON_BASE_THETA = -0.66;
var MOON_DIAMETER_CARD = 26;
var MOON_DIAMETER_ZOOM = 46;
var MOON_MARK_OVERHANG_PX = 4;
var MOON_CLEARANCE_PX = 4;
var HELPER_PILL_HEIGHT_PX = 21;
var HELPER_PILL_RESERVED_WIDTH_PX = 184;
var MOON_LAYOUT_CACHE_MAX = 128;
var MAX_ORBITAL_MOONS = 10;
var MOON_BADGE_RADIUS_PX = 7;
var MOON_BADGE_INSET_PX = 3;
var FULL_CIRCLE = Math.PI * 2;
var ARC_SAMPLES = 720;
var ROTATION_STEP_RAD = Math.PI / 360;
var moonLayoutCache = /* @__PURE__ */ new Map();
function freezeMoonLayout(layout) {
  const frozenPill = layout.pillRect !== null ? Object.freeze({ ...layout.pillRect }) : null;
  const frozenPositions = Object.freeze(layout.positions.map((p) => Object.freeze({ ...p })));
  return Object.freeze({
    diameter: layout.diameter,
    pillRect: frozenPill,
    positions: frozenPositions,
    mode: layout.mode
  });
}
function computeHelperPillRect(frameSize) {
  const safeFrame = Math.max(0, Math.round(frameSize));
  const width = Math.min(safeFrame, HELPER_PILL_RESERVED_WIDTH_PX);
  const height = Math.min(safeFrame, HELPER_PILL_HEIGHT_PX);
  return {
    left: safeFrame - width,
    top: safeFrame - height,
    right: safeFrame,
    bottom: safeFrame
  };
}
function moonPositionAt(frameSize, diameter, theta) {
  const radius = Math.max(0, (frameSize - diameter) / 2);
  return {
    left: Math.round(radius * (1 + Math.cos(theta))),
    top: Math.round(radius * (1 + Math.sin(theta))),
    theta
  };
}
function isMoonClearOfPill(pos, diameter, pill) {
  const horizClear = pos.left + diameter + MOON_MARK_OVERHANG_PX + MOON_CLEARANCE_PX <= pill.left || pos.left >= pill.right + MOON_CLEARANCE_PX;
  const vertClear = pos.top + diameter + MOON_CLEARANCE_PX <= pill.top || pos.top - MOON_MARK_OVERHANG_PX >= pill.bottom + MOON_CLEARANCE_PX;
  return horizClear || vertClear;
}
function areMoonsClearOfEachOther(a, b, diameter) {
  const half = diameter / 2;
  const ax = a.left + half;
  const ay = a.top + half;
  const bx = b.left + half;
  const by = b.top + half;
  if (Math.hypot(ax - bx, ay - by) < diameter + MOON_CLEARANCE_PX) {
    return false;
  }
  const aBadgeX = a.left + diameter - MOON_BADGE_INSET_PX;
  const aBadgeY = a.top + MOON_BADGE_INSET_PX;
  const bBadgeX = b.left + diameter - MOON_BADGE_INSET_PX;
  const bBadgeY = b.top + MOON_BADGE_INSET_PX;
  const badgeToMoonMin = MOON_BADGE_RADIUS_PX + half + MOON_CLEARANCE_PX;
  if (Math.hypot(aBadgeX - bx, aBadgeY - by) < badgeToMoonMin) {
    return false;
  }
  if (Math.hypot(bBadgeX - ax, bBadgeY - ay) < badgeToMoonMin) {
    return false;
  }
  if (Math.hypot(aBadgeX - bBadgeX, aBadgeY - bBadgeY) < MOON_BADGE_RADIUS_PX * 2 + MOON_CLEARANCE_PX) {
    return false;
  }
  return true;
}
function allPairsClear(positions, diameter) {
  for (let i = 0; i < positions.length; i += 1) {
    const a = positions[i];
    if (!a) continue;
    for (let j = i + 1; j < positions.length; j += 1) {
      const b = positions[j];
      if (b && !areMoonsClearOfEachOther(a, b, diameter)) {
        return false;
      }
    }
  }
  return true;
}
function positionsFit(positions, diameter, pill) {
  if (pill !== null) {
    for (const pos of positions) {
      if (!isMoonClearOfPill(pos, diameter, pill)) {
        return false;
      }
    }
  }
  return allPairsClear(positions, diameter);
}
function layoutPlanetMoons(opts) {
  const diameter = opts.scale === "zoom" ? MOON_DIAMETER_ZOOM : MOON_DIAMETER_CARD;
  const count = Math.min(MAX_ORBITAL_MOONS, Math.max(0, Math.floor(opts.moonCount)));
  const frameSize = count === 0 ? 0 : Math.max(diameter, Math.round(opts.frameSize));
  const hasPill = opts.hasHelperPill !== false;
  const cacheKey = `${frameSize}:${opts.scale}:${count}:${hasPill ? 1 : 0}`;
  const cached = moonLayoutCache.get(cacheKey);
  if (cached !== void 0) {
    return cached;
  }
  const computed = computePlanetMoons(frameSize, diameter, count, hasPill);
  const frozen = freezeMoonLayout(computed);
  if (moonLayoutCache.size >= MOON_LAYOUT_CACHE_MAX) {
    const oldestKey = moonLayoutCache.keys().next().value;
    if (oldestKey !== void 0) {
      moonLayoutCache.delete(oldestKey);
    }
  }
  moonLayoutCache.set(cacheKey, frozen);
  return frozen;
}
function computePlanetMoons(frameSize, diameter, count, hasPill) {
  if (count === 0) {
    return { diameter, pillRect: null, positions: [], mode: "default" };
  }
  const pillRect = hasPill ? computeHelperPillRect(frameSize) : null;
  const maxDelta = Math.PI / count;
  const maxSteps = Math.ceil(maxDelta / ROTATION_STEP_RAD);
  for (let step = 0; step <= maxSteps; step += 1) {
    const absDelta = Math.min(maxDelta, step * ROTATION_STEP_RAD);
    const deltas = step === 0 ? [0] : [-absDelta, absDelta];
    for (const delta of deltas) {
      const positions = [];
      for (let i = 0; i < count; i += 1) {
        positions.push(
          moonPositionAt(frameSize, diameter, MOON_BASE_THETA + delta + i * FULL_CIRCLE / count)
        );
      }
      if (positionsFit(positions, diameter, pillRect)) {
        return {
          diameter,
          pillRect,
          positions,
          mode: step === 0 ? "default" : "rotated"
        };
      }
    }
  }
  const clearFlags = [];
  for (let i = 0; i < ARC_SAMPLES; i += 1) {
    const theta = i * FULL_CIRCLE / ARC_SAMPLES;
    const pos = moonPositionAt(frameSize, diameter, theta);
    clearFlags.push(pillRect === null || isMoonClearOfPill(pos, diameter, pillRect));
  }
  let bestStart = -1;
  let bestLen = 0;
  for (let i = 0; i < ARC_SAMPLES; i += 1) {
    if (clearFlags[i] && !clearFlags[(i - 1 + ARC_SAMPLES) % ARC_SAMPLES]) {
      let len = 0;
      while (len < ARC_SAMPLES && clearFlags[(i + len) % ARC_SAMPLES]) {
        len += 1;
      }
      if (len > bestLen) {
        bestLen = len;
        bestStart = i;
      }
    }
  }
  if (bestLen === 0 && clearFlags[0]) {
    bestStart = 0;
    bestLen = ARC_SAMPLES;
  }
  if (bestLen > 0) {
    const startRad = bestStart * FULL_CIRCLE / ARC_SAMPLES;
    const spanRad = (bestLen - 1) * FULL_CIRCLE / ARC_SAMPLES;
    for (let k = count; k >= 1; k -= 1) {
      const positions = [];
      for (let i = 0; i < k; i += 1) {
        const theta = k === 1 ? startRad + spanRad / 2 : startRad + i * spanRad / (k - 1);
        positions.push(moonPositionAt(frameSize, diameter, theta));
      }
      if (positionsFit(positions, diameter, pillRect)) {
        return { diameter, pillRect, positions, mode: "arc" };
      }
    }
  }
  return { diameter, pillRect, positions: [], mode: "arc" };
}
function selectOrbitalMoons(moons, maxCount, isPriority, isSelected) {
  const limit = Math.max(0, Math.floor(maxCount));
  if (limit === 0 || moons.length === 0) return [];
  if (moons.length <= limit) return [...moons];
  const picked = /* @__PURE__ */ new Set();
  const addMatching = (pred) => {
    for (let i = 0; i < moons.length && picked.size < limit; i += 1) {
      if (picked.has(i)) continue;
      const item = moons[i];
      if (item !== void 0 && pred(item)) {
        picked.add(i);
      }
    }
  };
  if (isSelected) addMatching(isSelected);
  addMatching(isPriority);
  addMatching(() => true);
  const orderedIndices = [...picked].sort((a, b) => a - b);
  const result = [];
  for (const idx of orderedIndices) {
    const item = moons[idx];
    if (item !== void 0) result.push(item);
  }
  return result;
}

// src/mods/simian-space/model/guards.ts
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function readTrimmedNonEmpty(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
function isNonNegativeSafeInt(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
function isPositiveSafeInt(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

// src/mods/simian-space/model/time.ts
var MAX_VALID_EPOCH_MS = 864e13;
function isValidEpochMs(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_VALID_EPOCH_MS;
}

// src/mods/simian-space/model/live/parse.ts
function readNonBlankString(record, key) {
  const value = record[key];
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}
function readTrimmedString(record, key) {
  return readTrimmedNonEmpty(record[key]);
}
function readEpochMs(record, key) {
  const value = record[key];
  return isValidEpochMs(value) ? value : null;
}
function parseAgentStatus(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed === "working" || trimmed === "blocked" || trimmed === "done" || trimmed === "idle" || trimmed === "error" || trimmed === "unknown") {
    return trimmed;
  }
  return "unknown";
}
function parseBlockedKind(value) {
  if (value === "permission" || value === "question" || value === "auth") {
    return value;
  }
  return null;
}
function parseTerminalState(value) {
  if (typeof value !== "string") return "unknown";
  const trimmed = value.trim();
  if (trimmed === "live" || trimmed === "finished") {
    return trimmed;
  }
  return "unknown";
}
function isLiveTerminalState(state) {
  return state === "live";
}
function parseRawMachine(entry) {
  if (!isRecord(entry)) return null;
  const rawLayout = readTrimmedString(entry, "layout");
  if (rawLayout === null) return null;
  const layout = rawLayout === "loading" || rawLayout === "ready" || rawLayout === "unavailable" ? rawLayout : "unknown";
  const rawName = entry.name;
  let name;
  if (rawName === null || rawName === void 0) {
    name = null;
  } else if (typeof rawName === "string") {
    const trimmed = rawName.trim();
    name = trimmed.length > 0 ? trimmed : null;
  } else {
    return null;
  }
  return { name, layout };
}
function parseRawSpace(entry) {
  if (!isRecord(entry)) return null;
  const id = readTrimmedString(entry, "id");
  if (id === null) return null;
  const rawMachine = entry.machine;
  let machine;
  if (rawMachine === null || rawMachine === void 0) {
    machine = null;
  } else if (typeof rawMachine === "string") {
    const trimmed = rawMachine.trim();
    machine = trimmed.length > 0 ? trimmed : null;
  } else {
    return null;
  }
  return {
    id,
    name: readTrimmedString(entry, "name") ?? id,
    named: entry.named === true,
    folder: readNonBlankString(entry, "folder"),
    machine,
    branch: readTrimmedString(entry, "branch"),
    active: entry.active === true
  };
}
function parseRawPane(entry) {
  if (!isRecord(entry)) return null;
  const pane = readTrimmedString(entry, "pane");
  if (pane === null) return null;
  return {
    pane,
    terminal: readTrimmedString(entry, "terminal"),
    tab: readTrimmedString(entry, "tab") ?? "",
    title: readTrimmedString(entry, "title"),
    name: readTrimmedString(entry, "name"),
    cwd: readNonBlankString(entry, "cwd"),
    branch: readTrimmedString(entry, "branch"),
    focused: entry.focused === true
  };
}
function parseRawAgent(entry) {
  if (!isRecord(entry)) return null;
  const address = readTrimmedString(entry, "address");
  if (address === null) return null;
  const status = parseAgentStatus(entry.status);
  if (status === null) return null;
  return {
    address,
    pane: readTrimmedString(entry, "pane"),
    space: readTrimmedString(entry, "space"),
    tab: readTrimmedString(entry, "tab"),
    status,
    sinceMs: readEpochMs(entry, "since"),
    app: readTrimmedString(entry, "app"),
    programName: extractProgramName(entry.program),
    title: readTrimmedString(entry, "title"),
    paneName: readTrimmedString(entry, "pane_name"),
    pinned: entry.pinned === true,
    focused: entry.focused === true
  };
}
function classifyTerminalInInput(address, rawTerminals, rawAgents) {
  for (const term of rawTerminals) {
    if (term.address === address) {
      if (isLiveTerminalState(term.state)) return "live";
      if (term.state === "finished") return "finished";
      return "unrecognized-state";
    }
  }
  for (const agent of rawAgents) {
    if (agent.address === address) {
      return "live";
    }
  }
  return "not-listed";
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
  const reportObj = isRecord(entry.report) ? entry.report : null;
  const foregroundObj = isRecord(entry.foreground) ? entry.foreground : null;
  const status = parseAgentStatus(entry.status) ?? (reportObj !== null ? parseAgentStatus(reportObj.state) : null);
  const app = reportObj !== null ? readTrimmedString(reportObj, "app") : null;
  const statusMessage = reportObj !== null ? readTrimmedString(reportObj, "msg") : null;
  const blockedKind = reportObj !== null ? parseBlockedKind(reportObj.kind) : null;
  const statusMs = readEpochMs(entry, "status_ms");
  const reportedTitle = reportObj !== null ? readTrimmedString(reportObj, "title") : null;
  const argv = parseStringArray(entry.argv);
  const foregroundArgv = foregroundObj !== null ? parseStringArray(foregroundObj.argv) : [];
  const cwd = readNonBlankString(entry, "cwd");
  const foregroundCwd = foregroundObj !== null ? readNonBlankString(foregroundObj, "cwd") : null;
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
    argv,
    foregroundArgv
  };
}

// src/mods/simian-space/io/herdr.ts
import { agents, checking, window as herdrWindow, machines, panes, spaces, terminals } from "herdr";
function collectParsed(rawStore, parse) {
  if (!Array.isArray(rawStore)) return [];
  const out = [];
  for (const entry of rawStore) {
    const parsed = parse(entry);
    if (parsed !== null) {
      out.push(parsed);
    }
  }
  return out;
}
function isChecking(deps) {
  return (deps?.checking ?? checking)();
}
function isWindowVisible(deps) {
  return (deps?.window ?? herdrWindow)()?.visible !== false;
}
function readGlobalHostWindow() {
  const root = globalThis;
  return isRecord(root) ? root.window : void 0;
}
function readWindowViewportSize(hostWindow = readGlobalHostWindow()) {
  if (!isRecord(hostWindow)) return null;
  const viewportSizeFn = hostWindow.viewport_size;
  if (typeof viewportSizeFn !== "function") return null;
  let raw;
  try {
    raw = Reflect.apply(viewportSizeFn, hostWindow, []);
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  const width = raw.width;
  const height = raw.height;
  if (typeof width !== "number" || typeof height !== "number" || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}
function readHerdrInput(deps) {
  const readMachines = deps?.machines ?? machines;
  const readSpaces = deps?.spaces ?? spaces;
  const readAgents = deps?.agents ?? agents;
  const readPanes = deps?.panes ?? panes;
  const readTerminals = deps?.terminals ?? terminals;
  return {
    machines: collectParsed(readMachines(), parseRawMachine),
    spaces: collectParsed(readSpaces(), parseRawSpace),
    agents: collectParsed(readAgents(), parseRawAgent),
    panes: collectParsed(readPanes(), parseRawPane),
    terminals: collectParsed(readTerminals(), parseRawTerminal)
  };
}

// src/mods/simian-space/io/commands.ts
var HTTP_URL_PREFIX = /^https?:\/\//i;
var ERROR_PIN_UNAVAILABLE = "Pinned state unavailable for this terminal";
var ERROR_INVALID_URL = "URL must start with http:// or https://";
var ERROR_TERMINAL_NOT_RUNNING = "This terminal is no longer running.";
var ERROR_TERMINAL_STATE_UNRECOGNIZED = "Terminal state unrecognized. Nothing ran.";
var ERROR_TERMINAL_NOT_LISTED = "Herdr no longer lists this terminal.";
var PRECHECK_ERROR_MESSAGE = {
  finished: ERROR_TERMINAL_NOT_RUNNING,
  "unrecognized-state": ERROR_TERMINAL_STATE_UNRECOGNIZED,
  "not-listed": ERROR_TERMINAL_NOT_LISTED
};
function errorMessage(err) {
  if (err instanceof Error && err.message.length > 0) return err.message;
  if (typeof err === "string" && err.length > 0) return err;
  return String(err);
}
function closeIfPresent(overlayId, closeFn) {
  if (overlayId !== null && overlayId.length > 0) {
    closeFn(overlayId);
  }
}
function checkTerminalStatus(address, readTerminals, readAgents) {
  const parsedTerminals = [];
  let seenInTerminals = false;
  for (const entry of readTerminals()) {
    const parsed = parseRawTerminal(entry);
    if (parsed !== null) {
      parsedTerminals.push(parsed);
      if (parsed.address === address) {
        seenInTerminals = true;
      }
    }
  }
  if (seenInTerminals) {
    return classifyTerminalInInput(address, parsedTerminals, []);
  }
  const parsedAgents = [];
  for (const entry of readAgents()) {
    const parsed = parseRawAgent(entry);
    if (parsed !== null) {
      parsedAgents.push(parsed);
    }
  }
  return classifyTerminalInInput(address, parsedTerminals, parsedAgents);
}
function precheckFailureResult(reason) {
  return {
    data: null,
    error: PRECHECK_ERROR_MESSAGE[reason],
    standalone: true,
    precheckFailure: reason
  };
}
function formatCommandErrorNotice(actionLabel, result) {
  if (result.error === null) return null;
  return result.standalone === true ? result.error : `${actionLabel} failed: ${result.error}`;
}
function closeModOverlay(overlayId, deps) {
  if (overlayId === null || overlayId.length === 0) {
    return { data: false, error: null };
  }
  try {
    (deps?.closeOverlay ?? closeOverlay)(overlayId);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}
function peekTerminal(body, overlayId, deps) {
  try {
    const status = checkTerminalStatus(
      body.address,
      deps?.terminals ?? terminals2,
      deps?.agents ?? agents2
    );
    if (status !== "live") {
      return precheckFailureResult(status);
    }
    (deps?.run ?? run)("terminal.peek", { terminal: body.address });
    closeIfPresent(overlayId, deps?.closeOverlay ?? closeOverlay);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}
function assistTerminal(body, overlayId, viewport, deps) {
  try {
    const status = checkTerminalStatus(
      body.address,
      deps?.terminals ?? terminals2,
      deps?.agents ?? agents2
    );
    if (status !== "live") {
      return precheckFailureResult(status);
    }
    const windowSize = (deps?.readWindowViewport ?? readWindowViewportSize)();
    const { width, height } = computeAssistOverlaySize(windowSize, viewport);
    (deps?.openOverlay ?? openOverlay)({
      kind: "window",
      key: `simian-space-assist-${body.address}`,
      width,
      height,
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
    closeIfPresent(overlayId, deps?.closeOverlay ?? closeOverlay);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}
function focusTerminal(body, overlayId, deps) {
  try {
    const status = checkTerminalStatus(
      body.address,
      deps?.terminals ?? terminals2,
      deps?.agents ?? agents2
    );
    if (status !== "live") {
      return precheckFailureResult(status);
    }
    const runFn = deps?.run ?? run;
    if (body.paneId !== null) {
      runFn("agent.focus", { terminal: body.address });
    } else {
      runFn("terminal.peek", { terminal: body.address });
    }
    closeIfPresent(overlayId, deps?.closeOverlay ?? closeOverlay);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: errorMessage(err) };
  }
}
function pinTerminal(body, deps) {
  if (body.pinned === null) {
    return { data: null, error: ERROR_PIN_UNAVAILABLE };
  }
  try {
    const status = checkTerminalStatus(
      body.address,
      deps?.terminals ?? terminals2,
      deps?.agents ?? agents2
    );
    if (status !== "live") {
      return precheckFailureResult(status);
    }
    (deps?.run ?? run)("terminal.pin", { terminal: body.address, pinned: !body.pinned });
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

// src/mods/simian-space/model/actions.ts
var DEMO_UNAVAILABLE_REASON = "Unavailable in synthetic demo mode";
function actionTooltip(state) {
  return state.available ? state.tooltip : state.reason;
}
function bodyActions(body, mode, isReplay) {
  const isDemo = mode === "demo";
  const peek = isDemo ? { available: false, reason: DEMO_UNAVAILABLE_REASON } : isReplay ? { available: false, reason: "Return to Live before peeking at a terminal" } : { available: true, tooltip: "Temporarily peek at this live terminal" };
  const assist = isDemo ? { available: false, reason: DEMO_UNAVAILABLE_REASON } : isReplay ? { available: false, reason: "Return to Live before assisting a terminal" } : { available: true, tooltip: "Open live terminal window over scene to respond" };
  const focus = isDemo ? { available: false, reason: DEMO_UNAVAILABLE_REASON } : isReplay ? { available: false, reason: "Return to Live before focusing an agent" } : body.paneId === null ? {
    available: false,
    reason: body.role === "moon" ? "Moon has no pane; use Peek or Assist" : "Agent has no pane; use Peek or Assist"
  } : { available: true, tooltip: "Focus this agent in its workspace" };
  const pinAvailability = isDemo ? { available: false, reason: DEMO_UNAVAILABLE_REASON } : isReplay ? { available: false, reason: "Return to Live before pinning an agent" } : body.pinned === null ? { available: false, reason: "Pin state not reported by Herdr." } : { available: true, tooltip: "Pin agent to top of agent lists" };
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

// src/mods/simian-space/model/factory/routes.ts
var STATION_ROLE_MAP = /* @__PURE__ */ new Map([
  ["work", "work"],
  ["decision", "decision"],
  ["parked", "parked"],
  ["dlq", "dlq"],
  ["done", "done"],
  ["unknown", "unknown"]
]);
function parseBlueprintRole(value) {
  return typeof value === "string" ? STATION_ROLE_MAP.get(value) ?? "unknown" : "unknown";
}
function sanitizeBlueprintEdges(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const from = readTrimmedNonEmpty(entry.from);
    const to = readTrimmedNonEmpty(entry.to);
    const event = readTrimmedNonEmpty(entry.event);
    if (from === null || to === null || event === null) continue;
    const guard = readTrimmedNonEmpty(entry.guard);
    out.push({ from, to, event, guard });
  }
  return out;
}
function sanitizeBlueprint(raw) {
  if (!isRecord(raw)) {
    return {
      source: { machine: "", lanes: "" },
      contentDigest: "",
      phases: [],
      lanes: [],
      edges: [],
      globalEdges: []
    };
  }
  const rawSource = isRecord(raw.source) ? raw.source : null;
  const source = {
    machine: rawSource !== null && typeof rawSource.machine === "string" ? rawSource.machine : "",
    lanes: rawSource !== null && typeof rawSource.lanes === "string" ? rawSource.lanes : ""
  };
  const contentDigest = typeof raw.contentDigest === "string" ? raw.contentDigest : "";
  const phases = [];
  const seenPhaseKeys = /* @__PURE__ */ new Set();
  if (Array.isArray(raw.phases)) {
    for (const entry of raw.phases) {
      if (!isRecord(entry)) continue;
      const key = readTrimmedNonEmpty(entry.key);
      if (key === null || seenPhaseKeys.has(key)) continue;
      seenPhaseKeys.add(key);
      phases.push({
        key,
        label: readTrimmedNonEmpty(entry.label) ?? key,
        emoji: typeof entry.emoji === "string" ? entry.emoji : "",
        color: typeof entry.color === "string" ? entry.color : ""
      });
    }
  }
  const lanes = [];
  const seenLaneKeys = /* @__PURE__ */ new Set();
  if (Array.isArray(raw.lanes)) {
    for (const entry of raw.lanes) {
      if (!isRecord(entry)) continue;
      const key = readTrimmedNonEmpty(entry.key);
      const phase = readTrimmedNonEmpty(entry.phase);
      const name = readTrimmedNonEmpty(entry.name);
      if (key === null || phase === null || name === null || seenLaneKeys.has(key)) continue;
      seenLaneKeys.add(key);
      lanes.push({
        key,
        phase,
        name,
        label: readTrimmedNonEmpty(entry.label) ?? name,
        state: typeof entry.state === "string" ? entry.state : "",
        role: parseBlueprintRole(entry.role)
      });
    }
  }
  return {
    source,
    contentDigest,
    phases,
    lanes,
    edges: sanitizeBlueprintEdges(raw.edges),
    globalEdges: sanitizeBlueprintEdges(raw.globalEdges)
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
function isReviewReworkExit(fromPhaseId, toPhaseId) {
  return fromPhaseId === "phase-review" && (toPhaseId === "phase-work" || toPhaseId === "phase-build");
}
var RIGHT_COLUMN_ORDER = /* @__PURE__ */ new Map([
  ["phase-human", 0],
  ["phase-panel", 1],
  ["phase-dead-letters", 2]
]);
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
    const rankA = RIGHT_COLUMN_ORDER.get(a.id) ?? 100;
    const rankB = RIGHT_COLUMN_ORDER.get(b.id) ?? 100;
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
      subdued: b.allUnavailable,
      ...isReviewReworkExit(b.from, b.to) ? { rework: true } : {}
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
      subdued: b.allUnavailable,
      ...isReviewReworkExit(b.from, b.to) ? { rework: true } : {}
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

// src/mods/simian-space/model/nav/state.ts
var MAX_HISTORY_ENTRIES = 40;
var MAX_ATTENTION_ITEMS = 12;
var ATTENTION_INTRO_OVERHEAD_PX = 74;
var EMPTY_PHASE_SET = /* @__PURE__ */ new Set();
function readCollapsedPhases(byFactory, factoryId) {
  return Object.hasOwn(byFactory, factoryId) ? byFactory[factoryId] : void 0;
}
function cloneCollapsedPhases(byFactory) {
  const copy = {};
  for (const [factoryId, phaseIds] of Object.entries(byFactory)) {
    Object.defineProperty(copy, factoryId, {
      value: [...phaseIds],
      enumerable: true,
      writable: true,
      configurable: true
    });
  }
  return copy;
}
function makeHistoryEntry(state, laneScrollAnchorOverride, inspectorScrollIndexOverride, attentionScrollAnchorOverride) {
  return {
    camera: state.camera,
    scan: state.scan,
    selection: state.selection,
    familyKey: state.familyKey,
    laneFilter: state.laneFilter,
    laneScrollAnchorId: laneScrollAnchorOverride !== void 0 ? laneScrollAnchorOverride : state.laneScrollAnchorId,
    inspectorScrollIndex: inspectorScrollIndexOverride !== void 0 ? inspectorScrollIndexOverride : state.inspectorScrollIndex,
    attentionScrollAnchor: attentionScrollAnchorOverride !== void 0 ? attentionScrollAnchorOverride : null,
    narrowFactoryBranch: state.narrowFactoryBranch,
    focusedPhaseId: state.focusedPhaseId,
    eventFilter: state.eventFilter,
    collapsedPhasesByFactory: cloneCollapsedPhases(state.collapsedPhasesByFactory)
  };
}
function pushHistory(state, laneScrollAnchorOverride, inspectorScrollIndexOverride, attentionScrollAnchorOverride) {
  const next = [
    ...state.history,
    makeHistoryEntry(
      state,
      laneScrollAnchorOverride,
      inspectorScrollIndexOverride,
      attentionScrollAnchorOverride
    )
  ];
  if (next.length > MAX_HISTORY_ENTRIES) {
    return next.slice(next.length - MAX_HISTORY_ENTRIES);
  }
  return next;
}
function captureAttentionScrollAnchor(addresses, clickedAddress, scroll, visibleCount, expanded = false) {
  if (addresses.length === 0) return null;
  const renderedCount = Math.min(
    addresses.length,
    Math.max(1, visibleCount !== void 0 ? Math.floor(visibleCount) : addresses.length)
  );
  const clickedIdx = clickedAddress !== null ? addresses.indexOf(clickedAddress) : -1;
  let anchorIdx = Math.max(clickedIdx, 0);
  let visibleSpan = 0;
  let atEnd = false;
  if (scroll !== null && scroll.contentHeight > 0 && Number.isFinite(scroll.offsetY)) {
    const hasViewport = Number.isFinite(scroll.viewportHeight) && scroll.viewportHeight > 0;
    atEnd = hasViewport && scroll.offsetY + scroll.viewportHeight >= scroll.contentHeight - 1;
    const listHeight = Math.max(1, scroll.contentHeight - ATTENTION_INTRO_OVERHEAD_PX);
    const avgCardHeight = listHeight / renderedCount;
    const scrolledPastIntro = Math.max(0, scroll.offsetY - ATTENTION_INTRO_OVERHEAD_PX);
    const estimatedFirst = Math.min(
      renderedCount - 1,
      Math.max(0, Math.floor((scrolledPastIntro + avgCardHeight * 0.25) / avgCardHeight))
    );
    anchorIdx = clickedIdx >= 0 ? Math.min(estimatedFirst, clickedIdx) : estimatedFirst;
    if (hasViewport) {
      const bottomPastIntro = Math.max(
        0,
        scroll.offsetY + scroll.viewportHeight - ATTENTION_INTRO_OVERHEAD_PX
      );
      const estimatedLastFull = Math.min(
        renderedCount - 1,
        Math.max(anchorIdx, Math.floor(bottomPastIntro / avgCardHeight) - 1)
      );
      const effectiveLast = clickedIdx >= 0 ? Math.max(estimatedLastFull, clickedIdx) : estimatedLastFull;
      visibleSpan = Math.max(0, effectiveLast - anchorIdx);
    }
  }
  const anchorAddress = addresses[anchorIdx];
  if (anchorAddress === void 0) return null;
  return {
    anchorAddress,
    previousAddresses: [...addresses],
    inspectedAddress: clickedAddress,
    visibleSpan,
    atEnd,
    expanded: expanded || renderedCount > MAX_ATTENTION_ITEMS
  };
}
function resolveAttentionAnchorIndex(anchor, currentAddresses) {
  if (anchor === null || currentAddresses.length === 0) return null;
  const currentIndexByAddress = /* @__PURE__ */ new Map();
  for (let i = 0; i < currentAddresses.length; i += 1) {
    const addr = currentAddresses[i];
    if (addr !== void 0 && !currentIndexByAddress.has(addr)) {
      currentIndexByAddress.set(addr, i);
    }
  }
  const direct = currentIndexByAddress.get(anchor.anchorAddress);
  if (direct !== void 0) return direct;
  const anchorPrevIdx = anchor.previousAddresses.indexOf(anchor.anchorAddress);
  if (anchorPrevIdx < 0) return null;
  for (let i = anchorPrevIdx + 1; i < anchor.previousAddresses.length; i += 1) {
    const candidate = anchor.previousAddresses[i];
    if (candidate === void 0) continue;
    const found = currentIndexByAddress.get(candidate);
    if (found !== void 0) return found;
  }
  for (let i = anchorPrevIdx - 1; i >= 0; i -= 1) {
    const candidate = anchor.previousAddresses[i];
    if (candidate === void 0) continue;
    const found = currentIndexByAddress.get(candidate);
    if (found !== void 0) return found;
  }
  return null;
}
function attentionCardChildIndex(itemIndex) {
  return itemIndex <= 0 ? 0 : itemIndex + 1;
}
function resolveAttentionScrollRestore(anchor, currentAddresses) {
  if (anchor === null || currentAddresses.length === 0) return null;
  const anchorIdx = resolveAttentionAnchorIndex(anchor, currentAddresses);
  if (anchorIdx === null) return null;
  const inspectedIdx = anchor.inspectedAddress !== null ? currentAddresses.indexOf(anchor.inspectedAddress) : -1;
  const maxItemIdx = currentAddresses.length - 1;
  let revealItemIdx = Math.min(maxItemIdx, anchorIdx + Math.max(0, anchor.visibleSpan));
  if (inspectedIdx >= 0 && revealItemIdx < inspectedIdx) {
    revealItemIdx = inspectedIdx;
  }
  const hasToggle = currentAddresses.length > MAX_ATTENTION_ITEMS;
  const expandAttention = hasToggle && (anchor.expanded || anchorIdx >= MAX_ATTENTION_ITEMS || revealItemIdx >= MAX_ATTENTION_ITEMS);
  const visibleCount = expandAttention ? currentAddresses.length : Math.min(currentAddresses.length, MAX_ATTENTION_ITEMS);
  if (anchor.atEnd && (anchor.expanded || !expandAttention)) {
    return {
      childIndex: hasToggle ? visibleCount + 1 : visibleCount,
      expandAttention
    };
  }
  return {
    childIndex: attentionCardChildIndex(revealItemIdx),
    expandAttention
  };
}
function isListInspectorOpen(state) {
  if (state.camera.tab === "agents" && state.selection.kind === "body") return true;
  if (state.camera.tab === "events" && state.selection.kind === "event") return true;
  if (state.selection.kind === "attention") return true;
  return false;
}
function canNavigateBack(state) {
  return isListInspectorOpen(state) || state.history.length > 0;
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
    familyKey: null,
    laneFilter: "",
    laneScrollAnchorId: null,
    inspectorScrollIndex: null,
    stationExitStart: 0,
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
    case "decisions":
      return `decisions:${selection.factoryId}`;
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
  const recorded = readCollapsedPhases(state.collapsedPhasesByFactory, factory.id);
  if (recorded !== void 0) {
    return new Set(recorded);
  }
  return defaultCollapsedPhases(factory);
}
function resolveEscape(state) {
  if (state.replayEventId !== null) {
    const closingEvent = state.selection.kind === "event";
    return {
      nextState: {
        ...state,
        replayEventId: null,
        selection: closingEvent ? { kind: "none" } : state.selection,
        expandedLists: closingEvent ? state.expandedLists.filter((key) => !isInspectorExpandedKey(key)) : state.expandedLists
      },
      shouldCloseOverlay: false
    };
  }
  if (state.selection.kind !== "none") {
    return {
      nextState: {
        ...state,
        selection: { kind: "none" },
        stationExitStart: 0,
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

// src/mods/simian-space/model/family.ts
function cardRefKey(repository, number) {
  if (number === null) return null;
  const repo = repository?.trim().toLowerCase() ?? "";
  return repo.length > 0 ? `${repo}#${number}` : `#${number}`;
}
function cardIdentityKey(card) {
  return cardRefKey(card.repository, card.number);
}
function cardParentKey(card) {
  return cardRefKey(card.parentRepository, card.parentNumber);
}
function parseCardRefKey(key) {
  const trimmed = key.trim();
  const hash = trimmed.lastIndexOf("#");
  if (hash < 0) return { repository: null, number: null };
  const repoPart = trimmed.slice(0, hash).trim();
  const numPart = Number(trimmed.slice(hash + 1));
  return {
    repository: repoPart.length > 0 ? repoPart : null,
    number: Number.isInteger(numPart) ? numPart : null
  };
}
function formatCardRefLabel(key, currentRepository, ambiguousNumbers) {
  const { repository, number } = parseCardRefKey(key);
  if (number === null) return key;
  const current = currentRepository?.trim().toLowerCase() ?? "";
  if (repository !== null && (repository.toLowerCase() !== current || (ambiguousNumbers?.has(number) ?? false))) {
    return `${repository}#${number}`;
  }
  return `#${number}`;
}
var COMPACT_FAMILY_BANNER_MAX_W = 600;
function isCompactFamilyBanner(canvasWidth) {
  return canvasWidth < COMPACT_FAMILY_BANNER_MAX_W;
}
function formatFamilyBannerText(family, currentRepository, ambiguousNumbers, compact = false) {
  const count = family.childIssueIds.length;
  const childWord = count === 1 ? "child" : "children";
  const ref = formatCardRefLabel(family.familyKey, currentRepository, ambiguousNumbers);
  if (compact) {
    return `⑂ Parent ${ref} · ${count} ${childWord}`;
  }
  return `⑂ Family filter · Parent ${ref} (${count} ${childWord} highlighted; unrelated work dimmed)`;
}
function formatFamilyBadgeText(hasParent, childCount) {
  if (!hasParent && childCount <= 0) return null;
  if (hasParent && childCount > 0) return `⑂ parent + ${childCount}`;
  if (hasParent) return "⑂ parent";
  return `⑂ ${childCount}`;
}
function resolveCardBlockers(card, cardByKey, ambiguousNumbers) {
  const shownCount = card.blockedByKeys.length;
  const totalReported = card.blockedByTotal !== null && Number.isInteger(card.blockedByTotal) && card.blockedByTotal >= 0 ? card.blockedByTotal : null;
  if (shownCount === 0 && (totalReported === null || totalReported === 0)) {
    return null;
  }
  const entries = card.blockedByKeys.map((key) => {
    const normalized = key.trim().toLowerCase();
    const blockerCard = cardByKey.get(normalized) ?? null;
    if (blockerCard !== null) {
      const displayKey = blockerCard.number !== null && blockerCard.repository !== null ? `${blockerCard.repository}#${blockerCard.number}` : key;
      const stateLabel = blockerCard.trackerState === "open" ? "Open" : blockerCard.trackerState === "closed" ? "Closed" : null;
      return {
        kind: "card",
        key: normalized,
        label: formatCardRefLabel(displayKey, card.repository, ambiguousNumbers),
        card: blockerCard,
        stateLabel
      };
    }
    return {
      kind: "off-board",
      key: normalized,
      label: formatCardRefLabel(key, card.repository, ambiguousNumbers)
    };
  });
  const truncated = totalReported !== null && totalReported > shownCount;
  let countLabel;
  if (truncated) {
    countLabel = `showing ${shownCount} of ${totalReported}`;
  } else if (totalReported !== null && totalReported === shownCount) {
    countLabel = String(totalReported);
  } else {
    countLabel = `${shownCount} shown`;
  }
  return {
    entries,
    countLabel,
    truncated,
    totalReported
  };
}
function computeFamily(factory, familyKey) {
  const normalizedKey = familyKey.trim().toLowerCase();
  const parsedRef = parseCardRefKey(normalizedKey);
  const parentCard = factory.cards.find((card) => cardIdentityKey(card) === normalizedKey) ?? null;
  const parentIssueId = parentCard ? parentCard.id : null;
  const parentStationId = parentCard ? parentCard.stationId : null;
  const parentChildKeys = new Set(
    parentCard ? parentCard.childKeys.map((k) => k.trim().toLowerCase()) : []
  );
  const childIssueIds = [];
  const childIssueIdSet = /* @__PURE__ */ new Set();
  const childCards = [];
  for (const card of factory.cards) {
    const key = cardIdentityKey(card);
    if (parentCard !== null && card.id === parentCard.id) continue;
    if (key !== null && key === normalizedKey) continue;
    const matchesByParentField = cardParentKey(card) === normalizedKey;
    const matchesByParentList = key !== null && parentChildKeys.has(key);
    if ((matchesByParentField || matchesByParentList) && !childIssueIdSet.has(card.id)) {
      childIssueIdSet.add(card.id);
      childIssueIds.push(card.id);
      childCards.push(card);
    }
  }
  const blockingSet = /* @__PURE__ */ new Set();
  if (parentCard !== null) {
    for (const blocker of parentCard.blockedByKeys) {
      blockingSet.add(blocker);
    }
  }
  for (const child of childCards) {
    for (const blocker of child.blockedByKeys) {
      blockingSet.add(blocker);
    }
  }
  const blockingKeys = [...blockingSet].sort((a, b) => a.localeCompare(b));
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
  const memberIssueIdSet = new Set(childIssueIdSet);
  if (parentIssueId !== null) {
    memberIssueIdSet.add(parentIssueId);
  }
  return {
    familyKey: normalizedKey,
    epicNumber: parentCard?.number ?? parsedRef.number,
    epicRepository: parentCard?.repository ?? parsedRef.repository,
    parentIssueId,
    parentStationId,
    childIssueIds,
    childIssueIdSet,
    memberIssueIdSet,
    blockingKeys,
    byStation
  };
}

// src/mods/simian-space/model/factory/totals.ts
function factoryTotals(factory) {
  let placedCards = 0;
  let boardOnlyCards = 0;
  let decisionCount = 0;
  for (const station of factory.stations) {
    const count = station.cardIds.length;
    placedCards += count;
    if (station.role === "decision") {
      decisionCount += count;
    } else if (station.role === "unknown") {
      boardOnlyCards += count;
    }
  }
  let discrepancyCount = 0;
  for (const card of factory.cards) {
    if (card.discrepancy !== null) {
      discrepancyCount += 1;
    }
  }
  return {
    totalCards: factory.cards.length,
    placedCards,
    unclassifiedCount: factory.unclassifiedCardIds.length,
    boardOnlyCards,
    decisionCount,
    discrepancyCount
  };
}
function decisionStations(factory) {
  return factory.stations.filter((station) => station.role === "decision");
}
function accumulateBranchFamily(counter, cardIds, family) {
  if (family === null) return;
  const parentIssueId = family.parentIssueId;
  for (const cardId of cardIds) {
    if (parentIssueId !== null && cardId === parentIssueId) {
      counter.hasParent = true;
    } else if (family.childIssueIdSet.has(cardId)) {
      counter.childCount += 1;
    }
  }
}
function finishBranchFamily(counter) {
  return {
    familyChildCount: counter.childCount,
    hasFamilyParent: counter.hasParent,
    familyBadge: formatFamilyBadgeText(counter.hasParent, counter.childCount)
  };
}
function summarizeNarrowBranches(factory, family = null) {
  const stationById = new Map(factory.stations.map((s) => [s.id, s]));
  const phases = orderedDiagramPhases(factory);
  let deliveryActive = 0;
  let deliveryDone = 0;
  let carvingCount = 0;
  let decisions = 0;
  let parked = 0;
  let deadLetters = 0;
  let panel2 = 0;
  let other = 0;
  const deliveryFamily = { childCount: 0, hasParent: false };
  const carvingFamily = { childCount: 0, hasParent: false };
  const decisionsFamily = { childCount: 0, hasParent: false };
  for (const phase of phases) {
    for (const stationId of phase.stationIds) {
      const station = stationById.get(stationId);
      if (station === void 0) continue;
      const count = station.cardIds.length;
      if (phase.column === "delivery") {
        if (station.role === "done") {
          deliveryDone += count;
        } else {
          deliveryActive += count;
        }
        accumulateBranchFamily(deliveryFamily, station.cardIds, family);
      } else if (phase.column === "carving") {
        carvingCount += count;
        accumulateBranchFamily(carvingFamily, station.cardIds, family);
      } else {
        if (station.role === "decision") {
          decisions += count;
        } else if (station.role === "parked") {
          parked += count;
        } else if (station.role === "dlq") {
          deadLetters += count;
        } else if (phase.id === "phase-panel") {
          panel2 += count;
        } else {
          other += count;
        }
        accumulateBranchFamily(decisionsFamily, station.cardIds, family);
      }
    }
  }
  const deliveryCount = deliveryActive + deliveryDone;
  const deliveryLabel = deliveryDone > 0 ? `Delivery (${deliveryActive} · ${deliveryDone} Done)` : `Delivery (${deliveryActive})`;
  const deliveryTooltip = `${deliveryActive} active · ${deliveryDone} Done`;
  const total = decisions + parked + deadLetters + panel2 + other;
  const decisionsLabel = panel2 > 0 && other > 0 ? `Decisions, panel, parked, recovery + other (${total})` : panel2 > 0 ? `Decisions, panel, parked + recovery (${total})` : other > 0 ? `Decisions, parked, recovery + other (${total})` : `Decisions, parked + recovery (${total})`;
  const tooltipParts = [
    `${decisions} ${decisions === 1 ? "decision" : "decisions"}`,
    `${parked} parked`,
    `${deadLetters} ${deadLetters === 1 ? "dead letter" : "dead letters"}`
  ];
  if (panel2 > 0) {
    tooltipParts.push(`${panel2} panel`);
  }
  if (other > 0) {
    tooltipParts.push(`${other} other`);
  }
  return {
    delivery: {
      active: deliveryActive,
      done: deliveryDone,
      count: deliveryCount,
      label: deliveryLabel,
      tooltip: deliveryTooltip,
      ...finishBranchFamily(deliveryFamily)
    },
    carving: {
      count: carvingCount,
      label: `Carving (${carvingCount})`,
      ...finishBranchFamily(carvingFamily)
    },
    decisions: {
      decisions,
      parked,
      deadLetters,
      panel: panel2,
      other,
      total,
      label: decisionsLabel,
      tooltip: tooltipParts.join(" · "),
      ...finishBranchFamily(decisionsFamily)
    }
  };
}

// src/mods/simian-space/model/select/selection.ts
function activeFactory(snapshot, index, factoryId) {
  if (factoryId !== null) {
    const found = index.factoryById.get(factoryId);
    if (found !== void 0) return found;
  }
  return snapshot.factories[0] ?? null;
}
function resolveColdStartSystem(snapshot) {
  const active = snapshot.systems.find((s) => s.active);
  if (active !== void 0) {
    return {
      heading: "Current system",
      system: active,
      machineName: active.machineName
    };
  }
  let best = null;
  for (const sys of snapshot.systems) {
    const total = sys.planetIds.length + sys.moonCount;
    if (total === 0) continue;
    const bestTotal = best !== null ? best.planetIds.length + best.moonCount : -1;
    if (best === null || sys.attentionCount > best.attentionCount || sys.attentionCount === best.attentionCount && sys.liveWorkingCount > best.liveWorkingCount || sys.attentionCount === best.attentionCount && sys.liveWorkingCount === best.liveWorkingCount && total > bestTotal) {
      best = sys;
    }
  }
  if (best === null) return null;
  return {
    heading: "System with agents",
    system: best,
    machineName: best.machineName
  };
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
    case "decisions": {
      const factory = index.factoryById.get(selection.factoryId);
      if (factory === void 0) {
        return { kind: "gone", what: "Factory" };
      }
      return {
        kind: "decisions",
        factory,
        stations: decisionStations(factory)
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

// src/mods/simian-space/handlers.ts
function buildUniverseHandlers(host) {
  return {
    onClickMachine: (machineId, clickCount, cx) => host.handleEntityClick("machine", machineId, clickCount, cx),
    onZoomMachine: host.guardClick(
      (machineId, cx) => host.dispatch({ type: "zoom-machine", machineId }, cx)
    ),
    onClickSystem: (systemId, clickCount, cx) => host.handleEntityClick("system", systemId, clickCount, cx),
    onZoomSystem: host.guardClick(
      (systemId, cx) => host.dispatch({ type: "zoom-system", systemId }, cx)
    ),
    onClickPlanet: (bodyId, clickCount, cx) => host.handleEntityClick("body", bodyId, clickCount, cx),
    onSelectPlanet: host.guardClick(
      (bodyId, cx) => host.dispatch({ type: "select-body", bodyId }, cx)
    ),
    onZoomPlanet: host.guardClick(
      (bodyId, cx) => host.dispatch({ type: "zoom-body", bodyId }, cx)
    ),
    onSelectExchange: host.guardClick(
      (exchangeId, cx) => host.dispatch({ type: "select-exchange", exchangeId }, cx)
    ),
    onSelectWorkstation: host.guardClick(
      (workstationId, cx) => host.dispatch({ type: "select-workstation", workstationId }, cx)
    ),
    onJumpToIssue: host.guardClick(
      (factoryId, cardKey, cx) => host.dispatch({ type: "jump-to-card", factoryId, cardKey }, cx)
    ),
    onToggleExpandedList: host.guardClick(
      (key, cx) => host.dispatch({ type: "toggle-expanded-list", key }, cx)
    )
  };
}
function buildFactoryHandlers(host) {
  return {
    onSelectStation: (factoryId, stationId, cx) => host.dispatch({ type: "select-station", factoryId, stationId }, cx),
    onSelectUnclassified: (factoryId, cx) => host.dispatch({ type: "select-unclassified", factoryId }, cx),
    onSelectIssue: (factoryId, cardId, fromStationId, cx, sourceScrollIndex) => host.dispatch(
      {
        type: "select-card",
        factoryId,
        cardId,
        fromStationId,
        ...sourceScrollIndex !== void 0 ? { sourceScrollIndex } : {}
      },
      cx
    ),
    onTogglePhase: (phaseId, cx) => {
      const { snapshot, index } = host.currentData();
      const fac = activeFactory(snapshot, index, cameraFields(host.getNav().camera).factoryId);
      if (fac === null) return;
      host.dispatch({ type: "toggle-phase", factoryId: fac.id, phaseId }, cx);
    },
    onFocusPhase: (phaseId, cx) => {
      const { snapshot, index } = host.currentData();
      const fac = activeFactory(snapshot, index, cameraFields(host.getNav().camera).factoryId);
      if (fac === null) return;
      host.dispatch({ type: "focus-phase", factoryId: fac.id, phaseId }, cx);
    },
    onSelectBranch: (branch, cx) => host.dispatch({ type: "select-factory-branch", branch }, cx),
    onClearFamily: (cx) => host.dispatch({ type: "clear-family" }, cx),
    onRefreshBoard: (cx) => host.getFactoryLoader().startRefresh(host.loaderHost(cx)),
    onOpenBoardConfig: (cx) => {
      host.getFactoryLoader().openConfig();
      cx.notify();
    },
    onSelectConfigMachine: (machine, cx) => {
      if (host.getFactoryLoader().setMachineDraft(machine)) {
        cx.notify();
      }
    },
    onSaveBoardConfig: (cx) => host.saveBoardConfiguration(cx),
    onCancelBoardConfig: (cx) => host.cancelBoardConfiguration(cx)
  };
}
function buildShellHandlers(host) {
  return {
    onSelectTab: (tab, cx) => host.activateFocusTarget({ kind: "tab", tab }, "pointer", cx, {
      stopId: "shell:tabs",
      memberId: `nav-${tab}`
    }),
    onSelectScan: (scan, cx) => host.activateFocusTarget({ kind: "scan", scan }, "pointer", cx, {
      stopId: "shell:scans",
      memberId: `scan-${scan}`
    }),
    onBack: (cx) => host.activateFocusTarget({ kind: "back" }, "pointer", cx, {
      stopId: "shell:back-crumbs",
      memberId: "top-back"
    }),
    onCrumbUniverse: (cx) => host.activateFocusTarget({ kind: "crumb-all" }, "pointer", cx, {
      stopId: "shell:back-crumbs",
      memberId: "crumb-universe"
    }),
    onCrumbMachine: (machineId, cx) => host.activateFocusTarget({ kind: "crumb-machine", machineId }, "pointer", cx, {
      stopId: "shell:back-crumbs",
      memberId: "crumb-machine"
    }),
    onCrumbSystem: (systemId, cx) => host.activateFocusTarget({ kind: "crumb-system", systemId }, "pointer", cx, {
      stopId: "shell:back-crumbs",
      memberId: "crumb-system"
    }),
    onOpenNeedsYou: (cx) => host.activateFocusTarget({ kind: "needs-you" }, "pointer", cx, {
      stopId: "shell:needs-you",
      memberId: "top-needs-you"
    }),
    onOpenFactoryDecisions: (cx) => host.activateFocusTarget({ kind: "decisions" }, "pointer", cx, {
      stopId: "shell:decisions",
      memberId: "top-factory-decisions"
    }),
    onToggleDemo: (cx) => host.activateFocusTarget({ kind: "toggle-demo" }, "pointer", cx, {
      stopId: "shell:mode",
      memberId: "top-demo-toggle"
    }),
    onCloseOverlay: (cx) => host.activateFocusTarget({ kind: "close-overlay" }, "pointer", cx, {
      stopId: "shell:close-overlay",
      memberId: "top-close-overlay"
    }),
    onPeerPrev: (cx) => host.activateFocusTarget({ kind: "peer-step", delta: -1 }, "pointer", cx, {
      stopId: "shell:rail-actions",
      memberId: "rail-peer-prev"
    }),
    onPeerNext: (cx) => host.activateFocusTarget({ kind: "peer-step", delta: 1 }, "pointer", cx, {
      stopId: "shell:rail-actions",
      memberId: "rail-peer-next"
    }),
    onSelectFactory: (factoryId, cx) => host.activateFocusTarget({ kind: "select-factory", factoryId }, "pointer", cx, {
      stopId: "shell:rail-actions",
      memberId: `rail-fac-${factoryId}`
    }),
    onSelectReplayEvent: (eventId, cx) => host.activateFocusTarget({ kind: "replay-event", eventId }, "pointer", cx, {
      stopId: "shell:footer-events",
      memberId: `tl-pip-${eventId}`
    }),
    onReturnToLive: (cx) => host.activateFocusTarget({ kind: "return-to-live" }, "pointer", cx, {
      stopId: "shell:return-to-live",
      memberId: "return-to-live"
    }),
    onToggleReducedMotion: (cx) => host.activateFocusTarget({ kind: "motion" }, "pointer", cx, {
      stopId: "shell:motion",
      memberId: "toggle-reduced-motion"
    })
  };
}
function buildInspectorHandlers(host, universe, factory) {
  return {
    onCloseInspector: host.guardClick(
      (cx) => host.dispatch({ type: "close-inspector" }, cx)
    ),
    onZoomMachine: universe.onZoomMachine,
    onZoomSystem: universe.onZoomSystem,
    onZoomPlanet: host.guardClick((bodyId, cx) => {
      const nav = host.getNav();
      if (nav.selection.kind === "attention") {
        const { snapshot } = host.currentData();
        const addresses = snapshot.attentionQueue.map((item) => item.address);
        const clickedAddress = snapshot.attentionQueue.find((item) => item.bodyId === bodyId)?.address ?? null;
        const expanded = nav.expandedLists.includes("attention");
        const visibleCount = expanded ? addresses.length : Math.min(addresses.length, MAX_ATTENTION_ITEMS);
        const handle = host.getInspectorScrollHandle();
        const scroll = handle !== null ? {
          offsetY: handle.offset().y,
          contentHeight: handle.content_size().height,
          viewportHeight: handle.viewport_size().height
        } : null;
        const attentionScrollAnchor = captureAttentionScrollAnchor(
          addresses,
          clickedAddress,
          scroll,
          visibleCount,
          expanded
        );
        host.dispatch({ type: "zoom-body", bodyId, attentionScrollAnchor }, cx);
        return;
      }
      host.dispatch({ type: "zoom-body", bodyId }, cx);
    }),
    onSelectPlanet: universe.onSelectPlanet,
    onSelectExchange: universe.onSelectExchange,
    onSelectWorkstation: universe.onSelectWorkstation,
    onSelectIssue: host.guardClick(
      (factoryId, cardId, fromStationId, cx, sourceScrollIndex) => factory.onSelectIssue(factoryId, cardId, fromStationId, cx, sourceScrollIndex)
    ),
    onFollowStationExit: host.guardClick(
      (factoryId, stationId, cx) => host.dispatch({ type: "follow-station-exit", factoryId, stationId }, cx)
    ),
    onStepStationExits: (direction, step, visibleCount, totalExits, cx) => {
      host.dispatch({ type: "step-station-exits", direction, step, visibleCount, totalExits }, cx);
    },
    onBackToStation: host.guardClick(
      (factoryId, stationId, anchorCardId, cx) => host.dispatch({ type: "back-to-station", factoryId, stationId, anchorCardId }, cx)
    ),
    onJumpToIssue: universe.onJumpToIssue,
    onShowFamily: host.guardClick(
      (familyKey, cx) => host.dispatch({ type: "toggle-family", familyKey }, cx)
    ),
    onPeekAgent: host.guardClick((body, cx) => {
      if (!bodyActions(body, host.currentMode(), host.isReplaying()).peek.available) return;
      host.recordCommandResult("Peek", peekTerminal(body, host.getOverlayId()), cx);
    }),
    onAssistAgent: host.guardClick((body, cx) => {
      if (!bodyActions(body, host.currentMode(), host.isReplaying()).assist.available) return;
      host.recordCommandResult(
        "Assist",
        assistTerminal(body, host.getOverlayId(), host.getMeasuredViewport()),
        cx
      );
    }),
    onFocusAgent: host.guardClick((body, cx) => {
      if (!bodyActions(body, host.currentMode(), host.isReplaying()).focus.available) return;
      host.recordCommandResult("Focus", focusTerminal(body, host.getOverlayId()), cx);
    }),
    onTogglePinAgent: host.guardClick((body, cx) => {
      if (!bodyActions(body, host.currentMode(), host.isReplaying()).pin.availability.available) {
        return;
      }
      const result = pinTerminal(body);
      if (result.error !== null) {
        host.recordCommandResult("Pin", result, cx);
      } else {
        host.clearActionNotice(cx);
      }
    }),
    onOpenExternalUrl: host.guardClick((url, cx) => {
      if (!externalUrlAction(url, host.currentMode(), host.isReplaying()).available) return;
      host.recordCommandResult("Open link", openExternalUrl(url, cx), cx);
    }),
    onToggleExpandedList: host.guardClick(
      (key, cx) => host.dispatch({ type: "toggle-expanded-list", key }, cx)
    )
  };
}
function buildSecondaryHandlers(host) {
  return {
    onClickAgentRow: (bodyId, cx) => {
      host.adoptPointerFocus("canvas:agents-roster", bodyId);
      host.handleEntityClick("body", bodyId, 1, cx);
    },
    onSelectEvent: (eventId, cx) => host.dispatch({ type: "select-event", eventId }, cx),
    onFilterEventKind: (kind, cx) => host.dispatch({ type: "filter-event-kind", kind }, cx)
  };
}
function createSurfaceHandlers(host) {
  const universe = buildUniverseHandlers(host);
  const factory = buildFactoryHandlers(host);
  return {
    universe,
    factory,
    shell: buildShellHandlers(host),
    inspector: buildInspectorHandlers(host, universe, factory),
    secondary: buildSecondaryHandlers(host)
  };
}

// src/mods/simian-space/io/cache.ts
import { appHome, checking as checking2, readTextFile, writeTextFile } from "herdr";

// src/mods/simian-space/model/blueprint.data.ts
var BURNDOWN_BLUEPRINT = {
  source: {
    machine: "0c6ff6f6f2cfc0e940ba591a2baec3f6139370dd",
    lanes: "1f221aa4e5c2d509478272b0f1f4b9021072aecb"
  },
  contentDigest: "93f19fe1abadd5d21ed2e456b41f4ecae7c93df058614a57562003db55fc8a79",
  phases: [
    { key: "appraisal", label: "Appraisal", emoji: "📏", color: "BLUE" },
    { key: "ready", label: "Ready", emoji: "🟢", color: "GREEN" },
    { key: "carving", label: "Carving", emoji: "🔪", color: "PURPLE" },
    { key: "work", label: "Work", emoji: "🔨", color: "YELLOW" },
    { key: "review", label: "Review", emoji: "🔍", color: "ORANGE" },
    { key: "landing", label: "Landing", emoji: "🚀", color: "GREEN" },
    { key: "waits", label: "Waits", emoji: "⏳", color: "GRAY" },
    { key: "dead-letters", label: "Dead letters", emoji: "☠️", color: "RED" },
    { key: "panel", label: "Panel", emoji: "⚖️", color: "ORANGE" },
    { key: "human", label: "Human", emoji: "🙋", color: "PINK" },
    { key: "terminal", label: "Done", emoji: "✅", color: "GRAY" }
  ],
  lanes: [
    {
      key: "A1",
      phase: "appraisal",
      name: "Inbox",
      label: "📏 Inbox",
      state: "ticket.appraisal.inbox",
      role: "work"
    },
    {
      key: "A2",
      phase: "appraisal",
      name: "Appraising",
      label: "📏 Appraising",
      state: "ticket.appraisal.appraising",
      role: "work"
    },
    {
      key: "A3",
      phase: "appraisal",
      name: "Confirming close",
      label: "📏 Confirming close",
      state: "ticket.appraisal.confirmingClose",
      role: "work"
    },
    {
      key: "B1",
      phase: "ready",
      name: "Ready",
      label: "🟢 Ready",
      state: "ticket.ready.ready",
      role: "work"
    },
    {
      key: "C1",
      phase: "carving",
      name: "To carve",
      label: "🔪 To carve",
      state: "ticket.carving.toCarve",
      role: "work"
    },
    {
      key: "C2",
      phase: "carving",
      name: "Carving",
      label: "🔪 Carving",
      state: "ticket.carving.carving",
      role: "work"
    },
    {
      key: "C3",
      phase: "carving",
      name: "Confirming cut",
      label: "🔪 Confirming cut",
      state: "ticket.carving.confirmingCut",
      role: "work"
    },
    {
      key: "C4",
      phase: "carving",
      name: "Spawning children",
      label: "🔪 Spawning children",
      state: "ticket.carving.spawningChildren",
      role: "work"
    },
    {
      key: "C5",
      phase: "carving",
      name: "Epic: children in flight",
      label: "🔪 Epic: children in flight",
      state: "ticket.carving.childrenInFlight",
      role: "work"
    },
    {
      key: "C6",
      phase: "carving",
      name: "Revisiting",
      label: "🔪 Revisiting",
      state: "ticket.carving.revisiting",
      role: "work"
    },
    {
      key: "C7",
      phase: "carving",
      name: "Rolling up",
      label: "🔪 Rolling up",
      state: "ticket.carving.rollingUp",
      role: "work"
    },
    {
      key: "D4",
      phase: "work",
      name: "Sent back",
      label: "🔨 Sent back",
      state: "ticket.work.sentBack",
      role: "work"
    },
    {
      key: "D1",
      phase: "work",
      name: "Coding",
      label: "🔨 Coding",
      state: "ticket.work.coding",
      role: "work"
    },
    {
      key: "D2",
      phase: "work",
      name: "Proving",
      label: "🔨 Proving",
      state: "ticket.work.proving",
      role: "work"
    },
    {
      key: "D3",
      phase: "work",
      name: "Drafted",
      label: "🔨 Drafted",
      state: "ticket.work.drafted",
      role: "work"
    },
    {
      key: "E1",
      phase: "review",
      name: "Ready for review",
      label: "🔍 Ready for review",
      state: "ticket.review.readyForReview",
      role: "work"
    },
    {
      key: "E2",
      phase: "review",
      name: "Evidence under review",
      label: "🔍 Evidence under review",
      state: "ticket.review.evidenceUnderReview",
      role: "work"
    },
    {
      key: "F1",
      phase: "landing",
      name: "Approved",
      label: "🚀 Approved",
      state: "ticket.landing.approved",
      role: "work"
    },
    {
      key: "F2",
      phase: "landing",
      name: "Catching up",
      label: "🚀 Catching up",
      state: "ticket.landing.catchingUp",
      role: "work"
    },
    {
      key: "F3",
      phase: "landing",
      name: "Checks pending",
      label: "🚀 Checks pending",
      state: "ticket.landing.checksPending",
      role: "work"
    },
    {
      key: "F4",
      phase: "landing",
      name: "Smoke",
      label: "🚀 Smoke",
      state: "ticket.landing.smoke",
      role: "work"
    },
    {
      key: "F5",
      phase: "landing",
      name: "Merging",
      label: "🚀 Merging",
      state: "ticket.landing.merging",
      role: "work"
    },
    {
      key: "W1",
      phase: "waits",
      name: "Blocked by sibling",
      label: "⏳ Blocked by sibling",
      state: "ticket.waits.blockedBySibling",
      role: "work"
    },
    {
      key: "W2",
      phase: "waits",
      name: "Paused by epic",
      label: "⏳ Paused by epic",
      state: "ticket.waits.pausedByEpic",
      role: "work"
    },
    {
      key: "W3",
      phase: "waits",
      name: "Claimed elsewhere",
      label: "⏳ Claimed elsewhere",
      state: "ticket.waits.claimedElsewhere",
      role: "work"
    },
    {
      key: "Q1",
      phase: "dead-letters",
      name: "Appraisal DLQ",
      label: "☠️ Appraisal DLQ",
      state: "ticket.deadLetters.appraisal",
      role: "dlq"
    },
    {
      key: "Q2",
      phase: "dead-letters",
      name: "Carve DLQ",
      label: "☠️ Carve DLQ",
      state: "ticket.deadLetters.carve",
      role: "dlq"
    },
    {
      key: "Q3",
      phase: "dead-letters",
      name: "Work DLQ",
      label: "☠️ Work DLQ",
      state: "ticket.deadLetters.work",
      role: "dlq"
    },
    {
      key: "Q4",
      phase: "dead-letters",
      name: "Review DLQ",
      label: "☠️ Review DLQ",
      state: "ticket.deadLetters.review",
      role: "dlq"
    },
    {
      key: "Q5",
      phase: "dead-letters",
      name: "Landing DLQ",
      label: "☠️ Landing DLQ",
      state: "ticket.deadLetters.landing",
      role: "dlq"
    },
    {
      key: "P1",
      phase: "panel",
      name: "Panel review",
      label: "⚖️ Panel review",
      state: "ticket.panel.reviewing",
      role: "work"
    },
    {
      key: "H1",
      phase: "human",
      name: "Needs decision",
      label: "🙋 Needs decision",
      state: "ticket.human.needsDecision",
      role: "decision"
    },
    {
      key: "H2",
      phase: "human",
      name: "Needs human",
      label: "🙋 Needs human",
      state: "ticket.human.needsHuman",
      role: "decision"
    },
    {
      key: "H3",
      phase: "human",
      name: "Parked",
      label: "🙋 Parked",
      state: "ticket.human.parked",
      role: "parked"
    },
    {
      key: "T1",
      phase: "terminal",
      name: "Merged",
      label: "✅ Merged",
      state: "ticket.terminal.merged",
      role: "done"
    },
    {
      key: "T2",
      phase: "terminal",
      name: "Closed without code",
      label: "✅ Closed without code",
      state: "ticket.terminal.closedWithoutCode",
      role: "done"
    },
    {
      key: "T3",
      phase: "terminal",
      name: "Verified on the floor",
      label: "✅ Verified on the floor",
      state: "ticket.terminal.verifiedOnFloor",
      role: "done"
    }
  ],
  edges: [
    { from: "ticket.reconcile", to: "T1", event: "always", guard: "issueClosedByMerge" },
    { from: "ticket.reconcile", to: "T2", event: "always", guard: "issueClosed" },
    { from: "ticket.reconcile", to: "T1", event: "always", guard: "prMergedIssueOpen" },
    { from: "ticket.reconcile", to: "H1", event: "always", guard: "labelNeedsDecision" },
    { from: "ticket.reconcile", to: "H2", event: "always", guard: "labelNeedsHuman" },
    { from: "ticket.reconcile", to: "H3", event: "always", guard: "labelParked" },
    {
      from: "ticket.reconcile",
      to: "H1",
      event: "always",
      guard: "labelDeliberating and panelStale"
    },
    { from: "ticket.reconcile", to: "W3", event: "always", guard: "labelDeliberating" },
    { from: "ticket.reconcile", to: "Q1", event: "always", guard: "labelDlqAppraise" },
    { from: "ticket.reconcile", to: "Q2", event: "always", guard: "labelDlqCarve" },
    { from: "ticket.reconcile", to: "Q3", event: "always", guard: "labelDlqWork" },
    { from: "ticket.reconcile", to: "Q4", event: "always", guard: "labelDlqReview" },
    { from: "ticket.reconcile", to: "Q5", event: "always", guard: "labelDlqLand" },
    { from: "ticket.reconcile", to: "W2", event: "always", guard: "pausedByAncestor" },
    { from: "ticket.reconcile", to: "W3", event: "always", guard: "foreignClaimLive" },
    {
      from: "ticket.reconcile",
      to: "C4",
      event: "always",
      guard: "ownClaimLive and applyingRecord"
    },
    {
      from: "ticket.reconcile",
      to: "C6",
      event: "always",
      guard: "ownClaimLive and trunkFingerprintMoved"
    },
    {
      from: "ticket.reconcile",
      to: "C2",
      event: "always",
      guard: "ownClaimLive and oversizedNoRecord"
    },
    {
      from: "ticket.reconcile",
      to: "F1",
      event: "always",
      guard: "ownClaimLive and readyPr and verdictMerge"
    },
    { from: "ticket.reconcile", to: "E1", event: "always", guard: "ownClaimLive and readyPr" },
    { from: "ticket.reconcile", to: "D3", event: "always", guard: "ownClaimLive and draftPr" },
    { from: "ticket.reconcile", to: "D1", event: "always", guard: "ownClaimLive" },
    { from: "ticket.reconcile", to: "Q3", event: "always", guard: "deadClaim and draftPr" },
    {
      from: "ticket.reconcile",
      to: "E1",
      event: "always",
      guard: "deadClaim and readyPr and trustedVerdict"
    },
    { from: "ticket.reconcile", to: "E1", event: "always", guard: "readyPr" },
    { from: "ticket.reconcile", to: "D3", event: "always", guard: "draftPr" },
    { from: "ticket.reconcile", to: "C4", event: "always", guard: "applyingRecord" },
    { from: "ticket.reconcile", to: "C5", event: "always", guard: "liveRecord or openChild" },
    { from: "ticket.reconcile", to: "C7", event: "always", guard: "releasedLabel" },
    { from: "ticket.reconcile", to: "W1", event: "always", guard: "blockerOpen" },
    { from: "ticket.reconcile", to: "C1", event: "always", guard: "sizedOverCeiling" },
    { from: "ticket.reconcile", to: "B1", event: "always", guard: "sizedWithinCeiling" },
    { from: "ticket.reconcile", to: "A1", event: "always", guard: null },
    { from: "ticket.appraisal", to: "Q1", event: "AGENT_FAILED", guard: null },
    { from: "A1", to: "A2", event: "APPRAISER_DISPATCHED", guard: "lineActive" },
    { from: "A1", to: "D1", event: "PERSON_DISPATCHED", guard: "noOpenPr" },
    { from: "A2", to: "T2", event: "APPRAISED", guard: "verdictIsClose and closesUnconfirmed" },
    { from: "A2", to: "A3", event: "APPRAISED", guard: "verdictIsClose" },
    {
      from: "A2",
      to: "P1",
      event: "APPRAISED",
      guard: "verdictNeedsDecision and panelAvailable and panelsUnderCap"
    },
    { from: "A2", to: "H1", event: "APPRAISED", guard: "verdictNeedsDecision" },
    { from: "A2", to: "H2", event: "APPRAISED", guard: "verdictNeedsHuman" },
    { from: "A2", to: "C1", event: "APPRAISED", guard: "sizedOverCeiling" },
    { from: "A2", to: "B1", event: "APPRAISED", guard: "sizedWithinCeiling" },
    { from: "A2", to: "C7", event: "APPRAISED", guard: "appraisalsUnderCap and releasedLabel" },
    { from: "A2", to: "A1", event: "APPRAISED", guard: "appraisalsUnderCap" },
    { from: "A2", to: "Q1", event: "APPRAISED", guard: null },
    { from: "A2", to: "C7", event: "AGENT_FAILED", guard: "appraisalsUnderCap and releasedLabel" },
    { from: "A2", to: "A1", event: "AGENT_FAILED", guard: "appraisalsUnderCap" },
    { from: "A2", to: "Q1", event: "AGENT_FAILED", guard: null },
    { from: "A3", to: "T2", event: "CONFIRMED", guard: null },
    {
      from: "A3",
      to: "C7",
      event: "DISPUTED",
      guard: "closeByAppraiser and firstDisputedClose and releasedLabel"
    },
    { from: "A3", to: "A1", event: "DISPUTED", guard: "closeByAppraiser and firstDisputedClose" },
    { from: "A3", to: "H2", event: "DISPUTED", guard: null },
    {
      from: "A3",
      to: "B1",
      event: "AGENT_FAILED",
      guard: "closeByWorker and attemptsUnderCap and noOpenPr"
    },
    { from: "A3", to: "Q3", event: "AGENT_FAILED", guard: "closeByWorker" },
    { from: "A3", to: "C7", event: "AGENT_FAILED", guard: "appraisalsUnderCap and releasedLabel" },
    { from: "A3", to: "A1", event: "AGENT_FAILED", guard: "appraisalsUnderCap" },
    { from: "A3", to: "Q1", event: "AGENT_FAILED", guard: null },
    { from: "B1", to: "D1", event: "DISPATCHED", guard: "lineActive and noOpenPr" },
    { from: "B1", to: "W1", event: "BLOCKER_OPENED", guard: null },
    { from: "B1", to: "W2", event: "PAUSED_BY_TRUNK", guard: null },
    { from: "ticket.carving", to: "Q2", event: "AGENT_FAILED", guard: null },
    { from: "C1", to: "C2", event: "KNIFE_DISPATCHED", guard: "lineActive" },
    { from: "C2", to: "C3", event: "CUT_PROPOSED", guard: null },
    {
      from: "C2",
      to: "P1",
      event: "KNIFE_VERDICT",
      guard: "verdictTooUncertain and panelAvailable and panelsUnderCap"
    },
    { from: "C2", to: "H1", event: "KNIFE_VERDICT", guard: "verdictTooUncertain" },
    {
      from: "C2",
      to: "H2",
      event: "KNIFE_VERDICT",
      guard: "verdictIndivisible or verdictSmallEnough or verdictNothingLeft"
    },
    { from: "C2", to: "C7", event: "KNIFE_VERDICT", guard: "carvesUnderCap and releasedLabel" },
    { from: "C2", to: "C1", event: "KNIFE_VERDICT", guard: "carvesUnderCap" },
    { from: "C2", to: "Q2", event: "KNIFE_VERDICT", guard: null },
    { from: "C2", to: "C7", event: "AGENT_FAILED", guard: "carvesUnderCap and releasedLabel" },
    { from: "C2", to: "C1", event: "AGENT_FAILED", guard: "carvesUnderCap" },
    { from: "C2", to: "Q2", event: "AGENT_FAILED", guard: null },
    { from: "C3", to: "C4", event: "CUT_CONFIRMED", guard: null },
    {
      from: "C3",
      to: "B1",
      event: "OPINION_CONFIRMED",
      guard: "verdictSmallEnough and firstCarving"
    },
    {
      from: "C3",
      to: "B1",
      event: "OPINION_CONFIRMED",
      guard: "verdictIndivisible and firstCarving"
    },
    {
      from: "C3",
      to: "C7",
      event: "OPINION_CONFIRMED",
      guard: "verdictNothingLeft and firstCarving"
    },
    {
      from: "C3",
      to: "P1",
      event: "OPINION_CONFIRMED",
      guard: "verdictTooUncertain and panelAvailable and panelsUnderCap"
    },
    { from: "C3", to: "H1", event: "OPINION_CONFIRMED", guard: "verdictTooUncertain" },
    { from: "C3", to: "H2", event: "OPINION_CONFIRMED", guard: null },
    { from: "C3", to: "C2", event: "CUT_DISPUTED", guard: "carveRoundsUnderCap" },
    { from: "C3", to: "Q2", event: "CUT_DISPUTED", guard: null },
    { from: "C3", to: "C7", event: "AGENT_FAILED", guard: "carvesUnderCap and releasedLabel" },
    { from: "C3", to: "C1", event: "AGENT_FAILED", guard: "carvesUnderCap" },
    { from: "C3", to: "Q2", event: "AGENT_FAILED", guard: null },
    { from: "C4", to: "C5", event: "SPAWN_COMPLETE", guard: null },
    { from: "C4", to: "Q2", event: "AGENT_FAILED", guard: null },
    { from: "C5", to: "C6", event: "FINGERPRINT_CHANGED", guard: "lineActive" },
    { from: "C5", to: "C6", event: "ALL_CHILDREN_CLOSED", guard: "lineActive" },
    { from: "C6", to: "B1", event: "REVISITED", guard: "verdictIndivisible and childlessRecord" },
    { from: "C6", to: "C5", event: "REVISITED", guard: "verdictStillGood" },
    { from: "C6", to: "C4", event: "REVISITED", guard: "verdictAmend" },
    { from: "C6", to: "C7", event: "REVISITED", guard: "verdictExhausted" },
    {
      from: "C6",
      to: "P1",
      event: "REVISITED",
      guard: "verdictQuestion and panelAvailable and panelsUnderCap"
    },
    { from: "C6", to: "H1", event: "REVISITED", guard: "verdictQuestion" },
    { from: "C6", to: "H2", event: "REVISITED", guard: "verdictIndivisible" },
    { from: "C6", to: "Q2", event: "REVISITED", guard: null },
    { from: "C6", to: "Q2", event: "CAP_REACHED", guard: null },
    { from: "C6", to: "C5", event: "AGENT_FAILED", guard: "carvesUnderCap" },
    { from: "C6", to: "Q2", event: "AGENT_FAILED", guard: null },
    { from: "C7", to: "T2", event: "ROLLED_UP", guard: "nothingRemains" },
    { from: "C7", to: "C5", event: "ROLLED_UP", guard: "liveRecord" },
    { from: "C7", to: "C1", event: "ROLLED_UP", guard: "sizedOverCeiling" },
    { from: "C7", to: "B1", event: "ROLLED_UP", guard: "sizedWithinCeiling" },
    { from: "C7", to: "A2", event: "ROLLED_UP", guard: null },
    { from: "ticket.work", to: "A3", event: "WORKER_VERDICT", guard: "verdictIsClose" },
    {
      from: "ticket.work",
      to: "P1",
      event: "WORKER_VERDICT",
      guard: "verdictNeedsDecision and panelAvailable and panelsUnderCap"
    },
    { from: "ticket.work", to: "H1", event: "WORKER_VERDICT", guard: "verdictNeedsDecision" },
    { from: "ticket.work", to: "H2", event: "WORKER_VERDICT", guard: "verdictNeedsHuman" },
    {
      from: "ticket.work",
      to: "C1",
      event: "WORKER_VERDICT",
      guard: "verdictOutOfBandOverCeiling"
    },
    {
      from: "ticket.work",
      to: "B1",
      event: "WORKER_VERDICT",
      guard: "attemptsUnderCap and noOpenPr"
    },
    { from: "ticket.work", to: "Q3", event: "WORKER_VERDICT", guard: null },
    {
      from: "ticket.work",
      to: "B1",
      event: "AGENT_FAILED",
      guard: "attemptsUnderCap and noOpenPr"
    },
    { from: "ticket.work", to: "Q3", event: "AGENT_FAILED", guard: null },
    { from: "D4", to: "D2", event: "CODED", guard: null },
    { from: "D4", to: "A3", event: "WORKER_VERDICT", guard: "verdictIsClose" },
    {
      from: "D4",
      to: "P1",
      event: "WORKER_VERDICT",
      guard: "verdictNeedsDecision and panelAvailable and panelsUnderCap"
    },
    { from: "D4", to: "H1", event: "WORKER_VERDICT", guard: "verdictNeedsDecision" },
    { from: "D4", to: "H2", event: "WORKER_VERDICT", guard: "verdictNeedsHuman" },
    { from: "D4", to: "C1", event: "WORKER_VERDICT", guard: "verdictOutOfBandOverCeiling" },
    { from: "D4", to: "Q3", event: "AGENT_FAILED", guard: null },
    { from: "D1", to: "D2", event: "CODED", guard: null },
    { from: "D1", to: "D2", event: "PROOF_ONLY", guard: null },
    { from: "D1", to: "A3", event: "WORKER_VERDICT", guard: "verdictIsClose" },
    {
      from: "D1",
      to: "P1",
      event: "WORKER_VERDICT",
      guard: "verdictNeedsDecision and panelAvailable and panelsUnderCap"
    },
    { from: "D1", to: "H1", event: "WORKER_VERDICT", guard: "verdictNeedsDecision" },
    { from: "D1", to: "H2", event: "WORKER_VERDICT", guard: "verdictNeedsHuman" },
    { from: "D1", to: "C1", event: "WORKER_VERDICT", guard: "verdictOutOfBandOverCeiling" },
    { from: "D2", to: "E1", event: "PROVED", guard: null },
    { from: "D2", to: "D1", event: "PROOF_REFUSED", guard: "attemptsUnderCap" },
    { from: "D2", to: "Q3", event: "PROOF_REFUSED", guard: null },
    { from: "D2", to: "B1", event: "AGENT_FAILED", guard: "attemptsUnderCap and noOpenPr" },
    { from: "D2", to: "Q3", event: "AGENT_FAILED", guard: null },
    { from: "D3", to: "E1", event: "PR_READY", guard: null },
    { from: "D3", to: "F2", event: "RESUMED", guard: "behindBase" },
    { from: "D3", to: "D2", event: "RESUMED", guard: null },
    { from: "D3", to: "F2", event: "REDRIVEN", guard: "prExists and behindBase" },
    { from: "D3", to: "D4", event: "REDRIVEN", guard: "prExists" },
    { from: "D3", to: "ticket.reconcile", event: "REDRIVEN", guard: null },
    { from: "D3", to: "Q3", event: "RUN_DIED", guard: null },
    { from: "ticket.review", to: "Q4", event: "AGENT_FAILED", guard: null },
    { from: "E1", to: "F2", event: "REVIEWER_DISPATCHED", guard: "behindBase" },
    { from: "E1", to: "E2", event: "REVIEWER_DISPATCHED", guard: null },
    { from: "E1", to: "F1", event: "RESUMED", guard: "approvalStandsAtHead" },
    { from: "E1", to: "F2", event: "RESUMED", guard: "behindBase" },
    { from: "E1", to: "D2", event: "RESUMED", guard: null },
    { from: "E1", to: "F2", event: "REDRIVEN", guard: "prExists and behindBase" },
    { from: "E1", to: "D4", event: "REDRIVEN", guard: "prExists" },
    { from: "E1", to: "ticket.reconcile", event: "REDRIVEN", guard: null },
    { from: "E1", to: "D3", event: "PR_TO_DRAFT", guard: null },
    { from: "E1", to: "Q3", event: "UNDECLARED_WORK", guard: null },
    { from: "E2", to: "F1", event: "REVIEWED", guard: "decisionMerge" },
    { from: "E2", to: "F2", event: "REVIEWED", guard: "reviewRoundsUnderCap and behindBase" },
    {
      from: "E2",
      to: "D2",
      event: "REVIEWED",
      guard: "decisionGatherMore and reviewRoundsUnderCap"
    },
    { from: "E2", to: "D4", event: "REVIEWED", guard: "reviewRoundsUnderCap" },
    { from: "E2", to: "Q4", event: "REVIEWED", guard: null },
    { from: "E2", to: "Q4", event: "AGENT_FAILED", guard: null },
    { from: "E2", to: "D3", event: "PR_TO_DRAFT", guard: null },
    { from: "ticket.landing", to: "Q5", event: "AGENT_FAILED", guard: null },
    { from: "F1", to: "H3", event: "BOUNDARY_REFUSED", guard: null },
    { from: "F1", to: "E1", event: "HEAD_MOVED", guard: null },
    { from: "F1", to: "F2", event: "FRONT_OF_QUEUE", guard: "behindBase" },
    { from: "F1", to: "F3", event: "FRONT_OF_QUEUE", guard: null },
    { from: "F2", to: "D2", event: "CAUGHT_UP", guard: "resuming" },
    {
      from: "F2",
      to: "F3",
      event: "CAUGHT_UP",
      guard: "standingVerdictMerge and movementOutsideClosure and netChangeIntact"
    },
    {
      from: "F2",
      to: "E1",
      event: "CAUGHT_UP",
      guard: "standingVerdictMerge and refreshesUnderCap"
    },
    {
      from: "F2",
      to: "D2",
      event: "CAUGHT_UP",
      guard: "standingVerdictGatherMore and reviewRoundsUnderCap"
    },
    {
      from: "F2",
      to: "D4",
      event: "CAUGHT_UP",
      guard: "standingVerdictRejection and reviewRoundsUnderCap"
    },
    {
      from: "F2",
      to: "Q4",
      event: "CAUGHT_UP",
      guard: "standingVerdictRejection or standingVerdictGatherMore"
    },
    {
      from: "F2",
      to: "E1",
      event: "CAUGHT_UP",
      guard: "noVerdictYet and movementOutsideClosure and netChangeIntact"
    },
    { from: "F2", to: "D2", event: "CAUGHT_UP", guard: "noVerdictYet and refreshesUnderCap" },
    { from: "F2", to: "Q5", event: "CAUGHT_UP", guard: null },
    { from: "F2", to: "Q5", event: "CONFLICT", guard: null },
    {
      from: "F3",
      to: "F2",
      event: "CHECKS",
      guard: "checksGreen and behindBase and refreshesUnderCap"
    },
    { from: "F3", to: "Q5", event: "CHECKS", guard: "checksGreen and behindBase" },
    { from: "F3", to: "F4", event: "CHECKS", guard: "checksGreen and smokeConfigured" },
    { from: "F3", to: "F5", event: "CHECKS", guard: "checksGreen" },
    { from: "F3", to: "Q5", event: "CHECKS", guard: null },
    {
      from: "F4",
      to: "F2",
      event: "SMOKE",
      guard: "smokePassed and behindBase and refreshesUnderCap"
    },
    { from: "F4", to: "Q5", event: "SMOKE", guard: "smokePassed and behindBase" },
    { from: "F4", to: "F5", event: "SMOKE", guard: "smokePassed" },
    { from: "F4", to: "Q5", event: "SMOKE", guard: null },
    { from: "F5", to: "T1", event: "MERGED", guard: null },
    { from: "F5", to: "H3", event: "ISSUE_CHANGED_UNDER_REVIEW", guard: null },
    { from: "F5", to: "F2", event: "BASE_MOVED_WHILE_WAITING", guard: "refreshesUnderCap" },
    { from: "F5", to: "Q5", event: "BASE_MOVED_WHILE_WAITING", guard: null },
    { from: "F5", to: "Q5", event: "MERGE_UNREPORTED", guard: null },
    { from: "F5", to: "Q5", event: "LINE_GAVE_UP", guard: null },
    { from: "W1", to: "ticket.reconcile", event: "BLOCKER_CLOSED", guard: "blockerCompleted" },
    { from: "W1", to: "ticket.reconcile", event: "BLOCKER_CLOSED", guard: "hasOpenParent" },
    { from: "W1", to: "H2", event: "BLOCKER_CLOSED", guard: null },
    { from: "W2", to: "ticket.reconcile", event: "PAUSE_LIFTED", guard: null },
    { from: "W3", to: "ticket.reconcile", event: "CLAIM_RELEASED", guard: null },
    { from: "W3", to: "ticket.reconcile", event: "CLAIM_EXPIRED", guard: null },
    { from: "Q1", to: "A2", event: "TRIAGED", guard: "decisionRetry and redrivesUnderCap" },
    { from: "Q1", to: "H2", event: "TRIAGED", guard: null },
    { from: "Q1", to: "Q1", event: "AGENT_FAILED", guard: null },
    { from: "Q2", to: "C6", event: "REDRIVEN", guard: "liveRecord or openChild" },
    { from: "Q2", to: "C1", event: "REDRIVEN", guard: null },
    {
      from: "Q2",
      to: "C4",
      event: "TRIAGED",
      guard: "decisionRetry and redrivesUnderCap and applyingRecord"
    },
    { from: "Q2", to: "C2", event: "TRIAGED", guard: "decisionRetry and redrivesUnderCap" },
    { from: "Q2", to: "H2", event: "TRIAGED", guard: null },
    { from: "Q2", to: "Q2", event: "AGENT_FAILED", guard: null },
    { from: "Q3", to: "F2", event: "REDRIVEN", guard: "prExists and behindBase" },
    { from: "Q3", to: "D4", event: "REDRIVEN", guard: "prExists" },
    { from: "Q3", to: "ticket.reconcile", event: "REDRIVEN", guard: null },
    { from: "Q3", to: "C1", event: "TRIAGED", guard: "decisionOversize" },
    {
      from: "Q3",
      to: "F2",
      event: "TRIAGED",
      guard: "decisionRetry and redrivesUnderCap and prExists and behindBase"
    },
    {
      from: "Q3",
      to: "D2",
      event: "TRIAGED",
      guard: "decisionRetry and redrivesUnderCap and readyPr"
    },
    {
      from: "Q3",
      to: "D3",
      event: "TRIAGED",
      guard: "decisionRetry and redrivesUnderCap and draftPr"
    },
    { from: "Q3", to: "D1", event: "TRIAGED", guard: "decisionRetry and redrivesUnderCap" },
    { from: "Q3", to: "H3", event: "TRIAGED", guard: "prExists" },
    { from: "Q3", to: "H2", event: "TRIAGED", guard: null },
    { from: "Q3", to: "Q3", event: "AGENT_FAILED", guard: null },
    { from: "Q4", to: "F2", event: "REDRIVEN", guard: "prExists and behindBase" },
    { from: "Q4", to: "D4", event: "REDRIVEN", guard: "prExists" },
    { from: "Q4", to: "ticket.reconcile", event: "REDRIVEN", guard: null },
    { from: "Q4", to: "E1", event: "TRIAGED", guard: "decisionRerunReviewer and redrivesUnderCap" },
    {
      from: "Q4",
      to: "F2",
      event: "TRIAGED",
      guard: "decisionRetry and redrivesUnderCap and behindBase"
    },
    { from: "Q4", to: "D4", event: "TRIAGED", guard: "decisionRetry and redrivesUnderCap" },
    {
      from: "Q4",
      to: "P1",
      event: "TRIAGED",
      guard: "decisionDesignObjection and panelAvailable and panelsUnderCap"
    },
    { from: "Q4", to: "H1", event: "TRIAGED", guard: "decisionDesignObjection" },
    { from: "Q4", to: "H3", event: "TRIAGED", guard: null },
    { from: "Q4", to: "Q4", event: "AGENT_FAILED", guard: null },
    { from: "Q5", to: "F2", event: "REDRIVEN", guard: "prExists and behindBase" },
    { from: "Q5", to: "D4", event: "REDRIVEN", guard: "prExists" },
    { from: "Q5", to: "ticket.reconcile", event: "REDRIVEN", guard: null },
    {
      from: "Q5",
      to: "F2",
      event: "TRIAGED",
      guard: "decisionResolveConflict and redrivesUnderCap"
    },
    { from: "Q5", to: "F1", event: "TRIAGED", guard: "decisionRetry and redrivesUnderCap" },
    { from: "Q5", to: "H3", event: "TRIAGED", guard: null },
    { from: "Q5", to: "Q5", event: "AGENT_FAILED", guard: null },
    { from: "P1", to: "C6", event: "PANEL_PROCEED", guard: "isTrunk" },
    { from: "P1", to: "A1", event: "PANEL_PROCEED", guard: null },
    { from: "P1", to: "H1", event: "PANEL_HOLD", guard: null },
    { from: "H1", to: "C6", event: "HOLD_REMOVED", guard: "isTrunk" },
    { from: "H1", to: "A1", event: "HOLD_REMOVED", guard: null },
    { from: "H2", to: "ticket.reconcile", event: "HOLD_REMOVED", guard: null },
    { from: "H3", to: "ticket.reconcile", event: "HOLD_REMOVED", guard: null },
    { from: "H3", to: "F2", event: "REDRIVEN", guard: "prExists and behindBase" },
    { from: "H3", to: "D4", event: "REDRIVEN", guard: "prExists" },
    { from: "H3", to: "ticket.reconcile", event: "REDRIVEN", guard: null },
    { from: "H3", to: "T1", event: "LANDED_BY_HAND", guard: null },
    { from: "T1", to: "T3", event: "WALKED", guard: "walkPassed" },
    { from: "T1", to: "T1", event: "WALKED", guard: null },
    { from: "T1", to: "ticket.reconcile", event: "REOPENED", guard: null },
    { from: "T2", to: "ticket.reconcile", event: "REOPENED", guard: null },
    { from: "T3", to: "ticket.reconcile", event: "REOPENED", guard: null }
  ],
  globalEdges: [
    { from: "ticket", to: "T1", event: "ISSUE_CLOSED", guard: "aMergedPrReferencesIt" },
    { from: "ticket", to: "T2", event: "ISSUE_CLOSED", guard: null },
    { from: "ticket", to: "T1", event: "PR_MERGED", guard: null },
    { from: "ticket", to: "H1", event: "HOLD_ADDED_BY_PERSON", guard: "holdIsNeedsDecision" },
    { from: "ticket", to: "H2", event: "HOLD_ADDED_BY_PERSON", guard: "holdIsNeedsHuman" },
    { from: "ticket", to: "H3", event: "HOLD_ADDED_BY_PERSON", guard: "holdIsParked" },
    { from: "ticket", to: "ticket.offBoard", event: "SKIPPED", guard: null },
    { from: "ticket", to: "W3", event: "FOREIGN_CLAIM", guard: null },
    { from: "ticket", to: "ticket.reconcile", event: "RUN_STARTED", guard: null },
    { from: "ticket", to: "ticket.reconcile", event: "HAND_MOVED", guard: null }
  ]
};

// src/mods/simian-space/model/kind.ts
var ISSUE_TYPE_ENTRIES = [
  ["feature", "feature"],
  ["enhancement", "feature"],
  ["story", "feature"],
  ["epic", "feature"],
  ["bug", "fix"],
  ["fix", "fix"],
  ["defect", "fix"],
  ["incident", "fix"],
  ["regression", "fix"],
  ["test", "test"],
  ["tests", "test"],
  ["testing", "test"],
  ["qa", "test"],
  ["refactor", "refactor"],
  ["refactoring", "refactor"],
  ["cleanup", "refactor"],
  ["tech-debt", "refactor"],
  ["tech debt", "refactor"],
  ["docs", "docs"],
  ["doc", "docs"],
  ["documentation", "docs"]
];
var ISSUE_TYPE_MAP = new Map(ISSUE_TYPE_ENTRIES);
var LABEL_TERM_MAP = new Map([
  ...ISSUE_TYPE_ENTRIES,
  ["feat", "feature"],
  ["bugfix", "fix"],
  ["hotfix", "fix"]
]);
var TITLE_PREFIX_MAP = /* @__PURE__ */ new Map([
  ["feat", "feature"],
  ["feature", "feature"],
  ["fix", "fix"],
  ["bug", "fix"],
  ["bugfix", "fix"],
  ["hotfix", "fix"],
  ["test", "test"],
  ["tests", "test"],
  ["refactor", "refactor"],
  ["docs", "docs"],
  ["doc", "docs"]
]);
var LABEL_PREFIX_PATTERN = /^(?:type|kind|category|issue-type)\s*[:/]\s*(.+)$/i;
var TITLE_PREFIX_PATTERN = /^([a-z]+)(?:\([^)\r\n]+\))?!?:/i;
function normalizeToken(raw) {
  return raw.trim().toLowerCase().replace(/\s+/g, " ");
}
function classifyIssueType(issueType) {
  if (typeof issueType !== "string") return null;
  const normalized = normalizeToken(issueType);
  if (normalized.length === 0) return null;
  return ISSUE_TYPE_MAP.get(normalized) ?? null;
}
function classifySingleLabel(rawLabel) {
  const trimmed = rawLabel.trim();
  if (trimmed.length === 0) return null;
  const prefixed = LABEL_PREFIX_PATTERN.exec(trimmed);
  const candidate = prefixed?.[1] ?? trimmed;
  const normalized = normalizeToken(candidate);
  return LABEL_TERM_MAP.get(normalized) ?? null;
}
function classifyLabels(labels) {
  if (!labels || labels.length === 0) {
    return { kind: null, conflict: false };
  }
  const found = /* @__PURE__ */ new Set();
  for (const label of labels) {
    const kind = classifySingleLabel(label);
    if (kind !== null) {
      found.add(kind);
    }
  }
  if (found.size === 0) {
    return { kind: null, conflict: false };
  }
  if (found.size > 1) {
    return { kind: null, conflict: true };
  }
  const [only] = found;
  return { kind: only ?? null, conflict: false };
}
function classifyTitle(title) {
  if (typeof title !== "string") return null;
  const trimmed = title.trimStart();
  if (trimmed.length === 0) return null;
  const match = TITLE_PREFIX_PATTERN.exec(trimmed);
  const prefix = match?.[1];
  if (!prefix) return null;
  return TITLE_PREFIX_MAP.get(prefix.toLowerCase()) ?? null;
}
function classifyIssueKind(input) {
  const labelOutcome = classifyLabels(input.labels);
  if (labelOutcome.conflict) {
    return { kind: "unknown", kindSource: null, conflict: true };
  }
  const issueTypeKind = classifyIssueType(input.issueType);
  const labelKind = labelOutcome.kind;
  const titleKind = classifyTitle(input.title);
  const candidates = [];
  if (issueTypeKind !== null) {
    candidates.push({ kind: issueTypeKind, source: "issue-type" });
  }
  if (labelKind !== null) {
    candidates.push({ kind: labelKind, source: "label" });
  }
  if (titleKind !== null) {
    candidates.push({ kind: titleKind, source: "title-prefix" });
  }
  const first = candidates[0];
  if (!first) {
    return { kind: "unknown", kindSource: null, conflict: false };
  }
  for (let i = 1; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    if (candidate && candidate.kind !== first.kind) {
      return { kind: "unknown", kindSource: null, conflict: true };
    }
  }
  return { kind: first.kind, kindSource: first.source, conflict: false };
}

// src/mods/simian-space/model/factory/parse.ts
function asString(value) {
  return typeof value === "string" ? value : null;
}
function asNonEmptyString(value) {
  return readTrimmedNonEmpty(value);
}
function asPositiveSafeInt(value) {
  return isPositiveSafeInt(value) ? value : null;
}
function asNonNegativeSafeInt(value) {
  return isNonNegativeSafeInt(value) ? value : null;
}
function asArray(value) {
  return Array.isArray(value) ? value : [];
}
function parseTimestampMs(value) {
  if (typeof value === "number") {
    return isValidEpochMs(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    const parsed = Date.parse(trimmed);
    return isValidEpochMs(parsed) ? parsed : null;
  }
  return null;
}
function extractProjectV2(page) {
  if (!isRecord(page)) return null;
  if (isRecord(page.projectV2)) {
    return page.projectV2;
  }
  const root = isRecord(page.data) ? page.data : page;
  if (isRecord(root.projectV2)) {
    return root.projectV2;
  }
  if (isRecord(root.organization) && isRecord(root.organization.projectV2)) {
    return root.organization.projectV2;
  }
  if (isRecord(root.user) && isRecord(root.user.projectV2)) {
    return root.user.projectV2;
  }
  return null;
}
function normalizeStatusKey(raw) {
  return raw.trim().replace(/\s+/g, " ").toLowerCase();
}
function parseTrackerState(raw, isPullRequest) {
  const str = asNonEmptyString(raw);
  if (str === null) return "unknown";
  const upper = str.toUpperCase();
  if (upper === "OPEN") return "open";
  if (upper === "CLOSED") return "closed";
  if (isPullRequest && upper === "MERGED") return "closed";
  return "unknown";
}
function extractLabelNames(labelsField) {
  if (!isRecord(labelsField)) return [];
  const names = [];
  for (const node of asArray(labelsField.nodes)) {
    if (!isRecord(node)) continue;
    const name = asNonEmptyString(node.name);
    if (name !== null) {
      names.push(name);
    }
  }
  return names;
}
function extractBlockedBy(blockedByField) {
  if (!isRecord(blockedByField)) return { keys: [], total: null };
  const seen = /* @__PURE__ */ new Set();
  const keys = [];
  for (const node of asArray(blockedByField.nodes)) {
    if (!isRecord(node)) continue;
    const num = asPositiveSafeInt(node.number);
    const repo = isRecord(node.repository) ? asNonEmptyString(node.repository.nameWithOwner) : null;
    if (num === null || repo === null) continue;
    const key = cardRefKey(repo, num);
    if (key !== null && !seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  const total = asNonNegativeSafeInt(blockedByField.totalCount);
  return { keys, total };
}
function extractLinkedPr(prRefsField) {
  if (!isRecord(prRefsField)) {
    return { prNumber: null, prUrl: null };
  }
  for (const node of asArray(prRefsField.nodes)) {
    if (!isRecord(node)) continue;
    const num = asPositiveSafeInt(node.number);
    if (num !== null) {
      return { prNumber: num, prUrl: asNonEmptyString(node.url) };
    }
  }
  return { prNumber: null, prUrl: null };
}
function extractRepoFromUrl(url) {
  const match = /^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/(?:issues|pull)\/\d+/i.exec(url);
  return match?.[1] ?? null;
}
function parseBoardPages(pages) {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error("Incomplete board read: no pages received.");
  }
  let boardTitle = "GitHub Project";
  let hasBoardTitle = false;
  let boardUrl = "";
  let boardUpdatedAtMs = null;
  let lastTotalCount = null;
  const boardStatusOptions = [];
  const seenOptionNames = /* @__PURE__ */ new Set();
  const rawItems = [];
  const seenItemIds = /* @__PURE__ */ new Set();
  for (let pageIdx = 0; pageIdx < pages.length; pageIdx += 1) {
    const page = pages[pageIdx];
    const projectV2 = extractProjectV2(page);
    if (!projectV2) {
      throw new Error(`Incomplete board read: page ${pageIdx + 1} is missing projectV2 data.`);
    }
    if (!hasBoardTitle) {
      const title = asNonEmptyString(projectV2.title);
      if (title !== null) {
        boardTitle = title;
        hasBoardTitle = true;
      }
    }
    if (boardUrl.length === 0) {
      const url = asNonEmptyString(projectV2.url);
      if (url !== null) {
        boardUrl = url;
      }
    }
    if (boardUpdatedAtMs === null) {
      boardUpdatedAtMs = parseTimestampMs(projectV2.updatedAt);
    }
    if (isRecord(projectV2.fields)) {
      for (const fieldNode of asArray(projectV2.fields.nodes)) {
        if (!isRecord(fieldNode)) continue;
        if (asNonEmptyString(fieldNode.name) !== "Status") continue;
        for (const opt of asArray(fieldNode.options)) {
          if (!isRecord(opt)) continue;
          const optName = asNonEmptyString(opt.name);
          if (optName === null) continue;
          if (!seenOptionNames.has(optName)) {
            seenOptionNames.add(optName);
            boardStatusOptions.push(optName);
          }
        }
      }
    }
    if (!isRecord(projectV2.items)) {
      throw new Error(`Incomplete board read: page ${pageIdx + 1} is missing items.`);
    }
    const pageTotal = asNonNegativeSafeInt(projectV2.items.totalCount);
    if (pageTotal === null) {
      throw new Error(
        `Incomplete board read: page ${pageIdx + 1} is missing a valid items.totalCount.`
      );
    }
    lastTotalCount = pageTotal;
    if (!Array.isArray(projectV2.items.nodes)) {
      throw new Error(`Incomplete board read: page ${pageIdx + 1} items.nodes is not an array.`);
    }
    for (const itemNode of projectV2.items.nodes) {
      if (!isRecord(itemNode)) {
        throw new Error(
          `Incomplete board read: page ${pageIdx + 1} contains a null or malformed item.`
        );
      }
      const itemId = asNonEmptyString(itemNode.id);
      if (itemId !== null) {
        if (seenItemIds.has(itemId)) continue;
        seenItemIds.add(itemId);
      }
      rawItems.push(itemNode);
    }
  }
  if (lastTotalCount === null || rawItems.length !== lastTotalCount) {
    throw new Error(
      `Incomplete board read: received ${rawItems.length} cards, expected totalCount ${String(lastTotalCount)}.`
    );
  }
  return {
    boardTitle,
    boardUrl,
    boardUpdatedAtMs,
    boardStatusOptions,
    rawItems
  };
}
function parseBoardItem(item, fallbackIndex) {
  const itemId = asNonEmptyString(item.id) ?? `item-${fallbackIndex + 1}`;
  const statusObj = isRecord(item.status) ? item.status : isRecord(item.fieldValueByName) ? item.fieldValueByName : null;
  const statusName = statusObj ? asNonEmptyString(statusObj.name) : null;
  const placedAtMs = statusObj ? parseTimestampMs(statusObj.updatedAt) : null;
  const content = isRecord(item.content) ? item.content : null;
  const typename = content ? asString(content.__typename) : null;
  const rawItemType = asNonEmptyString(item.type)?.toUpperCase() ?? null;
  let itemType = "redacted";
  let repository = null;
  let number = null;
  let title = "Not visible to this account";
  let url = null;
  let trackerState = "unknown";
  let issueType = null;
  let labels = [];
  let parentRepository = null;
  let parentNumber = null;
  let childrenReported = null;
  let blockedByKeys = [];
  let blockedByTotal = null;
  let prNumber = null;
  let prUrl = null;
  if (content !== null && typename === "Issue") {
    itemType = "issue";
    number = asPositiveSafeInt(content.number);
    title = asNonEmptyString(content.title) ?? (number !== null ? `Issue #${number}` : "Untitled issue");
    url = asNonEmptyString(content.url);
    repository = (isRecord(content.repository) ? asNonEmptyString(content.repository.nameWithOwner) : null) ?? (url !== null ? extractRepoFromUrl(url) : null);
    trackerState = parseTrackerState(content.state, false);
    issueType = isRecord(content.issueType) ? asNonEmptyString(content.issueType.name) : null;
    labels = extractLabelNames(content.labels);
    if (isRecord(content.parent)) {
      const reportedParentNum = asPositiveSafeInt(content.parent.number);
      const reportedParentRepo = isRecord(content.parent.repository) ? asNonEmptyString(content.parent.repository.nameWithOwner) : null;
      if (reportedParentNum !== null && reportedParentRepo !== null) {
        parentNumber = reportedParentNum;
        parentRepository = reportedParentRepo;
      }
    }
    childrenReported = isRecord(content.subIssuesSummary) ? asNonNegativeSafeInt(content.subIssuesSummary.total) : null;
    const blockedBy = extractBlockedBy(content.blockedBy);
    blockedByKeys = blockedBy.keys;
    blockedByTotal = blockedBy.total;
    const linkedPr = extractLinkedPr(content.closedByPullRequestsReferences);
    prNumber = linkedPr.prNumber;
    prUrl = linkedPr.prUrl;
  } else if (content !== null && typename === "PullRequest") {
    itemType = "pull-request";
    number = asPositiveSafeInt(content.number);
    title = asNonEmptyString(content.title) ?? (number !== null ? `PR #${number}` : "Untitled pull request");
    url = asNonEmptyString(content.url);
    repository = (isRecord(content.repository) ? asNonEmptyString(content.repository.nameWithOwner) : null) ?? (url !== null ? extractRepoFromUrl(url) : null);
    trackerState = parseTrackerState(content.state, true);
    labels = extractLabelNames(content.labels);
  } else if (content !== null && (typename === "DraftIssue" || rawItemType === "DRAFT_ISSUE")) {
    itemType = "draft";
    title = asNonEmptyString(content.title) ?? "Draft item";
  } else {
    itemType = "redacted";
    title = "Not visible to this account";
  }
  return {
    itemId,
    statusName,
    placedAtMs,
    itemType,
    repository,
    number,
    title,
    url,
    trackerState,
    issueType,
    labels,
    parentRepository,
    parentNumber,
    childrenReported,
    blockedByKeys,
    blockedByTotal,
    prNumber,
    prUrl
  };
}

// src/mods/simian-space/model/factory/snapshot.ts
function formatBlueprintVersion(blueprint) {
  const machine = blueprint.source.machine.slice(0, 8);
  const lanes = blueprint.source.lanes.slice(0, 8);
  const digest = blueprint.contentDigest.slice(0, 12);
  return digest.length > 0 ? `burndown (${machine}/${lanes}#${digest})` : `burndown (${machine}/${lanes})`;
}
function buildFactorySnapshot(pages, rawBlueprint, fetchedAtMs, options) {
  const blueprint = sanitizeBlueprint(rawBlueprint);
  const { boardTitle, boardUrl, boardUpdatedAtMs, boardStatusOptions, rawItems } = parseBoardPages(pages);
  const { stations, stationById, boardStationByExactStatus, boardOnlyLabels, blueprintOnlyLabels } = buildStationsFromBlueprint(blueprint, boardStatusOptions);
  const { cards, unclassifiedCardIds } = placeItemsIntoCards(
    rawItems,
    boardStationByExactStatus,
    stationById
  );
  linkParentChildCards(cards);
  const phases = buildFactoryPhases(blueprint, stations);
  const { decisionCount, discrepancyCount, blueprintMismatchNote } = summarizeFactoryTotals(
    stations,
    cards,
    blueprintOnlyLabels,
    boardOnlyLabels
  );
  return {
    id: options?.id ?? deriveFactoryId(boardUrl, boardTitle),
    name: boardTitle,
    repository: deriveRepository(cards, boardUrl, boardTitle),
    boardLabel: boardUrl.length > 0 ? boardUrl : boardTitle,
    blueprintVersion: formatBlueprintVersion(blueprint),
    blueprintMismatchNote,
    sourceLabel: options?.sourceLabel ?? "GitHub Projects v2",
    refreshedAtMs: fetchedAtMs,
    boardUpdatedAtMs,
    staleError: null,
    lineState: "unknown",
    pauseReason: null,
    driverLabel: null,
    workforceOccupied: null,
    workforceCapacity: null,
    phases,
    stations,
    cards,
    unclassifiedCardIds,
    decisionCount,
    discrepancyCount
  };
}
function matchOptionsToBlueprintLanes(boardStatusOptions, laneIndex) {
  const matchedLaneKeys = /* @__PURE__ */ new Set();
  const laneByOptionIndex = /* @__PURE__ */ new Map();
  for (let i = 0; i < boardStatusOptions.length; i += 1) {
    const optionName = boardStatusOptions[i];
    if (optionName === void 0) continue;
    const exactLane = laneIndex.byExactLabel.get(optionName);
    if (exactLane !== void 0 && !matchedLaneKeys.has(exactLane.key)) {
      matchedLaneKeys.add(exactLane.key);
      laneByOptionIndex.set(i, exactLane);
    }
  }
  for (let i = 0; i < boardStatusOptions.length; i += 1) {
    if (laneByOptionIndex.has(i)) continue;
    const optionName = boardStatusOptions[i];
    if (optionName === void 0) continue;
    const matchedLane = matchBlueprintLane(optionName, laneIndex, matchedLaneKeys);
    if (matchedLane !== null) {
      matchedLaneKeys.add(matchedLane.key);
      laneByOptionIndex.set(i, matchedLane);
    }
  }
  return { laneByOptionIndex, matchedLaneKeys };
}
function buildStationsFromBlueprint(blueprint, boardStatusOptions) {
  const laneIndex = indexBlueprintLanes(blueprint.lanes);
  const { laneByOptionIndex, matchedLaneKeys } = matchOptionsToBlueprintLanes(
    boardStatusOptions,
    laneIndex
  );
  const usedStationIds = /* @__PURE__ */ new Set();
  const stations = [];
  const stationById = /* @__PURE__ */ new Map();
  const boardStationByExactStatus = /* @__PURE__ */ new Map();
  const boardOnlyLabels = [];
  const blueprintOnlyLabels = [];
  for (let i = 0; i < boardStatusOptions.length; i += 1) {
    const optionName = boardStatusOptions[i];
    if (optionName === void 0) continue;
    const matchedLane = laneByOptionIndex.get(i) ?? null;
    const station = matchedLane !== null ? buildMatchedStation(matchedLane, blueprint, laneIndex, usedStationIds) : buildBoardOnlyStation(optionName, usedStationIds, boardOnlyLabels);
    stations.push(station);
    stationById.set(station.id, station);
    if (!boardStationByExactStatus.has(optionName)) {
      boardStationByExactStatus.set(optionName, station.id);
    }
  }
  for (const lane of blueprint.lanes) {
    if (matchedLaneKeys.has(lane.key)) continue;
    blueprintOnlyLabels.push(lane.name);
    const station = {
      id: lane.key,
      code: lane.key,
      label: lane.name,
      phaseId: `phase-${lane.phase}`,
      column: phaseToColumn(lane.phase),
      presence: "blueprint-only",
      role: lane.role,
      cardIds: [],
      oldestPlacedAtMs: null,
      exits: [],
      metrics: { arrivals: null, departures: null, retries: null, waitingShare: null }
    };
    stations.push(station);
    stationById.set(station.id, station);
  }
  return {
    stations,
    stationById,
    boardStationByExactStatus,
    boardOnlyLabels,
    blueprintOnlyLabels
  };
}
function buildMatchedStation(matchedLane, blueprint, laneIndex, usedStationIds) {
  usedStationIds.add(matchedLane.key);
  const exits = blueprint.edges.filter((edge) => edge.from === matchedLane.key).map((edge) => ({
    toStationId: edge.to,
    label: laneIndex.byKey.get(edge.to)?.name ?? edge.to,
    condition: edge.guard !== null && edge.guard.length > 0 ? `${edge.event} (${edge.guard})` : edge.event
  }));
  return {
    id: matchedLane.key,
    code: matchedLane.key,
    label: matchedLane.name,
    phaseId: `phase-${matchedLane.phase}`,
    column: phaseToColumn(matchedLane.phase),
    presence: "board-and-blueprint",
    role: matchedLane.role,
    cardIds: [],
    oldestPlacedAtMs: null,
    exits,
    metrics: { arrivals: null, departures: null, retries: null, waitingShare: null }
  };
}
function buildBoardOnlyStation(optionName, usedStationIds, boardOnlyLabels) {
  const baseSlug = slugify(optionName);
  let candidateId = `board:${baseSlug}`;
  let suffix = 2;
  while (usedStationIds.has(candidateId)) {
    candidateId = `board:${baseSlug}-${suffix}`;
    suffix += 1;
  }
  usedStationIds.add(candidateId);
  boardOnlyLabels.push(optionName);
  const presence = "board-only";
  return {
    id: candidateId,
    code: "B",
    label: optionName,
    phaseId: "phase-board-only",
    column: "decisions",
    presence,
    role: "unknown",
    cardIds: [],
    oldestPlacedAtMs: null,
    exits: [],
    metrics: { arrivals: null, departures: null, retries: null, waitingShare: null }
  };
}
function placeItemsIntoCards(rawItems, boardStationByExactStatus, stationById) {
  const cards = [];
  const unclassifiedCardIds = [];
  for (let idx = 0; idx < rawItems.length; idx += 1) {
    const item = rawItems[idx];
    if (!item) continue;
    const parsed = parseBoardItem(item, idx);
    let stationId = parsed.statusName !== null ? boardStationByExactStatus.get(parsed.statusName) ?? null : null;
    const kindResult = classifyIssueKind({
      issueType: parsed.issueType,
      labels: parsed.labels,
      title: parsed.title
    });
    const targetStation = stationId !== null ? stationById.get(stationId) : void 0;
    let discrepancy = null;
    if (targetStation !== void 0) {
      targetStation.cardIds.push(parsed.itemId);
      if (parsed.placedAtMs !== null && (targetStation.oldestPlacedAtMs === null || parsed.placedAtMs < targetStation.oldestPlacedAtMs)) {
        targetStation.oldestPlacedAtMs = parsed.placedAtMs;
      }
      if (targetStation.role !== "unknown") {
        if (parsed.trackerState === "closed" && targetStation.role !== "done") {
          discrepancy = "Closed in tracker while recorded outside Done";
        } else if (parsed.trackerState === "open" && targetStation.role === "done") {
          discrepancy = "Open in tracker while recorded in Done";
        }
      }
    } else {
      stationId = null;
      unclassifiedCardIds.push(parsed.itemId);
    }
    const flag = discrepancy !== null ? "discrepancy" : targetStation?.role === "decision" ? "decision" : targetStation?.role === "dlq" ? "dead-letter" : null;
    cards.push({
      id: parsed.itemId,
      itemType: parsed.itemType,
      repository: parsed.repository,
      number: parsed.number,
      title: parsed.title,
      kind: kindResult.kind,
      kindSource: kindResult.kindSource,
      stationId,
      trackerState: parsed.trackerState,
      discrepancy,
      flag,
      isParent: false,
      parentRepository: parsed.parentRepository,
      parentNumber: parsed.parentNumber,
      childKeys: [],
      childrenReported: parsed.childrenReported,
      blockedByKeys: parsed.blockedByKeys,
      blockedByTotal: parsed.blockedByTotal,
      waitReason: null,
      placedAtMs: parsed.placedAtMs,
      seatLabel: null,
      bodyId: null,
      worktreePath: null,
      prNumber: parsed.prNumber,
      prUrl: parsed.prUrl,
      url: parsed.url,
      latestEvidence: null
    });
  }
  return { cards, unclassifiedCardIds };
}
function linkParentChildCards(cards) {
  const childrenByParent = /* @__PURE__ */ new Map();
  const childSetByParent = /* @__PURE__ */ new Map();
  for (const card of cards) {
    const parentKey = cardParentKey(card);
    const childKey = cardIdentityKey(card);
    if (parentKey === null || childKey === null || childKey === parentKey) continue;
    let list = childrenByParent.get(parentKey);
    let seen = childSetByParent.get(parentKey);
    if (!(list && seen)) {
      list = [];
      seen = /* @__PURE__ */ new Set();
      childrenByParent.set(parentKey, list);
      childSetByParent.set(parentKey, seen);
    }
    if (!seen.has(childKey)) {
      seen.add(childKey);
      list.push(childKey);
    }
  }
  for (const card of cards) {
    const selfKey = cardIdentityKey(card);
    if (selfKey !== null) {
      const linked = childrenByParent.get(selfKey);
      if (linked) {
        card.childKeys = [...linked];
      }
    }
    card.isParent = card.childKeys.length > 0 || card.childrenReported !== null && card.childrenReported > 0;
  }
}
function buildFactoryPhases(blueprint, stations) {
  const phases = [];
  const coveredPhaseIds = /* @__PURE__ */ new Set();
  for (const bpPhase of blueprint.phases) {
    const phaseId = `phase-${bpPhase.key}`;
    coveredPhaseIds.add(phaseId);
    const stationIds = stations.filter((s) => s.phaseId === phaseId).map((s) => s.id);
    phases.push({
      id: phaseId,
      label: bpPhase.key === "dead-letters" ? "Recovery" : bpPhase.label,
      column: phaseToColumn(bpPhase.key),
      stationIds,
      collapsedByDefault: bpPhase.key === "terminal"
    });
  }
  const boardOnlyStationIds = stations.filter((s) => s.phaseId === "phase-board-only").map((s) => s.id);
  if (boardOnlyStationIds.length > 0) {
    coveredPhaseIds.add("phase-board-only");
    phases.push({
      id: "phase-board-only",
      label: "Board-only statuses",
      column: "decisions",
      stationIds: boardOnlyStationIds,
      collapsedByDefault: false
    });
  }
  for (const station of stations) {
    if (coveredPhaseIds.has(station.phaseId)) continue;
    coveredPhaseIds.add(station.phaseId);
    phases.push({
      id: station.phaseId,
      label: station.phaseId.replace(/^phase-/, ""),
      column: station.column,
      stationIds: stations.filter((s) => s.phaseId === station.phaseId).map((s) => s.id),
      collapsedByDefault: false
    });
  }
  return phases;
}
function summarizeFactoryTotals(stations, cards, blueprintOnlyLabels, boardOnlyLabels) {
  let decisionCount = 0;
  for (const station of stations) {
    if (station.role === "decision") {
      decisionCount += station.cardIds.length;
    }
  }
  let discrepancyCount = 0;
  for (const card of cards) {
    if (card.discrepancy !== null) {
      discrepancyCount += 1;
    }
  }
  let blueprintMismatchNote = null;
  if (blueprintOnlyLabels.length > 0 && boardOnlyLabels.length > 0) {
    blueprintMismatchNote = `Board lacks blueprint lane(s): ${blueprintOnlyLabels.join(", ")}; board-only status(es): ${boardOnlyLabels.join(", ")}`;
  } else if (blueprintOnlyLabels.length > 0) {
    blueprintMismatchNote = `Board lacks blueprint lane(s): ${blueprintOnlyLabels.join(", ")}`;
  } else if (boardOnlyLabels.length > 0) {
    blueprintMismatchNote = `Board has extra status(es) not in blueprint: ${boardOnlyLabels.join(", ")}`;
  }
  return { decisionCount, discrepancyCount, blueprintMismatchNote };
}
function stripLeadingEmoji(raw) {
  return raw.replace(/^[^\p{L}\p{N}]+/u, "").trim().replace(/\s+/g, " ").toLowerCase();
}
function slugify(raw) {
  const slug = raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug : "status";
}
function phaseToColumn(phaseKey) {
  switch (phaseKey) {
    case "carving":
    case "waits":
      return "carving";
    case "panel":
    case "human":
    case "dead-letters":
    case "board-only":
      return "decisions";
    case "appraisal":
    case "ready":
    case "work":
    case "review":
    case "landing":
    case "terminal":
      return "delivery";
    default:
      return "delivery";
  }
}
function indexBlueprintLanes(lanes) {
  const byKey = /* @__PURE__ */ new Map();
  const byExactLabel = /* @__PURE__ */ new Map();
  const byLabel = /* @__PURE__ */ new Map();
  const byName = /* @__PURE__ */ new Map();
  const byStripped = /* @__PURE__ */ new Map();
  for (const lane of lanes) {
    byKey.set(lane.key, lane);
    const exactLabel = lane.label.trim();
    if (exactLabel.length > 0 && !byExactLabel.has(exactLabel)) {
      byExactLabel.set(exactLabel, lane);
    }
    const labelKey = normalizeStatusKey(lane.label);
    if (labelKey.length > 0 && !byLabel.has(labelKey)) {
      byLabel.set(labelKey, lane);
    }
    const nameKey = normalizeStatusKey(lane.name);
    if (nameKey.length > 0 && !byName.has(nameKey)) {
      byName.set(nameKey, lane);
    }
    const strippedName = stripLeadingEmoji(lane.name);
    if (strippedName.length > 0 && !byStripped.has(strippedName)) {
      byStripped.set(strippedName, lane);
    }
    const strippedLabel = stripLeadingEmoji(lane.label);
    if (strippedLabel.length > 0 && !byStripped.has(strippedLabel)) {
      byStripped.set(strippedLabel, lane);
    }
  }
  return { byKey, byExactLabel, byLabel, byName, byStripped };
}
function matchBlueprintLane(optionName, index, matchedKeys) {
  const normalized = normalizeStatusKey(optionName);
  if (normalized.length === 0) return null;
  const byLabel = index.byLabel.get(normalized);
  if (byLabel && !matchedKeys.has(byLabel.key)) {
    return byLabel;
  }
  const byName = index.byName.get(normalized);
  if (byName && !matchedKeys.has(byName.key)) {
    return byName;
  }
  const stripped = stripLeadingEmoji(optionName);
  if (stripped.length > 0) {
    const byStripped = index.byStripped.get(stripped);
    if (byStripped && !matchedKeys.has(byStripped.key)) {
      return byStripped;
    }
  }
  return null;
}
function extractBoardOwner(url) {
  const match = /^https?:\/\/[^/]+\/(?:orgs|users)\/([^/]+)\/projects\/(\d+)/i.exec(url);
  if (match?.[1] && match[2]) {
    return `${match[1]}/projects/${match[2]}`;
  }
  return null;
}
function deriveFactoryId(boardUrl, boardTitle) {
  const ownerProj = extractBoardOwner(boardUrl);
  if (ownerProj !== null) {
    return `factory:${ownerProj}`;
  }
  return `factory:${slugify(boardTitle)}`;
}
function deriveRepository(cards, boardUrl, boardTitle) {
  const repos = /* @__PURE__ */ new Set();
  for (const card of cards) {
    const repo = card.repository ?? (card.url !== null ? extractRepoFromUrl(card.url) : null);
    if (repo !== null) {
      repos.add(repo);
    }
  }
  if (repos.size === 1) {
    const [only] = repos;
    if (only) return only;
  }
  const ownerMatch = /^https?:\/\/[^/]+\/(?:orgs|users)\/([^/]+)\/projects\/\d+/i.exec(boardUrl);
  if (ownerMatch?.[1]) {
    return repos.size > 1 ? `${ownerMatch[1]} (${repos.size} repos)` : ownerMatch[1];
  }
  return boardTitle;
}

// src/mods/simian-space/io/cache.ts
var DATA_SUBDIR = "data/simian-space";
var BOARD_CONFIG_FILE = "board-config.json";
var FACTORY_CACHE_FILE = "factory-cache.json";
var BOARD_CONFIG_VERSION = 1;
var FACTORY_CACHE_VERSION = 4;
var MAX_CACHE_BYTES = 1048576;
function utf8ByteLength(text) {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 128) {
      bytes += 1;
    } else if (code < 2048) {
      bytes += 2;
    } else if (code >= 55296 && code <= 56319 && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 56320 && next <= 57343) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}
function formatMiB(bytes) {
  const mib = bytes / 1048576;
  return `${mib.toFixed(mib >= 10 ? 1 : 2)} MiB`;
}
function formatCacheNotice(result) {
  if (result.saved || result.reason === "checking") {
    return null;
  }
  if (result.reason === "too-large") {
    return `Board too large to cache locally (${formatMiB(result.bytes)} exceeds ${formatMiB(result.maxBytes)} limit); live refreshes still work.`;
  }
  if (result.reason === "unreadable-prior") {
    return `Cache save failed. Remove ${DATA_SUBDIR}/${FACTORY_CACHE_FILE} from your Herdr home to let caching resume. Live refreshes still work.`;
  }
  return "Could not save the board cache this time. Live refreshes still work.";
}
function formatUnreadableConfigNotice() {
  return `Cannot read ${DATA_SUBDIR}/${BOARD_CONFIG_FILE} in your Herdr home. Move it aside, then save your settings again.`;
}
function formatConfigSaveNotice(result) {
  if (result.saved || result.reason === "checking") {
    return null;
  }
  if (result.reason === "unreadable-prior") {
    return `Settings apply only to this session. Move ${DATA_SUBDIR}/${BOARD_CONFIG_FILE} aside in your Herdr home, then save again.`;
  }
  return "Could not save board settings this time. Changes apply only to this session.";
}
var CARD_ITEM_TYPES = /* @__PURE__ */ new Set(["issue", "pull-request", "draft", "redacted"]);
var CARD_FLAGS = /* @__PURE__ */ new Set(["discrepancy", "decision", "dead-letter"]);
var ISSUE_KINDS = /* @__PURE__ */ new Set(["feature", "fix", "test", "refactor", "docs", "unknown"]);
var KIND_SOURCES = /* @__PURE__ */ new Set(["issue-type", "label", "title-prefix"]);
var TRACKER_STATES = /* @__PURE__ */ new Set(["open", "closed", "unknown"]);
var STATION_COLUMNS = /* @__PURE__ */ new Set(["carving", "delivery", "decisions"]);
var STATION_PRESENCES = /* @__PURE__ */ new Set([
  "board-and-blueprint",
  "board-only",
  "blueprint-only"
]);
var STATION_ROLES = /* @__PURE__ */ new Set([
  "work",
  "decision",
  "parked",
  "dlq",
  "done",
  "unknown"
]);
var LINE_STATES = /* @__PURE__ */ new Set(["active", "paused", "finishing", "unknown"]);
function hasControlChar(value) {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 31 || code === 127) return true;
  }
  return false;
}
function isNullableValidEpochMs(value) {
  return value === null || isValidEpochMs(value);
}
function isNullableNonNegativeSafeInt(value) {
  return value === null || isNonNegativeSafeInt(value);
}
function isNullablePositiveSafeInt(value) {
  return value === null || isPositiveSafeInt(value);
}
function isNullableString(value) {
  return value === null || typeof value === "string";
}
function parseStringArray2(value) {
  if (!Array.isArray(value)) return null;
  const out = [];
  for (const item of value) {
    if (typeof item !== "string") return null;
    out.push(item);
  }
  return out;
}
function parseEnum(value, allowed) {
  if (typeof value !== "string") return null;
  for (const candidate of allowed) {
    if (candidate === value) return candidate;
  }
  return null;
}
function parsePhase(raw) {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || typeof raw.label !== "string") return null;
  const column = parseEnum(raw.column, STATION_COLUMNS);
  const stationIds = parseStringArray2(raw.stationIds);
  if (column === null || stationIds === null || typeof raw.collapsedByDefault !== "boolean") {
    return null;
  }
  return {
    id: raw.id,
    label: raw.label,
    column,
    stationIds,
    collapsedByDefault: raw.collapsedByDefault
  };
}
function parseStationExits(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const entry of raw) {
    if (!isRecord(entry)) return null;
    if (typeof entry.toStationId !== "string" || typeof entry.label !== "string" || typeof entry.condition !== "string") {
      return null;
    }
    out.push({
      toStationId: entry.toStationId,
      label: entry.label,
      condition: entry.condition
    });
  }
  return out;
}
function parseStationMetrics(raw) {
  if (!isRecord(raw)) return null;
  if (!(isNullableNonNegativeSafeInt(raw.arrivals) && isNullableNonNegativeSafeInt(raw.departures) && isNullableNonNegativeSafeInt(raw.retries) && isNullableString(raw.waitingShare))) {
    return null;
  }
  return {
    arrivals: raw.arrivals,
    departures: raw.departures,
    retries: raw.retries,
    waitingShare: raw.waitingShare
  };
}
function parseStation(raw) {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || typeof raw.code !== "string" || typeof raw.label !== "string" || typeof raw.phaseId !== "string") {
    return null;
  }
  const column = parseEnum(raw.column, STATION_COLUMNS);
  const presence = parseEnum(raw.presence, STATION_PRESENCES);
  const role = parseEnum(raw.role, STATION_ROLES);
  const cardIds = parseStringArray2(raw.cardIds);
  const exits = parseStationExits(raw.exits);
  const metrics = parseStationMetrics(raw.metrics);
  if (column === null || presence === null || role === null || cardIds === null || exits === null || metrics === null || !isNullableValidEpochMs(raw.oldestPlacedAtMs)) {
    return null;
  }
  return {
    id: raw.id,
    code: raw.code,
    label: raw.label,
    phaseId: raw.phaseId,
    column,
    presence,
    role,
    cardIds,
    oldestPlacedAtMs: raw.oldestPlacedAtMs,
    exits,
    metrics
  };
}
function parseCard(raw) {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || typeof raw.title !== "string") return null;
  if (!isNullablePositiveSafeInt(raw.number)) return null;
  const itemType = parseEnum(raw.itemType, CARD_ITEM_TYPES);
  if (itemType === null) return null;
  const kind = parseEnum(raw.kind, ISSUE_KINDS);
  if (kind === null) return null;
  let kindSource;
  if (raw.kindSource === null) {
    kindSource = null;
  } else {
    const parsedSource = parseEnum(raw.kindSource, KIND_SOURCES);
    if (parsedSource === null) return null;
    kindSource = parsedSource;
  }
  const trackerState = parseEnum(raw.trackerState, TRACKER_STATES);
  let flag;
  if (raw.flag === null) {
    flag = null;
  } else {
    const parsedFlag = parseEnum(raw.flag, CARD_FLAGS);
    flag = parsedFlag !== null ? parsedFlag : void 0;
  }
  const childKeys = parseStringArray2(raw.childKeys);
  const blockedByKeys = parseStringArray2(raw.blockedByKeys);
  let blockedByTotal;
  if (raw.blockedByTotal === null) {
    blockedByTotal = null;
  } else if (isNonNegativeSafeInt(raw.blockedByTotal)) {
    blockedByTotal = raw.blockedByTotal;
  }
  if (trackerState === null || childKeys === null || blockedByKeys === null || blockedByTotal === void 0 || !isNullableString(raw.repository) || !isNullableString(raw.stationId) || !isNullableString(raw.discrepancy) || flag === void 0 || typeof raw.isParent !== "boolean" || !isNullableString(raw.parentRepository) || !isNullablePositiveSafeInt(raw.parentNumber) || !isNullableNonNegativeSafeInt(raw.childrenReported) || !isNullableString(raw.waitReason) || !isNullableValidEpochMs(raw.placedAtMs) || !isNullableString(raw.seatLabel) || !isNullableString(raw.bodyId) || !isNullableString(raw.worktreePath) || !isNullablePositiveSafeInt(raw.prNumber) || !isNullableString(raw.prUrl) || !isNullableString(raw.url) || !isNullableString(raw.latestEvidence)) {
    return null;
  }
  return {
    id: raw.id,
    itemType,
    repository: raw.repository,
    number: raw.number,
    title: raw.title,
    kind,
    kindSource,
    stationId: raw.stationId,
    trackerState,
    discrepancy: raw.discrepancy,
    flag,
    isParent: raw.isParent,
    parentRepository: raw.parentRepository,
    parentNumber: raw.parentNumber,
    childKeys,
    childrenReported: raw.childrenReported,
    blockedByKeys,
    blockedByTotal,
    waitReason: raw.waitReason,
    placedAtMs: raw.placedAtMs,
    seatLabel: raw.seatLabel,
    bodyId: raw.bodyId,
    worktreePath: raw.worktreePath,
    prNumber: raw.prNumber,
    prUrl: raw.prUrl,
    url: raw.url,
    latestEvidence: raw.latestEvidence
  };
}
function parseFactory(raw) {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || typeof raw.name !== "string" || typeof raw.repository !== "string" || typeof raw.boardLabel !== "string" || typeof raw.blueprintVersion !== "string" || !isNullableString(raw.blueprintMismatchNote) || typeof raw.sourceLabel !== "string" || !isValidEpochMs(raw.refreshedAtMs) || !isNullableValidEpochMs(raw.boardUpdatedAtMs) || !isNullableString(raw.staleError) || !isNullableString(raw.pauseReason) || !isNullableString(raw.driverLabel) || !isNullableNonNegativeSafeInt(raw.workforceOccupied) || !isNullableNonNegativeSafeInt(raw.workforceCapacity) || !isNonNegativeSafeInt(raw.decisionCount) || !isNonNegativeSafeInt(raw.discrepancyCount)) {
    return null;
  }
  const lineState = parseEnum(raw.lineState, LINE_STATES);
  const unclassifiedCardIds = parseStringArray2(raw.unclassifiedCardIds);
  if (lineState === null || unclassifiedCardIds === null) return null;
  if (!(Array.isArray(raw.phases) && Array.isArray(raw.stations) && Array.isArray(raw.cards))) {
    return null;
  }
  const phases = [];
  for (const item of raw.phases) {
    const parsed = parsePhase(item);
    if (parsed === null) return null;
    phases.push(parsed);
  }
  const stations = [];
  for (const item of raw.stations) {
    const parsed = parseStation(item);
    if (parsed === null) return null;
    stations.push(parsed);
  }
  const cards = [];
  for (const item of raw.cards) {
    const parsed = parseCard(item);
    if (parsed === null) return null;
    cards.push(parsed);
  }
  return {
    id: raw.id,
    name: raw.name,
    repository: raw.repository,
    boardLabel: raw.boardLabel,
    blueprintVersion: raw.blueprintVersion,
    blueprintMismatchNote: raw.blueprintMismatchNote,
    sourceLabel: raw.sourceLabel,
    refreshedAtMs: raw.refreshedAtMs,
    boardUpdatedAtMs: raw.boardUpdatedAtMs,
    staleError: raw.staleError,
    lineState,
    pauseReason: raw.pauseReason,
    driverLabel: raw.driverLabel,
    workforceOccupied: raw.workforceOccupied,
    workforceCapacity: raw.workforceCapacity,
    phases,
    stations,
    cards,
    unclassifiedCardIds,
    decisionCount: raw.decisionCount,
    discrepancyCount: raw.discrepancyCount
  };
}
function parseBoardConfig(raw) {
  if (!isRecord(raw)) return null;
  if (raw.version !== void 0 && raw.version !== BOARD_CONFIG_VERSION) return null;
  if (typeof raw.url !== "string") return null;
  const url = raw.url.trim();
  if (url.length === 0 || hasControlChar(url)) return null;
  if (!isNullableString(raw.machine)) return null;
  const machine = raw.machine === null ? null : raw.machine.trim();
  if (machine !== null && (machine.length === 0 || hasControlChar(machine))) return null;
  return {
    url,
    machine
  };
}
function parseCachedFactory(raw) {
  if (!isRecord(raw)) return null;
  if (raw.version !== FACTORY_CACHE_VERSION) return null;
  if (typeof raw.url !== "string") return null;
  const url = raw.url.trim();
  if (url.length === 0 || hasControlChar(url)) return null;
  if (!isNullableString(raw.machine)) return null;
  if (!isValidEpochMs(raw.fetchedAtMs)) return null;
  const factory = parseFactory(raw.factory);
  if (factory === null) return null;
  const machine = raw.machine === null ? null : raw.machine.trim();
  if (machine !== null && (machine.length === 0 || hasControlChar(machine))) return null;
  return {
    url,
    machine,
    fetchedAtMs: raw.fetchedAtMs,
    factory
  };
}
function resolveDataFile(fileName, deps) {
  const homeDir = (deps?.appHome ?? appHome)();
  const normalizedHome = homeDir.replace(/[\\/]+$/, "");
  return `${normalizedHome}/${DATA_SUBDIR}/${fileName}`;
}
async function readJsonFileDetailed(path, deps) {
  const read = deps?.readTextFile ?? readTextFile;
  let text;
  try {
    text = await read(path);
  } catch {
    return { parsed: null, unreadable: true };
  }
  if (text === null) return { parsed: null, unreadable: false };
  try {
    return { parsed: JSON.parse(text), unreadable: false };
  } catch {
    return { parsed: null, unreadable: false };
  }
}
async function readJsonFile(path, deps) {
  return (await readJsonFileDetailed(path, deps)).parsed;
}
async function writeCompactJsonFile(path, payload, deps) {
  const isChecking2 = deps?.checking ?? checking2;
  if (isChecking2()) return { saved: false, reason: "checking" };
  const serialized = JSON.stringify(payload);
  const bytes = utf8ByteLength(serialized);
  const maxBytes = deps?.maxBytes ?? MAX_CACHE_BYTES;
  if (bytes > maxBytes) {
    return { saved: false, reason: "too-large", bytes, maxBytes };
  }
  const read = deps?.readTextFile ?? readTextFile;
  const write = deps?.writeTextFile ?? writeTextFile;
  let expected = null;
  let priorUnreadable = false;
  try {
    expected = await read(path);
  } catch {
    priorUnreadable = true;
    expected = null;
  }
  try {
    await write(path, serialized, expected);
    return { saved: true, bytes };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (priorUnreadable) {
      return { saved: false, reason: "unreadable-prior", message };
    }
    return { saved: false, reason: "write-failed", message };
  }
}
async function loadBoardConfigDetailed(deps) {
  const path = resolveDataFile(BOARD_CONFIG_FILE, deps);
  const { parsed, unreadable } = await readJsonFileDetailed(path, deps);
  return { config: parseBoardConfig(parsed), unreadable };
}
async function loadBoardConfig(deps) {
  return (await loadBoardConfigDetailed(deps)).config;
}
function saveBoardConfig(config, deps) {
  const path = resolveDataFile(BOARD_CONFIG_FILE, deps);
  return writeCompactJsonFile(path, { version: BOARD_CONFIG_VERSION, ...config }, deps);
}
async function loadCachedFactory(url, machine, deps) {
  const path = resolveDataFile(FACTORY_CACHE_FILE, deps);
  const parsed = await readJsonFile(path, deps);
  const entry = parseCachedFactory(parsed);
  const normalizedMachine = machine !== null && machine.trim().length > 0 ? machine.trim() : null;
  const expectedBlueprint = deps?.expectedBlueprintVersion ?? formatBlueprintVersion(BURNDOWN_BLUEPRINT);
  if (entry === null || entry.url !== url.trim() || entry.machine !== normalizedMachine || entry.factory.blueprintVersion !== expectedBlueprint) {
    return null;
  }
  return entry;
}
function saveCachedFactory(entry, deps) {
  const path = resolveDataFile(FACTORY_CACHE_FILE, deps);
  return writeCompactJsonFile(path, { version: FACTORY_CACHE_VERSION, ...entry }, deps);
}

// src/mods/simian-space/model/board-url.ts
var GITHUB_HTTPS_PREFIX = /^https:\/\/github\.com\/(.*)$/i;
var GITHUB_LOGIN_PATTERN = /^[A-Za-z0-9-]+$/;
var POSITIVE_INT_PATTERN = /^[1-9]\d*$/;
function stripQueryAndFragment(pathWithSuffix) {
  const queryIndex = pathWithSuffix.indexOf("?");
  const hashIndex = pathWithSuffix.indexOf("#");
  let end = pathWithSuffix.length;
  if (queryIndex !== -1 && queryIndex < end) end = queryIndex;
  if (hashIndex !== -1 && hashIndex < end) end = hashIndex;
  return pathWithSuffix.slice(0, end);
}
function parseBoardUrl(rawUrl) {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || /\s/.test(trimmed)) return null;
  const prefixMatch = GITHUB_HTTPS_PREFIX.exec(trimmed);
  if (prefixMatch === null) return null;
  const rest = prefixMatch[1];
  if (rest === void 0) return null;
  const pathWithoutSuffix = stripQueryAndFragment(rest);
  const path = pathWithoutSuffix.endsWith("/") ? pathWithoutSuffix.slice(0, -1) : pathWithoutSuffix;
  if (path.length === 0) return null;
  const segments = path.split("/");
  if (segments.length !== 4 && segments.length !== 6) return null;
  const scope = segments[0];
  const owner = segments[1];
  const projectsLiteral = segments[2];
  const numberSegment = segments[3];
  if (scope === void 0 || owner === void 0 || projectsLiteral === void 0 || numberSegment === void 0) {
    return null;
  }
  let ownerType;
  if (scope === "orgs") {
    ownerType = "org";
  } else if (scope === "users") {
    ownerType = "user";
  } else {
    return null;
  }
  if (projectsLiteral !== "projects") return null;
  if (!GITHUB_LOGIN_PATTERN.test(owner)) return null;
  if (!POSITIVE_INT_PATTERN.test(numberSegment)) return null;
  if (segments.length === 6) {
    const viewsLiteral = segments[4];
    const viewNumber = segments[5];
    if (viewsLiteral !== "views" || viewNumber === void 0) return null;
    if (!POSITIVE_INT_PATTERN.test(viewNumber)) return null;
  }
  const parsedNumber = Number.parseInt(numberSegment, 10);
  if (!Number.isSafeInteger(parsedNumber) || parsedNumber <= 0) return null;
  return {
    ownerType,
    owner,
    number: parsedNumber,
    url: `https://github.com/${scope}/${owner}/projects/${parsedNumber}`
  };
}

// src/mods/simian-space/model/factory/load.ts
function beginFactoryLoad(state) {
  switch (state.kind) {
    case "never-loaded":
    case "failed":
      return { kind: "loading", previous: null };
    case "loading":
      return { kind: "loading", previous: state.previous };
    case "ready":
    case "stale":
      return { kind: "loading", previous: state.current };
  }
}
function completeFactoryLoad(factory, fetchedAtMs) {
  return {
    kind: "ready",
    current: { factory, fetchedAtMs }
  };
}
function failFactoryLoad(state, failure) {
  switch (state.kind) {
    case "ready":
    case "stale":
      return { kind: "stale", current: state.current, failure };
    case "loading":
      if (state.previous !== null) {
        return { kind: "stale", current: state.previous, failure };
      }
      return { kind: "failed", failure };
    case "never-loaded":
    case "failed":
      return { kind: "failed", failure };
  }
}
var FACTORY_REFRESH_INTERVAL_MS = 5 * 60 * 1e3;
function activeLoadedFactory(state) {
  switch (state.kind) {
    case "ready":
    case "stale":
      return state.current.factory;
    case "loading":
      return state.previous?.factory ?? null;
    case "never-loaded":
    case "failed":
      return null;
  }
}
function shouldAutoRefreshFactory(opts) {
  if (!opts.hasConfig || opts.demoMode || opts.isChecking || !opts.isVisible || opts.inFlight) {
    return false;
  }
  if (opts.lastAttemptAtMs === null) {
    return true;
  }
  return opts.nowMs - opts.lastAttemptAtMs >= FACTORY_REFRESH_INTERVAL_MS;
}
function canStartManualFactoryRefresh(opts) {
  return opts.hasConfig && !opts.demoMode && !opts.isChecking && !opts.inFlight;
}

// src/mods/simian-space/io/factory-loader.ts
var FactoryLoader = class {
  deps;
  boardConfig = null;
  loadState = { kind: "never-loaded" };
  configNotice = null;
  cacheNotice = null;
  editingConfig = false;
  urlDraft = "";
  machineDraft = null;
  refreshInFlight = false;
  lastAttemptAtMs = null;
  refreshGeneration = 0;
  configSaveGeneration = 0;
  initGeneration = 0;
  initTask = null;
  refreshTask = null;
  configSaveTask = null;
  constructor(deps) {
    this.deps = deps;
  }
  snapshot() {
    return {
      boardConfig: this.boardConfig,
      loadState: this.loadState,
      activeFactory: activeLoadedFactory(this.loadState),
      configNotice: this.configNotice,
      cacheNotice: this.cacheNotice,
      editingConfig: this.editingConfig,
      urlDraft: this.urlDraft,
      machineDraft: this.machineDraft,
      savingOrLoading: this.refreshInFlight || this.loadState.kind === "loading"
    };
  }
  startInit(host) {
    if (this.deps.isChecking()) return;
    const initGen = ++this.initGeneration;
    const saveGenAtStart = this.configSaveGeneration;
    this.initTask = host.spawn(async (asyncHost) => {
      try {
        const loaded = this.deps.loadConfigDetailed ? await this.deps.loadConfigDetailed() : { config: await this.deps.loadConfig(), unreadable: false };
        if (initGen !== this.initGeneration || saveGenAtStart !== this.configSaveGeneration) {
          return;
        }
        if (loaded.unreadable) {
          this.configNotice = this.deps.formatUnreadableConfigNotice?.() ?? "Cannot read data/simian-space/board-config.json in your Herdr home. Move it aside, then save your settings again.";
          asyncHost.notify();
        }
        const config = loaded.config;
        if (config === null) return;
        this.boardConfig = config;
        this.urlDraft = config.url;
        this.machineDraft = config.machine;
        this.deps.onSyncUrlDraft?.(config.url);
        const cached = await this.deps.loadCache(config.url, config.machine);
        if (initGen !== this.initGeneration || saveGenAtStart !== this.configSaveGeneration) {
          return;
        }
        if (cached !== null) {
          this.loadState = completeFactoryLoad(cached.factory, cached.fetchedAtMs);
          asyncHost.notify();
        }
        if (!this.deps.isDemoMode()) {
          this.startRefresh(asyncHost);
        }
      } finally {
        if (initGen === this.initGeneration) {
          this.initTask = null;
        }
      }
    });
  }
  startRefresh(host) {
    const config = this.boardConfig;
    if (config === null || !canStartManualFactoryRefresh({
      hasConfig: true,
      demoMode: this.deps.isDemoMode(),
      isChecking: this.deps.isChecking(),
      inFlight: this.refreshInFlight
    })) {
      return;
    }
    const target = parseBoardUrl(config.url);
    if (target === null) {
      this.loadState = failFactoryLoad(
        this.loadState,
        "Saved board URL is not a valid GitHub org or user project URL."
      );
      host.notify();
      return;
    }
    this.refreshInFlight = true;
    this.lastAttemptAtMs = this.deps.now();
    this.loadState = beginFactoryLoad(this.loadState);
    const generation = ++this.refreshGeneration;
    host.notify();
    this.refreshTask = host.spawn(async (asyncHost) => {
      try {
        const pages = await this.deps.fetchPages(target, { machine: config.machine });
        if (generation !== this.refreshGeneration) return;
        const fetchedAtMs = this.deps.now();
        const factory = this.deps.buildSnapshot(pages, fetchedAtMs);
        this.loadState = completeFactoryLoad(factory, fetchedAtMs);
        this.deps.onSnapshotFetchedAt?.(fetchedAtMs);
        const saveResult = await this.deps.saveCache({
          url: target.url,
          machine: config.machine,
          fetchedAtMs,
          factory
        });
        if (generation === this.refreshGeneration) {
          this.cacheNotice = this.deps.formatCacheNotice(saveResult);
        }
      } catch (error) {
        if (generation !== this.refreshGeneration) return;
        const message = error instanceof Error ? error.message : String(error);
        this.loadState = failFactoryLoad(this.loadState, message);
      } finally {
        if (generation === this.refreshGeneration) {
          this.refreshInFlight = false;
          this.refreshTask = null;
          asyncHost.notify();
        }
      }
    });
  }
  maybeAutoRefresh(host, nowMs) {
    if (!shouldAutoRefreshFactory({
      hasConfig: this.boardConfig !== null,
      demoMode: this.deps.isDemoMode(),
      isChecking: this.deps.isChecking(),
      isVisible: this.deps.isVisible(),
      inFlight: this.refreshInFlight,
      lastAttemptAtMs: this.lastAttemptAtMs,
      nowMs
    })) {
      return false;
    }
    this.startRefresh(host);
    return true;
  }
  openConfig() {
    this.editingConfig = true;
    this.urlDraft = this.boardConfig?.url ?? this.urlDraft;
    this.machineDraft = this.boardConfig?.machine ?? null;
    this.deps.onSyncUrlDraft?.(this.urlDraft);
  }
  setUrlDraft(nextUrl) {
    if (nextUrl === this.urlDraft) return false;
    this.urlDraft = nextUrl;
    return true;
  }
  setMachineDraft(machine) {
    if (machine === this.machineDraft) return false;
    this.machineDraft = machine;
    return true;
  }
  cancelConfig() {
    if (this.boardConfig === null) return false;
    this.editingConfig = false;
    this.urlDraft = this.boardConfig.url;
    this.machineDraft = this.boardConfig.machine;
    this.deps.onSyncUrlDraft?.(this.boardConfig.url);
    return true;
  }
  saveConfig(host) {
    const parsed = parseBoardUrl(this.urlDraft);
    if (parsed === null || this.deps.isChecking()) return false;
    const nextConfig = {
      url: parsed.url,
      machine: this.machineDraft
    };
    const urlChanged = this.boardConfig?.url !== nextConfig.url;
    const machineChanged = this.boardConfig?.machine !== nextConfig.machine;
    const targetChanged = urlChanged || machineChanged;
    this.boardConfig = nextConfig;
    this.urlDraft = nextConfig.url;
    this.deps.onSyncUrlDraft?.(nextConfig.url);
    this.editingConfig = false;
    if (this.initTask !== null) {
      this.initTask.cancel();
      this.initTask = null;
    }
    this.initGeneration += 1;
    if (this.configSaveTask !== null) {
      this.configSaveTask.cancel();
      this.configSaveTask = null;
    }
    if (targetChanged) {
      if (this.refreshTask !== null) {
        this.refreshTask.cancel();
        this.refreshTask = null;
      }
      this.refreshInFlight = false;
      this.refreshGeneration += 1;
      this.loadState = { kind: "never-loaded" };
      this.cacheNotice = null;
    }
    const saveGen = ++this.configSaveGeneration;
    host.notify();
    this.configSaveTask = host.spawn(async (asyncHost) => {
      try {
        try {
          const saveResult = await this.deps.saveConfig(nextConfig);
          if (saveGen === this.configSaveGeneration) {
            if (saveResult !== void 0) {
              this.configNotice = this.deps.formatConfigSaveNotice?.(saveResult) ?? (saveResult.saved || saveResult.reason === "checking" ? null : saveResult.reason === "unreadable-prior" ? "Settings apply only to this session. Move data/simian-space/board-config.json aside in your Herdr home, then save again." : "Could not save board settings this time. Changes apply only to this session.");
            } else {
              this.configNotice = null;
            }
            asyncHost.notify();
          }
        } catch (error) {
          if (saveGen === this.configSaveGeneration) {
            const fallbackResult = {
              saved: false,
              reason: "write-failed",
              message: error instanceof Error ? error.message : String(error)
            };
            this.configNotice = this.deps.formatConfigSaveNotice?.(fallbackResult) ?? "Could not save board settings this time. Changes apply only to this session.";
            asyncHost.notify();
          }
        }
        if (saveGen !== this.configSaveGeneration) return;
        if (targetChanged) {
          const cached = await this.deps.loadCache(nextConfig.url, nextConfig.machine);
          if (saveGen !== this.configSaveGeneration) return;
          if (cached !== null && this.boardConfig?.url === nextConfig.url && this.boardConfig?.machine === nextConfig.machine) {
            this.loadState = completeFactoryLoad(cached.factory, cached.fetchedAtMs);
            asyncHost.notify();
          }
        }
        this.startRefresh(asyncHost);
      } finally {
        if (saveGen === this.configSaveGeneration) {
          this.configSaveTask = null;
        }
      }
    });
    return true;
  }
  close() {
    this.refreshGeneration += 1;
    this.configSaveGeneration += 1;
    this.initGeneration += 1;
    this.refreshInFlight = false;
    if (this.initTask !== null) {
      this.initTask.cancel();
      this.initTask = null;
    }
    if (this.refreshTask !== null) {
      this.refreshTask.cancel();
      this.refreshTask = null;
    }
    if (this.configSaveTask !== null) {
      this.configSaveTask.cancel();
      this.configSaveTask = null;
    }
  }
};

// src/mods/simian-space/io/github.ts
import { checking as checking3, exec } from "herdr";
var DEFAULT_MAX_PAGES = 25;
var DEFAULT_TIMEOUT_MS = 6e4;
var ERROR_CHECKING = "Skipped GitHub board fetch during herdr-app check";
function formatHostLabel(machine) {
  const trimmed = machine?.trim() ?? "";
  return trimmed.length > 0 ? `machine "${trimmed}"` : "this machine";
}
var PROJECT_V2_SELECTION = `projectV2(number: $n) {
  title
  url
  updatedAt
  fields(first: 40) {
    nodes {
      ... on ProjectV2SingleSelectField {
        name
        options {
          id
          name
          color
        }
      }
    }
  }
  items(first: 100, after: $after) {
    totalCount
    pageInfo {
      hasNextPage
      endCursor
    }
    nodes {
      id
      type
      status: fieldValueByName(name: "Status") {
        ... on ProjectV2ItemFieldSingleSelectValue {
          name
          updatedAt
        }
      }
      content {
        __typename
        ... on Issue {
          number
          title
          url
          repository {
            nameWithOwner
          }
          state
          stateReason
          issueType {
            name
          }
          labels(first: 15) {
            nodes {
              name
            }
          }
          parent {
            number
            repository {
              nameWithOwner
            }
          }
          subIssuesSummary {
            total
            completed
          }
          blockedBy(first: 10) {
            totalCount
            nodes {
              number
              state
              repository {
                nameWithOwner
              }
            }
          }
          closedByPullRequestsReferences(first: 3) {
            nodes {
              number
              url
              state
            }
          }
        }
        ... on PullRequest {
          number
          title
          url
          repository {
            nameWithOwner
          }
          state
          labels(first: 15) {
            nodes {
              name
            }
          }
        }
        ... on DraftIssue {
          title
          body
        }
      }
    }
  }
}`;
var ORG_BOARD_QUERY = `query($owner: String!, $n: Int!, $after: String) {
  organization(login: $owner) {
    ${PROJECT_V2_SELECTION}
  }
}`;
var USER_BOARD_QUERY = `query($owner: String!, $n: Int!, $after: String) {
  user(login: $owner) {
    ${PROJECT_V2_SELECTION}
  }
}`;
function classifyCliFailure(text, machine, exitCode) {
  const host = formatHostLabel(machine);
  if (/read:project|INSUFFICIENT_SCOPES/i.test(text)) {
    return new Error(
      `GitHub CLI (gh) on ${host} needs the read:project scope. Run "gh auth refresh -s read:project" on ${host}.`
    );
  }
  if (/not logged into|\b401\b|authentication|bad credentials|gh auth login/i.test(text)) {
    return new Error(
      `GitHub CLI (gh) is not signed in on ${host}. Run "gh auth login" on ${host}.`
    );
  }
  if (exitCode === 127 || /enoent|command not found/i.test(text) || /\bnot found\b/i.test(text) && !/\b404\b|projectv2|could not resolve/i.test(text)) {
    return new Error(`GitHub CLI (gh) is not installed on ${host}.`);
  }
  return null;
}
function mapExecRejection(error, machine) {
  const message = error instanceof Error ? error.message : String(error);
  const classified = classifyCliFailure(message, machine);
  if (classified !== null) return classified;
  return new Error(`Failed to execute GitHub CLI (gh) on ${formatHostLabel(machine)}: ${message}`);
}
function tryParseJson(text) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}
function extractGraphqlErrors(payload, machine) {
  if (!isRecord(payload)) return null;
  const errors = payload.errors;
  if (!Array.isArray(errors) || errors.length === 0) return null;
  const messages = [];
  const types = [];
  for (const entry of errors) {
    if (isRecord(entry)) {
      if (typeof entry.type === "string" && entry.type.trim().length > 0) {
        types.push(entry.type.trim());
      }
      if (typeof entry.message === "string" && entry.message.trim().length > 0) {
        messages.push(entry.message.trim());
      }
    }
  }
  const combined = [...types, ...messages].join(" ");
  const classified = classifyCliFailure(combined, machine);
  if (classified !== null) return classified;
  const firstMessage = messages[0] ?? "Unknown GraphQL error";
  return new Error(`GitHub GraphQL error: ${firstMessage}`);
}
function validateBoardPage(payload, target, machine) {
  const graphqlError = extractGraphqlErrors(payload, machine);
  if (graphqlError !== null) throw graphqlError;
  if (!isRecord(payload)) {
    throw new Error("GitHub GraphQL response was not a JSON object.");
  }
  const data = payload.data;
  if (!isRecord(data)) {
    throw new Error(`GitHub GraphQL response is missing data for ${target.url}.`);
  }
  const rootKey = target.ownerType === "org" ? "organization" : "user";
  const ownerNode = data[rootKey];
  if (!isRecord(ownerNode)) {
    throw new Error(
      `GitHub GraphQL response is missing ${rootKey} "${target.owner}" for ${target.url}.`
    );
  }
  const projectV2 = ownerNode.projectV2;
  if (!isRecord(projectV2)) {
    throw new Error(`GitHub GraphQL response is missing projectV2 for ${target.url}.`);
  }
  const items = projectV2.items;
  if (!isRecord(items)) {
    throw new Error(`GitHub GraphQL response is missing items for ${target.url}.`);
  }
  if (typeof items.totalCount !== "number" || !Number.isInteger(items.totalCount) || items.totalCount < 0) {
    throw new Error(
      `Incomplete board read: page is missing a valid items.totalCount for ${target.url}.`
    );
  }
  if (!Array.isArray(items.nodes)) {
    throw new Error(`Incomplete board read: page items.nodes is not an array for ${target.url}.`);
  }
  const nodes = [];
  for (const node of items.nodes) {
    if (!isRecord(node)) {
      throw new Error(
        `Incomplete board read: page items.nodes contains a null or malformed item for ${target.url}.`
      );
    }
    nodes.push(node);
  }
  const pageInfo = items.pageInfo;
  if (!isRecord(pageInfo) || typeof pageInfo.hasNextPage !== "boolean") {
    throw new Error(`GitHub GraphQL response is missing valid pageInfo for ${target.url}.`);
  }
  const endCursor = typeof pageInfo.endCursor === "string" && pageInfo.endCursor.length > 0 ? pageInfo.endCursor : null;
  return {
    hasNextPage: pageInfo.hasNextPage,
    endCursor,
    totalCount: items.totalCount,
    nodes
  };
}
async function fetchBoardPages(target, options) {
  const isChecking2 = options?.isChecking ?? checking3;
  if (isChecking2()) {
    throw new Error(ERROR_CHECKING);
  }
  const maxPages = options?.maxPages ?? DEFAULT_MAX_PAGES;
  if (!Number.isInteger(maxPages) || maxPages < 1) {
    throw new Error("maxPages must be a positive integer.");
  }
  const execFn = options?.execFn ?? exec;
  const machine = options?.machine ?? null;
  const timeout = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const query = target.ownerType === "org" ? ORG_BOARD_QUERY : USER_BOARD_QUERY;
  const pages = [];
  const seenItemIds = /* @__PURE__ */ new Set();
  let unkeyedItemCount = 0;
  let after = null;
  for (let pageIndex = 0; pageIndex < maxPages; pageIndex += 1) {
    const args = [
      "api",
      "graphql",
      "-f",
      `query=${query}`,
      "-f",
      `owner=${target.owner}`,
      "-F",
      `n=${target.number}`
    ];
    if (after !== null) {
      args.push("-f", `after=${after}`);
    }
    let result;
    try {
      result = await execFn("gh", args, { on: machine, timeout });
    } catch (error) {
      throw mapExecRejection(error, machine);
    }
    const parsedJson = result.stdout.trim().length > 0 ? tryParseJson(result.stdout) : null;
    if (result.code !== 0) {
      if (parsedJson?.ok) {
        const graphqlError = extractGraphqlErrors(parsedJson.value, machine);
        if (graphqlError !== null) throw graphqlError;
      }
      const combinedOutput = [result.stderr.trim(), result.stdout.trim()].filter((part) => part.length > 0).join("\n");
      const classified = classifyCliFailure(combinedOutput, machine, result.code);
      if (classified !== null) throw classified;
      const detail = combinedOutput.length > 0 ? combinedOutput : `exit code ${result.code}`;
      throw new Error(`GitHub CLI (gh) failed on ${formatHostLabel(machine)}: ${detail}`);
    }
    if (parsedJson === null || !parsedJson.ok) {
      throw new Error(`GitHub CLI (gh) on ${formatHostLabel(machine)} returned invalid JSON.`);
    }
    const cursor = validateBoardPage(parsedJson.value, target, machine);
    for (const node of cursor.nodes) {
      const id = typeof node.id === "string" && node.id.trim().length > 0 ? node.id.trim() : null;
      if (id !== null) {
        seenItemIds.add(id);
      } else {
        unkeyedItemCount += 1;
      }
    }
    pages.push(parsedJson.value);
    if (!cursor.hasNextPage) {
      const uniqueReadCount = seenItemIds.size + unkeyedItemCount;
      if (uniqueReadCount !== cursor.totalCount) {
        throw new Error(
          `Incomplete board read: received ${uniqueReadCount} items but GitHub reported totalCount ${cursor.totalCount}.`
        );
      }
      return pages;
    }
    if (cursor.endCursor === null) {
      throw new Error("GitHub pagination reported hasNextPage without a valid endCursor.");
    }
    if (cursor.endCursor === after) {
      throw new Error("GitHub pagination cursor did not advance.");
    }
    after = cursor.endCursor;
  }
  throw new Error(
    `GitHub board fetch exceeded the ${maxPages}-page limit before reaching the end of the board.`
  );
}

// src/mods/simian-space/io/props.ts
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
  if (!isRecord(raw)) {
    return { ...DEFAULT_MOD_PROPS };
  }
  const demo = raw.demo === true;
  const overlay = typeof raw.overlay === "string" && raw.overlay.trim().length > 0 ? raw.overlay : null;
  const initialTab = parseTopTab(raw.tab);
  const initialScale = parseUniverseScale(raw.scale);
  return { demo, overlay, initialTab, initialScale };
}
function readModProps() {
  return parseModProps(herdr.props());
}

// src/mods/simian-space/model/demo/factory-data.ts
var DEMO_REPO = "example/nebula-factory";
var CARD_KINDS = ["feature", "fix", "test", "refactor", "docs", "unknown"];
var CARD_KIND_SOURCES = [
  "issue-type",
  "label",
  "title-prefix",
  "label",
  "title-prefix",
  null
];
var DEMO_PHASES = [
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
    label: "Recovery",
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
var DEMO_STATION_TEMPLATES = [
  {
    id: "C1",
    code: "C1",
    label: "To carve",
    phaseId: "phase-carving",
    column: "carving",
    presence: "board-and-blueprint",
    role: "work",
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
    exits: [{ toStationId: "B1", label: "Resume", condition: "Parent epic resumed" }],
    metrics: { arrivals: 2, departures: 0, retries: 0, waitingShare: "100% wait" }
  },
  {
    id: "A1",
    code: "A1",
    label: "Inbox",
    phaseId: "phase-intake",
    column: "delivery",
    presence: "board-and-blueprint",
    role: "work",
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
    exits: [],
    metrics: { arrivals: null, departures: null, retries: null, waitingShare: null },
    omitOldestPlacedAt: true
  },
  {
    id: "F1",
    code: "F1",
    label: "Approved",
    phaseId: "phase-landing",
    column: "delivery",
    presence: "board-and-blueprint",
    role: "work",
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
    exits: [],
    metrics: { arrivals: 40, departures: 0, retries: 0, waitingShare: null },
    omitOldestPlacedAt: true
  },
  {
    id: "T2",
    code: "T2",
    label: "Closed without code",
    phaseId: "phase-done",
    column: "delivery",
    presence: "board-and-blueprint",
    role: "done",
    exits: [],
    metrics: { arrivals: 15, departures: 0, retries: 0, waitingShare: null },
    omitOldestPlacedAt: true
  },
  {
    id: "H1",
    code: "H1",
    label: "Needs decision",
    phaseId: "phase-human",
    column: "decisions",
    presence: "board-and-blueprint",
    role: "decision",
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
    exits: [{ toStationId: "A1", label: "Unpark", condition: "Reprioritized" }],
    metrics: { arrivals: 7, departures: 0, retries: 0, waitingShare: "100% wait" }
  }
];
function buildSynthetic100Factory(nowMs) {
  const builder = createCardBuilder(nowMs);
  const epicCard = addEpicAndIntakeCards(builder);
  const { schemaCheckCard, designerCard, reviewerCard } = addReadyCards(builder);
  const landingCard = addCarveDeliveryAndWaitCards(builder);
  const unclassifiedCardIds = addDecisionParkedAndDoneCards(builder);
  epicCard.childKeys = builder.epicChildKeys;
  epicCard.childrenReported = builder.epicChildKeys.length;
  const stations = buildStations(builder.cards);
  const phases = DEMO_PHASES.map((phase) => ({ ...phase, stationIds: [...phase.stationIds] }));
  const decisionStationIds = new Set(
    stations.filter((station) => station.role === "decision").map((station) => station.id)
  );
  const decisionCount = builder.cards.filter(
    (card) => card.stationId !== null && decisionStationIds.has(card.stationId)
  ).length;
  const discrepancyCount = builder.cards.filter((card) => card.discrepancy !== null).length;
  return {
    factory: {
      id: "fac-nebula",
      name: "Nebula Core Burndown",
      repository: DEMO_REPO,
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
      cards: builder.cards,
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
function createCardBuilder(nowMs) {
  const mins = (m) => nowMs - m * 6e4;
  const cards = [];
  const epicChildKeys = [];
  const epicNumber = 101;
  let nextNum = 102;
  const pushCard = (spec) => {
    const num = spec.explicitNumber ?? nextNum++;
    const key = cardRefKey(DEMO_REPO, num);
    if (spec.parentNumber === epicNumber && key !== null) {
      epicChildKeys.push(key);
    }
    const prNumber = spec.prNumber ?? null;
    const parentNumber = spec.parentNumber ?? null;
    const card = {
      id: `iss-${num}`,
      itemType: "issue",
      repository: DEMO_REPO,
      number: num,
      title: spec.title,
      kind: spec.kind,
      kindSource: spec.kindSource,
      stationId: spec.stationId,
      trackerState: spec.trackerState ?? "open",
      discrepancy: spec.discrepancy ?? null,
      flag: spec.flag ?? (spec.discrepancy ? "discrepancy" : null),
      isParent: spec.isParent ?? false,
      parentRepository: parentNumber !== null ? DEMO_REPO : null,
      parentNumber,
      childKeys: [],
      childrenReported: spec.childrenReported ?? null,
      blockedByKeys: [],
      blockedByTotal: null,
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
  return { epicNumber, cards, epicChildKeys, pushCard };
}
function addEpicAndIntakeCards(builder) {
  const epicCard = builder.pushCard({
    explicitNumber: builder.epicNumber,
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
    builder.pushCard({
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
    builder.pushCard({
      stationId: "A1",
      title: inboxEpicTitles[i] ?? "Child intake item",
      kind: CARD_KINDS[i % 4] ?? "feature",
      kindSource: CARD_KIND_SOURCES[i % 4] ?? "title-prefix",
      parentNumber: builder.epicNumber,
      waitReason: "Awaiting appraisal",
      placedMins: 18 + i * 7
    });
  }
  for (let i = 0; i < 4; i += 1) {
    builder.pushCard({
      stationId: "A1",
      title: `Intake work order #${i + 1}: evaluate remote machine reconnection`,
      kind: CARD_KINDS[(i + 1) % CARD_KINDS.length] ?? "unknown",
      kindSource: CARD_KIND_SOURCES[(i + 1) % CARD_KIND_SOURCES.length] ?? null,
      waitReason: "Unappraised",
      placedMins: 35 + i * 9
    });
  }
  return epicCard;
}
function addReadyCards(builder) {
  const schemaCheckCard = builder.pushCard({
    stationId: "B1",
    title: "fix: preserve unavailable blueprint lanes on 36-status boards",
    kind: "fix",
    kindSource: "title-prefix",
    parentNumber: builder.epicNumber,
    waitReason: "Eligible for coding seat (WIP limit shared)",
    placedMins: 12,
    evidence: "Reproduced mismatch between 36-lane board and 37-lane blueprint."
  });
  const designerCard = builder.pushCard({
    stationId: "B1",
    title: "feat: render stellar canvas and rail shell for overlay",
    kind: "feature",
    kindSource: "title-prefix",
    parentNumber: builder.epicNumber,
    waitReason: "Eligible for coding seat (WIP limit shared)",
    placedMins: 18,
    evidence: "Appraised and ready for dispatch."
  });
  const reviewerCard = builder.pushCard({
    stationId: "B1",
    title: "test: verify reduced-motion visual indicators across cards",
    kind: "test",
    kindSource: "title-prefix",
    parentNumber: builder.epicNumber,
    waitReason: "Eligible for coding seat (WIP limit shared)",
    placedMins: 24,
    evidence: "Appraised and ready for dispatch."
  });
  builder.pushCard({
    stationId: "B1",
    title: "feat: add searchable lane drawer with filtered totals",
    kind: "feature",
    kindSource: "title-prefix",
    parentNumber: builder.epicNumber,
    waitReason: "Eligible for coding seat (WIP limit shared)",
    placedMins: 30,
    evidence: "Appraised and ready for dispatch."
  });
  builder.pushCard({
    stationId: "B1",
    title: "refactor: keep closed parked issues in recorded lane",
    kind: "refactor",
    kindSource: "title-prefix",
    parentNumber: builder.epicNumber,
    waitReason: "Eligible for coding seat (WIP limit shared)",
    placedMins: 36,
    evidence: "Appraised and ready for dispatch."
  });
  builder.pushCard({
    stationId: "B1",
    title: "fix: trim trailing whitespace in terminal copy helper",
    kind: "fix",
    kindSource: "label",
    waitReason: "Unrelated ready item",
    placedMins: 28
  });
  return { schemaCheckCard, designerCard, reviewerCard };
}
function addCarveDeliveryAndWaitCards(builder) {
  builder.pushCard({
    stationId: "C1",
    title: "feat: multi-machine event replay compaction",
    kind: "feature",
    kindSource: "label",
    isParent: false,
    waitReason: "Queued for carving",
    placedMins: 52
  });
  builder.pushCard({
    stationId: "F1",
    title: "feat: serial merge queue check runner",
    kind: "feature",
    kindSource: "title-prefix",
    prNumber: 412,
    waitReason: "Queued for serial merge",
    placedMins: 14
  });
  builder.pushCard({
    stationId: "F1",
    title: "fix: keep pane focus after dismissing peek overlay",
    kind: "fix",
    kindSource: "title-prefix",
    prNumber: 415,
    waitReason: "Waiting behind #412 in merge queue",
    placedMins: 9
  });
  const landingCard = builder.pushCard({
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
    builder.pushCard({
      stationId: "W1",
      title: `feat: downstream consumer step ${i + 1}`,
      kind: i % 2 === 0 ? "feature" : "test",
      kindSource: "label",
      waitReason: "Waiting on sibling PR merge",
      placedMins: 40 + i * 11
    });
  }
  for (let i = 0; i < 2; i += 1) {
    builder.pushCard({
      stationId: "W2",
      title: `refactor: follow-up cleanup batch ${i + 1}`,
      kind: "refactor",
      kindSource: "title-prefix",
      waitReason: "Paused while parent epic revisits cut",
      placedMins: 65 + i * 15
    });
  }
  return landingCard;
}
function addDecisionParkedAndDoneCards(builder) {
  builder.pushCard({
    stationId: "Q1",
    title: "feat: ambiguous scope split on legacy sync",
    kind: "unknown",
    kindSource: null,
    flag: "dead-letter",
    waitReason: "Carve retries exhausted (3/3)",
    placedMins: 112
  });
  builder.pushCard({
    stationId: "Q2",
    title: "fix: flaky race during concurrent checkout cleanup",
    kind: "fix",
    kindSource: "label",
    flag: "dead-letter",
    prNumber: 398,
    waitReason: "Catch-up retries exhausted after base conflict",
    placedMins: 84
  });
  for (let i = 0; i < 3; i += 1) {
    builder.pushCard({
      stationId: "H1",
      title: `Decision: retention policy for event bodies #${i + 1}`,
      kind: "docs",
      kindSource: "label",
      flag: "decision",
      waitReason: "Operator policy choice required",
      placedMins: 55 + i * 20
    });
  }
  for (let i = 0; i < 2; i += 1) {
    builder.pushCard({
      stationId: "H2",
      title: `Manual check: external webhook credentials #${i + 1}`,
      kind: "fix",
      kindSource: "label",
      flag: "decision",
      waitReason: "Requires manual credential rotation",
      placedMins: 70 + i * 18
    });
  }
  builder.pushCard({
    stationId: "P1",
    title: "feat: optional animated shuttle trails for high-DPI displays",
    kind: "feature",
    kindSource: "title-prefix",
    parentNumber: builder.epicNumber,
    waitReason: "Deferred until static mode verified",
    placedMins: 240
  });
  for (let i = 0; i < 2; i += 1) {
    builder.pushCard({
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
    builder.pushCard({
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
    const unc = builder.pushCard({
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
    builder.pushCard({
      stationId: "T1",
      title: `Delivered change #${i + 1}`,
      kind: CARD_KINDS[i % 5] ?? "feature",
      kindSource: CARD_KIND_SOURCES[i % 5] ?? "title-prefix",
      trackerState: "closed"
    });
  }
  for (let i = 0; i < 15; i += 1) {
    builder.pushCard({
      stationId: "T2",
      title: `Closed without code #${i + 1}`,
      kind: "docs",
      kindSource: "label",
      trackerState: "closed"
    });
  }
  return unclassifiedCardIds;
}
function buildStations(cards) {
  const byStation = (stationId) => cards.filter((card) => card.stationId === stationId).map((card) => card.id);
  const oldestPlacedAt = (stationId) => {
    let oldest = null;
    for (const card of cards) {
      if (card.stationId !== stationId || card.placedAtMs === null) continue;
      if (oldest === null || card.placedAtMs < oldest) oldest = card.placedAtMs;
    }
    return oldest;
  };
  return DEMO_STATION_TEMPLATES.map(({ omitOldestPlacedAt, ...template }) => ({
    ...template,
    cardIds: template.presence === "blueprint-only" ? [] : byStation(template.id),
    oldestPlacedAtMs: omitOldestPlacedAt === true ? null : oldestPlacedAt(template.id),
    exits: template.exits.map((exit) => ({ ...exit })),
    metrics: { ...template.metrics }
  }));
}

// src/mods/simian-space/model/demo/fleet-data.ts
var DEMO_SYSTEM_SPECS = [
  {
    id: "sys-nav",
    machineId: "mach-orbital",
    machineName: "orbital-west",
    name: "Navigation Core",
    named: true,
    unassigned: false,
    folder: "~/work/nebula-ui",
    branch: "feat/simian-space",
    active: true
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
    active: false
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
    active: false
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
    active: false
  }
];
var DEMO_WORKSTATION_SPECS = [
  {
    id: "ws-nav-main",
    machineName: "orbital-west",
    repository: "example/nebula-core",
    path: "~/work/nebula-core",
    branch: "feat/simian-space",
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
    branch: "feat/simian-space",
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
function buildDemoMachineSpecs(nowMs) {
  const mins = (m) => nowMs - m * 6e4;
  return [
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
      connection: "unavailable",
      lastSeenMs: mins(42),
      gpuUtilization: null
    }
  ];
}
function buildDemoBodies(nowMs, landingCard) {
  const mins = (m) => nowMs - m * 6e4;
  const planetArch = buildArchitectBody(mins);
  const moonSchema = buildSchemaMoonBody(mins);
  const planetDesign = buildDesignerBody(mins);
  const planetReview = buildReviewerBody(mins);
  const planetTel = buildTelemetryBody(mins);
  const planetForge = buildForgeBody(mins, landingCard);
  return {
    planetArch,
    moonSchema,
    planetDesign,
    planetReview,
    planetTel,
    planetForge,
    bodies: [planetArch, moonSchema, planetDesign, planetReview, planetTel, planetForge]
  };
}
function buildDemoWorkstations(bodies) {
  return DEMO_WORKSTATION_SPECS.map((spec) => ({
    ...spec,
    activeProcesses: [...spec.activeProcesses],
    bodyIds: bodies.filter((body) => body.workstationId === spec.id).map((body) => body.id)
  }));
}
function buildDemoExchanges(nowMs) {
  const mins = (m) => nowMs - m * 6e4;
  return [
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
}
function buildDemoAttentionQueue(nowMs, moonSchema) {
  const mins = (m) => nowMs - m * 6e4;
  return [
    {
      id: "att-moon-schema",
      bodyId: "moon-schema",
      address: "orbital-west/t1m1",
      name: "Schema Check",
      role: "moon",
      parentName: "Architect",
      machineId: "mach-orbital",
      machineName: "orbital-west",
      placedMachineId: moonSchema.placedMachineId,
      systemId: "sys-nav",
      systemName: "Navigation Core",
      waitingSinceMs: mins(4),
      blockedKind: "question",
      requestSummary: "Confirm whether to preserve legacy 36-lane fixture for mismatch tests.",
      lastExchange: "Schema Check -> Architect (4m ago): board-v1.json lacks Panel review lane."
    }
  ];
}
function buildDemoEvents(nowMs, refs) {
  const mins = (m) => nowMs - m * 6e4;
  return [
    {
      id: "ev-1",
      atMs: mins(1),
      kind: "exchange",
      title: "Procedural sprites delivered",
      detail: "Designer exported sky.jpg, galaxy.webp, system.png, and planet-0..5.webp.",
      bodyId: refs.planetDesign.id,
      cardNumber: refs.designerCard.number,
      systemId: "sys-nav"
    },
    {
      id: "ev-2",
      atMs: mins(3),
      kind: "completion",
      title: "Reviewer finished contrast audit",
      detail: "Unread completion: all three test agents distinguishable with motion off.",
      bodyId: refs.planetReview.id,
      cardNumber: refs.reviewerCard.number,
      systemId: "sys-nav"
    },
    {
      id: "ev-3",
      atMs: mins(4),
      kind: "attention",
      title: "Schema Check (moon) requested input",
      detail: "Subordinate of Architect waiting on legacy board fixture confirmation.",
      bodyId: refs.moonSchema.id,
      cardNumber: refs.schemaCheckCard.number,
      systemId: "sys-nav"
    },
    {
      id: "ev-4",
      atMs: mins(11),
      kind: "transition",
      title: `Issue #${refs.landingCard.number ?? 0} moved Approved -> Checks pending`,
      detail: "Landing Driver claimed serial merge queue slot on forge-east.",
      bodyId: refs.planetForge.id,
      cardNumber: refs.landingCard.number,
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
}
function demoBody(partial) {
  return {
    placedMachineId: partial.machineId,
    ownSpaceName: null,
    paneId: null,
    role: "planet",
    parentId: null,
    rootPlanetId: partial.parentId ?? partial.id,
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
    cardKey: null,
    cardNumber: null,
    cardTitle: null,
    factoryId: null,
    moonIds: [],
    processes: [],
    history: [],
    ...partial
  };
}
function buildArchitectBody(mins) {
  return demoBody({
    id: "planet-arch",
    address: "orbital-west/t1",
    machineId: "mach-orbital",
    machineName: "orbital-west",
    systemId: "sys-nav",
    systemName: "Navigation Core",
    paneId: "pane-1",
    label: "Architect",
    title: "claude · nebula-core",
    software: "Claude Code",
    modelName: "Frontier-L",
    modelSource: "reported",
    modelSizeLabel: "undisclosed",
    sizeBand: "unknown",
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
    branch: "feat/simian-space",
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
}
function buildSchemaMoonBody(mins) {
  return demoBody({
    id: "moon-schema",
    address: "orbital-west/t1m1",
    machineId: "mach-orbital",
    machineName: "orbital-west",
    systemId: "sys-nav",
    systemName: "Navigation Core",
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
    branch: "feat/simian-space",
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
}
function buildDesignerBody(mins) {
  return demoBody({
    id: "planet-design",
    address: "orbital-west/t2",
    machineId: "mach-orbital",
    machineName: "orbital-west",
    systemId: "sys-nav",
    systemName: "Navigation Core",
    paneId: "pane-2",
    label: "Designer",
    title: "codex · nebula-ui",
    software: "Codex",
    modelName: "Astra-6",
    modelSource: "reported",
    modelSizeLabel: "undisclosed",
    sizeBand: "unknown",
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
    branch: "feat/simian-space",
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
}
function buildReviewerBody(mins) {
  return demoBody({
    id: "planet-review",
    address: "orbital-west/t3",
    machineId: "mach-orbital",
    machineName: "orbital-west",
    systemId: "sys-nav",
    systemName: "Navigation Core",
    paneId: "pane-3",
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
    branch: "feat/simian-space",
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
}
function buildTelemetryBody(mins) {
  return demoBody({
    id: "planet-tel",
    address: "orbital-west/t4",
    machineId: "mach-orbital",
    machineName: "orbital-west",
    systemId: "sys-telemetry",
    systemName: "Telemetry Array",
    paneId: "pane-4",
    label: "Ingest Worker",
    labelKind: "title",
    title: "claude · nebula-telemetry",
    software: "Claude Code",
    modelName: "Frontier-L",
    modelSource: "reported",
    modelSizeLabel: "undisclosed",
    sizeBand: "unknown",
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
}
function buildForgeBody(mins, landingCard) {
  return demoBody({
    id: "planet-forge",
    address: "forge-east/t9",
    machineId: "mach-forge",
    machineName: "forge-east",
    systemId: "sys-build",
    systemName: "Release Pipeline",
    paneId: "pane-9",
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
}

// src/mods/simian-space/model/live/draft.ts
var BARE_TERMINAL_ID_RE = /^t\d[0-9a-z]*$/i;
var LOCAL_MACHINE_ID = "local:";
var REMOTE_MACHINE_ID_PREFIX = "machine:";
var SPACE_SYSTEM_ID_PREFIX = "sys:";
var UNASSIGNED_SYSTEM_ID_PREFIX = "unassigned:";
function machineKeyFromAddress(address) {
  const slash = address.indexOf("/");
  return slash > 0 ? address.slice(0, slash) : null;
}
function machineIdOf(machineKey) {
  return machineKey === null ? LOCAL_MACHINE_ID : `${REMOTE_MACHINE_ID_PREFIX}${machineKey}`;
}
function machineLabelOf(machineKey) {
  return machineKey === null ? "This computer" : machineKey;
}
function spaceSystemIdOf(spaceId) {
  return `${SPACE_SYSTEM_ID_PREFIX}${spaceId}`;
}
function unassignedSystemIdOf(machineId) {
  return `${UNASSIGNED_SYSTEM_ID_PREFIX}${machineId}`;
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
function resolveParentAddress(childAddress, rawParent, candidates) {
  if (rawParent === null || rawParent.length === 0) return null;
  if (rawParent === childAddress) return null;
  if (candidates.has(rawParent)) {
    return rawParent;
  }
  if (!rawParent.includes("/")) {
    const childMachine = machineKeyFromAddress(childAddress);
    if (childMachine !== null) {
      const qualified = `${childMachine}/${rawParent}`;
      if (qualified !== childAddress && candidates.has(qualified)) {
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
function resolveSpaceRef(machineKey, ref, spaceById) {
  if (ref === null || ref.length === 0) return null;
  if (ref.includes("/")) {
    return spaceById.get(ref) ?? null;
  }
  if (machineKey !== null) {
    const prefixed = spaceById.get(`${machineKey}/${ref}`);
    return prefixed !== void 0 && prefixed.machine === machineKey ? prefixed : null;
  }
  const localSpace = spaceById.get(ref);
  return localSpace !== void 0 && localSpace.machine === null ? localSpace : null;
}
function resolveDirectSpaceFields(machineKey, agentSpace, spaceLabel, spaceById) {
  return resolveSpaceRef(machineKey, agentSpace, spaceById) ?? resolveSpaceRef(machineKey, spaceLabel, spaceById);
}
function resolveInheritedSpace(address, spaceParentByAddress, directSpaceByAddress) {
  const direct = directSpaceByAddress.get(address) ?? null;
  if (direct !== null) return direct;
  const visited = /* @__PURE__ */ new Set([address]);
  let parentAddr = spaceParentByAddress.get(address) ?? null;
  while (parentAddr !== null) {
    if (visited.has(parentAddr)) break;
    visited.add(parentAddr);
    const ancestorSpace = directSpaceByAddress.get(parentAddr) ?? null;
    if (ancestorSpace !== null) return ancestorSpace;
    parentAddr = spaceParentByAddress.get(parentAddr) ?? null;
  }
  return null;
}
function resolvePlacedMachineId(systemId, rootPlanetMachineId, systemMachineIdBySystemId) {
  return systemMachineIdBySystemId.get(systemId) ?? rootPlanetMachineId;
}
function connectionStateOf(rawMachine) {
  if (rawMachine === void 0) return "unknown";
  switch (rawMachine.layout) {
    case "ready":
      return "connected";
    case "loading":
      return "loading";
    case "unavailable":
      return "unavailable";
    case "unknown":
      return "unknown";
  }
}
function makeBody(base) {
  const id = `planet:${base.address}`;
  const machineId = machineIdOf(base.machineKey);
  const machineName = machineLabelOf(base.machineKey);
  return {
    id,
    address: base.address,
    machineId,
    machineName,
    placedMachineId: machineId,
    systemId: unassignedSystemIdOf(machineId),
    systemName: "Unassigned",
    ownSpaceName: null,
    paneId: base.paneId,
    role: "planet",
    parentId: null,
    rootPlanetId: id,
    label: base.label,
    labelKind: base.labelKind,
    title: base.title,
    software: base.software,
    modelName: base.modelName,
    modelSource: base.modelSource,
    modelSizeLabel: null,
    sizeBand: "unknown",
    account: null,
    accountInferred: false,
    status: base.status,
    sinceMs: base.sinceMs,
    sinceSource: base.sinceSource,
    pinned: base.pinned,
    focused: base.focused,
    unreadCompletion: base.unreadCompletion,
    currentTask: base.currentTask,
    lastAction: null,
    lastActionAtMs: null,
    blockedKind: base.blockedKind,
    blockedRequest: base.blockedRequest,
    rateLabel: null,
    intensity: null,
    contextUsed: null,
    contextCapacity: null,
    cwd: base.cwd,
    branch: base.branch,
    workstationId: null,
    cardKey: null,
    cardNumber: null,
    cardTitle: null,
    factoryId: null,
    moonIds: [],
    processes: [],
    history: []
  };
}
function createDraftFromTerminal(term, agent, pane) {
  const termStatus = term.status;
  if (termStatus === null) {
    throw new Error("Expected terminal with non-null agent status");
  }
  const status = termStatus === "idle" && agent?.status === "done" ? "done" : termStatus;
  const agentMatchesDisplayedStatus = agent === void 0 || agent.status === status || status === "done" && agent.status === "idle";
  const machineKey = machineKeyFromAddress(term.address);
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
  const modelSource = launchModel !== null ? "launch-command" : foregroundModel !== null ? "foreground-command" : null;
  const agentSince = agentMatchesDisplayedStatus ? agent?.sinceMs ?? null : null;
  const termSince = agentMatchesDisplayedStatus ? term.statusMs : null;
  const sinceMs = agentSince ?? termSince;
  const sinceSource = agentSince !== null ? "agent" : termSince !== null ? "terminal" : null;
  const isBlocked = status === "blocked";
  const statusMsg = term.statusMessage !== null && term.statusMessage.trim().length > 0 ? term.statusMessage.trim() : null;
  const unreadCompletion = status !== "done" ? false : agent === void 0 ? null : agent.status === "done" ? true : agent.status === "idle" ? false : null;
  const body = makeBody({
    address: term.address,
    machineKey,
    paneId: agent?.pane ?? pane?.pane ?? null,
    label,
    labelKind,
    title,
    software,
    modelName,
    modelSource,
    status,
    sinceMs,
    sinceSource,
    pinned: agent !== void 0 ? agent.pinned : null,
    focused: agent?.focused ?? pane?.focused ?? null,
    unreadCompletion,
    currentTask: !isBlocked ? statusMsg : null,
    blockedKind: isBlocked ? term.blockedKind : null,
    blockedRequest: isBlocked ? statusMsg : null,
    cwd: term.foregroundCwd ?? pane?.cwd ?? term.cwd ?? null,
    branch: pane?.branch ?? null
  });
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
  const title = cleanTerminalTitle(agent.title ?? pane?.title ?? null, agent.address);
  const { label, labelKind } = chooseLabel(
    agent.paneName ?? pane?.name ?? null,
    null,
    null,
    title,
    agent.address
  );
  const software = agent.app ?? agent.programName ?? null;
  const body = makeBody({
    address: agent.address,
    machineKey,
    paneId: agent.pane ?? pane?.pane ?? null,
    label,
    labelKind,
    title,
    software,
    modelName: null,
    modelSource: null,
    status: agent.status,
    sinceMs: agent.sinceMs,
    sinceSource: agent.sinceMs !== null ? "agent" : null,
    pinned: agent.pinned,
    focused: agent.focused,
    unreadCompletion: agent.status === "done",
    currentTask: null,
    blockedKind: null,
    blockedRequest: null,
    cwd: pane?.cwd ?? null,
    branch: pane?.branch ?? null
  });
  return {
    body,
    parentAddress: null,
    machineKey,
    rawParent: null,
    agentSpace: agent.space,
    spaceLabel: null
  };
}

// src/mods/simian-space/model/demo.ts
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
function buildDemoSnapshot(nowMs) {
  const { factory, epicCard, schemaCheckCard, designerCard, reviewerCard, landingCard } = buildSynthetic100Factory(nowMs);
  const { planetArch, moonSchema, planetDesign, planetReview, planetForge, bodies } = buildDemoBodies(nowMs, landingCard);
  wireBodyCardAssignments(factory.id, [
    [planetArch, epicCard],
    [moonSchema, schemaCheckCard],
    [planetDesign, designerCard],
    [planetReview, reviewerCard],
    [planetForge, landingCard]
  ]);
  attachPlanetMoonIds(bodies);
  const machineSpecs = buildDemoMachineSpecs(nowMs);
  const systems = buildDemoSystems(bodies, machineSpecs);
  assignRootAndPlacedMachines(bodies, systems);
  const machines2 = buildDemoMachines(bodies, systems, machineSpecs);
  return {
    mode: "demo",
    capturedAtMs: nowMs,
    machines: machines2,
    systems,
    bodies,
    exchanges: buildDemoExchanges(nowMs),
    workstations: buildDemoWorkstations(bodies),
    attentionQueue: buildDemoAttentionQueue(nowMs, moonSchema),
    factories: [factory],
    events: buildDemoEvents(nowMs, {
      planetDesign,
      planetReview,
      moonSchema,
      planetForge,
      designerCard,
      reviewerCard,
      schemaCheckCard,
      landingCard
    })
  };
}
function wireBodyCardAssignments(factoryId, assignments) {
  for (const [body, card] of assignments) {
    body.cardKey = cardIdentityKey(card);
    body.cardNumber = card.number;
    body.cardTitle = card.title;
    body.factoryId = factoryId;
    card.bodyId = body.id;
    card.seatLabel = body.label;
    card.worktreePath = body.cwd;
  }
}
function attachPlanetMoonIds(bodies) {
  for (const body of bodies) {
    if (body.role === "planet") {
      body.moonIds = bodies.filter((candidate) => candidate.parentId === body.id).map((moon) => moon.id);
    }
  }
}
function buildDemoSystems(bodies, machineSpecs) {
  const connectionByMachineId = new Map(machineSpecs.map((spec) => [spec.id, spec.connection]));
  return DEMO_SYSTEM_SPECS.map((spec) => {
    const systemBodies = bodies.filter((body) => body.systemId === spec.id);
    const summary = summarizeBodies(systemBodies);
    let liveWorkingCount = 0;
    let lastKnownWorkingCount = 0;
    let unavailableAttentionCount = 0;
    for (const body of systemBodies) {
      const hostUnavailable = connectionByMachineId.get(body.machineId) === "unavailable";
      if (body.status === "working") {
        if (hostUnavailable) lastKnownWorkingCount += 1;
        else liveWorkingCount += 1;
      }
      if (body.status === "blocked" && hostUnavailable) {
        unavailableAttentionCount += 1;
      }
    }
    return {
      ...spec,
      planetIds: systemBodies.filter((body) => body.role === "planet").map((body) => body.id),
      moonCount: summary.moons,
      liveWorkingCount,
      lastKnownWorkingCount,
      attentionCount: summary.attention,
      unavailableAttentionCount
    };
  });
}
function assignRootAndPlacedMachines(bodies, systems) {
  const systemMachineIdBySystemId = new Map(systems.map((sys) => [sys.id, sys.machineId]));
  const bodyById = new Map(bodies.map((body) => [body.id, body]));
  for (const body of bodies) {
    let rootPlanet = body;
    while (rootPlanet.role === "moon" && rootPlanet.parentId !== null) {
      const parent = bodyById.get(rootPlanet.parentId);
      if (parent === void 0 || parent === rootPlanet) break;
      rootPlanet = parent;
    }
    body.rootPlanetId = rootPlanet.id;
    body.placedMachineId = resolvePlacedMachineId(
      body.systemId,
      rootPlanet.machineId,
      systemMachineIdBySystemId
    );
  }
}
function buildDemoMachines(bodies, systems, machineSpecs) {
  return machineSpecs.map((spec) => {
    const machineBodies = bodies.filter((body) => body.machineId === spec.id);
    const summary = summarizeBodies(machineBodies);
    const unavailable = spec.connection === "unavailable";
    return {
      ...spec,
      systemIds: systems.filter((sys) => sys.machineId === spec.id).map((sys) => sys.id),
      liveWorkingCount: unavailable ? 0 : summary.working,
      lastKnownWorkingCount: unavailable ? summary.working : 0,
      attentionCount: summary.attention,
      totalAgents: summary.total
    };
  });
}

// src/mods/simian-space/model/factory/station.ts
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
  const familyChildIds = family !== null ? family.childIssueIdSet : null;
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
    const numText = card.number !== null ? `#${card.number}` : card.itemType === "draft" ? "draft" : "";
    if (numText.length > 0 && numText.includes(normalized) || card.title.toLowerCase().includes(normalized) || (card.waitReason?.toLowerCase().includes(normalized) ?? false)) {
      out.push(card);
    }
  }
  return out;
}
function findLaneAnchorIndex(cards, query, anchorCardId, searchTextById) {
  if (anchorCardId === null) return -1;
  const filtered = filterLane(cards, query, searchTextById);
  return filtered.findIndex((card) => card.id === anchorCardId);
}

// src/mods/simian-space/model/focus/keys.ts
var FOCUS_KEY_CONTEXT = "SimianSpace";
var ACTION_FOCUS_NEXT = "simian-space:focus-next";
var ACTION_FOCUS_PREV = "simian-space:focus-prev";
var ACTION_ESCAPE = "simian-space:escape";
var SCOPED_KEY_BINDINGS = [
  { keystroke: "tab", action: ACTION_FOCUS_NEXT, context: FOCUS_KEY_CONTEXT },
  { keystroke: "shift-tab", action: ACTION_FOCUS_PREV, context: FOCUS_KEY_CONTEXT },
  { keystroke: "escape", action: ACTION_ESCAPE, context: FOCUS_KEY_CONTEXT }
];
var KEY_INTENT_TABLE = /* @__PURE__ */ new Map([
  ["escape", { kind: "escape" }],
  ["backspace", { kind: "back" }],
  ["enter", { kind: "activate" }],
  ["space", { kind: "activate" }],
  [" ", { kind: "activate" }],
  ["up", { kind: "arrow", direction: "up" }],
  ["arrowup", { kind: "arrow", direction: "up" }],
  ["down", { kind: "arrow", direction: "down" }],
  ["arrowdown", { kind: "arrow", direction: "down" }],
  ["left", { kind: "arrow", direction: "left" }],
  ["arrowleft", { kind: "arrow", direction: "left" }],
  ["right", { kind: "arrow", direction: "right" }],
  ["arrowright", { kind: "arrow", direction: "right" }],
  ["home", { kind: "home" }],
  ["end", { kind: "end" }],
  ["pageup", { kind: "page", direction: "up" }],
  ["pagedown", { kind: "page", direction: "down" }],
  ["1", { kind: "shortcut", target: { kind: "tab", tab: "universe" } }],
  ["2", { kind: "shortcut", target: { kind: "tab", tab: "factories" } }],
  ["3", { kind: "shortcut", target: { kind: "tab", tab: "agents" } }],
  ["4", { kind: "shortcut", target: { kind: "tab", tab: "events" } }],
  ["m", { kind: "shortcut", target: { kind: "motion" } }],
  ["[", { kind: "shortcut", target: { kind: "peer-step", delta: -1 } }],
  ["]", { kind: "shortcut", target: { kind: "peer-step", delta: 1 } }]
]);
function activationKeyToken(key) {
  const entry = KEY_INTENT_TABLE.get(key);
  if (entry === void 0 || entry.kind !== "activate") return null;
  return key === "enter" ? "enter" : "space";
}
function keyToIntent(key, isHeld, context) {
  const entry = KEY_INTENT_TABLE.get(key);
  if (entry === void 0) return { kind: "none" };
  if (context.textFieldFocused) {
    return entry.kind === "escape" ? { kind: "escape-ladder" } : { kind: "none" };
  }
  switch (entry.kind) {
    case "escape":
      return { kind: "escape-ladder" };
    case "back":
      return context.canGoBack ? { kind: "back" } : { kind: "none" };
    case "activate": {
      const token = key === "enter" ? "enter" : "space";
      if (isHeld || context.heldActivationKeys?.has(token) === true) {
        return { kind: "consume" };
      }
      return {
        kind: "focus-action",
        action: { type: "activate", isHeld: false },
        activationKey: token
      };
    }
    case "arrow":
      return {
        kind: "focus-action",
        action: { type: "arrow", direction: entry.direction, defaultTab: context.activeTab }
      };
    case "home":
      return {
        kind: "focus-action",
        action: { type: "home", defaultTab: context.activeTab }
      };
    case "end":
      return {
        kind: "focus-action",
        action: { type: "end", defaultTab: context.activeTab }
      };
    case "page":
      return {
        kind: "focus-action",
        action: { type: "page", direction: entry.direction, defaultTab: context.activeTab }
      };
    case "shortcut":
      return { kind: "shortcut", target: entry.target };
  }
}
function resolveEscapeLadder(input) {
  if (input.textFieldFocused) {
    return { kind: "blur-input" };
  }
  if (input.hasVisibleHint) {
    return { kind: "dismiss-hint" };
  }
  if (input.canCancelBoardConfig) {
    return { kind: "cancel-board-config" };
  }
  const { nextState, shouldCloseOverlay } = resolveEscape(input.nav);
  if (nextState !== input.nav) {
    return { kind: "nav-escape", nextState };
  }
  if (shouldCloseOverlay && input.isOverlay) {
    return { kind: "close-overlay" };
  }
  return { kind: "none" };
}

// src/mods/simian-space/model/format/grammar.ts
function formatCountNoun(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}
function formatUnavailableLine(labels) {
  return labels.length > 0 ? `Not reported: ${labels.join(", ")}` : null;
}

// src/mods/simian-space/model/format/time.ts
function formatAge(sinceMs, nowMs) {
  if (sinceMs === null || !isValidEpochMs(sinceMs) || !isValidEpochMs(nowMs)) return null;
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
  if (age === null) return "Unknown";
  if (source === "terminal") return `~${age} (est.)`;
  return age;
}
function formatShortAge(sinceMs, nowMs, source) {
  if (sinceMs === null || !isValidEpochMs(sinceMs) || !isValidEpochMs(nowMs)) return null;
  const diffSec = Math.max(0, Math.floor((nowMs - sinceMs) / 1e3));
  let unit;
  if (diffSec < 60) {
    unit = `${diffSec}s`;
  } else {
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) {
      unit = `${mins}m`;
    } else {
      const hours = Math.floor(mins / 60);
      if (hours < 24) {
        unit = `${hours}h`;
      } else {
        unit = `${Math.floor(hours / 24)}d`;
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
  if (!isValidEpochMs(atMs)) return "--:--";
  const d = new Date(atMs);
  if (Number.isNaN(d.getTime())) return "--:--";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}
function formatEventRowTime(atMs, nowMs, prefix) {
  if (atMs === null || !isValidEpochMs(atMs)) return `${prefix}: Not reported`;
  const ago = formatAgeAgo(atMs, nowMs);
  return ago !== null ? `${prefix} ${formatClock(atMs)} · ${ago}` : `${prefix} ${formatClock(atMs)}`;
}
function formatEventInspectorTime(atMs, nowMs, subtitleKind) {
  if (atMs === null || !isValidEpochMs(atMs)) {
    return {
      value: "Not reported",
      muted: true,
      subtitle: `${subtitleKind} · Time not reported`
    };
  }
  const evAgo = formatAgeAgo(atMs, nowMs);
  const clock = formatClock(atMs);
  return {
    value: evAgo !== null ? `${clock} (${evAgo})` : clock,
    muted: false,
    subtitle: `${subtitleKind} · ${clock}`
  };
}

// src/mods/simian-space/model/format/fleet.ts
var WORKING_TOTAL_TOOLTIP = "Agents reporting Working, excluding unavailable machines";
var UNAVAILABLE_LAST_KNOWN_LABEL = "Unavailable · Last known";
var AGENTS_UNSEEN_TOOLTIP = "Finished results you haven't viewed. Excludes results with no reported read status.";
function formatNeedsYouCount(count) {
  return `${count} ${count === 1 ? "needs" : "need"} you`;
}
function formatAgentsSummary(opts) {
  const showContextNote = !(opts.compact || opts.showContextCol) && opts.total > 0;
  return {
    leading: `${opts.total} total · ${formatNeedsYouCount(opts.blocked)}`,
    unseen: `${opts.unseen} unseen`,
    trailing: `${opts.pinned} pinned${showContextNote ? " · Context not reported" : ""}`
  };
}
function formatAttentionBadge(count, unavailable = false, options) {
  if (count <= 0) return null;
  if (unavailable) {
    return `! ${count} · Last known`;
  }
  return options?.compact === true ? `! ${count}` : `! ${formatNeedsYouCount(count)}`;
}
function formatMachineWorkingValue(machine) {
  return machine.connection === "unavailable" ? `${machine.lastKnownWorkingCount} · Last known` : String(machine.liveWorkingCount);
}
function formatSystemWorkingPill(counts) {
  if (counts.live > 0) {
    const value = String(counts.live);
    return { value, label: "working", secondary: null, text: `${value} working` };
  }
  if (counts.lastKnown > 0) {
    const value = String(counts.lastKnown);
    return {
      value,
      label: "working",
      secondary: "Last known",
      text: `${value} working · Last known`
    };
  }
  return { value: "0", label: "working", secondary: null, text: "0 working" };
}
function formatSystemActivityLine(opts) {
  if (opts.attentionCount > 0) {
    return opts.attentionLastKnown ? `${opts.attentionCount} needing input · Last known` : `${opts.attentionCount} needing input`;
  }
  if (opts.working.live > 0 || opts.working.lastKnown > 0) {
    return formatSystemWorkingPill(opts.working).text;
  }
  if (opts.bodyCount > 0) {
    return "quiet";
  }
  return opts.machineConnection === "unavailable" ? "no agents reported" : "no agents";
}
function formatMachineNeedsYouRow(attentionCount, summary) {
  if (summary.allUnavailable && attentionCount > 0) {
    return { value: `${attentionCount} · Last known`, tooltip: null };
  }
  if (summary.mixed) {
    return {
      value: String(attentionCount),
      tooltip: `${summary.unavailableHostCount} of ${summary.counted} requests from unavailable hosts`
    };
  }
  return { value: String(attentionCount), tooltip: null };
}
function formatMachineSummary(systemCount, mappedElsewhereCount) {
  const systemsText = formatCountNoun(systemCount, "system", "systems");
  if (mappedElsewhereCount <= 0) return systemsText;
  return `${systemsText} · ${mappedElsewhereCount} mapped elsewhere`;
}
function formatConnection(connection, lastSeenMs, nowMs) {
  switch (connection) {
    case "connected":
      return "Connected";
    case "unavailable": {
      const ago = formatAgeAgo(lastSeenMs, nowMs);
      return ago === null ? "Unavailable" : `Unavailable · ${ago}`;
    }
    case "loading":
      return "Loading layout…";
    case "unknown":
      return "Unknown";
  }
}

// src/mods/simian-space/model/format/request.ts
var LETTER_OR_DIGIT = /^[\p{L}\p{N}]$/u;
var BOLD_OPEN_BEFORE = /* @__PURE__ */ new Set(["(", "[", "{", '"', "'", "“", "‘"]);
var BOLD_CLOSE_AFTER = /* @__PURE__ */ new Set([".", ",", ";", ":", "!", "?", ")", "]", "-"]);
function isWhitespaceChar(ch) {
  return ch === " " || ch === "	" || ch === "\n" || ch === "\r";
}
function isLetterOrDigitAt(text, idx) {
  const cp = text.codePointAt(idx);
  return cp !== void 0 && LETTER_OR_DIGIT.test(String.fromCodePoint(cp));
}
function isValidBoldOpenerPrecede(ch) {
  return ch === void 0 || isWhitespaceChar(ch) || BOLD_OPEN_BEFORE.has(ch);
}
function isValidBoldCloserFollow(ch) {
  return ch === void 0 || isWhitespaceChar(ch) || BOLD_CLOSE_AFTER.has(ch);
}
function cleanPreviewBold(text) {
  if (text.length < 5) return text;
  const parts = [];
  let plainStart = 0;
  let i = 0;
  while (i < text.length - 1) {
    if (text[i] === "*" && text[i + 1] === "*") {
      if (text[i + 2] === "*") {
        while (i < text.length && text[i] === "*") {
          i += 1;
        }
        continue;
      }
      const beforeOpen = i > 0 ? text[i - 1] : void 0;
      if (isValidBoldOpenerPrecede(beforeOpen) && isLetterOrDigitAt(text, i + 2)) {
        const k = text.indexOf("*", i + 2);
        if (k === -1) break;
        if (text[k + 1] === "*" && text[k + 2] !== "*") {
          const lastInner = text[k - 1];
          const afterClose = text[k + 2];
          if (lastInner !== void 0 && !isWhitespaceChar(lastInner) && lastInner !== "/" && lastInner !== "\\" && isValidBoldCloserFollow(afterClose)) {
            if (i > plainStart) parts.push(text.slice(plainStart, i));
            parts.push(text.slice(i + 2, k));
            i = k + 2;
            plainStart = i;
            continue;
          }
          i = k;
          continue;
        }
        let runEnd = k;
        while (runEnd < text.length && text[runEnd] === "*") {
          runEnd += 1;
        }
        i = runEnd;
        continue;
      }
      i += 2;
      continue;
    }
    i += 1;
  }
  if (plainStart === 0) return text;
  if (plainStart < text.length) parts.push(text.slice(plainStart));
  return parts.join("");
}
function messageLine(message, fallback) {
  if (message === null) return fallback;
  const trimmed = message.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}
var NO_MESSAGE_REPORTED = "No message reported";
var NO_TASK_REPORTED = "No task reported";
function isWaitingOnPerson(body) {
  return body.status === "blocked";
}
function formatReportedRequest(request, fallback = NO_MESSAGE_REPORTED) {
  if (request !== null) {
    const trimmed = request.trim();
    if (trimmed.length > 0) {
      return { text: trimmed, known: true };
    }
  }
  return { text: fallback, known: false };
}

// src/mods/simian-space/model/format/agent.ts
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
    case null:
      return "Selection";
  }
}
function formatModel(body) {
  const modelName = body.modelName?.trim() ?? "";
  if (modelName.length === 0) return "Unknown";
  const size = body.modelSizeLabel?.trim() ?? "";
  const sizePart = size.length > 0 ? ` · ${size}` : "";
  const sourcePart = body.modelSource === "launch-command" ? " (launch)" : body.modelSource === "foreground-command" ? " (process)" : "";
  return `${modelName}${sizePart}${sourcePart}`;
}
function formatSoftwareLine(body) {
  const software = body.software?.trim() ?? "";
  const hasModel = (body.modelName?.trim() ?? "").length > 0;
  if (software.length === 0 && !hasModel) return "Unknown";
  if (software.length === 0) return `Unknown · ${formatModel(body)}`;
  if (!hasModel) return `${software} · Unknown model`;
  return `${software} · ${formatModel(body)}`;
}
function planetCardPresentation(planet) {
  const software = planet.software?.trim() ?? "";
  const title = planet.title?.trim() ?? "";
  const label = planet.label.trim();
  let heading;
  if (planet.labelKind === "address") {
    heading = title.length > 0 ? title : software.length > 0 ? software : label;
  } else {
    heading = label.length > 0 ? label : title.length > 0 ? title : software || planet.address;
  }
  const softwareMatchesHeading = software.length > 0 && software.toLowerCase() === heading.toLowerCase();
  const addressMatchesHeading = planet.address.toLowerCase() === heading.toLowerCase();
  const subtitleParts = [];
  if (software.length > 0 && !softwareMatchesHeading) {
    subtitleParts.push(software);
  }
  if (planet.address.length > 0 && !addressMatchesHeading) {
    subtitleParts.push(planet.address);
  }
  const subtitle = subtitleParts.length > 0 ? subtitleParts.join(" · ") : "planet";
  const hasModel = (planet.modelName?.trim() ?? "").length > 0;
  const modelLine = hasModel ? formatModel(planet) : null;
  return { heading, subtitle, modelLine };
}
function shouldReservePlanetModelSlot(peers, scan) {
  if (scan === "ownership") return true;
  return peers.some((p) => (p.modelName?.trim() ?? "").length > 0);
}
function formatHelperSubtreeTooltip(total, direct, blocked, blockedLastKnown = false) {
  const parts = [`${formatCountNoun(total, "moon", "moons")} total`, `${direct} direct`];
  if (blocked > 0) {
    parts.push(
      blockedLastKnown ? `${formatNeedsYouCount(blocked)} · Last known` : formatNeedsYouCount(blocked)
    );
  }
  return parts.join(" · ");
}
function formatBodyStatusBadgeText(statusLabel, options) {
  const lastKnown = options?.lastKnown === true;
  const suffix = options?.suffix;
  if (!lastKnown) {
    return {
      primary: suffix ? `${statusLabel} · ${suffix}` : statusLabel,
      secondary: null
    };
  }
  if (options?.compact === true) {
    return {
      primary: statusLabel,
      secondary: suffix ? `Last known · ${suffix}` : "Last known"
    };
  }
  const parts = [statusLabel, "Last known"];
  if (suffix) parts.push(suffix);
  return {
    primary: parts.join(" · "),
    secondary: null
  };
}
function formatNarrowPlanetContext(body, placedSystem) {
  return `${placedSystem?.name ?? body.systemName} / ${bodyLabel(body)}`;
}
function describeBodyLocation(body, placedSystem) {
  const placedMachineName = placedSystem?.machineName ?? body.machineName;
  const placedSystemName = placedSystem?.name ?? body.systemName;
  const differs = placedSystem !== null && placedSystem.machineId !== body.machineId;
  const placedSystemLabel = `${placedMachineName} / ${placedSystemName}`;
  const separateHostMachine = differs ? body.machineName : null;
  const inline = separateHostMachine !== null ? `${placedSystemLabel} · host: ${separateHostMachine} · ${body.address}` : `${placedSystemLabel} / ${body.address}`;
  return {
    placedMachineName,
    placedSystemName,
    placedSystemLabel,
    separateHostMachine,
    inline
  };
}
function formatAgentCompactLocation(address, loc) {
  if (loc.separateHostMachine !== null) {
    return `Host ${loc.separateHostMachine} · ${loc.placedSystemLabel}`;
  }
  return `${address} · ${loc.placedSystemLabel}`;
}
function formatBodyLocationRows(body, placedSystem) {
  const loc = describeBodyLocation(body, placedSystem);
  if (loc.separateHostMachine !== null) {
    return [
      { label: "Host machine", value: `${loc.separateHostMachine} · ${body.address}` },
      { label: "Placed system", value: loc.placedSystemLabel }
    ];
  }
  return [{ label: "Location", value: loc.inline }];
}
function isReportedContext(used, capacity) {
  return used !== null && capacity !== null && Number.isFinite(used) && Number.isFinite(capacity) && capacity > 0 && used >= 0;
}
function hasReportedContext(bodies) {
  return bodies.some((body) => isReportedContext(body.contextUsed, body.contextCapacity));
}
function summarizeBodyMeasurements(body) {
  const hasAccount = body.account !== null && body.account.trim().length > 0;
  const hasContext = isReportedContext(body.contextUsed, body.contextCapacity);
  const hasRate = body.rateLabel !== null && body.rateLabel.trim().length > 0;
  const hasModelSize = body.modelSizeLabel !== null && body.modelSizeLabel.trim().length > 0;
  const absent = [];
  if (!hasAccount) absent.push("account");
  if (!hasContext) absent.push("context");
  if (!hasRate) absent.push("token rate");
  if (!hasModelSize) absent.push("model size");
  return {
    hasAccount,
    hasContext,
    hasRate,
    hasModelSize,
    hasAnyResource: hasContext || hasRate || hasModelSize,
    unavailableLine: formatUnavailableLine(absent)
  };
}
function formatLocation(body, placedSystem) {
  return describeBodyLocation(body, placedSystem ?? null).inline;
}
function formatPlanetCardTask(body) {
  const req = formatReportedRequest(body.blockedRequest);
  if (req.known && body.blockedRequest !== null) {
    return { text: body.blockedRequest, quiet: false };
  }
  if (body.currentTask !== null && body.currentTask.trim().length > 0) {
    return { text: cleanPreviewBold(body.currentTask), quiet: false };
  }
  if (body.lastAction !== null && body.lastAction.trim().length > 0) {
    return { text: cleanPreviewBold(body.lastAction), quiet: false };
  }
  if (isWaitingOnPerson(body)) {
    return { text: req.text, quiet: true };
  }
  return { text: NO_TASK_REPORTED, quiet: true };
}
function formatAgentNowCell(body) {
  if (isWaitingOnPerson(body)) {
    const kindPrefix = body.blockedKind !== null ? `[${body.blockedKind}] ` : "";
    const req = formatReportedRequest(body.blockedRequest);
    return { text: `${kindPrefix}${req.text}`, muted: !req.known };
  }
  if (body.currentTask !== null) {
    const trimmed = body.currentTask.trim();
    if (trimmed.length > 0) {
      return { text: cleanPreviewBold(trimmed), muted: false };
    }
  }
  if (body.title !== null) {
    return { text: `Title: ${body.title}`, muted: true };
  }
  return { text: "No status reported", muted: true };
}
function formatMoonWaitingDescendants(waitingDescendants) {
  if (waitingDescendants <= 0) return null;
  return waitingDescendants === 1 ? "1 helper needs you" : `${waitingDescendants} helpers need you`;
}
function formatMoonSatelliteTooltip(label, statusLabel, waitingDescendants) {
  const waiting = formatMoonWaitingDescendants(waitingDescendants);
  return waiting !== null ? `${label} · ${statusLabel} · ${waiting}` : `${label} · ${statusLabel}`;
}

// src/mods/simian-space/model/format/event.ts
function formatEventTitle(ev) {
  return ev.title;
}
function formatEventDisplay(ev, body, placedSystem) {
  const detail = ev.detail !== null ? ev.detail : body !== null ? formatLocation(body, placedSystem ?? null) : "";
  return { title: formatEventTitle(ev), detail };
}
var EVENTS_COMPACT_BREAKPOINT_W = 900;
function formatShortTerminalId(address) {
  if (address === null || address === void 0) return null;
  const trimmed = address.trim();
  if (trimmed.length === 0) return null;
  const slash = trimmed.lastIndexOf("/");
  const tail = slash >= 0 ? trimmed.slice(slash + 1).trim() : trimmed;
  return tail.length > 0 ? tail : trimmed;
}
function formatEventRowHeader(ev, bodyAddress, compact) {
  const title = formatEventTitle(ev);
  let shortTerminalId = null;
  if (compact) {
    const trimmedAddr = bodyAddress?.trim() ?? "";
    const shortId = formatShortTerminalId(trimmedAddr);
    const titleLower = title.trim().toLowerCase();
    if (shortId !== null && shortId.toLowerCase() !== titleLower && trimmedAddr.toLowerCase() !== titleLower) {
      shortTerminalId = shortId;
    }
  }
  return {
    shortTerminalId,
    title,
    titleTooltip: title
  };
}

// src/mods/simian-space/model/select/snapshot-index.ts
var STATUS_PRIORITY = {
  blocked: 0,
  error: 1,
  working: 2,
  done: 3,
  idle: 4,
  unknown: 5
};
function bodyStatusRank(body) {
  if (body.status === "done" && body.unreadCompletion === false) {
    return STATUS_PRIORITY.idle;
  }
  return STATUS_PRIORITY[body.status];
}
function orderedBodies(bodies) {
  return [...bodies].sort((a, b) => {
    const aPinned = a.pinned === true;
    const bPinned = b.pinned === true;
    if (aPinned !== bPinned) return aPinned ? -1 : 1;
    const pa = bodyStatusRank(a);
    const pb = bodyStatusRank(b);
    if (pa !== pb) return pa - pb;
    if (a.sinceMs === null && b.sinceMs === null) return a.address.localeCompare(b.address);
    if (a.sinceMs === null) return 1;
    if (b.sinceMs === null) return -1;
    if (a.sinceMs !== b.sinceMs) {
      return pa === STATUS_PRIORITY.done ? b.sinceMs - a.sinceMs : a.sinceMs - b.sinceMs;
    }
    return a.address.localeCompare(b.address);
  });
}
function countAgentsSummary(bodies) {
  let blocked = 0;
  let unseen = 0;
  let pinned = 0;
  for (const body of bodies) {
    if (body.status === "blocked") blocked += 1;
    if (body.status === "done" && body.unreadCompletion === true) unseen += 1;
    if (body.pinned === true) pinned += 1;
  }
  return { total: bodies.length, blocked, unseen, pinned };
}
var EMPTY_BLOCKED = [];
var EMPTY_HELPER_SUMMARY = {
  total: 0,
  direct: 0,
  blocked: EMPTY_BLOCKED
};
function summarizeHelpersBfs(rootId, moonsByParent) {
  const directChildren = moonsByParent.get(rootId);
  if (directChildren === void 0 || directChildren.length === 0) {
    return EMPTY_HELPER_SUMMARY;
  }
  let direct = 0;
  let total = 0;
  const blocked = [];
  const visited = /* @__PURE__ */ new Set([rootId]);
  const queue = [];
  for (const child of directChildren) {
    if (visited.has(child.id)) continue;
    visited.add(child.id);
    direct += 1;
    total += 1;
    if (child.status === "blocked") {
      blocked.push(child);
    }
    queue.push(child.id);
  }
  for (let i = 0; i < queue.length; i += 1) {
    const currentId = queue[i];
    if (currentId === void 0) continue;
    const children = moonsByParent.get(currentId);
    if (children === void 0) continue;
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      total += 1;
      if (child.status === "blocked") {
        blocked.push(child);
      }
      queue.push(child.id);
    }
  }
  return { total, direct, blocked: blocked.length > 0 ? blocked : EMPTY_BLOCKED };
}
function buildHelperSummaries(moonsByParent) {
  const summaries = /* @__PURE__ */ new Map();
  for (const parentId of moonsByParent.keys()) {
    summaries.set(parentId, summarizeHelpersBfs(parentId, moonsByParent));
  }
  return summaries;
}
function recentEventsAsc(eventsDesc, limit = 6) {
  const cap = Math.max(0, Math.floor(limit));
  if (cap === 0 || eventsDesc.length === 0) return [];
  return eventsDesc.slice(0, cap).sort((a, b) => {
    if (a.atMs === null && b.atMs === null) return a.id.localeCompare(b.id);
    if (a.atMs === null) return -1;
    if (b.atMs === null) return 1;
    return a.atMs - b.atMs || a.id.localeCompare(b.id);
  });
}
function buildCardSearchText(card) {
  const parts = [];
  if (card.repository !== null) {
    parts.push(card.repository);
  }
  if (card.number !== null) {
    parts.push(`#${card.number}`);
  } else if (card.itemType === "draft") {
    parts.push("draft");
  }
  parts.push(card.title);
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
  const cardByKey = /* @__PURE__ */ new Map();
  const cardSearchText = /* @__PURE__ */ new Map();
  const reposByNumber = /* @__PURE__ */ new Map();
  for (const card of factory.cards) {
    cardById.set(card.id, card);
    const key = cardIdentityKey(card);
    if (key !== null && !cardByKey.has(key)) {
      cardByKey.set(key, card);
    }
    cardSearchText.set(card.id, buildCardSearchText(card));
    if (card.number !== null && card.repository !== null) {
      const repo = card.repository.trim().toLowerCase();
      if (repo.length > 0) {
        let repos = reposByNumber.get(card.number);
        if (repos === void 0) {
          repos = /* @__PURE__ */ new Set();
          reposByNumber.set(card.number, repos);
        }
        repos.add(repo);
      }
    }
  }
  const ambiguousNumbers = /* @__PURE__ */ new Set();
  for (const [num, repos] of reposByNumber) {
    if (repos.size > 1) {
      ambiguousNumbers.add(num);
    }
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
    cardByKey,
    cardsByStation,
    unclassifiedCards,
    cardSearchText,
    ambiguousNumbers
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
  let hasUnknownStatus = false;
  for (const body of snapshot.bodies) {
    if (body.status === "unknown") {
      hasUnknownStatus = true;
    }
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
  const helperSummaryByBody = buildHelperSummaries(moonsByParent);
  const remoteHelpersByMachine = /* @__PURE__ */ new Map();
  for (const body of snapshot.bodies) {
    if (body.placedMachineId !== body.machineId) {
      const placedSystem = systemById.get(body.systemId) ?? null;
      const rootPlanet = bodyById.get(body.rootPlanetId) ?? body;
      const entry = { helper: body, planet: rootPlanet, system: placedSystem };
      const list = remoteHelpersByMachine.get(body.machineId);
      if (list !== void 0) {
        list.push(entry);
      } else {
        remoteHelpersByMachine.set(body.machineId, [entry]);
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
  const eventsDesc = [...snapshot.events].sort((a, b) => {
    if (a.atMs === null && b.atMs === null) return a.id.localeCompare(b.id);
    if (a.atMs === null) return 1;
    if (b.atMs === null) return -1;
    return b.atMs - a.atMs || a.id.localeCompare(b.id);
  });
  return {
    machineById,
    systemById,
    systemsByMachine,
    bodyById,
    moonsByParent,
    helperSummaryByBody,
    hasUnknownStatus,
    peersBySystem,
    remoteHelpersByMachine,
    factoryById,
    factoryIndexById,
    exchangeById,
    workstationById,
    eventById,
    orderedBodies: sortedBodies,
    eventsDesc
  };
}

// src/mods/simian-space/model/focus/lists-path.ts
var AGENTS_COMPACT_BREAKPOINT_W = 900;
var AGENT_ROW_H_CARD = 92;
var AGENT_ROW_H_WIDE = 66;
function buildAgentsRosterStop(index, canvasWidth, canvasHeight) {
  const sorted = index.orderedBodies;
  if (sorted.length === 0) return null;
  const compact = canvasWidth < AGENTS_COMPACT_BREAKPOINT_W;
  const rowHeight = compact ? AGENT_ROW_H_CARD : AGENT_ROW_H_WIDE;
  const listHeight = Math.max(160, canvasHeight - (compact ? 116 : 152));
  const pageSize = Math.max(1, Math.floor(listHeight / rowHeight));
  const members = sorted.map((body, idx) => {
    const placedSystem = index.systemById.get(body.systemId) ?? null;
    const loc = describeBodyLocation(body, placedSystem);
    const nowCell = formatAgentNowCell(body);
    const hintParts = [bodyLabel(body), loc.inline, formatSoftwareLine(body)];
    if (!nowCell.muted && nowCell.text.length > 0) {
      hintParts.push(nowCell.text);
    }
    return {
      id: body.id,
      target: { kind: "body", bodyId: body.id },
      hint: hintParts.join(" · "),
      scrollIndex: idx
    };
  });
  return {
    id: "canvas:agents-roster",
    orientation: "vertical",
    members,
    pageSize
  };
}

// src/mods/simian-space/model/focus/path.ts
var NAV_TAB_SPECS = [
  { id: "universe", hint: "Machines, systems, planets, and moons (1)", col: 0, row: 0 },
  { id: "factories", hint: "Burndown production lines and cards (2)", col: 1, row: 0 },
  { id: "agents", hint: "Priority table across all machines (3)", col: 0, row: 1 },
  { id: "events", hint: "Latest reported agent states (4)", col: 1, row: 1 }
];
var SCAN_SPECS = [
  { id: "activity", label: "Activity", legend: "Live working state, tasks, and atmosphere" },
  { id: "attention", label: "Needs you", legend: "Highlight agents waiting on you" },
  { id: "communication", label: "Comms", legend: "Highlight inter-agent exchanges" },
  { id: "consumption", label: "Rate", legend: "Highlight output intensity" },
  { id: "context", label: "Context", legend: "Highlight context pressure" },
  { id: "ownership", label: "Account", legend: "Highlight account attribution" }
];
function focusTargetToNavAction(target) {
  switch (target.kind) {
    case "tab":
      return { type: "switch-tab", tab: target.tab };
    case "needs-you":
      return { type: "open-needs-you" };
    case "decisions":
      return { type: "open-factory-decisions" };
    case "toggle-demo":
      return { type: "toggle-demo" };
    case "back":
      return { type: "back" };
    case "crumb-all":
      return { type: "crumb-universe" };
    case "crumb-machine":
      return { type: "crumb-machine", machineId: target.machineId };
    case "crumb-system":
      return { type: "crumb-system", systemId: target.systemId };
    case "scan":
      return { type: "select-scan", scan: target.scan };
    case "peer-step":
      return { type: "step-peer", delta: target.delta };
    case "select-factory":
      return { type: "select-factory", factoryId: target.factoryId };
    case "body":
      return { type: "select-body", bodyId: target.bodyId };
    case "return-to-live":
      return { type: "return-to-live" };
    case "replay-event":
      return { type: "toggle-replay-event", eventId: target.eventId };
    case "motion":
      return { type: "toggle-reduced-motion" };
    case "close-overlay":
    case "notice-dismiss":
      return null;
  }
}
function buildFocusPath(input) {
  const stops = [];
  appendTopBarStops(stops, input);
  appendBackAndScanStops(stops, input);
  appendRailStops(stops, input);
  appendCanvasStops(stops, input);
  appendFooterStops(stops, input);
  return {
    scope: "shell",
    wrapAtEnds: input.isOverlay,
    stops
  };
}
function appendTopBarStops(stops, input) {
  const navGrid = railNavLayout(input.railWidth);
  stops.push({
    id: "shell:tabs",
    orientation: navGrid.columns === 2 ? "grid" : "horizontal",
    members: NAV_TAB_SPECS.map((spec, idx) => ({
      id: `nav-${spec.id}`,
      target: { kind: "tab", tab: spec.id },
      ...navGrid.columns === 2 ? { grid: { col: spec.col, row: spec.row } } : { grid: { col: idx, row: 0 } },
      hint: spec.hint
    }))
  });
  stops.push({
    id: "shell:needs-you",
    orientation: "single",
    members: [
      {
        id: "top-needs-you",
        target: { kind: "needs-you" },
        hint: "Distinct agents waiting on your input (oldest first)"
      }
    ]
  });
  if (input.snapshot.factories.length > 0) {
    stops.push({
      id: "shell:decisions",
      orientation: "single",
      members: [
        {
          id: "top-factory-decisions",
          target: { kind: "decisions" },
          hint: "Factory cards awaiting decision (kept separate from live agent alerts)"
        }
      ]
    });
  }
  stops.push({
    id: "shell:mode",
    orientation: "single",
    members: [
      {
        id: "top-demo-toggle",
        target: { kind: "toggle-demo" },
        hint: "Switch between live Herdr data and private-free synthetic demo"
      }
    ]
  });
  if (input.isOverlay) {
    stops.push({
      id: "shell:close-overlay",
      orientation: "single",
      members: [
        {
          id: "top-close-overlay",
          target: { kind: "close-overlay" },
          hint: "Close Simian Space overlay (Esc)"
        }
      ]
    });
  }
}
function appendBackAndScanStops(stops, input) {
  const { tab, scale, scan, machineId, systemId, canGoBack, narrowWindow, index } = input;
  const backCrumbMembers = [
    {
      id: "top-back",
      target: { kind: "back" },
      disabled: !canGoBack,
      hint: canGoBack ? "Back (Backspace)" : "Back · Already at top level"
    }
  ];
  if (tab === "universe" && !narrowWindow) {
    const machine = machineId !== null ? index.machineById.get(machineId) ?? null : null;
    const sys = systemId !== null ? index.systemById.get(systemId) ?? null : null;
    backCrumbMembers.push({
      id: "crumb-universe",
      target: { kind: "crumb-all" },
      hint: "Universe · All machines"
    });
    if (machine !== null && scale !== "all") {
      backCrumbMembers.push({
        id: "crumb-machine",
        target: { kind: "crumb-machine", machineId: machine.id },
        hint: `Machine · ${machine.displayName}`
      });
    }
    if (sys !== null && (scale === "system" || scale === "planet")) {
      backCrumbMembers.push({
        id: "crumb-system",
        target: { kind: "crumb-system", systemId: sys.id },
        hint: `System · ${sys.name}`
      });
    }
  }
  stops.push({
    id: "shell:back-crumbs",
    orientation: backCrumbMembers.length > 1 ? "horizontal" : "single",
    members: backCrumbMembers
  });
  if (tab !== "universe") return;
  const { modePresentation } = input;
  const visibleScans = SCAN_SPECS.filter((s) => modePresentation.allowedScanIds.has(s.id));
  const activeScan = visibleScans.find((s) => s.id === scan) ?? visibleScans[0];
  const cycleScans = modePresentation.cycleScansOnNarrow && narrowWindow;
  const nextScan = visibleScans.length > 0 ? visibleScans[(visibleScans.findIndex((s) => s.id === scan) + 1) % visibleScans.length] : void 0;
  const renderedScans = visibleScans.filter((s) => !cycleScans || s.id === activeScan?.id);
  if (renderedScans.length > 0) {
    stops.push({
      id: "shell:scans",
      orientation: renderedScans.length > 1 ? "horizontal" : "single",
      members: renderedScans.map((s) => ({
        id: `scan-${s.id}`,
        target: { kind: "scan", scan: cycleScans && nextScan ? nextScan.id : s.id },
        hint: cycleScans ? `Next scan · ${nextScan?.label ?? ""}` : s.legend
      }))
    });
  }
}
function appendRailStops(stops, input) {
  const {
    snapshot,
    index,
    tab,
    scale,
    planetId,
    factoryId,
    narrowWindow,
    inspectorOpen,
    factoryBoardConfigured
  } = input;
  const railMembers = [];
  const showLowerCards = !(narrowWindow && inspectorOpen);
  const coldStartSystem = tab === "universe" && scale === "all" ? resolveColdStartSystem(snapshot) : null;
  if (coldStartSystem !== null) {
    railMembers.push({
      id: "current-system",
      target: { kind: "crumb-system", systemId: coldStartSystem.system.id },
      hint: `${coldStartSystem.heading} · ${coldStartSystem.system.name} (${coldStartSystem.machineName})`
    });
  }
  if (tab === "universe" && !factoryBoardConfigured && showLowerCards) {
    railMembers.push({
      id: "rail-board-setup",
      target: { kind: "tab", tab: "factories" },
      hint: "Set up Factory board · Connect GitHub Projects"
    });
  }
  if (showLowerCards && tab === "universe" && scale === "planet") {
    const activePlanet = planetId !== null ? index.bodyById.get(planetId) ?? null : null;
    if (activePlanet !== null) {
      railMembers.push(
        {
          id: "rail-peer-prev",
          target: { kind: "peer-step", delta: -1 },
          hint: "Previous peer ([)"
        },
        {
          id: "rail-peer-next",
          target: { kind: "peer-step", delta: 1 },
          hint: "Next peer (])"
        }
      );
    }
  }
  if (showLowerCards && tab === "factories") {
    const currentFactory = activeFactory(snapshot, index, factoryId);
    if (currentFactory !== null) {
      for (const fac of snapshot.factories) {
        railMembers.push({
          id: `rail-fac-${fac.id}`,
          target: { kind: "select-factory", factoryId: fac.id },
          hint: `${fac.name} · ${fac.sourceLabel}`
        });
      }
      railMembers.push({
        id: "rail-factory-decisions",
        target: { kind: "decisions" },
        hint: `Factory decisions (${currentFactory.decisionCount})`
      });
    }
  }
  if (railMembers.length > 0) {
    stops.push({
      id: "shell:rail-actions",
      orientation: railMembers.length > 1 ? "vertical" : "single",
      members: railMembers
    });
  }
}
function appendCanvasStops(stops, input) {
  if (input.tab !== "agents") return;
  const agentsStop = buildAgentsRosterStop(input.index, input.canvasWidth, input.canvasHeight);
  if (agentsStop !== null) {
    stops.push(agentsStop);
  }
}
function appendFooterStops(stops, input) {
  const { actionNotice, replayEventId, index, modePresentation } = input;
  if (actionNotice !== null) {
    stops.push({
      id: "shell:notice",
      orientation: "single",
      members: [
        {
          id: "action-notice-dismiss",
          target: { kind: "notice-dismiss" },
          hint: `Dismiss notice · ${actionNotice}`
        }
      ]
    });
  }
  if (replayEventId !== null) {
    stops.push({
      id: "shell:return-to-live",
      orientation: "single",
      members: [
        {
          id: "return-to-live",
          target: { kind: "return-to-live" },
          hint: modePresentation.returnFromEventLabel
        }
      ]
    });
  }
  const footerEvents = recentEventsAsc(index.eventsDesc, 6);
  if (footerEvents.length > 0) {
    stops.push({
      id: "shell:footer-events",
      orientation: "horizontal",
      members: footerEvents.map((ev) => {
        const title = formatEventTitle(ev);
        return {
          id: `tl-pip-${ev.id}`,
          target: { kind: "replay-event", eventId: ev.id },
          hint: ev.atMs !== null ? `${modePresentation.footerTimePrefix} ${formatClock(ev.atMs)} · ${title}` : `${modePresentation.footerTimePrefix}: not reported · ${title}`
        };
      })
    });
  }
  stops.push({
    id: "shell:motion",
    orientation: "single",
    members: [
      {
        id: "toggle-reduced-motion",
        target: { kind: "motion" },
        hint: "Toggle static alternative to motion (M)"
      }
    ]
  });
}

// src/mods/simian-space/model/focus/reduce.ts
function createInitialFocusState(options) {
  if (!options.isOverlay) {
    return {
      visible: false,
      activeStopId: null,
      activeMemberId: null,
      rememberedByStop: /* @__PURE__ */ new Map(),
      lastOrderByStop: /* @__PURE__ */ new Map(),
      invokerStack: [],
      hintDismissedFor: null
    };
  }
  const initialId = `nav-${options.initialTab}`;
  const remembered = /* @__PURE__ */ new Map([["shell:tabs", initialId]]);
  return {
    visible: true,
    activeStopId: "shell:tabs",
    activeMemberId: initialId,
    rememberedByStop: remembered,
    lastOrderByStop: /* @__PURE__ */ new Map(),
    invokerStack: [],
    hintDismissedFor: null
  };
}
function resolveVisibleFocusHint(state, path) {
  if (!state.visible) return null;
  const active = resolveActiveFocusMember(state, path);
  if (active === null) return null;
  if (active.member.hint === null || active.member.hint.length === 0) return null;
  if (state.hintDismissedFor === active.member.id) return null;
  return active.member.hint;
}
function reconcileFocus(state, path) {
  if (path.stops.length === 0) {
    if (state.activeStopId === null && state.activeMemberId === null) return state;
    return {
      ...state,
      activeStopId: null,
      activeMemberId: null,
      hintDismissedFor: null
    };
  }
  if (state.activeStopId === null) {
    return withSnapshotOrders(state, path);
  }
  const currentStop = findStop(path, state.activeStopId);
  if (currentStop !== null && currentStop.members.length > 0) {
    if (state.activeMemberId !== null && findMember(currentStop, state.activeMemberId) !== null) {
      return withSnapshotOrders(state, path);
    }
    const survivor = state.activeMemberId !== null ? pickSurvivor(
      currentStop.members,
      state.activeMemberId,
      state.lastOrderByStop.get(currentStop.id)
    ) : currentStop.members[0] ?? null;
    if (survivor !== null) {
      return focusOn(state, currentStop, survivor, path, { visible: state.visible }).state;
    }
  }
  const fallbackStop = path.stops.find((s) => s.members.length > 0) ?? null;
  if (fallbackStop === null) return state;
  const fallbackMember = resolveMemberForStop(state, fallbackStop);
  if (fallbackMember === null) return state;
  return focusOn(state, fallbackStop, fallbackMember, path, { visible: state.visible }).state;
}
function reduceFocus(rawState, action, path) {
  const nonEmptyStops = path.stops.filter((s) => s.members.length > 0);
  switch (action.type) {
    case "hide-mark":
      return {
        state: rawState.visible ? { ...rawState, visible: false, hintDismissedFor: null } : rawState,
        effect: { kind: "none" }
      };
    case "pointer-adopt":
      return reducePointerAdopt(rawState, action, path);
    case "sync-tab":
      return reduceSyncTab(rawState, action, path);
    case "reconcile":
      return { state: reconcileFocus(rawState, path), effect: { kind: "none" } };
    case "enter-keyboard":
      return enterKeyboardState(rawState, action.defaultTab, path, nonEmptyStops);
    case "tab-next":
    case "tab-prev":
      return reduceTabMove(rawState, action, path, nonEmptyStops);
    case "arrow":
      return reduceArrowMove(rawState, action, path, nonEmptyStops);
    case "home":
    case "end":
      return reduceBoundaryMove(rawState, action, path, nonEmptyStops);
    case "page":
      return reducePageMove(rawState, action, path, nonEmptyStops);
    case "activate":
      return reduceActivate(rawState, action, path);
    case "escape-hint":
      return reduceEscapeHint(rawState, path);
  }
}
function reducePointerAdopt(rawState, action, path) {
  const stop = findStop(path, action.stopId);
  if (stop === null) {
    return {
      state: { ...rawState, visible: false, hintDismissedFor: null },
      effect: { kind: "none" }
    };
  }
  const member = findMember(stop, action.memberId);
  if (member === null) {
    return {
      state: { ...rawState, visible: false, hintDismissedFor: null },
      effect: { kind: "none" }
    };
  }
  return focusOn(rawState, stop, member, path, { visible: false });
}
function reduceSyncTab(rawState, action, path) {
  const tabsStop = findStop(path, "shell:tabs");
  if (tabsStop === null) return { state: rawState, effect: { kind: "none" } };
  const tabMember = findMember(tabsStop, `nav-${action.tab}`);
  if (tabMember === null) return { state: rawState, effect: { kind: "none" } };
  const nextRemembered = new Map(rawState.rememberedByStop);
  nextRemembered.set("shell:tabs", tabMember.id);
  if (rawState.activeStopId === "shell:tabs") {
    return focusOn({ ...rawState, rememberedByStop: nextRemembered }, tabsStop, tabMember, path, {
      visible: rawState.visible
    });
  }
  return {
    state: withSnapshotOrders({ ...rawState, rememberedByStop: nextRemembered }, path),
    effect: { kind: "none" }
  };
}
function reduceTabMove(rawState, action, path, nonEmptyStops) {
  if (nonEmptyStops.length === 0) return { state: rawState, effect: { kind: "none" } };
  if (rawState.activeStopId === null && action.defaultTab !== void 0) {
    return enterKeyboardState(rawState, action.defaultTab, path, nonEmptyStops);
  }
  const state = reconcileFocus(rawState, path);
  const currentIdx = findStopIndex(path, state.activeStopId);
  const step = action.type === "tab-next" ? 1 : -1;
  if (currentIdx < 0) {
    const entryStop = action.type === "tab-next" ? nonEmptyStops[0] : nonEmptyStops[nonEmptyStops.length - 1];
    const entryMember = entryStop ? resolveMemberForStop(state, entryStop) : null;
    if (entryStop && entryMember) {
      return focusOn(state, entryStop, entryMember, path, { visible: true, reveal: true });
    }
    return { state, effect: { kind: "none" } };
  }
  const currentNonEmptyIdx = nonEmptyStops.findIndex((s) => s.id === state.activeStopId);
  const nextIdx = currentNonEmptyIdx + step;
  if (nextIdx < 0 || nextIdx >= nonEmptyStops.length) {
    if (!path.wrapAtEnds) {
      return {
        state: { ...state, visible: false, hintDismissedFor: null },
        effect: { kind: "leave-host", direction: action.type === "tab-next" ? "next" : "prev" }
      };
    }
    const wrappedStop = nonEmptyStops[nextIdx < 0 ? nonEmptyStops.length - 1 : 0];
    const wrappedMember = wrappedStop ? resolveMemberForStop(state, wrappedStop) : null;
    if (wrappedStop && wrappedMember) {
      return focusOn(state, wrappedStop, wrappedMember, path, { visible: true, reveal: true });
    }
    return { state, effect: { kind: "none" } };
  }
  const nextStop = nonEmptyStops[nextIdx];
  const nextMember = nextStop ? resolveMemberForStop(state, nextStop) : null;
  if (nextStop && nextMember) {
    return focusOn(state, nextStop, nextMember, path, { visible: true, reveal: true });
  }
  return { state, effect: { kind: "none" } };
}
function reduceArrowMove(rawState, action, path, nonEmptyStops) {
  const entered = rawState.activeStopId === null ? enterKeyboardState(rawState, action.defaultTab, path, nonEmptyStops).state : rawState;
  const state = reconcileFocus(entered, path);
  const active = resolveActiveFocusMember(state, path);
  if (active === null) return { state, effect: { kind: "none" } };
  const { stop, member } = active;
  const idx = stop.members.findIndex((m) => m.id === member.id);
  if (idx < 0) return { state, effect: { kind: "none" } };
  let nextIdx = idx;
  if (stop.orientation === "horizontal") {
    if (action.direction === "left") nextIdx = Math.max(0, idx - 1);
    else if (action.direction === "right") nextIdx = Math.min(stop.members.length - 1, idx + 1);
  } else if (stop.orientation === "vertical") {
    if (action.direction === "up") nextIdx = Math.max(0, idx - 1);
    else if (action.direction === "down") nextIdx = Math.min(stop.members.length - 1, idx + 1);
  } else if (stop.orientation === "grid") {
    nextIdx = moveGrid(stop.members, idx, action.direction);
  }
  const targetMember = stop.members[nextIdx];
  if (!targetMember) return { state, effect: { kind: "none" } };
  return focusOn(state, stop, targetMember, path, {
    visible: true,
    reveal: nextIdx !== idx || !rawState.visible
  });
}
function reduceBoundaryMove(rawState, action, path, nonEmptyStops) {
  const entered = rawState.activeStopId === null ? enterKeyboardState(rawState, action.defaultTab, path, nonEmptyStops).state : rawState;
  const state = reconcileFocus(entered, path);
  const active = resolveActiveFocusMember(state, path);
  if (active === null || active.stop.members.length === 0) {
    return { state, effect: { kind: "none" } };
  }
  const targetMember = action.type === "home" ? active.stop.members[0] : active.stop.members[active.stop.members.length - 1];
  if (!targetMember) return { state, effect: { kind: "none" } };
  return focusOn(state, active.stop, targetMember, path, { visible: true, reveal: true });
}
function reducePageMove(rawState, action, path, nonEmptyStops) {
  const entered = rawState.activeStopId === null ? enterKeyboardState(rawState, action.defaultTab, path, nonEmptyStops).state : rawState;
  const state = reconcileFocus(entered, path);
  const active = resolveActiveFocusMember(state, path);
  if (active === null || active.stop.members.length === 0) {
    return { state, effect: { kind: "none" } };
  }
  const idx = active.stop.members.findIndex((m) => m.id === active.member.id);
  if (idx < 0) return { state, effect: { kind: "none" } };
  const delta = Math.max(1, active.stop.pageSize ?? 8);
  const nextIdx = action.direction === "up" ? Math.max(0, idx - delta) : Math.min(active.stop.members.length - 1, idx + delta);
  const targetMember = active.stop.members[nextIdx];
  if (!targetMember) return { state, effect: { kind: "none" } };
  return focusOn(state, active.stop, targetMember, path, { visible: true, reveal: true });
}
function reduceActivate(rawState, action, path) {
  if (action.isHeld) {
    return { state: rawState, effect: { kind: "none" } };
  }
  const live = resolveActiveFocusMember(rawState, path);
  if (live === null) {
    return { state: reconcileFocus(rawState, path), effect: { kind: "none" } };
  }
  if (live.member.disabled === true) {
    return {
      state: rawState.visible ? rawState : { ...rawState, visible: true },
      effect: { kind: "none" }
    };
  }
  return {
    state: rawState.visible ? rawState : { ...rawState, visible: true },
    effect: { kind: "activate", target: live.member.target }
  };
}
function reduceEscapeHint(rawState, path) {
  const hint = resolveVisibleFocusHint(rawState, path);
  if (hint === null || rawState.activeMemberId === null) {
    return { state: rawState, effect: { kind: "none" } };
  }
  return {
    state: { ...rawState, hintDismissedFor: rawState.activeMemberId },
    effect: { kind: "none" }
  };
}
function findStop(path, stopId) {
  if (stopId === null) return null;
  for (const stop of path.stops) {
    if (stop.id === stopId) return stop;
  }
  return null;
}
function findStopIndex(path, stopId) {
  if (stopId === null) return -1;
  return path.stops.findIndex((s) => s.id === stopId);
}
function findMember(stop, memberId) {
  if (memberId === null) return null;
  for (const m of stop.members) {
    if (m.id === memberId) return m;
  }
  return null;
}
function resolveActiveFocusMember(state, path) {
  const stop = findStop(path, state.activeStopId);
  if (stop === null) return null;
  const member = findMember(stop, state.activeMemberId);
  if (member === null) return null;
  return { stop, member };
}
function pickSurvivor(members, missingId, previousOrder) {
  if (members.length === 0) return null;
  if (previousOrder === void 0 || previousOrder.length === 0) {
    return members[0] ?? null;
  }
  const presentById = new Map(members.map((m) => [m.id, m]));
  const prevIdx = previousOrder.indexOf(missingId);
  if (prevIdx >= 0) {
    for (let i = prevIdx + 1; i < previousOrder.length; i += 1) {
      const candidateId = previousOrder[i];
      if (candidateId !== void 0) {
        const hit = presentById.get(candidateId);
        if (hit !== void 0) return hit;
      }
    }
    for (let i = prevIdx - 1; i >= 0; i -= 1) {
      const candidateId = previousOrder[i];
      if (candidateId !== void 0) {
        const hit = presentById.get(candidateId);
        if (hit !== void 0) return hit;
      }
    }
  }
  return members[0] ?? null;
}
function resolveMemberForStop(state, stop) {
  if (stop.members.length === 0) return null;
  const rememberedId = state.rememberedByStop.get(stop.id) ?? null;
  if (rememberedId !== null) {
    const exact = findMember(stop, rememberedId);
    if (exact !== null) return exact;
    return pickSurvivor(stop.members, rememberedId, state.lastOrderByStop.get(stop.id));
  }
  return stop.members[0] ?? null;
}
function withSnapshotOrders(state, path) {
  let changed = false;
  const nextOrders = new Map(state.lastOrderByStop);
  for (const stop of path.stops) {
    const ids = stop.members.map((m) => m.id);
    const prev = nextOrders.get(stop.id);
    if (prev === void 0 || prev.length !== ids.length || prev.some((v, idx) => v !== ids[idx])) {
      nextOrders.set(stop.id, ids);
      changed = true;
    }
  }
  return changed ? { ...state, lastOrderByStop: nextOrders } : state;
}
function focusOn(state, stop, member, path, options) {
  const nextRemembered = new Map(state.rememberedByStop);
  nextRemembered.set(stop.id, member.id);
  const nextOrders = new Map(state.lastOrderByStop);
  nextOrders.set(
    stop.id,
    stop.members.map((m) => m.id)
  );
  const moved = state.activeStopId !== stop.id || state.activeMemberId !== member.id;
  const nextState = withSnapshotOrders(
    {
      ...state,
      visible: options.visible,
      activeStopId: stop.id,
      activeMemberId: member.id,
      rememberedByStop: nextRemembered,
      lastOrderByStop: nextOrders,
      hintDismissedFor: moved ? null : state.hintDismissedFor
    },
    path
  );
  const effect = options.reveal === true && member.scrollIndex !== void 0 ? { kind: "reveal", stopId: stop.id, scrollIndex: member.scrollIndex } : { kind: "none" };
  return { state: nextState, effect };
}
function moveGrid(members, currentIdx, direction) {
  const current = members[currentIdx];
  if (!current?.grid) return currentIdx;
  const { col, row } = current.grid;
  let bestIdx = -1;
  let bestPrimary = Number.POSITIVE_INFINITY;
  let bestSecondary = Number.POSITIVE_INFINITY;
  for (let i = 0; i < members.length; i += 1) {
    if (i === currentIdx) continue;
    const candidate = members[i]?.grid;
    if (!candidate) continue;
    let primary;
    let secondary;
    if (direction === "up") {
      if (candidate.row >= row) continue;
      primary = row - candidate.row;
      secondary = Math.abs(candidate.col - col);
    } else if (direction === "down") {
      if (candidate.row <= row) continue;
      primary = candidate.row - row;
      secondary = Math.abs(candidate.col - col);
    } else if (direction === "left") {
      if (candidate.col >= col) continue;
      primary = col - candidate.col;
      secondary = Math.abs(candidate.row - row);
    } else {
      if (candidate.col <= col) continue;
      primary = candidate.col - col;
      secondary = Math.abs(candidate.row - row);
    }
    if (primary < bestPrimary || primary === bestPrimary && secondary < bestSecondary) {
      bestPrimary = primary;
      bestSecondary = secondary;
      bestIdx = i;
    }
  }
  return bestIdx >= 0 ? bestIdx : currentIdx;
}
function enterKeyboardState(rawState, defaultTab, path, nonEmptyStops) {
  if (nonEmptyStops.length === 0) return { state: rawState, effect: { kind: "none" } };
  const active = resolveActiveFocusMember(rawState, path);
  if (active !== null) {
    return focusOn(rawState, active.stop, active.member, path, {
      visible: true,
      reveal: true
    });
  }
  if (defaultTab !== void 0) {
    const tabsStop = findStop(path, "shell:tabs");
    const tabMember = tabsStop ? findMember(tabsStop, `nav-${defaultTab}`) : null;
    if (tabsStop !== null && tabMember !== null) {
      return focusOn(rawState, tabsStop, tabMember, path, { visible: true });
    }
  }
  const firstStop = nonEmptyStops[0];
  const firstMember = firstStop ? resolveMemberForStop(rawState, firstStop) : null;
  if (firstStop && firstMember) {
    return focusOn(rawState, firstStop, firstMember, path, { visible: true, reveal: true });
  }
  return { state: rawState, effect: { kind: "none" } };
}

// src/mods/simian-space/model/live/equal.ts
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
  return a.address === b.address && a.pane === b.pane && a.space === b.space && a.tab === b.tab && a.status === b.status && a.sinceMs === b.sinceMs && a.app === b.app && a.programName === b.programName && a.title === b.title && a.paneName === b.paneName && a.pinned === b.pinned && a.focused === b.focused;
}
function samePane(a, b) {
  if (a === b) return true;
  return a.pane === b.pane && a.terminal === b.terminal && a.tab === b.tab && a.title === b.title && a.name === b.name && a.cwd === b.cwd && a.branch === b.branch && a.focused === b.focused;
}
function sameTerminal(a, b) {
  if (a === b) return true;
  return a.address === b.address && a.state === b.state && a.name === b.name && a.template === b.template && a.title === b.title && a.parent === b.parent && a.cwd === b.cwd && a.foregroundCwd === b.foregroundCwd && a.status === b.status && a.app === b.app && a.statusMessage === b.statusMessage && a.blockedKind === b.blockedKind && a.statusMs === b.statusMs && a.programName === b.programName && a.spaceLabel === b.spaceLabel && sameStringArray(a.argv, b.argv) && sameStringArray(a.foregroundArgv, b.foregroundArgv);
}
function sameLiveInput(a, b) {
  if (a === b) return true;
  return sameArray(a.machines, b.machines, sameMachine) && sameArray(a.spaces, b.spaces, sameSpace) && sameArray(a.agents, b.agents, sameAgent) && sameArray(a.panes, b.panes, samePane) && sameArray(a.terminals, b.terminals, sameTerminal);
}

// src/mods/simian-space/model/live/snapshot.ts
function buildLiveSnapshot(input, nowMs) {
  const indexes = indexLiveInputs(input);
  const { bodyMap, statuslessLiveTerminals } = buildBodyDrafts(input, indexes);
  linkParentsAndProcesses(bodyMap, statuslessLiveTerminals, indexes.paneByTerminal);
  const { allBodies, bodyById, unassignedMachines } = resolveSpacesAndPlacement(
    bodyMap,
    statuslessLiveTerminals,
    indexes.spaceById
  );
  const { orderedMachineKeys, connectionByMachineId } = resolveMachinesAndConnections(
    input,
    indexes.spaceById,
    bodyMap,
    indexes.machineByKey
  );
  const { systemCounts, machineCounts } = aggregateCounts(allBodies, connectionByMachineId);
  const systems = buildLiveSystems(
    indexes.spaceById,
    orderedMachineKeys,
    unassignedMachines,
    systemCounts
  );
  const machines2 = buildLiveMachines(
    orderedMachineKeys,
    connectionByMachineId,
    systems,
    machineCounts
  );
  return {
    mode: "live",
    capturedAtMs: nowMs,
    machines: machines2,
    systems,
    bodies: allBodies,
    exchanges: [],
    workstations: [],
    attentionQueue: buildLiveAttentionQueue(allBodies, bodyById),
    factories: [],
    events: buildLiveEvents(allBodies)
  };
}
function indexLiveInputs(input) {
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
  return { paneByTerminal, agentByAddress, spaceById, machineByKey };
}
function buildBodyDrafts(input, indexes) {
  const seenTerminalAddresses = /* @__PURE__ */ new Set();
  const bodyMap = /* @__PURE__ */ new Map();
  const statuslessLiveTerminals = [];
  for (const term of input.terminals) {
    if (seenTerminalAddresses.has(term.address)) continue;
    seenTerminalAddresses.add(term.address);
    if (term.state === "finished") continue;
    const agent = indexes.agentByAddress.get(term.address);
    const pane = indexes.paneByTerminal.get(term.address);
    if (isLiveTerminalState(term.state)) {
      if (term.status === null) {
        statuslessLiveTerminals.push(term);
        continue;
      }
      bodyMap.set(term.address, createDraftFromTerminal(term, agent, pane));
      continue;
    }
    if (agent === void 0) continue;
    bodyMap.set(
      term.address,
      term.status !== null ? createDraftFromTerminal(term, agent, pane) : createDraftFromAgentFallback(agent, pane)
    );
  }
  for (const agent of input.agents) {
    if (seenTerminalAddresses.has(agent.address) || bodyMap.has(agent.address)) continue;
    const pane = indexes.paneByTerminal.get(agent.address);
    bodyMap.set(agent.address, createDraftFromAgentFallback(agent, pane));
  }
  return { bodyMap, statuslessLiveTerminals };
}
function linkParentsAndProcesses(bodyMap, statuslessLiveTerminals, paneByTerminal) {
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
}
function resolveSpacesAndPlacement(bodyMap, statuslessLiveTerminals, spaceById) {
  const statuslessByAddress = /* @__PURE__ */ new Map();
  for (const term of statuslessLiveTerminals) {
    statuslessByAddress.set(term.address, term);
  }
  const directSpaceByAddress = /* @__PURE__ */ new Map();
  const spaceParentByAddress = /* @__PURE__ */ new Map();
  for (const draft of bodyMap.values()) {
    directSpaceByAddress.set(
      draft.body.address,
      resolveDirectSpaceFields(draft.machineKey, draft.agentSpace, draft.spaceLabel, spaceById)
    );
    spaceParentByAddress.set(
      draft.body.address,
      draft.parentAddress ?? resolveParentAddress(draft.body.address, draft.rawParent, statuslessByAddress)
    );
  }
  for (const term of statuslessLiveTerminals) {
    directSpaceByAddress.set(
      term.address,
      resolveDirectSpaceFields(
        machineKeyFromAddress(term.address),
        null,
        term.spaceLabel,
        spaceById
      )
    );
    spaceParentByAddress.set(
      term.address,
      resolveParentAddress(term.address, term.parent, bodyMap) ?? resolveParentAddress(term.address, term.parent, statuslessByAddress)
    );
  }
  const allBodies = Array.from(bodyMap.values(), (d) => d.body);
  const bodyById = new Map(allBodies.map((b) => [b.id, b]));
  const rootPlanetByBodyId = mapRootPlanets(allBodies, bodyById);
  const unassignedMachines = /* @__PURE__ */ new Set();
  for (const draft of bodyMap.values()) {
    if (rootPlanetByBodyId.get(draft.body.id) !== draft.body) continue;
    const resolvedSpace = resolveInheritedSpace(
      draft.body.address,
      spaceParentByAddress,
      directSpaceByAddress
    );
    if (resolvedSpace !== null) {
      draft.body.systemId = spaceSystemIdOf(resolvedSpace.id);
      draft.body.systemName = resolvedSpace.name;
    } else {
      draft.body.systemId = unassignedSystemIdOf(draft.body.machineId);
      draft.body.systemName = "Unassigned";
      unassignedMachines.add(draft.machineKey);
    }
    draft.body.ownSpaceName = null;
  }
  for (const draft of bodyMap.values()) {
    const rootPlanet = rootPlanetByBodyId.get(draft.body.id) ?? draft.body;
    if (rootPlanet === draft.body) continue;
    draft.body.systemId = rootPlanet.systemId;
    draft.body.systemName = rootPlanet.systemName;
    const ownDirectSpace = directSpaceByAddress.get(draft.body.address) ?? null;
    draft.body.ownSpaceName = ownDirectSpace !== null && spaceSystemIdOf(ownDirectSpace.id) !== rootPlanet.systemId ? ownDirectSpace.name : null;
  }
  const systemMachineIdBySystemId = /* @__PURE__ */ new Map();
  for (const space of spaceById.values()) {
    systemMachineIdBySystemId.set(spaceSystemIdOf(space.id), machineIdOf(space.machine));
  }
  for (const machineKey of unassignedMachines) {
    const mid = machineIdOf(machineKey);
    systemMachineIdBySystemId.set(unassignedSystemIdOf(mid), mid);
  }
  for (const body of allBodies) {
    const rootPlanet = rootPlanetByBodyId.get(body.id) ?? body;
    body.placedMachineId = resolvePlacedMachineId(
      body.systemId,
      rootPlanet.machineId,
      systemMachineIdBySystemId
    );
  }
  return { allBodies, bodyById, unassignedMachines };
}
function mapRootPlanets(allBodies, bodyById) {
  const rootPlanetByBodyId = /* @__PURE__ */ new Map();
  for (const body of allBodies) {
    let current = body;
    const visited = /* @__PURE__ */ new Set([body.id]);
    while (current.role === "moon" && current.parentId !== null) {
      if (visited.has(current.parentId)) break;
      visited.add(current.parentId);
      const parent = bodyById.get(current.parentId);
      if (parent === void 0) break;
      current = parent;
    }
    rootPlanetByBodyId.set(body.id, current);
    body.rootPlanetId = current.id;
  }
  return rootPlanetByBodyId;
}
function resolveMachinesAndConnections(input, spaceById, bodyMap, machineByKey) {
  const discoveredMachineKeys = /* @__PURE__ */ new Set();
  for (const m of input.machines) discoveredMachineKeys.add(m.name);
  for (const s of spaceById.values()) discoveredMachineKeys.add(s.machine);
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
  const connectionByMachineId = /* @__PURE__ */ new Map();
  for (const machineKey of orderedMachineKeys) {
    connectionByMachineId.set(
      machineIdOf(machineKey),
      connectionStateOf(machineByKey.get(machineKey))
    );
  }
  return { orderedMachineKeys, connectionByMachineId };
}
function aggregateCounts(allBodies, connectionByMachineId) {
  const systemCounts = /* @__PURE__ */ new Map();
  const machineCounts = /* @__PURE__ */ new Map();
  const ensureSystemCounts = (systemId) => {
    let sc = systemCounts.get(systemId);
    if (sc === void 0) {
      sc = {
        planetIds: [],
        moonCount: 0,
        liveWorkingCount: 0,
        lastKnownWorkingCount: 0,
        attentionCount: 0,
        unavailableAttentionCount: 0
      };
      systemCounts.set(systemId, sc);
    }
    return sc;
  };
  const ensureMachineCounts = (machineId) => {
    let mc = machineCounts.get(machineId);
    if (mc === void 0) {
      mc = { liveWorkingCount: 0, lastKnownWorkingCount: 0, attentionCount: 0, totalAgents: 0 };
      machineCounts.set(machineId, mc);
    }
    return mc;
  };
  for (const b of allBodies) {
    const sc = ensureSystemCounts(b.systemId);
    if (b.role === "planet") {
      sc.planetIds.push(b.id);
    } else {
      sc.moonCount += 1;
    }
    const hostUnavailable = connectionByMachineId.get(b.machineId) === "unavailable";
    if (b.status === "working") {
      if (hostUnavailable) sc.lastKnownWorkingCount += 1;
      else sc.liveWorkingCount += 1;
    }
    const ownMachine = ensureMachineCounts(b.machineId);
    ownMachine.totalAgents += 1;
    if (b.status === "working") {
      if (hostUnavailable) ownMachine.lastKnownWorkingCount += 1;
      else ownMachine.liveWorkingCount += 1;
    }
    if (b.status === "blocked") {
      sc.attentionCount += 1;
      if (hostUnavailable) {
        sc.unavailableAttentionCount += 1;
      }
      ensureMachineCounts(b.placedMachineId).attentionCount += 1;
    }
  }
  return { systemCounts, machineCounts };
}
function makeSystem(base, counts) {
  return {
    ...base,
    planetIds: counts?.planetIds ?? [],
    moonCount: counts?.moonCount ?? 0,
    liveWorkingCount: counts?.liveWorkingCount ?? 0,
    lastKnownWorkingCount: counts?.lastKnownWorkingCount ?? 0,
    attentionCount: counts?.attentionCount ?? 0,
    unavailableAttentionCount: counts?.unavailableAttentionCount ?? 0
  };
}
function buildLiveSystems(spaceById, orderedMachineKeys, unassignedMachines, systemCounts) {
  const systems = [];
  for (const space of spaceById.values()) {
    const sysId = spaceSystemIdOf(space.id);
    const machineId = machineIdOf(space.machine);
    const folder = space.folder !== null && space.folder.length > 0 ? space.folder : null;
    systems.push(
      makeSystem(
        {
          id: sysId,
          machineId,
          machineName: machineLabelOf(space.machine),
          name: space.name,
          named: space.named,
          unassigned: false,
          folder,
          branch: space.branch,
          active: space.active
        },
        systemCounts.get(sysId)
      )
    );
  }
  for (const machineKey of orderedMachineKeys) {
    if (!unassignedMachines.has(machineKey)) continue;
    const machineId = machineIdOf(machineKey);
    const sysId = unassignedSystemIdOf(machineId);
    systems.push(
      makeSystem(
        {
          id: sysId,
          machineId,
          machineName: machineLabelOf(machineKey),
          name: "Unassigned",
          named: false,
          unassigned: true,
          folder: null,
          branch: null,
          active: false
        },
        systemCounts.get(sysId)
      )
    );
  }
  return systems;
}
function buildLiveMachines(orderedMachineKeys, connectionByMachineId, systems, machineCounts) {
  const systemIdsByMachine = /* @__PURE__ */ new Map();
  for (const sys of systems) {
    const list = systemIdsByMachine.get(sys.machineId);
    if (list !== void 0) {
      list.push(sys.id);
    } else {
      systemIdsByMachine.set(sys.machineId, [sys.id]);
    }
  }
  return orderedMachineKeys.map((machineKey) => {
    const machineId = machineIdOf(machineKey);
    const connection = connectionByMachineId.get(machineId) ?? "unknown";
    const counts = machineCounts.get(machineId);
    return {
      id: machineId,
      machineKey,
      displayName: machineLabelOf(machineKey),
      connection,
      lastSeenMs: null,
      systemIds: systemIdsByMachine.get(machineId) ?? [],
      liveWorkingCount: counts?.liveWorkingCount ?? 0,
      lastKnownWorkingCount: counts?.lastKnownWorkingCount ?? 0,
      attentionCount: counts?.attentionCount ?? 0,
      totalAgents: counts?.totalAgents ?? 0,
      gpuUtilization: null
    };
  });
}
function buildLiveAttentionQueue(allBodies, bodyById) {
  return allBodies.filter((b) => b.status === "blocked").sort((a, b) => {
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
      placedMachineId: b.placedMachineId,
      systemId: b.systemId,
      systemName: b.systemName,
      waitingSinceMs: b.sinceMs,
      blockedKind: b.blockedKind,
      requestSummary: b.blockedRequest,
      lastExchange: null
    };
  });
}
function buildLiveEvents(allBodies) {
  return [...allBodies].sort((a, b) => {
    if (a.sinceMs === null && b.sinceMs === null) return a.address.localeCompare(b.address);
    if (a.sinceMs === null) return 1;
    if (b.sinceMs === null) return -1;
    if (b.sinceMs !== a.sinceMs) return b.sinceMs - a.sinceMs;
    return a.address.localeCompare(b.address);
  }).map((b) => ({
    id: `live-ev-${b.id}`,
    atMs: b.sinceMs,
    kind: b.status === "blocked" ? "attention" : b.status === "done" ? "completion" : "transition",
    title: b.label,
    detail: null,
    bodyId: b.id,
    cardNumber: null,
    systemId: b.systemId
  }));
}

// src/mods/simian-space/model/mode.ts
var LIVE_SCAN_IDS = /* @__PURE__ */ new Set(["activity", "attention"]);
var DEMO_SCAN_IDS = /* @__PURE__ */ new Set([
  "activity",
  "attention",
  "communication",
  "consumption",
  "context",
  "ownership"
]);
var AGENT_STATUS_LABELS = {
  working: "Working",
  idle: "Idle",
  done: "Finished",
  blocked: "Needs you",
  error: "Error",
  unknown: "Unknown"
};
var EVENT_KIND_LABELS = {
  attention: "NEEDS YOU",
  completion: "COMPLETION",
  exchange: "EXCHANGE",
  transition: "TRANSITION",
  gap: "GAP"
};
function agentStatusLabel(status) {
  return status !== null ? AGENT_STATUS_LABELS[status] : "Unknown";
}
function eventBadgePresentation(ev, bodyStatus, presentation) {
  if (presentation.entryDisplay === "status") {
    return {
      label: agentStatusLabel(bodyStatus),
      tone: bodyStatus ?? "unknown"
    };
  }
  return {
    label: EVENT_KIND_LABELS[ev.kind],
    tone: ev.kind
  };
}
function matchesEventFilter(ev, bodyStatus, filter, presentation) {
  if (filter === "all" || !presentation.filters.some((f) => f.id === filter)) {
    return true;
  }
  if (presentation.entryDisplay === "status") {
    return bodyStatus === filter;
  }
  return ev.kind === filter;
}
function formatEventsCountLabel(shown, total, isFiltered, presentation) {
  return isFiltered ? `${shown} of ${total} shown` : `${total} ${presentation.countUnit}`;
}
var LIVE_EVENTS_PRESENTATION = {
  entryDisplay: "status",
  heading: "Latest reported states",
  countUnit: "reported",
  timePrefix: "State since",
  inspectorKindLabel: "State",
  inspectorTimeLabel: "State since",
  inspectorSubtitleKind: "Reported state",
  filters: [
    { id: "all", label: "All" },
    { id: "blocked", label: "Needs you" },
    { id: "working", label: "Working" },
    { id: "done", label: "Finished" },
    { id: "idle", label: "Idle" },
    { id: "error", label: "Error" }
  ],
  uncollectedNote: "One latest reported state per live agent. Exchanges and Gaps are not collected in live mode.",
  emptyListText: "No reported states matching this filter.",
  footerEmptyText: "Live observation · no reported states yet"
};
var DEMO_EVENTS_PRESENTATION = {
  entryDisplay: "event-type",
  heading: "Demo timeline",
  countUnit: "demo events",
  timePrefix: "Event time",
  inspectorKindLabel: "Type",
  inspectorTimeLabel: "Event time",
  inspectorSubtitleKind: "Demo event",
  filters: [
    { id: "all", label: "All" },
    { id: "attention", label: "Needs you" },
    { id: "completion", label: "Completions" },
    { id: "exchange", label: "Exchanges (demo)" },
    { id: "transition", label: "Transitions" },
    { id: "gap", label: "Gaps (demo)" }
  ],
  uncollectedNote: "Synthetic demo timeline includes sample Exchanges and Gaps.",
  emptyListText: "No demo events matching this filter.",
  footerEmptyText: "Demo timeline · no events"
};
var LIVE_EVENTS_PRESENTATION_WITH_UNKNOWN = {
  ...LIVE_EVENTS_PRESENTATION,
  filters: [...LIVE_EVENTS_PRESENTATION.filters, { id: "unknown", label: "Unknown" }]
};
function eventsModePresentation(mode, opts) {
  if (mode === "demo") return DEMO_EVENTS_PRESENTATION;
  return opts?.hasUnknownStatus === true ? LIVE_EVENTS_PRESENTATION_WITH_UNKNOWN : LIVE_EVENTS_PRESENTATION;
}
var LIVE_SHELL_PRESENTATION = {
  modeBadgeLabel: "LIVE",
  modeToggleActive: false,
  returnFromEventLabel: "Back to live",
  allowedScanIds: LIVE_SCAN_IDS,
  cycleScansOnNarrow: false,
  preferDirectoriesWhenEmpty: true,
  footerEmptyText: LIVE_EVENTS_PRESENTATION.footerEmptyText,
  footerTimePrefix: LIVE_EVENTS_PRESENTATION.timePrefix
};
var DEMO_SHELL_PRESENTATION = {
  modeBadgeLabel: "DEMO",
  modeToggleActive: true,
  returnFromEventLabel: "Back to demo",
  allowedScanIds: DEMO_SCAN_IDS,
  cycleScansOnNarrow: true,
  preferDirectoriesWhenEmpty: false,
  footerEmptyText: DEMO_EVENTS_PRESENTATION.footerEmptyText,
  footerTimePrefix: DEMO_EVENTS_PRESENTATION.timePrefix
};
function shellModePresentation(mode) {
  return mode === "demo" ? DEMO_SHELL_PRESENTATION : LIVE_SHELL_PRESENTATION;
}

// src/mods/simian-space/model/nav/click.ts
var SAME_POSITION_CLICK_RADIUS_PX = 8;
function resolveRepeatClick(prev, kind, clickedId, clickCount, nowMs, windowMs, position = null) {
  const withinWindow = prev !== null && prev.kind === kind && nowMs - prev.atMs >= 0 && nowMs - prev.atMs <= windowMs;
  if (clickCount >= 2) {
    return {
      targetId: withinWindow ? prev.id : clickedId,
      shouldZoom: true,
      nextState: null
    };
  }
  if (withinWindow && prev.id === clickedId) {
    return {
      targetId: prev.id,
      shouldZoom: true,
      nextState: null
    };
  }
  return {
    targetId: clickedId,
    shouldZoom: false,
    nextState: { kind, id: clickedId, atMs: nowMs, position }
  };
}
function matchSamePositionDoubleClick(prev, position, nowMs, windowMs, radiusPx = SAME_POSITION_CLICK_RADIUS_PX) {
  if (prev === null || prev.position === null) {
    return null;
  }
  const elapsed = nowMs - prev.atMs;
  if (elapsed < 0 || elapsed > windowMs) {
    return null;
  }
  const dx = position.x - prev.position.x;
  const dy = position.y - prev.position.y;
  if (dx * dx + dy * dy > radiusPx * radiusPx) {
    return null;
  }
  return { kind: prev.kind, targetId: prev.id };
}

// src/mods/simian-space/model/factory/layout.ts
var STATION_QUEUE_TARGET_H = 160;
var STATION_QUEUE_ONE_ROW_H = 48;
var STATION_QUEUE_DETAIL_ROW_H = 66;
var STATION_QUEUE_TWO_DETAIL_ROWS_H = STATION_QUEUE_DETAIL_ROW_H * 2;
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
var STATION_SUMMARY_PAD_Y = 8;
var STATION_SUMMARY_BLOCK_GAP = 6;
var STATION_METRICS_ROW_H = 45;
var STATION_UNAVAILABLE_LINE_H = 19;
var STATION_UNAVAILABLE_GAP_H = 4;
var STATION_PRESENCE_NOTE_PAD_Y = 8;
var STATION_PRESENCE_NOTE_TITLE_H = 18;
var STATION_PRESENCE_NOTE_GAP_H = 3;
var STATION_PRESENCE_NOTE_BODY_LINES = 3;
var STATION_PRESENCE_NOTE_BODY_LINE_H = 19;
var STATION_PRESENCE_NOTE_BODY_H = STATION_PRESENCE_NOTE_BODY_LINES * STATION_PRESENCE_NOTE_BODY_LINE_H;
var STATION_PRESENCE_NOTE_H = STATION_PRESENCE_NOTE_PAD_Y * 2 + STATION_PRESENCE_NOTE_TITLE_H + STATION_PRESENCE_NOTE_GAP_H + STATION_PRESENCE_NOTE_BODY_H;
var STATION_EXITS_HEADER_H = 22;
var STATION_EXITS_HEADER_GAP_H = 4;
var STATION_EXIT_ROW_H = 22;
var STATION_EXIT_ROW_GAP_H = 2;
var STATION_EXIT_ROW_STRIDE_H = STATION_EXIT_ROW_H + STATION_EXIT_ROW_GAP_H;
function computeStationSummaryLayout(input) {
  const cap = Math.max(0, Math.floor(input.summaryCap));
  const exits = Math.max(0, Math.floor(input.exitCount));
  const hasTopContent = input.hasPresenceNote || input.hasMetricCells || input.hasUnavailableLine;
  if (cap === 0 || !(hasTopContent || exits > 0)) {
    return { mode: "none", visibleExitRows: 0, naturalHeight: 0 };
  }
  let topBlocks = 0;
  let topHeight = 0;
  if (input.hasPresenceNote) {
    topHeight += STATION_PRESENCE_NOTE_H;
    topBlocks += 1;
  }
  if (input.hasMetricCells) {
    topHeight += STATION_METRICS_ROW_H;
    topBlocks += 1;
    if (input.hasUnavailableLine) {
      topHeight += STATION_UNAVAILABLE_GAP_H + STATION_UNAVAILABLE_LINE_H;
    }
  } else if (input.hasUnavailableLine) {
    topHeight += STATION_UNAVAILABLE_LINE_H;
    topBlocks += 1;
  }
  if (topBlocks > 1) {
    topHeight += (topBlocks - 1) * STATION_SUMMARY_BLOCK_GAP;
  }
  const dividerOverhead = exits > 0 && hasTopContent ? STATION_SUMMARY_DIVIDER_H + STATION_SUMMARY_BLOCK_GAP * 2 : 0;
  const exitsHeaderOverhead = exits > 0 ? STATION_EXITS_HEADER_H + STATION_EXITS_HEADER_GAP_H : 0;
  const nonExitOverhead = STATION_SUMMARY_PAD_Y * 2 + topHeight + dividerOverhead + exitsHeaderOverhead;
  const exitsNeeded = exits > 0 ? exits * STATION_EXIT_ROW_STRIDE_H - STATION_EXIT_ROW_GAP_H : 0;
  const naturalHeight = nonExitOverhead + exitsNeeded;
  if (naturalHeight <= cap) {
    return { mode: "fit", visibleExitRows: exits, naturalHeight };
  }
  const exitsRoom = cap - nonExitOverhead;
  if (exits > 0 && exitsRoom >= STATION_EXIT_ROW_H) {
    const fullRows = Math.floor((exitsRoom + STATION_EXIT_ROW_GAP_H) / STATION_EXIT_ROW_STRIDE_H);
    return { mode: "paged-exits", visibleExitRows: fullRows, naturalHeight };
  }
  return {
    mode: "scroll-all",
    visibleExitRows: exits > 0 ? 1 : 0,
    naturalHeight
  };
}
function computeStationExitWindow(requestedStart, visibleCount, total) {
  const safeTotal = Math.max(0, Math.floor(total));
  if (safeTotal === 0) {
    return {
      start: 0,
      end: 0,
      count: 0,
      total: 0,
      paged: false,
      rangeText: null,
      canPrev: false,
      canNext: false
    };
  }
  const safeVisible = Math.min(safeTotal, Math.max(1, Math.floor(visibleCount)));
  const maxStart = Math.max(0, safeTotal - safeVisible);
  const start = Math.min(maxStart, Math.max(0, Math.floor(requestedStart)));
  const end = start + safeVisible;
  const paged = safeTotal > safeVisible;
  return {
    start,
    end,
    count: safeVisible,
    total: safeTotal,
    paged,
    rangeText: paged ? `${start + 1} to ${end} of ${safeTotal}` : null,
    canPrev: paged && start > 0,
    canNext: paged && end < safeTotal
  };
}
function stepStationExitStart(currentStart, direction, kind, visibleCount, total) {
  const safeTotal = Math.max(0, Math.floor(total));
  if (safeTotal === 0) return 0;
  const safeVisible = Math.min(safeTotal, Math.max(1, Math.floor(visibleCount)));
  const maxStart = Math.max(0, safeTotal - safeVisible);
  const clampedCurrent = Math.min(maxStart, Math.max(0, Math.floor(currentStart)));
  const stride = kind === "page" ? safeVisible : 1;
  return Math.min(maxStart, Math.max(0, clampedCurrent + direction * stride));
}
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
function resolveStationInspectorLayout(input) {
  const baseQueue = computeStationQueueHeight({
    canvasHeight: input.canvasHeight,
    hasStation: input.hasStation,
    hasPresenceNote: input.hasPresenceNote,
    exitCount: input.exitCount,
    totalContentHeight: input.totalContentHeight
  });
  const baseSummary = computeStationSummaryLayout({
    summaryCap: baseQueue.summaryCap,
    hasPresenceNote: input.hasPresenceNote,
    hasMetricCells: input.hasMetricCells,
    hasUnavailableLine: input.hasUnavailableLine,
    exitCount: input.exitCount
  });
  if ((baseSummary.mode === "scroll-all" || baseSummary.mode === "paged-exits") && input.exitCount < STATION_SUMMARY_MANY_EXITS_THRESHOLD) {
    const room = Math.floor(input.canvasHeight) - baseQueue.fixedHeight;
    const raisedQueueRoom = room - baseSummary.naturalHeight - STATION_SUMMARY_DIVIDER_H;
    if (raisedQueueRoom >= STATION_QUEUE_TWO_DETAIL_ROWS_H) {
      const raisedCap = baseSummary.naturalHeight;
      const listHeight = Math.min(
        raisedQueueRoom,
        Math.max(STATION_QUEUE_SHORT_FLOOR_H, input.totalContentHeight)
      );
      return {
        fixedHeight: baseQueue.fixedHeight,
        summaryCap: raisedCap,
        availableHeight: raisedQueueRoom,
        listHeight,
        summaryLayout: computeStationSummaryLayout({
          summaryCap: raisedCap,
          hasPresenceNote: input.hasPresenceNote,
          hasMetricCells: input.hasMetricCells,
          hasUnavailableLine: input.hasUnavailableLine,
          exitCount: input.exitCount
        })
      };
    }
  }
  return {
    ...baseQueue,
    summaryLayout: baseSummary
  };
}
var BOARD_CONFIG_HEADER_H = 46;
var BOARD_CONFIG_FOOTER_H = 52;
var BOARD_CONFIG_CHROME_EXTRAS_H = 4;
var BOARD_CONFIG_NATURAL_BODY_H = 264;
function estimateConfigNoticeHeight(notice, canvasWidth) {
  if (notice === null) return 0;
  const trimmed = notice.trim();
  if (trimmed.length === 0) return 0;
  const usableWidth = Math.max(180, Math.floor(canvasWidth) - 32);
  const charsPerLine = Math.max(24, Math.floor(usableWidth / 7));
  const lines = Math.max(1, Math.ceil(trimmed.length / charsPerLine));
  return 16 + lines * 18 + 5;
}
function computeBoardConfigLayout(canvasHeight) {
  const safeCanvasH = Math.max(0, Math.floor(canvasHeight));
  const outerPadY = safeCanvasH < 360 ? 10 : 20;
  const maxCardHeight = Math.max(0, safeCanvasH - outerPadY * 2);
  const fixedChrome = BOARD_CONFIG_HEADER_H + BOARD_CONFIG_FOOTER_H + BOARD_CONFIG_CHROME_EXTRAS_H;
  const availableBody = Math.max(0, maxCardHeight - fixedChrome);
  const bodyHeight = Math.min(BOARD_CONFIG_NATURAL_BODY_H, availableBody);
  const cardHeight = Math.min(maxCardHeight, fixedChrome + bodyHeight);
  return {
    outerPadY,
    headerHeight: BOARD_CONFIG_HEADER_H,
    bodyHeight,
    footerHeight: BOARD_CONFIG_FOOTER_H,
    cardHeight
  };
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
  const familyChildIds = family !== null ? family.childIssueIdSet : null;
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

// src/mods/simian-space/model/nav/reduce.ts
function navigate(state, action, snapshot, index) {
  const next = reduceNav(state, action, snapshot, index);
  if (next === state) return next;
  const subjectChanged = selectionSubjectKey(next.selection) !== selectionSubjectKey(state.selection);
  if (!subjectChanged) return next;
  if (action.type === "back") {
    return next.stationExitStart !== 0 ? { ...next, stationExitStart: 0 } : next;
  }
  if (next.inspectorScrollIndex !== null || next.stationExitStart !== 0) {
    return { ...next, inspectorScrollIndex: null, stationExitStart: 0 };
  }
  return next;
}
function reduceNav(state, action, snapshot, index) {
  switch (action.type) {
    case "switch-tab":
    case "select-scan":
    case "crumb-universe":
    case "crumb-machine":
    case "crumb-system":
    case "zoom-machine":
    case "zoom-system":
      return reduceCameraAction(state, action, index);
    case "zoom-body":
      return reduceZoomBody(state, action, snapshot, index);
    case "step-peer":
      return reduceStepPeer(state, action, index);
    case "back":
      return reduceBack(state, snapshot);
    case "select-machine":
    case "select-system":
    case "select-body":
    case "select-exchange":
    case "select-workstation":
    case "open-needs-you":
    case "open-factory-decisions":
    case "toggle-expanded-list":
    case "close-inspector":
      return reduceSelectionAction(state, action, snapshot, index);
    case "select-factory":
    case "select-station":
    case "follow-station-exit":
    case "back-to-station":
    case "select-unclassified":
    case "select-card":
    case "jump-to-card":
      return reduceFactorySelectionAction(state, action, index);
    case "toggle-phase":
    case "focus-phase":
    case "select-factory-branch":
    case "set-lane-filter":
    case "toggle-family":
    case "clear-family":
    case "step-station-exits":
      return reduceFactoryControlAction(state, action, index);
    case "select-event":
    case "toggle-replay-event":
    case "return-to-live":
    case "filter-event-kind":
    case "toggle-demo":
    case "toggle-reduced-motion":
      return reduceReplayAndModeAction(state, action);
  }
}
function reduceCameraAction(state, action, index) {
  switch (action.type) {
    case "switch-tab": {
      if (state.camera.tab === action.tab) return state;
      return {
        ...state,
        camera: defaultCameraForTab(action.tab),
        selection: { kind: "none" },
        inspectorScrollIndex: null,
        focusedPhaseId: null,
        expandedLists: [],
        history: pushHistory(state)
      };
    }
    case "select-scan":
      return state.scan === action.scan ? state : { ...state, scan: action.scan };
    case "crumb-universe":
      return {
        ...state,
        camera: { tab: "universe", scale: "all" },
        selection: { kind: "none" },
        expandedLists: [],
        history: pushHistory(state)
      };
    case "crumb-machine":
    case "zoom-machine":
      return {
        ...state,
        camera: { tab: "universe", scale: "galaxy", machineId: action.machineId },
        selection: { kind: "none" },
        expandedLists: [],
        history: pushHistory(state)
      };
    case "crumb-system":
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
  }
}
function reduceZoomBody(state, action, snapshot, index) {
  const body = index.bodyById.get(action.bodyId);
  const systemId = body?.systemId ?? currentSystemId(state.camera);
  const machineId = body?.placedMachineId ?? (systemId !== null ? index.systemById.get(systemId)?.machineId : void 0) ?? currentMachineId(state.camera);
  const attentionExpanded = state.expandedLists.includes("attention");
  const attentionVisibleCount = attentionExpanded ? snapshot.attentionQueue.length : Math.min(snapshot.attentionQueue.length, MAX_ATTENTION_ITEMS);
  const attentionAnchor = state.selection.kind === "attention" ? action.attentionScrollAnchor ?? captureAttentionScrollAnchor(
    snapshot.attentionQueue.map((item) => item.address),
    snapshot.attentionQueue.find((item) => item.bodyId === action.bodyId)?.address ?? null,
    null,
    attentionVisibleCount,
    attentionExpanded
  ) : null;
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
    history: pushHistory(state, void 0, void 0, attentionAnchor)
  };
}
function reduceStepPeer(state, action, index) {
  if (state.camera.tab !== "universe" || state.camera.scale !== "planet") return state;
  const current = index.bodyById.get(state.camera.bodyId);
  if (current === void 0) return state;
  const peers = current.role === "planet" ? index.peersBySystem.get(current.systemId) ?? [] : current.parentId !== null ? index.moonsByParent.get(current.parentId) ?? [] : [];
  if (peers.length <= 1) return state;
  const idx = peers.findIndex((peer) => peer.id === current.id);
  if (idx < 0) return state;
  const next = peers[(idx + action.delta + peers.length) % peers.length];
  if (next === void 0) return state;
  return {
    ...state,
    camera: {
      tab: "universe",
      scale: "planet",
      machineId: next.placedMachineId,
      systemId: next.systemId,
      bodyId: next.id
    },
    selection: { kind: "body", bodyId: next.id }
  };
}
function reduceBack(state, snapshot) {
  if (isListInspectorOpen(state)) {
    const expandedLists2 = state.expandedLists.filter((key) => !isInspectorExpandedKey(key));
    const clearingEventInspection = state.selection.kind === "event" && state.replayEventId !== null;
    return {
      ...state,
      selection: { kind: "none" },
      inspectorScrollIndex: null,
      replayEventId: clearingEventInspection ? null : state.replayEventId,
      expandedLists: expandedLists2
    };
  }
  const prev = state.history[state.history.length - 1];
  if (prev === void 0) return state;
  let inspectorScrollIndex = prev.inspectorScrollIndex;
  let expandedLists = [];
  if (prev.selection.kind === "attention" && prev.attentionScrollAnchor !== null) {
    const restore = resolveAttentionScrollRestore(
      prev.attentionScrollAnchor,
      snapshot.attentionQueue.map((item) => item.address)
    );
    inspectorScrollIndex = restore !== null ? restore.childIndex : 0;
    if (restore?.expandAttention) {
      expandedLists = ["attention"];
    }
  }
  return {
    ...state,
    camera: prev.camera,
    scan: prev.scan,
    selection: prev.selection,
    familyKey: prev.familyKey,
    laneFilter: prev.laneFilter,
    laneScrollAnchorId: prev.laneScrollAnchorId,
    inspectorScrollIndex,
    narrowFactoryBranch: prev.narrowFactoryBranch,
    focusedPhaseId: prev.focusedPhaseId,
    eventFilter: prev.eventFilter,
    collapsedPhasesByFactory: cloneCollapsedPhases(prev.collapsedPhasesByFactory),
    expandedLists,
    history: state.history.slice(0, -1)
  };
}
function reduceSelectionAction(state, action, snapshot, index) {
  switch (action.type) {
    case "select-machine":
      return { ...state, selection: { kind: "machine", machineId: action.machineId } };
    case "select-system":
      return { ...state, selection: { kind: "system", systemId: action.systemId } };
    case "select-body":
      return { ...state, selection: { kind: "body", bodyId: action.bodyId } };
    case "select-exchange":
      return { ...state, selection: { kind: "exchange", exchangeId: action.exchangeId } };
    case "select-workstation":
      return { ...state, selection: { kind: "workstation", workstationId: action.workstationId } };
    case "open-needs-you": {
      if (state.selection.kind === "attention") {
        return {
          ...state,
          selection: { kind: "none" },
          expandedLists: state.expandedLists.filter((key) => key !== "attention")
        };
      }
      return { ...state, selection: { kind: "attention" } };
    }
    case "open-factory-decisions": {
      const fac = activeFactory(snapshot, index, currentFactoryId(state.camera));
      if (fac === null) return state;
      if (state.camera.tab === "factories" && state.selection.kind === "decisions" && state.selection.factoryId === fac.id) {
        return { ...state, selection: { kind: "none" } };
      }
      return {
        ...state,
        camera: { tab: "factories", factoryId: fac.id },
        narrowFactoryBranch: "decisions",
        focusedPhaseId: null,
        selection: { kind: "decisions", factoryId: fac.id },
        laneScrollAnchorId: null,
        expandedLists: [],
        history: pushHistory(state)
      };
    }
    case "toggle-expanded-list": {
      const expandedLists = state.expandedLists.includes(action.key) ? state.expandedLists.filter((key) => key !== action.key) : [...state.expandedLists, action.key];
      return { ...state, expandedLists };
    }
    case "close-inspector": {
      const expandedLists = state.expandedLists.filter((key) => !isInspectorExpandedKey(key));
      const clearingEventInspection = state.selection.kind === "event" && state.replayEventId !== null;
      if (state.selection.kind === "none" && expandedLists.length === state.expandedLists.length && !clearingEventInspection) {
        return state;
      }
      return {
        ...state,
        selection: { kind: "none" },
        inspectorScrollIndex: null,
        replayEventId: clearingEventInspection ? null : state.replayEventId,
        expandedLists
      };
    }
  }
}
function reduceFactorySelectionAction(state, action, index) {
  switch (action.type) {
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
    case "select-station":
      return reduceStationTarget(state, action.factoryId, action.stationId, index, "select");
    case "follow-station-exit":
      return reduceStationTarget(state, action.factoryId, action.stationId, index, "follow-exit");
    case "back-to-station":
      return reduceStationTarget(
        state,
        action.factoryId,
        action.stationId,
        index,
        "back",
        action.anchorCardId
      );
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
        inspectorScrollIndex: null,
        selection: {
          kind: "card",
          factoryId: action.factoryId,
          cardId: action.cardId,
          fromStationId: action.fromStationId
        },
        history: pushHistory(state, action.cardId, action.sourceScrollIndex ?? null)
      };
    }
    case "jump-to-card": {
      const factory = index.factoryById.get(action.factoryId);
      const factoryIndex = index.factoryIndexById.get(action.factoryId);
      const card = factoryIndex?.cardByKey.get(action.cardKey.trim().toLowerCase());
      if (factory === void 0 || card === void 0) return state;
      return {
        ...state,
        camera: { tab: "factories", factoryId: factory.id },
        inspectorScrollIndex: null,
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
  }
}
function reduceStationTarget(state, factoryId, stationId, index, mode, anchorCardId) {
  const sameStation = state.selection.kind === "station" && state.selection.factoryId === factoryId && state.selection.stationId === stationId;
  if (mode === "follow-exit" && sameStation) return state;
  const camera = state.camera.tab === "factories" ? { tab: "factories", factoryId } : state.camera;
  const targetStation = index.factoryIndexById.get(factoryId)?.stationById.get(stationId);
  const base = {
    ...state,
    camera,
    narrowFactoryBranch: targetStation?.column ?? state.narrowFactoryBranch,
    focusedPhaseId: null,
    selection: { kind: "station", factoryId, stationId }
  };
  if (mode === "follow-exit") {
    return {
      ...base,
      laneFilter: "",
      laneScrollAnchorId: null,
      history: pushHistory(state)
    };
  }
  if (mode === "back") {
    return {
      ...base,
      laneScrollAnchorId: anchorCardId ?? null
    };
  }
  return {
    ...base,
    laneScrollAnchorId: sameStation ? state.laneScrollAnchorId : null
  };
}
function reduceFactoryControlAction(state, action, index) {
  switch (action.type) {
    case "toggle-phase": {
      const existing = readCollapsedPhases(state.collapsedPhasesByFactory, action.factoryId);
      let currentPhases;
      if (existing !== void 0) {
        currentPhases = [...existing];
      } else {
        const factory = index.factoryById.get(action.factoryId);
        currentPhases = factory !== void 0 ? [...defaultCollapsedPhases(factory)] : [];
      }
      const nextPhases = currentPhases.includes(action.phaseId) ? currentPhases.filter((id) => id !== action.phaseId) : [...currentPhases, action.phaseId];
      const nextByFactory = cloneCollapsedPhases(state.collapsedPhasesByFactory);
      Object.defineProperty(nextByFactory, action.factoryId, {
        value: nextPhases,
        enumerable: true,
        writable: true,
        configurable: true
      });
      return { ...state, collapsedPhasesByFactory: nextByFactory };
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
    case "select-factory-branch":
      return state.narrowFactoryBranch === action.branch ? state : { ...state, narrowFactoryBranch: action.branch };
    case "set-lane-filter":
      return state.laneFilter === action.value ? state : { ...state, laneFilter: action.value };
    case "toggle-family": {
      const normalized = action.familyKey.trim().toLowerCase();
      return { ...state, familyKey: state.familyKey === normalized ? null : normalized };
    }
    case "clear-family":
      return state.familyKey === null ? state : { ...state, familyKey: null };
    case "step-station-exits": {
      if (state.selection.kind !== "station") return state;
      const nextStart = stepStationExitStart(
        state.stationExitStart,
        action.direction,
        action.step,
        action.visibleCount,
        action.totalExits
      );
      return nextStart === state.stationExitStart ? state : { ...state, stationExitStart: nextStart };
    }
  }
}
function reduceReplayAndModeAction(state, action) {
  switch (action.type) {
    case "select-event":
      return {
        ...state,
        replayEventId: action.eventId,
        selection: { kind: "event", eventId: action.eventId }
      };
    case "toggle-replay-event": {
      if (state.replayEventId === action.eventId) {
        return {
          ...state,
          replayEventId: null,
          selection: state.selection.kind === "event" ? { kind: "none" } : state.selection
        };
      }
      return {
        ...state,
        replayEventId: action.eventId,
        selection: { kind: "event", eventId: action.eventId }
      };
    }
    case "return-to-live": {
      if (state.replayEventId === null) return state;
      return {
        ...state,
        replayEventId: null,
        selection: state.selection.kind === "event" ? { kind: "none" } : state.selection
      };
    }
    case "filter-event-kind":
      return state.eventFilter === action.kind ? state : { ...state, eventFilter: action.kind };
    case "toggle-demo":
      return {
        ...state,
        demoMode: !state.demoMode,
        camera: { tab: "universe", scale: "all" },
        selection: { kind: "none" },
        familyKey: null,
        laneFilter: "",
        laneScrollAnchorId: null,
        inspectorScrollIndex: null,
        narrowFactoryBranch: "delivery",
        focusedPhaseId: null,
        eventFilter: "all",
        replayEventId: null,
        expandedLists: [],
        collapsedPhasesByFactory: {},
        history: []
      };
    case "toggle-reduced-motion":
      return { ...state, reducedMotion: !state.reducedMotion };
  }
}

// src/mods/simian-space/ui/tokens.ts
import { theme } from "herdr";
var TEXT_SIZE = {
  /** 9.5 px: micro marks and secondary badge qualifiers. */
  micro: 9.5,
  /** 10 px: mini annotations and tertiary qualifiers. */
  mini: 10,
  /** 10.5 px: dense tags, codes, and compact chip counters. */
  tag: 10.5,
  /** 11 px: eyebrows, timestamps, metric labels, and pill copy. */
  caption: 11,
  /** 11.5 px: compact UI copy, badges, hints, and dense metadata. */
  compact: 11.5,
  /** 12 px: base body text, buttons, key-value rows, and subtitles. */
  body: 12,
  /** 12.5 px: emphasized body text and prominent row labels. */
  bodyLg: 12.5,
  /** 13 px: lead copy and primary item titles. */
  lead: 13,
  /** 13.5 px: prominent lead copy and empty-state text. */
  leadLg: 13.5,
  /** 14 px: subheadings, callout messages, and alert glyphs. */
  subhead: 14,
  /** 15 px: extra-small headings and nested card titles. */
  titleXs: 15,
  /** 16 px: small headings, modal headers, and compact card titles. */
  titleSm: 16,
  /** 17 px: standard view and panel header titles. */
  title: 17,
  /** 19 px: large card and plate titles. */
  titleLg: 19,
  /** 20 px: small display headings. */
  displaySm: 20,
  /** 21 px: medium display headings. */
  display: 21,
  /** 22 px: large display and hero titles. */
  displayLg: 22
};
var SPACE = {
  s0: 0,
  s1: 1,
  s2: 2,
  s3: 3,
  s4: 4,
  s5: 5,
  s6: 6,
  s7: 7,
  s8: 8,
  s9: 9,
  s10: 10,
  s11: 11,
  s12: 12,
  s14: 14,
  s16: 16,
  s18: 18,
  s20: 20,
  s24: 24,
  s28: 28
};
var RULE = {
  /** 1 px hairline divider and resting square border. */
  hairline: 1,
  /** 1 px dark separator outside the keyboard focus ring. */
  focusSep: 1,
  /** 2 px left accent bar on rows, cards, and callouts. */
  accent: 2,
  /** 2 px inset warm-white keyboard focus frame. */
  focusFrame: 2,
  /** 2 px emphasized border for selected cards and circular rims. */
  strong: 2
};
var RADIUS = {
  /** 0 px: square chrome (panels, cards, buttons, and badges). */
  none: 0,
  /** 2 px: subtle square swatch softening (7 px legend swatch). */
  swatch: 2,
  /** 3 px: circular 6 px status or timeline dot. */
  dot: 3,
  /** 7 px: circular 14 px compact alert indicator. */
  indicatorSm: 7,
  /** 9 px: circular 18 px thumbnail badge. */
  thumb: 9,
  /** 12 px: circular 22 px alert indicator. */
  indicator: 12,
  /** 43 px: circular 86 px preview ring track. */
  ringPreview: 43
};
var CONTROL = {
  /** 4 px: compact segmented meter bar height. */
  meterBarCompactH: 4,
  /** 5 px: standard segmented meter bar height. */
  meterBarH: 5,
  /** 6 px: small circular status or timeline dot diameter. */
  dotSize: 6,
  /** 7 px: legend color swatch side length. */
  swatchSize: 7,
  /** 9 px: quiet circular completion indicator dot diameter. */
  unreadDotSize: 9,
  /** 14 px: compact circular alert badge diameter. */
  alertBadgeSmSize: 14,
  /** 16 px: compact inline glyph slot width. */
  glyphSlotW: 16,
  /** 18 px: compact inline glyph slot height. */
  glyphSlotH: 18,
  /** 20 px: dense inline chip and helper pill height. */
  chipH: 20,
  /** 22 px: standard circular alert badge diameter. */
  alertBadgeSize: 22,
  /** 26 px: compact button, toggle chip, and footer control height (and wide glyph slot width). */
  buttonSmH: 26,
  /** 28 px: standard toolbar and rail button height. */
  buttonH: 28,
  /** 28 px: square icon button hit target (28 x 28). */
  iconButtonSize: 28,
  /** 29 px: compact preview list row height. */
  rowCompactH: 29,
  /** 30 px: text-only action button height. */
  actionButtonH: 30,
  /** 32 px: icon-and-label action button and card footer row height. */
  actionButtonIconH: 32,
  /** 34 px: single-line text input container height. */
  inputH: 34,
  /** 40 px: bottom status and timeline bar height. */
  bottomBarH: 40,
  /** 46 px: top navigation bar height. */
  topBarH: 46,
  /** 64 px: panel header bar height. */
  headerH: 64
};
var ICON_SIZE = {
  /** 13 px: inline marker icons inside dense list rows. */
  xs: 13,
  /** 14 px: toggle chip, footer, and compact button icons. */
  sm: 14,
  /** 15 px: standard action button, close, back, and alert icons. */
  md: 15,
  /** 16 px: compact navigation rail and inline header icons. */
  lg: 16,
  /** 18 px: standard navigation rail icons. */
  xl: 18
};
var OPACITY = {
  /** 0.28: strongly dimmed inline chips outside the active filter. */
  dimmedChip: 0.28,
  /** 0.32: dimmed glyphs and unavailable surface art. */
  dimmed: 0.32,
  /** 0.34: quiet items under a spotlight filter. */
  emphasisQuiet: 0.34,
  /** 0.36: inactive circular track ring. */
  ringIdle: 0.36,
  /** 0.4: disabled toolbar, navigation, and pager controls. */
  disabled: 0.4,
  /** 0.42: muted list rows and secondary marks outside a family filter. */
  mutedRow: 0.42,
  /** 0.45: disabled icon action buttons and pulse minimum. */
  disabledIcon: 0.45,
  /** 0.48: quiet summary cards under an attention filter. */
  quietCard: 0.48,
  /** 0.5: low-emphasis items under a spotlight filter. */
  emphasisLow: 0.5,
  /** 0.54: quiet overview tiles under an attention filter. */
  quietTile: 0.54,
  /** 0.55: disabled text action buttons. */
  disabledText: 0.55,
  /** 0.55: unknown-emphasis items under a spotlight filter. */
  emphasisUnknown: 0.55,
  /** 0.65: subtle resting ring track. */
  ringSubtle: 0.65,
  /** 0.77: active ring track. */
  ringActive: 0.77,
  /** 1: full opacity. */
  full: 1
};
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
  const cardFlag = "#ff96a8";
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
    cardFlag,
    cardFlagFill: withAlpha(cardFlag, "24"),
    discrepancy,
    discrepancyFill: withAlpha(discrepancy, "24"),
    paused,
    pausedFill: withAlpha(paused, "22"),
    eventInspection,
    eventInspectionFill: withAlpha(eventInspection, "24"),
    familyHighlight,
    familyFill: withAlpha(familyHighlight, "26"),
    kindRefactor,
    contextFull,
    focusRing: "#fff7d8",
    focusSep: "#060913"
  };
  return cachedTokens;
}
function toneColor(t, tone) {
  switch (tone) {
    case "working":
      return t.working;
    case "blocked":
      return t.blocked;
    case "done":
      return t.done;
    case "idle":
      return t.idle;
    case "error":
      return t.error;
    case "muted":
      return t.textMuted;
    case "dim":
      return t.textDim;
    case "cyan":
      return t.cyan;
    case "link":
      return t.link;
    case "decision":
      return t.decision;
    case "cardFlag":
      return t.cardFlag;
    case "discrepancy":
      return t.discrepancy;
    case "paused":
      return t.paused;
    case "eventInspection":
      return t.eventInspection;
    case "family":
      return t.familyHighlight;
    case "kindRefactor":
      return t.kindRefactor;
    case "contextFull":
      return t.contextFull;
  }
}
function toneFillColor(t, tone) {
  switch (tone) {
    case "working":
      return t.workingFill;
    case "blocked":
      return t.blockedFill;
    case "done":
      return t.doneFill;
    case "error":
      return t.errorFill;
    case "card":
      return t.cardBg;
  }
}

// src/mods/simian-space/views/agents/index.ts
import { v_flex as v_flex7 } from "gpui-base";

// src/mods/simian-space/ui/empty.ts
import { v_flex } from "gpui-base";
import { div } from "gpui-kit";
var EMPTY_TONE_COLOR = {
  primary: (t) => t.text,
  muted: (t) => t.textMuted,
  dim: (t) => t.textDim,
  working: (t) => t.working,
  error: (t) => t.error
};
var EMPTY_SIZE_SPEC = {
  xs: {
    inlineTextSize: TEXT_SIZE.caption,
    titleSize: TEXT_SIZE.body,
    descriptionSize: TEXT_SIZE.caption
  },
  sm: {
    inlineTextSize: TEXT_SIZE.compact,
    titleSize: TEXT_SIZE.leadLg,
    descriptionSize: TEXT_SIZE.compact
  },
  md: {
    inlineTextSize: TEXT_SIZE.leadLg,
    titleSize: TEXT_SIZE.title,
    descriptionSize: TEXT_SIZE.lead
  }
};
var EMPTY_VARIANT_SPEC = {
  card: { bordered: true, padding: SPACE.s20, gap: SPACE.s12, useCardTitleSize: true },
  panel: { bordered: false, padding: SPACE.s18, gap: SPACE.s8, useCardTitleSize: false },
  inline: { bordered: false, padding: null, gap: SPACE.s4, useCardTitleSize: false }
};
function emptyState(t, options) {
  const variant = options.variant ?? "inline";
  const tone = options.tone ?? (variant === "card" ? "primary" : "dim");
  const size = options.size ?? "md";
  const variantSpec = EMPTY_VARIANT_SPEC[variant];
  const sizeSpec = EMPTY_SIZE_SPEC[size];
  const toneColor2 = EMPTY_TONE_COLOR[tone](t);
  const singleLineText = resolveSingleInlineText(variant, options);
  if (singleLineText !== null) {
    let line = div().text_size(sizeSpec.inlineTextSize).text_color(toneColor2);
    if (options.id !== void 0) line = line.id(options.id);
    if (options.tooltip !== void 0 && options.tooltip.length > 0) {
      line = line.tooltip(options.tooltip);
    }
    return line.child(singleLineText);
  }
  let root = v_flex().w_full().min_w(SPACE.s0).gap(variantSpec.gap);
  if (options.id !== void 0) root = root.id(options.id);
  if (options.tooltip !== void 0 && options.tooltip.length > 0) {
    root = root.tooltip(options.tooltip);
  }
  if (variantSpec.bordered) {
    root = root.bg(t.panelDenseBg).border(RULE.hairline).border_color(t.hairline);
  }
  if (variantSpec.padding !== null) {
    root = root.p(variantSpec.padding);
  }
  if (options.eyebrow !== void 0 && options.eyebrow.length > 0) {
    root = root.child(
      div().text_size(TEXT_SIZE.caption).font_semibold().text_color(t.textMuted).child(options.eyebrow.toUpperCase())
    );
  }
  if (options.title !== void 0 && options.title.length > 0) {
    const titleSize = variantSpec.useCardTitleSize ? sizeSpec.titleSize : sizeSpec.inlineTextSize;
    let titleEl = div().text_size(titleSize).text_color(toneColor2);
    if (variantSpec.useCardTitleSize) titleEl = titleEl.font_semibold();
    root = root.child(titleEl.child(options.title));
  }
  if (options.description !== void 0 && options.description.length > 0) {
    const descColor = options.title !== void 0 ? t.textMuted : toneColor2;
    root = root.child(
      div().w_full().min_w(SPACE.s0).whitespace_normal().text_size(sizeSpec.descriptionSize).text_color(descColor).child(options.description)
    );
  }
  if (options.actionZone !== void 0) {
    root = root.child(options.actionZone);
  }
  return root;
}
function resolveSingleInlineText(variant, options) {
  if (variant !== "inline") return null;
  if (options.eyebrow !== void 0 || options.actionZone !== void 0) return null;
  const hasTitle = options.title !== void 0 && options.title.length > 0;
  const hasDesc = options.description !== void 0 && options.description.length > 0;
  if (hasTitle && hasDesc) return null;
  if (hasTitle) return options.title ?? null;
  if (hasDesc) return options.description ?? null;
  return null;
}

// src/mods/simian-space/ui/eyebrow.ts
import { h_flex } from "gpui-base";
import { div as div2 } from "gpui-kit";
function sectionEyebrow(t, title, trailingZone) {
  return h_flex().w_full().items_center().justify_between().pb(SPACE.s4).child(
    div2().text_size(TEXT_SIZE.caption).font_semibold().text_color(t.textMuted).child(title.toUpperCase())
  ).when(
    trailingZone !== void 0 && trailingZone !== "",
    (el) => trailingZone === void 0 || trailingZone === "" ? el : el.child(
      typeof trailingZone === "string" ? div2().text_size(TEXT_SIZE.caption).text_color(t.textDim).child(trailingZone) : trailingZone
    )
  );
}

// src/mods/simian-space/ui/separator.ts
import { div as div3 } from "gpui-kit";
function separator(t, options) {
  const orientation = options?.orientation ?? "horizontal";
  const tone = options?.tone ?? "hairline";
  return SEPARATOR_ORIENTATION_APPLY[orientation](div3()).flex_none().bg(SEPARATOR_TONE_COLOR[tone](t));
}
var SEPARATOR_TONE_COLOR = {
  hairline: (t) => t.hairline,
  strong: (t) => t.borderStrong
};
var SEPARATOR_ORIENTATION_APPLY = {
  horizontal: (el) => el.w_full().h(RULE.hairline),
  vertical: (el) => el.w(RULE.hairline).h_full()
};

// src/mods/simian-space/views/agents/layout.ts
import { v_flex as v_flex2 } from "gpui-base";
function agentsTabLayout(props2) {
  return v_flex2().w_full().flex_1().min_h(SPACE.s0).px(SPACE.s24).py(SPACE.s20).gap(SPACE.s14).child(props2.headerZone).child(props2.bodyZone);
}

// src/mods/simian-space/views/agents/parts/roster-list.ts
import { h_flex as h_flex5, Scrollbar, v_flex as v_flex6, v_virtual_list } from "gpui-base";
import { div as div8 } from "gpui-kit";

// src/mods/simian-space/model/select/availability.ts
function isHostUnavailable(item, index) {
  return index.machineById.get(item.machineId)?.connection === "unavailable";
}
function areAllHostsUnavailable(items, index) {
  if (items.length === 0) return false;
  for (const item of items) {
    if (!isHostUnavailable(item, index)) return false;
  }
  return true;
}
function summarizeMachineAttentionUnavailable(machine, attentionQueue, index) {
  if (machine.attentionCount <= 0) {
    return { counted: 0, unavailableHostCount: 0, allUnavailable: false, mixed: false };
  }
  let counted = 0;
  let unavailableHostCount = 0;
  for (const item of attentionQueue) {
    if (item.placedMachineId !== machine.id) continue;
    counted += 1;
    if (isHostUnavailable(item, index)) {
      unavailableHostCount += 1;
    }
  }
  if (counted === 0) {
    return { counted: 0, unavailableHostCount: 0, allUnavailable: false, mixed: false };
  }
  return {
    counted,
    unavailableHostCount,
    allUnavailable: unavailableHostCount === counted,
    mixed: unavailableHostCount > 0 && unavailableHostCount < counted
  };
}
function summarizeSystemAttentionUnavailable(system) {
  if (system.attentionCount <= 0) {
    return { counted: 0, unavailableHostCount: 0, allUnavailable: false, mixed: false };
  }
  const unavailableHostCount = Math.max(
    0,
    Math.min(system.attentionCount, system.unavailableAttentionCount)
  );
  return {
    counted: system.attentionCount,
    unavailableHostCount,
    allUnavailable: unavailableHostCount === system.attentionCount,
    mixed: unavailableHostCount > 0 && unavailableHostCount < system.attentionCount
  };
}
function isSystemAttentionLastKnown(system) {
  return summarizeSystemAttentionUnavailable(system).allUnavailable;
}

// src/mods/simian-space/views/agents/parts/agent-row.ts
import { h_flex as h_flex4, v_flex as v_flex5 } from "gpui-base";
import { div as div7, svg } from "gpui-kit";

// src/mods/simian-space/marks/context-meter.ts
import { h_flex as h_flex2, v_flex as v_flex3 } from "gpui-base";
import { div as div4 } from "gpui-kit";

// src/mods/simian-space/model/select/scan.ts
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
      return body.status === "blocked" || body.status === "error" || hasBlockedMoon ? "normal" : "quiet";
    case "context": {
      if (body.contextUsed === null || body.contextCapacity === null || !Number.isFinite(body.contextUsed) || !Number.isFinite(body.contextCapacity) || body.contextCapacity <= 0 || body.contextUsed < 0) {
        return "unknown";
      }
      return body.contextUsed / body.contextCapacity >= 0.7 ? "normal" : "low";
    }
    case "activity":
    case "communication":
    case "consumption":
    case "ownership":
      return "normal";
  }
}

// src/mods/simian-space/marks/context-meter.ts
function contextMeter(t, used, capacity, compact = false) {
  const band = contextBand(used, capacity);
  const known = band !== "unknown" && used !== null && capacity !== null;
  const ratio = known ? Math.min(1, Math.max(0, used / capacity)) : 0;
  const segments = compact ? 6 : 10;
  const filled = known ? Math.round(ratio * segments) : 0;
  const barColor = band === "unknown" ? t.textDim : band === "full" ? t.contextFull : band === "warm" ? t.cyan : t.working;
  const label = known ? `${formatTokens(used)} / ${formatTokens(capacity)}` : "Unknown";
  const segNodes = [];
  for (let i = 0; i < segments; i += 1) {
    const active = known && i < filled;
    segNodes.push(
      div4().h(compact ? 4 : 5).flex_1().border(1).border_color(active ? barColor : t.hairline).when(active, (el) => el.bg(barColor))
    );
  }
  return v_flex3().w_full().gap(3).child(
    h_flex2().w_full().justify_between().text_size(11).child(div4().text_color(t.textDim).child("CTX")).child(
      div4().font_medium().text_color(known ? t.textMuted : t.textDim).child(label)
    )
  ).child(h_flex2().w_full().gap(2).children(segNodes));
}

// src/mods/simian-space/marks/status-badge.ts
import { h_flex as h_flex3, v_flex as v_flex4 } from "gpui-base";
import { div as div5 } from "gpui-kit";

// src/mods/simian-space/model/presentation.ts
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
var STATUS_PRESENTATION = {
  working: { glyph: "◈", label: "Working", tone: "working", fillTone: "working" },
  blocked: { glyph: "!", label: "Needs you", tone: "blocked", fillTone: "blocked" },
  done: { glyph: "●", label: "Finished", tone: "done", fillTone: "done" },
  idle: { glyph: "○", label: "Idle", tone: "idle", fillTone: "card" },
  error: { glyph: "×", label: "Error", tone: "error", fillTone: "error" },
  unknown: { glyph: "?", label: "Unknown", tone: "dim", fillTone: "card" }
};
var FACTORY_KIND_ORDER = [
  "feature",
  "fix",
  "test",
  "refactor",
  "docs",
  "unknown"
];
var ISSUE_KIND_PRESENTATION = {
  feature: { glyph: "◆", label: "Feature", tone: "link" },
  fix: { glyph: "●", label: "Fix", tone: "working" },
  test: { glyph: "▲", label: "Test", tone: "done" },
  refactor: { glyph: "⬡", label: "Refactor", tone: "kindRefactor" },
  docs: { glyph: "▤", label: "Docs", tone: "muted" },
  unknown: { glyph: "○", label: "Unknown", tone: "dim" }
};
function factoryCardTone(card, inFamily) {
  if (card.discrepancy !== null) return "discrepancy";
  if (card.flag !== null) return "cardFlag";
  if (inFamily) return "family";
  return ISSUE_KIND_PRESENTATION[card.kind].tone;
}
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
var EVENT_KIND_PRESENTATION = {
  attention: { label: "NEEDS YOU", tone: "blocked" },
  completion: { label: "COMPLETION", tone: "done" },
  exchange: { label: "EXCHANGE", tone: "link" },
  transition: { label: "TRANSITION", tone: "muted" },
  gap: { label: "GAP", tone: "error" }
};
var LINE_STATE_PRESENTATION = {
  active: { label: "ACTIVE", tone: "working" },
  finishing: { label: "FINISHING", tone: "done" },
  paused: { label: "PAUSED", tone: "paused" },
  unknown: { label: "UNKNOWN", tone: "muted" }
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

// src/mods/simian-space/marks/status-badge.ts
function statusBadge(t, status, options) {
  const meta = STATUS_PRESENTATION[status];
  const color = toneColor(t, meta.tone);
  const fill = toneFillColor(t, meta.fillTone);
  const text = formatBodyStatusBadgeText(meta.label, options);
  return h_flex3().flex_none().items_center().gap(5).px(options?.compact ? 5 : 7).py(2).bg(fill).border(1).border_color(color).text_size(11.5).font_semibold().text_color(color).when(Boolean(options?.tooltip), (el) => el.tooltip(options?.tooltip ?? "")).child(meta.glyph).child(
    text.secondary !== null ? v_flex4().gap(1).child(div5().child(text.primary)).child(div5().text_size(9.5).font_medium().text_color(t.textMuted).child(text.secondary)) : text.primary
  );
}

// src/mods/simian-space/model/assets.ts
var ART = {
  sky: "mods/simian-space/sky.jpg",
  galaxy: "mods/simian-space/galaxy.webp",
  system: "mods/simian-space/system.png",
  orbit: "mods/simian-space/orbit.svg",
  orbitDashed: "mods/simian-space/orbit-dashed.svg",
  galaxyVariants: [
    "mods/simian-space/galaxy.webp",
    "mods/simian-space/galaxy-14.webp",
    "mods/simian-space/galaxy-15.webp",
    "mods/simian-space/galaxy-16.webp"
  ],
  clouds: [
    "mods/simian-space/clouds-11.webp",
    "mods/simian-space/clouds-12.webp",
    "mods/simian-space/clouds-13.webp"
  ],
  rings: ["mods/simian-space/rings-9.png", "mods/simian-space/rings-10.png"]
};
var ICONS = {
  universe: "mods/simian-space/universe.svg",
  agents: "mods/simian-space/agents.svg",
  factory: "mods/simian-space/factory.svg",
  activity: "mods/simian-space/activity.svg",
  attention: "mods/simian-space/attention.svg",
  back: "mods/simian-space/back.svg",
  close: "mods/simian-space/close.svg",
  pin: "mods/simian-space/pin.svg",
  peek: "mods/simian-space/peek.svg",
  focus: "mods/simian-space/focus.svg",
  assist: "mods/simian-space/assist.svg",
  replay: "mods/simian-space/replay.svg",
  live: "mods/simian-space/live.svg"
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
  return `mods/simian-space/planet-${index}.webp`;
}
function planetThumbPath(seed) {
  return `mods/simian-space/thumb-${stableHash(seed) % PLANET_COUNT}.png`;
}

// src/mods/simian-space/ui/focus.ts
import { div as div6 } from "gpui-kit";
var FOCUS_MARK_ID = "keyboard-focus-mark";
function applyKeyboardFocusMark(el, t, focused, ariaRole = "button") {
  if (!focused) return el;
  return el.relative().role(ariaRole).aria_active_descendant().child(
    div6().id(FOCUS_MARK_ID).absolute().inset_0().border(RULE.focusSep).border_color(t.focusSep).child(div6().size_full().border(RULE.focusFrame).border_color(t.focusRing))
  );
}

// src/mods/simian-space/views/agents/parts/agent-row.ts
var AGENT_COL_WIDTH = {
  name: 210,
  location: 160,
  status: 140,
  context: 130
};
var AGENT_ROW_HEIGHT = {
  card: 92,
  row: 66
};
function renderAgentRow(props2) {
  const { t, body, placedSystem, hostUnavailable, selection, focused, nowMs, layout } = props2;
  const isCard = layout === "card";
  const selected = selection.kind === "body" && selection.bodyId === body.id;
  const loc = describeBodyLocation(body, placedSystem);
  const row = renderAgentRowShell(t, body, selected, AGENT_ROW_HEIGHT[layout]);
  const name = renderAgentNameCell(t, body, loc, selected, isCard);
  const badge = renderAgentStatusCell(t, body, hostUnavailable, nowMs);
  const now = renderAgentNowCell(t, body, isCard);
  if (isCard) {
    return applyKeyboardFocusMark(
      row.child(
        v_flex5().w_full().gap(SPACE.s5).child(h_flex4().w_full().items_center().gap(SPACE.s8).child(name).child(badge)).child(now)
      ),
      t,
      focused,
      "row"
    );
  }
  return applyKeyboardFocusMark(
    row.child(name).child(renderAgentLocationCell(t, body.id, loc)).child(badge).when(
      props2.showContextCol,
      (el) => el.child(
        div7().w(AGENT_COL_WIDTH.context).child(contextMeter(t, body.contextUsed, body.contextCapacity, true))
      )
    ).child(now),
    t,
    focused,
    "row"
  );
}
function renderAgentRowShell(t, body, selected, rowHeight) {
  return h_flex4().w_full().h(rowHeight).flex_none().px(SPACE.s12).gap(SPACE.s12).items_center().border_b(RULE.hairline).border_color(t.hairline).when(selected, (el) => el.bg(t.cyanFill).border_l(RULE.accent).border_color(t.cyan)).when(
    !selected && body.status === "blocked",
    (el) => el.border_l(RULE.accent).border_color(t.blocked)
  ).when(
    !selected && body.status !== "blocked",
    (el) => el.border_l(RULE.accent).border_color(t.transparent)
  ).cursor_pointer().hover((s) => selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg));
}
function renderAgentNameCell(t, body, loc, selected, isCard) {
  return v_flex5().when(isCard, (el) => el.flex_1()).when(!isCard, (el) => el.w(AGENT_COL_WIDTH.name)).min_w(SPACE.s0).gap(SPACE.s2).child(
    h_flex4().items_center().gap(SPACE.s6).when(
      body.pinned === true,
      (el) => el.child(svg(ICONS.pin).size(ICON_SIZE.xs).flex_none().text_color(t.cyan))
    ).child(
      div7().text_size(TEXT_SIZE.leadLg).font_semibold().text_color(selected ? t.cyan : t.text).truncate().child(bodyLabel(body))
    )
  ).child(
    div7().when(isCard, (el) => el.id(`agent-loc-compact-${body.id}`).tooltip(loc.inline)).text_size(TEXT_SIZE.compact).text_color(t.textDim).truncate().child(
      isCard ? formatAgentCompactLocation(body.address, loc) : `${body.address} · ${formatSoftwareLine(body)}`
    )
  );
}
function renderAgentLocationCell(t, bodyId, loc) {
  const machineSubline = loc.separateHostMachine !== null ? `${loc.placedMachineName} · host: ${loc.separateHostMachine}` : loc.placedMachineName;
  return v_flex5().id(`agent-loc-wide-${bodyId}`).w(AGENT_COL_WIDTH.location).min_w(SPACE.s0).gap(SPACE.s2).tooltip(loc.inline).child(
    div7().text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).truncate().child(loc.placedSystemName)
  ).child(
    div7().text_size(TEXT_SIZE.compact).text_color(t.textDim).truncate().child(machineSubline)
  );
}
function renderAgentStatusCell(t, body, hostUnavailable, nowMs) {
  const shortAge = body.status === "blocked" ? formatShortAge(body.sinceMs, nowMs, body.sinceSource) : null;
  const fullAge = body.status === "blocked" && body.sinceMs !== null ? formatAgeLabel(body.sinceMs, nowMs, body.sinceSource) : null;
  return div7().flex_none().w(AGENT_COL_WIDTH.status).overflow_hidden().child(
    statusBadge(t, body.status, {
      compact: true,
      lastKnown: hostUnavailable,
      ...shortAge !== null ? { suffix: shortAge } : {},
      ...fullAge !== null ? { tooltip: `Needs you · ${fullAge}` } : {}
    })
  );
}
function renderAgentNowCell(t, body, isCard) {
  const nowCell = formatAgentNowCell(body);
  const color = body.status === "blocked" ? nowCell.muted ? t.textMuted : t.blocked : nowCell.muted ? t.textDim : t.textMuted;
  return div7().when(!isCard, (el) => el.flex_1()).min_w(SPACE.s0).text_size(TEXT_SIZE.lead).text_color(color).truncate().child(nowCell.text);
}

// src/mods/simian-space/views/agents/parts/roster-list.ts
var AGENTS_COMPACT_BREAKPOINT_W2 = 900;
function renderAgentsRosterList(props2) {
  const {
    t,
    index,
    sorted,
    selection,
    focusedBodyId,
    scrollHandle,
    nowMs,
    layout,
    showContextCol,
    onClickAgentRow
  } = props2;
  const rowHeight = AGENT_ROW_HEIGHT[layout];
  const list = v_virtual_list(
    "agents-list",
    sorted.length,
    rowHeight,
    (idx) => sorted[idx]?.id ?? String(idx),
    (range) => sorted.slice(range.start, range.end).map(
      (body) => renderAgentRow({
        t,
        body,
        placedSystem: index.systemById.get(body.systemId) ?? null,
        hostUnavailable: isHostUnavailable(body, index),
        selection,
        focused: focusedBodyId === body.id,
        nowMs,
        layout,
        showContextCol
      })
    )
  ).size_full().on_item_click((bodyId, cx) => onClickAgentRow(bodyId, cx));
  if (scrollHandle !== null) {
    list.track_scroll(scrollHandle);
  }
  return v_flex6().id("agents-list-viewport").relative().w_full().flex_1().min_h(SPACE.s0).child(list).child(Scrollbar.vertical("agents-list").absolute().inset_0());
}
function renderAgentsColumnHeader(t, showContextCol) {
  return h_flex5().w_full().px(SPACE.s14).py(SPACE.s8).gap(SPACE.s12).text_size(TEXT_SIZE.caption).font_semibold().text_color(t.textDim).child(div8().w(AGENT_COL_WIDTH.name).child("AGENT / ADDRESS")).child(div8().w(AGENT_COL_WIDTH.location).child("LOCATION")).child(div8().w(AGENT_COL_WIDTH.status).child("STATUS")).when(showContextCol, (hdr) => hdr.child(div8().w(AGENT_COL_WIDTH.context).child("CONTEXT"))).child(div8().flex_1().child("NOW"));
}
function renderAgentsSummary(t, sorted, showContextCol, compact) {
  const summaryParts = formatAgentsSummary({
    ...countAgentsSummary(sorted),
    showContextCol,
    compact
  });
  return h_flex5().id("agents-summary").items_center().gap(SPACE.s4).text_size(TEXT_SIZE.caption).text_color(t.textDim).child(div8().child(summaryParts.leading)).child(div8().child("·")).child(
    div8().id("agents-summary-unseen").tooltip(AGENTS_UNSEEN_TOOLTIP).child(summaryParts.unseen)
  ).child(div8().child("·")).child(div8().child(summaryParts.trailing));
}

// src/mods/simian-space/views/agents/index.ts
function renderAgentsTab(props2) {
  const { t, index, selection, nowMs, handlers, canvasWidth } = props2;
  const layout = canvasWidth < AGENTS_COMPACT_BREAKPOINT_W2 ? "card" : "row";
  const compact = layout === "card";
  const sorted = index.orderedBodies;
  const showContextCol = hasReportedContext(sorted);
  const headerZone = sectionEyebrow(
    t,
    "Agents",
    renderAgentsSummary(t, sorted, showContextCol, compact)
  );
  if (sorted.length === 0) {
    return agentsTabLayout({
      headerZone,
      bodyZone: renderEmptyRosterCard(t, compact, showContextCol)
    });
  }
  return agentsTabLayout({
    headerZone,
    bodyZone: renderPopulatedRosterCard(
      t,
      compact,
      showContextCol,
      renderAgentsRosterList({
        t,
        index,
        sorted,
        selection,
        focusedBodyId: props2.focusedBodyId ?? null,
        scrollHandle: props2.scrollHandle ?? null,
        nowMs,
        layout,
        showContextCol,
        onClickAgentRow: handlers.onClickAgentRow
      })
    )
  });
}
function renderEmptyRosterCard(t, compact, showContextCol) {
  return v_flex7().id("agents-table-card").w_full().bg(t.panelDenseBg).border(RULE.hairline).border_color(t.hairline).when(
    !compact,
    (el) => el.child(renderAgentsColumnHeader(t, showContextCol)).child(separator(t))
  ).child(
    emptyState(t, {
      variant: "panel",
      tone: "muted",
      size: "md",
      title: "No live agents detected."
    })
  );
}
function renderPopulatedRosterCard(t, compact, showContextCol, listZone) {
  return v_flex7().id("agents-table-card").w_full().flex_1().min_h(SPACE.s0).overflow_hidden().bg(t.panelDenseBg).border(RULE.hairline).border_color(t.hairline).when(
    !compact,
    (el) => el.child(renderAgentsColumnHeader(t, showContextCol)).child(separator(t))
  ).child(listZone);
}

// src/mods/simian-space/views/events/index.ts
import { h_flex as h_flex9 } from "gpui-base";
import { div as div12 } from "gpui-kit";

// src/mods/simian-space/ui/toggle-chip.ts
import { div as div9 } from "gpui-kit";

// src/mods/simian-space/ui/toggle.ts
import { h_flex as h_flex6 } from "gpui-base";
import { svg as svg2 } from "gpui-kit";

// src/mods/simian-space/ui/tooltip.ts
function withTooltip(el, text) {
  if (text === void 0 || text === null || text.trim().length === 0) {
    return el;
  }
  return el.tooltip(text);
}

// src/mods/simian-space/ui/toggle.ts
var TOGGLE_SIZE_TABLE = {
  sm: {
    applyBox: (el) => el.h(CONTROL.buttonSmH).px(SPACE.s8).gap(SPACE.s5).text_size(TEXT_SIZE.compact),
    iconSize: ICON_SIZE.sm
  },
  md: {
    applyBox: (el) => el.px(SPACE.s10).py(SPACE.s5).gap(SPACE.s5).text_size(TEXT_SIZE.body),
    iconSize: ICON_SIZE.sm
  }
};
var TOGGLE_TONE_TABLE = {
  cyan: {
    idle: {
      bg: (t) => t.panelBg,
      border: (t) => t.hairline,
      text: (t) => t.textMuted,
      applyHover: (st, t) => st.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text)
    },
    pressed: {
      bg: (t) => t.cyanFill,
      border: (t) => t.cyan,
      text: (t) => t.cyan,
      applyHover: (st, t) => st.bg(t.cyanFill)
    }
  },
  attention: {
    idle: {
      bg: (t) => t.panelBg,
      border: (t) => t.hairline,
      text: (t) => t.textMuted,
      applyHover: (st, t) => st.bg(t.hoverBg).border_color(t.blocked).text_color(t.text)
    },
    pressed: {
      bg: (t) => t.blockedFill,
      border: (t) => t.blocked,
      text: (t) => t.blocked,
      applyHover: (st, t) => st.bg(t.blockedFill)
    }
  },
  neutral: {
    idle: {
      bg: (t) => t.panelBg,
      border: (t) => t.hairline,
      text: (t) => t.textDim,
      applyHover: (st, t) => st.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text)
    },
    pressed: {
      bg: (t) => t.cardBg,
      border: (t) => t.borderStrong,
      text: (t) => t.text,
      applyHover: (st, t) => st.bg(t.hoverBg)
    }
  }
};
function toggle(t, options) {
  const size = options.size ?? "md";
  const tone = options.tone ?? "cyan";
  const disabled = options.disabled === true;
  const icon = options.icon ?? null;
  const badgeZone = options.badgeZone ?? null;
  const sizeSpec = TOGGLE_SIZE_TABLE[size];
  const toneSpec = TOGGLE_TONE_TABLE[tone];
  const stateColors = options.pressed ? toneSpec.pressed : toneSpec.idle;
  const bgColor = disabled ? t.panelBg : stateColors.bg(t);
  const borderColor = disabled ? t.hairline : stateColors.border(t);
  const textColor = disabled ? t.textDim : stateColors.text(t);
  const pill = h_flex6().id(options.id);
  sizeSpec.applyBox(pill);
  if (options.width !== void 0) {
    pill.w(options.width).justify_center();
  }
  pill.items_center().bg(bgColor).border(RULE.hairline).border_color(borderColor).font_medium().text_color(textColor);
  if (!disabled) {
    pill.cursor_pointer();
  }
  withTooltip(pill, options.tooltip);
  if (!disabled) {
    pill.hover((st) => stateColors.applyHover(st, t)).on_click((_e, cx) => {
      cx.stop_propagation();
      options.onClick(cx);
    });
  } else {
    pill.opacity(OPACITY.disabled);
  }
  if (icon !== null) {
    pill.child(svg2(icon).size(sizeSpec.iconSize).flex_none().text_color(textColor));
  }
  pill.child(options.label);
  if (badgeZone !== null) {
    pill.child(badgeZone);
  }
  return applyKeyboardFocusMark(pill, t, options.focused === true, "button");
}

// src/mods/simian-space/ui/toggle-chip.ts
function toggleChip(t, options) {
  const badge = options.badge ?? null;
  let badgeZone = null;
  if (badge !== null) {
    const badgeEl = div9().px(SPACE.s5).py(SPACE.s1).bg(badge.fill).border(RULE.hairline).border_color(badge.border).text_size(TEXT_SIZE.tag).font_semibold().text_color(badge.color).child(badge.text);
    if (badge.id !== void 0) {
      badgeEl.id(badge.id);
    }
    badgeZone = badgeEl;
  }
  const toggleOptions = {
    id: options.id,
    label: options.label,
    pressed: options.active,
    size: options.compact === true ? "sm" : "md",
    tone: "cyan",
    icon: options.icon ?? null,
    badgeZone,
    focused: options.focused === true,
    onClick: options.onClick
  };
  if (options.tooltip !== void 0) {
    toggleOptions.tooltip = options.tooltip;
  }
  return toggle(t, toggleOptions);
}

// src/mods/simian-space/ui/virtual-list.ts
import { Scrollbar as Scrollbar2, v_flex as v_flex8, v_virtual_list as v_virtual_list2 } from "gpui-base";
var SCROLLBAR_OVERLAY = {
  visible: (viewport, barId) => viewport.child(Scrollbar2.vertical(barId).absolute().inset_0()),
  hidden: (viewport) => viewport
};
function virtualList(options) {
  const { items, renderItem, getKey, onItemClick } = options;
  if (items.length === 0 && options.emptyZone !== void 0 && options.emptyZone !== null) {
    return options.emptyZone;
  }
  const resolvedSizes = options.itemSizes !== void 0 ? normalizeItemSizes(options.itemSizes, items.length) : options.itemExtent;
  let list = v_virtual_list2(
    options.id,
    items.length,
    resolvedSizes,
    (idx) => {
      const item = items[idx];
      if (item !== void 0 && getKey !== void 0) {
        return getKey(item, idx);
      }
      return String(idx);
    },
    (range) => {
      const rendered = [];
      for (let idx = range.start; idx < range.end; idx += 1) {
        const item = items[idx];
        if (item !== void 0) {
          rendered.push(renderItem(item, idx));
        }
      }
      return rendered;
    }
  ).size_full();
  if (options.gap !== void 0) {
    list = list.gap(options.gap);
  }
  if (options.handle !== void 0 && options.handle !== null) {
    list = list.track_scroll(options.handle);
  }
  if (onItemClick !== void 0) {
    list = list.on_item_click((key, cx) => {
      cx.stop_propagation();
      onItemClick(key, cx);
    });
  }
  let viewport = v_flex8().relative().w_full();
  if (options.viewportId !== void 0 && options.viewportId.length > 0) {
    viewport = viewport.id(options.viewportId);
  }
  if (options.height !== void 0) {
    viewport = viewport.h(options.height);
  } else if (options.fill !== false) {
    viewport = viewport.flex_1().min_h(SPACE.s0);
  }
  if (options.padding !== void 0) {
    viewport = applyViewportPadding(viewport, options.padding);
  }
  viewport = viewport.child(list);
  const scrollbarMode = options.scrollbar ?? "visible";
  const scrollbarId = options.scrollbarId ?? options.id;
  return SCROLLBAR_OVERLAY[scrollbarMode](viewport, scrollbarId);
}
function normalizeItemSizes(sizes, count) {
  const out = [];
  const fallback = sizes[sizes.length - 1] ?? SPACE.s1;
  for (let idx = 0; idx < count; idx += 1) {
    out.push(sizes[idx] ?? fallback);
  }
  return out;
}
function applyViewportPadding(container, padding) {
  if (typeof padding === "number") {
    return container.p(padding);
  }
  let next = container;
  if (padding.x !== void 0) next = next.px(padding.x);
  if (padding.y !== void 0) next = next.py(padding.y);
  if (padding.top !== void 0) next = next.pt(padding.top);
  if (padding.right !== void 0) next = next.pr(padding.right);
  if (padding.bottom !== void 0) next = next.pb(padding.bottom);
  if (padding.left !== void 0) next = next.pl(padding.left);
  return next;
}

// src/mods/simian-space/views/events/layout.ts
import { v_flex as v_flex10 } from "gpui-base";

// src/mods/simian-space/ui/panel.ts
import { h_flex as h_flex7, v_flex as v_flex9 } from "gpui-base";
import { div as div10 } from "gpui-kit";
function panel(t, options) {
  const surface = options.surface ?? "panel";
  const tone = options.tone ?? "neutral";
  const padding = options.padding ?? "md";
  const gap = options.gap ?? "sm";
  const accentBar = options.accentBar === true;
  const dimmed = options.dimmed === true;
  let el = v_flex9().w_full().bg(PANEL_SURFACE_BG[surface](t));
  if (options.id !== void 0) {
    el = el.id(options.id);
  }
  const paddingPx = PANEL_PADDING_PX[padding];
  if (paddingPx > SPACE.s0) {
    el = el.p(paddingPx);
  }
  const gapPx = PANEL_GAP_PX[gap];
  if (gapPx > SPACE.s0) {
    el = el.gap(gapPx);
  }
  el = PANEL_BORDER_STYLE[accentBar ? "accent-left" : "all"](el, PANEL_TONE_BORDER[tone](t));
  if (options.tooltip !== void 0 && options.tooltip.length > 0) {
    el = el.tooltip(options.tooltip);
  }
  if (dimmed) {
    el = el.opacity(OPACITY.emphasisLow);
  }
  const headerZone = options.headerZone ?? null;
  const contentZone = options.contentZone ?? null;
  const footerZone = options.footerZone ?? null;
  const actionZone = options.actionZone ?? null;
  const actionSlot = actionZone !== null ? h_flex7().flex_none().items_center().gap(SPACE.s6).child(actionZone) : null;
  if (headerZone !== null && actionSlot !== null) {
    el = el.child(
      h_flex7().w_full().items_center().justify_between().gap(SPACE.s8).child(div10().min_w(SPACE.s0).flex_1().child(headerZone)).child(actionSlot)
    );
  } else if (headerZone !== null) {
    el = el.child(headerZone);
  }
  if (contentZone !== null) {
    el = el.child(contentZone);
  }
  if (footerZone !== null && headerZone === null && actionSlot !== null) {
    el = el.child(
      h_flex7().w_full().items_center().justify_between().gap(SPACE.s8).child(div10().min_w(SPACE.s0).flex_1().child(footerZone)).child(actionSlot)
    );
  } else if (footerZone !== null) {
    el = el.child(footerZone);
  } else if (headerZone === null && actionSlot !== null) {
    el = el.child(actionSlot);
  }
  return el;
}
var PANEL_SURFACE_BG = {
  panel: (t) => t.panelBg,
  dense: (t) => t.panelDenseBg,
  card: (t) => t.cardBg,
  scrim: (t) => t.scrimCard,
  plate: (t) => t.scrimPlate
};
var PANEL_TONE_BORDER = {
  neutral: (t) => t.hairline,
  strong: (t) => t.borderStrong,
  cyan: (t) => t.cyan,
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  error: (t) => t.error,
  decision: (t) => t.decision,
  family: (t) => t.familyHighlight,
  discrepancy: (t) => t.discrepancy,
  flag: (t) => t.cardFlag,
  paused: (t) => t.paused
};
var PANEL_PADDING_PX = {
  none: SPACE.s0,
  xs: SPACE.s6,
  sm: SPACE.s8,
  md: SPACE.s12,
  lg: SPACE.s16
};
var PANEL_GAP_PX = {
  none: SPACE.s0,
  xs: SPACE.s4,
  sm: SPACE.s6,
  md: SPACE.s10,
  lg: SPACE.s14
};
var PANEL_BORDER_STYLE = {
  all: (el, color) => el.border(RULE.hairline).border_color(color),
  "accent-left": (el, color) => el.border_l(RULE.accent).border_color(color)
};

// src/mods/simian-space/views/events/layout.ts
function eventsTabLayout(props2) {
  const { t, compact, headerZone, noteZone, filterZone, listZone } = props2;
  return v_flex10().w_full().flex_1().min_h(SPACE.s0).px(compact ? SPACE.s14 : SPACE.s24).py(SPACE.s20).gap(SPACE.s12).child(headerZone).child(noteZone).child(filterZone).child(panel(t, { surface: "dense", padding: "none", gap: "none", contentZone: listZone }));
}

// src/mods/simian-space/views/events/parts/event-row.ts
import { h_flex as h_flex8, v_flex as v_flex11 } from "gpui-base";
import { div as div11 } from "gpui-kit";
var EVENT_ROW_H = 74;
function renderEventRow(props2) {
  const { t, event: ev, index, selection, nowMs, presentation, layout } = props2;
  const compact = layout === "card";
  const selected = selection.kind === "event" && selection.eventId === ev.id;
  const body = ev.bodyId !== null ? index.bodyById.get(ev.bodyId) ?? null : null;
  const placedSystem = ev.systemId !== null ? index.systemById.get(ev.systemId) ?? null : null;
  const badge = eventBadgePresentation(ev, body?.status ?? null, presentation);
  const badgeColor = eventBadgeColor(t, badge.tone);
  const timeText = formatEventRowTime(ev.atMs, nowMs, presentation.timePrefix);
  const eventText = formatEventDisplay(ev, body, placedSystem);
  const header = formatEventRowHeader(ev, body?.address ?? null, compact);
  return v_flex11().id(`ev-row-${ev.id}`).w_full().h(EVENT_ROW_H).flex_none().justify_center().px(compact ? SPACE.s10 : SPACE.s14).gap(SPACE.s5).border_b(RULE.hairline).border_color(t.hairline).when(selected, (el) => el.bg(t.cyanFill).border_l(RULE.accent).border_color(t.cyan)).when(!selected, (el) => el.border_l(RULE.accent).border_color(t.transparent)).cursor_pointer().tooltip(header.titleTooltip).hover((s) => selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)).child(
    h_flex8().w_full().items_center().justify_between().gap(compact ? SPACE.s8 : SPACE.s12).child(
      h_flex8().items_center().gap(compact ? SPACE.s6 : SPACE.s8).min_w(SPACE.s0).child(
        div11().flex_none().px(SPACE.s6).py(SPACE.s1).border(RULE.hairline).border_color(badgeColor).text_size(TEXT_SIZE.tag).font_semibold().text_color(badgeColor).child(badge.label)
      ).when(
        header.shortTerminalId !== null,
        (el) => el.child(
          div11().id(`ev-term-${ev.id}`).flex_none().text_size(TEXT_SIZE.compact).font_semibold().text_color(t.cyanMuted).child(header.shortTerminalId ?? "")
        )
      ).child(
        div11().text_size(compact ? TEXT_SIZE.leadLg : TEXT_SIZE.subhead).font_semibold().text_color(selected ? t.cyan : t.text).truncate().child(header.title)
      )
    ).child(div11().flex_none().text_size(TEXT_SIZE.body).text_color(t.textDim).child(timeText))
  ).child(
    div11().text_size(TEXT_SIZE.lead).text_color(t.textMuted).truncate().child(eventText.detail)
  );
}
function eventBadgeColor(t, tone) {
  switch (tone) {
    case "working":
    case "blocked":
    case "done":
    case "idle":
    case "error":
    case "unknown":
      return toneColor(t, STATUS_PRESENTATION[tone].tone);
    case "attention":
    case "completion":
    case "exchange":
    case "transition":
    case "gap":
      return toneColor(t, EVENT_KIND_PRESENTATION[tone].tone);
  }
}

// src/mods/simian-space/views/events/index.ts
var EVENTS_MIN_LIST_H = 160;
var EVENTS_HEADER_CHROME_H = 178;
function renderEventsTab(props2) {
  const {
    t,
    index,
    selection,
    filterKind,
    presentation,
    nowMs,
    handlers,
    canvasWidth,
    canvasHeight
  } = props2;
  const layout = canvasWidth < EVENTS_COMPACT_BREAKPOINT_W ? "card" : "row";
  const compact = layout === "card";
  const allEvents = index.eventsDesc;
  const effectiveFilter = resolveEffectiveFilter(filterKind, presentation);
  const items = filterEvents(allEvents, index, effectiveFilter, presentation);
  const countLabel = formatEventsCountLabel(
    items.length,
    allEvents.length,
    effectiveFilter !== "all",
    presentation
  );
  const listHeight = Math.max(EVENTS_MIN_LIST_H, canvasHeight - EVENTS_HEADER_CHROME_H);
  const headerZone = sectionEyebrow(t, presentation.heading, countLabel);
  const noteZone = div12().w_full().min_w(SPACE.s0).whitespace_normal().text_size(TEXT_SIZE.body).text_color(t.textDim).child(presentation.uncollectedNote);
  const filterZone = h_flex9().gap(SPACE.s6).flex_wrap().children(
    presentation.filters.map(
      (filter) => toggleChip(t, {
        id: `ev-filter-${filter.id}`,
        label: filter.label,
        active: effectiveFilter === filter.id,
        onClick: (cx) => handlers.onFilterEventKind(filter.id, cx)
      })
    )
  );
  const listZone = items.length === 0 ? emptyState(t, {
    variant: "panel",
    tone: "dim",
    size: "md",
    title: presentation.emptyListText
  }) : virtualList({
    id: "events-list",
    items,
    itemExtent: EVENT_ROW_H,
    height: listHeight,
    getKey: (ev) => ev.id,
    onItemClick: (eventId, cx) => handlers.onSelectEvent(eventId, cx),
    renderItem: (ev) => renderEventRow({
      t,
      event: ev,
      index,
      selection,
      nowMs,
      presentation,
      layout
    })
  });
  return eventsTabLayout({
    t,
    compact,
    headerZone,
    noteZone,
    filterZone,
    listZone
  });
}
function resolveEffectiveFilter(filterKind, presentation) {
  return presentation.filters.some((f) => f.id === filterKind) ? filterKind : "all";
}
function filterEvents(allEvents, index, effectiveFilter, presentation) {
  return allEvents.filter((ev) => {
    const bodyStatus = ev.bodyId !== null ? index.bodyById.get(ev.bodyId)?.status ?? null : null;
    return matchesEventFilter(ev, bodyStatus, effectiveFilter, presentation);
  });
}

// src/mods/simian-space/views/factory/index.ts
import { v_flex as v_flex18 } from "gpui-base";
import { div as div23 } from "gpui-kit";

// src/mods/simian-space/views/factory/parts/board-config-form.ts
import { h_flex as h_flex12, Input, v_flex as v_flex13 } from "gpui-base";
import { div as div14 } from "gpui-kit";

// src/mods/simian-space/ui/action-button.ts
import { h_flex as h_flex10 } from "gpui-base";
import { svg as svg3 } from "gpui-kit";
var ACTION_SLOT_TABLE = {
  text: {
    height: CONTROL.actionButtonH,
    px: SPACE.s8,
    disabledOpacity: OPACITY.disabledText
  },
  icon: {
    height: CONTROL.actionButtonIconH,
    px: SPACE.s6,
    disabledOpacity: OPACITY.disabledIcon
  }
};
var ACTION_VISUAL_TABLE = {
  disabled: {
    bg: (t) => t.panelBg,
    border: (t) => t.hairline,
    text: (t) => t.textDim,
    applyHover: (s) => s
  },
  active: {
    bg: (t) => t.cyanFill,
    border: (t) => t.cyan,
    text: (t) => t.cyan,
    applyHover: (s, t) => s.bg(t.cyanFill)
  },
  danger: {
    bg: (t, slot) => slot === "icon" ? t.blockedFill : t.cardBg,
    border: (t) => t.blocked,
    text: (t) => t.blocked,
    applyHover: (s, t, slot) => s.bg(slot === "icon" ? t.blockedFill : t.hoverBg).border_color(t.blocked)
  },
  default: {
    bg: (t) => t.cardBg,
    border: (t, slot) => slot === "icon" ? t.hairline : t.borderStrong,
    text: (t) => t.text,
    applyHover: (s, t, slot) => s.bg(t.hoverBg).border_color(slot === "icon" ? t.borderStrong : t.cyan)
  }
};
function resolveActionVisualState(options) {
  if (options.disabled === true) return "disabled";
  if (options.active === true) return "active";
  if (options.danger === true) return "danger";
  return "default";
}
function actionButton(t, options) {
  const slot = options.icon !== void 0 ? "icon" : "text";
  const slotMetrics = ACTION_SLOT_TABLE[slot];
  const state = resolveActionVisualState(options);
  const visual = ACTION_VISUAL_TABLE[state];
  const disabled = state === "disabled";
  const bgColor = visual.bg(t, slot);
  const borderColor = visual.border(t, slot);
  const textColor = visual.text(t);
  const el = h_flex10().id(options.id).flex_1().h(slotMetrics.height).px(slotMetrics.px).gap(SPACE.s5).items_center().justify_center().bg(bgColor).border(RULE.hairline).border_color(borderColor).text_size(TEXT_SIZE.body).font_medium().text_color(textColor);
  withTooltip(el, options.tooltip);
  if (!disabled) {
    el.cursor_pointer().hover((s) => visual.applyHover(s, t, slot)).on_click((_e, cx) => {
      cx.stop_propagation();
      options.onClick(cx);
    });
  } else {
    el.opacity(slotMetrics.disabledOpacity);
  }
  if (options.icon !== void 0) {
    el.child(svg3(options.icon).size(ICON_SIZE.md).flex_none().text_color(textColor));
  }
  el.child(options.label);
  return applyKeyboardFocusMark(el, t, options.focused === true, "button");
}

// src/mods/simian-space/views/factory/layout.ts
import { h_flex as h_flex11, v_flex as v_flex12 } from "gpui-base";
import { div as div13 } from "gpui-kit";
var FACTORY_CARD_MAX_W = 460;
var STATE_CARD_COMPACT_H = 360;
var STATE_CARD_CENTER_H = 400;
function factoryWorkspaceLayout(zones) {
  const root = v_flex12().id("factory-canvas-scroll").w_full().flex_1().min_h(SPACE.s0).overflow_y_scrollbar().px(SPACE.s20).py(SPACE.s16).gap(SPACE.s12);
  if (zones.scrollHandle) {
    root.track_scroll(zones.scrollHandle);
  }
  return root.when(
    zones.pauseBannerZone !== null,
    (el) => zones.pauseBannerZone ? el.child(zones.pauseBannerZone) : el
  ).when(
    zones.statusBannerZone !== null,
    (el) => zones.statusBannerZone ? el.child(zones.statusBannerZone) : el
  ).when(
    zones.cacheNoticeZone !== null,
    (el) => zones.cacheNoticeZone ? el.child(zones.cacheNoticeZone) : el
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
function boardConfigCardLayout(zones) {
  const { t, budget, headerZone, bodyZone, footerZone } = zones;
  return v_flex12().size_full().min_h(SPACE.s0).items_center().justify_center().px(SPACE.s16).py(budget.outerPadY).child(
    v_flex12().id("factory-config-card").w_full().max_w(FACTORY_CARD_MAX_W).h(budget.cardHeight).flex_none().bg(t.panelDenseBg).border(RULE.hairline).border_color(t.hairline).child(
      h_flex11().w_full().h(budget.headerHeight).flex_none().px(SPACE.s16).items_center().child(headerZone)
    ).child(separator(t)).when(
      budget.bodyHeight > 0,
      (el) => el.child(
        v_flex12().id("factory-config-body-scroll").w_full().h(budget.bodyHeight).flex_none().overflow_y_scrollbar().px(SPACE.s16).py(SPACE.s12).child(bodyZone)
      )
    ).child(separator(t)).child(
      h_flex11().w_full().h(budget.footerHeight).flex_none().px(SPACE.s16).items_center().gap(SPACE.s8).child(footerZone)
    )
  );
}
function factoryStateCardLayout(zones) {
  const { t, contentZone, canvasHeight } = zones;
  const padY = canvasHeight < STATE_CARD_COMPACT_H ? SPACE.s12 : SPACE.s24;
  return v_flex12().w_full().flex_1().min_h(SPACE.s0).overflow_y_scrollbar().items_center().when(canvasHeight >= STATE_CARD_CENTER_H, (el) => el.justify_center()).px(SPACE.s16).py(padY).child(
    h_flex11().w_full().max_w(FACTORY_CARD_MAX_W).flex_none().bg(t.panelDenseBg).border(RULE.hairline).border_color(t.hairline).p(SPACE.s20).child(div13().w_full().min_w(SPACE.s0).child(contentZone))
  );
}

// src/mods/simian-space/views/factory/parts/board-config-form.ts
function renderBoardConfigForm(t, controls, handlers, canvasHeight) {
  const parsed = parseBoardUrl(controls.urlDraft);
  const hasDraft = controls.urlDraft.trim().length > 0;
  const isEditingExisting = controls.configuredUrl !== null;
  const isSameSavedConfig = parsed !== null && parsed.url === controls.configuredUrl && controls.machineDraft === controls.configuredMachine;
  const saveBlockedByLoad = controls.savingOrLoading && isSameSavedConfig;
  const saveDisabled = parsed === null || saveBlockedByLoad;
  const machineChoices = collectMachineChoices(controls);
  const budget = computeBoardConfigLayout(canvasHeight);
  const headerZone = div14().text_size(TEXT_SIZE.titleSm).font_semibold().text_color(t.text).truncate().child(isEditingExisting ? "Factory board settings" : "Configure factory board");
  const bodyZone = v_flex13().w_full().min_w(SPACE.s0).gap(SPACE.s12).child(
    div14().w_full().min_w(SPACE.s0).whitespace_normal().text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).child(
      "Reads a GitHub Projects v2 board with gh api graphql. Board settings and cached snapshots stay inside your Herdr home."
    )
  ).child(renderUrlField(t, controls, hasDraft, parsed?.url ?? null)).child(renderMachineSelector(t, controls, machineChoices, handlers));
  const footerZone = renderConfigFooter(
    t,
    controls,
    parsed !== null,
    saveBlockedByLoad,
    saveDisabled,
    handlers
  );
  return boardConfigCardLayout({
    t,
    budget,
    headerZone,
    bodyZone,
    footerZone
  });
}
function collectMachineChoices(controls) {
  const choices = [null];
  const seen = /* @__PURE__ */ new Set();
  for (const name of controls.availableMachines) {
    if (name.length > 0 && !seen.has(name)) {
      seen.add(name);
      choices.push(name);
    }
  }
  if (controls.machineDraft !== null && !seen.has(controls.machineDraft)) {
    choices.push(controls.machineDraft);
  }
  return choices;
}
function renderUrlField(t, controls, hasDraft, parsedUrl) {
  return v_flex13().w_full().min_w(SPACE.s0).gap(SPACE.s6).child(sectionEyebrow(t, "GitHub Project URL")).child(
    div14().id("factory-board-url-box").w_full().h(CONTROL.inputH).px(SPACE.s10).flex().items_center().bg(t.cardBg).border(RULE.hairline).border_color(hasDraft && parsedUrl === null ? t.error : t.borderStrong).text_size(TEXT_SIZE.bodyLg).text_color(t.text).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(controls.urlInput))
  ).child(
    div14().w_full().min_w(SPACE.s0).whitespace_normal().text_size(TEXT_SIZE.compact).text_color(hasDraft ? parsedUrl !== null ? t.working : t.error : t.textDim).child(
      !hasDraft ? "Accepts https://github.com/orgs/<login>/projects/<n> or https://github.com/users/<login>/projects/<n>." : parsedUrl !== null ? `Ready: ${parsedUrl} · Press Enter to save & load` : "Enter a valid GitHub org or user project URL (orgs/<login>/projects/<n> or users/<login>/projects/<n>)."
    )
  );
}
function renderMachineSelector(t, controls, machineChoices, handlers) {
  return v_flex13().w_full().min_w(SPACE.s0).gap(SPACE.s6).child(sectionEyebrow(t, "Run gh on machine")).child(
    h_flex12().w_full().flex_wrap().gap(SPACE.s6).children(
      machineChoices.map(
        (machine) => toggleChip(t, {
          id: `factory-cfg-machine-${machine ?? "local"}`,
          label: machine ?? "This machine",
          active: controls.machineDraft === machine,
          compact: true,
          onClick: (cx) => handlers.onSelectConfigMachine(machine, cx)
        })
      )
    )
  );
}
function renderConfigFooter(t, controls, hasValidUrl, saveBlockedByLoad, saveDisabled, handlers) {
  return h_flex12().w_full().items_center().gap(SPACE.s8).child(
    actionButton(t, {
      id: "factory-config-save",
      label: saveBlockedByLoad ? "Loading..." : "Save & load",
      active: !saveDisabled,
      disabled: saveDisabled,
      tooltip: !hasValidUrl ? "Enter a valid GitHub org or user project URL first" : `Save board and run gh on ${controls.machineDraft ?? "this machine"}`,
      onClick: (cx) => handlers.onSaveBoardConfig(cx)
    })
  ).when(
    controls.canCancel,
    (el) => el.child(
      actionButton(t, {
        id: "factory-config-cancel",
        label: "Cancel",
        onClick: (cx) => handlers.onCancelBoardConfig(cx)
      })
    )
  );
}

// src/mods/simian-space/views/factory/parts/ready-canvas.ts
import { h_flex as h_flex20 } from "gpui-base";
import { div as div21 } from "gpui-kit";

// src/mods/simian-space/model/format/station.ts
function formatOldestPlacement(oldestPlacedAtMs, cardCount, nowMs) {
  if (cardCount <= 0) return null;
  const age = formatShortAge(oldestPlacedAtMs, nowMs);
  return age !== null ? `Oldest placement ${age}` : "Oldest placement unknown";
}
function formatStationInspectorSubtitle(input) {
  const { boardName, cardCount, oldestPlacedAtMs, nowMs, unavailable } = input;
  if (unavailable) {
    return {
      text: "Unavailable on board",
      tooltip: `${boardName} · Unavailable on board`
    };
  }
  const countText = formatCountNoun(cardCount, "card", "cards");
  const oldest = formatOldestPlacement(oldestPlacedAtMs, cardCount, nowMs);
  const text = oldest !== null ? `${countText} · ${oldest}` : countText;
  return {
    text,
    tooltip: `${boardName} · ${text}`
  };
}
function summarizeStationMetrics(metrics) {
  const hasFlow = metrics.arrivals !== null && metrics.departures !== null;
  const hasRetries = metrics.retries !== null;
  const hasWaitShare = metrics.waitingShare !== null && metrics.waitingShare.trim().length > 0;
  const absent = [];
  if (!hasFlow) absent.push("flow");
  if (!hasRetries) absent.push("retries");
  if (!hasWaitShare) absent.push("wait share");
  return {
    hasFlow,
    hasRetries,
    hasWaitShare,
    hasAny: hasFlow || hasRetries || hasWaitShare,
    unavailableLine: formatUnavailableLine(absent)
  };
}
function formatStationMetricCells(metrics) {
  const summary = summarizeStationMetrics(metrics);
  const cells = [];
  if (summary.hasFlow) {
    cells.push({
      id: "flow",
      label: "Arrivals / exits",
      value: `${metrics.arrivals} / ${metrics.departures}`
    });
  }
  if (summary.hasRetries) {
    cells.push({
      id: "retries",
      label: "Retries",
      value: String(metrics.retries)
    });
  }
  if (summary.hasWaitShare) {
    cells.push({
      id: "wait-share",
      label: "Wait share",
      value: metrics.waitingShare ?? ""
    });
  }
  return cells;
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
        detail: "This board status has no blueprint match. Its role is unknown, so discrepancy checks are skipped."
      };
    case "blueprint-only":
      return {
        title: "UNAVAILABLE ON BOARD",
        detail: "This station is defined in the blueprint but has no matching column on the board."
      };
  }
}
function formatStationQueueSummary(input) {
  const { shown, total, familyActive, familyMatches } = input;
  if (familyActive && familyMatches === 0) {
    return shown === total ? `0 family matches · ${shown} shown` : `0 family matches · ${shown} of ${total} shown`;
  }
  return `${shown} of ${total} shown`;
}
var KNOWN_EXIT_EVENTS = /* @__PURE__ */ new Map([
  ["AGENT_FAILED", "Agent failed"],
  ["ALL_CHILDREN_CLOSED", "All children closed"],
  ["APPRAISED", "Appraised"],
  ["APPRAISER_DISPATCHED", "Appraiser dispatched"],
  ["BASE_MOVED_WHILE_WAITING", "Base moved while waiting"],
  ["BLOCKER_CLOSED", "Blocker closed"],
  ["BLOCKER_OPENED", "Blocker opened"],
  ["BOUNDARY_REFUSED", "Boundary refused"],
  ["CAP_REACHED", "Cap reached"],
  ["CAUGHT_UP", "Caught up"],
  ["CHECKS", "Checks"],
  ["CLAIM_EXPIRED", "Claim expired"],
  ["CLAIM_RELEASED", "Claim released"],
  ["CODED", "Coded"],
  ["CONFIRMED", "Confirmed"],
  ["CONFLICT", "Conflict"],
  ["CUT_CONFIRMED", "Cut confirmed"],
  ["CUT_DISPUTED", "Cut disputed"],
  ["CUT_PROPOSED", "Cut proposed"],
  ["DISPATCHED", "Dispatched"],
  ["DISPUTED", "Disputed"],
  ["FINGERPRINT_CHANGED", "Fingerprint changed"],
  ["FRONT_OF_QUEUE", "Front of queue"],
  ["HEAD_MOVED", "Head moved"],
  ["HOLD_REMOVED", "Hold removed"],
  ["ISSUE_CHANGED_UNDER_REVIEW", "Issue changed under review"],
  ["KNIFE_DISPATCHED", "Knife dispatched"],
  ["KNIFE_VERDICT", "Knife verdict"],
  ["LANDED_BY_HAND", "Landed by hand"],
  ["LINE_GAVE_UP", "Line gave up"],
  ["MERGED", "Merged"],
  ["MERGE_UNREPORTED", "Merge unreported"],
  ["OPINION_CONFIRMED", "Opinion confirmed"],
  ["PANEL_HOLD", "Panel hold"],
  ["PANEL_PROCEED", "Panel proceed"],
  ["PAUSED_BY_TRUNK", "Paused by trunk"],
  ["PAUSE_LIFTED", "Pause lifted"],
  ["PERSON_DISPATCHED", "Person dispatched"],
  ["PROOF_ONLY", "Proof only"],
  ["PROOF_REFUSED", "Proof refused"],
  ["PROVED", "Proved"],
  ["PR_READY", "PR ready"],
  ["PR_TO_DRAFT", "PR to draft"],
  ["REDRIVEN", "Redriven"],
  ["REOPENED", "Reopened"],
  ["RESUMED", "Resumed"],
  ["REVIEWED", "Reviewed"],
  ["REVIEWER_DISPATCHED", "Reviewer dispatched"],
  ["REVISITED", "Revisited"],
  ["ROLLED_UP", "Rolled up"],
  ["RUN_DIED", "Run died"],
  ["SMOKE", "Smoke"],
  ["SPAWN_COMPLETE", "Spawn complete"],
  ["TRIAGED", "Triaged"],
  ["UNDECLARED_WORK", "Undeclared work"],
  ["WALKED", "Walked"],
  ["WORKER_VERDICT", "Worker verdict"],
  ["always", "Always"]
]);
var KNOWN_EXIT_GUARDS = /* @__PURE__ */ new Map([
  ["applyingRecord", "applying record"],
  ["appraisalsUnderCap", "appraisals under cap"],
  ["approvalStandsAtHead", "approval stands at head"],
  ["attemptsUnderCap", "attempts under cap"],
  ["behindBase", "behind base"],
  ["blockerCompleted", "blocker completed"],
  ["blockerOpen", "blocker open"],
  ["carveRoundsUnderCap", "carve rounds under cap"],
  ["carvesUnderCap", "carves under cap"],
  ["checksGreen", "checks green"],
  ["childlessRecord", "childless record"],
  ["closeByAppraiser", "appraiser proposed closure"],
  ["closeByWorker", "worker proposed closure"],
  ["closesUnconfirmed", "no confirmation required"],
  ["deadClaim", "dead claim"],
  ["decisionDesignObjection", "design objection"],
  ["decisionGatherMore", "gather more evidence"],
  ["decisionMerge", "merge decision"],
  ["decisionOversize", "oversize decision"],
  ["decisionRerunReviewer", "rerun reviewer"],
  ["decisionResolveConflict", "resolve conflict"],
  ["decisionRetry", "retry"],
  ["draftPr", "draft PR"],
  ["firstCarving", "first carving"],
  ["firstDisputedClose", "first disputed close"],
  ["foreignClaimLive", "foreign claim live"],
  ["hasOpenParent", "has open parent"],
  ["isTrunk", "is trunk"],
  ["issueClosed", "issue closed"],
  ["issueClosedByMerge", "issue closed by merge"],
  ["labelDeliberating", "deliberating label"],
  ["labelDlqAppraise", "appraisal DLQ label"],
  ["labelDlqCarve", "carve DLQ label"],
  ["labelDlqLand", "landing DLQ label"],
  ["labelDlqReview", "review DLQ label"],
  ["labelDlqWork", "work DLQ label"],
  ["labelNeedsDecision", "needs decision label"],
  ["labelNeedsHuman", "needs human label"],
  ["labelParked", "parked label"],
  ["lineActive", "line active"],
  ["liveRecord", "live record"],
  ["movementOutsideClosure", "movement outside closure"],
  ["netChangeIntact", "net change intact"],
  ["noOpenPr", "no open PR"],
  ["noVerdictYet", "no verdict yet"],
  ["nothingRemains", "nothing remains"],
  ["openChild", "open child"],
  ["oversizedNoRecord", "oversized without record"],
  ["ownClaimLive", "own claim live"],
  ["panelAvailable", "panel available"],
  ["panelStale", "panel stale"],
  ["panelsUnderCap", "panels under cap"],
  ["pausedByAncestor", "paused by ancestor"],
  ["prExists", "PR exists"],
  ["prMergedIssueOpen", "PR merged, issue open"],
  ["readyPr", "ready PR"],
  ["redrivesUnderCap", "redrives under cap"],
  ["refreshesUnderCap", "refreshes under cap"],
  ["releasedLabel", "released label"],
  ["resuming", "resuming"],
  ["reviewRoundsUnderCap", "review rounds under cap"],
  ["sizedOverCeiling", "sized over ceiling"],
  ["sizedWithinCeiling", "sized within ceiling"],
  ["smokeConfigured", "smoke configured"],
  ["smokePassed", "smoke passed"],
  ["standingVerdictGatherMore", "standing gather-more verdict"],
  ["standingVerdictMerge", "standing merge verdict"],
  ["standingVerdictRejection", "standing rejection verdict"],
  ["trunkFingerprintMoved", "trunk fingerprint moved"],
  ["trustedVerdict", "trusted verdict"],
  ["verdictAmend", "amend verdict"],
  ["verdictExhausted", "exhausted verdict"],
  ["verdictIndivisible", "indivisible"],
  ["verdictIsClose", "close verdict"],
  ["verdictMerge", "merge verdict"],
  ["verdictNeedsDecision", "needs decision"],
  ["verdictNeedsHuman", "needs human"],
  ["verdictNothingLeft", "nothing left"],
  ["verdictOutOfBandOverCeiling", "out of band over ceiling"],
  ["verdictQuestion", "question verdict"],
  ["verdictSmallEnough", "small enough"],
  ["verdictStillGood", "still good"],
  ["verdictTooUncertain", "too uncertain"],
  ["walkPassed", "walk passed"]
]);
function humanizeGuardExpression(guardExpr) {
  const tokens = guardExpr.trim().split(/\s+(and|or)\s+/);
  if (tokens.length === 0) return null;
  const atoms = [];
  const ops = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === void 0) return null;
    if (i % 2 === 0) {
      const worded = KNOWN_EXIT_GUARDS.get(token);
      if (worded === void 0) return null;
      atoms.push(worded);
    } else {
      if (token !== "and" && token !== "or") return null;
      ops.push(token);
    }
  }
  if (atoms.length === 1) return atoms[0] ?? null;
  if (ops.every((op) => op === "and")) {
    return atoms.length === 2 ? `${atoms[0]} and ${atoms[1]}` : atoms.join(", ");
  }
  if (ops.every((op) => op === "or")) {
    return atoms.join(" or ");
  }
  let out = atoms[0] ?? "";
  for (let i = 0; i < ops.length; i += 1) {
    out += ` ${ops[i]} ${atoms[i + 1]}`;
  }
  return out;
}
function formatExitCondition(condition) {
  const trimmed = condition.trim();
  if (trimmed.length === 0) return condition;
  const match = /^([A-Za-z0-9_]+)(?:\s*\(([^()]+)\))?$/.exec(trimmed);
  if (!match) return condition;
  const eventCode = match[1];
  if (eventCode === void 0) return condition;
  const eventLabel = KNOWN_EXIT_EVENTS.get(eventCode);
  if (eventLabel === void 0) return condition;
  const guardExpr = match[2];
  if (guardExpr === void 0) {
    return eventLabel;
  }
  const guardLabel = humanizeGuardExpression(guardExpr);
  if (guardLabel === null) {
    return condition;
  }
  return `${eventLabel} · ${guardLabel}`;
}
function formatExitConditionTooltip(condition) {
  const worded = formatExitCondition(condition);
  return worded === condition ? condition : `${worded}
${condition}`;
}

// src/mods/simian-space/views/factory/stations/phase-block.ts
import { h_flex as h_flex15, v_flex as v_flex14 } from "gpui-base";
import { div as div17 } from "gpui-kit";

// src/mods/simian-space/views/factory/stations/station-card.ts
import { h_flex as h_flex14 } from "gpui-base";
import { div as div16 } from "gpui-kit";

// src/mods/simian-space/views/factory/stations/inline-glyphs.ts
import { h_flex as h_flex13 } from "gpui-base";
import { div as div15 } from "gpui-kit";

// src/mods/simian-space/model/format/card.ts
function formatCardNumber(num, itemType) {
  if (num !== null) return `#${num}`;
  if (itemType === "redacted") return "Not visible";
  if (itemType === "draft") return "Draft";
  return "Unnumbered";
}
function formatCardHeaderTitle(num, itemType) {
  if (num !== null) {
    return itemType === "pull-request" ? `PR #${num}` : `#${num}`;
  }
  if (itemType === "redacted") return "Not visible";
  if (itemType === "draft") return "Draft";
  return itemType === "pull-request" ? "PR" : "Unnumbered";
}
function shouldHideQueueCardPrefix(card) {
  if (card.number !== null) return false;
  const lower = card.title.trim().toLowerCase();
  if (card.itemType === "redacted") {
    return lower.startsWith("not visible");
  }
  if (card.itemType === "draft") {
    return lower.startsWith("draft");
  }
  return false;
}
function formatCardRowTooltip(card, refLabel) {
  const title = card.title.trim();
  const ref = refLabel.trim();
  if (title.length === 0) return ref;
  if (ref.length === 0 || shouldHideQueueCardPrefix(card)) {
    return title;
  }
  return `${ref} · ${title}`;
}
function formatCardFlagTag(flag) {
  switch (flag) {
    case "discrepancy":
      return "discrepancy";
    case "decision":
      return "needs a decision";
    case "dead-letter":
      return "dead letter";
    case null:
      return null;
  }
}
var CARD_AGENT_UNAVAILABLE_TOOLTIP = "Agent link unavailable in this version";
function formatUnclassifiedTrayHeading(count) {
  return `Unclassified · ${formatCountNoun(count, "card", "cards")} with no matching station`;
}
function formatCardRepository(card) {
  if (card.repository !== null && card.repository.trim().length > 0) {
    return card.repository;
  }
  if (card.itemType === "draft") {
    return "No repository";
  }
  return "Not reported";
}
function summarizeCardExecutionFields(card) {
  const seat = card.seatLabel !== null && card.seatLabel.trim().length > 0 ? card.seatLabel : null;
  const worktree = card.worktreePath !== null && card.worktreePath.trim().length > 0 ? card.worktreePath : null;
  const absent = [];
  if (seat === null) absent.push("seat");
  if (worktree === null) absent.push("worktree");
  return {
    seat,
    worktree,
    unavailableLine: formatUnavailableLine(absent)
  };
}
function formatCardPullRequest(card) {
  if (card.prNumber !== null) {
    return { text: `#${card.prNumber}`, muted: false };
  }
  if (card.itemType === "issue") {
    return { text: "None linked", muted: true };
  }
  if (card.itemType === "redacted") {
    return { text: "Unknown", muted: true };
  }
  return { text: "Not applicable", muted: true };
}

// src/mods/simian-space/views/factory/stations/inline-glyphs.ts
function renderInlineCardGlyphs(t, factoryId, stationId, shown, remainder, opts) {
  return h_flex13().items_center().gap(SPACE.s2).children(shown.map((card) => renderCardGlyph(t, factoryId, stationId, card, opts))).when(
    remainder > 0,
    (el) => el.child(
      div15().pl(SPACE.s2).text_size(TEXT_SIZE.tag).text_color(t.textDim).child(`+${remainder}`)
    )
  );
}
function renderCardGlyph(t, factoryId, stationId, card, opts) {
  const meta = ISSUE_KIND_PRESENTATION[card.kind];
  const selected = opts.selectedCardId === card.id;
  const inFamily = opts.familyCardIds?.has(card.id) ?? false;
  const dimmed = opts.familyCardIds !== null && !inFamily;
  const color = toneColor(t, factoryCardTone(card, inFamily));
  const refLabel = card.number !== null ? formatCardRefLabel(
    card.repository !== null ? `${card.repository}#${card.number}` : `#${card.number}`,
    card.repository,
    opts.ambiguousNumbers
  ) : formatCardNumber(card.number, card.itemType);
  const flagTag = formatCardFlagTag(card.flag);
  const baseTip = formatCardRowTooltip(card, refLabel);
  const tip = `${baseTip}${flagTag !== null ? ` (${flagTag})` : ""}`;
  const glyph = div15().id(`fg-${card.id}`).w(card.isParent ? CONTROL.buttonSmH : CONTROL.glyphSlotW).h(CONTROL.glyphSlotH).flex().items_center().justify_center().text_size(TEXT_SIZE.compact).text_color(color).cursor_pointer().tooltip(tip).when(inFamily, (el) => el.bg(t.familyFill)).when(selected && !inFamily, (el) => el.bg(t.cyanFill)).when(selected, (el) => el.border(RULE.hairline).border_color(t.cyan)).when(dimmed, (el) => el.opacity(OPACITY.dimmed)).hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    opts.onSelectIssue(factoryId, card.id, stationId, cx);
  }).child(meta.glyph);
  if (card.isParent) {
    glyph.gap(SPACE.s1).child(div15().text_size(TEXT_SIZE.micro).text_color(t.link).child("⑂"));
  }
  return glyph;
}

// src/mods/simian-space/views/factory/stations/station-card.ts
function renderStationRow(props2) {
  const { t, factory, station, view, selection, family, nowMs, handlers } = props2;
  const cards = view?.cards ?? [];
  const hasFamilyMatch = family !== null && view !== void 0 && (view.familyCount > 0 || view.hasParent);
  const isSelected = selection.kind === "station" && selection.stationId === station.id;
  const isUnavailable = station.presence === "blueprint-only";
  const oldestPlacement = !isUnavailable ? formatOldestPlacement(station.oldestPlacedAtMs, cards.length, nowMs) : null;
  const rowEl = h_flex14().id(`station-${station.id}`).w_full().h(STATION_ROW_H).flex_none().px(SPACE.s10).items_center().justify_between().gap(SPACE.s6).cursor_pointer().when(isSelected, (row) => row.bg(t.cyanFill).border_l(RULE.accent).border_color(t.cyan)).when(
    !isSelected && hasFamilyMatch,
    (row) => row.border_l(RULE.accent).border_color(t.familyHighlight)
  ).when(
    !(isSelected || hasFamilyMatch),
    (row) => row.border_l(RULE.accent).border_color(t.transparent)
  ).hover((s) => isSelected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    handlers.onSelectStation(factory.id, station.id, cx);
  }).child(renderStationIdentity(t, station, isSelected, isUnavailable)).child(renderStationMetrics(props2, isUnavailable));
  return withTooltip(
    rowEl,
    oldestPlacement !== null ? `${station.code} · ${station.label} · ${oldestPlacement}` : null
  );
}
function renderEmptyStationStrip(t, factoryId, emptyStations, onSelectStation) {
  return h_flex14().w_full().h(EMPTY_STRIP_H).flex_none().px(SPACE.s10).gap(SPACE.s6).items_center().overflow_hidden().child(div16().flex_none().text_size(TEXT_SIZE.caption).text_color(t.textDim).child("Empty")).children(
    emptyStations.map(
      (st) => div16().id(`station-${st.id}`).flex_none().px(SPACE.s5).py(SPACE.s1).bg(t.cardBg).border(RULE.hairline).border_color(t.hairline).text_size(TEXT_SIZE.tag).text_color(t.textDim).cursor_pointer().tooltip(`${st.code} · ${st.label} (Empty)`).hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text)).on_click((_e, cx) => {
        cx.stop_propagation();
        onSelectStation(factoryId, st.id, cx);
      }).child(st.code)
    )
  );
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
    case "unknown":
      return t.text;
  }
}
function renderStationIdentity(t, station, isSelected, isUnavailable) {
  const isBoardOnly = station.presence === "board-only";
  const isSubdued = station.role === "parked" || isUnavailable;
  return h_flex14().items_center().gap(SPACE.s6).min_w(SPACE.s0).flex_1().child(div16().flex_none().text_size(TEXT_SIZE.tag).text_color(t.textDim).child(station.code)).child(
    div16().text_size(TEXT_SIZE.body).text_color(isSelected ? t.cyan : isSubdued ? t.textDim : t.text).truncate().child(station.label)
  ).when(
    isBoardOnly,
    (left) => left.child(
      div16().flex_none().px(SPACE.s4).py(SPACE.s1).bg(t.cardBg).border(RULE.hairline).border_color(t.borderStrong).text_size(TEXT_SIZE.micro).font_semibold().text_color(t.textMuted).child("board-only")
    )
  );
}
function renderStationMetrics(props2, isUnavailable) {
  const { t, factory, fIdx, station, view, selectedCardId, familyCardIds, handlers } = props2;
  const cards = view?.cards ?? [];
  const shown = view?.shown ?? [];
  const remainder = view?.remainder ?? 0;
  const discrepancies = view?.discrepancies ?? 0;
  return h_flex14().flex_none().items_center().gap(SPACE.s6).when(
    isUnavailable,
    (right) => right.child(
      emptyState(t, { variant: "inline", size: "xs", tone: "dim", title: "Unavailable" })
    )
  ).when(
    !isUnavailable && cards.length === 0,
    (right) => right.child(emptyState(t, { variant: "inline", size: "xs", tone: "dim", title: "Empty" }))
  ).when(
    !isUnavailable && cards.length > 0,
    (right) => right.when(
      shown.length > 0,
      (g) => g.child(
        renderInlineCardGlyphs(t, factory.id, station.id, shown, remainder, {
          selectedCardId,
          familyCardIds,
          ambiguousNumbers: fIdx?.ambiguousNumbers,
          onSelectIssue: handlers.onSelectIssue
        })
      )
    ).when(
      discrepancies > 0,
      (d) => d.child(
        div16().text_size(TEXT_SIZE.tag).font_semibold().text_color(t.discrepancy).child(`◆${discrepancies}`)
      )
    ).child(
      div16().text_size(TEXT_SIZE.body).font_semibold().text_color(stationCountColor(t, station)).child(String(cards.length))
    )
  );
}

// src/mods/simian-space/views/factory/stations/phase-block.ts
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
    nowMs,
    handlers
  } = props2;
  const { allUnavailable, fullStations, emptyStations } = partitionPhaseStations(
    stations,
    fIdx?.cardsByStation,
    selection,
    family
  );
  const selectedCardId = selection.kind === "card" ? selection.cardId : null;
  const summary = summarizePhaseStations(props2, selectedCardId);
  const deadLetter = isDeadLetterPhase(phase.id);
  const colors = resolvePhaseColors(
    t,
    summary,
    deadLetter,
    isDecisionOrWaitPhase(phase.id),
    allUnavailable,
    focusedPhase,
    family !== null
  );
  const familyBadgeText = family !== null ? formatFamilyBadgeText(summary.phaseHasParent, summary.phaseFamilyTotal) : null;
  const showBody = !(collapsed || allUnavailable) && stations.length > 0;
  return v_flex14().absolute().left(box.left).top(box.top).w(box.width).h(box.height).overflow_hidden().bg(t.panelDenseBg).border(RULE.hairline).border_color(colors.border).child(
    renderPhaseHeader(
      props2,
      colors,
      summary.phaseTotal,
      familyBadgeText,
      deadLetter,
      allUnavailable,
      showBody
    )
  ).when(
    showBody,
    (el) => el.child(
      v_flex14().w_full().py(SPACE.s4).children(
        fullStations.map(
          (station) => renderStationRow({
            t,
            factory,
            fIdx,
            station,
            view: summary.viewByStationId.get(station.id),
            selection,
            selectedCardId,
            family,
            familyCardIds,
            nowMs,
            handlers
          })
        )
      ).when(
        emptyStations.length > 0,
        (body) => body.child(
          renderEmptyStationStrip(t, factory.id, emptyStations, handlers.onSelectStation)
        )
      )
    )
  );
}
function isDeadLetterPhase(phaseId) {
  return phaseId === "phase-dead-letters" || phaseId === "phase-dlq";
}
function isDecisionOrWaitPhase(phaseId) {
  return phaseId === "phase-human" || phaseId === "phase-waits" || phaseId === "phase-parked";
}
function summarizePhaseStations(props2, selectedCardId) {
  const { factory, fIdx, stations, box, selection, family } = props2;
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
  return { selectedInPhase, phaseTotal, phaseFamilyTotal, phaseHasParent, viewByStationId };
}
function resolvePhaseColors(t, summary, deadLetter, decisionOrWait, allUnavailable, focusedPhase, familyActive) {
  const hasFamilyInPhase = familyActive && (summary.phaseFamilyTotal > 0 || summary.phaseHasParent);
  const border = summary.selectedInPhase || focusedPhase ? t.cyan : hasFamilyInPhase ? t.familyHighlight : allUnavailable ? t.hairline : deadLetter ? t.discrepancy : decisionOrWait ? t.decision : t.borderStrong;
  const title = allUnavailable ? t.textDim : summary.selectedInPhase || focusedPhase ? t.cyan : deadLetter ? t.discrepancy : decisionOrWait ? t.decision : t.textMuted;
  const total = summary.phaseTotal === 0 ? t.textDim : deadLetter ? t.discrepancy : decisionOrWait ? t.decision : t.text;
  return { border, title, total };
}
function renderPhaseHeader(props2, colors, phaseTotal, familyBadgeText, deadLetter, allUnavailable, showBody) {
  const { t, factory, phase, stations, collapsed, focusedPhase, handlers } = props2;
  return h_flex15().id(`phase-header-${phase.id}`).w_full().h(PHASE_HEADER_H).flex_none().px(SPACE.s10).gap(SPACE.s6).items_center().justify_between().cursor_pointer().when(deadLetter, (el) => el.tooltip("Dead letters")).when(showBody, (el) => el.border_b(RULE.hairline).border_color(t.hairline)).hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    const firstStation = stations[0];
    if (allUnavailable && firstStation !== void 0) {
      handlers.onSelectStation(factory.id, firstStation.id, cx);
      return;
    }
    handlers.onTogglePhase(phase.id, cx);
  }).child(
    h_flex15().items_center().gap(SPACE.s6).min_w(SPACE.s0).when(
      !allUnavailable,
      (el) => el.child(
        div17().flex_none().text_size(TEXT_SIZE.caption).text_color(t.textDim).child(collapsed ? "▸" : "▾")
      )
    ).child(
      div17().text_size(TEXT_SIZE.compact).font_semibold().text_color(colors.title).truncate().child(phase.label.toUpperCase())
    )
  ).child(
    h_flex15().items_center().gap(SPACE.s6).flex_none().when(
      familyBadgeText !== null,
      (el) => el.child(
        div17().px(SPACE.s5).py(SPACE.s1).bg(t.familyFill).border(RULE.hairline).border_color(t.familyHighlight).text_size(TEXT_SIZE.tag).font_semibold().text_color(t.familyHighlight).child(familyBadgeText ?? "")
      )
    ).when(
      !allUnavailable,
      (el) => el.child(renderPhaseFocusButton(t, phase, focusedPhase, handlers.onFocusPhase))
    ).child(
      allUnavailable ? emptyState(t, { variant: "inline", size: "sm", tone: "dim", title: "Unavailable" }) : div17().text_size(TEXT_SIZE.lead).font_semibold().text_color(colors.total).child(String(phaseTotal))
    )
  );
}
function renderPhaseFocusButton(t, phase, focusedPhase, onFocusPhase) {
  return div17().id(`phase-focus-${phase.id}`).px(SPACE.s5).py(SPACE.s1).bg(focusedPhase ? t.cyanFill : t.panelBg).border(RULE.hairline).border_color(focusedPhase ? t.cyan : t.hairline).text_size(TEXT_SIZE.mini).font_medium().text_color(focusedPhase ? t.cyan : t.textDim).cursor_pointer().tooltip(
    focusedPhase ? "Clear phase route focus (Esc)" : `Show all outgoing routes from ${phase.label}`
  ).hover((s) => s.border_color(t.cyan).text_color(t.cyan).bg(t.cyanFill)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => {
    cx.stop_propagation();
    onFocusPhase(phase.id, cx);
  }).child("Exits");
}

// src/mods/simian-space/views/factory/stations/unclassified-tray.ts
import { h_flex as h_flex17, v_flex as v_flex15 } from "gpui-base";
import { div as div19 } from "gpui-kit";

// src/mods/simian-space/marks/issue-chip.ts
import { h_flex as h_flex16 } from "gpui-base";
import { div as div18 } from "gpui-kit";
function issueGlyphChip(t, issue, options) {
  const meta = ISSUE_KIND_PRESENTATION[issue.kind];
  const color = toneColor(t, factoryCardTone(issue, options.highlighted));
  const bg = options.selected ? t.cyanFill : options.highlighted ? t.familyFill : t.cardBg;
  const border = options.selected ? t.cyan : options.highlighted ? t.familyHighlight : issue.discrepancy !== null ? t.discrepancy : issue.flag !== null ? t.cardFlag : t.hairline;
  const refLabel = issue.number !== null ? formatCardRefLabel(
    issue.repository !== null ? `${issue.repository}#${issue.number}` : `#${issue.number}`,
    issue.repository,
    options.ambiguousNumbers
  ) : formatCardNumber(issue.number, issue.itemType);
  const flagTag = formatCardFlagTag(issue.flag);
  const metaSuffix = `${meta.label}${issue.kindSource !== null ? ` · ${issue.kindSource}` : ""}${flagTag !== null ? ` · ${flagTag}` : ""}`;
  return h_flex16().id(`glyph-${issue.id}`).h(20).px(5).gap(3).items_center().bg(bg).border(1).border_color(border).text_size(11).text_color(color).cursor_pointer().when(options.dimmed, (el) => el.opacity(0.28)).hover((s) => s.border_color(t.cyan).bg(t.hoverBg)).tooltip(`${refLabel} ${issue.title} (${metaSuffix})`).on_click((_e, cx) => {
    cx.stop_propagation();
    options.onClick(cx);
  }).child(meta.glyph).when(issue.isParent, (el) => el.child(div18().text_size(9.5).text_color(t.link).child("⑂")));
}

// src/mods/simian-space/model/select/subtree.ts
function summarizeHelpersBelow(bodyId, index) {
  return index.helperSummaryByBody.get(bodyId) ?? EMPTY_HELPER_SUMMARY;
}
function hasWaitingInSubtree(body, index) {
  if (body.status === "blocked") return true;
  const summary = index.helperSummaryByBody.get(body.id);
  return summary !== void 0 && summary.blocked.length > 0;
}

// src/mods/simian-space/model/select/sample.ts
function sampleWithPriority(items, limit, isPriority, options) {
  const cap = Math.max(0, Math.floor(limit));
  if (cap === 0 || items.length === 0) {
    return { shown: [], remainder: items.length };
  }
  const keptIndices = /* @__PURE__ */ new Set();
  const regularIndices = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item === void 0) continue;
    if (options?.isSelected?.(item) === true || isPriority(item)) {
      keptIndices.add(i);
    } else {
      regularIndices.push(i);
    }
  }
  for (const idx of regularIndices) {
    if (keptIndices.size >= cap) break;
    keptIndices.add(idx);
  }
  const shown = [];
  for (let i = 0; i < items.length; i += 1) {
    if (!keptIndices.has(i)) continue;
    const item = items[i];
    if (item !== void 0) shown.push(item);
  }
  return {
    shown,
    remainder: items.length - shown.length
  };
}
function sampleBodiesWithCap(bodies, limit, selectedBodyId, index) {
  return sampleWithPriority(
    bodies,
    limit,
    (body) => body.status === "blocked" || body.status === "error" || index !== void 0 && hasWaitingInSubtree(body, index),
    {
      isSelected: (body) => selectedBodyId !== null && body.id === selectedBodyId
    }
  );
}

// src/mods/simian-space/views/factory/stations/unclassified-tray.ts
var UNCLASSIFIED_CHIP_LIMIT = 16;
function renderUnclassifiedTray(t, factory, unclassifiedCards, opts) {
  const { shown, remainder } = sampleWithPriority(
    unclassifiedCards,
    UNCLASSIFIED_CHIP_LIMIT,
    (card) => opts.familyCardIds?.has(card.id) ?? false,
    { isSelected: (card) => opts.selectedCardId !== null && card.id === opts.selectedCardId }
  );
  return v_flex15().id(`station-unclassified-${factory.id}`).w_full().bg(t.panelBg).border(opts.selected ? RULE.strong : RULE.hairline).border_color(opts.selected ? t.cyan : t.discrepancy).p(SPACE.s10).gap(SPACE.s8).cursor_pointer().hover((s) => s.bg(t.panelDenseBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    opts.handlers.onSelectUnclassified(factory.id, cx);
  }).child(renderTrayHeader(t, factory.id, unclassifiedCards.length, opts)).child(renderTrayChips(t, factory.id, shown, remainder, opts));
}
function renderTrayHeader(t, factoryId, count, opts) {
  return h_flex17().w_full().items_center().justify_between().gap(SPACE.s8).child(
    div19().text_size(TEXT_SIZE.body).font_semibold().text_color(t.discrepancy).child(formatUnclassifiedTrayHeading(count))
  ).child(
    div19().id(`inspect-unclassified-${factoryId}`).flex_none().px(SPACE.s8).py(SPACE.s2).border(RULE.hairline).border_color(opts.selected ? t.cyan : t.hairline).text_size(TEXT_SIZE.caption).text_color(opts.selected ? t.cyan : t.textMuted).cursor_pointer().hover((s) => s.border_color(t.borderStrong).text_color(t.text)).on_click((_e, cx) => {
      cx.stop_propagation();
      opts.handlers.onSelectUnclassified(factoryId, cx);
    }).child("Inspect tray")
  );
}
function renderTrayChips(t, factoryId, shown, remainder, opts) {
  return h_flex17().w_full().flex_wrap().gap(SPACE.s6).children(
    shown.map((card) => {
      const inFamily = opts.familyCardIds?.has(card.id) ?? false;
      return issueGlyphChip(t, card, {
        highlighted: inFamily,
        dimmed: opts.familyCardIds !== null && !inFamily,
        selected: opts.selectedCardId === card.id,
        ambiguousNumbers: opts.ambiguousNumbers,
        onClick: (cx) => opts.handlers.onSelectIssue(factoryId, card.id, null, cx)
      });
    })
  ).when(
    remainder > 0,
    (el) => el.child(
      div19().id(`unclassified-more-${factoryId}`).px(SPACE.s5).h(CONTROL.chipH).flex().items_center().bg(t.panelDenseBg).border(RULE.hairline).border_color(t.hairline).text_size(TEXT_SIZE.caption).text_color(t.link).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.hoverBg)).on_click((_e, cx) => {
        cx.stop_propagation();
        opts.handlers.onSelectUnclassified(factoryId, cx);
      }).child(`+${remainder}`)
    )
  );
}

// src/mods/simian-space/views/factory/parts/branch-tabs.ts
import { h_flex as h_flex18 } from "gpui-base";
function renderBranchTabs(t, factory, family, narrowBranch, onSelectBranch) {
  const branchSummary = summarizeNarrowBranches(factory, family);
  const branchBadge = (id, text) => text !== null ? {
    id,
    text,
    color: t.familyHighlight,
    fill: t.familyFill,
    border: t.familyHighlight
  } : null;
  return h_flex18().w_full().flex_wrap().items_center().gap(SPACE.s8).child(
    toggleChip(t, {
      id: "branch-tab-delivery",
      label: branchSummary.delivery.label,
      tooltip: branchSummary.delivery.tooltip,
      badge: branchBadge("branch-tab-delivery-family", branchSummary.delivery.familyBadge),
      active: narrowBranch === "delivery",
      compact: true,
      onClick: (cx) => onSelectBranch("delivery", cx)
    })
  ).child(
    toggleChip(t, {
      id: "branch-tab-carving",
      label: branchSummary.carving.label,
      badge: branchBadge("branch-tab-carving-family", branchSummary.carving.familyBadge),
      active: narrowBranch === "carving",
      compact: true,
      onClick: (cx) => onSelectBranch("carving", cx)
    })
  ).child(
    toggleChip(t, {
      id: "branch-tab-decisions",
      label: branchSummary.decisions.label,
      tooltip: branchSummary.decisions.tooltip,
      badge: branchBadge("branch-tab-decisions-family", branchSummary.decisions.familyBadge),
      active: narrowBranch === "decisions",
      compact: true,
      onClick: (cx) => onSelectBranch("decisions", cx)
    })
  );
}

// src/mods/simian-space/views/factory/parts/connectors.ts
import { PathBuilder } from "gpui-kit";
var CONNECTOR_STROKE_W = 1.5;
var ARROW_LEN = 6;
var ARROW_HALF_W = 4;
var REWORK_DASH_PATTERN = [6, 4];
function renderDiagramConnectors(t, routes, edgeByKey, phaseById, focused) {
  const solidByColor = /* @__PURE__ */ new Map();
  const dashedByColor = /* @__PURE__ */ new Map();
  for (const route of routes) {
    const edge = edgeByKey.get(`${route.from}->${route.to}`);
    const color = routeColor(t, route, edge, phaseById, focused);
    const targetMap = edge?.rework === true ? dashedByColor : solidByColor;
    const bucket = targetMap.get(color);
    if (bucket !== void 0) {
      bucket.push(route);
    } else {
      targetMap.set(color, [route]);
    }
  }
  return [...paintSolidGroups(solidByColor), ...paintDashedGroups(dashedByColor)];
}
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
function appendRouteSegment(linePath, arrowPath, route) {
  const first = route.points[0];
  const end = route.points.at(-1);
  const prior = route.points.at(-2);
  if (!(first && end && prior)) return false;
  linePath.move_to(first[0], first[1]);
  for (const [x2, y2] of route.points.slice(1)) {
    linePath.line_to(x2, y2);
  }
  const [x, y] = end;
  const dx = Math.sign(x - prior[0]);
  const dy = Math.sign(y - prior[1]);
  arrowPath.move_to(x - dx * ARROW_LEN + dy * ARROW_HALF_W, y - dy * ARROW_LEN + dx * ARROW_HALF_W).line_to(x, y).line_to(x - dx * ARROW_LEN - dy * ARROW_HALF_W, y - dy * ARROW_LEN - dx * ARROW_HALF_W);
  return true;
}
function paintSolidGroups(solidByColor) {
  const layers = [];
  for (const [color, group] of solidByColor.entries()) {
    const path = PathBuilder.stroke(CONNECTOR_STROKE_W);
    let hasSegment = false;
    for (const route of group) {
      if (appendRouteSegment(path, path, route)) {
        hasSegment = true;
      }
    }
    if (hasSegment) {
      layers.push(globalThis.window.paint_path(path.build(), color).absolute().inset_0());
    }
  }
  return layers;
}
function paintDashedGroups(dashedByColor) {
  const layers = [];
  for (const [color, group] of dashedByColor.entries()) {
    const dashedPath = PathBuilder.stroke(CONNECTOR_STROKE_W).dash_array([...REWORK_DASH_PATTERN]);
    const arrowPath = PathBuilder.stroke(CONNECTOR_STROKE_W);
    let hasSegment = false;
    for (const route of group) {
      if (appendRouteSegment(dashedPath, arrowPath, route)) {
        hasSegment = true;
      }
    }
    if (hasSegment) {
      layers.push(globalThis.window.paint_path(dashedPath.build(), color).absolute().inset_0());
      layers.push(globalThis.window.paint_path(arrowPath.build(), color).absolute().inset_0());
    }
  }
  return layers;
}

// src/mods/simian-space/views/factory/parts/legend.ts
import { h_flex as h_flex19, v_flex as v_flex16 } from "gpui-base";
import { div as div20 } from "gpui-kit";
function renderFactoryLegendBar(t, factory) {
  return v_flex16().w_full().gap(SPACE.s8).pt(SPACE.s4).child(separator(t)).child(
    h_flex19().w_full().flex_wrap().items_center().justify_between().gap(SPACE.s10).child(renderFactoryLegend(t)).child(
      div20().text_size(TEXT_SIZE.caption).text_color(factory.blueprintMismatchNote !== null ? t.decision : t.textDim).truncate().child(factory.blueprintMismatchNote ?? factory.blueprintVersion)
    )
  );
}
function renderLegendSwatch(color, label) {
  return h_flex19().items_center().gap(SPACE.s4).child(
    div20().w(CONTROL.swatchSize).h(CONTROL.swatchSize).rounded(RADIUS.swatch).flex_none().bg(color)
  ).child(div20().text_size(TEXT_SIZE.caption).text_color(color).child(label));
}
function renderFactoryLegend(t) {
  return h_flex19().flex_wrap().items_center().gap(SPACE.s10).children(
    FACTORY_KIND_ORDER.map((kind) => {
      const meta = ISSUE_KIND_PRESENTATION[kind];
      return h_flex19().items_center().gap(SPACE.s3).child(
        div20().text_size(TEXT_SIZE.caption).text_color(toneColor(t, meta.tone)).child(meta.glyph)
      ).child(
        div20().text_size(TEXT_SIZE.caption).text_color(t.textDim).child(meta.label.toLowerCase())
      );
    })
  ).child(
    h_flex19().items_center().gap(SPACE.s3).child(div20().text_size(TEXT_SIZE.caption).text_color(t.link).child("⑂")).child(div20().text_size(TEXT_SIZE.caption).text_color(t.textDim).child("parent"))
  ).child(renderLegendSwatch(t.cardFlag, "decision or dead letter")).child(renderLegendSwatch(t.discrepancy, "discrepancy"));
}

// src/mods/simian-space/views/factory/parts/ready-canvas.ts
function renderReadyFactory(props2, factory, fetchedAtMs, statusBannerZone) {
  const { t, index, selection, focusedPhaseId, narrowBranch, family, canvasWidth, handlers } = props2;
  const fIdx = index.factoryIndexById.get(factory.id);
  const phases = orderedDiagramPhases(factory);
  const phaseById = new Map(phases.map((phase) => [phase.id, phase]));
  const stationById = fIdx?.stationById ?? new Map(factory.stations.map((st) => [st.id, st]));
  const stationsByPhaseId = groupStationsByPhase(phases, stationById);
  const focusStationId = selection.kind === "station" ? selection.stationId : selection.kind === "card" ? selection.fromStationId : null;
  const focusStation = focusStationId !== null ? stationById.get(focusStationId) ?? null : null;
  const activeFocusedPhase = focusStationId === null && focusedPhaseId !== null ? phaseById.get(focusedPhaseId) ?? null : null;
  const diagramWidth = computeDiagramWidth(canvasWidth);
  const isNarrow = isNarrowDiagram(diagramWidth);
  const diagramZone = buildDiagramZone({
    props: props2,
    factory,
    fIdx,
    phases,
    phaseById,
    stationsByPhaseId,
    focusStationId,
    activeFocusedPhase,
    diagramWidth,
    isNarrow
  });
  const familyCardIds = family !== null ? family.memberIssueIdSet : null;
  const unclassifiedCards = fIdx?.unclassifiedCards ?? [];
  const selectedCardId = selection.kind === "card" ? selection.cardId : null;
  const unclassifiedSelected = selection.kind === "unclassified" && selection.factoryId === factory.id || selection.kind === "station" && selection.factoryId === factory.id && selection.stationId === "UNCLASSIFIED";
  return factoryWorkspaceLayout({
    scrollHandle: props2.scrollHandle ?? null,
    pauseBannerZone: renderPauseBanner(t, factory),
    statusBannerZone,
    cacheNoticeZone: renderCacheNotice(t, props2.cacheNotice ?? null),
    headerZone: renderReadyHeader(props2, factory, fetchedAtMs, focusStation, activeFocusedPhase),
    familyBannerZone: renderFamilyBanner(props2, factory, fIdx),
    branchTabsZone: isNarrow ? renderBranchTabs(t, factory, family, narrowBranch, handlers.onSelectBranch) : null,
    diagramZone,
    unclassifiedZone: unclassifiedCards.length > 0 ? renderUnclassifiedTray(t, factory, unclassifiedCards, {
      selected: unclassifiedSelected,
      selectedCardId,
      familyCardIds,
      ambiguousNumbers: fIdx?.ambiguousNumbers,
      handlers
    }) : null,
    legendZone: renderFactoryLegendBar(t, factory)
  });
}
function groupStationsByPhase(phases, stationById) {
  const byPhase = /* @__PURE__ */ new Map();
  for (const phase of phases) {
    const ordered = [];
    for (const stationId of phase.stationIds) {
      const station = stationById.get(stationId);
      if (station !== void 0) {
        ordered.push(station);
      }
    }
    byPhase.set(phase.id, ordered);
  }
  return byPhase;
}
function buildDiagramZone(input) {
  const {
    props: props2,
    factory,
    fIdx,
    phases,
    phaseById,
    stationsByPhaseId,
    focusStationId,
    activeFocusedPhase,
    diagramWidth,
    isNarrow
  } = input;
  const { t, selection, collapsedPhases, narrowBranch, family, nowMs, handlers } = props2;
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
  const diagram = layoutFactoryDiagram(
    blocks,
    diagramWidth,
    edges,
    isNarrow ? narrowBranch : void 0
  );
  const connectorLayers = renderDiagramConnectors(
    t,
    diagram.routes,
    edgeByKey,
    phaseById,
    focusStationId !== null || activeFocusedPhase !== null
  );
  const familyCardIds = family !== null ? family.memberIssueIdSet : null;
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
        nowMs,
        handlers
      })
    );
  }
  return div21().relative().w(diagram.width).h(diagram.height).flex_none().children([...connectorLayers, ...visiblePhaseBlocks]);
}
function renderPauseBanner(t, factory) {
  if (factory.lineState !== "paused") return null;
  return h_flex20().w_full().px(SPACE.s12).py(SPACE.s8).bg(t.pausedFill).border(RULE.hairline).border_color(t.paused).items_center().justify_between().gap(SPACE.s10).child(
    div21().text_size(TEXT_SIZE.bodyLg).font_semibold().text_color(t.paused).child(formatPauseBanner(factory.pauseReason))
  ).child(
    div21().text_size(TEXT_SIZE.compact).text_color(t.textMuted).child("Recorded station placements preserved")
  );
}
function renderReadyHeader(props2, factory, fetchedAtMs, focusStation, activeFocusedPhase) {
  const { t, nowMs, handlers } = props2;
  const totals = factoryTotals(factory);
  const refreshedAge = formatAgeAgo(fetchedAtMs, nowMs) ?? "Unknown";
  const boardUpdatedAge = formatAgeAgo(factory.boardUpdatedAtMs, nowMs) ?? "Unknown";
  return h_flex20().w_full().flex_wrap().items_center().justify_between().gap(SPACE.s10).pb(SPACE.s4).child(
    h_flex20().flex_wrap().items_center().gap(SPACE.s12).child(
      div21().text_size(TEXT_SIZE.title).font_semibold().text_color(t.text).child("Production flow")
    ).child(
      div21().text_size(TEXT_SIZE.body).font_medium().text_color(t.cyanMuted).child(formatCountNoun(totals.totalCards, "card", "cards"))
    ).when(
      totals.boardOnlyCards > 0,
      (el) => el.child(
        div21().text_size(TEXT_SIZE.body).font_medium().text_color(t.textMuted).tooltip(
          "Cards in board-only statuses outside the blueprint; no role or discrepancy checks applied."
        ).child(`${totals.boardOnlyCards} in board-only statuses`)
      )
    ).when(
      totals.discrepancyCount > 0,
      (el) => el.child(
        div21().text_size(TEXT_SIZE.body).font_medium().text_color(t.discrepancy).child(formatCountNoun(totals.discrepancyCount, "discrepancy", "discrepancies"))
      )
    ).when(
      totals.unclassifiedCount > 0,
      (el) => el.child(
        div21().id("top-unclassified-jump").text_size(TEXT_SIZE.body).font_medium().text_color(t.discrepancy).cursor_pointer().hover((s) => s.text_color(t.text)).on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onSelectUnclassified(factory.id, cx);
        }).child(`${totals.unclassifiedCount} unclassified`)
      )
    ).child(
      div21().text_size(TEXT_SIZE.compact).text_color(t.textDim).child(`Refreshed ${refreshedAge}`)
    ).child(
      div21().text_size(TEXT_SIZE.compact).text_color(t.textDim).child(`Board updated ${boardUpdatedAge}`)
    )
  ).child(renderHeaderToolbar(props2, focusStation, activeFocusedPhase));
}
function renderHeaderToolbar(props2, focusStation, activeFocusedPhase) {
  const { t, handlers } = props2;
  return h_flex20().flex_wrap().items_center().gap(SPACE.s8).child(
    div21().text_size(TEXT_SIZE.compact).text_color(focusStation !== null || activeFocusedPhase !== null ? t.cyanMuted : t.textDim).child(
      focusStation !== null ? `Exits from ${focusStation.code} · ${focusStation.label}` : activeFocusedPhase !== null ? `Exits from ${activeFocusedPhase.label} phase` : "Selected routes · Inspect a station for all exits"
    )
  ).when(props2.boardConfigControls !== null, (el) => {
    const loading = props2.boardConfigControls?.savingOrLoading === true;
    return el.child(
      div21().id("factory-header-refresh").px(SPACE.s8).py(SPACE.s3).bg(t.panelBg).border(RULE.hairline).border_color(t.hairline).text_size(TEXT_SIZE.caption).text_color(loading ? t.textDim : t.textMuted).when(
        !loading,
        (btn) => btn.cursor_pointer().hover((s) => s.border_color(t.borderStrong).bg(t.hoverBg).text_color(t.text)).on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onRefreshBoard(cx);
        })
      ).child(loading ? "Refreshing..." : "Refresh")
    ).child(
      div21().id("factory-header-config").px(SPACE.s8).py(SPACE.s3).bg(t.panelBg).border(RULE.hairline).border_color(t.hairline).text_size(TEXT_SIZE.caption).text_color(t.textMuted).cursor_pointer().hover((s) => s.border_color(t.borderStrong).bg(t.hoverBg).text_color(t.text)).on_click((_e, cx) => {
        cx.stop_propagation();
        handlers.onOpenBoardConfig(cx);
      }).child("Board")
    );
  });
}
function renderFamilyBanner(props2, factory, fIdx) {
  const { t, family, canvasWidth, handlers } = props2;
  if (family === null) return null;
  const compactFamilyBanner = isCompactFamilyBanner(canvasWidth);
  const fullFamilyBannerText = formatFamilyBannerText(
    family,
    factory.repository,
    fIdx?.ambiguousNumbers,
    false
  );
  const familyBannerText = compactFamilyBanner ? formatFamilyBannerText(family, factory.repository, fIdx?.ambiguousNumbers, true) : fullFamilyBannerText;
  return h_flex20().w_full().px(SPACE.s12).py(SPACE.s7).bg(t.familyFill).border(RULE.hairline).border_color(t.familyHighlight).items_center().justify_between().gap(SPACE.s10).child(
    div21().min_w(SPACE.s0).text_size(TEXT_SIZE.bodyLg).font_semibold().text_color(t.familyHighlight).truncate().when(compactFamilyBanner, (el) => el.tooltip(fullFamilyBannerText)).child(familyBannerText)
  ).child(
    div21().id("clear-family-filter").flex_none().px(SPACE.s8).py(SPACE.s3).bg(t.panelDenseBg).border(RULE.hairline).border_color(t.familyHighlight).text_size(TEXT_SIZE.compact).text_color(t.text).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onClearFamily(cx);
    }).child("Clear family")
  );
}
function renderCacheNotice(t, cacheNoticeText) {
  if (cacheNoticeText === null) return null;
  return div21().id("factory-cache-notice").w_full().min_w(SPACE.s0).px(SPACE.s12).py(SPACE.s6).bg(t.pausedFill).border(RULE.hairline).border_color(t.paused).whitespace_normal().text_size(TEXT_SIZE.body).text_color(t.textMuted).child(cacheNoticeText);
}

// src/mods/simian-space/views/factory/parts/state-view.ts
import { h_flex as h_flex21, v_flex as v_flex17 } from "gpui-base";
import { div as div22 } from "gpui-kit";
function renderNeverLoadedState(t, canvasHeight) {
  return factoryStateCardLayout({
    t,
    contentZone: renderStateMessage(
      t,
      "No factory board configured",
      "No factory board is set for this workspace."
    ),
    canvasHeight
  });
}
function renderInitialLoadingState(t, boardConfigControls, handlers, canvasHeight) {
  return factoryStateCardLayout({
    t,
    contentZone: v_flex17().w_full().min_w(SPACE.s0).gap(SPACE.s12).child(
      renderStateMessage(
        t,
        "Loading factory board...",
        "Fetching GitHub Projects v2 board columns and items."
      )
    ).when(
      boardConfigControls !== null,
      (el) => el.child(
        h_flex21().w_full().gap(SPACE.s8).child(
          actionButton(t, {
            id: "factory-loading-config",
            label: "Board settings",
            onClick: (cx) => handlers.onOpenBoardConfig(cx)
          })
        )
      )
    ),
    canvasHeight
  });
}
function renderFailedState(t, failure, boardConfigControls, handlers, canvasHeight) {
  return factoryStateCardLayout({
    t,
    contentZone: v_flex17().w_full().min_w(SPACE.s0).gap(SPACE.s12).child(renderStateMessage(t, "Could not load factory board", failure, "error")).when(
      boardConfigControls !== null,
      (el) => el.child(
        h_flex21().w_full().gap(SPACE.s8).child(
          actionButton(t, {
            id: "factory-failed-retry",
            label: "Retry",
            active: true,
            disabled: boardConfigControls?.savingOrLoading === true,
            onClick: (cx) => handlers.onRefreshBoard(cx)
          })
        ).child(
          actionButton(t, {
            id: "factory-failed-config",
            label: "Board settings",
            onClick: (cx) => handlers.onOpenBoardConfig(cx)
          })
        )
      )
    ),
    canvasHeight
  });
}
function renderEmptyReadyState(t, factory, fetchedAtMs, nowMs, boardConfigControls, handlers, canvasHeight) {
  const refreshedAgo = formatAgeAgo(fetchedAtMs, nowMs) ?? "Unknown";
  return factoryStateCardLayout({
    t,
    contentZone: v_flex17().w_full().min_w(SPACE.s0).gap(SPACE.s12).child(
      renderStateMessage(
        t,
        "Board is empty",
        `${factory.name} · Refreshed ${refreshedAgo}. No statuses or items were returned by the board.`
      )
    ).when(
      boardConfigControls !== null,
      (el) => el.child(
        h_flex21().w_full().gap(SPACE.s8).child(
          actionButton(t, {
            id: "factory-empty-refresh",
            label: "Refresh",
            active: true,
            disabled: boardConfigControls?.savingOrLoading === true,
            onClick: (cx) => handlers.onRefreshBoard(cx)
          })
        ).child(
          actionButton(t, {
            id: "factory-empty-config",
            label: "Board settings",
            onClick: (cx) => handlers.onOpenBoardConfig(cx)
          })
        )
      )
    ),
    canvasHeight
  });
}
function renderRefreshingBanner(t) {
  return h_flex21().w_full().px(SPACE.s12).py(SPACE.s6).bg(t.cyanFill).border(RULE.hairline).border_color(t.cyan).items_center().justify_between().child(
    div22().text_size(TEXT_SIZE.body).font_medium().text_color(t.cyan).child("Refreshing board…")
  );
}
function renderStaleBanner(t, failure, fetchedAtMs, nowMs, boardConfigControls, handlers) {
  const snapshotAge = formatAgeAgo(fetchedAtMs, nowMs) ?? "Unknown";
  return v_flex17().w_full().min_w(SPACE.s0).px(SPACE.s12).py(SPACE.s8).gap(SPACE.s6).bg(t.errorFill).border(RULE.hairline).border_color(t.error).child(
    div22().w_full().min_w(SPACE.s0).whitespace_normal().text_size(TEXT_SIZE.body).font_medium().text_color(t.error).tooltip(failure).child(`Refresh failed: ${failure}`)
  ).child(
    h_flex21().w_full().flex_wrap().items_center().justify_between().gap(SPACE.s8).child(
      div22().min_w(SPACE.s0).whitespace_normal().text_size(TEXT_SIZE.compact).text_color(t.textMuted).child(`Showing last complete snapshot (${snapshotAge})`)
    ).when(boardConfigControls !== null, (el) => el.child(renderStaleActions(t, handlers)))
  );
}
function renderStaleActions(t, handlers) {
  return h_flex21().gap(SPACE.s6).flex_none().child(
    div22().id("factory-stale-retry").px(SPACE.s8).py(SPACE.s3).bg(t.panelDenseBg).border(RULE.hairline).border_color(t.error).text_size(TEXT_SIZE.compact).font_medium().text_color(t.text).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onRefreshBoard(cx);
    }).child("Retry")
  ).child(
    div22().id("factory-stale-config").px(SPACE.s8).py(SPACE.s3).bg(t.panelDenseBg).border(RULE.hairline).border_color(t.hairline).text_size(TEXT_SIZE.compact).text_color(t.textMuted).cursor_pointer().hover((s) => s.bg(t.hoverBg).text_color(t.text)).on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onOpenBoardConfig(cx);
    }).child("Board settings")
  );
}
function renderStateMessage(t, title, detail, tone = "neutral") {
  return v_flex17().w_full().min_w(SPACE.s0).gap(SPACE.s8).child(
    div22().text_size(TEXT_SIZE.title).font_semibold().text_color(tone === "error" ? t.error : t.text).child(title)
  ).child(
    div22().w_full().min_w(SPACE.s0).whitespace_normal().text_size(TEXT_SIZE.lead).text_color(t.textMuted).child(detail)
  );
}

// src/mods/simian-space/views/factory/index.ts
function renderFactoryCanvas(props2) {
  const configNotice = props2.configNotice ?? null;
  const noticeHeight = estimateConfigNoticeHeight(configNotice, props2.canvasWidth);
  const effectiveCanvasHeight = Math.max(0, props2.canvasHeight - noticeHeight);
  const stateBody = dispatchFactoryState(props2, effectiveCanvasHeight);
  if (configNotice === null || configNotice.trim().length === 0) {
    return stateBody;
  }
  return v_flex18().size_full().min_h(SPACE.s0).child(renderConfigNoticeBanner(props2.t, configNotice)).child(v_flex18().w_full().flex_1().min_h(SPACE.s0).child(stateBody));
}
function dispatchFactoryState(props2, canvasHeight) {
  const { t, loadState, boardConfigControls, nowMs, handlers } = props2;
  if (boardConfigControls?.editing) {
    return renderBoardConfigForm(t, boardConfigControls, handlers, canvasHeight);
  }
  if (loadState.kind === "never-loaded") {
    return boardConfigControls !== null ? renderBoardConfigForm(t, boardConfigControls, handlers, canvasHeight) : renderNeverLoadedState(t, canvasHeight);
  }
  if (loadState.kind === "loading") {
    if (loadState.previous !== null) {
      return renderReadyFactory(
        props2,
        loadState.previous.factory,
        loadState.previous.fetchedAtMs,
        renderRefreshingBanner(t)
      );
    }
    return renderInitialLoadingState(t, boardConfigControls, handlers, canvasHeight);
  }
  if (loadState.kind === "failed") {
    return renderFailedState(t, loadState.failure, boardConfigControls, handlers, canvasHeight);
  }
  if (loadState.kind === "stale") {
    const staleBanner = renderStaleBanner(
      t,
      loadState.failure,
      loadState.current.fetchedAtMs,
      nowMs,
      boardConfigControls,
      handlers
    );
    return renderReadyFactory(
      props2,
      loadState.current.factory,
      loadState.current.fetchedAtMs,
      staleBanner
    );
  }
  const { factory, fetchedAtMs } = loadState.current;
  if (factory.stations.length === 0 && factory.cards.length === 0) {
    return renderEmptyReadyState(
      t,
      factory,
      fetchedAtMs,
      nowMs,
      boardConfigControls,
      handlers,
      canvasHeight
    );
  }
  return renderReadyFactory(props2, factory, fetchedAtMs, null);
}
function renderConfigNoticeBanner(t, configNotice) {
  return div23().id("factory-config-notice").w_full().flex_none().px(SPACE.s16).py(SPACE.s8).bg(t.errorFill).border_b(RULE.hairline).border_color(t.error).whitespace_normal().text_size(TEXT_SIZE.body).text_color(t.error).child(configNotice);
}

// src/mods/simian-space/views/demo/exchange.ts
import { h_flex as h_flex25, v_flex as v_flex21 } from "gpui-base";
import { div as div27 } from "gpui-kit";

// src/mods/simian-space/ui/key-value-row.ts
import { h_flex as h_flex22 } from "gpui-base";
import { div as div24 } from "gpui-kit";
var KV_ROW_GAP = 12;
var KV_ROW_FONT_PX = 12;
function kvRow(t, label, value, muted = false, options) {
  return h_flex22().when(Boolean(options?.id), (el) => el.id(options?.id ?? "")).when(Boolean(options?.tooltip), (el) => el.tooltip(options?.tooltip ?? "")).w_full().justify_between().gap(KV_ROW_GAP).text_size(KV_ROW_FONT_PX).child(div24().flex_none().text_color(t.textDim).child(label)).child(
    div24().text_color(muted ? t.textDim : t.textMuted).truncate().child(value)
  );
}

// src/mods/simian-space/views/inspector/layout.ts
import { h_flex as h_flex24, v_flex as v_flex20 } from "gpui-base";
import { div as div26, svg as svg4 } from "gpui-kit";

// src/mods/simian-space/views/shell/layout.ts
import { h_flex as h_flex23, v_flex as v_flex19 } from "gpui-base";
import { div as div25 } from "gpui-kit";
function stopPointer(_event, cx) {
  cx.stop_propagation();
}
var RAIL_W = 232;
var RAIL_NARROW_W = 196;
var INSPECTOR_W = 372;
var INSPECTOR_BORDER_L = RULE.hairline;
var INSPECTOR_BODY_PAD = SPACE.s16;
var TOP_BAR_H = CONTROL.topBarH;
var BOTTOM_BAR_H = CONTROL.bottomBarH;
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
  const outerStack = v_flex19().relative().size_full().child(zones.topBarZone).child(
    h_flex23().w_full().flex_1().min_h(SPACE.s0).items_stretch().relative().child(zones.railZone).child(v_flex19().flex_1().min_w(SPACE.s0).h_full().child(zones.canvasZone)).when(
      inspectorZone !== null,
      (el) => inspectorZone ? el.child(
        narrowWindow ? div25().id("narrow-inspector-overlay").absolute().top(SPACE.s0).bottom(SPACE.s0).right(SPACE.s0).w(INSPECTOR_W).bg(t.panelDenseBg).on_mouse_down("left", (e, cx) => {
          zones.onInspectorMouseDown?.(e, cx);
          cx.stop_propagation();
        }).on_mouse_down("right", stopPointer).on_mouse_down("middle", stopPointer).on_mouse_up("left", stopPointer).on_mouse_up("right", stopPointer).on_mouse_up("middle", stopPointer).on_click(stopPointer).on_scroll_wheel(stopPointer).child(inspectorZone) : inspectorZone
      ) : el
    )
  ).when(
    zones.actionNoticeZone !== null,
    (el) => zones.actionNoticeZone ? el.child(zones.actionNoticeZone) : el
  );
  if (zones.focusHintZone) {
    outerStack.child(zones.focusHintZone);
  }
  outerStack.child(zones.bottomBarZone);
  return div25().relative().size_full().overflow_hidden().bg(t.canvasBg).border(RULE.hairline).border_color(t.borderStrong).child(zones.skyZone).child(div25().absolute().inset_0().bg(t.skyVignette)).child(outerStack);
}

// src/mods/simian-space/views/inspector/layout.ts
var MAX_INSPECTOR_ROWS = 16;
function inspectorHeader(props2, title, subtitle) {
  const { t, handlers } = props2;
  const titleZone = typeof title === "string" ? div26().text_size(TEXT_SIZE.title).font_semibold().text_color(t.text).truncate().child(title) : title;
  const subtitleZone = typeof subtitle === "string" ? div26().text_size(TEXT_SIZE.body).text_color(t.textDim).truncate().child(subtitle) : subtitle;
  return h_flex24().w_full().h(CONTROL.headerH).flex_none().px(SPACE.s16).items_center().justify_between().gap(SPACE.s10).child(v_flex20().flex_1().min_w(SPACE.s0).gap(SPACE.s3).child(titleZone).child(subtitleZone)).child(
    h_flex24().id("inspector-close").w(CONTROL.iconButtonSize).h(CONTROL.iconButtonSize).items_center().justify_center().cursor_pointer().tooltip("Close inspector (Esc)").hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onCloseInspector(cx);
    }).child(svg4(ICONS.close).size(ICON_SIZE.md).flex_none().text_color(t.textMuted))
  );
}
function inspectorFrame(props2, title, subtitle, bodyZones, footerZone, options) {
  return inspectorShellLayout({
    t: props2.t,
    headerZone: inspectorHeader(props2, title, subtitle),
    bodyZones,
    footerZone,
    scrollHandle: props2.inspectorScrollHandle ?? null,
    bodyGap: options?.bodyGap ?? SPACE.s14
  });
}
function inspectorShellLayout(zones) {
  const { t, headerZone, bodyZones, footerZone, scrollHandle, bodyGap } = zones;
  return v_flex20().w(INSPECTOR_W).h_full().flex_none().bg(t.panelDenseBg).border_l(INSPECTOR_BORDER_L).border_color(t.hairline).child(headerZone).child(separator(t)).child(
    v_flex20().id("inspector-body-scroll").w_full().flex_1().min_h(SPACE.s0).overflow_y_scrollbar().when(scrollHandle !== null, (el) => scrollHandle ? el.track_scroll(scrollHandle) : el).p(INSPECTOR_BODY_PAD).gap(bodyGap).children(bodyZones)
  ).when(
    footerZone !== void 0,
    (el) => el.child(separator(t)).child(
      div26().w_full().p(SPACE.s12).bg(t.panelBg).child(footerZone ?? div26())
    )
  );
}

// src/mods/simian-space/views/demo/exchange.ts
function renderExchangeInspector(props2, ex) {
  const { t, nowMs, handlers } = props2;
  const obsAgo = formatAgeAgo(ex.atMs, nowMs);
  const obsText = obsAgo !== null ? `${formatClock(ex.atMs)} (${obsAgo})` : formatClock(ex.atMs);
  const body = [
    v_flex21().gap(SPACE.s6).child(kvRow(t, "From", ex.fromLabel)).child(kvRow(t, "To", ex.toLabel)).child(kvRow(t, "Observed", obsText)),
    separator(t),
    v_flex21().gap(SPACE.s6).child(sectionEyebrow(t, "Summary")).child(div27().text_size(TEXT_SIZE.subhead).text_color(t.text).child(ex.summary)),
    separator(t),
    v_flex21().gap(SPACE.s6).child(sectionEyebrow(t, "Payload")).child(
      div27().text_size(TEXT_SIZE.lead).text_color(ex.body ? t.textMuted : t.textDim).child(ex.body ?? "Message body not retained under current recording policy.")
    )
  ];
  const footer = h_flex25().w_full().gap(SPACE.s6).child(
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

// src/mods/simian-space/views/demo/workstation.ts
import { h_flex as h_flex27, v_flex as v_flex22 } from "gpui-base";
import { div as div30 } from "gpui-kit";

// src/mods/simian-space/ui/key-value-tail-row.ts
import { h_flex as h_flex26 } from "gpui-base";
import { div as div29 } from "gpui-kit";

// src/mods/simian-space/ui/tail-line.ts
import { div as div28 } from "gpui-kit";
function tailLine(t, text, options) {
  let el = div28().min_w(SPACE.s0).overflow_hidden().whitespace_nowrap().text_ellipsis_start().text_color(options?.color ?? t.textMuted);
  if (options?.id) el = el.id(options.id);
  if (options?.tooltip) el = el.tooltip(options.tooltip);
  if (options?.size !== void 0) el = el.text_size(options.size);
  return el.child(text);
}

// src/mods/simian-space/ui/key-value-tail-row.ts
var KV_ROW_GAP2 = 12;
var KV_ROW_FONT_PX2 = 12;
function kvTailRow(t, label, value, options) {
  return h_flex26().when(Boolean(options?.id), (el) => el.id(options?.id ?? "")).when(Boolean(options?.tooltip), (el) => el.tooltip(options?.tooltip ?? "")).w_full().justify_between().gap(KV_ROW_GAP2).text_size(KV_ROW_FONT_PX2).child(div29().flex_none().text_color(t.textDim).child(label)).child(tailLine(t, value, { color: t.textMuted }));
}

// src/mods/simian-space/views/demo/workstation.ts
function renderWorkstationInspector(props2, ws) {
  const { t, index } = props2;
  const associated = resolveAssociatedBodies(ws, index);
  const body = [
    renderWorkstationMetadata(props2, ws),
    separator(t),
    renderWorkstationProcesses(props2, ws),
    separator(t),
    renderWorkstationAgents(props2, associated)
  ];
  return inspectorFrame(
    props2,
    tailLine(t, ws.repository, {
      id: `insp-ws-title-${ws.id}`,
      tooltip: ws.repository,
      size: TEXT_SIZE.title,
      color: t.text
    }).font_semibold(),
    `Workstation · ${ws.branch ?? "detached"}`,
    body
  );
}
function resolveAssociatedBodies(ws, index) {
  const associated = [];
  for (const id of ws.bodyIds) {
    const body = index.bodyById.get(id);
    if (body !== void 0) associated.push(body);
  }
  return associated;
}
function renderWorkstationMetadata(props2, ws) {
  const { t } = props2;
  const conflictsLabel = ws.hasConflicts === null ? "Unknown" : ws.hasConflicts ? "Yes" : "None";
  return v_flex22().gap(SPACE.s6).child(kvRow(t, "Machine", ws.machineName)).child(
    kvTailRow(t, "Repository", ws.repository, {
      id: `insp-ws-repo-${ws.id}`,
      tooltip: ws.repository
    })
  ).child(
    kvTailRow(t, "Path", ws.path, {
      id: `insp-ws-path-${ws.id}`,
      tooltip: ws.path
    })
  ).child(kvRow(t, "Branch", ws.branch ?? "detached", ws.branch === null)).child(kvRow(t, "Revision", ws.revision ?? "Unknown", ws.revision === null)).child(
    kvRow(
      t,
      "Changed files",
      ws.changedFiles !== null ? String(ws.changedFiles) : "Unknown",
      ws.changedFiles === null
    )
  ).child(kvRow(t, "Conflicts", conflictsLabel, ws.hasConflicts === null));
}
function renderWorkstationProcesses(props2, ws) {
  const { t } = props2;
  return v_flex22().gap(SPACE.s6).child(sectionEyebrow(t, "Active Processes (Non-Agent)", String(ws.activeProcesses.length))).children(
    ws.activeProcesses.length > 0 ? ws.activeProcesses.map(
      (proc) => div30().px(SPACE.s8).py(SPACE.s6).bg(t.cardBg).text_size(TEXT_SIZE.body).text_color(t.textMuted).child(proc)
    ) : [
      div30().text_size(TEXT_SIZE.body).text_color(t.textDim).child("No background build processes observed")
    ]
  );
}
function renderWorkstationAgents(props2, associated) {
  const { t, index, handlers } = props2;
  return v_flex22().gap(SPACE.s6).child(sectionEyebrow(t, "Associated Agents", String(associated.length))).children(
    associated.map(
      (peer) => h_flex27().id(`ws-agent-${peer.id}`).px(SPACE.s8).py(SPACE.s7).justify_between().items_center().bg(t.cardBg).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
        cx.stop_propagation();
        handlers.onSelectPlanet(peer.id, cx);
      }).child(
        div30().text_size(TEXT_SIZE.bodyLg).font_medium().text_color(t.text).child(bodyLabel(peer))
      ).child(
        statusBadge(t, peer.status, {
          compact: true,
          lastKnown: isHostUnavailable(peer, index)
        })
      )
    )
  );
}

// src/mods/simian-space/views/inspector/subjects/attention.ts
import { h_flex as h_flex28, v_flex as v_flex23 } from "gpui-base";
import { div as div32 } from "gpui-kit";

// src/mods/simian-space/marks/request-kind-badge.ts
import { div as div31 } from "gpui-kit";
function blockedKindBadge(t, kind) {
  return div31().px(6).py(1).border(1).border_color(t.blocked).text_size(10.5).font_semibold().text_color(t.blocked).child(kind.toUpperCase());
}

// src/mods/simian-space/model/format/path.ts
function formatPathBasename(path) {
  if (path === null || path === void 0) return null;
  const trimmed = path.trim();
  if (trimmed.length === 0) return null;
  const segments = trimmed.split(/[\\/]+/).filter((part) => part.length > 0);
  if (segments.length === 0) {
    return trimmed[0] === "\\" ? "\\" : "/";
  }
  return segments[segments.length - 1] ?? null;
}
function formatRequestDirectory(path) {
  return formatPathBasename(path);
}

// src/mods/simian-space/views/inspector/subjects/attention.ts
function renderAttentionInspector(props2, items) {
  const { t, expandedLists } = props2;
  const showAllAttention = expandedLists.has("attention");
  const visibleItems = showAllAttention ? items : items.slice(0, MAX_ATTENTION_ITEMS);
  const hiddenCount = items.length - visibleItems.length;
  const body = [
    div32().text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).child(
      "Distinct agents explicitly requesting input, ordered oldest first. Factory decisions are tracked separately."
    ),
    ...visibleItems.length > 0 ? visibleItems.map((item) => renderAttentionCard(props2, item)) : [
      div32().py(SPACE.s14).text_size(TEXT_SIZE.leadLg).text_color(t.working).child("All quiet. No agents are waiting on you right now.")
    ],
    ...renderAttentionPagination(props2, items.length, hiddenCount, showAllAttention)
  ];
  return inspectorFrame(props2, `Needs you (${items.length})`, "Oldest agent requests first", body);
}
function renderAttentionCard(props2, item) {
  const { t, index } = props2;
  const planet = index.bodyById.get(item.bodyId);
  const unavailable = isHostUnavailable(item, index);
  const requestDir = formatRequestDirectory(planet?.cwd ?? null);
  const loc = describeBodyLocation(item, index.systemById.get(item.systemId) ?? null);
  const metaLine = `${loc.placedSystemLabel}${item.parentName ? ` · parent: ${item.parentName}` : ""}${loc.separateHostMachine !== null ? ` · host: ${loc.separateHostMachine}` : ""} · ${item.address}`;
  const req = formatReportedRequest(item.requestSummary);
  return v_flex23().id(`needs-item-${item.id}`).p(SPACE.s11).gap(SPACE.s7).bg(t.cardBg).border_l(RULE.accent).border_color(t.blocked).child(renderAttentionCardHeader(props2, item)).child(div32().text_size(TEXT_SIZE.compact).text_color(t.textDim).child(metaLine)).when(
    unavailable,
    (el) => el.child(
      div32().text_size(TEXT_SIZE.compact).font_medium().text_color(t.textMuted).child(UNAVAILABLE_LAST_KNOWN_LABEL)
    )
  ).child(
    div32().text_size(TEXT_SIZE.leadLg).text_color(req.known ? t.text : t.textMuted).child(req.text)
  ).when(
    requestDir !== null,
    (el) => el.child(
      tailLine(t, requestDir ?? "", {
        id: `needs-dir-${item.id}`,
        tooltip: planet?.cwd ?? "",
        size: TEXT_SIZE.compact,
        color: t.textDim
      })
    )
  ).when(
    item.lastExchange !== null,
    (el) => el.child(
      div32().text_size(TEXT_SIZE.body).text_color(t.textMuted).child(item.lastExchange ?? "")
    )
  ).child(renderAttentionCardActions(props2, item));
}
function renderAttentionCardHeader(props2, item) {
  const { t, nowMs } = props2;
  return h_flex28().justify_between().items_center().gap(SPACE.s8).child(
    h_flex28().items_center().gap(SPACE.s6).min_w(SPACE.s0).child(
      div32().text_size(TEXT_SIZE.subhead).font_semibold().text_color(t.text).truncate().child(bodyLabel({ label: item.name, role: item.role }))
    ).when(
      item.blockedKind !== null,
      (badgeEl) => item.blockedKind !== null ? badgeEl.child(blockedKindBadge(t, item.blockedKind)) : badgeEl
    )
  ).child(
    div32().flex_none().text_size(TEXT_SIZE.compact).font_semibold().text_color(t.blocked).child(`waiting ${formatAgeLabel(item.waitingSinceMs, nowMs)}`)
  );
}
function renderAttentionCardActions(props2, item) {
  const { t, index, handlers } = props2;
  const planet = index.bodyById.get(item.bodyId);
  const assist = props2.attentionAssistFor(planet !== void 0);
  return h_flex28().gap(SPACE.s6).pt(SPACE.s2).child(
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
  );
}
function renderAttentionPagination(props2, totalCount, hiddenCount, showAllAttention) {
  const { t, handlers } = props2;
  if (hiddenCount > 0) {
    return [
      actionButton(t, {
        id: "needs-show-all",
        label: `+${hiddenCount} more waiting · Show all`,
        onClick: (cx) => handlers.onToggleExpandedList("attention", cx)
      })
    ];
  }
  if (showAllAttention && totalCount > MAX_ATTENTION_ITEMS) {
    return [
      actionButton(t, {
        id: "needs-show-less",
        label: `Show top ${MAX_ATTENTION_ITEMS} oldest`,
        onClick: (cx) => handlers.onToggleExpandedList("attention", cx)
      })
    ];
  }
  return [];
}

// src/mods/simian-space/views/inspector/subjects/body.ts
import { h_flex as h_flex30, v_flex as v_flex25 } from "gpui-base";
import { div as div35, svg as svg5 } from "gpui-kit";

// src/mods/simian-space/views/inspector/parts/body-related.ts
import { h_flex as h_flex29, v_flex as v_flex24 } from "gpui-base";
import { div as div33 } from "gpui-kit";
var MAX_RECENT_EXCHANGES = 2;
function renderBodyRelatedSection(props2, planet, related) {
  const { t } = props2;
  const { parent, moons, workstation, recentExchanges } = related;
  return v_flex24().gap(SPACE.s8).child(sectionEyebrow(t, "Related Work")).when(
    parent !== null,
    (el) => parent !== null ? el.child(renderParentLink(props2, parent)) : el
  ).when(moons.length > 0, (el) => el.child(renderDirectMoonsSection(props2, moons))).when(planet.processes.length > 0, (el) => el.child(renderProcessesSection(props2, planet))).when(
    planet.cardNumber !== null && planet.factoryId !== null,
    (el) => el.child(renderIssueLink(props2, planet))
  ).when(
    workstation !== null,
    (el) => workstation !== null ? el.child(renderWorkstationLink(props2, workstation)) : el
  ).children(
    recentExchanges.slice(0, MAX_RECENT_EXCHANGES).map((ex) => renderRecentExchangeCard(props2, ex))
  );
}
function renderParentLink(props2, parent) {
  const { t, handlers } = props2;
  return h_flex29().id("insp-parent-link").px(SPACE.s8).py(SPACE.s7).justify_between().items_center().bg(t.cardBg).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    handlers.onSelectPlanet(parent.id, cx);
  }).child(
    div33().text_size(TEXT_SIZE.bodyLg).text_color(t.text).truncate().child(`Parent · ${parent.label}`)
  ).child(div33().flex_none().text_size(TEXT_SIZE.body).text_color(t.textMuted).child("Inspect"));
}
function renderDirectMoonsSection(props2, moons) {
  const { t, index, handlers } = props2;
  const showAllMoons = props2.expandedLists.has("insp-moons");
  const selectedBodyId = props2.selection.kind === "body" ? props2.selection.bodyId : null;
  const moonsSample = showAllMoons ? { shown: moons, remainder: 0 } : sampleBodiesWithCap(moons, MAX_INSPECTOR_ROWS, selectedBodyId, index);
  return v_flex24().gap(SPACE.s5).pt(SPACE.s2).child(
    div33().text_size(TEXT_SIZE.caption).font_semibold().text_color(t.textMuted).child(`Direct moons (${moons.length})`)
  ).children(
    moonsSample.shown.map(
      (moon) => h_flex29().id(`insp-moon-${moon.id}`).px(SPACE.s8).py(SPACE.s7).justify_between().items_center().bg(t.cardBg).when(
        hasWaitingInSubtree(moon, index),
        (mEl) => mEl.border_l(RULE.accent).border_color(t.blocked)
      ).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
        cx.stop_propagation();
        handlers.onSelectPlanet(moon.id, cx);
      }).child(
        div33().text_size(TEXT_SIZE.bodyLg).font_medium().text_color(t.text).child(bodyLabel(moon))
      ).child(
        statusBadge(t, moon.status, {
          compact: true,
          lastKnown: isHostUnavailable(moon, index)
        })
      )
    )
  ).when(
    moonsSample.remainder > 0 || showAllMoons && moons.length > MAX_INSPECTOR_ROWS,
    (el) => el.child(
      actionButton(t, {
        id: "insp-moons-toggle",
        label: moonsSample.remainder > 0 ? `+${moonsSample.remainder} more · Show all ${moons.length} direct moons` : `Show top ${MAX_INSPECTOR_ROWS} direct moons`,
        onClick: (cx) => handlers.onToggleExpandedList("insp-moons", cx)
      })
    )
  );
}
function renderProcessesSection(props2, planet) {
  const { t, handlers } = props2;
  const showAllProcesses = props2.expandedLists.has("insp-processes");
  const visibleProcesses = showAllProcesses ? planet.processes : planet.processes.slice(0, MAX_INSPECTOR_ROWS);
  const hiddenProcesses = planet.processes.length - visibleProcesses.length;
  return v_flex24().gap(SPACE.s5).pt(SPACE.s2).child(sectionEyebrow(t, "Processes (Non-Agent)", String(planet.processes.length))).children(
    visibleProcesses.map(
      (proc) => v_flex24().px(SPACE.s8).py(SPACE.s6).gap(SPACE.s2).bg(t.cardBg).child(
        h_flex29().w_full().justify_between().gap(SPACE.s8).child(
          div33().text_size(TEXT_SIZE.bodyLg).font_medium().text_color(t.text).truncate().child(proc.label)
        ).child(
          div33().flex_none().text_size(TEXT_SIZE.compact).text_color(t.textDim).child(proc.address)
        )
      ).when(
        proc.cwd !== null && proc.cwd.length > 0,
        (cwdEl) => cwdEl.child(
          tailLine(t, proc.cwd ?? "", {
            id: `insp-proc-cwd-${proc.address}`,
            tooltip: proc.cwd ?? "",
            size: TEXT_SIZE.compact,
            color: t.textMuted
          })
        )
      )
    )
  ).when(
    hiddenProcesses > 0 || showAllProcesses && planet.processes.length > MAX_INSPECTOR_ROWS,
    (el) => el.child(
      actionButton(t, {
        id: "insp-processes-toggle",
        label: hiddenProcesses > 0 ? `+${hiddenProcesses} more · Show all ${planet.processes.length}` : `Show top ${MAX_INSPECTOR_ROWS} processes`,
        onClick: (cx) => handlers.onToggleExpandedList("insp-processes", cx)
      })
    )
  );
}
function renderIssueLink(props2, planet) {
  const { t, handlers } = props2;
  return h_flex29().id("insp-issue-link").px(SPACE.s8).py(SPACE.s7).justify_between().items_center().bg(t.cardBg).border_l(RULE.accent).border_color(t.link).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    if (planet.factoryId && planet.cardKey !== null) {
      handlers.onJumpToIssue(planet.factoryId, planet.cardKey, cx);
    }
  }).child(
    div33().text_size(TEXT_SIZE.bodyLg).text_color(t.link).truncate().child(`Factory ${formatCardNumber(planet.cardNumber)} · ${planet.cardTitle ?? ""}`)
  ).child(div33().flex_none().text_size(TEXT_SIZE.body).text_color(t.textMuted).child("Open"));
}
function renderWorkstationLink(props2, workstation) {
  const { t, handlers } = props2;
  const wsTarget = workstation.branch ?? workstation.path;
  return h_flex29().id("insp-ws-link").px(SPACE.s8).py(SPACE.s7).gap(SPACE.s8).justify_between().items_center().bg(t.cardBg).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    handlers.onSelectWorkstation(workstation.id, cx);
  }).child(
    h_flex29().flex_1().min_w(SPACE.s0).items_center().gap(SPACE.s4).child(
      div33().id("insp-ws-link-prefix").flex_none().text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).child("Worktree ·")
    ).child(
      tailLine(t, wsTarget, {
        id: "insp-ws-link-value",
        tooltip: wsTarget,
        size: TEXT_SIZE.bodyLg,
        color: t.textMuted
      })
    )
  ).child(
    div33().id("insp-ws-link-action").flex_none().text_size(TEXT_SIZE.body).text_color(t.textMuted).child("Details")
  );
}
function renderRecentExchangeCard(props2, ex) {
  const { t, nowMs, handlers } = props2;
  const exAgo = formatAgeAgo(ex.atMs, nowMs);
  return v_flex24().id(`insp-ex-${ex.id}`).px(SPACE.s8).py(SPACE.s7).gap(SPACE.s3).bg(t.cardBg).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    handlers.onSelectExchange(ex.id, cx);
  }).child(
    div33().text_size(TEXT_SIZE.compact).text_color(t.textDim).child(`${ex.fromLabel} -> ${ex.toLabel}${exAgo !== null ? ` · ${exAgo}` : ""}`)
  ).child(div33().text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).truncate().child(ex.summary));
}

// src/mods/simian-space/views/inspector/parts/reported-message.ts
import { div as div34 } from "gpui-kit";
function reportedMessage(t, value, fallback, options) {
  const known = value !== null && value.trim().length > 0;
  const fallbackColor = options?.mutedTone === "muted" ? t.textMuted : t.textDim;
  return div34().text_size(options?.size ?? TEXT_SIZE.subhead).text_color(known ? t.text : fallbackColor).child(messageLine(value, fallback));
}

// src/mods/simian-space/views/inspector/subjects/body.ts
function renderBodyInspector(props2, planet) {
  const { t, snapshot, index } = props2;
  const moons = index.moonsByParent.get(planet.id) ?? [];
  const parent = planet.parentId !== null ? index.bodyById.get(planet.parentId) ?? null : null;
  const workstation = planet.workstationId !== null ? index.workstationById.get(planet.workstationId) ?? null : null;
  const recentExchanges = snapshot.exchanges.filter(
    (ex) => ex.fromId === planet.id || ex.toId === planet.id
  );
  const measurements = summarizeBodyMeasurements(planet);
  const hasRelatedWork = parent !== null || moons.length > 0 || planet.processes.length > 0 || planet.cardNumber !== null && planet.factoryId !== null || workstation !== null || recentExchanges.length > 0;
  const body = [
    renderStatusSection(props2, planet),
    separator(t),
    renderIdentitySection(props2, planet, measurements)
  ];
  const resourcesSection = renderResourcesSection(t, planet, measurements);
  if (resourcesSection !== null) {
    body.push(...resourcesSection);
  }
  if (hasRelatedWork) {
    body.push(
      separator(t),
      renderBodyRelatedSection(props2, planet, {
        parent,
        moons,
        workstation,
        recentExchanges
      })
    );
  }
  if (planet.history.length > 0) {
    body.push(separator(t), renderHistorySection(t, planet));
  }
  return inspectorFrame(
    props2,
    bodyLabel(planet),
    `${formatRoleHeading(planet.role)} · ${planet.address}`,
    body,
    renderBodyActionFooter(props2, planet)
  );
}
function renderStatusSection(props2, planet) {
  const { t, index, nowMs, handlers } = props2;
  const isZoomed = props2.isZoomed ?? false;
  const lastActionAgo = formatAgeAgo(planet.lastActionAtMs, nowMs);
  const lastActionLabel = lastActionAgo !== null ? `Last action (${lastActionAgo}): ${planet.lastAction ?? ""}` : `Last action: ${planet.lastAction ?? ""}`;
  return v_flex25().gap(SPACE.s8).child(
    h_flex30().w_full().items_center().justify_between().child(
      statusBadge(t, planet.status, {
        lastKnown: isHostUnavailable(planet, index),
        ...planet.sinceMs !== null ? { suffix: formatAgeLabel(planet.sinceMs, nowMs, planet.sinceSource) } : {}
      })
    ).when(
      !isZoomed,
      (el) => el.child(
        h_flex30().id("insp-zoom-planet").h(CONTROL.buttonSmH).px(SPACE.s9).items_center().border(RULE.hairline).border_color(t.hairline).text_size(TEXT_SIZE.body).text_color(t.text).cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong)).on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onZoomPlanet(planet.id, cx);
        }).child("Zoom")
      )
    )
  ).when(planet.status === "blocked", (el) => el.child(renderBlockedRequestCallout(t, planet))).when(
    planet.status !== "blocked" || planet.currentTask !== null && planet.currentTask !== planet.blockedRequest,
    (el) => el.child(reportedMessage(t, planet.currentTask, "No status message reported"))
  ).when(planet.title !== null, (el) => el.child(kvRow(t, "Title", planet.title ?? ""))).when(
    planet.lastAction !== null,
    (el) => el.child(div35().text_size(TEXT_SIZE.body).text_color(t.textMuted).child(lastActionLabel))
  );
}
function renderBlockedRequestCallout(t, planet) {
  const requestDir = formatRequestDirectory(planet.cwd);
  const req = formatReportedRequest(planet.blockedRequest);
  return v_flex25().p(SPACE.s10).gap(SPACE.s6).bg(t.blockedFill).border_l(RULE.accent).border_color(t.blocked).child(
    h_flex30().w_full().items_center().justify_between().gap(SPACE.s8).child(
      h_flex30().items_center().gap(SPACE.s6).child(svg5(ICONS.attention).size(ICON_SIZE.md).flex_none().text_color(t.blocked)).child(
        div35().text_size(TEXT_SIZE.compact).font_semibold().text_color(t.blocked).child("NEEDS YOU")
      )
    ).when(
      planet.blockedKind !== null,
      (badgeEl) => planet.blockedKind !== null ? badgeEl.child(blockedKindBadge(t, planet.blockedKind)) : badgeEl
    )
  ).child(
    div35().text_size(TEXT_SIZE.subhead).text_color(req.known ? t.text : t.textMuted).child(req.text)
  ).when(
    requestDir !== null,
    (dirEl) => dirEl.child(
      tailLine(t, requestDir ?? "", {
        id: `body-req-dir-${planet.id}`,
        tooltip: planet.cwd ?? "",
        size: TEXT_SIZE.compact,
        color: t.textDim
      })
    )
  );
}
function renderIdentitySection(props2, planet, measurements) {
  const { t, index } = props2;
  const fullDir = planet.cwd !== null && planet.cwd.trim().length > 0 ? planet.cwd.trim() : null;
  return v_flex25().gap(SPACE.s6).child(kvRow(t, "Software", planet.software ?? "Unknown", planet.software === null)).child(kvRow(t, "Model", formatModel(planet), planet.modelName === null)).when(
    measurements.hasAccount,
    (el) => el.child(
      kvRow(
        t,
        "Account",
        `${planet.account ?? ""}${planet.accountInferred ? " (inferred)" : ""}`
      )
    )
  ).children(
    formatBodyLocationRows(planet, index.systemById.get(planet.systemId) ?? null).map(
      (row) => kvRow(t, row.label, row.value)
    )
  ).when(
    planet.ownSpaceName !== null,
    (el) => el.child(kvRow(t, "Own space", planet.ownSpaceName ?? ""))
  ).when(
    fullDir !== null,
    (el) => el.child(
      kvTailRow(t, "Directory", fullDir ?? "", {
        id: `insp-body-dir-${planet.id}`,
        tooltip: planet.cwd ?? ""
      })
    )
  );
}
function renderResourcesSection(t, planet, measurements) {
  if (measurements.hasAnyResource) {
    return [
      separator(t),
      v_flex25().gap(SPACE.s8).child(sectionEyebrow(t, "Resources")).when(
        measurements.hasContext,
        (el) => el.child(contextMeter(t, planet.contextUsed, planet.contextCapacity, false))
      ).when(
        measurements.hasRate,
        (el) => el.child(kvRow(t, "Token rate", planet.rateLabel ?? ""))
      ).when(
        measurements.hasModelSize,
        (el) => el.child(kvRow(t, "Model size", planet.modelSizeLabel ?? ""))
      ).when(
        measurements.unavailableLine !== null,
        (el) => el.child(
          div35().text_size(TEXT_SIZE.compact).text_color(t.textDim).child(measurements.unavailableLine ?? "")
        )
      )
    ];
  }
  if (measurements.unavailableLine !== null) {
    return [
      div35().text_size(TEXT_SIZE.compact).text_color(t.textDim).child(measurements.unavailableLine)
    ];
  }
  return null;
}
function renderHistorySection(t, planet) {
  return v_flex25().gap(SPACE.s8).child(sectionEyebrow(t, "History", String(planet.history.length))).children(
    planet.history.map(
      (entry) => v_flex25().gap(SPACE.s2).py(SPACE.s3).child(
        h_flex30().justify_between().text_size(TEXT_SIZE.caption).child(div35().text_color(t.textDim).child(entry.source)).child(div35().text_color(t.textDim).child(formatClock(entry.atMs)))
      ).child(div35().text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).child(entry.summary))
    )
  );
}
function renderBodyActionFooter(props2, planet) {
  const { t, handlers } = props2;
  const actions = props2.bodyActionsFor(planet);
  return h_flex30().w_full().gap(SPACE.s6).child(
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
}

// src/mods/simian-space/views/inspector/subjects/card.ts
import { h_flex as h_flex32, v_flex as v_flex26 } from "gpui-base";
import { div as div37, svg as svg6 } from "gpui-kit";

// src/mods/simian-space/ui/label-value.ts
import { h_flex as h_flex31 } from "gpui-base";
import { div as div36 } from "gpui-kit";
var LABEL_VALUE_TONE_COLOR = {
  default: (t) => t.textMuted,
  muted: (t) => t.textDim,
  primary: (t) => t.text,
  cyan: (t) => t.cyan,
  link: (t) => t.link,
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  error: (t) => t.error,
  decision: (t) => t.decision
};
var BUILD_VALUE_TEXT = {
  end: (_t, value, color) => div36().text_color(color).truncate().child(value),
  start: (t, value, color) => tailLine(t, value, { color })
};
function labelValue(t, options) {
  const tone = options.tone ?? (options.muted === true ? "muted" : "default");
  const valueColor = LABEL_VALUE_TONE_COLOR[tone](t);
  const truncate = options.truncate ?? "end";
  const valueEl = options.valueZone ?? BUILD_VALUE_TEXT[truncate](t, options.value ?? "", valueColor);
  return h_flex31().when(Boolean(options.id), (el) => el.id(options.id ?? "")).when(Boolean(options.tooltip), (el) => el.tooltip(options.tooltip ?? "")).w_full().justify_between().gap(SPACE.s12).text_size(TEXT_SIZE.body).child(div36().flex_none().text_color(t.textDim).child(options.label)).child(valueEl);
}

// src/mods/simian-space/views/inspector/subjects/card.ts
var SUBTITLE_STATION_MAX_W = 160;
function renderCardInspector(props2, factory, factoryIndex, card, fromStation) {
  const station = card.stationId !== null ? factoryIndex.stationById.get(card.stationId) ?? null : null;
  const parentKey = cardParentKey(card);
  const parentCard = parentKey !== null ? factoryIndex.cardByKey.get(parentKey) ?? null : null;
  const familyTargetKey = card.isParent ? cardIdentityKey(card) : parentKey;
  const body = [];
  const pushSection = (el) => {
    body.push(body.length > 0 ? el.mt(SPACE.s14) : el);
  };
  if (fromStation !== null) {
    pushSection(renderCardBackButton(props2, factory, card, fromStation));
  }
  if (card.discrepancy !== null) {
    pushSection(renderCardDiscrepancyBanner(props2, card.discrepancy));
  }
  pushSection(renderCardStatusSection(props2, card, station));
  appendCardRelationsSections(props2, factory, factoryIndex, card, parentCard, body, pushSection);
  appendCardBlockersSection(props2, factory, factoryIndex, card, body, pushSection);
  if (card.latestEvidence) {
    pushSection(separator(props2.t));
    pushSection(
      v_flex26().gap(SPACE.s5).child(sectionEyebrow(props2.t, "Latest Evidence")).child(
        div37().text_size(TEXT_SIZE.lead).text_color(props2.t.textMuted).child(card.latestEvidence)
      )
    );
  }
  return inspectorFrame(
    props2,
    formatCardHeaderTitle(card.number, card.itemType),
    renderCardSubtitle(props2, card, station),
    body,
    renderCardActions(props2, factoryIndex, card, familyTargetKey),
    { bodyGap: SPACE.s0 }
  );
}
function renderCardBackButton(props2, factory, card, fromStation) {
  const { t, handlers } = props2;
  return h_flex32().id("issue-back-lane").px(SPACE.s8).py(SPACE.s6).gap(SPACE.s6).items_center().bg(t.cardBg).text_size(TEXT_SIZE.body).text_color(t.textMuted).cursor_pointer().hover((s) => s.bg(t.hoverBg).text_color(t.text)).on_click((_e, cx) => {
    cx.stop_propagation();
    handlers.onBackToStation(factory.id, fromStation.id, card.id, cx);
  }).child(svg6(ICONS.back).size(ICON_SIZE.md).flex_none().text_color(t.textMuted)).child(`Back to ${fromStation.label} station`);
}
function renderCardDiscrepancyBanner(props2, discrepancy) {
  const { t } = props2;
  return v_flex26().p(SPACE.s10).gap(SPACE.s4).bg(t.discrepancyFill).border_l(RULE.accent).border_color(t.discrepancy).child(
    div37().text_size(TEXT_SIZE.caption).font_semibold().text_color(t.discrepancy).child("◆ BOARD DISCREPANCY")
  ).child(div37().text_size(TEXT_SIZE.bodyLg).text_color(t.text).child(discrepancy));
}
function renderCardStatusSection(props2, card, station) {
  const { t, nowMs } = props2;
  const meta = ISSUE_KIND_PRESENTATION[card.kind];
  const stationLabel = station ? `${station.code} · ${station.label}` : "Unclassified";
  const kindValue = card.kindSource !== null ? `${meta.glyph} ${meta.label} (${KIND_SOURCE_LABEL[card.kindSource]})` : `${meta.glyph} ${meta.label}`;
  const placedAgo = formatAgeAgo(card.placedAtMs, nowMs);
  const execFields = summarizeCardExecutionFields(card);
  const prField = formatCardPullRequest(card);
  return v_flex26().gap(SPACE.s7).child(div37().text_size(TEXT_SIZE.titleXs).font_semibold().text_color(t.text).child(card.title)).child(labelValue(t, { label: "Station", value: stationLabel, muted: card.stationId === null })).child(labelValue(t, { label: "Tracker state", value: TRACKER_STATE_LABEL[card.trackerState] })).child(labelValue(t, { label: "Kind", value: kindValue, muted: card.kind === "unknown" })).child(
    labelValue(t, { label: "Placed", value: placedAgo ?? "Unknown", muted: placedAgo === null })
  ).child(labelValue(t, { label: "Pull request", value: prField.text, muted: prField.muted })).when(
    execFields.seat !== null,
    (el) => el.child(labelValue(t, { label: "Seat", value: execFields.seat ?? "" }))
  ).when(
    execFields.worktree !== null,
    (el) => el.child(
      labelValue(t, {
        label: "Worktree",
        value: execFields.worktree ?? "",
        truncate: "start",
        id: `insp-card-worktree-${card.id}`,
        tooltip: execFields.worktree ?? ""
      })
    )
  ).when(
    execFields.unavailableLine !== null,
    (el) => el.child(
      emptyState(t, {
        variant: "inline",
        tone: "dim",
        size: "sm",
        description: execFields.unavailableLine ?? ""
      })
    )
  );
}
function appendCardRelationsSections(props2, factory, factoryIndex, card, parentCard, body, pushSection) {
  const { t, handlers } = props2;
  if (parentCard) {
    const parentRefLabel = parentCard.number !== null ? formatCardRefLabel(
      parentCard.repository !== null ? `${parentCard.repository}#${parentCard.number}` : `#${parentCard.number}`,
      card.repository,
      factoryIndex.ambiguousNumbers
    ) : formatCardNumber(parentCard.number, parentCard.itemType);
    pushSection(separator(t));
    const parentScrollIndex = body.length;
    pushSection(
      h_flex32().id("issue-parent-btn").px(SPACE.s8).py(SPACE.s8).justify_between().items_center().bg(t.cardBg).border_l(RULE.accent).border_color(t.familyHighlight).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
        cx.stop_propagation();
        handlers.onSelectIssue(factory.id, parentCard.id, null, cx, parentScrollIndex);
      }).child(
        div37().text_size(TEXT_SIZE.bodyLg).text_color(t.familyHighlight).truncate().child(`Parent ${parentRefLabel} · ${parentCard.title}`)
      ).child(div37().flex_none().text_size(TEXT_SIZE.body).text_color(t.textMuted).child("Open"))
    );
  }
  if (card.childKeys.length > 0) {
    pushSection(separator(t));
    pushSection(
      v_flex26().gap(SPACE.s5).child(sectionEyebrow(t, "Child Cards", `${card.childKeys.length} linked`)).child(
        div37().text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).child(
          card.childKeys.map((k) => formatCardRefLabel(k, card.repository, factoryIndex.ambiguousNumbers)).join(", ")
        )
      )
    );
  }
}
function appendCardBlockersSection(props2, factory, factoryIndex, card, body, pushSection) {
  const { t } = props2;
  const blockers = resolveCardBlockers(card, factoryIndex.cardByKey, factoryIndex.ambiguousNumbers);
  if (blockers === null) return;
  pushSection(separator(t));
  pushSection(sectionEyebrow(t, "Blocked by", blockers.countLabel));
  if (blockers.entries.length === 0) {
    body.push(
      div37().mt(SPACE.s5).text_size(TEXT_SIZE.body).text_color(t.textDim).child("Blocker references unavailable for this account.")
    );
    return;
  }
  for (let idx = 0; idx < blockers.entries.length; idx += 1) {
    const entry = blockers.entries[idx];
    if (!entry) continue;
    body.push(renderCardBlockerRow(props2, factory, entry, idx, body.length));
  }
}
function renderCardBlockerRow(props2, factory, entry, idx, rowScrollIndex) {
  const { t, handlers } = props2;
  if (entry.kind === "card") {
    const fullLabel = `${entry.label} · ${entry.card.title}`;
    return h_flex32().id(`issue-blocker-${idx}`).mt(SPACE.s5).px(SPACE.s8).py(SPACE.s7).justify_between().items_center().gap(SPACE.s8).bg(t.cardBg).border_l(RULE.accent).border_color(t.link).cursor_pointer().hover((s) => s.bg(t.hoverBg)).tooltip(fullLabel).on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onSelectIssue(factory.id, entry.card.id, null, cx, rowScrollIndex);
    }).child(
      div37().min_w(SPACE.s0).text_size(TEXT_SIZE.bodyLg).text_color(t.link).truncate().child(fullLabel)
    ).child(
      h_flex32().flex_none().items_center().gap(SPACE.s6).when(
        entry.stateLabel !== null,
        (s) => s.child(
          div37().text_size(TEXT_SIZE.caption).text_color(t.textDim).child(entry.stateLabel ?? "")
        )
      ).child(div37().text_size(TEXT_SIZE.body).text_color(t.textMuted).child("Inspect"))
    );
  }
  return h_flex32().mt(SPACE.s5).px(SPACE.s8).py(SPACE.s6).justify_between().items_center().gap(SPACE.s8).bg(t.cardBg).child(
    div37().min_w(SPACE.s0).text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).truncate().child(entry.label)
  ).child(
    div37().flex_none().text_size(TEXT_SIZE.caption).text_color(t.textDim).child("Not on board")
  );
}
function renderCardActions(props2, factoryIndex, card, familyTargetKey) {
  const { t, handlers } = props2;
  const ghAction = props2.externalUrlActionFor(card.url);
  return h_flex32().w_full().gap(SPACE.s6).child(
    actionButton(t, {
      id: "iss-show-family",
      label: "Show family",
      active: familyTargetKey !== null && props2.familyKey === familyTargetKey,
      disabled: familyTargetKey === null,
      tooltip: familyTargetKey === null ? "Card has no parent or child family on this board" : `Highlight parent ${formatCardRefLabel(familyTargetKey, card.repository, factoryIndex.ambiguousNumbers)} and its children across stations`,
      onClick: (cx) => {
        if (familyTargetKey !== null) handlers.onShowFamily(familyTargetKey, cx);
      }
    })
  ).child(
    actionButton(t, {
      id: "iss-locate-agent",
      label: "Locate agent",
      disabled: card.bodyId === null,
      tooltip: card.bodyId === null ? CARD_AGENT_UNAVAILABLE_TOOLTIP : "Visit agent planet",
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
}
function renderCardSubtitle(props2, card, station) {
  const { t } = props2;
  const repoText = formatCardRepository(card);
  const stationSubtitle = station?.label ?? "Unclassified";
  return h_flex32().w_full().min_w(SPACE.s0).items_center().gap(SPACE.s4).text_size(TEXT_SIZE.body).text_color(t.textDim).child(
    tailLine(t, repoText, {
      id: `insp-card-repo-${card.id}`,
      ...card.repository !== null ? { tooltip: repoText } : {},
      color: t.textDim
    }).flex_shrink(1)
  ).child(div37().flex_none().child("·")).child(
    div37().id(`insp-card-station-sub-${card.id}`).flex_shrink(0).min_w(SPACE.s0).max_w(SUBTITLE_STATION_MAX_W).truncate().child(stationSubtitle)
  );
}

// src/mods/simian-space/views/inspector/subjects/decisions.ts
import { h_flex as h_flex33, v_flex as v_flex27 } from "gpui-base";
import { div as div38 } from "gpui-kit";
function renderDecisionsInspector(props2, factory, stations) {
  const { t } = props2;
  const body = [
    div38().text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).child(
      "Each decision station and its recorded card count. Parked items and live agent alerts are tracked separately."
    ),
    ...stations.length > 0 ? stations.map((st) => renderDecisionStationCard(props2, factory, st)) : [
      div38().py(SPACE.s14).text_size(TEXT_SIZE.lead).text_color(t.textDim).child("No decision stations are defined on this board.")
    ]
  ];
  return inspectorFrame(
    props2,
    `Factory Decisions (${factory.decisionCount})`,
    `${factory.name} · Excludes Parked`,
    body
  );
}
function renderDecisionStationCard(props2, factory, st) {
  const { t, nowMs, handlers } = props2;
  const isUnavailable = st.presence === "blueprint-only";
  const count = st.cardIds.length;
  const countLabel = isUnavailable ? "Unavailable" : count === 0 ? "Empty" : `${count} ${count === 1 ? "card" : "cards"}`;
  const oldestAgo = formatAgeAgo(st.oldestPlacedAtMs, nowMs);
  const detailText = isUnavailable ? "Defined in blueprint; absent on this board" : count === 0 ? "No cards currently recorded here" : oldestAgo !== null ? `Oldest placed ${oldestAgo}` : "Placement time unknown";
  return v_flex27().id(`decisions-station-${st.id}`).p(SPACE.s11).gap(SPACE.s6).bg(t.cardBg).border_l(RULE.accent).border_color(!isUnavailable && count > 0 ? t.decision : t.hairline).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    handlers.onFollowStationExit(factory.id, st.id, cx);
  }).child(
    h_flex33().w_full().justify_between().items_center().gap(SPACE.s8).child(
      div38().min_w(SPACE.s0).text_size(TEXT_SIZE.leadLg).font_semibold().text_color(isUnavailable ? t.textDim : t.text).truncate().child(`${st.code} · ${st.label}`)
    ).child(
      div38().flex_none().text_size(TEXT_SIZE.body).font_semibold().text_color(!isUnavailable && count > 0 ? t.decision : t.textDim).child(countLabel)
    )
  ).child(
    h_flex33().w_full().justify_between().items_center().gap(SPACE.s8).child(
      div38().min_w(SPACE.s0).text_size(TEXT_SIZE.compact).text_color(t.textDim).truncate().child(detailText)
    ).child(
      div38().flex_none().text_size(TEXT_SIZE.compact).text_color(isUnavailable ? t.textDim : t.link).child(isUnavailable ? "Details" : "Open")
    )
  );
}

// src/mods/simian-space/views/inspector/subjects/event.ts
import { v_flex as v_flex28 } from "gpui-base";
import { div as div39 } from "gpui-kit";
function renderEventInspector(props2, ev) {
  const { t, index, nowMs, handlers, eventsPresentation } = props2;
  const timeInfo = formatEventInspectorTime(
    ev.atMs,
    nowMs,
    eventsPresentation.inspectorSubtitleKind
  );
  const linkedBody = ev.bodyId !== null ? index.bodyById.get(ev.bodyId) ?? null : null;
  const placedSystem = ev.systemId !== null ? index.systemById.get(ev.systemId) ?? null : null;
  const bodyStatus = linkedBody?.status ?? null;
  const badge = eventBadgePresentation(ev, bodyStatus, eventsPresentation);
  const eventText = formatEventDisplay(ev, linkedBody, placedSystem);
  const body = [
    v_flex28().gap(SPACE.s6).child(
      labelValue(t, {
        label: eventsPresentation.inspectorKindLabel,
        value: badge.label,
        muted: badge.tone === "unknown"
      })
    ).child(
      labelValue(t, {
        label: eventsPresentation.inspectorTimeLabel,
        value: timeInfo.value,
        muted: timeInfo.muted
      })
    ),
    separator(t),
    div39().text_size(TEXT_SIZE.subhead).text_color(t.text).child(eventText.detail)
  ];
  const footer = ev.bodyId !== null ? actionButton(t, {
    id: "ev-goto-agent",
    label: "Inspect agent",
    onClick: (cx) => {
      if (ev.bodyId) handlers.onSelectPlanet(ev.bodyId, cx);
    }
  }) : void 0;
  return inspectorFrame(props2, eventText.title, timeInfo.subtitle, body, footer);
}

// src/mods/simian-space/views/inspector/subjects/machine.ts
import { h_flex as h_flex34, v_flex as v_flex29 } from "gpui-base";
import { div as div40 } from "gpui-kit";
function renderMachineInspector(props2, machine) {
  const { t, index, handlers } = props2;
  const systems = index.systemsByMachine.get(machine.id) ?? [];
  const remoteHelpers = index.remoteHelpersByMachine.get(machine.id) ?? [];
  const body = [
    renderMachineMetadataSection(props2, machine),
    separator(t),
    renderMachineSystemsSection(props2, machine, systems)
  ];
  if (remoteHelpers.length > 0) {
    body.push(separator(t), renderMachineRemoteHelpersSection(props2, remoteHelpers));
  }
  const footer = actionButton(t, {
    id: "insp-zoom-machine",
    label: "View machine",
    onClick: (cx) => handlers.onZoomMachine(machine.id, cx)
  });
  return inspectorFrame(
    props2,
    machine.displayName,
    `Machine · ${formatMachineSummary(systems.length, remoteHelpers.length)}`,
    body,
    footer
  );
}
function renderMachineMetadataSection(props2, machine) {
  const { t, snapshot, index, nowMs } = props2;
  const connLabel = formatConnection(machine.connection, machine.lastSeenMs, nowMs);
  const connMuted = machine.connection !== "connected";
  const workingValue = formatMachineWorkingValue(machine);
  const attentionSummary = summarizeMachineAttentionUnavailable(
    machine,
    snapshot.attentionQueue,
    index
  );
  const needsYouRow = formatMachineNeedsYouRow(machine.attentionCount, attentionSummary);
  const gpuAbsentLine = machine.gpuUtilization === null ? formatUnavailableLine(["GPU"]) : null;
  return v_flex29().gap(SPACE.s6).child(labelValue(t, { label: "Connection", value: connLabel, muted: connMuted })).child(labelValue(t, { label: "Working agents", value: workingValue })).child(
    labelValue(t, {
      label: "Needs you",
      value: needsYouRow.value,
      muted: false,
      ...needsYouRow.tooltip !== null ? { id: `insp-machine-needs-${machine.id}`, tooltip: needsYouRow.tooltip } : {}
    })
  ).when(
    machine.gpuUtilization !== null,
    (el) => el.child(labelValue(t, { label: "GPU", value: machine.gpuUtilization ?? "" }))
  ).when(
    gpuAbsentLine !== null,
    (el) => el.child(
      emptyState(t, {
        variant: "inline",
        tone: "dim",
        size: "sm",
        description: gpuAbsentLine ?? ""
      })
    )
  );
}
function renderMachineSystemsSection(props2, machine, systems) {
  const { t, handlers } = props2;
  const showAllSystems = props2.expandedLists.has("insp-machine-systems");
  const selectedSystemId = props2.selection.kind === "system" ? props2.selection.systemId : null;
  const systemsSample = showAllSystems ? { shown: systems, remainder: 0 } : sampleWithPriority(systems, MAX_INSPECTOR_ROWS, (sys) => sys.attentionCount > 0, {
    isSelected: (sys) => selectedSystemId !== null && sys.id === selectedSystemId
  });
  return v_flex29().gap(SPACE.s6).child(sectionEyebrow(t, "Systems on Machine", String(systems.length))).children(systemsSample.shown.map((sys) => renderMachineSystemRow(props2, machine, sys))).when(
    systemsSample.remainder > 0 || showAllSystems && systems.length > MAX_INSPECTOR_ROWS,
    (el) => el.child(
      actionButton(t, {
        id: "insp-systems-toggle",
        label: systemsSample.remainder > 0 ? `+${systemsSample.remainder} more · Show all ${systems.length} systems` : `Show top ${MAX_INSPECTOR_ROWS} systems`,
        onClick: (cx) => handlers.onToggleExpandedList("insp-machine-systems", cx)
      })
    )
  );
}
function renderMachineSystemRow(props2, machine, sys) {
  const { t, handlers } = props2;
  return h_flex34().id(`insp-m-sys-${sys.id}`).px(SPACE.s8).py(SPACE.s8).justify_between().items_center().bg(t.cardBg).when(sys.attentionCount > 0, (el) => el.border_l(RULE.accent).border_color(t.blocked)).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    handlers.onZoomSystem(sys.id, cx);
  }).child(
    v_flex29().min_w(SPACE.s0).gap(SPACE.s2).child(
      div40().text_size(TEXT_SIZE.lead).font_semibold().text_color(t.text).truncate().child(sys.name)
    ).child(
      div40().text_size(TEXT_SIZE.compact).text_color(t.textDim).truncate().child(
        formatSystemActivityLine({
          attentionCount: sys.attentionCount,
          attentionLastKnown: isSystemAttentionLastKnown(sys),
          working: {
            live: sys.liveWorkingCount,
            lastKnown: sys.lastKnownWorkingCount
          },
          bodyCount: sys.planetIds.length + sys.moonCount,
          machineConnection: machine.connection
        })
      )
    )
  ).child(div40().flex_none().text_size(TEXT_SIZE.body).text_color(t.textMuted).child("Open"));
}
function renderMachineRemoteHelpersSection(props2, remoteHelpers) {
  const { t } = props2;
  return v_flex29().gap(SPACE.s6).child(sectionEyebrow(t, "Hosted here, shown elsewhere", String(remoteHelpers.length))).children(remoteHelpers.map((entry) => renderMachineRemoteHelperRow(props2, entry)));
}
function renderMachineRemoteHelperRow(props2, entry) {
  const { t, index, handlers } = props2;
  const { helper, planet, system } = entry;
  const placedMachineName = system?.machineName ?? planet.machineName;
  const targetSummary = helper.role === "moon" ? `Planet: ${planet.label} (${placedMachineName})` : `System: ${system?.name ?? helper.systemName} (${placedMachineName})`;
  return v_flex29().id(`insp-m-remote-${helper.id}`).px(SPACE.s8).py(SPACE.s7).gap(SPACE.s4).bg(t.cardBg).when(
    hasWaitingInSubtree(helper, index),
    (el) => el.border_l(RULE.accent).border_color(t.blocked)
  ).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    handlers.onZoomPlanet(planet.id, cx);
  }).child(
    h_flex34().w_full().justify_between().items_center().gap(SPACE.s6).child(
      div40().min_w(SPACE.s0).text_size(TEXT_SIZE.bodyLg).font_semibold().text_color(t.text).truncate().child(bodyLabel(helper))
    ).child(
      statusBadge(t, helper.status, {
        compact: true,
        lastKnown: isHostUnavailable(helper, index)
      })
    )
  ).child(
    h_flex34().w_full().justify_between().items_center().gap(SPACE.s6).child(
      div40().min_w(SPACE.s0).text_size(TEXT_SIZE.compact).text_color(t.textDim).truncate().child(targetSummary)
    ).child(
      div40().flex_none().text_size(TEXT_SIZE.compact).text_color(t.link).child("Open planet")
    )
  );
}

// src/mods/simian-space/views/inspector/subjects/station.ts
import { Input as Input2, v_flex as v_flex33 } from "gpui-base";
import { div as div44 } from "gpui-kit";

// src/mods/simian-space/views/inspector/parts/station-lane-row.ts
import { h_flex as h_flex35, v_flex as v_flex30 } from "gpui-base";
import { div as div41 } from "gpui-kit";
function renderStationLaneRow(input) {
  const { t, card, rowHeight, familyIdSet, zeroFamilyMatches, ambiguousNumbers, nowMs } = input;
  const inFamily = familyIdSet?.has(card.id) ?? false;
  const dimMode = familyIdSet === null || inFamily ? "none" : zeroFamilyMatches ? "marks" : "row";
  const dimMarks = dimMode === "marks";
  const hasDiscrepancy = card.discrepancy !== null;
  const refLabel = resolveCardRefLabel(card, ambiguousNumbers);
  const rowTooltip = formatCardRowTooltip(card, refLabel);
  const titleLead = buildLaneRowTitleLead(t, card, refLabel, dimMarks);
  return v_flex30().w_full().h(rowHeight).flex_none().pb(SPACE.s6).child(
    v_flex30().id(`lane-row-${card.id}`).w_full().flex_1().justify_center().px(SPACE.s9).gap(SPACE.s3).bg(inFamily ? t.familyFill : t.cardBg).when(inFamily, (el) => el.border_l(RULE.accent).border_color(t.familyHighlight)).when(
      !inFamily && hasDiscrepancy,
      (el) => el.border_l(RULE.accent).border_color(dimMarks ? t.hairline : t.discrepancy)
    ).when(
      !(inFamily || hasDiscrepancy) && card.flag !== null,
      (el) => el.border_l(RULE.accent).border_color(dimMarks ? t.hairline : t.cardFlag)
    ).when(dimMode === "row", (el) => el.opacity(OPACITY.mutedRow)).cursor_pointer().tooltip(rowTooltip).hover((s) => s.bg(t.hoverBg)).child(
      h_flex35().w_full().items_center().justify_between().gap(SPACE.s6).child(titleLead).when(
        card.placedAtMs !== null,
        (w) => w.child(
          div41().flex_none().text_size(TEXT_SIZE.caption).text_color(t.textDim).child(`Placed ${formatAgeLabel(card.placedAtMs, nowMs)}`)
        )
      )
    ).when(
      card.waitReason !== null || hasDiscrepancy,
      (w) => w.child(buildLaneRowDetail(t, card, hasDiscrepancy, dimMarks))
    )
  );
}
function buildLaneRowTitleLead(t, card, refLabel, dimMarks) {
  const meta = ISSUE_KIND_PRESENTATION[card.kind];
  const hidePrefix = shouldHideQueueCardPrefix(card);
  const glyphEl = div41().text_size(TEXT_SIZE.body).text_color(toneColor(t, meta.tone)).child(meta.glyph);
  if (dimMarks) {
    glyphEl.opacity(OPACITY.mutedRow);
  }
  const titleLead = h_flex35().items_center().gap(SPACE.s6).min_w(SPACE.s0).child(glyphEl);
  if (card.isParent) {
    const mark = div41().flex_none().text_size(TEXT_SIZE.mini).text_color(t.link).child("⑂");
    if (dimMarks) mark.opacity(OPACITY.mutedRow);
    titleLead.child(mark);
  }
  return titleLead.when(
    !hidePrefix,
    (el) => el.child(
      div41().flex_none().text_size(TEXT_SIZE.body).font_semibold().text_color(t.textMuted).child(refLabel)
    )
  ).child(div41().text_size(TEXT_SIZE.lead).text_color(t.text).truncate().child(card.title));
}
function buildLaneRowDetail(t, card, hasDiscrepancy, dimMarks) {
  const detailEl = div41().text_size(TEXT_SIZE.compact).text_color(hasDiscrepancy ? t.discrepancy : t.textDim).truncate().child(card.waitReason ?? "◆ Board discrepancy");
  if (dimMarks) {
    detailEl.opacity(OPACITY.mutedRow);
  }
  return detailEl;
}
function resolveCardRefLabel(card, ambiguousNumbers) {
  if (card.number === null) {
    return formatCardNumber(card.number, card.itemType);
  }
  const rawRef = card.repository !== null ? `${card.repository}#${card.number}` : `#${card.number}`;
  return formatCardRefLabel(rawRef, card.repository, ambiguousNumbers);
}

// src/mods/simian-space/views/inspector/parts/station-summary.ts
import { h_flex as h_flex37, v_flex as v_flex32 } from "gpui-base";
import { div as div43 } from "gpui-kit";

// src/mods/simian-space/views/inspector/parts/station-exits.ts
import { h_flex as h_flex36, v_flex as v_flex31 } from "gpui-base";
import { div as div42 } from "gpui-kit";
function renderStationExitsSection(input) {
  const { props: props2, factory, factoryIndex, station, visibleExitRows } = input;
  const { t, handlers } = props2;
  const exitWindow = computeStationExitWindow(
    props2.stationExitStart ?? 0,
    visibleExitRows,
    station.exits.length
  );
  const visibleExits = station.exits.slice(exitWindow.start, exitWindow.end);
  const exitRows = visibleExits.map(
    (exit, offset) => renderExitRow(props2, factory, factoryIndex, station, exit, exitWindow.start + offset)
  );
  const exitsHeader = renderExitsHeader(t, station.exits.length, exitWindow, handlers);
  const exitsList = v_flex31().id("station-exits-list").w_full().gap(STATION_EXIT_ROW_GAP_H).when(
    exitWindow.paged,
    (el) => el.on_scroll_wheel((event, cx) => {
      const dy = event.delta.y;
      if (dy === 0) return;
      cx.stop_propagation();
      handlers.onStepStationExits(dy < 0 ? 1 : -1, "row", exitWindow.count, exitWindow.total, cx);
    })
  ).children(exitRows);
  return v_flex31().id("station-exits-section").gap(STATION_EXITS_HEADER_GAP_H).child(exitsHeader).child(exitsList);
}
function renderExitsHeader(t, totalExits, exitWindow, handlers) {
  return h_flex36().id("station-exits-header").w_full().h(STATION_EXITS_HEADER_H).flex_none().items_center().justify_between().gap(SPACE.s8).child(
    div42().text_size(TEXT_SIZE.caption).font_semibold().text_color(t.textDim).child(`LEGAL EXITS (${totalExits})`)
  ).when(
    exitWindow.paged,
    (el) => el.child(
      h_flex36().flex_none().items_center().gap(SPACE.s6).child(
        div42().id("station-exits-range").text_size(TEXT_SIZE.caption).text_color(t.textDim).child(exitWindow.rangeText ?? "")
      ).child(
        renderExitPageButton(t, {
          id: "station-exits-prev",
          label: "Prev",
          tooltip: "Previous exits",
          enabled: exitWindow.canPrev,
          direction: -1,
          exitWindow,
          handlers
        })
      ).child(
        renderExitPageButton(t, {
          id: "station-exits-next",
          label: "Next",
          tooltip: "Next exits",
          enabled: exitWindow.canNext,
          direction: 1,
          exitWindow,
          handlers
        })
      )
    )
  );
}
function renderExitPageButton(t, options) {
  const { id, label, tooltip, enabled, direction, exitWindow, handlers } = options;
  return div42().id(id).px(SPACE.s5).py(SPACE.s1).bg(t.cardBg).border(RULE.hairline).border_color(enabled ? t.borderStrong : t.hairline).text_size(TEXT_SIZE.tag).text_color(enabled ? t.textMuted : t.textDim).tooltip(tooltip).when(
    enabled,
    (btn) => btn.cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.cyan).text_color(t.text)).on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onStepStationExits(direction, "page", exitWindow.count, exitWindow.total, cx);
    })
  ).when(!enabled, (btn) => btn.opacity(OPACITY.disabled)).child(label);
}
function renderExitRow(props2, factory, factoryIndex, station, exit, absIdx) {
  const { t, handlers } = props2;
  const target = resolveStationExitTarget(exit, factoryIndex.stationById);
  const conditionLabel = formatExitCondition(exit.condition);
  const conditionTooltip = formatExitConditionTooltip(exit.condition);
  const conditionEl = div42().min_w(SPACE.s0).text_color(t.textDim).truncate().tooltip(conditionTooltip).child(conditionLabel);
  const baseRow = h_flex36().id(`exit-link-${station.id}-${absIdx}`).w_full().h(STATION_EXIT_ROW_H).flex_none().px(SPACE.s4).items_center().justify_between().gap(SPACE.s8).text_size(TEXT_SIZE.compact);
  if (target.kind === "station") {
    const isRework = isReviewReworkExit(station.phaseId, target.station.phaseId);
    const targetStationId = target.station.id;
    return baseRow.cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onFollowStationExit(factory.id, targetStationId, cx);
    }).child(
      isRework ? h_flex36().flex_none().items_center().gap(SPACE.s5).child(div42().text_color(t.link).child(`-> ${exit.label}`)).child(renderReworkBadge(t)) : div42().flex_none().text_color(t.link).child(`-> ${exit.label}`)
    ).child(conditionEl);
  }
  if (target.kind === "unavailable") {
    const isRework = isReviewReworkExit(station.phaseId, target.station.phaseId);
    return baseRow.child(
      h_flex36().flex_none().items_center().gap(SPACE.s5).child(div42().text_color(t.textDim).child(`-> ${exit.label}`)).when(isRework, (el) => el.child(renderReworkBadge(t))).child(div42().text_size(TEXT_SIZE.mini).text_color(t.textDim).child("(Unavailable)"))
    ).child(conditionEl);
  }
  return baseRow.child(div42().flex_none().text_color(t.textMuted).child(`-> ${exit.label}`)).child(conditionEl);
}
function renderReworkBadge(t) {
  return div42().px(SPACE.s4).bg(t.cyanFill).border(RULE.hairline).border_color(t.cyan).text_size(TEXT_SIZE.micro).font_semibold().text_color(t.cyan).child("Rework");
}

// src/mods/simian-space/views/inspector/parts/station-summary.ts
function renderStationSummarySection(input) {
  const {
    props: props2,
    factory,
    factoryIndex,
    station,
    presenceNote,
    metricsSummary,
    metricCells,
    summaryCap,
    summaryLayout
  } = input;
  const { t } = props2;
  const summaryParts = [];
  if (presenceNote !== null) {
    summaryParts.push(renderPresenceNote(t, presenceNote));
  }
  const metricsEl = renderMetricsSection(t, metricCells, metricsSummary);
  if (metricsEl !== null) {
    summaryParts.push(metricsEl);
  }
  if (station.exits.length > 0) {
    if (summaryParts.length > 0) {
      summaryParts.push(separator(t).id("station-summary-divider"));
    }
    summaryParts.push(
      renderStationExitsSection({
        props: props2,
        factory,
        factoryIndex,
        station,
        visibleExitRows: summaryLayout.visibleExitRows
      })
    );
  }
  if (summaryParts.length === 0) {
    return null;
  }
  if (summaryLayout.mode === "scroll-all") {
    return v_flex32().id("station-summary-scroll").w_full().flex_none().h(summaryCap).overflow_y_scrollbar().px(SPACE.s16).py(STATION_SUMMARY_PAD_Y).gap(STATION_SUMMARY_BLOCK_GAP).children(summaryParts);
  }
  return v_flex32().id("station-summary-fit").w_full().flex_none().px(SPACE.s16).py(STATION_SUMMARY_PAD_Y).gap(STATION_SUMMARY_BLOCK_GAP).children(summaryParts);
}
function renderPresenceNote(t, presenceNote) {
  return v_flex32().id("station-presence-note").w_full().h(STATION_PRESENCE_NOTE_H).flex_none().overflow_hidden().px(SPACE.s8).py(STATION_PRESENCE_NOTE_PAD_Y).gap(STATION_PRESENCE_NOTE_GAP_H).bg(t.cardBg).border_l(RULE.accent).border_color(t.borderStrong).tooltip(`${presenceNote.title}: ${presenceNote.detail}`).child(
    div43().id("station-presence-note-title").h(STATION_PRESENCE_NOTE_TITLE_H).flex_none().text_size(TEXT_SIZE.caption).font_semibold().text_color(t.textMuted).truncate().child(presenceNote.title)
  ).child(
    div43().id("station-presence-note-detail").w_full().h(STATION_PRESENCE_NOTE_BODY_H).flex_none().overflow_hidden().text_size(TEXT_SIZE.body).line_height(`${STATION_PRESENCE_NOTE_BODY_LINE_H}px`).text_color(t.text).child(presenceNote.detail)
  );
}
function renderMetricsSection(t, metricCells, metricsSummary) {
  if (metricCells.length > 0) {
    return v_flex32().id("station-metrics-section").gap(STATION_UNAVAILABLE_GAP_H).child(
      h_flex37().id("station-metrics-row").w_full().h(STATION_METRICS_ROW_H).flex_none().gap(SPACE.s6).children(metricCells.map((cell) => renderMetricCell(t, cell)))
    ).when(
      metricsSummary?.unavailableLine !== null,
      (el) => el.child(renderUnavailableLine(t, metricsSummary?.unavailableLine ?? ""))
    );
  }
  if (metricsSummary !== null && metricsSummary.unavailableLine !== null) {
    return renderUnavailableLine(t, metricsSummary.unavailableLine);
  }
  return null;
}
function renderMetricCell(t, cell) {
  return v_flex32().id(`station-metric-${cell.id}`).flex_1().min_w(SPACE.s0).h_full().justify_center().px(SPACE.s6).py(SPACE.s4).gap(SPACE.s1).bg(t.cardBg).child(div43().text_size(TEXT_SIZE.tag).text_color(t.textDim).truncate().child(cell.label)).child(
    div43().text_size(TEXT_SIZE.body).font_medium().text_color(t.textMuted).truncate().child(cell.value)
  );
}
function renderUnavailableLine(t, text) {
  return div43().id("station-metrics-unavailable").h(STATION_UNAVAILABLE_LINE_H).flex_none().text_size(TEXT_SIZE.compact).text_color(t.textDim).truncate().child(text);
}

// src/mods/simian-space/views/inspector/subjects/station.ts
var LANE_ROW_COMPACT_H = STATION_QUEUE_ONE_ROW_H;
var LANE_ROW_DETAIL_H = STATION_QUEUE_DETAIL_ROW_H;
var STATION_QUEUE_SEARCH_H = 76;
function renderStationInspector(props2, factory, factoryIndex, station, allLaneCards, isUnclassified) {
  const { t, laneFilter, laneSearchInput, family, nowMs, handlers } = props2;
  const filtered = filterLane(allLaneCards, laneFilter, factoryIndex.cardSearchText);
  const familyIdSet = family !== null ? family.memberIssueIdSet : null;
  const familyMatches = countFamilyMatches(filtered, familyIdSet);
  const zeroFamilyMatches = familyIdSet !== null && familyMatches === 0;
  const queueSummaryText = formatStationQueueSummary({
    shown: filtered.length,
    total: allLaneCards.length,
    familyActive: familyIdSet !== null,
    familyMatches
  });
  const presenceNote = station ? formatPresenceNote(station.presence) : null;
  const metricsSummary = station ? summarizeStationMetrics(station.metrics) : null;
  const metricCells = station ? formatStationMetricCells(station.metrics) : [];
  const fromStationId = station?.id ?? null;
  const emptyLaneText = station?.presence === "blueprint-only" ? "Unavailable on this board." : "No cards match the filter.";
  const rowHeights = filtered.map(
    (card) => card.waitReason !== null || card.discrepancy !== null ? LANE_ROW_DETAIL_H : LANE_ROW_COMPACT_H
  );
  let totalLaneHeight = 0;
  for (const h of rowHeights) totalLaneHeight += h;
  const {
    summaryCap,
    listHeight: laneListHeight,
    summaryLayout
  } = resolveStationInspectorLayout({
    canvasHeight: props2.canvasHeight,
    hasStation: station !== null,
    hasPresenceNote: presenceNote !== null,
    hasMetricCells: metricCells.length > 0,
    hasUnavailableLine: metricsSummary !== null && metricsSummary.unavailableLine !== null,
    exitCount: station?.exits.length ?? 0,
    totalContentHeight: totalLaneHeight
  });
  const summarySection = station !== null && summaryLayout.mode !== "none" ? renderStationSummarySection({
    props: props2,
    factory,
    factoryIndex,
    station,
    presenceNote,
    metricsSummary,
    metricCells,
    summaryCap,
    summaryLayout
  }) : null;
  const subtitleEl = renderStationSubtitle(t, factory.name, station, allLaneCards.length, nowMs);
  const queueListEl = renderStationQueueList({
    t,
    factoryId: factory.id,
    fromStationId,
    filtered,
    rowHeights,
    laneListHeight,
    laneScrollHandle: props2.laneScrollHandle ?? null,
    familyIdSet,
    zeroFamilyMatches,
    ambiguousNumbers: factoryIndex.ambiguousNumbers,
    emptyLaneText,
    nowMs,
    onSelectIssue: handlers.onSelectIssue
  });
  return v_flex33().w(INSPECTOR_W).h_full().flex_none().bg(t.panelDenseBg).border_l(RULE.hairline).border_color(t.hairline).child(
    inspectorHeader(
      props2,
      isUnclassified ? "Station: Unclassified" : `${station?.code ?? ""} · ${station?.label ?? ""}`,
      subtitleEl
    )
  ).child(separator(t)).when(
    summarySection !== null,
    (el) => summarySection !== null ? el.child(summarySection).child(separator(t)) : el
  ).child(renderStationQueueSearch(t, queueSummaryText, laneSearchInput)).child(separator(t)).child(queueListEl);
}
function renderStationQueueList(input) {
  const {
    t,
    factoryId,
    fromStationId,
    filtered,
    rowHeights,
    laneListHeight,
    laneScrollHandle,
    familyIdSet,
    zeroFamilyMatches,
    ambiguousNumbers,
    emptyLaneText,
    nowMs,
    onSelectIssue
  } = input;
  return v_flex33().w_full().flex_1().min_h(SPACE.s0).px(SPACE.s16).py(SPACE.s8).child(
    filtered.length > 0 && laneListHeight > 0 ? virtualList({
      id: "station-lane-rows",
      items: filtered,
      itemSizes: rowHeights,
      height: laneListHeight,
      handle: laneScrollHandle ?? null,
      getKey: (card) => card.id,
      onItemClick: (cardId, cx) => onSelectIssue(factoryId, cardId, fromStationId, cx),
      renderItem: (card, index) => renderStationLaneRow({
        t,
        card,
        rowHeight: rowHeights[index] ?? LANE_ROW_COMPACT_H,
        familyIdSet,
        zeroFamilyMatches,
        ambiguousNumbers,
        nowMs
      })
    }) : div44().text_size(TEXT_SIZE.bodyLg).text_color(t.textDim).child(emptyLaneText)
  );
}
function renderStationSubtitle(t, boardName, station, cardCount, nowMs) {
  const subtitleInfo = formatStationInspectorSubtitle({
    boardName,
    cardCount,
    oldestPlacedAtMs: station?.oldestPlacedAtMs ?? null,
    nowMs,
    unavailable: station?.presence === "blueprint-only"
  });
  return div44().id("station-inspector-subtitle").text_size(TEXT_SIZE.body).text_color(t.textDim).truncate().tooltip(subtitleInfo.tooltip).child(subtitleInfo.text);
}
function renderStationQueueSearch(t, queueSummaryText, laneSearchInput) {
  return v_flex33().w_full().h(STATION_QUEUE_SEARCH_H).flex_none().justify_center().px(SPACE.s16).gap(SPACE.s6).child(sectionEyebrow(t, "Station Queue", queueSummaryText)).child(
    div44().w_full().px(SPACE.s9).py(SPACE.s6).bg(t.cardBg).border(RULE.hairline).border_color(t.borderStrong).text_size(TEXT_SIZE.bodyLg).text_color(t.text).child(Input2.new(laneSearchInput))
  );
}
function countFamilyMatches(cards, familyIdSet) {
  if (familyIdSet === null) return 0;
  let count = 0;
  for (const card of cards) {
    if (familyIdSet.has(card.id)) count += 1;
  }
  return count;
}

// src/mods/simian-space/views/inspector/subjects/system.ts
import { h_flex as h_flex38, v_flex as v_flex34 } from "gpui-base";
import { div as div45 } from "gpui-kit";
function renderSystemInspector(props2, sys) {
  const { t, index, handlers } = props2;
  const peers = index.peersBySystem.get(sys.id) ?? [];
  const body = [
    renderSystemMetadataSection(props2, sys),
    separator(t),
    renderSystemPlanetsSection(props2, peers)
  ];
  const footer = actionButton(t, {
    id: "insp-zoom-sys",
    label: "Open system",
    onClick: (cx) => handlers.onZoomSystem(sys.id, cx)
  });
  return inspectorFrame(props2, sys.name, `System · ${sys.machineName}`, body, footer);
}
function renderSystemMetadataSection(props2, sys) {
  const { t } = props2;
  const absentMeta = [];
  if (sys.folder === null) absentMeta.push("folder");
  if (sys.branch === null) absentMeta.push("branch");
  const unavailableLine = formatUnavailableLine(absentMeta);
  const attentionSummary = summarizeSystemAttentionUnavailable(sys);
  const needsYouRow = formatMachineNeedsYouRow(sys.attentionCount, attentionSummary);
  return v_flex34().gap(SPACE.s6).child(labelValue(t, { label: "Machine", value: sys.machineName })).when(sys.folder !== null, (el) => {
    const trimmedFolder = sys.folder?.trim() ?? "";
    return trimmedFolder.length > 0 ? el.child(
      labelValue(t, {
        label: "Folder",
        value: trimmedFolder,
        truncate: "start",
        id: `insp-sys-folder-${sys.id}`,
        tooltip: sys.folder ?? ""
      })
    ) : el;
  }).when(
    sys.branch !== null,
    (el) => el.child(labelValue(t, { label: "Branch", value: sys.branch ?? "" }))
  ).child(labelValue(t, { label: "Moons", value: String(sys.moonCount) })).child(
    labelValue(t, {
      label: "Needs you",
      value: needsYouRow.value,
      muted: false,
      ...needsYouRow.tooltip !== null ? { id: `insp-system-needs-${sys.id}`, tooltip: needsYouRow.tooltip } : {}
    })
  ).when(
    unavailableLine !== null,
    (el) => el.child(
      emptyState(t, {
        variant: "inline",
        tone: "dim",
        size: "sm",
        description: unavailableLine ?? ""
      })
    )
  );
}
function renderSystemPlanetsSection(props2, peers) {
  const { t, index, handlers } = props2;
  const showAllSystemPeers = props2.expandedLists.has("insp-system-peers");
  const selectedBodyId = props2.selection.kind === "body" ? props2.selection.bodyId : null;
  const peersSample = showAllSystemPeers ? { shown: peers, remainder: 0 } : sampleBodiesWithCap(peers, MAX_INSPECTOR_ROWS, selectedBodyId, index);
  return v_flex34().gap(SPACE.s6).child(sectionEyebrow(t, "Planets", String(peers.length))).children(peersSample.shown.map((p) => renderSystemPlanetRow(props2, p))).when(
    peersSample.remainder > 0 || showAllSystemPeers && peers.length > MAX_INSPECTOR_ROWS,
    (el) => el.child(
      actionButton(t, {
        id: "insp-peers-toggle",
        label: peersSample.remainder > 0 ? `+${peersSample.remainder} more · Show all ${peers.length} planets` : `Show top ${MAX_INSPECTOR_ROWS} planets`,
        onClick: (cx) => handlers.onToggleExpandedList("insp-system-peers", cx)
      })
    )
  );
}
function renderSystemPlanetRow(props2, planet) {
  const { t, index, handlers } = props2;
  return h_flex38().id(`insp-s-peer-${planet.id}`).px(SPACE.s8).py(SPACE.s8).justify_between().items_center().bg(t.cardBg).when(
    hasWaitingInSubtree(planet, index),
    (el) => el.border_l(RULE.accent).border_color(t.blocked)
  ).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    handlers.onSelectPlanet(planet.id, cx);
  }).child(
    v_flex34().min_w(SPACE.s0).gap(SPACE.s2).child(
      div45().text_size(TEXT_SIZE.lead).font_semibold().text_color(t.text).truncate().child(planet.label)
    ).child(
      div45().text_size(TEXT_SIZE.compact).text_color(t.textDim).truncate().child(planet.address)
    )
  ).child(
    statusBadge(t, planet.status, {
      compact: true,
      lastKnown: isHostUnavailable(planet, index)
    })
  );
}

// src/mods/simian-space/views/inspector/index.ts
function renderInspector(props2) {
  const { t, selection, snapshot, index } = props2;
  const resolved = resolveSelection(selection, snapshot, index);
  switch (resolved.kind) {
    case "none":
      return null;
    case "gone":
      return inspectorFrame(props2, `${resolved.what} unavailable`, "No longer present", [
        emptyState(t, {
          variant: "inline",
          tone: "muted",
          size: "md",
          description: `This ${resolved.what.toLowerCase()} is no longer present in the current snapshot.`
        })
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
    case "decisions":
      return renderDecisionsInspector(props2, resolved.factory, resolved.stations);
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

// src/mods/simian-space/views/shell/index.ts
import { image } from "gpui-kit";

// src/mods/simian-space/views/shell/bottom-bar.ts
import { h_flex as h_flex39 } from "gpui-base";
import { div as div47, svg as svg7 } from "gpui-kit";

// src/mods/simian-space/ui/dot.ts
import { div as div46 } from "gpui-kit";
var DOT_TONE_COLOR = {
  neutral: (t) => t.text,
  muted: (t) => t.textMuted,
  cyan: (t) => t.cyan,
  link: (t) => t.link,
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  idle: (t) => t.idle,
  error: (t) => t.error,
  decision: (t) => t.decision,
  flag: (t) => t.cardFlag,
  discrepancy: (t) => t.discrepancy,
  paused: (t) => t.paused,
  inspection: (t) => t.eventInspection,
  family: (t) => t.familyHighlight
};
var DOT_SIZE_SPEC = {
  xs: { diameter: SPACE.s4, radius: RADIUS.swatch, borderWidth: RULE.hairline },
  sm: { diameter: CONTROL.dotSize, radius: RADIUS.dot, borderWidth: RULE.hairline },
  md: { diameter: SPACE.s8, radius: SPACE.s4, borderWidth: RULE.strong }
};
function dot(t, options) {
  const sizeSpec = DOT_SIZE_SPEC[options.size ?? "sm"];
  const color = DOT_TONE_COLOR[options.tone](t);
  const hollow = options.hollow === true;
  let el = div46().w(sizeSpec.diameter).h(sizeSpec.diameter).rounded(sizeSpec.radius).flex_none();
  if (hollow) {
    el = el.border(sizeSpec.borderWidth).border_color(color);
  } else {
    el = el.bg(color);
  }
  if (options.id !== void 0) el = el.id(options.id);
  if (options.tooltip !== void 0 && options.tooltip.length > 0) {
    el = el.tooltip(options.tooltip);
  }
  return el;
}

// src/mods/simian-space/views/shell/bottom-bar.ts
var MOTION_TOGGLE_W = 64;
var EVENT_PIP_MAX_W = 140;
var FOOTER_EVENT_LIMIT = 6;
var EVENT_PIP_DOT_TONE = {
  attention: "blocked",
  completion: "done",
  exchange: "link",
  transition: "muted",
  gap: "error"
};
function renderActionNoticeBar(t, message, onDismiss, focused = false) {
  return h_flex39().id("action-notice-bar").w_full().flex_none().px(SPACE.s14).py(SPACE.s6).gap(SPACE.s10).items_center().justify_between().bg(t.errorFill).border_t(RULE.hairline).border_color(t.error).child(
    div47().min_w(SPACE.s0).flex_1().whitespace_normal().text_size(TEXT_SIZE.body).text_color(t.error).child(message)
  ).child(
    applyKeyboardFocusMark(
      div47().id("action-notice-dismiss").flex_none().px(SPACE.s8).py(SPACE.s2).bg(t.panelBg).border(RULE.hairline).border_color(t.borderStrong).text_size(TEXT_SIZE.compact).text_color(t.text).cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.cyan).text_color(t.cyan)).on_click((_e, cx) => {
        cx.stop_propagation();
        onDismiss(cx);
      }).child("Dismiss"),
      t,
      focused
    )
  );
}
function renderBottomBar(props2) {
  const { t, index, replayEventId } = props2;
  const focusedId = props2.focusedMemberId ?? null;
  const replayEvent = replayEventId !== null ? index.eventById.get(replayEventId) ?? null : null;
  const isInspectingEvent = replayEventId !== null;
  return h_flex39().w_full().h(BOTTOM_BAR_H).flex_none().px(SPACE.s14).gap(SPACE.s12).items_center().justify_between().bg(isInspectingEvent ? t.eventInspectionFill : t.panelDenseBg).border_t(RULE.hairline).border_color(isInspectingEvent ? t.eventInspection : t.hairline).child(renderObservationBadge(props2, replayEvent, isInspectingEvent, focusedId)).child(renderTimelineStrip(props2, focusedId)).child(renderFooterControls(props2, focusedId));
}
function renderObservationBadge(props2, replayEvent, isInspectingEvent, focusedId) {
  const { t, modePresentation, handlers } = props2;
  return h_flex39().items_center().gap(SPACE.s8).flex_none().child(
    h_flex39().h(CONTROL.buttonSmH).px(SPACE.s8).gap(SPACE.s5).items_center().bg(isInspectingEvent ? t.eventInspection : t.workingFill).border(RULE.hairline).border_color(isInspectingEvent ? t.eventInspection : t.working).text_size(TEXT_SIZE.compact).font_semibold().text_color(isInspectingEvent ? t.onAccent : t.working).child(
      svg7(isInspectingEvent ? ICONS.replay : ICONS.live).size(ICON_SIZE.sm).flex_none().text_color(isInspectingEvent ? t.onAccent : t.working)
    ).child(
      isInspectingEvent ? replayEvent !== null && replayEvent.atMs !== null ? `INSPECTING EVENT · ${formatClock(replayEvent.atMs)}` : "INSPECTING EVENT" : modePresentation.modeBadgeLabel
    )
  ).when(
    isInspectingEvent,
    (el) => el.child(
      applyKeyboardFocusMark(
        h_flex39().id("return-to-live").h(CONTROL.buttonSmH).px(SPACE.s8).gap(SPACE.s5).items_center().bg(t.panelDenseBg).border(RULE.hairline).border_color(t.borderStrong).text_size(TEXT_SIZE.compact).font_medium().text_color(t.text).cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.text)).on_click((_e, cx) => handlers.onReturnToLive(cx)).child(svg7(ICONS.live).size(ICON_SIZE.sm).flex_none().text_color(t.working)).child(modePresentation.returnFromEventLabel),
        t,
        focusedId === "return-to-live"
      )
    )
  );
}
function renderTimelineStrip(props2, focusedId) {
  const { t, index, modePresentation } = props2;
  const footerEvents = recentEventsAsc(index.eventsDesc, FOOTER_EVENT_LIMIT);
  return h_flex39().flex_1().min_w(SPACE.s0).items_center().gap(SPACE.s6).overflow_hidden().children(
    footerEvents.length > 0 ? footerEvents.map((ev) => renderTimelinePip(props2, ev, focusedId)) : [
      div47().text_size(TEXT_SIZE.compact).text_color(t.textDim).child(modePresentation.footerEmptyText)
    ]
  );
}
function renderTimelinePip(props2, ev, focusedId) {
  const { t, replayEventId, modePresentation, handlers } = props2;
  const selected = replayEventId === ev.id;
  const eventTitle = formatEventTitle(ev);
  return applyKeyboardFocusMark(
    h_flex39().id(`tl-pip-${ev.id}`).h(CONTROL.buttonSmH).px(SPACE.s8).gap(SPACE.s6).items_center().when(selected, (el) => el.bg(t.cyanFill).border(RULE.hairline).border_color(t.cyan)).when(!selected, (el) => el.border(RULE.hairline).border_color(t.transparent)).text_size(TEXT_SIZE.compact).text_color(selected ? t.cyan : t.textMuted).cursor_pointer().tooltip(
      ev.atMs !== null ? `${modePresentation.footerTimePrefix} ${formatClock(ev.atMs)} · ${eventTitle}` : `${modePresentation.footerTimePrefix}: not reported · ${eventTitle}`
    ).hover((s) => selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg).text_color(t.text)).on_click((_e, cx) => handlers.onSelectReplayEvent(ev.id, cx)).child(dot(t, { tone: EVENT_PIP_DOT_TONE[ev.kind] })).child(div47().max_w(EVENT_PIP_MAX_W).truncate().child(eventTitle)),
    t,
    focusedId === `tl-pip-${ev.id}`
  );
}
function renderFooterControls(props2, focusedId) {
  const { t, reducedMotion, nowMs, handlers } = props2;
  return h_flex39().items_center().gap(SPACE.s10).flex_none().child(
    applyKeyboardFocusMark(
      h_flex39().id("toggle-reduced-motion").w(MOTION_TOGGLE_W).h(CONTROL.buttonSmH).items_center().justify_center().bg(reducedMotion ? t.cyanFill : t.panelBg).border(RULE.hairline).border_color(reducedMotion ? t.cyan : t.hairline).text_size(TEXT_SIZE.compact).text_color(reducedMotion ? t.cyan : t.textDim).cursor_pointer().tooltip("Toggle static alternative to motion (M)").hover(
        (s) => reducedMotion ? s.bg(t.cyanFill) : s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.textMuted)
      ).on_click((_e, cx) => handlers.onToggleReducedMotion(cx)).child(reducedMotion ? "Static" : "Motion"),
      t,
      focusedId === "toggle-reduced-motion"
    )
  ).child(div47().text_size(TEXT_SIZE.compact).text_color(t.textDim).child(formatClock(nowMs)));
}

// src/mods/simian-space/views/shell/parts/focus-hint-bar.ts
import { h_flex as h_flex40 } from "gpui-base";
import { div as div48 } from "gpui-kit";
var FOCUS_HINT_ID = "keyboard-focus-hint";
function renderFocusHintBar(t, hint) {
  return h_flex40().id(FOCUS_HINT_ID).w_full().flex_none().px(SPACE.s14).py(SPACE.s5).bg(t.panelDenseBg).border_t(RULE.hairline).border_color(t.hairline).child(
    div48().min_w(SPACE.s0).flex_1().whitespace_normal().text_size(TEXT_SIZE.compact).text_color(t.textMuted).child(hint)
  );
}

// src/mods/simian-space/views/shell/rail.ts
import { h_flex as h_flex42, v_flex as v_flex36 } from "gpui-base";
import { div as div50, svg as svg8 } from "gpui-kit";

// src/mods/simian-space/ui/metric-pill.ts
import { h_flex as h_flex41, v_flex as v_flex35 } from "gpui-base";
import { div as div49 } from "gpui-kit";
var METRIC_TONE_COLORS = {
  neutral: (t) => ({ glyph: t.textDim, value: t.text }),
  muted: (t) => ({ glyph: t.textDim, value: t.textDim }),
  cyan: (t) => ({ glyph: t.cyan, value: t.cyan }),
  working: (t) => ({ glyph: t.working, value: t.working }),
  blocked: (t) => ({ glyph: t.blocked, value: t.blocked }),
  done: (t) => ({ glyph: t.done, value: t.done }),
  error: (t) => ({ glyph: t.error, value: t.error }),
  decision: (t) => ({ glyph: t.decision, value: t.decision })
};
function metricPill(t, options) {
  const toneColors = METRIC_TONE_COLORS[options.tone ?? "neutral"](t);
  const glyphColor = options.accent ?? toneColors.glyph;
  const valueColor = options.accent ?? toneColors.value;
  const row = h_flex41().items_center().gap(SPACE.s4).text_size(TEXT_SIZE.body).child(div49().text_color(glyphColor).child(options.glyph)).child(div49().font_semibold().text_color(valueColor).child(options.value)).child(div49().text_size(TEXT_SIZE.caption).text_color(t.textDim).child(options.label));
  const secondary = options.secondary ?? null;
  if (secondary !== null) {
    return v_flex35().when(Boolean(options.id), (el) => el.id(options.id ?? "")).when(Boolean(options.tooltip), (el) => el.tooltip(options.tooltip ?? "")).gap(SPACE.s1).child(row).child(div49().text_size(TEXT_SIZE.mini).text_color(t.textDim).child(secondary));
  }
  return row.when(Boolean(options.id), (el) => el.id(options.id ?? "")).when(Boolean(options.tooltip), (el) => el.tooltip(options.tooltip ?? ""));
}

// src/mods/simian-space/views/shell/rail.ts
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
    tip: "Burndown production lines and cards (2)"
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
    tip: "Latest reported agent states (4)"
  }
];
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
  const currentFactory = activeFactory(snapshot, index, factoryId);
  const focusedId = props2.focusedMemberId ?? null;
  const coldStartSystem = tab === "universe" && scale === "all" ? resolveColdStartSystem(snapshot) : null;
  const showLowerCards = !(narrowWindow && inspectorOpen);
  const railWidth = narrowWindow ? RAIL_NARROW_W : RAIL_W;
  const cardPad = narrowWindow ? SPACE.s10 : SPACE.s12;
  return v_flex36().w(railWidth).h_full().flex_none().overflow_y_scrollbar().p(cardPad).gap(SPACE.s0).child(renderFleetSummaryCard(props2, railWidth, cardPad, focusedId)).when(
    tab === "universe" && scale === "all" && coldStartSystem !== null,
    (el) => coldStartSystem !== null ? el.child(renderColdStartCard(t, coldStartSystem, cardPad, focusedId, handlers)) : el
  ).when(
    tab === "universe" && !props2.factoryBoardConfigured && showLowerCards,
    (el) => el.child(renderBoardSetupCard(t, cardPad, focusedId, handlers))
  ).when(
    showLowerCards && tab === "universe",
    (el) => el.child(
      renderUniverseRailCard(
        t,
        index,
        scale,
        planetId,
        index.hasUnknownStatus,
        focusedId,
        handlers
      )
    )
  ).when(
    showLowerCards && tab === "factories" && currentFactory !== null,
    (el) => el.child(
      renderFactoryRailCard(
        t,
        snapshot.factories,
        currentFactory,
        nowMs,
        focusedId,
        handlers
      )
    )
  );
}
function renderNavButton(props2, item, focusedId) {
  const { t, tab, narrowWindow, handlers } = props2;
  const active = tab === item.id;
  return applyKeyboardFocusMark(
    v_flex36().id(`nav-${item.id}`).flex_1().min_w(SPACE.s0).py(narrowWindow ? SPACE.s4 : SPACE.s6).px(SPACE.s2).items_center().gap(SPACE.s3).when(active, (el) => el.bg(t.cyanFill).border_b(RULE.hairline).border_color(t.cyan)).when(!active, (el) => el.border(RULE.hairline).border_color(t.transparent)).cursor_pointer().tooltip(item.tip).hover((s) => active ? s.bg(t.cyanFill) : s.bg(t.hoverBg)).on_click((_e, cx) => handlers.onSelectTab(item.id, cx)).child(
      svg8(item.icon).size(narrowWindow ? ICON_SIZE.lg : ICON_SIZE.xl).flex_none().text_color(active ? t.cyan : t.textMuted)
    ).child(
      div50().text_size(TEXT_SIZE.tag).font_medium().text_color(active ? t.cyan : t.textDim).child(item.label)
    ),
    t,
    focusedId === `nav-${item.id}`
  );
}
function renderFleetSummaryCard(props2, railWidth, cardPad, focusedId) {
  const { t, snapshot, narrowWindow } = props2;
  const connectedMachines = snapshot.machines.filter((m) => m.connection === "connected");
  const unknownMachines = snapshot.machines.filter((m) => m.connection === "unknown");
  const loadingMachines = snapshot.machines.filter((m) => m.connection === "loading");
  const workingTotal = snapshot.machines.reduce((sum, m) => sum + m.liveWorkingCount, 0);
  const attentionTotal = snapshot.attentionQueue.length;
  const machineCountLabel = unknownMachines.length > 0 ? `online · ${unknownMachines.length} unknown` : loadingMachines.length > 0 ? `online · ${loadingMachines.length} loading` : connectedMachines.length === 1 ? "online machine" : "online machines";
  const navGrid = railNavLayout(railWidth);
  const navBtn = (item) => renderNavButton(props2, item, focusedId);
  return v_flex36().w_full().bg(t.panelDenseBg).border(RULE.hairline).border_color(t.hairline).p(cardPad).gap(narrowWindow ? SPACE.s8 : SPACE.s10).child(
    navGrid.columns === 2 ? v_flex36().w_full().gap(SPACE.s4).child(h_flex42().w_full().gap(SPACE.s4).children(NAV_ITEMS.slice(0, 2).map(navBtn))).child(h_flex42().w_full().gap(SPACE.s4).children(NAV_ITEMS.slice(2, 4).map(navBtn))) : h_flex42().w_full().gap(SPACE.s4).children(NAV_ITEMS.map(navBtn))
  ).child(separator(t)).child(
    v_flex36().gap(narrowWindow ? SPACE.s4 : SPACE.s6).child(
      metricPill(t, {
        glyph: "◎",
        value: String(connectedMachines.length),
        label: machineCountLabel,
        accent: connectedMachines.length > 0 ? t.text : t.textMuted
      })
    ).child(
      metricPill(t, {
        glyph: "◈",
        value: String(workingTotal),
        label: workingTotal === 1 ? "working agent" : "working agents",
        accent: t.working,
        id: "rail-working-total",
        tooltip: WORKING_TOTAL_TOOLTIP
      })
    ).child(
      metricPill(t, {
        glyph: "!",
        value: String(attentionTotal),
        label: attentionTotal === 1 ? "needs you" : "need you",
        accent: attentionTotal > 0 ? t.blocked : t.textDim
      })
    )
  );
}
function renderColdStartCard(t, coldStartSystem, cardPad, focusedId, handlers) {
  return applyKeyboardFocusMark(
    v_flex36().id("current-system").p(cardPad).gap(SPACE.s3).bg(t.panelBg).border(RULE.hairline).border_color(t.hairline).cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.cyan)).on_click((_, cx) => {
      handlers.onCrumbSystem(coldStartSystem.system.id, cx);
    }).child(sectionEyebrow(t, coldStartSystem.heading)).child(
      div50().text_size(TEXT_SIZE.leadLg).font_medium().text_color(t.text).truncate().child(coldStartSystem.system.name)
    ).child(
      div50().text_size(TEXT_SIZE.compact).text_color(t.textDim).truncate().child(coldStartSystem.machineName)
    ).child(
      div50().pt(SPACE.s1).text_size(TEXT_SIZE.body).text_color(t.link).child("Open system  →")
    ),
    t,
    focusedId === "current-system"
  );
}
function renderBoardSetupCard(t, cardPad, focusedId, handlers) {
  return applyKeyboardFocusMark(
    v_flex36().id("rail-board-setup").p(cardPad).gap(SPACE.s3).bg(t.panelBg).border(RULE.hairline).border_color(t.hairline).cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.cyan)).on_click((_, cx) => handlers.onSelectTab("factories", cx)).child(sectionEyebrow(t, "Factory board")).child(
      div50().text_size(TEXT_SIZE.bodyLg).font_medium().text_color(t.link).child("Set up board  →")
    ).child(
      div50().text_size(TEXT_SIZE.caption).text_color(t.textDim).truncate().child("Connect GitHub Projects")
    ),
    t,
    focusedId === "rail-board-setup"
  );
}
function renderUniverseRailCard(t, index, scale, planetId, hasUnknownStatus, focusedId, handlers) {
  const activePlanet = planetId !== null ? index.bodyById.get(planetId) ?? null : null;
  if (scale === "planet" && activePlanet) {
    return renderPlanetPeerCard(t, activePlanet, focusedId, handlers);
  }
  return renderUniverseLegendCard(t, hasUnknownStatus);
}
function renderPlanetPeerCard(t, activePlanet, focusedId, handlers) {
  return v_flex36().w_full().bg(t.panelBg).border(RULE.hairline).border_color(t.hairline).p(SPACE.s12).gap(SPACE.s10).child(sectionEyebrow(t, formatRoleHeading(activePlanet.role))).child(
    v_flex36().gap(SPACE.s3).child(
      div50().text_size(TEXT_SIZE.subhead).font_semibold().text_color(t.text).truncate().child(bodyLabel(activePlanet))
    ).child(
      div50().text_size(TEXT_SIZE.body).text_color(t.textMuted).truncate().child(formatSoftwareLine(activePlanet))
    )
  ).child(separator(t)).child(
    h_flex42().w_full().gap(SPACE.s6).child(
      applyKeyboardFocusMark(
        h_flex42().id("rail-peer-prev").flex_1().h(CONTROL.buttonH).items_center().justify_center().border(RULE.hairline).border_color(t.hairline).text_size(TEXT_SIZE.body).text_color(t.text).cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong)).on_click((_e, cx) => handlers.onPeerPrev(cx)).child("Prev"),
        t,
        focusedId === "rail-peer-prev"
      )
    ).child(
      applyKeyboardFocusMark(
        h_flex42().id("rail-peer-next").flex_1().h(CONTROL.buttonH).items_center().justify_center().border(RULE.hairline).border_color(t.hairline).text_size(TEXT_SIZE.body).text_color(t.text).cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong)).on_click((_e, cx) => handlers.onPeerNext(cx)).child("Next"),
        t,
        focusedId === "rail-peer-next"
      )
    )
  );
}
function renderUniverseLegendCard(t, hasUnknownStatus) {
  return v_flex36().w_full().bg(t.panelBg).border(RULE.hairline).border_color(t.hairline).p(SPACE.s12).gap(SPACE.s7).child(sectionEyebrow(t, "Legend & Signals")).child(div50().text_size(TEXT_SIZE.body).text_color(t.working).child("◈ Working")).child(div50().text_size(TEXT_SIZE.body).text_color(t.blocked).child("! Waiting for you")).child(div50().text_size(TEXT_SIZE.body).text_color(t.done).child("● Finished · unseen result")).when(
    hasUnknownStatus,
    (el) => el.child(div50().text_size(TEXT_SIZE.body).text_color(t.textDim).child("? Unknown status"))
  ).child(div50().text_size(TEXT_SIZE.body).text_color(t.textDim).child("☾ Moon · child agent")).child(separator(t)).child(
    div50().text_size(TEXT_SIZE.compact).text_color(t.textDim).child("Planet surfaces identify agents. Click to inspect or double-click to zoom.")
  );
}
function renderFactoryRailCard(t, factories, active, nowMs, focusedId, handlers) {
  return v_flex36().w_full().bg(t.panelBg).border(RULE.hairline).border_color(t.hairline).p(SPACE.s12).gap(SPACE.s10).child(sectionEyebrow(t, "Factory Scope", formatCountNoun(factories.length, "board", "boards"))).child(renderFactoryBoardList(t, factories, active, focusedId, handlers)).child(separator(t)).child(renderFactoryMetricsList(t, active, nowMs, focusedId, handlers)).child(separator(t)).child(renderFactoryGlyphKey(t));
}
function renderFactoryBoardList(t, factories, active, focusedId, handlers) {
  return v_flex36().gap(SPACE.s4).children(
    factories.map((f) => {
      const selected = f.id === active.id;
      return applyKeyboardFocusMark(
        v_flex36().id(`rail-fac-${f.id}`).px(SPACE.s8).py(SPACE.s6).gap(SPACE.s2).when(selected, (el) => el.bg(t.cyanFill).border_l(RULE.accent).border_color(t.cyan)).when(!selected, (el) => el.border_l(RULE.accent).border_color(t.transparent)).cursor_pointer().tooltip(`${f.name} · ${f.sourceLabel}`).hover((s) => selected ? s.bg(t.cyanFill) : s.bg(t.hoverBg)).on_click((_e, cx) => handlers.onSelectFactory(f.id, cx)).child(
          div50().text_size(TEXT_SIZE.bodyLg).font_semibold().text_color(selected ? t.cyan : t.text).truncate().child(f.name)
        ).child(
          tailLine(t, f.repository, {
            id: `rail-fac-repo-${f.id}`,
            tooltip: f.repository,
            size: TEXT_SIZE.compact,
            color: t.textDim
          })
        ),
        t,
        focusedId === `rail-fac-${f.id}`
      );
    })
  );
}
function renderFactoryMetricsList(t, active, nowMs, focusedId, handlers) {
  const hasLineState = active.lineState !== "unknown";
  const hasWorkforce = active.workforceOccupied !== null && active.workforceCapacity !== null;
  const railAbsent = [];
  if (!hasLineState) railAbsent.push("line state");
  if (!hasWorkforce) railAbsent.push("workforce");
  const railUnavailable = formatUnavailableLine(railAbsent);
  return v_flex36().gap(SPACE.s5).text_size(TEXT_SIZE.body).when(
    hasLineState,
    (el) => el.child(
      h_flex42().justify_between().child(div50().text_color(t.textDim).child("Line state")).child(
        div50().font_semibold().text_color(toneColor(t, LINE_STATE_PRESENTATION[active.lineState].tone)).child(LINE_STATE_PRESENTATION[active.lineState].label)
      )
    )
  ).when(
    hasWorkforce,
    (el) => el.child(
      h_flex42().justify_between().child(div50().text_color(t.textDim).child("Workforce")).child(
        div50().text_color(t.textMuted).child(`${active.workforceOccupied} / ${active.workforceCapacity} WIP`)
      )
    )
  ).child(
    applyKeyboardFocusMark(
      h_flex42().id("rail-factory-decisions").justify_between().cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
        cx.stop_propagation();
        handlers.onOpenFactoryDecisions(cx);
      }).child(div50().text_color(t.textDim).child("Decisions")).child(
        div50().text_color(active.decisionCount > 0 ? t.decision : t.textDim).child(String(active.decisionCount))
      ),
      t,
      focusedId === "rail-factory-decisions"
    )
  ).child(
    h_flex42().justify_between().gap(SPACE.s6).child(div50().flex_none().text_color(t.textDim).child("Refreshed")).child(
      div50().text_color(t.textDim).truncate().child(formatAgeAgo(active.refreshedAtMs, nowMs) ?? "Unknown")
    )
  ).child(
    h_flex42().justify_between().gap(SPACE.s6).child(div50().flex_none().text_color(t.textDim).child("Board updated")).child(
      div50().text_color(t.textDim).truncate().child(formatAgeAgo(active.boardUpdatedAtMs, nowMs) ?? "Unknown")
    )
  ).when(
    railUnavailable !== null,
    (el) => el.child(
      div50().pt(SPACE.s2).text_size(TEXT_SIZE.caption).text_color(t.textDim).child(railUnavailable ?? "")
    )
  );
}
function renderFactoryGlyphKey(t) {
  return v_flex36().gap(SPACE.s3).text_size(TEXT_SIZE.compact).text_color(t.textDim).child("◆ feat · ● fix · ▲ test").child("⬡ refactor · ▤ docs · ○ unknown · ⑂ parent");
}

// src/mods/simian-space/views/shell/top-bar.ts
import { h_flex as h_flex43 } from "gpui-base";
import { div as div51, svg as svg9 } from "gpui-kit";
var NEEDS_YOU_WIDE_W = 122;
var NEEDS_YOU_NARROW_W = 59;
var DECISIONS_WIDE_W = 118;
var DECISIONS_NARROW_W = 62;
var MODE_TOGGLE_W = 66;
function renderTopBar(props2) {
  const { t, index, tab, machineId, systemId, planetId } = props2;
  const focusedId = props2.focusedMemberId ?? null;
  const machine = machineId !== null ? index.machineById.get(machineId) ?? null : null;
  const sys = systemId !== null ? index.systemById.get(systemId) ?? null : null;
  const planet = planetId !== null ? index.bodyById.get(planetId) ?? null : null;
  return h_flex43().w_full().h(TOP_BAR_H).flex_none().px(SPACE.s14).gap(SPACE.s12).items_center().justify_between().bg(t.panelDenseBg).border_b(RULE.hairline).border_color(t.hairline).child(renderLeftCluster(props2, machine, sys, planet, focusedId)).when(tab === "universe", (el) => el.child(renderScanCluster(props2, focusedId))).child(renderUtilityCluster(props2, focusedId));
}
function scanIconPath(scanId) {
  if (scanId === "activity") return ICONS.activity;
  if (scanId === "attention") return ICONS.attention;
  return null;
}
function renderLeftCluster(props2, machine, sys, planet, focusedId) {
  const { t, tab, scale } = props2;
  const viewTitle = viewTitleFor(tab, scale);
  const narrowUniverseContext = tab === "universe" && props2.narrowWindow ? scale === "galaxy" && machine !== null ? machine.displayName : scale === "system" && sys !== null ? `${sys.machineName} / ${sys.name}` : scale === "planet" && planet !== null ? formatNarrowPlanetContext(planet, sys) : null : null;
  return h_flex43().flex_1().items_center().gap(SPACE.s10).min_w(SPACE.s0).overflow_hidden().child(renderBackButton(props2, focusedId)).child(
    div51().flex_none().text_size(TEXT_SIZE.lead).font_semibold().text_color(t.text).child(viewTitle)
  ).when(
    narrowUniverseContext !== null,
    (el) => el.child(
      div51().min_w(SPACE.s0).text_size(TEXT_SIZE.body).text_color(t.textMuted).truncate().child(narrowUniverseContext ?? "")
    )
  ).when(
    tab === "universe" && !props2.narrowWindow,
    (el) => el.child(renderBreadcrumbTrail(props2, machine, sys, planet, focusedId))
  );
}
function renderBackButton(props2, focusedId) {
  const { t, canGoBack, narrowWindow, handlers } = props2;
  return applyKeyboardFocusMark(
    h_flex43().id("top-back").flex_none().h(CONTROL.buttonH).px(SPACE.s8).gap(SPACE.s5).items_center().border(RULE.hairline).border_color(t.hairline).text_size(TEXT_SIZE.body).text_color(canGoBack ? t.text : t.textDim).when(
      canGoBack,
      (el) => el.cursor_pointer().hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong)).on_click((_e, cx) => handlers.onBack(cx))
    ).when(!canGoBack, (el) => el.opacity(OPACITY.disabled)).child(
      svg9(ICONS.back).size(ICON_SIZE.md).flex_none().text_color(canGoBack ? t.text : t.textDim)
    ).tooltip("Back").when(!narrowWindow, (el) => el.child("Back")),
    t,
    focusedId === "top-back"
  );
}
function renderBreadcrumbTrail(props2, machine, sys, planet, focusedId) {
  const { t, scale, handlers } = props2;
  return h_flex43().flex_1().min_w(SPACE.s0).overflow_hidden().items_center().gap(SPACE.s6).text_size(TEXT_SIZE.body).text_color(t.textMuted).child(
    applyKeyboardFocusMark(
      div51().id("crumb-universe").flex_none().cursor_pointer().hover((s) => s.text_color(t.text)).on_click((_e, cx) => handlers.onCrumbUniverse(cx)).child("All"),
      t,
      focusedId === "crumb-universe",
      "link"
    )
  ).when(
    machine !== null && scale !== "all",
    (mEl) => mEl.child(div51().flex_none().text_color(t.textDim).child("/")).child(
      applyKeyboardFocusMark(
        div51().id("crumb-machine").min_w(SPACE.s0).truncate().cursor_pointer().hover((s) => s.text_color(t.text)).on_click((_e, cx) => {
          if (machine) handlers.onCrumbMachine(machine.id, cx);
        }).child(machine?.displayName ?? ""),
        t,
        focusedId === "crumb-machine",
        "link"
      )
    )
  ).when(
    sys !== null && (scale === "system" || scale === "planet"),
    (sEl) => sEl.child(div51().flex_none().text_color(t.textDim).child("/")).child(
      applyKeyboardFocusMark(
        div51().id("crumb-system").min_w(SPACE.s0).truncate().cursor_pointer().hover((s) => s.text_color(t.text)).on_click((_e, cx) => {
          if (sys) handlers.onCrumbSystem(sys.id, cx);
        }).child(sys?.name ?? ""),
        t,
        focusedId === "crumb-system",
        "link"
      )
    )
  ).when(
    planet !== null && scale === "planet",
    (pEl) => pEl.child(div51().flex_none().text_color(t.textDim).child("/")).child(
      div51().min_w(SPACE.s0).truncate().text_color(t.text).font_medium().child(planet ? bodyLabel(planet) : "")
    )
  );
}
function renderScanCluster(props2, focusedId) {
  const { t, scan, handlers } = props2;
  const visibleScans = SCAN_MODES.filter((s) => props2.modePresentation.allowedScanIds.has(s.id));
  const activeScan = visibleScans.find((s) => s.id === scan) ?? visibleScans[0];
  const cycleScans = props2.modePresentation.cycleScansOnNarrow && props2.narrowWindow;
  const nextScan = visibleScans[(visibleScans.findIndex((s) => s.id === scan) + 1) % visibleScans.length];
  return h_flex43().id("top-scan-cluster").flex_none().items_center().gap(SPACE.s4).tooltip(activeScan?.legend ?? "").children(
    visibleScans.filter((s) => !cycleScans || s.id === activeScan?.id).map(
      (s) => toggleChip(t, {
        id: `scan-${s.id}`,
        label: cycleScans ? `${s.label} ›` : s.label,
        active: scan === s.id,
        icon: scanIconPath(s.id),
        compact: true,
        focused: focusedId === `scan-${s.id}`,
        tooltip: cycleScans ? `Next scan · ${nextScan?.label ?? ""}` : s.legend,
        onClick: (cx) => handlers.onSelectScan(cycleScans && nextScan ? nextScan.id : s.id, cx)
      })
    )
  );
}
function renderUtilityCluster(props2, focusedId) {
  return h_flex43().items_center().gap(SPACE.s8).flex_none().child(renderNeedsYouButton(props2, focusedId)).child(renderDecisionsSlot(props2, focusedId)).child(renderModeToggle(props2, focusedId)).when(props2.isOverlay, (el) => el.child(renderCloseOverlayButton(props2, focusedId)));
}
function renderNeedsYouButton(props2, focusedId) {
  const { t, snapshot, narrowWindow, handlers } = props2;
  const needsCount = snapshot.attentionQueue.length;
  return applyKeyboardFocusMark(
    h_flex43().id("top-needs-you").w(narrowWindow ? NEEDS_YOU_NARROW_W : NEEDS_YOU_WIDE_W).h(CONTROL.buttonH).px(SPACE.s8).gap(SPACE.s6).items_center().justify_center().bg(needsCount > 0 ? t.blockedFill : t.panelBg).border(RULE.hairline).border_color(needsCount > 0 ? t.blocked : t.hairline).text_size(TEXT_SIZE.body).font_semibold().text_color(needsCount > 0 ? t.blocked : t.textMuted).cursor_pointer().tooltip("Distinct agents waiting on your input (oldest first)").hover((s) => s.bg(needsCount > 0 ? t.blockedFill : t.hoverBg).border_color(t.blocked)).on_click((_e, cx) => handlers.onOpenNeedsYou(cx)).child(
      svg9(ICONS.attention).size(ICON_SIZE.md).flex_none().text_color(needsCount > 0 ? t.blocked : t.textMuted)
    ).child(narrowWindow ? String(needsCount) : `Needs you ${needsCount}`),
    t,
    focusedId === "top-needs-you"
  );
}
function renderDecisionsSlot(props2, focusedId) {
  const { t, snapshot, narrowWindow, handlers } = props2;
  const slotWidth = narrowWindow ? DECISIONS_NARROW_W : DECISIONS_WIDE_W;
  if (snapshot.factories.length === 0) {
    return div51().w(slotWidth).h(CONTROL.buttonH).flex_none();
  }
  const decisionCount = snapshot.factories.reduce((sum, f) => sum + f.decisionCount, 0);
  return applyKeyboardFocusMark(
    h_flex43().id("top-factory-decisions").w(slotWidth).h(CONTROL.buttonH).px(SPACE.s8).gap(SPACE.s5).items_center().justify_center().bg(decisionCount > 0 ? t.decisionFill : t.panelBg).border(RULE.hairline).border_color(decisionCount > 0 ? t.decision : t.hairline).text_size(TEXT_SIZE.compact).text_color(decisionCount > 0 ? t.decision : t.textDim).cursor_pointer().tooltip("Factory cards awaiting decision (kept separate from live agent alerts)").hover((s) => s.bg(t.hoverBg).border_color(t.decision)).on_click((_e, cx) => handlers.onOpenFactoryDecisions(cx)).child(
      svg9(ICONS.factory).size(ICON_SIZE.sm).flex_none().text_color(decisionCount > 0 ? t.decision : t.textDim)
    ).child(narrowWindow ? String(decisionCount) : `Decisions ${decisionCount}`),
    t,
    focusedId === "top-factory-decisions"
  );
}
function renderModeToggle(props2, focusedId) {
  const { t, modePresentation, handlers } = props2;
  return applyKeyboardFocusMark(
    h_flex43().id("top-demo-toggle").w(MODE_TOGGLE_W).h(CONTROL.buttonH).items_center().justify_center().bg(modePresentation.modeToggleActive ? t.cyanFill : t.panelBg).border(RULE.hairline).border_color(modePresentation.modeToggleActive ? t.cyan : t.hairline).text_size(TEXT_SIZE.compact).font_semibold().text_color(modePresentation.modeToggleActive ? t.cyan : t.textMuted).cursor_pointer().tooltip("Switch between live Herdr data and private-free synthetic demo").hover(
      (s) => modePresentation.modeToggleActive ? s.bg(t.cyanFill) : s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text)
    ).on_click((_e, cx) => handlers.onToggleDemo(cx)).child(modePresentation.modeBadgeLabel),
    t,
    focusedId === "top-demo-toggle"
  );
}
function renderCloseOverlayButton(props2, focusedId) {
  const { t, handlers } = props2;
  return applyKeyboardFocusMark(
    h_flex43().id("top-close-overlay").w(CONTROL.iconButtonSize).h(CONTROL.iconButtonSize).items_center().justify_center().border(RULE.hairline).border_color(t.hairline).cursor_pointer().tooltip("Close Simian Space overlay (Esc)").hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong)).on_click((_e, cx) => handlers.onCloseOverlay(cx)).child(svg9(ICONS.close).size(ICON_SIZE.md).flex_none().text_color(t.textMuted)),
    t,
    focusedId === "top-close-overlay"
  );
}

// src/mods/simian-space/views/shell/index.ts
function renderWorkspaceShell(props2) {
  const { shellProps, viewportWidth, viewportHeight } = props2;
  const { t, narrowWindow } = shellProps;
  const focusedMemberId = shellProps.focusedMemberId ?? null;
  const sky = computeSkyCover(viewportWidth, viewportHeight);
  const skyZone = image(ART.sky).absolute().left(sky.left).top(sky.top).w(sky.width).h(sky.height);
  const actionNoticeZone = props2.actionNotice !== null ? renderActionNoticeBar(
    t,
    props2.actionNotice,
    props2.onDismissActionNotice,
    focusedMemberId === "action-notice-dismiss"
  ) : null;
  const focusHintZone = props2.focusHintText !== null ? renderFocusHintBar(t, props2.focusHintText) : null;
  return workspaceLayout({
    t,
    narrowWindow,
    skyZone,
    topBarZone: renderTopBar(shellProps),
    railZone: renderLeftRail(shellProps),
    canvasZone: props2.canvasZone,
    inspectorZone: props2.inspectorZone,
    actionNoticeZone,
    focusHintZone,
    bottomBarZone: renderBottomBar(shellProps),
    onInspectorMouseDown: props2.onInspectorMouseDown
  });
}

// src/mods/simian-space/views/universe/galaxy.ts
import { div as div57 } from "gpui-kit";

// src/mods/simian-space/views/universe/layout.ts
import { h_flex as h_flex44, v_flex as v_flex37 } from "gpui-base";
function universeScene(t, zones) {
  return v_flex37().w_full().flex_1().min_h(SPACE.s0).overflow_y_scrollbar().px(SPACE.s20).py(SPACE.s18).gap(SPACE.s12).child(
    h_flex44().w_full().items_center().justify_between().pb(SPACE.s9).gap(SPACE.s10).border_b(RULE.hairline).border_color(t.hairline).child(zones.titleZone).child(zones.detailZone)
  ).child(
    h_flex44().w_full().flex_wrap().flex_grow(1).flex_shrink(0).justify_center().items_center().gap(SPACE.s16).children(zones.contentZones)
  );
}

// src/mods/simian-space/views/universe/parts/machine-card.ts
import { h_flex as h_flex46, v_flex as v_flex38 } from "gpui-base";
import { div as div54 } from "gpui-kit";

// src/mods/simian-space/bodies/galaxy.ts
import { div as div52, image as image2, svg as svg10 } from "gpui-kit";
var GALAXY_TONE_COLOR = {
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  idle: (t) => t.idle,
  error: (t) => t.error,
  muted: (t) => t.textMuted
};
var GALAXY_DISC_OPACITY = {
  default: OPACITY.full,
  dimmed: OPACITY.dimmed
};
var GALAXY_RING_OPACITY = {
  default: OPACITY.ringIdle,
  selected: OPACITY.ringActive
};
function galaxyBody(t, props2) {
  const tone = props2.tone ?? "muted";
  const selected = props2.selected === true;
  const dimmed = props2.dimmed === true;
  const disabled = props2.disabled === true;
  const onClick = props2.onClick;
  const interactive = !disabled && onClick !== void 0;
  const discOpacity = GALAXY_DISC_OPACITY[dimmed ? "dimmed" : "default"];
  const ringColor = selected ? t.cyan : GALAXY_TONE_COLOR[tone](t);
  const ringOpacity = GALAXY_RING_OPACITY[selected ? "selected" : "default"];
  const disc = div52();
  if (props2.id !== void 0) disc.id(props2.id);
  disc.relative().size(props2.diameter).flex_none();
  if (disabled) {
    disc.opacity(OPACITY.disabledIcon);
  }
  if (interactive) {
    disc.cursor_pointer().hover((s) => s.bg(t.scrimHover)).on_click((_e, cx) => {
      cx.stop_propagation();
      onClick(cx);
    });
  }
  if (props2.tooltip !== void 0 && props2.tooltip.length > 0) {
    disc.tooltip(props2.tooltip);
  }
  disc.child(image2(props2.discSrc).size(props2.diameter).opacity(discOpacity));
  if (props2.orbitSrc !== void 0) {
    disc.child(
      svg10(props2.orbitSrc).absolute().inset_0().size(props2.diameter).text_color(ringColor).opacity(ringOpacity)
    );
  }
  if (props2.overlayZone !== void 0) {
    disc.child(props2.overlayZone.absolute().inset_0());
  }
  return applyKeyboardFocusMark(
    disc,
    t,
    props2.focused === true,
    onClick !== void 0 ? "button" : "image"
  );
}

// src/mods/simian-space/views/universe/parts/action-controls.ts
import { h_flex as h_flex45 } from "gpui-base";
import { div as div53, svg as svg11 } from "gpui-kit";
function requestMark(t, count, unavailable = false, options) {
  const label = formatAttentionBadge(count, unavailable);
  const el = div53().bg(t.blockedFill).px(SPACE.s7).py(SPACE.s3).text_size(TEXT_SIZE.body).text_color(t.blocked).child(label ?? "");
  if (options?.id !== void 0) el.id(options.id);
  if (options?.tooltip !== null && options?.tooltip !== void 0) {
    el.tooltip(options.tooltip);
  }
  return el;
}
function drillButton(t, id, what, action) {
  return h_flex45().id(id).items_center().justify_center().py(SPACE.s5).px(SPACE.s9).gap(SPACE.s6).cursor_pointer().text_color(t.text).hover((s) => s.bg(t.cyanFill).text_color(t.cyan)).on_click((_, cx) => {
    cx.stop_propagation();
    action(cx);
  }).child(svg11(ICONS.focus).size(ICON_SIZE.lg)).child(div53().text_size(TEXT_SIZE.lead).child(what));
}

// src/mods/simian-space/views/universe/parts/machine-card.ts
var MAX_MACHINE_COLUMNS = 4;
var PREVIEW_SYSTEM_LIMIT = 3;
var MACHINE_CANVAS_GUTTER_PX = 42;
var MACHINE_CARD_CHROME_PX = 54;
var MACHINE_DISC_MIN_AVAIL_PX = 176;
var MACHINE_DISC_MAX_PX = 350;
var MACHINE_DISC_FALLBACK_PX = 240;
var MACHINE_CARD_EXTRA_W_PX = 38;
var MACHINE_CAPTION_MIN_H_PX = 24;
var MACHINE_PREVIEW_LIST_H_PX = 90;
function renderMachineCard(props2, machine, systems, index) {
  const { t, selection, handlers, scan, nowMs } = props2;
  const remoteHelpers = props2.index.remoteHelpersByMachine.get(machine.id) ?? [];
  const active = selection.kind === "machine" && selection.machineId === machine.id;
  const unavailable = machine.connection === "unavailable";
  const attentionSummary = summarizeMachineAttentionUnavailable(
    machine,
    props2.snapshot.attentionQueue,
    props2.index
  );
  const attentionTooltip = formatMachineNeedsYouRow(
    machine.attentionCount,
    attentionSummary
  ).tooltip;
  const zoom = (cx) => handlers.onZoomMachine(machine.id, cx);
  const caption = formatConnection(machine.connection, machine.lastSeenMs, nowMs);
  const previewSystems = sampleWithPriority(
    systems,
    PREVIEW_SYSTEM_LIMIT,
    (sys) => sys.attentionCount > 0 || sys.active
  ).shown.slice(0, PREVIEW_SYSTEM_LIMIT);
  const columns = Math.min(MAX_MACHINE_COLUMNS, Math.max(1, props2.snapshot.machines.length));
  const available = Math.floor((props2.canvasWidth - MACHINE_CANVAS_GUTTER_PX) / columns) - MACHINE_CARD_CHROME_PX;
  const side = available >= MACHINE_DISC_MIN_AVAIL_PX ? Math.min(MACHINE_DISC_MAX_PX, available) : MACHINE_DISC_FALLBACK_PX;
  return v_flex38().id(`machine-card-${machine.id}`).w(side + MACHINE_CARD_EXTRA_W_PX).flex_none().items_center().p(SPACE.s10).gap(SPACE.s5).bg(active ? t.scrimSelected : t.transparent).border(RULE.hairline).border_color(active ? t.cyan : t.transparent).when(
    scan === "attention" && machine.attentionCount === 0,
    (el) => el.opacity(OPACITY.quietTile)
  ).cursor_pointer().hover((s) => s.border_color(t.borderStrong).bg(t.scrimHover)).on_click((event, cx) => {
    handlers.onClickMachine(machine.id, event.click_count, cx);
  }).child(
    div54().max_w(side).truncate().text_size(TEXT_SIZE.display).text_color(t.text).child(machine.displayName)
  ).child(
    renderMachineCaptionRow(
      t,
      machine,
      caption,
      attentionSummary.allUnavailable,
      attentionTooltip
    )
  ).child(
    galaxyBody(t, {
      diameter: side,
      discSrc: ART.galaxyVariants[index % ART.galaxyVariants.length] ?? ART.galaxy,
      orbitSrc: ART.orbit,
      selected: active,
      dimmed: unavailable
    })
  ).child(renderMachineMetricsRow(t, machine, systems.length, unavailable)).child(
    renderMachinePreviewList(t, machine, previewSystems, remoteHelpers.length, zoom, handlers)
  ).child(renderMachineFooter(t, machine, systems.length, zoom));
}
function renderMachineCaptionRow(t, machine, caption, allUnavailable, attentionTooltip) {
  return h_flex46().w_full().min_h(MACHINE_CAPTION_MIN_H_PX).flex_wrap().justify_center().items_center().gap(SPACE.s6).text_size(TEXT_SIZE.body).text_color(t.textMuted).child(caption).when(
    machine.attentionCount > 0,
    (el) => el.child(
      requestMark(
        t,
        machine.attentionCount,
        allUnavailable,
        attentionTooltip !== null ? { id: `machine-req-${machine.id}`, tooltip: attentionTooltip } : void 0
      )
    )
  );
}
function renderMachineMetricsRow(t, machine, systemCount, unavailable) {
  return h_flex46().w_full().flex_wrap().justify_center().items_center().gap(SPACE.s10).child(
    metricPill(t, {
      glyph: "◎",
      value: String(systemCount),
      label: systemCount === 1 ? "system" : "systems",
      accent: t.textMuted
    })
  ).child(
    metricPill(t, {
      glyph: "●",
      value: String(machine.totalAgents),
      label: machine.totalAgents === 1 ? "agent" : "agents",
      accent: t.text
    })
  ).when(
    !unavailable,
    (el) => el.child(
      metricPill(t, {
        glyph: "◈",
        value: String(machine.liveWorkingCount),
        label: "working",
        accent: t.working
      })
    )
  );
}
function renderMachinePreviewList(t, machine, previewSystems, remoteHelperCount, zoom, handlers) {
  return v_flex38().w_full().h(MACHINE_PREVIEW_LIST_H_PX).gap(SPACE.s1).mt(SPACE.s8).children(
    previewSystems.length > 0 ? previewSystems.map((sys) => renderSystemPreviewRow(t, sys, handlers)) : remoteHelperCount > 0 ? [renderRemotePreviewRow(t, machine.id, remoteHelperCount, zoom)] : []
  );
}
function renderRemotePreviewRow(t, machineId, count, zoom) {
  return h_flex46().id(`m-remote-${machineId}`).w_full().h(CONTROL.rowCompactH).items_center().gap(SPACE.s7).px(SPACE.s7).bg(t.panelBg).text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).cursor_pointer().hover((s) => s.bg(t.hoverBg).text_color(t.cyan)).on_click((_, cx) => {
    cx.stop_propagation();
    zoom(cx);
  }).child(div54().flex_1().min_w(SPACE.s0).truncate().child("Hosted here, shown elsewhere")).child(div54().text_color(t.textMuted).child(String(count)));
}
function renderSystemPreviewRow(t, sys, handlers) {
  const attentionSummary = summarizeSystemAttentionUnavailable(sys);
  const attentionTooltip = formatMachineNeedsYouRow(sys.attentionCount, attentionSummary).tooltip;
  const attentionText = formatAttentionBadge(sys.attentionCount, attentionSummary.allUnavailable, {
    compact: true
  });
  return h_flex46().id(`m-sys-${sys.id}`).w_full().h(CONTROL.rowCompactH).items_center().gap(SPACE.s7).px(SPACE.s7).bg(t.panelBg).text_size(TEXT_SIZE.lead).text_color(t.text).cursor_pointer().hover((s) => s.bg(t.hoverBg).text_color(t.cyan)).on_click((_, cx) => {
    cx.stop_propagation();
    handlers.onZoomSystem(sys.id, cx);
  }).child(div54().flex_1().min_w(SPACE.s0).truncate().child(sys.name)).when(attentionText !== null, (el) => {
    const badge = div54().flex_none().text_size(TEXT_SIZE.body).text_color(t.blocked).child(attentionText ?? "");
    if (attentionTooltip !== null) {
      badge.id(`m-sys-req-${sys.id}`).tooltip(attentionTooltip);
    }
    return el.child(badge);
  }).child(div54().flex_none().text_color(t.textMuted).child(String(sys.planetIds.length)));
}
function renderMachineFooter(t, machine, systemCount, zoom) {
  return h_flex46().w_full().h(CONTROL.actionButtonIconH).justify_between().items_center().border_t(RULE.hairline).border_color(t.hairline).child(
    systemCount > PREVIEW_SYSTEM_LIMIT ? div54().id(`machine-more-${machine.id}`).text_size(TEXT_SIZE.body).text_color(t.link).cursor_pointer().hover((s) => s.text_color(t.cyan)).on_click((_e, cx) => {
      cx.stop_propagation();
      zoom(cx);
    }).child(`+${systemCount - PREVIEW_SYSTEM_LIMIT} more`) : div54().text_size(TEXT_SIZE.body).text_color(t.textMuted).child(machine.gpuUtilization ?? "")
  ).child(drillButton(t, `zoom-${machine.id}`, "View machine", zoom));
}

// src/mods/simian-space/views/universe/parts/system-card.ts
import { h_flex as h_flex48, v_flex as v_flex39 } from "gpui-base";
import { div as div56, image as image3 } from "gpui-kit";

// src/mods/simian-space/bodies/orbital.ts
import { h_flex as h_flex47 } from "gpui-base";
import { div as div55, svg as svg12 } from "gpui-kit";
var ORBITAL_TONE_COLOR = {
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  idle: (t) => t.idle,
  error: (t) => t.error,
  muted: (t) => t.textMuted,
  subtle: (t) => t.borderStrong,
  accent: (t) => t.cyan
};
var ORBITAL_TRACK_OPACITY = {
  default: OPACITY.ringSubtle,
  emphasized: OPACITY.full
};
var PULSE_OPACITY_ANIMATION = {
  from: OPACITY.disabledIcon,
  to: OPACITY.full,
  period: 2600
};
var OVERFLOW_PILL_HEIGHT_PX = SPACE.s20 + SPACE.s1;
function orbitalRing(t, props2) {
  const tone = props2.tone ?? "muted";
  const trackColor = ORBITAL_TONE_COLOR[tone](t);
  const trackOpacity = ORBITAL_TRACK_OPACITY[props2.emphasized === true ? "emphasized" : "default"];
  const pulsing = props2.pulsing === true;
  const reducedMotion = props2.reducedMotion === true;
  const selected = props2.selected === true;
  const slots = props2.slots ?? [];
  const effectiveCapacity = props2.capacity !== void 0 ? Math.max(0, Math.floor(props2.capacity)) : slots.length;
  const visibleSlots = slots.slice(0, effectiveCapacity);
  const hiddenCount = Math.max(0, slots.length - visibleSlots.length);
  const trackOffset = (props2.frameSize - props2.trackDiameter) / 2;
  let trackElement;
  if (props2.orbitSrc !== void 0) {
    trackElement = svg12(props2.orbitSrc).size(props2.trackDiameter).absolute().left(trackOffset).top(trackOffset).text_color(trackColor).opacity(trackOpacity);
    if (!reducedMotion && pulsing) {
      trackElement.loop("opacity", PULSE_OPACITY_ANIMATION);
    }
  } else {
    trackElement = div55().absolute().top(trackOffset).left(trackOffset).size(props2.trackDiameter).rounded(props2.trackDiameter / 2).border(RULE.hairline).border_color(trackColor);
  }
  let frame;
  if (props2.frameZone !== void 0) {
    frame = props2.frameZone;
  } else {
    frame = div55().relative().size(props2.frameSize).flex_none();
    if (props2.centerZone !== void 0) {
      frame.child(props2.centerZone);
    }
  }
  if (props2.selectionRimDiameter !== void 0) {
    const rim = props2.selectionRimDiameter;
    const rimOffset = (props2.frameSize - rim) / 2;
    frame.child(
      div55().absolute().left(rimOffset).top(rimOffset).size(rim).rounded(rim / 2).border(RULE.strong).border_color(selected ? t.cyan : t.transparent)
    );
  }
  frame.child(trackElement);
  if (props2.badgeZone !== void 0) {
    frame.child(props2.badgeZone);
  }
  for (const slot of visibleSlots) {
    const placedMoon = slot.left !== void 0 && slot.top !== void 0 ? slot.moonZone.absolute().left(slot.left).top(slot.top) : slot.moonZone;
    frame.child(placedMoon);
  }
  if (props2.overflowZone !== void 0) {
    frame.child(props2.overflowZone.absolute().bottom(SPACE.s0).right(SPACE.s0));
  } else if (props2.overflow !== void 0) {
    frame.child(renderOverflowPill(t, props2.overflow));
  } else if (hiddenCount > 0) {
    frame.child(renderOverflowPill(t, { label: `+${hiddenCount}`, tone: "muted" }));
  }
  return frame;
}
function renderOverflowPill(t, props2) {
  const tone = props2.tone ?? "muted";
  const disabled = props2.disabled === true;
  const focused = props2.focused === true;
  const onClick = props2.onClick;
  const interactive = !disabled && onClick !== void 0;
  const pill = h_flex47();
  if (props2.id !== void 0) pill.id(props2.id);
  pill.absolute().bottom(SPACE.s0).right(SPACE.s0).px(SPACE.s5).h(OVERFLOW_PILL_HEIGHT_PX).bg(t.panelDenseBg).items_center().gap(SPACE.s4).text_size(TEXT_SIZE.caption).text_color(ORBITAL_TONE_COLOR[tone](t));
  if (props2.tooltip !== void 0 && props2.tooltip.length > 0) {
    pill.tooltip(props2.tooltip);
  }
  pill.child(props2.label);
  if (props2.badgeText !== void 0 && props2.badgeText.length > 0) {
    pill.child(props2.badgeText);
  }
  if (disabled) {
    pill.opacity(OPACITY.disabledIcon);
  }
  if (interactive) {
    pill.cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
      cx.stop_propagation();
      onClick(cx);
    });
  }
  const marked = applyKeyboardFocusMark(
    pill,
    t,
    focused,
    onClick !== void 0 ? "button" : "label"
  );
  return focused ? marked.absolute() : marked;
}

// src/mods/simian-space/views/universe/parts/system-card.ts
var SYSTEM_CARD_W = 264;
var SYSTEM_ORBIT_FRAME_PX = 118;
var SYSTEM_ORBIT_TRACK_PX = 86;
var SYSTEM_ORBIT_CENTER_OFFSET_PX = 50;
var SYSTEM_ORBIT_RADIUS_PX = 43;
var SYSTEM_ORBIT_BASE_ANGLE = -0.64;
var SYSTEM_ORBIT_SAMPLE_CAP = 9;
function renderSystemSummaryCard(props2, sys) {
  const { selection, handlers, t, scan, index } = props2;
  const selected = selection.kind === "system" && selection.systemId === sys.id;
  const sysAttentionSummary = summarizeSystemAttentionUnavailable(sys);
  const sysAttentionTooltip = formatMachineNeedsYouRow(
    sys.attentionCount,
    sysAttentionSummary
  ).tooltip;
  const workingPill = formatSystemWorkingPill({
    live: sys.liveWorkingCount,
    lastKnown: sys.lastKnownWorkingCount
  });
  const zoom = (cx) => handlers.onZoomSystem(sys.id, cx);
  const peers = index.peersBySystem.get(sys.id) ?? [];
  const selectedBodyId = selection.kind === "body" ? selection.bodyId : null;
  const { shown: orbitSample } = sampleBodiesWithCap(
    peers,
    SYSTEM_ORBIT_SAMPLE_CAP,
    selectedBodyId,
    index
  );
  return v_flex39().id(`system-card-${sys.id}`).w(SYSTEM_CARD_W).flex_none().p(SPACE.s10).gap(SPACE.s6).border(RULE.hairline).border_color(selected ? t.cyan : t.hairline).bg(selected ? t.cyanFill : t.scrimCard).cursor_pointer().when(scan === "attention" && !sys.attentionCount, (el) => el.opacity(OPACITY.quietCard)).hover((s) => s.border_color(t.cyan).bg(t.scrimCardHover)).on_click((e, cx) => {
    handlers.onClickSystem(sys.id, e.click_count, cx);
  }).child(div56().text_size(TEXT_SIZE.title).text_color(t.text).truncate().child(sys.name)).child(renderSystemCardSubline(t, sys)).child(
    h_flex48().items_center().gap(SPACE.s8).child(renderSystemOrbitDisc(t, orbitSample, index)).child(renderSystemMetricsColumn(t, peers.length, sys.moonCount, workingPill))
  ).child(
    h_flex48().items_center().justify_between().w_full().border_t(RULE.hairline).border_color(t.hairline).child(
      sys.attentionCount ? requestMark(
        t,
        sys.attentionCount,
        sysAttentionSummary.allUnavailable,
        sysAttentionTooltip !== null ? { id: `sys-req-${sys.id}`, tooltip: sysAttentionTooltip } : void 0
      ) : div56()
    ).child(drillButton(t, `zoom-${sys.id}`, "Open system", zoom))
  );
}
function renderRemoteHelpersCard(props2, remoteHelpers) {
  const { t, handlers } = props2;
  return v_flex39().id("galaxy-remote-helpers").w(SYSTEM_CARD_W).flex_none().p(SPACE.s10).gap(SPACE.s8).border(RULE.hairline).border_color(t.hairline).bg(t.scrimCard).child(
    div56().text_size(TEXT_SIZE.titleXs).font_semibold().text_color(t.text).child("Hosted here, shown elsewhere")
  ).child(
    div56().text_size(TEXT_SIZE.compact).text_color(t.textDim).child("These agents run here. Their systems show who needs you.")
  ).child(
    v_flex39().gap(SPACE.s5).children(
      remoteHelpers.map(
        ({ helper, planet, system }) => renderRemoteHelperRow(props2, helper, planet, system, handlers.onZoomPlanet)
      )
    )
  );
}
function renderSystemCardSubline(t, sys) {
  if (sys.branch === null && sys.folder !== null && sys.folder.trim().length > 0) {
    return tailLine(t, sys.folder.trim(), {
      id: `sys-folder-sub-${sys.id}`,
      tooltip: sys.folder,
      size: TEXT_SIZE.body,
      color: t.textMuted
    });
  }
  return div56().text_size(TEXT_SIZE.body).text_color(t.textMuted).truncate().child(sys.branch ?? sys.machineName);
}
function renderSystemOrbitDisc(t, orbitSample, index) {
  const slots = orbitSample.map((planet, i) => {
    const angle = i * 2 * Math.PI / orbitSample.length + SYSTEM_ORBIT_BASE_ANGLE;
    const borderColor = hasWaitingInSubtree(planet, index) ? t.blocked : planet.status === "error" ? t.error : t.borderStrong;
    return {
      moonZone: div56().absolute().left(SYSTEM_ORBIT_CENTER_OFFSET_PX + SYSTEM_ORBIT_RADIUS_PX * Math.cos(angle)).top(SYSTEM_ORBIT_CENTER_OFFSET_PX + SYSTEM_ORBIT_RADIUS_PX * Math.sin(angle)).size(CONTROL.glyphSlotH).rounded(RADIUS.thumb).border(RULE.hairline).border_color(borderColor).child(image3(planetThumbPath(planet.id)).size(CONTROL.glyphSlotW))
    };
  });
  return orbitalRing(t, {
    frameSize: SYSTEM_ORBIT_FRAME_PX,
    trackDiameter: SYSTEM_ORBIT_TRACK_PX,
    tone: "subtle",
    centerZone: image3(ART.system).size(SYSTEM_ORBIT_FRAME_PX),
    slots
  });
}
function renderSystemMetricsColumn(t, peerCount, moonCount, workingPill) {
  return v_flex39().gap(SPACE.s7).child(
    metricPill(t, {
      glyph: "●",
      value: String(peerCount),
      label: peerCount === 1 ? "planet" : "planets",
      accent: t.text
    })
  ).child(
    metricPill(t, {
      glyph: "◈",
      value: workingPill.value,
      label: workingPill.label,
      accent: t.working,
      secondary: workingPill.secondary
    })
  ).child(
    metricPill(t, {
      glyph: "☾",
      value: String(moonCount),
      label: moonCount === 1 ? "moon" : "moons",
      accent: t.textMuted
    })
  );
}
function renderRemoteHelperRow(props2, helper, planet, system, onZoomPlanet) {
  const { t, index } = props2;
  const placedMachineName = system?.machineName ?? planet.machineName;
  const targetSummary = helper.role === "moon" ? `${planet.label} (${placedMachineName})` : `${system?.name ?? helper.systemName} (${placedMachineName})`;
  return v_flex39().id(`galaxy-remote-${helper.id}`).px(SPACE.s8).py(SPACE.s6).gap(SPACE.s4).bg(t.panelBg).border_l(RULE.accent).border_color(hasWaitingInSubtree(helper, index) ? t.blocked : t.hairline).cursor_pointer().hover((s) => s.bg(t.hoverBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    onZoomPlanet(planet.id, cx);
  }).child(
    h_flex48().w_full().justify_between().items_center().gap(SPACE.s6).child(
      div56().min_w(SPACE.s0).text_size(TEXT_SIZE.bodyLg).font_semibold().text_color(t.text).truncate().child(bodyLabel(helper))
    ).child(
      statusBadge(t, helper.status, {
        compact: true,
        lastKnown: isHostUnavailable(helper, index)
      })
    )
  ).child(
    h_flex48().w_full().justify_between().items_center().gap(SPACE.s6).child(
      div56().min_w(SPACE.s0).text_size(TEXT_SIZE.caption).text_color(t.textDim).truncate().child(targetSummary)
    ).child(
      div56().flex_none().text_size(TEXT_SIZE.caption).text_color(t.link).child("Open planet")
    )
  );
}

// src/mods/simian-space/views/universe/galaxy.ts
function renderUniverseScale(props2) {
  const { t, snapshot, index } = props2;
  const online = snapshot.machines.filter((m) => m.connection === "connected").length;
  const detail = `${online} of ${formatCountNoun(snapshot.machines.length, "machine", "machines")} online`;
  const cards = snapshot.machines.map(
    (machine, idx) => renderMachineCard(props2, machine, index.systemsByMachine.get(machine.id) ?? [], idx)
  );
  return buildUniverseScene(t, "Universe", detail, cards, "Waiting for Herdr to report a machine.");
}
function renderGalaxyScale(props2) {
  const { index, machineId, t } = props2;
  const machine = machineId !== null ? index.machineById.get(machineId) : void 0;
  if (!machine) {
    return buildUniverseScene(t, "Machine", "", [], "Select a machine in Universe.");
  }
  const systems = index.systemsByMachine.get(machine.id) ?? [];
  const remoteHelpers = index.remoteHelpersByMachine.get(machine.id) ?? [];
  const cards = systems.map((sys) => renderSystemSummaryCard(props2, sys));
  if (remoteHelpers.length > 0) {
    cards.push(renderRemoteHelpersCard(props2, remoteHelpers));
  }
  const subtitle = formatMachineSummary(systems.length, remoteHelpers.length);
  return buildUniverseScene(
    t,
    machine.displayName,
    subtitle,
    cards,
    "No systems reported on this machine."
  );
}
function buildUniverseScene(t, title, detail, cardZones, emptyText) {
  return universeScene(t, {
    titleZone: div57().flex_1().min_w(SPACE.s0).text_size(TEXT_SIZE.displaySm).text_color(t.text).truncate().child(title),
    detailZone: div57().text_size(TEXT_SIZE.lead).text_color(t.textMuted).child(detail),
    contentZones: cardZones.length > 0 ? cardZones : [div57().text_color(t.textMuted).child(emptyText)]
  });
}

// src/mods/simian-space/views/universe/planet.ts
import { v_flex as v_flex41 } from "gpui-base";
import { div as div61 } from "gpui-kit";

// src/mods/simian-space/bodies/moon.ts
import { div as div58, image as image4 } from "gpui-kit";
var MOON_TONE_COLOR = {
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  idle: (t) => t.idle,
  error: (t) => t.error,
  muted: (t) => t.textDim
};
var MOON_ALERT_SPEC = {
  none: { borderWidth: RULE.hairline, glyph: null },
  attention: { borderWidth: RULE.strong, glyph: "!" },
  error: { borderWidth: RULE.strong, glyph: "×" }
};
var MOON_RING_INSET_PX = SPACE.s6;
var MOON_MIN_INNER_DIAMETER_PX = SPACE.s4;
var MOON_MIN_THUMB_SIZE_PX = SPACE.s2;
function moonBody(t, props2) {
  const alertKind = props2.alertKind ?? "none";
  const alertSpec = MOON_ALERT_SPEC[alertKind];
  const ringColor = MOON_TONE_COLOR[props2.tone](t);
  const selected = props2.selected === true;
  const disabled = props2.disabled === true;
  const focused = props2.focused === true;
  const onClick = props2.onClick;
  const interactive = !disabled && onClick !== void 0;
  const hasPosition = props2.left !== void 0 && props2.top !== void 0;
  const innerDiameter = Math.max(MOON_MIN_INNER_DIAMETER_PX, props2.diameter - MOON_RING_INSET_PX);
  const thumbSize = Math.max(MOON_MIN_THUMB_SIZE_PX, innerDiameter - alertSpec.borderWidth * 2);
  const root = div58();
  if (props2.id !== void 0) root.id(props2.id);
  if (hasPosition) {
    root.absolute().left(props2.left ?? SPACE.s0).top(props2.top ?? SPACE.s0);
  }
  root.size(props2.diameter).rounded(props2.diameter / 2).p(SPACE.s1).border(RULE.strong).border_color(selected ? t.cyan : t.transparent);
  if (disabled) {
    root.opacity(OPACITY.disabledIcon);
  }
  if (interactive) {
    root.cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.hoverBg)).on_click((_e, cx) => {
      cx.stop_propagation();
      onClick(cx);
    });
  }
  if (props2.tooltip !== void 0 && props2.tooltip.length > 0) {
    root.tooltip(props2.tooltip);
  }
  root.child(
    div58().size(innerDiameter).rounded(innerDiameter / 2).bg(t.canvasBg).border(alertSpec.borderWidth).border_color(ringColor).child(image4(props2.thumbSrc).size(thumbSize))
  );
  if (alertSpec.glyph !== null) {
    root.child(
      div58().absolute().right(-SPACE.s4).top(-SPACE.s4).size(CONTROL.alertBadgeSmSize).rounded(RADIUS.indicatorSm).bg(ringColor).text_color(t.canvasBg).flex().items_center().justify_center().text_size(TEXT_SIZE.caption).font_bold().child(alertSpec.glyph)
    );
  }
  const marked = applyKeyboardFocusMark(
    root,
    t,
    focused,
    onClick !== void 0 ? "button" : "image"
  );
  return focused && hasPosition ? marked.absolute() : marked;
}

// src/mods/simian-space/bodies/planet.ts
import { div as div59, image as image5 } from "gpui-kit";
var PLANET_TONE_COLOR = {
  working: (t) => t.working,
  blocked: (t) => t.blocked,
  done: (t) => t.done,
  idle: (t) => t.idle,
  error: (t) => t.error,
  muted: (t) => t.textDim
};
var PLANET_ALERT_SPEC = {
  none: { visible: false, size: SPACE.s0, glyph: "" },
  unread: { visible: true, size: CONTROL.unreadDotSize, glyph: "" },
  attention: { visible: true, size: CONTROL.alertBadgeSize, glyph: "!" },
  error: { visible: true, size: CONTROL.alertBadgeSize, glyph: "×" }
};
var RING_DIAMETER_MULTIPLIER = 1.8;
function planetBody(t, props2) {
  const alertMark = props2.alertMark ?? "none";
  const alertSpec = PLANET_ALERT_SPEC[alertMark];
  const accent = PLANET_TONE_COLOR[props2.tone](t);
  const selected = props2.selected === true;
  const disabled = props2.disabled === true;
  const onClick = props2.onClick;
  const interactive = !disabled && onClick !== void 0;
  const frame = div59();
  if (props2.id !== void 0) frame.id(props2.id);
  frame.relative().size(props2.frameSize).flex_none();
  if (disabled) {
    frame.opacity(OPACITY.disabledIcon);
  }
  if (interactive) {
    frame.cursor_pointer().hover((s) => s.bg(t.scrimHover)).on_click((_e, cx) => {
      cx.stop_propagation();
      onClick(cx);
    });
  }
  if (props2.tooltip !== void 0 && props2.tooltip.length > 0) {
    frame.tooltip(props2.tooltip);
  }
  frame.child(centeredArt(props2.surfaceSrc, props2.diameter, props2.frameSize));
  if (props2.cloudSrc !== void 0) {
    frame.child(centeredArt(props2.cloudSrc, props2.diameter, props2.frameSize));
  }
  if (props2.ringSrc !== void 0) {
    frame.child(
      centeredArt(props2.ringSrc, props2.diameter * RING_DIAMETER_MULTIPLIER, props2.frameSize)
    );
  }
  if (props2.selectionRimDiameter !== void 0) {
    const rim = props2.selectionRimDiameter;
    const offset = (props2.frameSize - rim) / 2;
    frame.child(
      div59().absolute().left(offset).top(offset).size(rim).rounded(rim / 2).border(RULE.strong).border_color(selected ? t.cyan : t.transparent)
    );
  }
  const alertBadge = alertSpec.visible ? renderAlertBadge(t, accent, alertSpec) : void 0;
  if (props2.orbital !== void 0) {
    orbitalRing(t, {
      ...props2.orbital,
      frameSize: props2.frameSize,
      frameZone: frame,
      badgeZone: props2.orbital.badgeZone ?? alertBadge
    });
  } else {
    if (alertBadge !== void 0) {
      frame.child(alertBadge);
    }
    if (props2.orbitalZone !== void 0) {
      frame.child(props2.orbitalZone.absolute().inset_0());
    }
  }
  return applyKeyboardFocusMark(
    frame,
    t,
    props2.focused === true,
    onClick !== void 0 ? "button" : "image"
  );
}
function centeredArt(path, width, frameSize) {
  const offset = (frameSize - width) / 2;
  return image5(path).size(width).absolute().top(offset).left(offset);
}
function renderAlertBadge(t, accent, spec) {
  return div59().absolute().top(SPACE.s5).left(SPACE.s5).size(spec.size).rounded(RADIUS.indicator).bg(accent).flex().items_center().justify_center().text_size(TEXT_SIZE.subhead).font_bold().text_color(t.canvasBg).child(spec.glyph);
}

// src/mods/simian-space/marks/body.ts
var STATUS_TO_BODY_TONE = {
  working: "working",
  blocked: "blocked",
  done: "done",
  idle: "idle",
  error: "error",
  unknown: "muted"
};
var BASE_PLANET_DIAMETER_PX = 88;
var DEFAULT_CARD_FRAME_PX = 192;
var DEFAULT_ZOOM_FRAME_PX = 520;
var CARD_BODY_SCALE = 0.71;
var ZOOM_BODY_SCALE = 0.83;
var ORBIT_TRACK_MULTIPLIER = 1.13;
var DASHED_ORBIT_MIN_TRACK_PX = 80;
var SELECTION_RIM_OUTSET_PX = 12;
function planetVisual(t, planet, options) {
  const zoom = options.scale === "zoom";
  const ratio = planetDiameter(planet.sizeBand) / BASE_PLANET_DIAMETER_PX;
  const frame = options.frameSize ?? (zoom ? DEFAULT_ZOOM_FRAME_PX : DEFAULT_CARD_FRAME_PX);
  const size = Math.round(frame * (zoom ? ZOOM_BODY_SCALE : CARD_BODY_SCALE) * Math.sqrt(ratio));
  const seed = stableHash(planet.id);
  const cloud = (seed >>> 8) % 4;
  const rings = (seed >>> 11) % 5;
  const cloudSrc = cloud !== 0 ? ART.clouds[cloud - 1] : void 0;
  const ringSrc = rings === 0 ? ART.rings[0] : rings === 4 ? ART.rings[1] : void 0;
  const isError = planet.status === "error";
  const alert = planet.status === "blocked" || isError;
  const tone = STATUS_TO_BODY_TONE[planet.status];
  const alertMark = isError ? "error" : planet.status === "blocked" ? "attention" : planet.unreadCompletion === true ? "unread" : "none";
  const track = Math.round(size * ORBIT_TRACK_MULTIPLIER);
  const orbitSrc = isError && track >= DASHED_ORBIT_MIN_TRACK_PX ? ART.orbitDashed : ART.orbit;
  const orbitTone = alert || planet.status === "working" || planet.unreadCompletion === true ? tone : "muted";
  const satellites = options.moons ?? options.blockedMoons;
  const moonLayout = layoutPlanetMoons({
    frameSize: frame,
    scale: options.scale,
    moonCount: satellites.length,
    hasHelperPill: options.totalMoons > 0
  });
  const visible = selectOrbitalMoons(
    satellites,
    moonLayout.positions.length,
    (moon) => options.isMoonWaiting(moon) || moon.status === "error",
    (moon) => options.selectedMoonId !== null && options.selectedMoonId === moon.id
  );
  const slots = buildOrbitalMoonSlots(t, planet.id, visible, moonLayout, options);
  const overflow = buildMoonOverflowPill(planet.id, options);
  return planetBody(t, {
    frameSize: frame,
    diameter: size,
    surfaceSrc: planetArtPath(planet.id),
    cloudSrc,
    ringSrc,
    selectionRimDiameter: zoom ? track + SELECTION_RIM_OUTSET_PX : void 0,
    selected: options.selected,
    alertMark,
    tone,
    orbital: {
      trackDiameter: track,
      orbitSrc,
      tone: orbitTone,
      emphasized: alert,
      pulsing: planet.status === "working",
      reducedMotion: options.reducedMotion,
      capacity: moonLayout.positions.length,
      slots,
      overflow
    }
  });
}
function buildOrbitalMoonSlots(t, planetId, visibleMoons, moonLayout, options) {
  const slots = [];
  for (let index = 0; index < visibleMoons.length; index += 1) {
    const moon = visibleMoons[index];
    const pos = moonLayout.positions[index];
    if (!(moon && pos)) continue;
    const moonWaiting = options.isMoonWaiting(moon);
    const moonError = moon.status === "error";
    const moonTone = moonError ? "error" : moonWaiting ? "blocked" : STATUS_TO_BODY_TONE[moon.status];
    const alertKind = moonError ? "error" : moonWaiting ? "attention" : "none";
    const moonSelected = options.selectedMoonId !== null && options.selectedMoonId !== void 0 && options.selectedMoonId === moon.id;
    slots.push({
      moonZone: moonBody(t, {
        id: `satellite-${planetId}-${moon.id}`,
        thumbSrc: planetThumbPath(moon.id),
        diameter: moonLayout.diameter,
        tone: moonTone,
        alertKind,
        selected: moonSelected,
        left: pos.left,
        top: pos.top,
        tooltip: formatMoonSatelliteTooltip(
          moon.label,
          STATUS_PRESENTATION[moon.status].label,
          options.moonWaitingCount?.(moon) ?? 0
        ),
        onClick: (cx) => options.onSelectMoon?.(moon.id, cx)
      })
    });
  }
  return slots;
}
function buildMoonOverflowPill(planetId, options) {
  if (options.totalMoons <= 0) return void 0;
  const blocked = options.blockedMoons[0];
  const directCount = options.directMoons ?? options.moons?.length ?? options.totalMoons;
  const blockedLastKnown = options.blockedMoonsLastKnown === true;
  const pillTip = formatHelperSubtreeTooltip(
    options.totalMoons,
    directCount,
    options.blockedMoons.length,
    blockedLastKnown
  );
  const blockedBadge = formatAttentionBadge(options.blockedMoons.length, blockedLastKnown, {
    compact: true
  });
  const hasBlockedClick = Boolean(blocked) && blockedBadge !== null;
  return {
    id: `moon-request-${planetId}`,
    label: formatCountNoun(options.totalMoons, "moon", "moons"),
    badgeText: hasBlockedClick ? blockedBadge ?? void 0 : void 0,
    tone: blocked ? "blocked" : "muted",
    tooltip: pillTip,
    onClick: hasBlockedClick ? (cx) => {
      if (blocked) options.onSelectMoon?.(blocked.id, cx);
    } : void 0
  };
}

// src/mods/simian-space/views/universe/parts/planet-moons.ts
import { h_flex as h_flex49, v_flex as v_flex40 } from "gpui-base";
import { div as div60 } from "gpui-kit";
function renderParentJumpLink(t, parent, onZoomPlanet) {
  return h_flex49().id("jump-parent-planet").px(SPACE.s10).py(SPACE.s5).gap(SPACE.s6).bg(t.panelBg).border(RULE.hairline).border_color(t.borderStrong).text_size(TEXT_SIZE.body).text_color(t.cyanMuted).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.cyanFill)).on_click((_e, cx) => {
    onZoomPlanet(parent.id, cx);
  }).child(`Parent planet: ${parent.label} (${parent.address}) ->`);
}
function renderDirectMoonsSection2(opts) {
  const { t, moons, selection, index, nowMs, onZoomPlanet } = opts;
  return v_flex40().items_center().gap(SPACE.s6).child(
    div60().text_size(TEXT_SIZE.caption).font_semibold().text_color(t.textMuted).child(`Direct moons (${moons.length})`)
  ).child(
    h_flex49().gap(SPACE.s10).flex_wrap().justify_center().children(
      moons.map((m) => renderDirectMoonChip(t, m, selection, index, nowMs, onZoomPlanet))
    )
  );
}
function renderDirectMoonChip(t, moon, selection, index, nowMs, onZoomPlanet) {
  const moonSelected = selection.kind === "body" && selection.bodyId === moon.id;
  const waitingBelow = summarizeHelpersBelow(moon.id, index).blocked.length;
  const statusBorder = moon.status === "error" ? t.error : hasWaitingInSubtree(moon, index) ? t.blocked : moon.status === "working" ? t.working : t.hairline;
  const badgeSuffix = moon.status === "blocked" && moon.sinceMs !== null ? formatAgeLabel(moon.sinceMs, nowMs, moon.sinceSource) : moon.status === "error" ? formatMoonWaitingDescendants(waitingBelow) ?? void 0 : void 0;
  return div60().id(`orbit-moon-${moon.id}`).p(SPACE.s2).border(RULE.strong).border_color(moonSelected ? t.cyan : t.transparent).cursor_pointer().hover((s) => s.border_color(t.cyan)).on_click((_e, cx) => onZoomPlanet(moon.id, cx)).child(
    h_flex49().px(SPACE.s10).py(SPACE.s6).gap(SPACE.s8).items_center().bg(moonSelected ? t.cyanFill : t.panelDenseBg).border(RULE.hairline).border_color(statusBorder).child(
      div60().text_size(TEXT_SIZE.bodyLg).font_semibold().text_color(t.text).child(bodyLabel(moon))
    ).child(
      statusBadge(t, moon.status, {
        compact: true,
        lastKnown: isHostUnavailable(moon, index),
        ...badgeSuffix !== void 0 ? { suffix: badgeSuffix } : {}
      })
    )
  );
}

// src/mods/simian-space/views/universe/planet.ts
var ZOOM_FRAME_MIN_PX = 220;
var ZOOM_FRAME_MAX_PX = 820;
var ZOOM_FRAME_WIDTH_SHARE = 0.76;
var ZOOM_FRAME_CHROME_H_PX = 210;
function renderPlanetScale(props2) {
  const { t, index, planetId, reducedMotion, nowMs, handlers } = props2;
  const planet = planetId !== null ? index.bodyById.get(planetId) : void 0;
  if (!planet) {
    return v_flex41().size_full().items_center().justify_center().child(
      div61().text_size(TEXT_SIZE.subhead).text_color(t.textMuted).child("No planet selected.")
    );
  }
  const moons = index.moonsByParent.get(planet.id) ?? [];
  const helperSubtree = summarizeHelpersBelow(planet.id, index);
  const parent = planet.parentId !== null ? index.bodyById.get(planet.parentId) ?? null : null;
  const placedSystem = index.systemById.get(planet.systemId) ?? null;
  const softwareSubtitle = planet.account ? `${formatSoftwareLine(planet)} · ${planet.account}` : formatSoftwareLine(planet);
  return v_flex41().w_full().flex_1().min_h(SPACE.s0).overflow_y_scrollbar().items_center().p(SPACE.s24).gap(SPACE.s18).child(
    v_flex41().items_center().gap(SPACE.s4).child(
      div61().text_size(TEXT_SIZE.displayLg).font_semibold().text_color(t.text).child(bodyLabel(planet))
    ).child(div61().text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).child(softwareSubtitle)).child(
      div61().text_size(TEXT_SIZE.body).text_color(t.textDim).child(formatLocation(planet, placedSystem))
    )
  ).child(
    planetVisual(t, planet, {
      scale: "zoom",
      frameSize: Math.max(
        ZOOM_FRAME_MIN_PX,
        Math.min(
          ZOOM_FRAME_MAX_PX,
          props2.canvasWidth * ZOOM_FRAME_WIDTH_SHARE,
          props2.canvasHeight - ZOOM_FRAME_CHROME_H_PX
        )
      ),
      selected: true,
      reducedMotion,
      moons,
      blockedMoons: helperSubtree.blocked,
      blockedMoonsLastKnown: areAllHostsUnavailable(helperSubtree.blocked, index),
      isMoonWaiting: (moon) => hasWaitingInSubtree(moon, index),
      moonWaitingCount: (moon) => summarizeHelpersBelow(moon.id, index).blocked.length,
      totalMoons: helperSubtree.total,
      directMoons: helperSubtree.direct,
      selectedMoonId: props2.selection.kind === "body" ? props2.selection.bodyId : null,
      onSelectMoon: (moonId, cx) => handlers.onZoomPlanet(moonId, cx)
    })
  ).when(
    parent !== null,
    (el) => parent !== null ? el.child(renderParentJumpLink(t, parent, handlers.onZoomPlanet)) : el
  ).when(
    moons.length > 0,
    (el) => el.child(
      renderDirectMoonsSection2({
        t,
        moons,
        selection: props2.selection,
        index,
        nowMs,
        onZoomPlanet: handlers.onZoomPlanet
      })
    )
  );
}

// src/mods/simian-space/views/universe/system.ts
import { h_flex as h_flex58, v_flex as v_flex50 } from "gpui-base";
import { div as div71 } from "gpui-kit";

// src/mods/simian-space/views/demo/dock.ts
import { h_flex as h_flex54, v_flex as v_flex46 } from "gpui-base";
import { div as div67 } from "gpui-kit";

// src/mods/simian-space/views/demo/layout.ts
import { h_flex as h_flex50 } from "gpui-base";
function demoDockLayout(zones) {
  return h_flex50().w_full().items_start().gap(SPACE.s14).child(zones.exchangesZone).child(zones.assignmentsZone).child(zones.workstationsZone);
}

// src/mods/simian-space/views/demo/parts/assignment-list.ts
import { h_flex as h_flex52, v_flex as v_flex43 } from "gpui-base";
import { div as div64 } from "gpui-kit";

// src/mods/simian-space/views/demo/parts/dock-column.ts
import { v_flex as v_flex42 } from "gpui-base";
import { div as div63 } from "gpui-kit";

// src/mods/simian-space/ui/disclosure.ts
import { h_flex as h_flex51 } from "gpui-base";
import { div as div62 } from "gpui-kit";
function disclosureToggle(t, options) {
  const variant = options.variant ?? "button";
  const tone = options.tone ?? "link";
  const disabled = options.disabled === true;
  const focused = options.focused === true;
  const showChevron = options.showChevron === true;
  const variantStyle = DISCLOSURE_VARIANT_META[variant];
  const textColor = disabled ? t.textDim : DISCLOSURE_TONE_COLOR[tone](t);
  let el = variantStyle.applyBase(h_flex51().id(options.id).items_center().gap(SPACE.s5), t).text_color(textColor);
  if (options.tooltip !== void 0 && options.tooltip.length > 0) {
    el = el.tooltip(options.tooltip);
  }
  if (disabled) {
    el = el.disabled(true).opacity(OPACITY.disabledIcon);
  } else {
    el = el.cursor_pointer().hover((s) => variantStyle.applyHover(s, t)).on_click((_event, cx) => {
      cx.stop_propagation();
      options.onToggle(cx);
    });
  }
  if (showChevron) {
    el = el.child(
      div62().flex_none().text_size(TEXT_SIZE.tag).text_color(textColor).child(DISCLOSURE_CHEVRON[options.expanded ? "expanded" : "collapsed"])
    );
  }
  el = el.child(options.label);
  return applyKeyboardFocusMark(el, t, focused, "button");
}
var DISCLOSURE_CHEVRON = {
  expanded: "▴",
  collapsed: "▾"
};
var DISCLOSURE_TONE_COLOR = {
  link: (t) => t.link,
  neutral: (t) => t.textMuted,
  cyan: (t) => t.cyan
};
var DISCLOSURE_VARIANT_META = {
  button: {
    applyBase: (el, t) => el.px(SPACE.s8).py(SPACE.s5).bg(t.panelBg).border(RULE.hairline).border_color(t.hairline).text_size(TEXT_SIZE.compact),
    applyHover: (s, t) => s.border_color(t.cyan).bg(t.hoverBg)
  },
  inline: {
    applyBase: (el) => el.text_size(TEXT_SIZE.body),
    applyHover: (s, t) => s.text_color(t.cyan)
  },
  block: {
    applyBase: (el, t) => el.w_full().h(CONTROL.actionButtonH).px(SPACE.s8).justify_center().bg(t.cardBg).border(RULE.hairline).border_color(t.borderStrong).text_size(TEXT_SIZE.body).font_medium(),
    applyHover: (s, t) => s.bg(t.hoverBg).border_color(t.cyan)
  }
};

// src/mods/simian-space/views/demo/parts/dock-column.ts
function renderDockColumn(t, options) {
  const hiddenCount = options.totalCount - options.items.length;
  const showToggle = hiddenCount > 0 || options.expanded && options.totalCount > options.visibleLimit;
  const bodyNodes = options.totalCount > 0 ? [
    ...options.items,
    ...showToggle ? [
      disclosureToggle(t, {
        id: options.toggleId,
        label: hiddenCount > 0 ? `+${hiddenCount} more · Show all ${options.totalCount}` : `Show top ${options.visibleLimit}`,
        expanded: options.expanded,
        variant: "button",
        tone: "link",
        onToggle: options.onToggleExpand
      })
    ] : []
  ] : [renderDockEmptyCard(t, options.emptyText)];
  return v_flex42().flex_1().min_w(SPACE.s0).gap(SPACE.s6).child(sectionEyebrow(t, options.title, String(options.totalCount))).children(bodyNodes);
}
function renderDockEmptyCard(t, message) {
  return div63().p(SPACE.s8).bg(t.panelBg).border(RULE.hairline).border_color(t.hairline).text_size(TEXT_SIZE.body).text_color(t.textDim).child(message);
}

// src/mods/simian-space/views/demo/parts/assignment-list.ts
var MAX_DOCK_ASSIGNMENTS = 6;
function renderAssignmentColumn(props2) {
  const { t, assignedPeers, expanded, onJumpToIssue, onToggleExpand } = props2;
  const visible = expanded ? assignedPeers : assignedPeers.slice(0, MAX_DOCK_ASSIGNMENTS);
  return renderDockColumn(t, {
    title: "Assignments",
    totalCount: assignedPeers.length,
    visibleLimit: MAX_DOCK_ASSIGNMENTS,
    expanded,
    emptyText: "No linked factory assignments",
    toggleId: "dock-asgn-toggle",
    items: visible.map((peer) => renderAssignmentCard(t, peer, onJumpToIssue)),
    onToggleExpand
  });
}
function renderAssignmentCard(t, peer, onJumpToIssue) {
  return v_flex43().id(`dock-asgn-${peer.id}`).p(SPACE.s8).gap(SPACE.s3).bg(t.panelBg).border(RULE.hairline).border_color(t.hairline).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    if (peer.factoryId && peer.cardKey !== null) {
      onJumpToIssue(peer.factoryId, peer.cardKey, cx);
    }
  }).child(
    h_flex52().justify_between().text_size(TEXT_SIZE.compact).child(div64().font_semibold().text_color(t.link).child(formatCardNumber(peer.cardNumber))).child(div64().text_color(t.textDim).child(peer.label))
  ).child(
    div64().text_size(TEXT_SIZE.body).text_color(t.textMuted).truncate().child(peer.cardTitle ?? "Assigned card")
  );
}

// src/mods/simian-space/views/demo/parts/exchange-list.ts
import { h_flex as h_flex53, v_flex as v_flex44 } from "gpui-base";
import { div as div65 } from "gpui-kit";
var MAX_DOCK_EXCHANGES = 3;
function renderExchangeColumn(props2) {
  const { t, exchanges, expanded, selection, nowMs, onSelectExchange, onToggleExpand } = props2;
  const visible = expanded ? exchanges : exchanges.slice(0, MAX_DOCK_EXCHANGES);
  return renderDockColumn(t, {
    title: "Recent Exchanges",
    totalCount: exchanges.length,
    visibleLimit: MAX_DOCK_EXCHANGES,
    expanded,
    emptyText: "No observed exchanges yet",
    toggleId: "dock-ex-toggle",
    items: visible.map(
      (ex) => renderExchangeCard(
        t,
        ex,
        selection.kind === "exchange" && selection.exchangeId === ex.id,
        nowMs,
        onSelectExchange
      )
    ),
    onToggleExpand
  });
}
function renderExchangeCard(t, ex, selected, nowMs, onSelectExchange) {
  return v_flex44().id(`dock-ex-${ex.id}`).p(SPACE.s8).gap(SPACE.s3).bg(t.panelBg).border(RULE.hairline).border_color(selected ? t.cyan : t.hairline).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    onSelectExchange(ex.id, cx);
  }).child(
    h_flex53().justify_between().text_size(TEXT_SIZE.compact).child(
      div65().font_semibold().text_color(t.cyanMuted).truncate().child(`${ex.fromLabel} -> ${ex.toLabel}`)
    ).child(
      div65().text_color(t.textDim).child(formatAgeAgo(ex.atMs, nowMs) ?? "Unknown")
    )
  ).child(div65().text_size(TEXT_SIZE.body).text_color(t.textMuted).truncate().child(ex.summary));
}

// src/mods/simian-space/views/demo/parts/workstation-list.ts
import { v_flex as v_flex45 } from "gpui-base";
import { div as div66 } from "gpui-kit";
var MAX_DOCK_WORKSTATIONS = 6;
function renderWorkstationColumn(props2) {
  const { t, workstations, expanded, selection, onSelectWorkstation, onToggleExpand } = props2;
  const visible = expanded ? workstations : workstations.slice(0, MAX_DOCK_WORKSTATIONS);
  return renderDockColumn(t, {
    title: "Workstations",
    totalCount: workstations.length,
    visibleLimit: MAX_DOCK_WORKSTATIONS,
    expanded,
    emptyText: "No checkout data reported",
    toggleId: "dock-ws-toggle",
    items: visible.map(
      (ws) => renderWorkstationCard(
        t,
        ws,
        selection.kind === "workstation" && selection.workstationId === ws.id,
        onSelectWorkstation
      )
    ),
    onToggleExpand
  });
}
function renderWorkstationCard(t, ws, selected, onSelectWorkstation) {
  return v_flex45().id(`dock-ws-${ws.id}`).p(SPACE.s8).gap(SPACE.s3).bg(t.panelBg).border(RULE.hairline).border_color(selected ? t.cyan : t.hairline).cursor_pointer().tooltip(ws.path).hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg)).on_click((_e, cx) => {
    cx.stop_propagation();
    onSelectWorkstation(ws.id, cx);
  }).child(
    tailLine(t, ws.repository, {
      id: `dock-ws-repo-${ws.id}`,
      tooltip: ws.repository,
      size: TEXT_SIZE.compact,
      color: t.text
    }).font_semibold()
  ).when(
    ws.branch !== null && ws.branch.length > 0,
    (el) => el.child(
      div66().id(`dock-ws-branch-${ws.id}`).min_w(SPACE.s0).text_size(TEXT_SIZE.caption).text_color(t.cyanMuted).truncate().child(ws.branch ?? "")
    )
  ).child(tailLine(t, ws.path, { size: TEXT_SIZE.compact, color: t.textDim })).when(
    ws.changedFiles !== null,
    (el) => el.child(
      div66().text_size(TEXT_SIZE.caption).text_color(t.textDim).child(`${ws.changedFiles} changed`)
    )
  );
}

// src/mods/simian-space/views/demo/dock.ts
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
  return demoDockLayout({
    exchangesZone: renderExchangeColumn({
      t,
      exchanges: sysExchanges,
      expanded: expandedLists.has("dock-exchanges"),
      selection,
      nowMs,
      onSelectExchange: (exchangeId, cx) => handlers.onSelectExchange(exchangeId, cx),
      onToggleExpand: (cx) => handlers.onToggleExpandedList("dock-exchanges", cx)
    }),
    assignmentsZone: renderAssignmentColumn({
      t,
      assignedPeers,
      expanded: expandedLists.has("dock-assignments"),
      onJumpToIssue: (factoryId, cardKey, cx) => handlers.onJumpToIssue(factoryId, cardKey, cx),
      onToggleExpand: (cx) => handlers.onToggleExpandedList("dock-assignments", cx)
    }),
    workstationsZone: renderWorkstationColumn({
      t,
      workstations: sysWorkstations,
      expanded: expandedLists.has("dock-workstations"),
      selection,
      onSelectWorkstation: (workstationId, cx) => handlers.onSelectWorkstation(workstationId, cx),
      onToggleExpand: (cx) => handlers.onToggleExpandedList("dock-workstations", cx)
    })
  });
}
function renderShuttleLink(props2) {
  if (props2.variant === "strip") {
    return renderStripShuttleLink(props2);
  }
  return renderInlineShuttleLink(props2);
}
function renderStripShuttleLink(props2) {
  const { t, exchange: ex, selected, emphasized, nowMs, handlers } = props2;
  return h_flex54().id(`shuttle-${ex.id}`).px(SPACE.s8).py(SPACE.s3).items_center().gap(SPACE.s6).bg(selected || emphasized ? t.cyanFill : t.panelBg).border(RULE.hairline).border_color(selected || emphasized ? t.cyan : t.hairline).cursor_pointer().tooltip(`${ex.fromLabel} -> ${ex.toLabel}: ${ex.summary}`).hover((s) => s.border_color(t.cyan)).on_click((_e, cx) => {
    cx.stop_propagation();
    handlers.onSelectExchange(ex.id, cx);
  }).child(
    div67().text_size(TEXT_SIZE.caption).text_color(t.cyanMuted).child(`${ex.fromLabel} -> ${ex.toLabel}`)
  ).child(
    div67().text_size(TEXT_SIZE.tag).text_color(t.textDim).child(formatAgeLabel(ex.atMs, nowMs))
  );
}
function renderInlineShuttleLink(props2) {
  const { t, exchange: ex, selected, emphasized, nowMs, handlers } = props2;
  const reverse = props2.direction === "reverse";
  return v_flex46().id(`shuttle-${ex.id}`).px(SPACE.s6).py(SPACE.s4).items_center().gap(SPACE.s2).bg(selected || emphasized ? t.cyanFill : t.panelBg).border(RULE.hairline).border_color(selected || emphasized ? t.cyan : t.hairline).cursor_pointer().tooltip(`${ex.fromLabel} -> ${ex.toLabel}: ${ex.summary}`).hover((s) => s.border_color(t.cyan)).on_click((_e, cx) => {
    cx.stop_propagation();
    handlers.onSelectExchange(ex.id, cx);
  }).child(
    div67().text_size(TEXT_SIZE.lead).text_color(t.cyanMuted).child(reverse ? "◁ · ·" : "· · ▷")
  ).child(
    div67().text_size(TEXT_SIZE.mini).text_color(t.textDim).child(formatAgeLabel(ex.atMs, nowMs))
  );
}

// src/mods/simian-space/views/universe/parts/directories-panel.ts
import { h_flex as h_flex55, v_flex as v_flex47 } from "gpui-base";
import { div as div68 } from "gpui-kit";
var DIRECTORY_TILE_W_PX = 244;
function renderDirectories(t, peers, handlers) {
  const located = peers.filter((p) => p.cwd || p.branch);
  return v_flex47().w_full().gap(SPACE.s7).child(sectionEyebrow(t, "Working directories", String(located.length))).when(
    !located.length,
    (el) => el.child(
      div68().text_size(TEXT_SIZE.body).text_color(t.textDim).child("No directory reported")
    )
  ).child(
    h_flex55().w_full().flex_wrap().gap(SPACE.s8).children(
      located.map((p) => {
        const trimmedPath = p.cwd?.trim() ?? "";
        return v_flex47().id(`directory-${p.id}`).min_w(SPACE.s0).w(DIRECTORY_TILE_W_PX).flex_grow(1).gap(SPACE.s4).px(SPACE.s10).py(SPACE.s8).bg(t.panelBg).border(RULE.hairline).border_color(t.hairline).cursor_pointer().hover((st) => st.bg(t.hoverBg).border_color(t.cyan)).tooltip([p.cwd ?? "", p.branch].filter(Boolean).join(" · ")).on_click((_e, cx) => handlers.onSelectPlanet(p.id, cx)).child(
          div68().text_size(TEXT_SIZE.body).text_color(t.cyanMuted).truncate().child([p.address, p.branch].filter(Boolean).join(" · "))
        ).child(
          trimmedPath.length > 0 ? tailLine(t, trimmedPath, { size: TEXT_SIZE.lead, color: t.text }) : div68().text_size(TEXT_SIZE.lead).text_color(t.text).truncate().child("Directory unavailable")
        );
      })
    )
  );
}

// src/mods/simian-space/views/universe/parts/peer-card.ts
import { h_flex as h_flex56, v_flex as v_flex48 } from "gpui-base";
import { div as div69 } from "gpui-kit";
var PLATE_HEADER_COMPACT_H = 42;
var PLATE_HEADER_WIDE_H = 44;
var TASK_PREVIEW_H_PX = 44;
var SCAN_EMPHASIS_OPACITY = {
  normal: OPACITY.full,
  unknown: OPACITY.emphasisUnknown,
  low: OPACITY.emphasisLow,
  quiet: OPACITY.emphasisQuiet
};
function renderPeerColumn(t, planet, opts) {
  const opacity = SCAN_EMPHASIS_OPACITY[scanEmphasis(opts.scan, planet, opts.hasWaiting)];
  const borderColor = opts.selected ? t.cyan : opts.hasWaiting ? t.blocked : planet.status === "error" ? t.error : t.transparent;
  const cardText = planetCardPresentation(planet);
  const blockedSuffix = planet.status === "blocked" && planet.sinceMs !== null ? opts.compactCard ? formatShortAge(planet.sinceMs, opts.nowMs, planet.sinceSource) ?? formatAgeLabel(planet.sinceMs, opts.nowMs, planet.sinceSource) : formatAgeLabel(planet.sinceMs, opts.nowMs, planet.sinceSource) : null;
  return v_flex48().id(`peer-col-${planet.id}`).w(opts.cardWidth).bg(opts.selected ? t.scrimPlanetSelected : t.scrimSoft).border(RULE.hairline).border_color(borderColor).p(opts.compactCard ? SPACE.s10 : SPACE.s12).gap(opts.compactCard ? SPACE.s7 : SPACE.s10).items_center().cursor_pointer().opacity(opacity).hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg)).on_click((e, cx) => {
    opts.handlers.onClickPlanet(planet.id, e.click_count, cx);
  }).child(renderPeerHeading(t, planet, cardText.heading, cardText.subtitle, opts.compactCard)).child(renderPeerMetricsPlate(t, planet, cardText.modelLine, opts)).child(
    planetVisual(t, planet, {
      scale: "card",
      frameSize: opts.frameSize,
      selected: opts.selected,
      reducedMotion: opts.reducedMotion,
      moons: opts.moons,
      blockedMoons: opts.blockedMoons,
      blockedMoonsLastKnown: opts.blockedMoonsLastKnown,
      isMoonWaiting: opts.isMoonWaiting,
      moonWaitingCount: opts.moonWaitingCount,
      totalMoons: opts.totalMoons,
      directMoons: opts.directMoons,
      selectedMoonId: opts.selectedMoonId,
      onSelectMoon: (moonId, cx) => opts.handlers.onSelectPlanet(moonId, cx)
    })
  ).child(renderPeerTaskPreview(t, planet)).child(renderPeerFooter(t, planet, blockedSuffix, opts.hostUnavailable, opts.handlers));
}
function renderPeerHeading(t, planet, heading, subtitle, compactCard) {
  return v_flex48().w_full().items_center().gap(SPACE.s2).child(
    h_flex56().max_w_full().items_center().gap(SPACE.s5).child(
      div69().min_w(SPACE.s0).text_size(compactCard ? TEXT_SIZE.titleSm : TEXT_SIZE.titleLg).text_color(t.text).truncate().tooltip(heading).child(heading)
    ).when(
      planet.pinned === true,
      (el) => el.child(div69().flex_none().text_size(TEXT_SIZE.caption).text_color(t.cyan).child("★"))
    )
  ).child(
    div69().max_w_full().text_size(TEXT_SIZE.compact).text_color(t.textDim).truncate().child(subtitle)
  );
}
function renderPeerMetricsPlate(t, planet, modelLine, opts) {
  const topPlateLine = opts.scan === "ownership" ? planet.account ?? "account unknown" : modelLine;
  const ageRow = h_flex56().w_full().justify_between().text_size(TEXT_SIZE.caption).child(
    div69().text_color(opts.scan === "consumption" ? t.cyan : t.textDim).truncate().child(
      planet.rateLabel ?? (planet.sinceSource === "terminal" ? "Terminal status" : "In this state")
    )
  ).child(
    div69().text_color(t.textDim).child(formatAgeLabel(planet.sinceMs, opts.nowMs, planet.sinceSource))
  );
  const modelRow = topPlateLine !== null ? div69().id(`planet-model-${planet.id}`).text_size(opts.compactCard ? TEXT_SIZE.body : TEXT_SIZE.lead).text_color(opts.scan === "ownership" ? t.cyanMuted : t.textMuted).truncate().child(topPlateLine) : null;
  const headerBlock = opts.reserveModelSlot ? v_flex48().id(`planet-plate-header-${planet.id}`).w_full().h(opts.compactCard ? PLATE_HEADER_COMPACT_H : PLATE_HEADER_WIDE_H).justify_center().gap(SPACE.s5).when(modelRow !== null, (el) => modelRow !== null ? el.child(modelRow) : el).child(ageRow) : ageRow;
  return v_flex48().w_full().gap(SPACE.s5).px(SPACE.s10).py(SPACE.s6).bg(t.scrimPlate).child(headerBlock).when(
    planet.contextCapacity !== null || opts.scan === "context",
    (el) => el.child(contextMeter(t, planet.contextUsed, planet.contextCapacity, true))
  );
}
function renderPeerTaskPreview(t, planet) {
  const taskPreview = formatPlanetCardTask(planet);
  return div69().id(`planet-task-${planet.id}`).w_full().h(TASK_PREVIEW_H_PX).overflow_hidden().text_size(TEXT_SIZE.lead).text_color(taskPreview.quiet ? t.textDim : t.text).child(taskPreview.text);
}
function renderPeerFooter(t, planet, blockedSuffix, hostUnavailable, handlers) {
  return h_flex56().w_full().items_center().justify_between().gap(SPACE.s4).child(
    statusBadge(t, planet.status, {
      compact: true,
      lastKnown: hostUnavailable,
      ...blockedSuffix !== null ? { suffix: blockedSuffix } : {}
    })
  ).child(
    div69().id(`zoom-planet-${planet.id}`).px(SPACE.s6).py(SPACE.s2).border(RULE.hairline).border_color(t.borderStrong).text_size(TEXT_SIZE.caption).text_color(t.cyanMuted).hover((s) => s.border_color(t.cyan).bg(t.cyanFill)).on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onZoomPlanet(planet.id, cx);
    }).child("Zoom")
  );
}

// src/mods/simian-space/views/universe/parts/system-cue.ts
import { h_flex as h_flex57, v_flex as v_flex49 } from "gpui-base";
import { div as div70 } from "gpui-kit";
var BELOW_FOLD_JUMP_CAP = 3;
function renderBelowFoldCue(opts) {
  const { t, totalPeers, columnsPerRow, wrappedPeers, selection, index, handlers } = opts;
  return h_flex57().id("system-below-fold-cue").w_full().flex_none().flex_wrap().items_center().justify_between().gap(SPACE.s8).px(SPACE.s10).py(SPACE.s6).bg(t.panelDenseBg).border(RULE.hairline).border_color(t.hairline).child(
    div70().text_size(TEXT_SIZE.body).text_color(t.textMuted).child(
      `${formatCountNoun(totalPeers, "planet", "planets")} · ${columnsPerRow} in first row · ↓ ${wrappedPeers.length} more below (scroll)`
    )
  ).child(
    h_flex57().flex_wrap().items_center().gap(SPACE.s6).children(
      wrappedPeers.slice(0, BELOW_FOLD_JUMP_CAP).map((peer) => {
        const isSel = selection.kind === "body" && selection.bodyId === peer.id;
        return div70().id(`system-below-jump-${peer.id}`).px(SPACE.s7).py(SPACE.s2).bg(isSel ? t.cyanFill : t.cardBg).border(RULE.hairline).border_color(
          isSel ? t.cyan : hasWaitingInSubtree(peer, index) ? t.blocked : t.hairline
        ).text_size(TEXT_SIZE.caption).text_color(isSel ? t.cyan : t.link).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.hoverBg)).on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onSelectPlanet(peer.id, cx);
        }).child(peer.label);
      })
    ).when(
      wrappedPeers.length > BELOW_FOLD_JUMP_CAP,
      (more) => more.child(
        div70().text_size(TEXT_SIZE.caption).text_color(t.textDim).child(`+${wrappedPeers.length - BELOW_FOLD_JUMP_CAP}`)
      )
    )
  );
}
function renderPeerExpansionCards(opts) {
  const { t, hiddenPeers, showAllPeers, totalPeers, maxVisiblePeers, cardWidth, handlers } = opts;
  if (hiddenPeers > 0) {
    return [
      v_flex49().id("system-peers-more").w(cardWidth).py(SPACE.s28).px(SPACE.s16).gap(SPACE.s6).items_center().justify_center().bg(t.panelBg).border(RULE.hairline).border_color(t.hairline).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.hoverBg)).on_click((_e, cx) => handlers.onToggleExpandedList("system-peers", cx)).child(
        div70().text_size(TEXT_SIZE.displayLg).font_semibold().text_color(t.link).child(`+${hiddenPeers}`)
      ).child(
        div70().text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).child(`Show all ${totalPeers} agents`)
      )
    ];
  }
  if (showAllPeers && totalPeers > maxVisiblePeers) {
    return [
      v_flex49().id("system-peers-fewer").px(SPACE.s14).py(SPACE.s10).items_center().justify_center().bg(t.panelBg).border(RULE.hairline).border_color(t.hairline).cursor_pointer().hover((s) => s.border_color(t.cyan).bg(t.hoverBg)).on_click((_e, cx) => handlers.onToggleExpandedList("system-peers", cx)).child(
        div70().text_size(TEXT_SIZE.body).text_color(t.textMuted).child(`Show top ${maxVisiblePeers}`)
      )
    ];
  }
  return [];
}
function renderShuttleStrip(opts) {
  const { t, exchanges, selection, scan, nowMs, handlers } = opts;
  return h_flex57().id("system-shuttle-strip").w_full().flex_none().flex_wrap().items_center().justify_center().gap(SPACE.s8).children(
    exchanges.map(
      (ex) => renderShuttleLink({
        t,
        exchange: ex,
        selected: selection.kind === "exchange" && selection.exchangeId === ex.id,
        emphasized: scan === "communication",
        nowMs,
        handlers,
        variant: "strip"
      })
    )
  );
}

// src/mods/simian-space/views/universe/system.ts
var MAX_SYSTEM_PEERS = 12;
function renderSystemScale(props2) {
  const { t, snapshot, index, systemId, selection, scan, nowMs, handlers } = props2;
  const sys = systemId !== null ? index.systemById.get(systemId) : void 0;
  if (!sys) {
    return v_flex50().size_full().items_center().justify_center().child(
      div71().text_size(TEXT_SIZE.subhead).text_color(t.textMuted).child("Select a system to inspect its agents.")
    );
  }
  const peers = index.peersBySystem.get(sys.id) ?? [];
  const peerIds = new Set(peers.map((p) => p.id));
  const sysExchanges = snapshot.exchanges.filter((e) => e.systemId === sys.id);
  const sysWorkstations = snapshot.workstations.filter(
    (ws) => ws.bodyIds.some((bid) => peerIds.has(bid))
  );
  const assignedPeers = peers.filter((p) => p.cardNumber !== null && p.factoryId !== null);
  const selectedBodyId = selection.kind === "body" ? selection.bodyId : null;
  const showAllPeers = props2.expandedLists.has("system-peers");
  const { shown: visiblePeers, remainder: hiddenPeers } = showAllPeers ? { shown: peers, remainder: 0 } : sampleBodiesWithCap(peers, MAX_SYSTEM_PEERS, selectedBodyId, index);
  const shuttleByPeerIdx = indexAdjacentShuttles(visiblePeers, sysExchanges);
  const gridLayout = computeSystemPeerLayout({
    canvasWidth: props2.canvasWidth,
    canvasHeight: props2.canvasHeight,
    peerCount: visiblePeers.length,
    shuttleCount: shuttleByPeerIdx.size
  });
  const wrappedPeers = gridLayout.wrappedCount > 0 ? visiblePeers.slice(gridLayout.columnsPerRow) : [];
  const reserveModelSlot = shouldReservePlanetModelSlot(visiblePeers, scan);
  const peerItems = buildPeerGridItems(
    props2,
    visiblePeers,
    hiddenPeers,
    showAllPeers,
    peers.length,
    shuttleByPeerIdx,
    gridLayout,
    reserveModelSlot
  );
  return v_flex50().w_full().flex_1().min_h(SPACE.s0).overflow_y_scrollbar().px(gridLayout.padX).py(SPACE.s14).gap(SPACE.s14).when(
    wrappedPeers.length > 0,
    (el) => el.child(
      renderBelowFoldCue({
        t,
        totalPeers: peers.length,
        columnsPerRow: gridLayout.columnsPerRow,
        wrappedPeers,
        selection,
        index,
        handlers
      })
    )
  ).child(
    h_flex58().w_full().when(wrappedPeers.length === 0, (el) => el.items_center()).when(wrappedPeers.length > 0, (el) => el.items_start()).justify_center().flex_grow(1).flex_shrink(0).flex_wrap().gap(gridLayout.gap).children(peerItems)
  ).when(
    !gridLayout.inlineShuttles && shuttleByPeerIdx.size > 0,
    (el) => el.child(
      renderShuttleStrip({
        t,
        exchanges: [...shuttleByPeerIdx.values()],
        selection,
        scan,
        nowMs,
        handlers
      })
    )
  ).child(separator(t)).child(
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
function indexAdjacentShuttles(visiblePeers, sysExchanges) {
  const shuttleByPeerIdx = /* @__PURE__ */ new Map();
  for (let idx = 0; idx < visiblePeers.length - 1; idx += 1) {
    const peer = visiblePeers[idx];
    const nextPeer = visiblePeers[idx + 1];
    if (!(peer && nextPeer)) continue;
    const shuttleBetween = sysExchanges.find(
      (ex) => ex.fromId === peer.id && ex.toId === nextPeer.id || ex.fromId === nextPeer.id && ex.toId === peer.id
    );
    if (shuttleBetween !== void 0) {
      shuttleByPeerIdx.set(idx, shuttleBetween);
    }
  }
  return shuttleByPeerIdx;
}
function buildPeerGridItems(props2, visiblePeers, hiddenPeers, showAllPeers, totalPeers, shuttleByPeerIdx, gridLayout, reserveModelSlot) {
  const { t, index, selection, scan, reducedMotion, nowMs, handlers } = props2;
  if (visiblePeers.length === 0) {
    return [
      div71().p(SPACE.s20).bg(t.panelBg).border(RULE.hairline).border_color(t.hairline).text_size(TEXT_SIZE.lead).text_color(t.textMuted).child("No active agents in this system.")
    ];
  }
  const cards = visiblePeers.map((peer, idx) => {
    const moons = index.moonsByParent.get(peer.id) ?? [];
    const helperSubtree = summarizeHelpersBelow(peer.id, index);
    const hasWaiting = hasWaitingInSubtree(peer, index);
    const selected = selection.kind === "body" && selection.bodyId === peer.id;
    const selectedMoonId = selection.kind === "body" ? selection.bodyId : null;
    const shuttleBetween = shuttleByPeerIdx.get(idx);
    const card = renderPeerColumn(t, peer, {
      frameSize: gridLayout.frameSize,
      cardWidth: gridLayout.cardWidth,
      compactCard: gridLayout.compactCard,
      reserveModelSlot,
      selected,
      selectedMoonId,
      scan,
      reducedMotion,
      moons,
      totalMoons: helperSubtree.total,
      directMoons: helperSubtree.direct,
      blockedMoons: helperSubtree.blocked,
      blockedMoonsLastKnown: areAllHostsUnavailable(helperSubtree.blocked, index),
      hasWaiting,
      hostUnavailable: isHostUnavailable(peer, index),
      isMoonWaiting: (moon) => hasWaitingInSubtree(moon, index),
      moonWaitingCount: (moon) => summarizeHelpersBelow(moon.id, index).blocked.length,
      nowMs,
      handlers
    });
    if (gridLayout.inlineShuttles && shuttleBetween) {
      return h_flex58().items_center().gap(SPACE.s10).child(card).child(
        renderShuttleLink({
          t,
          exchange: shuttleBetween,
          direction: shuttleBetween.toId === peer.id ? "reverse" : "forward",
          selected: selection.kind === "exchange" && selection.exchangeId === shuttleBetween.id,
          emphasized: scan === "communication",
          nowMs,
          handlers,
          variant: "inline"
        })
      );
    }
    return card;
  });
  return [
    ...cards,
    ...renderPeerExpansionCards({
      t,
      hiddenPeers,
      showAllPeers,
      totalPeers,
      maxVisiblePeers: MAX_SYSTEM_PEERS,
      cardWidth: gridLayout.cardWidth,
      handlers
    })
  ];
}

// src/mods/simian-space/views/universe/index.ts
function renderUniverseCanvas(props2) {
  switch (props2.scale) {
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

// src/mods/simian-space/main.ts
var DOUBLE_CLICK_MS = 350;
var FOCUS_WATCH_INTERVAL_MS = 100;
var KEYS_BOUND_SESSION_KEY = "simian-space:keys-bound:v1";
var KEYS_BOUND_SESSION_VALUE = "bound";
var moduleKeysBound = false;
function hostWindowBridge() {
  return globalThis.window;
}
function ensureScopedKeyBindings(cx) {
  if (moduleKeysBound) return;
  const win = hostWindowBridge();
  try {
    if (win?.sessionStorage?.getItem?.(KEYS_BOUND_SESSION_KEY) === KEYS_BOUND_SESSION_VALUE) {
      moduleKeysBound = true;
      return;
    }
  } catch {
  }
  cx.bind_keys(SCOPED_KEY_BINDINGS.map((binding) => ({ ...binding })));
  moduleKeysBound = true;
  try {
    win?.sessionStorage?.setItem?.(KEYS_BOUND_SESSION_KEY, KEYS_BOUND_SESSION_VALUE);
  } catch {
  }
}
function loaderHost(cx) {
  return {
    spawn: (run2) => cx.spawn((asyncCx) => run2(loaderHost(asyncCx))),
    notify: () => cx.notify()
  };
}
var SimianSpace = class extends View {
  modProps = {
    demo: false,
    overlay: null,
    initialTab: null,
    initialScale: null
  };
  nav = createInitialNavState(this.modProps);
  focus = createInitialFocusState({ isOverlay: false, initialTab: "universe" });
  focusHandle = null;
  modalFocusHandle = null;
  focusedInput = null;
  lastRootFocused = false;
  pointerFocused = false;
  heldActivationKeys = /* @__PURE__ */ new Set();
  laneSearchInput = null;
  boardUrlInput = null;
  inspectorScrollHandle = null;
  factoryScrollHandle = null;
  agentsScrollHandle = null;
  laneScrollHandle = null;
  clockTask = null;
  focusWatchTask = null;
  syncingFilterInput = false;
  syncingBoardUrlInput = false;
  actionNotice = null;
  factoryLoader = new FactoryLoader({
    fetchPages: (target, options) => fetchBoardPages(target, options),
    loadConfig: () => loadBoardConfig(),
    loadConfigDetailed: () => loadBoardConfigDetailed(),
    saveConfig: (config) => saveBoardConfig(config),
    loadCache: (url, machine) => loadCachedFactory(url, machine),
    saveCache: (entry) => saveCachedFactory(entry),
    formatCacheNotice,
    formatConfigSaveNotice,
    formatUnreadableConfigNotice,
    buildSnapshot: (pages, fetchedAtMs) => buildFactorySnapshot(pages, BURNDOWN_BLUEPRINT, fetchedAtMs),
    now: () => Date.now(),
    isChecking: () => isChecking(),
    isVisible: () => isWindowVisible(),
    isDemoMode: () => this.nav.demoMode,
    onSyncUrlDraft: (url) => this.syncBoardUrlInput(url),
    onSnapshotFetchedAt: (fetchedAtMs) => {
      this.nowMs = fetchedAtMs;
    }
  });
  viewportWidth = 1600;
  viewportHeight = 960;
  measuredViewport = null;
  nowMs = Date.now();
  cachedLiveInput = null;
  cachedLiveFactory = null;
  cachedLiveSnapshot = null;
  cachedLiveIndex = null;
  cachedDemoSnapshot = null;
  cachedDemoIndex = null;
  cachedFamily = null;
  lastEntityClick = null;
  lastPointerDown = null;
  suppressNextClick = false;
  guardClick(fn) {
    return (...args) => {
      if (this.suppressNextClick) return;
      fn(...args);
    };
  }
  zoomCapturedEntity(kind, targetId, cx) {
    if (kind === "machine") {
      const { index } = this.currentData();
      const machine = index.machineById.get(targetId);
      if (machine?.connection === "connected") {
        this.dispatch({ type: "zoom-machine", machineId: targetId }, cx);
      } else {
        this.dispatch({ type: "select-machine", machineId: targetId }, cx);
      }
      return;
    }
    if (kind === "system") {
      this.dispatch({ type: "zoom-system", systemId: targetId }, cx);
      return;
    }
    this.dispatch({ type: "zoom-body", bodyId: targetId }, cx);
  }
  handleRootMouseDown(event, cx) {
    const pos = { x: event.position.x, y: event.position.y };
    this.lastPointerDown = pos;
    this.suppressNextClick = false;
    this.pointerFocused = true;
    this.heldActivationKeys.clear();
    const hidMark = this.focus.visible;
    if (hidMark) {
      this.focus = { ...this.focus, visible: false, hintDismissedFor: null };
    }
    const matched = matchSamePositionDoubleClick(
      this.lastEntityClick,
      pos,
      Date.now(),
      DOUBLE_CLICK_MS,
      SAME_POSITION_CLICK_RADIUS_PX
    );
    if (matched !== null) {
      this.lastEntityClick = null;
      this.suppressNextClick = true;
      cx.stop_propagation();
      this.zoomCapturedEntity(matched.kind, matched.targetId, cx);
      return;
    }
    if (hidMark) {
      cx.notify();
    }
  }
  handleEntityClick(kind, clickedId, clickCount, cx) {
    if (this.suppressNextClick) return;
    const outcome = resolveRepeatClick(
      this.lastEntityClick,
      kind,
      clickedId,
      clickCount,
      Date.now(),
      DOUBLE_CLICK_MS,
      this.lastPointerDown
    );
    this.lastEntityClick = outcome.nextState;
    if (outcome.shouldZoom) {
      this.zoomCapturedEntity(kind, outcome.targetId, cx);
      return;
    }
    if (kind === "machine") {
      this.dispatch({ type: "select-machine", machineId: outcome.targetId }, cx);
      return;
    }
    if (kind === "system") {
      this.dispatch({ type: "select-system", systemId: outcome.targetId }, cx);
      return;
    }
    this.dispatch({ type: "select-body", bodyId: outcome.targetId }, cx);
  }
  handlers = createSurfaceHandlers({
    guardClick: (fn) => this.guardClick(fn),
    dispatch: (action, cx) => this.dispatch(action, cx),
    handleEntityClick: (kind, clickedId, clickCount, cx) => this.handleEntityClick(kind, clickedId, clickCount, cx),
    activateFocusTarget: (target, source, cx, pointerAdopt) => this.activateFocusTarget(target, source, cx, pointerAdopt),
    adoptPointerFocus: (stopId, memberId) => {
      const path = this.buildCurrentFocusPath();
      this.focus = reduceFocus(this.focus, { type: "pointer-adopt", stopId, memberId }, path).state;
    },
    currentData: () => this.currentData(),
    currentMode: () => this.currentMode(),
    isReplaying: () => this.isReplaying(),
    getNav: () => this.nav,
    getOverlayId: () => this.modProps.overlay,
    getMeasuredViewport: () => this.measuredViewport,
    getInspectorScrollHandle: () => this.inspectorScrollHandle,
    recordCommandResult: (actionLabel, result, cx) => this.recordCommandResult(actionLabel, result, cx),
    clearActionNotice: (cx) => {
      this.actionNotice = null;
      cx.notify();
    },
    getFactoryLoader: () => this.factoryLoader,
    loaderHost: (cx) => loaderHost(cx),
    saveBoardConfiguration: (cx) => this.saveBoardConfiguration(cx),
    cancelBoardConfiguration: (cx) => this.cancelBoardConfiguration(cx)
  });
  init(_props, cx) {
    this.modProps = readModProps();
    this.nav = createInitialNavState(this.modProps);
    this.focus = createInitialFocusState({
      isOverlay: this.modProps.overlay !== null,
      initialTab: cameraFields(this.nav.camera).tab
    });
    this.focusHandle = cx.focus_handle();
    this.modalFocusHandle = cx.focus_handle();
    this.heldActivationKeys.clear();
    this.pointerFocused = false;
    if (!isChecking()) {
      ensureScopedKeyBindings(cx);
      if (this.modProps.overlay !== null) {
        this.focusHandle.focus();
      }
    }
    this.lastRootFocused = this.ownsKeyboardFocus();
    this.inspectorScrollHandle = ScrollHandle.new();
    this.factoryScrollHandle = ScrollHandle.new();
    this.agentsScrollHandle = VirtualListScrollHandle.new();
    this.laneScrollHandle = VirtualListScrollHandle.new();
    this.laneSearchInput = InputState.new({ placeholder: "Filter cards by #, title, or wait..." });
    this.laneSearchInput.on("focus", () => {
      this.focusedInput = "lane-search";
      this.heldActivationKeys.clear();
    });
    this.laneSearchInput.on("blur", () => {
      if (this.focusedInput === "lane-search") this.focusedInput = null;
      this.heldActivationKeys.clear();
    });
    this.laneSearchInput.on("change", (_e, innerCx) => {
      if (this.syncingFilterInput) return;
      const value = this.laneSearchInput?.value() ?? "";
      this.dispatch({ type: "set-lane-filter", value }, innerCx);
    });
    this.boardUrlInput = InputState.new({
      placeholder: "https://github.com/orgs/<login>/projects/<n>"
    });
    this.boardUrlInput.on("focus", () => {
      this.focusedInput = "board-url";
      this.heldActivationKeys.clear();
    });
    this.boardUrlInput.on("blur", () => {
      if (this.focusedInput === "board-url") this.focusedInput = null;
      this.heldActivationKeys.clear();
    });
    this.boardUrlInput.on("change", (_e, innerCx) => {
      if (this.syncingBoardUrlInput) return;
      const value = this.boardUrlInput?.value() ?? "";
      if (this.factoryLoader.setUrlDraft(value)) {
        innerCx.notify();
      }
    });
    this.boardUrlInput.on("submit", (_e, innerCx) => {
      this.saveBoardConfiguration(innerCx);
    });
    if (!isChecking()) {
      this.factoryLoader.startInit(loaderHost(cx));
      this.clockTask = cx.timer.every(15e3, (tickCx) => {
        this.nowMs = Date.now();
        if (!isWindowVisible()) return;
        if (!this.factoryLoader.maybeAutoRefresh(loaderHost(tickCx), this.nowMs)) {
          tickCx.notify();
        }
      });
      this.focusWatchTask = cx.timer.every(FOCUS_WATCH_INTERVAL_MS, (tickCx) => {
        if (!isWindowVisible()) return;
        this.syncFocusOwnership(tickCx);
      });
    }
  }
  close(_cx) {
    if (this.clockTask !== null) {
      this.clockTask.cancel();
      this.clockTask = null;
    }
    if (this.focusWatchTask !== null) {
      this.focusWatchTask.cancel();
      this.focusWatchTask = null;
    }
    this.factoryLoader.close();
    this.heldActivationKeys.clear();
    this.lastRootFocused = false;
    this.pointerFocused = false;
    this.focusHandle?.release();
    this.focusHandle = null;
    this.modalFocusHandle?.release();
    this.modalFocusHandle = null;
    this.focusedInput = null;
    this.inspectorScrollHandle?.release();
    this.inspectorScrollHandle = null;
    this.factoryScrollHandle?.release();
    this.factoryScrollHandle = null;
    this.agentsScrollHandle?.release();
    this.agentsScrollHandle = null;
    this.laneScrollHandle?.release();
    this.laneScrollHandle = null;
    this.laneSearchInput = null;
    this.boardUrlInput = null;
  }
  syncBoardUrlInput(nextUrl) {
    if (this.boardUrlInput === null) return;
    if (this.boardUrlInput.value() === nextUrl) return;
    this.syncingBoardUrlInput = true;
    try {
      this.boardUrlInput.set_value(nextUrl);
    } finally {
      this.syncingBoardUrlInput = false;
    }
  }
  saveBoardConfiguration(cx) {
    if (!this.factoryLoader.saveConfig(loaderHost(cx))) return;
    this.boardUrlInput?.blur();
    this.focusHandle?.focus();
  }
  cancelBoardConfiguration(cx) {
    if (!this.factoryLoader.cancelConfig()) return;
    this.boardUrlInput?.blur();
    this.focusHandle?.focus();
    cx.notify();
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
    const liveFactory = this.factoryLoader.snapshot().activeFactory;
    if (this.cachedLiveInput !== null && this.cachedLiveSnapshot !== null && this.cachedLiveIndex !== null && this.cachedLiveFactory === liveFactory && sameLiveInput(this.cachedLiveInput, input)) {
      return { snapshot: this.cachedLiveSnapshot, index: this.cachedLiveIndex };
    }
    this.nowMs = Date.now();
    const baseLive = buildLiveSnapshot(input, this.nowMs);
    const nextLive = liveFactory !== null ? { ...baseLive, factories: [liveFactory] } : baseLive;
    const nextIndex = indexSnapshot(nextLive);
    this.cachedLiveInput = input;
    this.cachedLiveFactory = liveFactory;
    this.cachedLiveSnapshot = nextLive;
    this.cachedLiveIndex = nextIndex;
    return { snapshot: nextLive, index: nextIndex };
  }
  currentMode() {
    return this.nav.demoMode ? "demo" : "live";
  }
  recordCommandResult(actionLabel, result, cx) {
    const notice = formatCommandErrorNotice(actionLabel, result);
    if (notice !== null) {
      this.actionNotice = notice;
      cx.notify();
    } else if (this.actionNotice !== null) {
      this.actionNotice = null;
      cx.notify();
    }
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
  syncLaneScroll(prev, next, snapshot, index) {
    const prevKey = selectionSubjectKey(prev.selection);
    const nextKey = selectionSubjectKey(next.selection);
    const subjectChanged = prevKey !== nextKey;
    if (subjectChanged && next.selection.kind !== "none") {
      this.inspectorScrollHandle?.scroll_to_item(next.inspectorScrollIndex ?? 0);
    }
    const prevCam = cameraFields(prev.camera);
    const nextCam = cameraFields(next.camera);
    const prevFactoryId = activeFactory(snapshot, index, prevCam.factoryId)?.id ?? null;
    const nextFactoryId = activeFactory(snapshot, index, nextCam.factoryId)?.id ?? null;
    if (nextCam.tab === "factories" && (next.narrowFactoryBranch !== prev.narrowFactoryBranch || prevCam.tab === "factories" && nextFactoryId !== prevFactoryId)) {
      this.factoryScrollHandle?.scroll_to_item(0);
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
    this.actionNotice = null;
    if (action.type === "switch-tab" || action.type === "back" || action.type === "close-inspector" || action.type === "zoom-machine" || action.type === "zoom-system" || action.type === "zoom-body" || action.type === "toggle-demo") {
      this.lastEntityClick = null;
    }
    this.nav = next;
    if (next.laneFilter !== prev.laneFilter) {
      this.syncFilterInput(next.laneFilter);
    }
    this.syncLaneScroll(prev, next, snapshot, index);
    if (action.type === "toggle-demo" && !next.demoMode && this.factoryLoader.maybeAutoRefresh(loaderHost(cx), Date.now())) {
      return;
    }
    cx.notify();
  }
  activeFocusHandle() {
    return this.focusHandle;
  }
  isTextFieldFocused() {
    return this.focusedInput !== null || !this.activeFocusHandle()?.is_focused();
  }
  ownsKeyboardFocus() {
    return this.focusedInput !== null || this.focusHandle?.is_focused() === true || this.modalFocusHandle?.is_focused() === true;
  }
  /**
   * Detects focus gain and focus loss on the root handle since `gpui-kit`
   * declares no `on_focus`/`on_blur` listener on `FocusHandle` or `View`.
   * - On loss: clears held-key gate and hides focus mark and hint while retaining active IDs.
   * - On keyboard gain (not preceded by mouse-down): enters keyboard mode on the active tab or retained ID.
   */
  syncFocusOwnership(cx) {
    const rootFocused = this.ownsKeyboardFocus();
    if (rootFocused === this.lastRootFocused) return false;
    this.lastRootFocused = rootFocused;
    if (!rootFocused) {
      this.pointerFocused = false;
      this.heldActivationKeys.clear();
      if (this.focus.visible) {
        this.focus = { ...this.focus, visible: false, hintDismissedFor: null };
        cx.notify();
        return true;
      }
      return false;
    }
    if (this.pointerFocused) {
      this.pointerFocused = false;
      return false;
    }
    if (!this.focus.visible) {
      const path = this.buildCurrentFocusPath();
      const { state, effect } = reduceFocus(
        this.focus,
        { type: "enter-keyboard", defaultTab: cameraFields(this.nav.camera).tab },
        path
      );
      this.focus = state;
      this.applyFocusEffect(effect, cx);
      cx.notify();
      return true;
    }
    return false;
  }
  buildCurrentFocusPath() {
    const loader = this.factoryLoader.snapshot();
    const { snapshot, index } = this.currentData();
    const cam = cameraFields(this.nav.camera);
    const currentFactory = activeFactory(snapshot, index, cam.factoryId);
    const inspectorOpen = this.nav.selection.kind !== "none";
    const budget = computeCanvasBudget(this.viewportWidth, this.viewportHeight, inspectorOpen);
    return buildFocusPath({
      snapshot,
      index,
      tab: cam.tab,
      scale: cam.scale,
      scan: this.nav.scan,
      machineId: cam.machineId,
      systemId: cam.systemId,
      planetId: cam.planetId,
      factoryId: currentFactory?.id ?? null,
      canGoBack: canNavigateBack(this.nav),
      isOverlay: this.modProps.overlay !== null,
      narrowWindow: budget.narrowWindow,
      inspectorOpen,
      factoryBoardConfigured: this.nav.demoMode || loader.boardConfig !== null || currentFactory !== null,
      replayEventId: this.nav.replayEventId,
      actionNotice: this.actionNotice,
      modePresentation: shellModePresentation(snapshot.mode),
      railWidth: budget.railWidth,
      canvasWidth: budget.canvasWidth,
      canvasHeight: budget.canvasHeight
    });
  }
  applyFocusEffect(effect, cx) {
    if (effect.kind === "none") return;
    if (effect.kind === "reveal") {
      if (effect.stopId === "canvas:agents-roster") {
        this.agentsScrollHandle?.scroll_to_item(effect.scrollIndex);
      }
      return;
    }
    if (effect.kind === "leave-host") {
      this.heldActivationKeys.clear();
      this.pointerFocused = false;
      const win = hostWindowBridge();
      if (effect.direction === "next") {
        win?.focus_next?.();
      } else {
        win?.focus_prev?.();
      }
      return;
    }
    if (effect.kind === "activate") {
      this.activateFocusTarget(effect.target, "keyboard", cx);
    }
  }
  activateFocusTarget(target, source, cx, pointerAdopt) {
    if (source === "pointer" && pointerAdopt !== void 0) {
      const path = this.buildCurrentFocusPath();
      this.focus = reduceFocus(
        this.focus,
        { type: "pointer-adopt", stopId: pointerAdopt.stopId, memberId: pointerAdopt.memberId },
        path
      ).state;
    }
    if (target.kind === "close-overlay") {
      closeModOverlay(this.modProps.overlay);
      return;
    }
    if (target.kind === "notice-dismiss") {
      if (this.actionNotice !== null) {
        this.actionNotice = null;
        this.focus = reconcileFocus(this.focus, this.buildCurrentFocusPath());
        cx.notify();
      }
      return;
    }
    const navAction = focusTargetToNavAction(target);
    if (navAction !== null) {
      this.dispatch(navAction, cx);
      if (navAction.type === "switch-tab") {
        this.focus = reduceFocus(
          this.focus,
          { type: "sync-tab", tab: navAction.tab },
          this.buildCurrentFocusPath()
        ).state;
      }
    }
  }
  performFocusAction(action, path, cx) {
    const prevFocus = this.focus;
    const { state, effect } = reduceFocus(prevFocus, action, path);
    this.focus = state;
    if (effect.kind !== "none") {
      this.applyFocusEffect(effect, cx);
      cx.stop_propagation();
      if (effect.kind !== "activate" || state !== prevFocus) {
        cx.notify();
      }
      return;
    }
    if (action.type !== "activate" || state !== prevFocus) {
      cx.stop_propagation();
      cx.notify();
    }
  }
  performEscape(textFieldFocused, cx) {
    const path = textFieldFocused ? null : this.buildCurrentFocusPath();
    const loader = this.factoryLoader.snapshot();
    const step = resolveEscapeLadder({
      textFieldFocused,
      hasVisibleHint: path !== null && resolveVisibleFocusHint(this.focus, path) !== null,
      canCancelBoardConfig: loader.editingConfig && loader.boardConfig !== null,
      isOverlay: this.modProps.overlay !== null,
      nav: this.nav
    });
    switch (step.kind) {
      case "none":
        return;
      case "blur-input":
        this.laneSearchInput?.blur();
        this.boardUrlInput?.blur();
        this.focusedInput = null;
        this.activeFocusHandle()?.focus();
        cx.stop_propagation();
        cx.notify();
        return;
      case "dismiss-hint":
        if (path !== null) {
          this.focus = reduceFocus(this.focus, { type: "escape-hint" }, path).state;
        }
        cx.stop_propagation();
        cx.notify();
        return;
      case "cancel-board-config":
        if (this.factoryLoader.cancelConfig()) {
          this.focus = reconcileFocus(this.focus, this.buildCurrentFocusPath());
          cx.stop_propagation();
          cx.notify();
        }
        return;
      case "nav-escape":
        this.nav = step.nextState;
        this.focus = reconcileFocus(this.focus, this.buildCurrentFocusPath());
        cx.stop_propagation();
        cx.notify();
        return;
      case "close-overlay":
        cx.stop_propagation();
        closeModOverlay(this.modProps.overlay);
        return;
    }
  }
  handleTabAction(direction, cx) {
    if (!this.ownsKeyboardFocus()) return;
    this.lastRootFocused = true;
    this.pointerFocused = false;
    this.suppressNextClick = false;
    if (this.focusedInput !== null) {
      this.laneSearchInput?.blur();
      this.boardUrlInput?.blur();
      this.focusedInput = null;
      this.activeFocusHandle()?.focus();
    }
    const defaultTab = cameraFields(this.nav.camera).tab;
    this.performFocusAction(
      { type: direction === "next" ? "tab-next" : "tab-prev", defaultTab },
      this.buildCurrentFocusPath(),
      cx
    );
  }
  handleEscapeAction(cx) {
    if (!this.ownsKeyboardFocus()) return;
    this.suppressNextClick = false;
    this.performEscape(this.isTextFieldFocused(), cx);
  }
  handleKeyUp(event) {
    const token = activationKeyToken(event.key);
    if (token !== null) {
      this.heldActivationKeys.delete(token);
    }
  }
  handleKeyDown(event, cx) {
    this.suppressNextClick = false;
    const textFieldFocused = this.isTextFieldFocused();
    if (!textFieldFocused) {
      this.lastRootFocused = true;
      this.pointerFocused = false;
    }
    const intent = keyToIntent(event.key, event.is_held === true, {
      textFieldFocused,
      canGoBack: canNavigateBack(this.nav),
      activeTab: cameraFields(this.nav.camera).tab,
      heldActivationKeys: this.heldActivationKeys
    });
    switch (intent.kind) {
      case "none":
        return;
      case "consume":
        cx.stop_propagation();
        return;
      case "escape-ladder":
        this.performEscape(textFieldFocused, cx);
        return;
      case "focus-action":
        if (intent.activationKey !== void 0) {
          this.heldActivationKeys.add(intent.activationKey);
        }
        this.performFocusAction(intent.action, this.buildCurrentFocusPath(), cx);
        return;
      case "back":
        this.dispatch({ type: "back" }, cx);
        this.focus = reconcileFocus(this.focus, this.buildCurrentFocusPath());
        cx.stop_propagation();
        return;
      case "shortcut":
        this.activateFocusTarget(intent.target, "keyboard", cx);
        cx.stop_propagation();
        return;
    }
  }
  handleResize(rawW, rawH, cx) {
    if (!(Number.isFinite(rawW) && Number.isFinite(rawH)) || rawW <= 0 || rawH <= 0) return;
    const { width: nextW, height: nextH } = quantizeViewport(rawW, rawH);
    this.measuredViewport = { width: nextW, height: nextH };
    if (nextW !== this.viewportWidth || nextH !== this.viewportHeight) {
      this.viewportWidth = nextW;
      this.viewportHeight = nextH;
      cx.notify();
    }
  }
  resolveFamily(factory, familyKey) {
    if (familyKey === null) {
      this.cachedFamily = null;
      return null;
    }
    if (factory === null) return null;
    if (this.cachedFamily !== null && this.cachedFamily.factory === factory && this.cachedFamily.familyKey === familyKey) {
      return this.cachedFamily.summary;
    }
    const summary = computeFamily(factory, familyKey);
    this.cachedFamily = { factory, familyKey, summary };
    return summary;
  }
  syncFocusForRender(focusPath, defaultTab) {
    const rootFocused = this.ownsKeyboardFocus();
    if (rootFocused !== this.lastRootFocused) {
      this.lastRootFocused = rootFocused;
      if (!rootFocused) {
        this.pointerFocused = false;
        this.heldActivationKeys.clear();
        if (this.focus.visible) {
          this.focus = { ...this.focus, visible: false, hintDismissedFor: null };
        }
      } else if (this.pointerFocused) {
        this.pointerFocused = false;
      } else if (!this.focus.visible) {
        this.focus = reduceFocus(
          this.focus,
          { type: "enter-keyboard", defaultTab },
          focusPath
        ).state;
      }
    }
    this.focus = reconcileFocus(this.focus, focusPath);
  }
  renderCanvasZone(params) {
    const {
      t,
      snapshot,
      index,
      currentFactory,
      loader,
      expandedSet,
      modePresentation,
      eventsPresentation,
      focusedAgentId,
      canvasWidth,
      canvasHeight
    } = params;
    const cam = cameraFields(this.nav.camera);
    if (cam.tab === "universe") {
      return renderUniverseCanvas({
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
        handlers: this.handlers.universe
      });
    }
    if (cam.tab === "factories") {
      const collapsedPhases = collapsedPhasesFor(this.nav, currentFactory);
      const factoryLoadState = this.nav.demoMode ? currentFactory !== null ? {
        kind: "ready",
        current: {
          factory: currentFactory,
          fetchedAtMs: currentFactory.refreshedAtMs
        }
      } : { kind: "never-loaded" } : loader.loadState;
      const boardFactory = factoryLoadState.kind === "ready" || factoryLoadState.kind === "stale" ? factoryLoadState.current.factory : factoryLoadState.kind === "loading" ? factoryLoadState.previous?.factory ?? null : null;
      const boardFamily = this.resolveFamily(boardFactory, this.nav.familyKey);
      const boardConfigControls = !this.nav.demoMode && this.boardUrlInput !== null ? {
        configuredUrl: loader.boardConfig?.url ?? null,
        configuredMachine: loader.boardConfig?.machine ?? null,
        editing: loader.editingConfig,
        canCancel: loader.boardConfig !== null,
        urlDraft: loader.urlDraft,
        urlInput: this.boardUrlInput,
        machineDraft: loader.machineDraft,
        availableMachines: snapshot.machines.map((m) => m.machineKey).filter((k) => k !== null && k.length > 0),
        savingOrLoading: loader.savingOrLoading
      } : null;
      return renderFactoryCanvas({
        t,
        loadState: factoryLoadState,
        configNotice: this.nav.demoMode ? null : loader.configNotice,
        cacheNotice: this.nav.demoMode ? null : loader.cacheNotice,
        boardConfigControls,
        index,
        selection: this.nav.selection,
        collapsedPhases,
        focusedPhaseId: this.nav.focusedPhaseId,
        narrowBranch: this.nav.narrowFactoryBranch,
        family: boardFamily,
        canvasWidth,
        canvasHeight,
        scrollHandle: this.factoryScrollHandle,
        nowMs: this.nowMs,
        handlers: this.handlers.factory
      });
    }
    if (cam.tab === "agents") {
      return renderAgentsTab({
        t,
        index,
        selection: this.nav.selection,
        focusedBodyId: focusedAgentId,
        scrollHandle: this.agentsScrollHandle,
        nowMs: this.nowMs,
        handlers: this.handlers.secondary,
        canvasWidth,
        canvasHeight
      });
    }
    return renderEventsTab({
      t,
      index,
      selection: this.nav.selection,
      filterKind: this.nav.eventFilter,
      presentation: eventsPresentation,
      nowMs: this.nowMs,
      handlers: this.handlers.secondary,
      canvasWidth,
      canvasHeight
    });
  }
  renderInspectorZone(params) {
    if (this.laneSearchInput === null) return null;
    const { t, snapshot, index, expandedSet, eventsPresentation, canvasHeight } = params;
    const cam = cameraFields(this.nav.camera);
    const isReplay = this.isReplaying();
    const isZoomedPlanet = cam.scale === "planet" && this.nav.selection.kind === "body" && this.nav.selection.bodyId === cam.planetId;
    const inspectorFactory = this.nav.selection.kind === "station" || this.nav.selection.kind === "unclassified" ? index.factoryById.get(this.nav.selection.factoryId) ?? null : null;
    const inspectorFamily = this.resolveFamily(inspectorFactory, this.nav.familyKey);
    return renderInspector({
      t,
      snapshot,
      index,
      selection: this.nav.selection,
      bodyActionsFor: (body) => bodyActions(body, snapshot.mode, isReplay),
      attentionAssistFor: (bodyPresent) => attentionAssistAction(bodyPresent, snapshot.mode, isReplay),
      externalUrlActionFor: (url) => externalUrlAction(url, snapshot.mode, isReplay),
      eventsPresentation,
      isZoomed: isZoomedPlanet,
      nowMs: this.nowMs,
      canvasHeight,
      expandedLists: expandedSet,
      laneFilter: this.nav.laneFilter,
      laneSearchInput: this.laneSearchInput,
      stationExitStart: this.nav.stationExitStart,
      inspectorScrollHandle: this.inspectorScrollHandle,
      laneScrollHandle: this.laneScrollHandle,
      familyKey: this.nav.familyKey,
      family: inspectorFamily,
      handlers: this.handlers.inspector
    });
  }
  render() {
    const t = uiTokens();
    const loader = this.factoryLoader.snapshot();
    const { snapshot, index } = this.currentData();
    const cam = cameraFields(this.nav.camera);
    const currentFactory = activeFactory(snapshot, index, cam.factoryId);
    const expandedSet = new Set(this.nav.expandedLists);
    const modePresentation = shellModePresentation(snapshot.mode);
    const eventsPresentation = eventsModePresentation(snapshot.mode, {
      hasUnknownStatus: index.hasUnknownStatus
    });
    const inspectorOpen = this.nav.selection.kind !== "none";
    const budget = computeCanvasBudget(this.viewportWidth, this.viewportHeight, inspectorOpen);
    const { narrowWindow, canvasWidth, canvasHeight } = budget;
    const factoryBoardConfigured = this.nav.demoMode || loader.boardConfig !== null || currentFactory !== null;
    const focusPath = buildFocusPath({
      snapshot,
      index,
      tab: cam.tab,
      scale: cam.scale,
      scan: this.nav.scan,
      machineId: cam.machineId,
      systemId: cam.systemId,
      planetId: cam.planetId,
      factoryId: currentFactory?.id ?? null,
      canGoBack: canNavigateBack(this.nav),
      isOverlay: this.modProps.overlay !== null,
      narrowWindow,
      inspectorOpen,
      factoryBoardConfigured,
      replayEventId: this.nav.replayEventId,
      actionNotice: this.actionNotice,
      modePresentation,
      railWidth: budget.railWidth,
      canvasWidth,
      canvasHeight
    });
    this.syncFocusForRender(focusPath, cam.tab);
    const focusedMemberId = this.focus.visible ? this.focus.activeMemberId : null;
    const focusedAgentId = this.focus.visible && this.focus.activeStopId === "canvas:agents-roster" ? this.focus.activeMemberId : null;
    const focusHintText = resolveVisibleFocusHint(this.focus, focusPath);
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
      canGoBack: canNavigateBack(this.nav),
      isOverlay: this.modProps.overlay !== null,
      narrowWindow,
      inspectorOpen,
      factoryBoardConfigured,
      replayEventId: this.nav.replayEventId,
      reducedMotion: this.nav.reducedMotion,
      modePresentation,
      focusedMemberId,
      nowMs: this.nowMs,
      handlers: this.handlers.shell
    };
    const canvasZone = this.renderCanvasZone({
      t,
      snapshot,
      index,
      currentFactory,
      loader,
      expandedSet,
      modePresentation,
      eventsPresentation,
      focusedAgentId,
      canvasWidth,
      canvasHeight
    });
    const inspectorZone = this.renderInspectorZone({
      t,
      snapshot,
      index,
      expandedSet,
      eventsPresentation,
      canvasHeight
    });
    return renderWorkspaceShell({
      shellProps,
      viewportWidth: this.viewportWidth,
      viewportHeight: this.viewportHeight,
      canvasZone,
      inspectorZone,
      actionNotice: this.actionNotice,
      onDismissActionNotice: (cx) => {
        this.activateFocusTarget({ kind: "notice-dismiss" }, "pointer", cx, {
          stopId: "shell:notice",
          memberId: "action-notice-dismiss"
        });
      },
      focusHintText,
      onInspectorMouseDown: (e, cx) => this.handleRootMouseDown(e, cx)
    }).id("simian-space-root").key_context(FOCUS_KEY_CONTEXT).tab_index(0).when(
      this.focusHandle !== null,
      (el) => this.focusHandle ? el.track_focus(this.focusHandle) : el
    ).on_action(ACTION_FOCUS_NEXT, (_e, cx) => this.handleTabAction("next", cx)).on_action(ACTION_FOCUS_PREV, (_e, cx) => this.handleTabAction("prev", cx)).on_action(ACTION_ESCAPE, (_e, cx) => this.handleEscapeAction(cx)).on_mouse_down("left", (e, cx) => this.handleRootMouseDown(e, cx)).on_key_down((e, cx) => this.handleKeyDown(e, cx)).on_key_up((e) => this.handleKeyUp(e)).on_size_change((size, cx) => this.handleResize(size.width, size.height, cx));
  }
};
export {
  SimianSpace as default
};
