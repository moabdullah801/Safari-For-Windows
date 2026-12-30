const assert = require('node:assert/strict');
const test = require('node:test');

const { isGitHubCodespacesHost } = require('../github-codespaces');

test('recognizes GitHub Codespaces and required GitHub service hosts', () => {
  for (const host of [
    'github.com',
    'api.github.com',
    'github.dev',
    'bright-sun-123.app.github.dev',
    'githubusercontent.com',
    'objects.githubusercontent.com',
    'githubassets.com',
    'githubapp.com',
  ]) {
    assert.equal(isGitHubCodespacesHost(host), true, host);
  }
});

test('does not trust domains that only contain a GitHub suffix', () => {
  for (const host of ['github.dev.attacker.example', 'notgithub.dev', 'github.com.evil']) {
    assert.equal(isGitHubCodespacesHost(host), false, host);
  }
});
