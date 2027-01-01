const chalk = require("chalk");
const Crypto = require("@secrez/crypto");

function formatPublicKeyDetails(publicKey) {
  const parsed = Crypto.parsePublicIdentity(publicKey);
  const lines = [];
  if (!parsed) {
    lines.push(chalk.grey("public key: ") + publicKey);
    return lines.join("\n");
  }
  if (parsed.version === 5) {
    lines.push(chalk.grey("version: ") + "v5");
  }
  lines.push(chalk.grey("box: ") + Crypto.bs64.encode(parsed.box));
  lines.push(chalk.grey("sign: ") + Crypto.bs64.encode(parsed.sign));
  if (parsed.version === 5) {
    lines.push(chalk.grey("kem: ") + parsed.kem);
    lines.push(chalk.grey("pqsign: ") + parsed.pqsign);
    lines.push(chalk.grey("checksum: ") + parsed.checksum);
  }
  return lines.join("\n");
}

module.exports = {
  formatPublicKeyDetails,
};
