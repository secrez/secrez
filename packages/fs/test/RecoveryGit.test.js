const { assert } = require("chai");
const path = require("path");
const fs = require("fs-extra");
const { execAsync } = require("@secrez/utils");
const Secrez = require("@secrez/core").Secrez();
const { Node, InternalFs } = require("../src");
const {
  createBareRemote,
  cloneFromBareRemote,
  configureGitUser,
} = require("@secrez/test-helpers");
const { password, iterations } = require("./fixtures");

// Three clones of one vault. A adds a file, B deletes another, C stays idle.
// Git is then aligned for real: push, rejected push, merge, reopen, commit
// the recovery, and repeat until every clone is clean at the same commit.
describe("#recovery with three git clones", function () {
  this.timeout(60000);

  let testDir;
  let repos;

  const expectedMain = [
    { path: "/added", content: "from A" },
    { path: "/keep", content: "stay" },
  ];
  const expectedTrash = [{ path: "/gone", content: "go away" }];

  before(async function () {
    testDir = path.resolve(__dirname, "../tmp/test-recovery-git");
    await createBareRemote(testDir, async (bootstrapDir) => {
      let secrez = new Secrez();
      await secrez.init(bootstrapDir);
      await secrez.signup(password, iterations);
      let internalFs = new InternalFs(secrez);
      await internalFs.init();
      await internalFs.make({
        path: "/keep",
        type: secrez.config.types.TEXT,
        content: "stay",
      });
      await internalFs.make({
        path: "/gone",
        type: secrez.config.types.TEXT,
        content: "go away",
      });
    });

    repos = {
      A: path.join(testDir, "local-a"),
      B: path.join(testDir, "local-b"),
      C: path.join(testDir, "local-c"),
    };
    await cloneFromBareRemote(
      testDir,
      path.join(testDir, "remote.git"),
      "local-a"
    );
    await cloneFromBareRemote(
      testDir,
      path.join(testDir, "remote.git"),
      "local-b"
    );
    await cloneFromBareRemote(
      testDir,
      path.join(testDir, "remote.git"),
      "local-c"
    );
    for (let repo of Object.values(repos)) {
      await configureGitUser(repo);
    }
  });

  after(async function () {
    await fs.remove(testDir);
  });

  async function git(repo, args) {
    return execAsync("git", repo, args);
  }

  async function gitOk(repo, args, context) {
    let result = await git(repo, args);
    if (result.error) {
      throw new Error(`${context}: ${result.error}`);
    }
    return result.message || "";
  }

  async function open(repo) {
    let secrez = new Secrez();
    await secrez.init(repo);
    await secrez.signin(password, iterations);
    let internalFs = new InternalFs(secrez);
    await internalFs.init();
    await internalFs.mountTrash();
    return internalFs;
  }

  async function filesOf(tree) {
    let files = [];
    let dirs = [];
    let walk = async (node) => {
      if (Node.isFile(node)) {
        let details = await tree.getEntryDetails(node);
        files.push({ path: node.getPath(), content: details.content });
      } else if (!Node.isRoot(node)) {
        dirs.push(node.getName());
      }
      if (node.children) {
        for (let id in node.children) {
          await walk(node.children[id]);
        }
      }
    };
    await walk(tree.root);
    files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    return { files, dirs };
  }

  async function commitIfDirty(repo, message) {
    let status = await gitOk(repo, ["status", "--porcelain"], "status");
    if (!status) return false;
    await gitOk(repo, ["add", "-A"], "add");
    await gitOk(repo, ["commit", "-m", message], "commit");
    return true;
  }

  async function tryPush(repo) {
    let result = await git(repo, ["push", "origin", "main"]);
    if (!result.error) return "pushed";
    if (/rejected|non-fast-forward|fetch first/i.test(result.error)) {
      return "rejected";
    }
    throw new Error(`push: ${result.error}`);
  }

  async function fetchAndMerge(repo) {
    await gitOk(repo, ["fetch", "origin"], "fetch");
    await gitOk(repo, ["merge", "origin/main", "--no-edit"], "merge");
  }

  async function head(repo) {
    return gitOk(repo, ["rev-parse", "HEAD"], "rev-parse");
  }

  async function aligned() {
    let heads = [];
    for (let repo of Object.values(repos)) {
      heads.push(await head(repo));
      let status = await gitOk(repo, ["status", "--porcelain"], "status");
      if (status) return false;
    }
    return heads.every((commit) => commit === heads[0]);
  }

  async function settle() {
    for (let round = 0; round < 6; round++) {
      for (let [name, repo] of Object.entries(repos)) {
        await fetchAndMerge(repo);
        await open(repo);
        await commitIfDirty(repo, `Align ${name}`);
        let pushed = await tryPush(repo);
        if (pushed === "rejected") {
          await fetchAndMerge(repo);
          await open(repo);
          await commitIfDirty(repo, `Align ${name} after merge`);
          await tryPush(repo);
        }
      }
      if (await aligned()) return;
    }
    throw new Error("The three clones did not reach the same clean commit");
  }

  it("keeps the added file, drops the deleted one, and ends on one commit", async function () {
    let added = await open(repos.A);
    await added.make({
      path: "/added",
      type: added.secrez.config.types.TEXT,
      content: "from A",
    });

    let deleted = await open(repos.B);
    await deleted.change({
      path: "/gone",
      newPath: "trash:/",
      removing: true,
    });

    await commitIfDirty(repos.A, "Add a file");
    assert.equal(await tryPush(repos.A), "pushed");

    await commitIfDirty(repos.B, "Delete a file");
    assert.equal(await tryPush(repos.B), "rejected");

    await fetchAndMerge(repos.B);
    let reopened = await open(repos.B);
    let recovered = await filesOf(reopened.tree);
    assert.deepEqual(recovered.files, expectedMain);
    assert.isFalse(recovered.dirs.some((name) => /^REC_/.test(name)));
    assert.isTrue(
      reopened.tree.alerts.some((line) => line === "/added"),
      `expected /added to be recovered, got ${reopened.tree.alerts.join(" | ")}`
    );

    await commitIfDirty(repos.B, "Recover the added file");
    assert.equal(await tryPush(repos.B), "pushed");

    await settle();

    let snapshots = [];
    for (let repo of Object.values(repos)) {
      let internalFs = await open(repo);
      let main = await filesOf(internalFs.tree);
      let trash = await filesOf(internalFs.trees[1]);
      assert.deepEqual(main.files, expectedMain);
      assert.isFalse(main.dirs.some((name) => /^REC_/.test(name)));
      assert.deepEqual(trash.files, expectedTrash);
      snapshots.push(JSON.stringify(main.files));
    }
    assert.equal(new Set(snapshots).size, 1);
    assert.isTrue(await aligned());
  });
});
