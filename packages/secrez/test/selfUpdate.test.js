const chai = require("chai");
const assert = chai.assert;
const { EventEmitter } = require("events");
const {
  chooseUpdate,
  isGlobalInstall,
  installCommand,
  parseVersionsOutput,
  fetchNpmVersions,
  runSelfUpdate,
} = require("../src/selfUpdate");

function fakeSpawn(plan) {
  return (cmd, args, opts) => {
    const key = [cmd].concat(args).join(" ");
    const planned = plan[key] || { code: 1, stderr: `missing ${key}` };
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    process.nextTick(() => {
      if (planned.error) {
        child.emit("error", planned.error);
        return;
      }
      if (!opts || opts.stdio !== "inherit") {
        if (planned.stdout) child.stdout.emit("data", planned.stdout);
        if (planned.stderr) child.stderr.emit("data", planned.stderr);
      }
      child.emit("exit", planned.code == null ? 0 : planned.code);
    });
    return child;
  };
}

describe("#selfUpdate", function () {
  const published = [
    "2.1.16",
    "2.2.0-beta.17",
    "2.2.0-beta.18",
    "2.2.0-alpha.1",
  ];

  it("installs a newer stable release without asking", function () {
    const choice = chooseUpdate("2.2.0-beta.18", published.concat("2.2.0"));
    assert.deepEqual(choice, {
      action: "install",
      version: "2.2.0",
      ask: false,
    });
  });

  it("asks before leaving the latest stable for a beta", function () {
    const choice = chooseUpdate("2.1.16", published);
    assert.deepEqual(choice, {
      action: "install",
      version: "2.2.0-beta.18",
      ask: true,
    });
  });

  it("moves from one beta to a newer beta without asking", function () {
    const choice = chooseUpdate("2.2.0-beta.17", published);
    assert.deepEqual(choice, {
      action: "install",
      version: "2.2.0-beta.18",
      ask: false,
    });
  });

  it("prefers a beta over an older alpha of the same release", function () {
    const choice = chooseUpdate("2.2.0-alpha.1", [
      "2.1.16",
      "2.2.0-alpha.1",
      "2.2.0-beta.2",
    ]);
    assert.equal(choice.version, "2.2.0-beta.2");
    assert.isFalse(choice.ask);
  });

  it("reports the current copy when nothing newer is published", function () {
    assert.deepEqual(chooseUpdate("2.2.0-beta.18", published), {
      action: "none",
      ahead: false,
      latest: "2.2.0-beta.18",
    });
    assert.deepEqual(chooseUpdate("2.3.0", published), {
      action: "none",
      ahead: true,
      latest: "2.2.0-beta.18",
    });
  });

  it("rejects a version list that cannot be compared", function () {
    assert.deepEqual(chooseUpdate("nope", published), { action: "error" });
    assert.deepEqual(chooseUpdate("2.2.0", []), { action: "error" });
    assert.throws(
      () => parseVersionsOutput("not json"),
      /Could not read the versions/
    );
    assert.throws(
      () => parseVersionsOutput('{"latest":"2.2.0"}'),
      /Could not read/
    );
  });

  it("names an alpha, a beta, and any other prerelease in the question", async function () {
    const questions = [];
    for (const version of ["2.3.0-alpha.1", "2.3.0-rc.1", "2.3.0-next.1"]) {
      await runSelfUpdate({
        current: "2.2.0",
        execPath: "/usr/local/lib/node_modules/secrez/bin",
        fetchVersions: async () => ["2.2.0", version],
        ask: async (message) => {
          questions.push(message);
          return false;
        },
        log() {},
      });
    }
    assert.match(questions[0], /newer alpha/);
    assert.match(questions[1], /newer rc/);
    assert.match(questions[2], /newer prerelease/);
  });

  it("installs with pnpm", async function () {
    const code = await runSelfUpdate({
      current: "2.1.0",
      execPath: "/Users/me/Library/pnpm/global/5/node_modules/secrez/bin",
      spawn: fakeSpawn({
        "npm view secrez versions --json": { stdout: '["2.1.0","2.2.0"]' },
        "pnpm install -g secrez@2.2.0": { code: 0 },
      }),
      log() {},
      fail(message) {
        throw new Error(message);
      },
    });
    assert.equal(code, 0);

    const missing = new Error("spawn pnpm ENOENT");
    missing.code = "ENOENT";
    const messages = [];
    const failed = await runSelfUpdate({
      current: "2.1.0",
      execPath: "/Users/me/Library/pnpm/global/5/node_modules/secrez/bin",
      spawn: fakeSpawn({
        "npm view secrez versions --json": { stdout: '["2.1.0","2.2.0"]' },
        "pnpm install -g secrez@2.2.0": { error: missing },
      }),
      log() {},
      fail(message) {
        messages.push(message);
      },
    });
    assert.equal(failed, 1);
    assert.match(messages[0], /pnpm was not found/);
  });

  it("orders numbered prerelease identifiers numerically", function () {
    const choice = chooseUpdate("2.2.0-beta.2", [
      "2.2.0-beta.2",
      "2.2.0-beta.18",
    ]);
    assert.equal(choice.version, "2.2.0-beta.18");
  });

  it("recognizes a global install and ignores a source checkout", function () {
    assert.isTrue(
      isGlobalInstall(
        "/Users/me/Library/pnpm/global/5/.pnpm/secrez@2.2.0/node_modules/secrez/bin"
      )
    );
    assert.isFalse(
      isGlobalInstall("/Users/me/Projects/Secrez/secrez/packages/secrez/bin")
    );
  });

  it("builds the pnpm install command", function () {
    assert.deepEqual(installCommand("2.2.0-beta.18"), {
      cmd: "pnpm",
      args: ["install", "-g", "secrez@2.2.0-beta.18"],
    });
  });

  it("reads a version list from npm", function () {
    assert.deepEqual(parseVersionsOutput('["2.1.16","2.2.0-beta.18"]\n'), [
      "2.1.16",
      "2.2.0-beta.18",
    ]);
    assert.deepEqual(parseVersionsOutput('"2.1.16"\n'), ["2.1.16"]);
  });

  it("updates with pnpm when a stable release is newer", async function () {
    const calls = [];
    const code = await runSelfUpdate({
      current: "2.1.16",
      execPath: "/usr/local/lib/node_modules/secrez/bin",
      fetchVersions: async () => ["2.1.16", "2.2.0", "2.2.0-beta.19"],
      ask: async () => {
        throw new Error("stable updates do not ask");
      },
      install: async (command) => {
        calls.push(command);
        return 0;
      },
      log() {},
      fail(message) {
        throw new Error(message);
      },
    });
    assert.equal(code, 0);
    assert.deepEqual(calls, [
      { cmd: "pnpm", args: ["install", "-g", "secrez@2.2.0"] },
    ]);
  });

  it("asks before installing a beta over the latest stable", async function () {
    let question;
    const calls = [];
    const declined = await runSelfUpdate({
      current: "2.2.0",
      execPath: "/Users/me/Library/pnpm/global/5/node_modules/secrez/bin",
      fetchVersions: async () => ["2.2.0", "2.3.0-beta.1"],
      ask: async (message) => {
        question = message;
        return false;
      },
      install: async (command) => {
        calls.push(command);
        return 0;
      },
      log() {},
    });
    assert.equal(declined, 0);
    assert.match(question, /newer beta is available \(2\.3\.0-beta\.1\)/);
    assert.deepEqual(calls, []);

    const accepted = await runSelfUpdate({
      current: "2.2.0",
      execPath: "/Users/me/Library/pnpm/global/5/node_modules/secrez/bin",
      fetchVersions: async () => ["2.2.0", "2.3.0-beta.1"],
      ask: async () => true,
      install: async (command) => {
        calls.push(command);
        return 0;
      },
      log() {},
    });
    assert.equal(accepted, 0);
    assert.deepEqual(calls, [
      { cmd: "pnpm", args: ["install", "-g", "secrez@2.3.0-beta.1"] },
    ]);
  });

  it("stops when the installed version cannot be compared", async function () {
    const messages = [];
    const code = await runSelfUpdate({
      current: "nope",
      execPath: "/usr/local/lib/node_modules/secrez/bin",
      fetchVersions: async () => ["2.2.0"],
      fail(message) {
        messages.push(message);
      },
    });
    assert.equal(code, 1);
    assert.match(messages[0], /Could not compare/);
  });

  it("stops when this copy is not a global install", async function () {
    const messages = [];
    const code = await runSelfUpdate({
      current: "2.2.0-beta.18",
      execPath: "/Users/me/Projects/Secrez/secrez/packages/secrez/bin",
      fetchVersions: async () => {
        throw new Error("should not look up npm");
      },
      fail(message) {
        messages.push(message);
      },
    });
    assert.equal(code, 1);
    assert.match(messages[0], /source tree/);
  });

  it("reports a failure to read the registry", async function () {
    const missing = new Error("spawn npm ENOENT");
    missing.code = "ENOENT";
    const messages = [];
    const code = await fetchNpmVersions(
      fakeSpawn({
        "npm view secrez versions --json": { error: missing },
      })
    ).then(
      () => 0,
      (error) => {
        messages.push(error.message);
        return 1;
      }
    );
    assert.equal(code, 1);
    assert.match(messages[0], /npm was not found/);

    const failed = await runSelfUpdate({
      current: "2.2.0",
      execPath: "/usr/local/lib/node_modules/secrez/bin",
      spawn: fakeSpawn({
        "npm view secrez versions --json": { code: 1, stderr: "registry down" },
      }),
      fail(message) {
        messages.push(message);
      },
    });
    assert.equal(failed, 1);
    assert.equal(messages[1], "registry down");
  });
});
