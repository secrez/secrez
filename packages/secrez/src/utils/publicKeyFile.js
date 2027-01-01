const fs = require("fs-extra");

async function readPublicKeyFile(externalFs, file) {
  const resolved = externalFs.getNormalizedPath(file);
  if (!(await fs.pathExists(resolved))) {
    throw new Error(`File "${file}" does not exist`);
  }
  const stat = await fs.stat(resolved);
  if (!stat.isFile()) {
    throw new Error(`"${file}" is not a file`);
  }
  return fs.readFile(resolved, "utf8");
}

async function writePublicKeyFile(externalFs, file, publicKey) {
  const resolved = externalFs.getNormalizedPath(file);
  if (await fs.pathExists(resolved)) {
    throw new Error(`File "${file}" already exists`);
  }
  await fs.writeFile(resolved, publicKey + "\n");
  return file;
}

module.exports = {
  readPublicKeyFile,
  writePublicKeyFile,
};
