const chai = require("chai");
const assert = chai.assert;
const stdout = require("test-console").stdout;
const fs = require("fs-extra");
const path = require("path");
const { ConfigUtils } = require("@secrez/core");
const { execAsync } = require("@secrez/utils");
const Welcome = require("../src/Welcome");
const {
  assertConsole,
  createBareRemote,
  cloneFromBareRemote,
  configureGitUser,
} = require("@secrez/test-helpers");

const { password, iterations } = require("./fixtures");

describe("#Welcome", function () {
  let testDir;
  let rootDir;
  let secrez;

  beforeEach(async function () {
    Welcome.prompts = {
      ask: async () => {
        throw new Error("unexpected prompt");
      },
    };
    testDir = path.resolve(__dirname, "../tmp/welcome-test");
    rootDir = path.resolve(testDir, ".secrez");
    await fs.emptyDir(testDir);
    secrez = new (require("@secrez/core").Secrez())();
    await secrez.init(rootDir, __dirname);
    Welcome.secrez = secrez;
    Welcome.options = {};
    if (secrez.config.envPath && require.cache[secrez.config.envPath]) {
      delete require.cache[secrez.config.envPath];
    }
  });

  afterEach(function () {
    Welcome.prompts = null;
  });

  describe("#getIterations", function () {
    it("should read iterations from env.json when present", async function () {
      await ConfigUtils.putEnv(secrez.config, { iterations: 99999 });
      assert.equal(await Welcome.getIterations(), 99999);
    });

    it("should prompt when env.json has no iterations", async function () {
      await fs.writeFile(secrez.config.envPath, "{}");
      delete require.cache[secrez.config.envPath];
      Welcome.prompts = { ask: async () => ({ iterations: "12345" }) };
      assert.equal(await Welcome.getIterations(), 12345);
    });
  });

  describe("#saveIterations", function () {
    it("should save iterations when -s is set", async function () {
      Welcome.options = { saveIterations: true };
      Welcome.iterations = 88888;
      await Welcome.saveIterations();
      const env = await ConfigUtils.getEnv(secrez.config);
      assert.equal(env.iterations, 88888);
    });

    it("should not save iterations when -s is not set", async function () {
      await ConfigUtils.putEnv(secrez.config, { iterations: 11111 });
      Welcome.options = {};
      Welcome.iterations = 88888;
      await Welcome.saveIterations();
      const env = await ConfigUtils.getEnv(secrez.config);
      assert.equal(env.iterations, 11111);
    });
  });

  describe("#login", function () {
    beforeEach(async function () {
      await secrez.signup(password, iterations);
      Welcome.iterations = iterations;
    });

    it("should sign in with the correct password", async function () {
      Welcome.prompts = { ask: async () => ({ password }) };
      const inspect = stdout.inspect();
      await Welcome.login();
      inspect.restore();
      assert.isOk(secrez.getPublicKey());
    });

    it("should exit when Ctrl-c closes the password prompt", async function () {
      Welcome.prompts = {
        ask: async () => {
          throw new Error("The command was interrupted by the user.");
        },
      };
      const originalExit = process.exit;
      let code;
      process.exit = (status) => {
        code = status;
        throw new Error("exit");
      };
      try {
        await Welcome.login();
        assert.fail("should exit");
      } catch (e) {
        assert.equal(e.message, "exit");
        assert.equal(code, 0);
      } finally {
        process.exit = originalExit;
      }
    });

    it("should retry after a wrong password", async function () {
      let attempts = 0;
      Welcome.prompts = {
        ask: async () => {
          attempts++;
          return { password: attempts === 1 ? "wrong-password" : password };
        },
      };
      const inspect = stdout.inspect();
      await Welcome.login();
      inspect.restore();
      assert.equal(attempts, 2);
      assertConsole(inspect, "Try again", true);
      assert.isOk(secrez.getPublicKey());
    });
  });

  describe("#login with a one-time code", function () {
    it("should ask for a code, open the account and delete the file", async function () {
      Welcome.legacyLogin = false;
      await secrez.signup(password);
      const [code] = await secrez.createOtps(1);
      const [file] = await secrez.listOtpFiles();
      secrez.signout();
      let step = 0;
      Welcome.prompts = {
        ask: async () => {
          step++;
          if (step === 1) {
            return { method: "One-time code" };
          }
          if (step === 2) {
            return { code: "wrong" };
          }
          if (step === 3) {
            return { method: "One-time code" };
          }
          return { code };
        },
      };
      const inspect = stdout.inspect();
      await Welcome.login();
      inspect.restore();
      assertConsole(inspect, "Wrong code", true);
      assert.equal(step, 4);
      assert.isOk(secrez.getPublicKey());
      assert.isFalse(await fs.pathExists(file));
    });

    it("should still accept the master password when codes exist", async function () {
      Welcome.legacyLogin = false;
      await secrez.signup(password);
      await secrez.createOtps(1);
      secrez.signout();
      let step = 0;
      Welcome.prompts = {
        ask: async () => {
          step++;
          if (step === 1) {
            return { method: "Master password" };
          }
          return { password };
        },
      };
      await Welcome.login();
      assert.equal(step, 2);
      assert.isOk(secrez.getPublicKey());
      assert.equal((await secrez.listOtpFiles()).length, 1);
    });
  });

  describe("#signup", function () {
    it("should create an account when passwords match", async function () {
      Welcome.iterations = 500000;
      Welcome.prompts = { ask: async () => ({ password, retype: password }) };
      const inspect = stdout.inspect();
      await Welcome.signup();
      inspect.restore();
      assert.isOk(secrez.getPublicKey());
    });

    it("should retry when passwords do not match", async function () {
      Welcome.iterations = 500000;
      let attempts = 0;
      Welcome.prompts = {
        ask: async () => {
          attempts++;
          if (attempts === 1) {
            return { password, retype: "different" };
          }
          return { password, retype: password };
        },
      };
      const inspect = stdout.inspect();
      await Welcome.signup();
      inspect.restore();
      assert.equal(attempts, 2);
      assertConsole(inspect, "do not match", true);
      assert.isOk(secrez.getPublicKey());
    });
  });

  describe("#start version 3 upgrade", function () {
    it("should upgrade a version 3 vault and say to commit the new key", async function () {
      await secrez.signupV3(password, iterations);
      secrez.signout();
      Welcome.prompts = { ask: async () => ({ password }) };
      const inspect = stdout.inspect();
      await Welcome.start(secrez, { iterations });
      inspect.restore();
      assertConsole(inspect, "version 5", true);
      assert.isTrue(await fs.pathExists(secrez.config.keysPath));
      assert.isTrue(await fs.pathExists(secrez.config.keysPathV4));
      assert.isTrue(await fs.pathExists(secrez.config.keysPathV5));
      assert.isOk(secrez.getPublicKey());
    });
  });

  describe("#start when version 4 is already on the remote", function () {
    function assertGit(result, context) {
      if (!result || result.error) {
        throw new Error(`${context}: ${result && result.error}`);
      }
    }

    async function v3Repo() {
      const gitDir = path.resolve(__dirname, "../tmp/welcome-v4-remote");
      const { bareRepoPath } = await createBareRemote(gitDir, async (dir) => {
        await fs.writeFile(path.join(dir, "README"), "vault\n");
      });
      await cloneFromBareRemote(gitDir, bareRepoPath, "local");
      const container = path.join(gitDir, "local");
      const account = new (require("@secrez/core").Secrez())();
      await account.init(container, __dirname);
      await account.signupV3(password, iterations);
      account.signout();
      await configureGitUser(container);
      assertGit(await execAsync("git", container, ["add", "-A"]), "add v3");
      assertGit(
        await execAsync("git", container, ["commit", "-m", "v3"]),
        "commit v3"
      );
      assertGit(await execAsync("git", container, ["push"]), "push v3");
      return { gitDir, bareRepoPath, container, account };
    }

    afterEach(async function () {
      await fs.remove(path.resolve(__dirname, "../tmp/welcome-v4-remote"));
    });

    it("should exit and not write a second key file", async function () {
      this.timeout(20000);
      const { gitDir, bareRepoPath, account } = await v3Repo();
      await cloneFromBareRemote(gitDir, bareRepoPath, "other");
      const other = path.join(gitDir, "other");
      await fs.ensureDir(path.join(other, "keys"));
      await fs.writeFile(path.join(other, "keys", "version4.json"), "{}\n");
      await configureGitUser(other);
      assertGit(
        await execAsync("git", other, ["add", "keys/version4.json"]),
        "add remote v4"
      );
      assertGit(
        await execAsync("git", other, ["commit", "-m", "v4"]),
        "commit remote v4"
      );
      assertGit(await execAsync("git", other, ["push"]), "push remote v4");

      Welcome.prompts = {
        ask: async () => {
          throw new Error("should not ask");
        },
      };
      const originalExit = process.exit;
      let code;
      process.exit = (status) => {
        code = status;
        throw new Error("exit");
      };
      const inspect = stdout.inspect();
      try {
        await Welcome.start(account, { iterations });
        assert.fail("should exit");
      } catch (e) {
        assert.equal(e.message, "exit");
        assert.equal(code, 0);
      } finally {
        inspect.restore();
        process.exit = originalExit;
      }
      assertConsole(inspect, "Pull, then start Secrez again", true);
      assert.isFalse(await fs.pathExists(account.config.keysPathV4));
    });

    it("should exit when reset left an untracked key file and the remote has one", async function () {
      this.timeout(20000);
      const { gitDir, bareRepoPath, container, account } = await v3Repo();
      await fs.writeFile(
        path.join(container, "keys", "version4.json"),
        '{"local":true}\n'
      );
      await cloneFromBareRemote(gitDir, bareRepoPath, "other");
      const other = path.join(gitDir, "other");
      await fs.ensureDir(path.join(other, "keys"));
      await fs.writeFile(
        path.join(other, "keys", "version4.json"),
        '{"remote":true}\n'
      );
      await configureGitUser(other);
      assertGit(
        await execAsync("git", other, ["add", "keys/version4.json"]),
        "add remote v4"
      );
      assertGit(
        await execAsync("git", other, ["commit", "-m", "v4"]),
        "commit remote v4"
      );
      assertGit(await execAsync("git", other, ["push"]), "push remote v4");

      Welcome.prompts = {
        ask: async () => {
          throw new Error("should not ask");
        },
      };
      const originalExit = process.exit;
      let code;
      process.exit = (status) => {
        code = status;
        throw new Error("exit");
      };
      const inspect = stdout.inspect();
      try {
        await Welcome.start(account, { iterations });
        assert.fail("should exit");
      } catch (e) {
        assert.equal(e.message, "exit");
        assert.equal(code, 0);
      } finally {
        inspect.restore();
        process.exit = originalExit;
      }
      assert.equal(
        await fs.readFile(
          path.join(container, "keys", "version4.json"),
          "utf8"
        ),
        '{"local":true}\n'
      );
    });

    it("should not write a new key file when this commit already has one", async function () {
      this.timeout(20000);
      const { container, account } = await v3Repo();
      const keyPath = path.join(container, "keys", "version4.json");
      await fs.writeFile(keyPath, '{"committed":true}\n');
      assertGit(
        await execAsync("git", container, ["add", "keys/version4.json"]),
        "add committed v4"
      );
      assertGit(
        await execAsync("git", container, ["commit", "-m", "v4"]),
        "commit v4"
      );
      assertGit(await execAsync("git", container, ["push"]), "push v4");
      await fs.remove(keyPath);

      Welcome.prompts = {
        ask: async () => {
          throw new Error("should not ask");
        },
      };
      const originalExit = process.exit;
      let code;
      process.exit = (status) => {
        code = status;
        throw new Error("exit");
      };
      const inspect = stdout.inspect();
      try {
        await Welcome.start(account, { iterations });
        assert.fail("should exit");
      } catch (e) {
        assert.equal(e.message, "exit");
        assert.equal(code, 0);
      } finally {
        inspect.restore();
        process.exit = originalExit;
      }
      assertConsole(inspect, "git checkout HEAD -- keys/version4.json", true);
      assertConsole(inspect, "The repo has uncommitted changes", true);
      assertConsole(inspect, "Commit them before starting Secrez again", true);
      assert.isFalse(await fs.pathExists(keyPath));
    });

    it("should still write the key file when the remote has no version 4", async function () {
      this.timeout(20000);
      const { gitDir, bareRepoPath, account } = await v3Repo();
      await cloneFromBareRemote(gitDir, bareRepoPath, "other");
      const other = path.join(gitDir, "other");
      await fs.writeFile(path.join(other, "note"), "changed\n");
      await configureGitUser(other);
      assertGit(await execAsync("git", other, ["add", "note"]), "add note");
      assertGit(
        await execAsync("git", other, ["commit", "-m", "note"]),
        "commit note"
      );
      assertGit(await execAsync("git", other, ["push"]), "push note");

      Welcome.prompts = { ask: async () => ({ password }) };
      const inspect = stdout.inspect();
      await Welcome.start(account, { iterations });
      inspect.restore();
      assert.isTrue(await fs.pathExists(account.config.keysPathV4));
      assert.isTrue(await fs.pathExists(account.config.keysPathV5));
      assertConsole(inspect, "git --push", true);
    });
  });
});
