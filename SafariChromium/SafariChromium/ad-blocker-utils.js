function domainRuleMatchesHost(host, domain) {
  const normalizedHost = String(host).toLowerCase().replace(/\.$/, '');
  const normalizedDomain = String(domain).toLowerCase().replace(/\.$/, '');
  return normalizedHost === normalizedDomain || normalizedHost.endsWith(`.${normalizedDomain}`);
}

function isHostExcepted(host, exceptions) {
  const labels = String(host).toLowerCase().replace(/\.$/, '').split('.');
  for (let index = 0; index < labels.length; index += 1) {
    if (exceptions.has(labels.slice(index).join('.'))) return true;
  }
  return false;
}

function isMatchingLinkClick(targetUrl, click, now = Date.now(), maxAge = 1500) {
  if (!click || typeof click.url !== 'string' || !click.url || !Number.isFinite(click.at)) return false;
  const age = now - click.at;
  if (age < 0 || age > maxAge) return false;
  try {
    return new URL(targetUrl).href === new URL(click.url).href;
  } catch (_) {
    return false;
  }
}

function shouldBlockPopup({
  enabled,
  hostBlocked,
  hasMatchingLinkClick,
  siteAllowsAds,
  popupsAllowed = true,
}) {
  if (!hasMatchingLinkClick && !popupsAllowed) return true;
  return enabled && hostBlocked && !siteAllowsAds;
}

module.exports = {
  domainRuleMatchesHost,
  isHostExcepted,
  isMatchingLinkClick,
  shouldBlockPopup,
};
