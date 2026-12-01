const chai = require("chai");
const assert = chai.assert;
const stdout = require("test-console").stdout;
const { yamlParse } = require("@secrez/utils");

const fs = require("fs-extra");
const path = require("path");
const MainPrompt = require("../../src/prompts/MainPromptMock");
const { assertConsole, noPrint, decolorize } = require("@secrez/test-helpers");

const { password, iterations } = require("../fixtures");

describe("#Touch", function () {
  let prompt;
  let rootDir = path.resolve(__dirname, "../../tmp/test/.secrez");
  let inspect, C;

  let options = {
    container: rootDir,
    localDir: __dirname,
  };

  beforeEach(async function () {
    await fs.emptyDir(path.resolve(__dirname, "../../tmp/test"));
    prompt = new MainPrompt();
    await prompt.init(options);
    C = prompt.commands;
    await prompt.secrez.signup(password, iterations);
    await prompt.internalFs.init();
  });

  it("should return the help", async function () {
    inspect = stdout.inspect();
    await C.touch.exec({ help: true });
    inspect.restore();
    let output = inspect.output.map((e) => decolorize(e));
    assert.isTrue(/-h, --help/.test(output[6]));
  });

  it("should create a file", async function () {
    await noPrint(
      C.touch.exec({
        path: "/folder2/file1",
      })
    );

    assert.equal(
      prompt.internalFs.tree.root.getChildFromPath("/folder2/file1").type,
      prompt.secrez.config.types.TEXT
    );

    await noPrint(
      C.touch.exec({
        path: "/folder2/file1",
      })
    );

    let names = [];
    let children =
      prompt.internalFs.tree.root.getChildFromPath("/folder2").children;
    for (let id in children) {
      names.push(children[id].getPath());
    }
    names.sort();

    assert.deepEqual(names, ["/folder2/file1", "/folder2/file1.2"]);
  });

  it("should keep numbering past the second file", async function () {
    await noPrint(C.touch.exec({ path: "/algo", content: "first" }));
    await noPrint(C.touch.exec({ path: "/algo", content: "second" }));
    inspect = stdout.inspect();
    await C.touch.exec({ path: "/algo", content: "third" });
    inspect.restore();
    assertConsole(inspect, ['New file "/algo.3" created.']);

    let root = prompt.internalFs.tree.root;
    assert.equal(root.getChildFromPath("/algo").getContent(), "first");
    assert.equal(root.getChildFromPath("/algo.2").getContent(), "second");
    assert.equal(root.getChildFromPath("/algo.3").getContent(), "third");
  });

  it("should number a new version before the extension", async function () {
    await noPrint(C.touch.exec({ path: "/notes/cico.yml", content: "a: 1" }));
    inspect = stdout.inspect();
    await C.touch.exec({ path: "/notes/cico.yml", content: "a: 2" });
    inspect.restore();
    assertConsole(inspect, ['New file "/notes/cico.2.yml" created.']);
    assert.equal(
      prompt.internalFs.tree.root
        .getChildFromPath("/notes/cico.yml")
        .getContent(),
      "a: 1"
    );
    assert.equal(
      prompt.internalFs.tree.root
        .getChildFromPath("/notes/cico.2.yml")
        .getContent(),
      "a: 2"
    );
  });

  it("should store typed content and ignore -c when -w is set", async function () {
    C.touch.useInput = async () => "typed secret";
    await noPrint(
      C.touch.exec({
        path: "/sample.txt",
        waitForContent: true,
        content: "ignored",
      })
    );
    assert.equal(
      prompt.internalFs.tree.root.getChildFromPath("/sample.txt").getContent(),
      "typed secret"
    );
  });

  it("should prefer a hidden prompt over -w and -c", async function () {
    let asked = [];
    C.touch.useInput = async (options) => {
      asked.push(options.type);
      return "hidden";
    };
    await noPrint(
      C.touch.exec({
        path: "/walletPassword",
        notVisibleContent: true,
        waitForContent: true,
        content: "ignored",
      })
    );
    assert.deepEqual(asked, ["password"]);
    assert.equal(
      prompt.internalFs.tree.root
        .getChildFromPath("/walletPassword")
        .getContent(),
      "hidden"
    );
  });

  it("should cancel when the content prompt is dismissed", async function () {
    C.touch.useInput = async () => undefined;
    inspect = stdout.inspect();
    await C.touch.exec({
      path: "/sample.txt",
      waitForContent: true,
    });
    inspect.restore();
    assertConsole(inspect, ["Command canceled"]);
    assert.throws(() =>
      prompt.internalFs.tree.root.getChildFromPath("/sample.txt")
    );
  });

  it("should create a file with content", async function () {
    let p = "/folder2/file1";
    let content = "Password: eh3h447d743yh4r";
    await noPrint(
      C.touch.exec({
        path: p,
        content,
      })
    );

    assert.equal(
      prompt.internalFs.tree.root.getChildFromPath(p).getContent(),
      content
    );
  });

  it("should duplicate a file", async function () {
    let p = "/folder2/file1";
    let content = "Password: eh3h447d743yh4r";
    await noPrint(
      C.touch.exec({
        path: p,
        content,
      })
    );

    assert.equal(
      prompt.internalFs.tree.root.getChildFromPath(p).getContent(),
      content
    );

    await noPrint(
      C.touch.exec({
        path: "/folder2/file2",
        from: p,
      })
    );
    assert.equal(
      prompt.internalFs.tree.root
        .getChildFromPath("/folder2/file2")
        .getContent(),
      content
    );
  });

  it("should throw if trying to duplicate a non existing file", async function () {
    inspect = stdout.inspect();

    await C.touch.exec({
      path: "/folder2/file2",
      from: "/folder2/file1",
    });
    inspect.restore();
    assertConsole(inspect, 'File "/folder2/file1" not found.');
  });

  it("should throw if trying to duplicate a folder", async function () {
    await noPrint(
      C.mkdir.mkdir({
        path: "/folder2/folder3",
      })
    );

    inspect = stdout.inspect();

    await C.touch.exec({
      path: "/folder2/file2",
      from: "/folder2/folder3",
    });
    inspect.restore();
    assertConsole(inspect, '"/folder2/folder3" is not a file.');
  });

  it("should throw if trying to create a child of a file", async function () {
    await noPrint(
      C.touch.exec({
        path: "/folder/file1",
      })
    );

    inspect = stdout.inspect();
    await C.touch.exec({
      path: "/folder/file1/file2",
    });
    inspect.restore();
    assertConsole(inspect, "The entry does not represent a folder");
  });

  it("should throw if wrong parameters", async function () {
    inspect = stdout.inspect();
    await C.touch.exec({});
    inspect.restore();
    assertConsole(inspect, "A valid path is required");

    inspect = stdout.inspect();
    await C.touch.exec({
      path: {},
    });
    inspect.restore();
    assertConsole(inspect, "A valid path is required");

    await noPrint(
      C.touch.exec({
        path: "/file",
      })
    );

    inspect = stdout.inspect();
    await C.touch.exec({
      path: "/file",
    });
    inspect.restore();
    assertConsole(inspect, ['New file "/file.2" created.']);

    inspect = stdout.inspect();
    await C.touch.exec({
      path: "/fil|<e",
    });
    inspect.restore();
    assertConsole(inspect, "A filename cannot contain \\/><|:&?*^$ chars.");
  });

  it("should create a file and generate a wallet", async function () {
    let p = "/folder2/file1";
    inspect = stdout.inspect();
    await C.touch.exec({
      path: p,
      generateWallet: true,
    });
    inspect.restore();
    assertConsole(inspect, 'New file "/folder2/file1" created.');
    const content = yamlParse(
      prompt.internalFs.tree.root.getChildFromPath(p).getContent()
    );
    assert.isTrue(content.hasOwnProperty("private_key"));
    assert.isTrue(content.hasOwnProperty("address"));
    assert.isTrue(/^0x[0-9a-fA-F]{40}$/.test(content.address));
  });

  it("should generate 5 prefixed wallet", async function () {
    let p = "/folder2/file1";
    inspect = stdout.inspect();
    await C.touch.exec({
      path: p,
      generateWallet: true,
      amount: 5,
      prefix: "test",
    });
    inspect.restore();
    assertConsole(inspect, 'New file "/folder2/file1" created.');
    const content = yamlParse(
      prompt.internalFs.tree.root.getChildFromPath(p).getContent()
    );
    for (let i = 1; i <= 5; i++) {
      let k = i === 1 ? "" : i;
      assert.isTrue(content.hasOwnProperty(`test_private_key${k}`));
      assert.isTrue(content.hasOwnProperty(`test_address${k}`));
      assert.isTrue(/^0x[0-9a-fA-F]{40}$/.test(content[`test_address${k}`]));
    }
  });

  it("should generate a wallet with mnemonic and 2 keys", async function () {
    let p = "/folder2/file1";
    inspect = stdout.inspect();
    await C.touch.exec({
      path: p,
      generateWallet: true,
      includeMnemonic: true,
      amount: 2,
    });
    inspect.restore();
    assertConsole(inspect, 'New file "/folder2/file1" created.');
    const content = yamlParse(
      prompt.internalFs.tree.root.getChildFromPath(p).getContent()
    );
    assert.isTrue(content.hasOwnProperty("private_key"));
    assert.isTrue(content.hasOwnProperty("address2"));
    assert.isTrue(content.mnemonic.split(" ").length === 12);
    assert.equal(content.derived_path, "m/44'/60'/0'/0");
  });

  it("should create a yaml card for a field on a path without extension", async function () {
    inspect = stdout.inspect();
    await C.touch.exec({
      path: "/gilbert",
      field: "name",
      content: "Albert Goose",
    });
    inspect.restore();
    assertConsole(inspect, ['New file "/gilbert.yaml" created.']);
    let card = yamlParse(
      prompt.internalFs.tree.root.getChildFromPath("/gilbert.yaml").getContent()
    );
    assert.strictEqual(card.name, "Albert Goose");
    assert.throws(() =>
      prompt.internalFs.tree.root.getChildFromPath("/gilbert")
    );
  });

  it("should add a missing field and leave an existing one untouched", async function () {
    await noPrint(
      C.touch.exec({
        path: "/gilbert",
        field: "name",
        content: "Albert Goose",
      })
    );

    inspect = stdout.inspect();
    await C.touch.exec({
      path: "/gilbert.yaml",
      field: "city",
      content: "Gooseville",
    });
    inspect.restore();
    assertConsole(inspect, ['Added field "city" to "/gilbert.yaml".']);

    inspect = stdout.inspect();
    await C.touch.exec({
      path: "/gilbert",
      field: "name",
      content: "Someone Else",
    });
    inspect.restore();
    assertConsole(inspect, ['Field "name" already exists in "/gilbert.yaml".']);

    let card = yamlParse(
      prompt.internalFs.tree.root.getChildFromPath("/gilbert.yaml").getContent()
    );
    assert.strictEqual(card.name, "Albert Goose");
    assert.strictEqual(card.city, "Gooseville");
    assert.throws(() =>
      prompt.internalFs.tree.root.getChildFromPath("/gilbert.2.yaml")
    );
  });

  it("should keep a .yml extension and store digit-like values as strings", async function () {
    await noPrint(
      C.touch.exec({
        path: "/notes/cico.yml",
        field: "code",
        content: "0002",
      })
    );
    let card = yamlParse(
      prompt.internalFs.tree.root
        .getChildFromPath("/notes/cico.yml")
        .getContent()
    );
    assert.strictEqual(card.code, "0002");
  });

  it("should reject a field on a non-yaml path", async function () {
    inspect = stdout.inspect();
    await C.touch.exec({
      path: "/notes.txt",
      field: "name",
      content: "Albert Goose",
    });
    inspect.restore();
    assertConsole(
      inspect,
      'The "--field (-f)" option applies only to .yml / .yaml card files.'
    );
    assert.throws(() =>
      prompt.internalFs.tree.root.getChildFromPath("/notes.txt")
    );
  });

  it("should reject an empty field name", async function () {
    inspect = stdout.inspect();
    await C.touch.exec({
      path: "/gilbert",
      field: "   ",
      content: "Albert Goose",
    });
    inspect.restore();
    assertConsole(
      inspect,
      'If you pass "--field (-f)", it must be a non-empty name.'
    );
  });

  it("should not change a malformed yaml card", async function () {
    await noPrint(
      C.touch.exec({
        path: "/broken.yaml",
        content: ":\n:",
      })
    );
    inspect = stdout.inspect();
    await C.touch.exec({
      path: "/broken.yaml",
      field: "name",
      content: "Albert Goose",
    });
    inspect.restore();
    assertConsole(inspect, "The yaml file exists but it is malformed.");
    assert.equal(
      prompt.internalFs.tree.root.getChildFromPath("/broken.yaml").getContent(),
      ":\n:"
    );
  });
});
