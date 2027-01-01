const MAX_BLOCKED_REQUESTS_PER_SESSION = 200;

function createStats() {
  return { count: 0, entries: new Map() };
}

function hostFrom(value) {
  try { return new URL(value).hostname.toLowerCase(); } catch (_) { return ''; }
}

function createBlockedRequestStore() {
  const sessions = new WeakMap();
  let revision = 0;

  function getStats(session) {
    let stats = sessions.get(session);
    if (!stats) {
      stats = createStats();
      sessions.set(session, stats);
    }
    return stats;
  }

  return {
    record(session, details) {
      const host = hostFrom(details.url);
      if (!host) return false;
      const sourceHost = hostFrom(details.initiatorOrigin || details.referrer);
      const resourceType = typeof details.resourceType === 'string' ? details.resourceType : 'other';
      const key = `${host}\u0000${sourceHost}\u0000${resourceType}`;
      const stats = getStats(session);
      const previous = stats.entries.get(key);
      stats.entries.delete(key);
      stats.entries.set(key, {
        host,
        sourceHost,
        resourceType,
        count: (previous?.count || 0) + 1,
        lastBlockedAt: Date.now(),
      });
      if (stats.entries.size > MAX_BLOCKED_REQUESTS_PER_SESSION) {
        stats.entries.delete(stats.entries.keys().next().value);
      }
      stats.count += 1;
      revision += 1;
      return true;
    },
    get(session) {
      const stats = getStats(session);
      return {
        count: stats.count,
        entries: [...stats.entries.values()].map((entry) => ({ ...entry })),
      };
    },
    clear(session) {
      sessions.set(session, createStats());
      revision += 1;
    },
    get revision() {
      return revision;
    },
  };
}

module.exports = { createBlockedRequestStore };
