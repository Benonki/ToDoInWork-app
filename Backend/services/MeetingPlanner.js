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

function splitPlan(ranges, duration, busy, optionalIds) {
  const ranked = [...ranges].sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  let total = 0;
  let count = 0;
  while (count < ranked.length && (total < duration || count < 2) && (count + 1) * MIN_PART <= duration) {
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

function suggestPlans(busy, requiredIds, optionalIds, windows, duration, earliest) {
  const ranges = freeRanges(busy, requiredIds, windows, earliest);
  const plans = [];
  const seen = new Set();
  function add(parts) {
    if (!parts?.length) return;
    const key = parts.map(p => `${p.startTime}/${p.endTime}`).join('|');
    if (seen.has(key)) return;
    seen.add(key);
    const allOptional = parts.every(p => p.optionalIds.length === optionalIds.length);
    const optionalMinutes = parts.reduce((sum, p) => sum + p.duration * p.optionalIds.length, 0);
    plans.push({ id: key, parts, allOptional, optionalMinutes });
  }
  for (const range of ranges) {
    for (const start of startsFor(range, duration, busy, optionalIds)) add([part(busy, optionalIds, start, duration)]);
  }
  const groups = [[...requiredIds, ...optionalIds], requiredIds];
  if (optionalIds.length > 1) {
    for (const id of optionalIds) {
      groups.push([...requiredIds, id]);
      groups.push([...requiredIds, ...optionalIds.filter(other => other !== id)]);
    }
  }
  const used = new Set();
  for (const ids of groups) {
    const key = [...ids].sort().join('|');
    if (used.has(key)) continue;
    used.add(key);
    add(splitPlan(freeRanges(busy, ids, windows, earliest), duration, busy, optionalIds));
  }
  return plans.sort((a, b) => Number(b.allOptional) - Number(a.allOptional) || a.parts.length - b.parts.length || b.optionalMinutes - a.optionalMinutes || a.parts[0].startTime.localeCompare(b.parts[0].startTime));
}

module.exports = { suggestPlans };