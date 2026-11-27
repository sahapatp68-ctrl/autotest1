const argon2 = require('argon2');

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 65536, // 64 MiB
  timeCost: 3,
  parallelism: 1,
};

/**
 * Hash a plaintext password with Argon2id.
 * @param {string} plainPassword
 * @returns {Promise<string>}
 */
async function hashPassword(plainPassword) {
  if (typeof plainPassword !== 'string' || plainPassword.length < 6) {
    throw new Error('Password must be a string with at least 6 characters.');
  }
  return argon2.hash(plainPassword, ARGON2_OPTIONS);
}

/**
 * Verify a plaintext password against an Argon2id hash.
 * @param {string} hash
 * @param {string} plainPassword
 * @returns {Promise<boolean>}
 */
async function verifyPassword(hash, plainPassword) {
  if (!hash || typeof plainPassword !== 'string') {
    return false;
  }
  try {
    return await argon2.verify(hash, plainPassword);
  } catch {
    return false;
  }
}

module.exports = {
  hashPassword,
  verifyPassword,
  ARGON2_OPTIONS,
};
