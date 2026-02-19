/**
 * ENGRAM — Memory-as-a-Service
 * In-memory MVP: keyword-based recall, simple consolidation.
 */

import { randomUUID } from 'crypto';

// Map<address, Memory[]>
const memoryStore = new Map();

function getNamespace(address) {
  const key = address.toLowerCase();
  if (!memoryStore.has(key)) memoryStore.set(key, []);
  return memoryStore.get(key);
}

export function storeMemory(address, { text, salience, tags }) {
  if (!text) throw new Error('text is required');
  const ns = getNamespace(address);
  const memory = {
    id: randomUUID(),
    text,
    salience: Math.max(0, Math.min(1, parseFloat(salience) || 0.5)),
    tags: tags || [],
    timestamp: new Date().toISOString(),
    recall_count: 0,
  };
  ns.push(memory);
  return { memory_id: memory.id, stored_at: memory.timestamp, total_memories: ns.length };
}

export function recallMemories(address, { query, limit }) {
  const ns = getNamespace(address);
  if (!query) throw new Error('query is required');
  const maxResults = Math.min(parseInt(limit) || 10, 50);
  const keywords = query.toLowerCase().split(/\s+/).filter(w => w.length > 2);

  const scored = ns.map(m => {
    const text = m.text.toLowerCase();
    const tagStr = m.tags.join(' ').toLowerCase();
    let hits = 0;
    for (const kw of keywords) {
      if (text.includes(kw)) hits++;
      if (tagStr.includes(kw)) hits += 0.5;
    }
    const score = keywords.length > 0 ? (hits / keywords.length) * 0.7 + m.salience * 0.3 : m.salience;
    return { ...m, score: +score.toFixed(4) };
  })
    .filter(m => m.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults);

  // Bump recall counts
  for (const s of scored) {
    const orig = ns.find(m => m.id === s.id);
    if (orig) orig.recall_count++;
  }

  return {
    results: scored.map(({ recall_count, ...rest }) => rest),
    count: scored.length,
  };
}

export function consolidateMemories(address) {
  const ns = getNamespace(address);
  let consolidated = 0, pruned = 0, boosted = 0;
  const now = Date.now();
  const DAY = 86400000;

  // Prune: low salience + old + never recalled
  const before = ns.length;
  const toRemove = [];
  for (let i = 0; i < ns.length; i++) {
    const age = now - new Date(ns[i].timestamp).getTime();
    if (ns[i].salience < 0.2 && age > 7 * DAY && ns[i].recall_count === 0) {
      toRemove.push(i);
    }
  }
  for (let i = toRemove.length - 1; i >= 0; i--) ns.splice(toRemove[i], 1);
  pruned = toRemove.length;

  // Boost frequently recalled
  for (const m of ns) {
    if (m.recall_count >= 3 && m.salience < 0.9) {
      m.salience = Math.min(1, m.salience + 0.1);
      boosted++;
    }
  }

  // Simple dedup: merge memories with >60% word overlap
  const merged = new Set();
  for (let i = 0; i < ns.length; i++) {
    if (merged.has(i)) continue;
    const wordsA = new Set(ns[i].text.toLowerCase().split(/\s+/));
    for (let j = i + 1; j < ns.length; j++) {
      if (merged.has(j)) continue;
      const wordsB = new Set(ns[j].text.toLowerCase().split(/\s+/));
      const intersection = [...wordsA].filter(w => wordsB.has(w)).length;
      const union = new Set([...wordsA, ...wordsB]).size;
      if (union > 0 && intersection / union > 0.6) {
        // Keep the one with higher salience, merge tags
        ns[i].salience = Math.max(ns[i].salience, ns[j].salience);
        ns[i].tags = [...new Set([...ns[i].tags, ...ns[j].tags])];
        ns[i].recall_count += ns[j].recall_count;
        merged.add(j);
        consolidated++;
      }
    }
  }
  // Remove merged
  const mergedArr = [...merged].sort((a, b) => b - a);
  for (const idx of mergedArr) ns.splice(idx, 1);

  return { consolidated, pruned, boosted, total_remaining: ns.length };
}

export function memoryStatus(address) {
  const ns = getNamespace(address);
  if (ns.length === 0) return { address, total_memories: 0, oldest: null, newest: null, top_tags: [] };

  const sorted = [...ns].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  const tagCount = {};
  for (const m of ns) for (const t of m.tags) tagCount[t] = (tagCount[t] || 0) + 1;
  const top_tags = Object.entries(tagCount).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([tag, count]) => ({ tag, count }));

  return {
    address,
    total_memories: ns.length,
    oldest: sorted[0].timestamp,
    newest: sorted[sorted.length - 1].timestamp,
    top_tags,
  };
}

export function deleteMemory(address, id) {
  const ns = getNamespace(address);
  const idx = ns.findIndex(m => m.id === id);
  if (idx === -1) throw new Error('Memory not found');
  ns.splice(idx, 1);
  return { deleted: id, remaining: ns.length };
}

export { memoryStore };
