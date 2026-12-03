// Public scrypt cost for version 4 account keys.
// N = 2^17, r = 8 uses about 128 MiB and is the same on every computer.
// Tests use a smaller N so the suite stays fast. The value used is stored
// in the key file, and signin always follows the file.
const PROD_N = 1 << 17;
const TEST_N = 1024;

function accountScryptParams() {
  return {
    name: "scrypt",
    N: process.env.NODE_ENV === "test" ? TEST_N : PROD_N,
    r: 8,
    p: 1,
    keyLen: 32,
  };
}

function newAccountKdf() {
  const Crypto = require("@secrez/crypto");
  const params = accountScryptParams();
  return {
    name: params.name,
    salt: Crypto.bs64.encode(Crypto.randomBytes(16)),
    N: params.N,
    r: params.r,
    p: params.p,
    keyLen: params.keyLen,
  };
}

module.exports = {
  PROD_N,
  accountScryptParams,
  newAccountKdf,
};
