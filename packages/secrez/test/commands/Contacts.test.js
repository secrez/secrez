const chai = require("chai");
const assert = chai.assert;
const stdout = require("test-console").stdout;
const fs = require("fs-extra");
const path = require("path");
const MainPrompt = require("../../src/prompts/MainPromptMock");
const { assertConsole, noPrint, decolorize } = require("@secrez/test-helpers");

const { password, iterations } = require("../fixtures");

describe("#Contacts", function () {
  let prompt;
  let testDir = path.resolve(__dirname, "../../tmp/test");
  let rootDir = path.resolve(testDir, "secrez");
  let inspect, C;
  let publicKeys = {};

  let options = {
    container: rootDir,
    localDir: __dirname,
  };

  before(async function () {
    for (let i = 0; i < 5; i++) {
      await fs.emptyDir(testDir);
      prompt = new MainPrompt();
      await prompt.init(options);
      await prompt.secrez.signup(password, iterations);
      publicKeys["user" + i] = prompt.secrez.getPublicKey();
    }
  });

  beforeEach(async function () {
    await fs.emptyDir(testDir);
    prompt = new MainPrompt();
    await prompt.init(options);
    C = prompt.commands;
    await prompt.secrez.signup(password, iterations);
  });

  it("should return the help", async function () {
    inspect = stdout.inspect();
    await C.contacts.exec({ help: true });
    inspect.restore();
    let output = inspect.output.map((e) => decolorize(e));
    assert.isTrue(/-h, --help/.test(output[4]));
  });

  it("create a contacts", async function () {
    inspect = stdout.inspect();
    await C.contacts.exec({
      add: "user1",
      publicKey: publicKeys.user1,
    });
    inspect.restore();
    assertConsole(
      inspect,
      'The contact "user1" has been added to your trusted contacts'
    );
  });

  it("create contacts and get their public keys", async function () {
    await noPrint(
      C.contacts.exec({
        add: "user1",
        publicKey: publicKeys.user1,
      })
    );

    inspect = stdout.inspect();
    await C.contacts.exec({
      add: "user2",
      publicKey: publicKeys.user2,
    });
    inspect.restore();
    assertConsole(
      inspect,
      'The contact "user2" has been added to your trusted contacts'
    );

    inspect = stdout.inspect();
    await C.contacts.exec({
      show: "user1",
    });
    inspect.restore();
    assertConsole(inspect, ["user1", "public key: " + publicKeys.user1]);
  });

  it("should list contacts", async function () {
    await noPrint(
      C.contacts.contacts({
        add: "user1",
        publicKey: publicKeys.user1,
      })
    );

    await noPrint(
      C.contacts.exec({
        add: "user2",
        publicKey: publicKeys.user2,
      })
    );

    inspect = stdout.inspect();
    await C.contacts.exec({
      list: true,
    });
    inspect.restore();
    let output = inspect.output.map((e) => decolorize(e).replace(/ +/g, " "));
    assert.equal(output[0], "user1");
    assert.equal(output[1], "user2");
  });

  it("should update a contact", async function () {
    await C.contacts.contacts({
      add: "user1",
      publicKey: publicKeys.user1,
    });

    await C.contacts.contacts({
      update: "user1",
      publicKey: publicKeys.user2,
    });

    assert.equal((await C.contacts.list())[0][1].publicKey, publicKeys.user2);
  });

  it("should rename a contacts", async function () {
    await noPrint(
      C.contacts.exec({
        add: "user1",
        publicKey: publicKeys.user1,
      })
    );

    inspect = stdout.inspect();
    await C.contacts.exec({
      rename: ["user1", "contactsA"],
    });
    inspect.restore();
    assertConsole(inspect, 'The contact "user1" has been renamed "contactsA"');
  });

  it("should remove a contacts", async function () {
    await noPrint(
      C.contacts.exec({
        add: "user1",
        publicKey: publicKeys.user1,
      })
    );

    await noPrint(
      C.contacts.exec({
        add: "user2",
        publicKey: publicKeys.user2,
      })
    );

    inspect = stdout.inspect();
    await C.contacts.exec({
      delete: "user1",
    });
    inspect.restore();
    assertConsole(inspect, 'The contact "user1" has been deleted');

    inspect = stdout.inspect();
    await C.contacts.exec({
      list: true,
    });
    inspect.restore();
    let output = inspect.output.map((e) => decolorize(e).replace(/ +/g, " "));
    assert.equal(output.length, 1);
  });

  it("should throw if there are errors", async function () {
    await noPrint(
      C.contacts.exec({
        add: "user1",
        publicKey: publicKeys.user1,
      })
    );

    await noPrint(
      C.contacts.exec({
        add: "user2",
        publicKey: publicKeys.user2,
      })
    );

    inspect = stdout.inspect();
    await C.contacts.exec({
      delete: "karl",
    });
    inspect.restore();
    assertConsole(inspect, 'A contact named "karl" does not exist');

    inspect = stdout.inspect();
    await C.contacts.exec({
      rename: ["karl", "john"],
    });
    inspect.restore();
    assertConsole(inspect, 'A contact named "karl" does not exist');

    inspect = stdout.inspect();
    await C.contacts.exec({
      rename: ["user1", "user2"],
    });
    inspect.restore();
    assertConsole(inspect, 'A contact named "user2" already exists');

    inspect = stdout.inspect();
    await C.contacts.exec({
      add: "some",
      publicKey:
        "fhdh1ZvbspPoxJvYA144qseeDvz8rzmhmYgZxtg0FvgFqEzWN4cbUBgCkn29cE3GwJPvj6vsqno8MGom",
    });
    inspect.restore();
    assertConsole(inspect, "The public key is not a valid one");

    inspect = stdout.inspect();
    await C.contacts.exec({
      show: "john",
    });
    inspect.restore();
    assertConsole(
      inspect,
      'A contact named "john" is not in your trusted circle'
    );

    inspect = stdout.inspect();
    await C.contacts.exec({
      add: "user2",
      publicKey: publicKeys.user0,
    });
    inspect.restore();
    assertConsole(inspect, 'A contact named "user2" already exists');

    inspect = stdout.inspect();
    await C.contacts.exec({
      add: "contacts3",
      publicKey: publicKeys.user2,
    });
    inspect.restore();
    assertConsole(
      inspect,
      'The contact "user2" is already associated to this public key'
    );
  });

  it("should show details, copy, and read or write a key file", async function () {
    await noPrint(
      C.contacts.exec({
        add: "user1",
        publicKey: publicKeys.user1,
      })
    );

    inspect = stdout.inspect();
    await C.contacts.exec({
      show: "user1",
      details: true,
    });
    inspect.restore();
    let output = inspect.output.map((e) => decolorize(e)).join("\n");
    assert.isTrue(/checksum:/.test(output));

    const keyPath = path.join(testDir, "user1.key");
    inspect = stdout.inspect();
    await C.contacts.exec({
      copy: "user1",
      path: keyPath,
    });
    inspect.restore();
    assertConsole(inspect, "Wrote user1's public key to " + keyPath);
    assert.equal((await fs.readFile(keyPath, "utf8")).trim(), publicKeys.user1);

    const user2Key = path.join(testDir, "user2.key");
    const user3Key = path.join(testDir, "user3.key");
    await fs.writeFile(user2Key, publicKeys.user2 + "\n");
    inspect = stdout.inspect();
    await C.contacts.exec({
      add: "user2",
      path: user2Key,
    });
    inspect.restore();
    assertConsole(
      inspect,
      'The contact "user2" has been added to your trusted contacts'
    );

    await fs.writeFile(user3Key, publicKeys.user3 + "\n");
    inspect = stdout.inspect();
    await C.contacts.exec({
      update: "user2",
      path: user3Key,
    });
    inspect.restore();
    assertConsole(inspect, 'The contact "user2" has been updated');

    inspect = stdout.inspect();
    await C.contacts.exec({
      copy: "user1",
      path: keyPath,
    });
    inspect.restore();
    assertConsole(inspect, `File "${keyPath}" already exists`);

    inspect = stdout.inspect();
    await C.contacts.exec({
      add: "user4",
      path: "missing.key",
    });
    inspect.restore();
    assertConsole(inspect, 'File "missing.key" does not exist');

    inspect = stdout.inspect();
    await C.contacts.exec({
      details: true,
    });
    inspect.restore();
    assertConsole(
      inspect,
      'Use "contacts -s <name> --details" to list the key fields'
    );

    inspect = stdout.inspect();
    await C.contacts.exec({
      path: "user1.key",
    });
    inspect.restore();
    assertConsole(
      inspect,
      'Use "contacts -a <name> -p <path>", "contacts -u <name> -p <path>", or "contacts -c <name> -p <path>"'
    );

    inspect = stdout.inspect();
    await C.contacts.exec({
      copy: "user1",
    });
    inspect.restore();
    output = inspect.output.map((e) => decolorize(e)).join("\n");
    assert.isTrue(
      /Copied user1's public key to the clipboard/.test(output) ||
        /Clipboard is not available/.test(output) ||
        /headless/i.test(output)
    );

    assert.deepEqual(C.contacts.completeContactNames("us", "show"), [
      "user1",
      "user2",
    ]);
    assert.deepEqual(
      C.contacts.completeContactNames(["user1", "us"], "rename"),
      []
    );
  });

  it("should say when the contact list is empty", async function () {
    inspect = stdout.inspect();
    await C.contacts.exec({
      list: true,
    });
    inspect.restore();
    assertConsole(inspect, "No contacts found");
  });
});
