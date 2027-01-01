function stripWumbuUserAgent(value) {
  return value.replace(/\s+(?:Electron|Wumbu)\/[^\s]+/gi, '').replace(/\s+/g, ' ').trim();
}

module.exports = { stripWumbuUserAgent };
