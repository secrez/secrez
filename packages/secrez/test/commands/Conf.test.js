const chai = require("chai");
const assert = chai.assert;
const stdout = require("test-console").stdout;
const fs = require("fs-extra");
const path = require("path");
const MainPrompt = require("../../src/prompts/MainPromptMock");
const { assertConsole, decolorize } = require("@secrez/test-helpers");

const { password, iterations } = require("../fixtures");

describe("#Conf", function () {
  let prompt;
  let testDir = path.resolve(__dirname, "../../tmp/test");
  let rootDir = path.resolve(testDir, ".secrez");
  let inspect;
  let C;

  let options = {
    container: rootDir,
    localDir: path.resolve(__dirname, "../fixtures/files"),
  };

  beforeEach(async function () {
    await fs.emptyDir(testDir);
    prompt = new MainPrompt();
    await prompt.init(options);
    C = prompt.commands;
    await prompt.secrez.signup(password, iterations);
    await prompt.internalFs.init();
  });

  it("should return the help", async function () {
    inspect = stdout.inspect();
    await C.conf.exec({ help: true });
    inspect.restore();
    let output = inspect.output.map((e) => decolorize(e));
    assert.isTrue(/-h, --help/.test(output[4]));
  });

  it("should show configuration with -s", async function () {
    inspect = stdout.inspect();
    await C.conf.exec({ show: true });
    inspect.restore();
    assertConsole(inspect, ["Container:", "KDF:"], true);
  });

  it("should create and list one-time codes", async function () {
    inspect = stdout.inspect();
    await C.conf.exec({ otp: true, number: 2 });
    inspect.restore();
    const codes = await prompt.secrez.listOtps();
    assert.equal(codes.length, 2);
    assert.match(codes[0], /^[A-HJKMNP-Z]{10}$/);
    let output = inspect.output.map((line) => decolorize(line)).join("\n");
    assert.include(output, codes[0]);
    assert.include(output, codes[1]);
    inspect = stdout.inspect();
    await C.conf.exec({ otp: true, list: true });
    inspect.restore();
    output = inspect.output.map((line) => decolorize(line)).join("\n");
    assert.include(output, codes[0]);
    assert.include(output, codes[1]);
  });

  it("should say when no one-time codes are active", async function () {
    inspect = stdout.inspect();
    await C.conf.exec({ otp: true, list: true });
    inspect.restore();
    assertConsole(inspect, "No one-time codes are active", true);
  });

  it("should reject one-time codes without a count or a list", async function () {
    inspect = stdout.inspect();
    await C.conf.exec({ otp: true });
    inspect.restore();
    assertConsole(inspect, "Missing parameters", true);
  });

  it("should reject creating and listing one-time codes together", async function () {
    inspect = stdout.inspect();
    await C.conf.exec({ otp: true, number: 2, list: true });
    inspect.restore();
    assertConsole(inspect, "either -n or -l", true);
  });

  it("should fail without parameters", async function () {
    inspect = stdout.inspect();
    await C.conf.exec({});
    inspect.restore();
    assertConsole(inspect, "Missing parameters", true);
  });

  it("should cancel upgrade when not confirmed", async function () {
    C.conf.checkGitConflictsBeforeOperation = async () => true;
    C.conf.useConfirm = async () => false;
    inspect = stdout.inspect();
    await C.conf.exec({ newPassword: true });
    inspect.restore();
    assertConsole(inspect, "Operation canceled");
  });

  it("should change the password when confirmed", async function () {
    const newPassword = "newPassword123!";
    C.conf.checkGitConflictsBeforeOperation = async () => true;
    C.conf.useConfirm = async () => true;
    C.conf.useInput = async (opts) => {
      if (opts.message.includes("existing")) {
        return password;
      }
      if (opts.message === "Type your new password") {
        return newPassword;
      }
      if (opts.validate) {
        return newPassword;
      }
    };

    inspect = stdout.inspect();
    await C.conf.exec({ newPassword: true });
    inspect.restore();
    assertConsole(inspect, "new password", true);

    await prompt.secrez.signout();
    await prompt.secrez.signin(newPassword, iterations);
    assert.isOk(prompt.secrez.getPublicKey());
  });

  it("should reject a wrong existing password", async function () {
    C.conf.checkGitConflictsBeforeOperation = async () => true;
    C.conf.useConfirm = async () => true;
    C.conf.useInput = async (opts) => {
      if (opts.message.includes("existing")) {
        return "wrong-password";
      }
    };
    inspect = stdout.inspect();
    await C.conf.exec({ newPassword: true });
    inspect.restore();
    assertConsole(inspect, "Wrong password", true);
  });

  it("should stop when git conflicts block the operation", async function () {
    C.conf.checkGitConflictsBeforeOperation = async () => false;
    inspect = stdout.inspect();
    await C.conf.exec({ newPassword: true });
    inspect.restore();
    assert.isFalse(
      inspect.output.some((line) => line.includes("Wrong password"))
    );
    assert.isFalse(
      inspect.output.some((line) => line.includes("new password"))
    );
  });
});
