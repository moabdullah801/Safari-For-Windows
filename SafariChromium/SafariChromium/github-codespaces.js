const GITHUB_CODESPACES_DOMAINS = [
  'github.com',
  'github.dev',
  'githubusercontent.com',
  'githubassets.com',
  'githubapp.com',
];

function isGitHubCodespacesHost(host) {
  if (typeof host !== 'string') return false;
  const normalizedHost = host.toLowerCase().replace(/\.$/, '');
  return GITHUB_CODESPACES_DOMAINS.some((domain) => (
    normalizedHost === domain || normalizedHost.endsWith(`.${domain}`)
  ));
}

module.exports = { isGitHubCodespacesHost };
