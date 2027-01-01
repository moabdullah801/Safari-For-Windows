const test = require('node:test');
const assert = require('node:assert/strict');
const {
  domainRuleMatchesHost,
  isHostExcepted,
  isMatchingLinkClick,
  shouldBlockPopup,
} = require('../ad-blocker-utils');

test('host exceptions cover the named domain and its subdomains, not sibling domains', () => {
  const exceptions = new Set(['example.co.uk']);
  assert.equal(isHostExcepted('example.co.uk', exceptions), true);
  assert.equal(isHostExcepted('ads.example.co.uk', exceptions), true);
  assert.equal(isHostExcepted('notexample.co.uk', exceptions), false);
  assert.equal(domainRuleMatchesHost('WWW.EXAMPLE.COM.', 'example.com'), true);
});

test('only treats a popup as user initiated when it matches a recent clicked link', () => {
  const click = { at: 1000, url: 'https://example.com/story' };
  assert.equal(isMatchingLinkClick('https://example.com/story', click, 1200), true);
  assert.equal(isMatchingLinkClick('https://ads.example/ad', click, 1200), false);
  assert.equal(isMatchingLinkClick('https://example.com/story', click, 3000), false);
  assert.equal(isMatchingLinkClick('https://example.com/story', { ...click, at: 2000 }, 1000), false);
  assert.equal(isMatchingLinkClick('invalid', click, 1200), false);
});

test('popups are allowed by default unless their destination is blocked', () => {
  assert.equal(shouldBlockPopup({
    enabled: true, hostBlocked: false, hasMatchingLinkClick: false, siteAllowsAds: false,
  }), false);
  assert.equal(shouldBlockPopup({
    enabled: true, hostBlocked: true, hasMatchingLinkClick: false, siteAllowsAds: false,
  }), true);
});

test('popup preferences can block unsolicited popups while preserving clicked links', () => {
  assert.equal(shouldBlockPopup({
    enabled: true, hostBlocked: false, hasMatchingLinkClick: false, siteAllowsAds: false, popupsAllowed: false,
  }), true);
  assert.equal(shouldBlockPopup({
    enabled: true, hostBlocked: false, hasMatchingLinkClick: true, siteAllowsAds: false, popupsAllowed: false,
  }), false);
  assert.equal(shouldBlockPopup({
    enabled: true, hostBlocked: true, hasMatchingLinkClick: true, siteAllowsAds: false,
  }), true);
  assert.equal(shouldBlockPopup({
    enabled: true, hostBlocked: true, hasMatchingLinkClick: false, siteAllowsAds: true,
  }), false);
  assert.equal(shouldBlockPopup({
    enabled: false, hostBlocked: true, hasMatchingLinkClick: false, siteAllowsAds: false,
  }), false);
  assert.equal(shouldBlockPopup({
    enabled: true, hostBlocked: true, hasMatchingLinkClick: false, siteAllowsAds: true,
  }), false);
});
