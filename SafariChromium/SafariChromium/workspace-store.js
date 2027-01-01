const MAX_WORKSPACES = 50;
const MAX_WORKSPACE_TABS = 100;

function normalizeWorkspaceUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) return null;
    return url.href;
  } catch (_) {
    return null;
  }
}

function normalizeWorkspace(value) {
  if (!value || typeof value !== 'object'
      || typeof value.id !== 'string' || !/^[\da-f-]{36}$/i.test(value.id)
      || typeof value.name !== 'string'
      || !Array.isArray(value.urls)) return null;
  const name = value.name.trim().slice(0, 40);
  const urls = value.urls.slice(0, MAX_WORKSPACE_TABS).map(normalizeWorkspaceUrl).filter(Boolean);
  if (!name || !urls.length) return null;
  return {
    id: value.id,
    name,
    urls,
    updatedAt: Number.isSafeInteger(value.updatedAt) ? value.updatedAt : Date.now(),
  };
}

function normalizeWorkspaces(value) {
  if (!Array.isArray(value)) return [];
  const workspaces = [];
  const ids = new Set();
  const names = new Set();
  for (const candidate of value.slice(0, MAX_WORKSPACES * 2)) {
    const workspace = normalizeWorkspace(candidate);
    if (!workspace) continue;
    const normalizedName = workspace.name.toLocaleLowerCase();
    if (ids.has(workspace.id) || names.has(normalizedName)) continue;
    ids.add(workspace.id);
    names.add(normalizedName);
    workspaces.push(workspace);
    if (workspaces.length === MAX_WORKSPACES) break;
  }
  return workspaces;
}

module.exports = { normalizeWorkspace, normalizeWorkspaces };
