const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeWorkspace, normalizeWorkspaces } = require('../workspace-store');

const id = 'a1b2c3d4-e5f6-4789-8abc-0123456789ab';

test('normalizes workspace names and keeps only safe web addresses', () => {
  const workspace = normalizeWorkspace({
    id,
    name: '  Research  ',
    urls: ['https://example.com/a', 'file:///etc/passwd', 'https://example.com/a', 'https://user:pass@example.com'],
  });
  assert.deepEqual(workspace, {
    id,
    name: 'Research',
    urls: ['https://example.com/a', 'https://example.com/a'],
    updatedAt: workspace.updatedAt,
  });
  assert.equal(Number.isSafeInteger(workspace.updatedAt), true);
});

test('rejects malformed entries and deduplicates workspace IDs and names', () => {
  const workspaces = normalizeWorkspaces([
    { id, name: 'Work', urls: ['https://example.com'] },
    { id: 'bad', name: 'Invalid', urls: ['https://example.org'] },
    { id: 'b1b2c3d4-e5f6-4789-8abc-0123456789ab', name: 'work', urls: ['https://example.net'] },
  ]);
  assert.equal(workspaces.length, 1);
  assert.equal(workspaces[0].name, 'Work');
});
