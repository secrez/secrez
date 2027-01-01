const chai = require("chai");
const assert = chai.assert;
const path = require("path");
const Secrez = require("../src/Secrez")();
const fs = require("fs-extra");

describe("#config", function () {
  let secrez;
  let rootDir = path.resolve(__dirname, "../tmp/test/.secrez");

  before(async function () {
    await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
    secrez = new Secrez();
    await secrez.init(rootDir, path.dirname(rootDir));
  });

  it("all field should be correctly configured", async function () {
    let s = secrez.config;
    assert.equal(s.root, path.basename(rootDir));
    assert.equal(s.dataPath, path.join(rootDir, "data"));
    assert.equal(s.tmpPath, path.join(rootDir, "tmp"));
    assert.equal(s.workingDir, "/");
    assert.equal(s.localWorkingDir, path.dirname(rootDir));
    assert.equal(s.envPath, path.join(rootDir, "local/env.json"));
    assert.equal(s.keysPath, path.join(rootDir, "keys/default.json"));
    assert.equal(s.keysPathV4, path.join(rootDir, "keys/version4.json"));
    assert.equal(s.keysPathV5, path.join(rootDir, "keys/version5.json"));
    assert.equal(s.otpPath, path.join(rootDir, "local/otp"));
  });
});
