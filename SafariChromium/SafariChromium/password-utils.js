const crypto = require('node:crypto');

const PASSWORD_LENGTH = 20;
const PASSWORD_CHARACTERS = {
  lower: 'abcdefghijkmnopqrstuvwxyz',
  upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
  number: '23456789',
  symbol: '!@#$%^&*()-_=+[]{}?',
};

function randomCharacter(characters) {
  return characters[crypto.randomInt(characters.length)];
}

function generatePassword(length = PASSWORD_LENGTH) {
  if (!Number.isInteger(length) || length < 12 || length > 128) {
    throw new Error('Password length must be between 12 and 128 characters.');
  }
  const groups = Object.values(PASSWORD_CHARACTERS);
  const allCharacters = groups.join('');
  const password = groups.map(randomCharacter);
  while (password.length < length) password.push(randomCharacter(allCharacters));
  for (let index = password.length - 1; index > 0; index -= 1) {
    const otherIndex = crypto.randomInt(index + 1);
    [password[index], password[otherIndex]] = [password[otherIndex], password[index]];
  }
  return password.join('');
}

module.exports = { generatePassword };
