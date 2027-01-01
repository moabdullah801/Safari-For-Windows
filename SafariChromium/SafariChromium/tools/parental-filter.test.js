const test = require('node:test');
const assert = require('node:assert/strict');
const { createPinRecord, verifyPin, normalizeDomainList, matchingDomain } = require('../parental-filter');

test('PIN records verify the PIN without storing it', async () => {
  const record = await createPinRecord('834721');
  assert.equal(Object.hasOwn(record, 'pin'), false);
  assert.equal(await verifyPin('834721', record), true);
  assert.equal(await verifyPin('000000', record), false);
  await assert.rejects(createPinRecord('123'), /6 to 12 digits/);
});

test('domain lists accept hosts files and match subdomains only', () => {
  const domains = normalizeDomainList('# list\n0.0.0.0 example.com\nshop.test.org\n');
  const set = new Set(domains);
  assert.deepEqual(domains, ['example.com', 'shop.test.org']);
  assert.equal(matchingDomain('www.example.com', set), true);
  assert.equal(matchingDomain('notexample.com', set), false);
  assert.throws(() => normalizeDomainList('https://example.com/path'), /Invalid website domain/);
});
