const MINUTE = 60_000;
const MIN_PART = 15;
const STEP = 15;

function freeRanges(busy, ids, windows, earliest) {
  const blocked = ids.flatMap(id => (busy.get(id) || []).map(x => ({ start: Math.floor(+new Date(x.startTime) / MINUTE), end: Math.ceil(+new Date(x.endTime) / MINUTE) }))).sort((a, b) => a.start - b.start);
  const free = [];
  for (const window of windows) {
    let cursor = Math.ceil(Math.max(+window.from, earliest) / MINUTE);
    const end = Math.floor(+window.to / MINUTE);
    for (const item of blocked) {
      if (item.end <= cursor) continue;
      if (item.start >= end) break;
      if (item.start > cursor) free.push({ start: cursor, end: item.start });
      cursor = Math.max(cursor, item.end);
      if (cursor >= end) break;
    }
    if (cursor < end) free.push({ start: cursor, end });
  }
  return free.filter(r => r.end - r.start >= MIN_PART);
}

function availableOptional(busy, optionalIds, start, end) {
  return optionalIds.filter(id => !(busy.get(id) || []).some(x => +new Date(x.startTime) < end * MINUTE && +new Date(x.endTime) > start * MINUTE));
}

function startsFor(range, length, busy, optionalIds) {
  const last = range.end - length;
  if (last < range.start) return [];
  const starts = new Set([range.start, last]);
  for (let t = Math.ceil(range.start / STEP) * STEP; t <= last; t += STEP) starts.add(t);
  for (const id of optionalIds) {
    for (const item of busy.get(id) || []) {
      const a = Math.ceil(+new Date(item.endTime) / MINUTE);
      const b = Math.floor(+new Date(item.startTime) / MINUTE) - length;
      if (a >= range.start && a <= last) starts.add(a);
      if (b >= range.start && b <= last) starts.add(b);
    }
  }
  return [...starts].sort((a, b) => a - b);
}

function part(busy, optionalIds, start, length) {
  return { startTime: new Date(start * MINUTE).toISOString(), endTime: new Date((start + length) * MINUTE).toISOString(), duration: length, optionalIds: availableOptional(busy, optionalIds, start, start + length) };
}

function bestPart(range, length, busy, optionalIds) {
  let best = null;
  for (const start of startsFor(range, length, busy, optionalIds)) {
    const candidate = part(busy, optionalIds, start, length);
    if (!best || candidate.optionalIds.length > best.optionalIds.length) best = candidate;
    if (best.optionalIds.length === optionalIds.length) break;
  }
  return best;
}

function splitPlan(ranges, duration, busy, optionalIds, maxParts) {
  const ranked = [...ranges].sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  let total = 0;
  let count = 0;
  while (count < ranked.length && count < maxParts && (total < duration || count < 2) && (count + 1) * MIN_PART <= duration) {
    const range = ranked[count++];
    total += range.end - range.start;
  }
  if (total < duration || count < 2) return null;
  let remaining = duration;
  const parts = ranked.slice(0, count).map((range, i) => {
    const length = Math.min(range.end - range.start, remaining - (count - i - 1) * MIN_PART);
    remaining -= length;
    return bestPart(range, length, busy, optionalIds);
  });
  return parts.sort((a, b) => a.startTime.localeCompare(b.startTime));
}

function rankedRanges(ranges) {
  return [...ranges].sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
}

function subtractParts(ranges, parts) {
  let result = ranges;
  for (const p of parts) {
    const start = +new Date(p.startTime) / MINUTE;
    const end = +new Date(p.endTime) / MINUTE;
    result = result.flatMap(r => {
      if (end <= r.start || start >= r.end) return [r];
      return [{ start: r.start, end: start }, { start: end, end: r.end }].filter(x => x.end - x.start >= MIN_PART);
    });
  }
  return result;
}

function allocateParts(ranges, duration, busy, optionalIds) {
  if (!ranges.length || duration < ranges.length * MIN_PART || ranges.reduce((sum, r) => sum + r.end - r.start, 0) < duration) return null;
  let remaining = duration;
  return ranges.map((r, i) => {
    const length = Math.min(r.end - r.start, remaining - (ranges.length - i - 1) * MIN_PART);
    remaining -= length;
    return bestPart(r, length, busy, optionalIds);
  });
}

function mergeAdjacentParts(parts, windows) {
  const sorted = [...parts].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const merged = [];
  for (const current of sorted) {
    const previous = merged.at(-1);
    const sameParticipants = previous && previous.optionalIds.length === current.optionalIds.length && previous.optionalIds.every(id => current.optionalIds.includes(id));
    const sameWindow = previous && windows.some(window => +new Date(previous.startTime) >= +window.from && +new Date(current.endTime) <= +window.to);
    if (previous && previous.endTime === current.startTime && sameParticipants && sameWindow) {
      previous.endTime = current.endTime;
      previous.duration = (+new Date(previous.endTime) - +new Date(previous.startTime)) / MINUTE;
    } else {
      merged.push({ ...current });
    }
  }
  return merged;
}

function planData(parts, optionalIds, windows) {
  parts = mergeAdjacentParts(parts, windows);
  const id = parts.map(p => `${p.startTime}/${p.endTime}`).join('|');
  const missingOptional = optionalIds.filter(id => parts.some(p => !p.optionalIds.includes(id))).length;
  const optionalMinutes = parts.reduce((sum, p) => sum + p.duration * p.optionalIds.length, 0);
  return { id, parts, allOptional: missingOptional === 0, optionalMinutes, missingOptional };
}

function candidateRanges(ranges) {
  if (ranges.length <= 8) return ranges;
  return [...new Set([...rankedRanges(ranges).slice(0, 8), ...ranges.slice(0, 4), ...ranges.slice(-4)])];
}

function mixedPlans(ranges, groups, duration, busy, optionalIds, maxParts, windows) {
  if (!optionalIds.length || maxParts < 2) return [];
  const best = new Map();
  const keep = parts => {
    if (!parts?.length || parts.length > maxParts || parts.reduce((sum, p) => sum + p.duration, 0) !== duration) return;
    const plan = planData(parts, optionalIds, windows);
    const key = `${plan.missingOptional}/${plan.parts.length}`;
    const bucket = best.get(key) || [];
    if (bucket.some(p => p.id === plan.id)) return;
    bucket.push(plan);
    bucket.sort(comparePlans);
    best.set(key, bucket.slice(0, 4));
  };
  for (const groupRanges of groups) {
    const ranked = rankedRanges(groupRanges);
    for (const anchor of candidateRanges(groupRanges)) {
      const ordered = [anchor, ...ranked.filter(r => r !== anchor)];
      for (let count = 1; count < maxParts && count <= ordered.length && (count + 1) * MIN_PART <= duration; count++) {
        const seeds = ordered.slice(0, count);
        const capacity = seeds.reduce((sum, r) => sum + r.end - r.start, 0);
        const covered = Math.min(capacity, duration - MIN_PART);
        const seedParts = allocateParts(seeds, covered, busy, optionalIds);
        if (!seedParts) continue;
        const remaining = duration - covered;
        const residual = subtractParts(ranges, seedParts);
        const allowed = maxParts - seedParts.length;
        const fitting = residual.filter(r => r.end - r.start >= remaining);
        for (const r of candidateRanges(fitting)) {
          const starts = new Set([r.start, r.end - remaining]);
          const preferred = bestPart(r, remaining, busy, optionalIds);
          if (preferred) starts.add(+new Date(preferred.startTime) / MINUTE);
          for (const start of starts) keep([...seedParts, part(busy, optionalIds, start, remaining)]);
        }
        if (allowed > 1 && remaining >= 2 * MIN_PART) {
          const rest = splitPlan(residual, remaining, busy, optionalIds, allowed);
          if (rest) keep([...seedParts, ...rest]);
        }
      }
    }
  }
  return [...best.values()].flat().map(p => p.parts);
}

function suggestPlans(busy, requiredIds, optionalIds, windows, duration, earliest, maxParts = 4) {
  const ranges = freeRanges(busy, requiredIds, windows, earliest);
  const plans = [];
  const seen = new Set();
  function add(parts) {
    if (!parts?.length) return;
    const plan = planData(parts, optionalIds, windows);
    if (seen.has(plan.id)) return;
    seen.add(plan.id);
    plans.push(plan);
  }
  for (const range of ranges) {
    for (const start of startsFor(range, duration, busy, optionalIds)) add([part(busy, optionalIds, start, duration)]);
  }
  if (maxParts === 1) return plans.sort(comparePlans);
  const groups = [[...requiredIds, ...optionalIds], requiredIds];
  if (optionalIds.length > 1) {
    for (const id of optionalIds) {
      groups.push([...requiredIds, id]);
      groups.push([...requiredIds, ...optionalIds.filter(other => other !== id)]);
    }
  }
  const used = new Set();
  const optionalRanges = [];
  for (const ids of groups) {
    const key = [...ids].sort().join('|');
    if (used.has(key)) continue;
    used.add(key);
    const groupRanges = freeRanges(busy, ids, windows, earliest);
    add(splitPlan(groupRanges, duration, busy, optionalIds, maxParts));
    if (ids.length > requiredIds.length) optionalRanges.push(groupRanges);
  }
  for (const parts of mixedPlans(ranges, optionalRanges, duration, busy, optionalIds, maxParts, windows)) add(parts);
  return plans.sort(comparePlans);
}

function comparePlans(a, b) {
  return a.missingOptional - b.missingOptional || a.parts.length - b.parts.length || b.optionalMinutes - a.optionalMinutes || a.parts[0].startTime.localeCompare(b.parts[0].startTime);
}

module.exports = { suggestPlans };