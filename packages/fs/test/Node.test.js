const assert = require("chai").assert;
const fs = require("fs-extra");
const util = require("util");
const path = require("path");
const { config, Entry } = require("@secrez/core");
const Crypto = require("@secrez/crypto");
const Secrez = require("@secrez/core").Secrez(Math.random());
const Node = require("../src/Node");
const {
  jsonEqual,
  initRandomNode,
  setNewNodeVersion,
  initARootNode,
} = require("@secrez/test-helpers");
const { ENTRY_EXISTS } = require("../src/Messages");

const { password, iterations } = require("./fixtures");

describe("#Node", function () {
  let testDir = path.resolve(__dirname, "../tmp/test");
  fs.emptyDirSync(testDir);
  let secrez;
  let rootDir = path.resolve(__dirname, "../tmp/test/.secrez");
  const D = config.types.DIR;
  const F = config.types.TEXT;

  describe("#constructor", async function () {
    it("should instantiate the Node", async function () {
      let root = initARootNode();
      assert.equal(root.id, config.specialId.ROOT);
    });

    it("should throw if passing a rot without required parameters", async function () {
      try {
        new Node(
          new Entry({
            type: D,
          })
        );
        assert.isFalse(true);
      } catch (e) {
        assert.equal(e.message, "Missing parameters");
      }

      try {
        new Node(
          new Entry({
            type: D,
            name: "Some name",
          })
        );
        assert.isFalse(true);
      } catch (e) {
        assert.equal(e.message, "Missing parameters");
      }
    });

    it("should throw if not passing an object", async function () {
      try {
        new Node(new Object());
        assert.isFalse(true);
      } catch (e) {
        assert.equal(e.message, "Node constructor expects an Entry instance");
      }

      try {
        new Node();
        assert.isFalse(true);
      } catch (e) {
        assert.equal(e.message, "Node constructor expects an Entry instance");
      }
    });

    it("should throw if not passing wrong type", async function () {
      try {
        new Node(
          new Entry({
            type: 99,
            name: "Wrong type",
          })
        );
        assert.isFalse(true);
      } catch (e) {
        assert.equal(e.message, "Unsupported type");
      }
    });
  });

  describe("#getName && #getFile && #getContent && getOptions", async function () {
    beforeEach(async function () {
      await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
      secrez = new Secrez();
      await secrez.init(rootDir);
      await secrez.signup(password, iterations);
    });

    it("should get name, file and options", async function () {
      let dir1 = initRandomNode(D, secrez);
      let v = dir1.versions[Object.keys(dir1.versions)[0]];
      assert.equal(dir1.getName(), v.name);
      assert.equal(dir1.getFile(), v.file);
      assert.equal(dir1.getContent(), v.content);
      assert.equal(dir1.getOptions().name, dir1.getName());

      let root = initARootNode();
      let options = root.getOptions();
      assert.equal(options.name, undefined);
      assert.equal(options.id, config.specialId.ROOT);
    });

    it("should throw if version not found", async function () {
      let dir1 = initRandomNode(D, secrez);

      try {
        dir1.getName("23123213131.2131");
        assert.isFalse(true);
      } catch (e) {
        assert.equal(e.message, "Version not found");
      }

      try {
        dir1.getFile("23123213131.2131");
        assert.isFalse(true);
      } catch (e) {
        assert.equal(e.message, "Version not found");
      }

      try {
        dir1.getContent("23123213131.2131");
        assert.isFalse(true);
      } catch (e) {
        assert.equal(e.message, "Version not found");
      }
    });
  });

  describe("#getFindRe", async function () {
    it("should get a re to check a filepath", async function () {
      let name = "/sss/sss/sss";
      let re = Node.getFindRe({ name });
      assert.isFalse(re.test(name));

      name = "s $|e";
      re = Node.getFindRe({ name });
      assert.isFalse(re.test(name));

      name = "$good";
      re = Node.getFindRe({ name });
      assert.isTrue(re.test(name));
    });
  });

  describe("#getNames", async function () {
    beforeEach(async function () {
      await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
      secrez = new Secrez();
      await secrez.init(rootDir);
      await secrez.signup(password, iterations);
    });

    it("should get the names of all children", async function () {
      let root = initARootNode();
      let dir1 = initRandomNode(D, secrez);
      let dir2 = initRandomNode(D, secrez);
      let dir3 = initRandomNode(D, secrez);
      let dir4 = initRandomNode(D, secrez);
      let file1 = initRandomNode(F, secrez);
      let file2 = initRandomNode(F, secrez);
      let file3 = initRandomNode(F, secrez);

      root.add([dir1, dir2]);
      dir1.add([dir3, dir4, file1, file2]);
      dir4.add(file3);

      let children = dir1.getChildrenNames();
      assert.equal(children.length, 4);
      assert.equal(children.includes(file2.getName()), true);
    });

    it("should throw if trying to get children of a file", async function () {
      let file1 = initRandomNode(F, secrez);

      try {
        file1.getChildrenNames();
        assert.isFalse(true);
      } catch (e) {
        assert.equal(e.message, "Files do not have children");
      }
    });
  });

  describe("#find", async function () {
    beforeEach(async function () {
      await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
      secrez = new Secrez();
      await secrez.init(rootDir);
      await secrez.signup(password, iterations);
    });

    it("should find all childrens satisfying criterias", async function () {
      let root = initARootNode();
      let dir1 = initRandomNode(D, secrez, false, "dir1");
      let dir2 = initRandomNode(D, secrez);
      let dir3 = initRandomNode(D, secrez, false, "dir2");
      let dir4 = initRandomNode(D, secrez);
      let file1 = initRandomNode(
        F,
        secrez,
        false,
        undefined,
        "Some dir content"
      );
      let file2 = initRandomNode(F, secrez, false, "beInDir1");
      let file3 = initRandomNode(F, secrez, false, "_inDirRoot");

      root.add([dir1, dir2]);
      dir1.add([dir3, dir4, file1, file2]);
      root.add(file3);

      let found = await root.find({
        name: "dir",
      });
      assert.equal(found[0][1], "/_inDirRoot");
      assert.equal(found[1][1], "/dir1/");
      assert.equal(found[2][1], "/dir1/beInDir1");
      assert.equal(found[3][1], "/dir1/dir2/");

      found = await root.find({});
      assert.equal(found[0], undefined);

      // found = await root.find({
      //   name: 'Some',
      //   content: true
      // })
      // console.log(found)
      //
      // assert.equal(found[0][2], 'Some dir content')
      // assert.equal(found[1], undefined)
    });
  });

  describe("#add", async function () {
    beforeEach(async function () {
      await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
      secrez = new Secrez();
      await secrez.init(rootDir);
      await secrez.signup(password, iterations);
    });

    it("should add children to root", async function () {
      let root = initARootNode();
      let dir1 = initRandomNode(D, secrez);
      let dir2 = initRandomNode(D, secrez);
      let file1 = initRandomNode(F, secrez);

      root.add([dir1, dir2]);
      assert.equal(root.children[dir1.id].name, dir1.name);
      assert.equal(root.children[dir1.id].id, dir1.id);

      dir1.add(file1);

      assert.equal(root.children[dir1.id].children[file1.id].name, file1.name);
    });

    it("should throw if node is a file", async function () {
      let file1 = initRandomNode(F, secrez);
      let dir1 = initRandomNode(D, secrez);

      try {
        file1.add(dir1);
        assert.isFalse(true);
      } catch (e) {
        assert.equal(e.message, "The entry does not represent a folder");
      }
    });
  });

  describe("#move", async function () {
    beforeEach(async function () {
      await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
      secrez = new Secrez();
      await secrez.init(rootDir);
      await secrez.signup(password, iterations);
    });

    it("should rename a node", async function () {
      let root = initARootNode();
      let file1 = initRandomNode(F, secrez);

      root.add(file1);
      let entry = setNewNodeVersion(
        new Entry({ name: "Some name" }),
        file1,
        secrez
      );
      file1.move(entry);
      assert.isTrue(Object.keys(file1.versions).includes(entry.ts));
    });

    it("should move a node", async function () {
      let root = initARootNode();
      let dir1 = initRandomNode(D, secrez);
      let dir2 = initRandomNode(D, secrez);
      let file1 = initRandomNode(F, secrez);

      root.add([dir1, dir2]);
      dir1.add(file1);

      assert.isTrue(!!dir1.children[file1.id]);

      let entry = file1.getEntry();
      entry.set({ parent: dir2 });

      // jlog(root.toCompressedJSON(null, true))

      file1.move(entry);

      // jlog(root.toCompressedJSON(null, true))

      assert.isTrue(!dir1.children[file1.id]);
      assert.isTrue(!!dir2.children[file1.id]);
    });

    it("should throw trying to move root", async function () {
      let root = initARootNode();
      let dir1 = initRandomNode(D, secrez);
      let dir2 = initRandomNode(D, secrez);
      root.add(dir1);
      dir1.add(dir2);

      try {
        root.move({
          parent: dir2,
        });
        assert.isFalse(true);
      } catch (e) {
        assert.equal(e.message, "Root cannot be moved");
      }
    });

    // it('should throw trying to move trash or to move a deleted file', async function () {
    //
    //   let root = initARootNode()
    //   let dir = initRandomNode(D, secrez)
    //   let name = dir.getName()
    //   let dir2 = initRandomNode(D, secrez)
    //
    //   root.add([dir, dir2])
    //
    //   let trash = Node.getTrash(root)
    //
    //   try {
    //     trash.move({
    //       parent: dir
    //     })
    //     assert.isFalse(true)
    //   } catch (e) {
    //     assert.equal(e.message, 'Trash cannot be moved')
    //   }
    //
    //   dir.remove()
    //
    //   dir = root.getChildFromPath(`/.trash/${name}`)
    //   try {
    //     dir.move({
    //       parent: dir2
    //     })
    //     assert.isFalse(true)
    //   } catch (e) {
    //     assert.equal(e.message, 'A deleted file cannot be moved')
    //   }
    // })

    it("should throw trying to modify a node with different id", async function () {
      let root = initARootNode();
      let file1 = initRandomNode(F, secrez);

      root.add(file1);
      let entry = setNewNodeVersion(
        new Entry({ name: "Some name" }),
        file1,
        secrez
      );
      entry.id = Crypto.getRandomId();

      try {
        file1.move(entry);
        assert.isFalse(true);
      } catch (e) {
        assert.equal(e.message, "Id does not match");
      }
    });
  });

  describe("#remove", async function () {
    beforeEach(async function () {
      await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
      secrez = new Secrez();
      await secrez.init(rootDir);
      await secrez.signup(password, iterations);
    });

    it("should remove a node", async function () {
      let root = initARootNode();
      let dir1 = initRandomNode(D, secrez);
      let file1 = initRandomNode(F, secrez);
      // let name = file1.getName()

      root.add(dir1);
      dir1.add(file1);

      assert.isTrue(!!dir1.children[file1.id]);
      file1.remove();
      assert.isTrue(!dir1.children[file1.id]);
    });

    it("should remove itself", async function () {
      let root = initARootNode();
      let file1 = initRandomNode(F, secrez);

      root.add(file1);

      assert.isTrue(!!root.children[file1.id]);
      file1.remove();
      assert.isTrue(!root.children[file1.id]);
    });

    it("should throw trying to remove root", async function () {
      let root = initARootNode();
      let file1 = initRandomNode(F, secrez);
      root.add(file1);

      try {
        root.remove();
        assert.isFalse(true);
      } catch (e) {
        assert.equal(e.message, "Root cannot be removed");
      }
    });

    // it('should throw trying to remove trash', async function () {
    //
    //   let root = initARootNode()
    //
    //   try {
    //     Node.getTrash(root).remove()
    //     assert.isFalse(true)
    //   } catch (e) {
    //     assert.equal(e.message, 'Trash cannot be removed')
    //   }
    //
    // })
  });

  describe("#toCompressedJSON && Node#fromJSON", async function () {
    beforeEach(async function () {
      await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
      secrez = new Secrez();
      await secrez.init(rootDir);
      await secrez.signup(password, iterations);
    });

    function makeRoot() {
      return new Node(
        new Entry({
          type: config.types.ROOT,
        })
      );
    }

    function makeNode(type, name, content) {
      let entry = new Entry({
        id: Crypto.getRandomId(),
        name: name || Crypto.getRandomBase58String(16),
        type,
        preserveContent: true,
      });
      if (content) {
        entry.content = content;
      }
      return new Node(secrez.encryptEntry(entry));
    }

    function makeVersion(node, name) {
      let entry = new Entry({
        id: node.id,
        type: node.type,
        name: name || node.getName(),
        preserveContent: true,
      });
      return secrez.encryptEntry(entry);
    }

    it("should prepare a json for saving", async function () {
      let root = makeRoot();
      let dir1 = makeNode(D);
      let dir2 = makeNode(D);
      let dir3 = makeNode(D);
      let file1 = makeNode(F);
      let file2 = makeNode(F);

      root.add([dir1, dir2]);
      dir1.add(file1);
      dir2.add(dir3);
      dir3.add(file2);

      file1.move(makeVersion(file1, "Some name"));

      let json = root.toCompressedJSON();

      let v = file1.versions;
      assert.equal(json.c[0].c[0].v[0].length, 8);
      assert.equal(
        v[Object.keys(v)[0]].file.substring(0, 8),
        json.c[0].c[0].v[0]
      );
    });

    function indexTokens(json, tokens = []) {
      for (let v of json.v || []) {
        tokens.push(v);
      }
      for (let c of json.c || []) {
        indexTokens(c, tokens);
      }
      return tokens;
    }

    function rewriteTokens(json, rewrite) {
      if (json.v) {
        json.v = json.v.map(rewrite);
      }
      for (let c of json.c || []) {
        rewriteTokens(c, rewrite);
      }
      return json;
    }

    function cloneJson(json) {
      return JSON.parse(JSON.stringify(json));
    }

    function mapLikePreviousReader(json, allFiles) {
      let minSize;
      for (let c of json.c || []) {
        if (c.v && c.v[0]) {
          minSize = c.v[0].length;
          break;
        }
      }
      let files = {};
      for (let f of allFiles) {
        files[f.substring(0, minSize)] = f;
      }
      return files;
    }

    it("should store the same 8-character prefix for every version", async function () {
      let root = makeRoot();
      let dir1 = makeNode(D);
      let dir2 = makeNode(D);
      let file1 = makeNode(F);
      let file2 = makeNode(F);
      root.add([dir1, dir2]);
      dir1.add(file1);
      dir2.add(file2);

      file1.move(makeVersion(file1, "renamed"));
      file2.move(makeVersion(file2));

      let json = root.toCompressedJSON();
      let tokens = indexTokens(json);
      let allFiles = root.getAllFiles();
      assert.isAbove(tokens.length, 4);
      assert.equal(new Set(tokens.map((token) => token.length)).size, 1);
      for (let token of tokens) {
        assert.equal(token.length, Node.INDEX_PREFIX_SIZE);
        let hits = allFiles.filter((file) => file.indexOf(token) === 0);
        assert.equal(hits.length, 1);
        assert.equal(hits[0].substring(0, 8), token);
      }
      assert.equal(new Set(tokens).size, tokens.length);
    });

    it("should keep verbose prefixes at 8 characters", async function () {
      let root = makeRoot();
      let file1 = makeNode(F, "note");
      root.add(file1);

      let verbose = root.toCompressedJSON(null, true);
      let [prefix, ts, name] = verbose.c[0].v[0].split(" ");
      assert.equal(prefix, file1.getFile().substring(0, 8));
      assert.equal(ts, file1.lastTs);
      assert.equal(name, "note");
    });

    it("should still store removed names in full", async function () {
      let root = makeRoot();
      let file1 = makeNode(F);
      root.add(file1);
      let removed = file1.getFile();
      file1.remove();
      root.removed = [removed];

      let json = root.toCompressedJSON();
      assert.deepEqual(json.r, [removed]);
      assert.isAbove(json.r[0].length, Node.INDEX_PREFIX_SIZE);
    });

    it("should keep an index entry when another file shares its old prefix", async function () {
      let root = makeRoot();
      let file1 = makeNode(F);
      root.add(file1);

      let file = file1.getFile();
      let json = root.toCompressedJSON();
      assert.equal(json.c[0].v[0], file.substring(0, 8));
      let stranger = file.substring(0, 2) + "zzzz-not-the-same-file";
      let root2 = Node.fromJSON(json, secrez, [file, stranger]);
      assert.equal(
        root2.getChildFromPath("/" + file1.getName()).getFile(),
        file
      );

      json.c[0].v[0] = file.substring(0, 2);
      root2 = Node.fromJSON(json, secrez, [file]);
      assert.equal(
        root2.getChildFromPath("/" + file1.getName()).getFile(),
        file
      );
    });

    it("should load an older index that stores shorter prefixes", async function () {
      let root = makeRoot();
      let dir1 = makeNode(D);
      let file1 = makeNode(F);
      let file2 = makeNode(F);
      root.add(dir1);
      dir1.add([file1, file2]);

      let allFiles = root.getAllFiles();
      let minSize = root.calculateMinSize(allFiles);
      let json = rewriteTokens(cloneJson(root.toCompressedJSON()), (token) =>
        token.substring(0, minSize)
      );
      for (let token of indexTokens(json)) {
        assert.equal(token.length, minSize);
      }

      let root2 = Node.fromJSON(json, secrez, allFiles);
      assert.equal(
        root2.getChildFromPath("/" + dir1.getName() + "/" + file1.getName()).getFile(),
        file1.getFile()
      );
      assert.equal(
        root2.getChildFromPath("/" + dir1.getName() + "/" + file2.getName()).getFile(),
        file2.getFile()
      );
    });

    it("should load an index whose prefixes have different lengths", async function () {
      let root = makeRoot();
      let file1 = makeNode(F);
      let file2 = makeNode(F);
      root.add([file1, file2]);

      let allFiles = root.getAllFiles();
      let short = file1.getFile().substring(0, 3);
      while (
        allFiles.filter((file) => file.indexOf(short) === 0).length > 1
      ) {
        short = file1.getFile().substring(0, short.length + 1);
      }
      let json = cloneJson(root.toCompressedJSON());
      for (let child of json.c) {
        if (child.v[0] === file1.getFile().substring(0, 8)) {
          child.v[0] = short;
        }
      }

      let root2 = Node.fromJSON(json, secrez, allFiles);
      assert.equal(
        root2.getChildFromPath("/" + file1.getName()).getFile(),
        file1.getFile()
      );
      assert.equal(
        root2.getChildFromPath("/" + file2.getName()).getFile(),
        file2.getFile()
      );
    });

    it("should still load an index that stores the full encrypted name", async function () {
      let root = makeRoot();
      let file1 = makeNode(F);
      root.add(file1);

      let json = rewriteTokens(cloneJson(root.toCompressedJSON()), () =>
        file1.getFile()
      );
      let root2 = Node.fromJSON(json, secrez, [file1.getFile()]);
      assert.equal(
        root2.getChildFromPath("/" + file1.getName()).getFile(),
        file1.getFile()
      );
    });

    it("should stay readable by a reader that expects one shared prefix length", async function () {
      let root = makeRoot();
      let dir1 = makeNode(D);
      let file1 = makeNode(F);
      let file2 = makeNode(F);
      root.add(dir1);
      dir1.add([file1, file2]);

      let json = root.toCompressedJSON();
      let allFiles = root.getAllFiles();
      let mapped = mapLikePreviousReader(json, allFiles);
      for (let file of allFiles) {
        assert.equal(mapped[file.substring(0, 8)], file);
      }

      let root2 = Node.fromJSON(json, secrez, allFiles);
      assert.equal(
        root2.getChildFromPath("/" + dir1.getName()).getFile(),
        dir1.getFile()
      );
    });

    it("should not attach a file when a prefix matches more than one name", async function () {
      let root = makeRoot();
      let file1 = makeNode(F, "alpha");
      let file2 = makeNode(F, "beta");
      root.add([file1, file2]);

      let json = cloneJson(root.toCompressedJSON());
      json.c[0].v[0] = "2";
      json.c[1].v[0] = "2";

      let mapped = Node.mapIndexFiles(
        Node.indexTokens(json),
        root.getAllFiles(),
        new Set()
      );
      assert.equal(mapped["2"], undefined);

      let root2 = Node.fromJSON(json, secrez, root.getAllFiles());
      assert.throws(() => root2.getChildFromPath("/alpha"));
      assert.throws(() => root2.getChildFromPath("/beta"));
    });

    it("should leave an 8-character prefix unmatched when two files share it", async function () {
      let shared = "2abcdefg";
      let mapped = Node.mapIndexFiles(
        [shared],
        [shared + "1111-first-file", shared + "2222-second-file"],
        new Set()
      );
      assert.deepEqual(mapped, {});
    });

    it("should ignore a removed file when matching a prefix", async function () {
      let live = "2abcdefg-live-file";
      let removed = "2abcdefg-removed-file";
      let mapped = Node.mapIndexFiles(
        ["2abcdefg"],
        [live, removed],
        new Set([removed])
      );
      assert.equal(mapped["2abcdefg"], live);
    });

    it("should prefer an exact full name over a shorter prefix", async function () {
      let full = "2full-name-of-the-encrypted-file";
      let other = "2full-name-of-another-encrypted-file";
      let mapped = Node.mapIndexFiles([full, "2full"], [full, other], new Set());
      assert.equal(mapped[full], full);
      assert.equal(mapped["2full"], other);
    });

    it("should build an index from a json file", async function () {
      let root = makeRoot();

      let dir1 = makeNode(D);
      let dir2 = makeNode(D);
      let dir3 = makeNode(D);
      let dir4 = makeNode(D);
      let file1 = makeNode(F);
      let file2 = makeNode(F);
      let file3 = makeNode(F);

      root.add([dir1, dir2]);
      dir1.add(file1);
      dir2.add(dir3);
      dir3.add([dir4, file2]);
      dir4.add(file3);

      file1.move(makeVersion(file1, "Some name"));

      let json = root.toCompressedJSON();
      let allFiles = root.getAllFiles();
      let root2 = Node.fromJSON(JSON.stringify(json), secrez, allFiles);
      let json2 = root2.toCompressedJSON();

      // let's scramble the order because that can be randomly different
      let child = json2.c[0];
      json2.c[0] = json2.c[1];
      json2.c[1] = child;

      // console.log(JSON.stringify(root.toCompressedJSON()))
      // console.log(JSON.stringify(json2))

      assert.isTrue(jsonEqual(root.toCompressedJSON(), json2));

      assert.equal(root.toCompressedJSON(null, true).c[0].id, dir1.id);

      assert.equal(root.getVersions().length, 0);

      json = root.toJSON();
      let firstChild = Object.keys(root.children)[0];
      firstChild = root.children[firstChild];
      let firstVersion = firstChild.getVersions()[0];
      firstChild = json.children[firstChild.id];
      firstVersion = firstChild.versions[firstVersion];
      assert.isTrue(!firstChild.parent);
      assert.isTrue(!!firstVersion.file);
    });
  });

  describe("#getChildFromPath", async function () {
    beforeEach(async function () {
      await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
      secrez = new Secrez();
      await secrez.init(rootDir);
      await secrez.signup(password, iterations);
    });

    it("should find a node starting from a path", async function () {
      let root = initARootNode();
      let dir1 = initRandomNode(D, secrez);
      let dir2 = initRandomNode(D, secrez);
      let dir3 = initRandomNode(D, secrez);
      let dir4 = initRandomNode(D, secrez);
      let file1 = initRandomNode(F, secrez);
      let file2 = initRandomNode(F, secrez);
      let file3 = initRandomNode(F, secrez);

      root.add([dir1, dir2]);
      dir1.add(file1);
      dir2.add(dir3);
      dir3.add([dir4, file2]);
      dir4.add(file3);

      let p;

      p = ["", dir2.getName(), dir3.getName(), file2.getName()].join("/");
      assert.equal(dir3.getChildFromPath(p).getName(), file2.getName());

      p = [dir3.getName(), dir4.getName(), "", file3.getName()].join("/");
      assert.equal(dir2.getChildFromPath(p).getName(), file3.getName());

      p = ["..", dir1.getName(), file1.getName()].join("/");
      assert.equal(dir2.getChildFromPath(p).getName(), file1.getName());

      p = [".", dir3.getName(), dir4.getName(), ".."].join("/");
      assert.equal(dir2.getChildFromPath(p).getName(), dir3.getName());

      p = [
        "",
        dir2.getName(),
        dir3.getName(),
        dir4.getName(),
        "..",
        file2.getName(),
      ].join("/");
      assert.equal(root.getChildFromPath(p).getName(), file2.getName());

      p = ["..", dir2.getName(), ".", dir3.getName()].join("/");
      assert.equal(root.getChildFromPath(p).getName(), dir3.getName());

      p = [dir4.getName(), "..", file2.getName()].join("/");
      assert.equal(dir3.getChildFromPath(p).getName(), file2.getName());

      p = ["..", "..", ".."].join("/");
      assert.equal(dir1.getChildFromPath(p).type, config.types.ROOT);
    });

    it("should find the last ancestor starting from a path", async function () {
      let root = initARootNode();
      let dir1 = initRandomNode(D, secrez);
      let dir2 = initRandomNode(D, secrez);
      let dir3 = initRandomNode(D, secrez);
      let dir4 = initRandomNode(D, secrez);
      let file1 = initRandomNode(F, secrez);

      root.add(dir1);
      dir1.add(dir2);
      dir2.add(dir3);
      dir3.add(dir4);
      dir4.add(file1);

      let p;
      let name1 = Crypto.getRandomBase58String(16);
      let name2 = Crypto.getRandomBase58String(16);
      p = [
        "/",
        dir1.getName(),
        dir2.getName(),
        dir3.getName(),
        name1,
        name2,
      ].join("/");
      let [ancestor, remainingPath] = dir2.getChildFromPath(p, true);
      assert.equal(ancestor.getName(), dir3.getName());
      assert.equal(remainingPath, [name1, name2].join("/"));
    });

    it("should throw if the path is incorrect or does not exist", async function () {
      let root = initARootNode();
      let dir1 = initRandomNode(D, secrez);
      let dir2 = initRandomNode(D, secrez);
      let dir3 = initRandomNode(D, secrez);
      let dir4 = initRandomNode(D, secrez);
      let file1 = initRandomNode(F, secrez);
      let file2 = initRandomNode(F, secrez);
      let file3 = initRandomNode(F, secrez);

      root.add([dir1, dir2]);
      dir1.add(file1);
      dir2.add(dir3);
      dir3.add([dir4, file2]);
      dir4.add(file3);

      let p;
      try {
        p = [dir2.getName()].join("/");
        dir3.getChildFromPath(p);
        assert.isTrue(false);
      } catch (e) {
        assert.equal(e.message, "Path does not exist");
      }
      try {
        p = ["", dir1.getName(), "~"].join("/");
        root.getChildFromPath(p);
        assert.isTrue(false);
      } catch (e) {
        assert.equal(e.message, "Path does not exist");
      }
      try {
        p = ["", dir1.getName(), file1.getName(), dir2.getName()].join("/");
        root.getChildFromPath(p);
        assert.isTrue(false);
      } catch (e) {
        assert.equal(e.message, "Path does not exist");
      }
      try {
        p = ["", dir3.getName(), dir2.getName()].join("/");
        dir3.getChildFromPath(p);
        assert.isTrue(false);
      } catch (e) {
        assert.equal(e.message, "Path does not exist");
      }
      try {
        p = [dir3.getName(), dir2.getName(), "..", dir1.getName()].join("/");
        dir3.getChildFromPath(p);
        assert.isTrue(false);
      } catch (e) {
        assert.equal(e.message, "Path does not exist");
      }
    });

    it("should throw if looking for last ancestor and find existent node", async function () {
      let root = initARootNode();
      let dir1 = initRandomNode(D, secrez);
      let dir2 = initRandomNode(D, secrez);
      let dir3 = initRandomNode(D, secrez);
      let dir4 = initRandomNode(D, secrez);
      let file1 = initRandomNode(F, secrez);

      root.add(dir1);
      dir1.add(dir2);
      dir2.add(dir3);
      dir3.add(dir4);
      dir4.add(file1);

      let p;
      p = [dir3.getName(), dir4.getName()].join("/");

      try {
        dir2.getChildFromPath(p, true);
        assert.isTrue(false);
      } catch (e) {
        assert.equal(e.message, util.format(ENTRY_EXISTS, dir4.getName()));
      }
    });
  });

  describe("#getPathToChild", async function () {
    beforeEach(async function () {
      await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
      secrez = new Secrez();
      await secrez.init(rootDir);
      await secrez.signup(password, iterations);
    });

    it("should find a node starting from a path", async function () {
      let root = initARootNode();
      let dir1 = initRandomNode(D, secrez);
      let dir2 = initRandomNode(D, secrez);
      let dir3 = initRandomNode(D, secrez);
      let dir4 = initRandomNode(D, secrez);
      let file1 = initRandomNode(F, secrez);
      let file2 = initRandomNode(F, secrez);
      let file3 = initRandomNode(F, secrez);

      root.add([dir1, dir2]);
      dir1.add(file1);
      dir2.add(dir3);
      dir3.add([dir4, file2]);
      dir4.add(file3);

      let p;

      p = ["", dir2.getName(), dir3.getName(), file2.getName()].join("/");
      assert.equal(root.getPathToChild(file2), p);

      p = [dir3.getName(), file2.getName()].join("/");
      assert.equal(dir2.getPathToChild(file2), p);

      p = [file2.getName()].join("/");
      assert.equal(dir3.getPathToChild(file2), p);
    });

    it("should throw if child is not a Node", async function () {
      let root = initARootNode();

      try {
        root.getPathToChild(new Object());
        assert.isTrue(false);
      } catch (e) {
        assert.equal(e.message, "The child is not a Node");
      }
    });

    it("should throw if child belows to another tree", async function () {
      let root = initARootNode();
      let root2 = initARootNode();
      let dir1 = initRandomNode(D, secrez);
      let file1 = initRandomNode(F, secrez);

      root.add(dir1);
      dir1.add(file1);
      //
      // console.log(root.findChildById('tra$'))

      try {
        root2.getPathToChild(file1);
        assert.isTrue(false);
      } catch (e) {
        assert.equal(e.message, "The child does not below to this tree");
      }
    });
  });

  describe("#findDirectChildByName && #findChildById", async function () {
    beforeEach(async function () {
      await fs.emptyDir(rootDir);
      secrez = new Secrez();
      await secrez.init(rootDir);
      await secrez.signup(password, iterations);
    });

    it("should find a direct child by name and by id", async function () {
      let root = initARootNode();
      let dir1 = initRandomNode(D, secrez);
      let dir2 = initRandomNode(D, secrez);
      let file1 = initRandomNode(F, secrez);

      root.add(dir1);
      dir1.add(dir2);
      dir2.add(file1);
      assert.equal(dir1.findChildById(file1.id).getName(), file1.getName());
      assert.equal(
        dir2.findDirectChildByName(file1.getName()).getName(),
        file1.getName()
      );
    });

    it("should throw if looking for child of a file", async function () {
      let root = initARootNode();
      let dir1 = initRandomNode(D, secrez);
      let file1 = initRandomNode(F, secrez);
      root.add([file1, dir1]);

      try {
        file1.findChildById();
        assert.isTrue(false);
      } catch (e) {
        assert.equal(e.message, "A file does not have children");
      }

      try {
        file1.findDirectChildByName(dir1.getName());
        assert.isTrue(false);
      } catch (e) {
        assert.equal(e.message, "A file does not have children");
      }
    });

    it("should throw if looking for child of a file", async function () {
      let root = initARootNode();
      let dir1 = initRandomNode(D, secrez);
      let file1 = initRandomNode(F, secrez);
      root.add([file1, dir1]);

      try {
        dir1.findChildById();
        assert.isTrue(false);
      } catch (e) {
        assert.equal(e.message, "Id parameter is missing");
      }

      try {
        dir1.findDirectChildByName();
        assert.isTrue(false);
      } catch (e) {
        assert.equal(e.message, "Name parameter is missing");
      }
    });
  });
});
