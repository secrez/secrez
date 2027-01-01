const chai = require("chai");
const assert = chai.assert;
const stdout = require("test-console").stdout;

const fs = require("fs-extra");
const path = require("path");
const Crypto = require("@secrez/crypto");
const MainPrompt = require("../../src/prompts/MainPromptMock");
const { decolorize } = require("@secrez/test-helpers");

const { password, iterations } = require("../fixtures");

describe("#Chat", function () {
  let prompt;
  let rootDir = path.resolve(__dirname, "../../tmp/test/.secrez");
  let C;

  const options = {
    container: rootDir,
    localDir: __dirname,
  };

  beforeEach(async function () {
    await fs.emptyDir(path.resolve(__dirname, "../../tmp/test"));
    prompt = new MainPrompt();
    await prompt.init(options);
    await prompt.secrez.signup(password, iterations);
    await prompt.internalFs.init();
    C = prompt.commands;
  });

  function oldPublicKey() {
    const box = Crypto.generateBoxKeyPair();
    const sign = Crypto.generateSignatureKeyPair();
    return (
      Crypto.bs64.encode(box.publicKey) +
      "$" +
      Crypto.bs64.encode(sign.publicKey)
    );
  }

  it("should return the help", async function () {
    const inspect = stdout.inspect();
    await C.chat.exec({ help: true });
    inspect.restore();
    const output = inspect.output.map((e) => decolorize(e));
    assert.isTrue(/-h, --help/.test(output[4]));
  });

  it("should stop when the contact still has the old public key", async function () {
    process.env.NODE_ENV = "test";
    await C.contacts.exec({
      add: "bob",
      publicKey: oldPublicKey(),
    });
    const inspect = stdout.inspect();
    await C.chat.exec({ listen: true, args: ["bob"] });
    inspect.restore();
    const output = inspect.output.map((e) => decolorize(e)).join("");
    assert.isTrue(/Update this contact's public key before chatting/.test(output));
  });

  it("should print the local contact name and keep me off the wire", async function () {
    const sent = [];
    const session = {
      send(text) {
        sent.push(text);
      },
      close() {},
      onMessage: null,
    };
    const rl = {
      line: "",
      handlers: {},
      on(event, cb) {
        this.handlers[event] = cb;
      },
      prompt() {},
      close() {
        if (this.handlers.close) {
          this.handlers.close();
        }
      },
    };
    const inspect = stdout.inspect();
    const running = C.chat.runChat(session, "bob", () => rl);
    session.onMessage("Ciao sono stato al mare.");
    rl.handlers.line("Mi fa piacere.");
    rl.handlers.line(".q");
    await running;
    inspect.restore();
    const output = inspect.output.map((e) => decolorize(e)).join("");
    assert.isTrue(/bob: Ciao sono stato al mare\./.test(output));
    assert.isTrue(/me: Mi fa piacere\./.test(output));
    assert.deepEqual(sent, ["Mi fa piacere."]);
  });

  it("should return the prompt after .q", async function () {
    await C.contacts.exec({
      add: "bob",
      publicKey: prompt.secrez.getPublicKey(),
    });
    let ran = false;
    prompt.run = async () => {
      ran = true;
    };
    C.chat.chat = async function () {
      const session = {
        send() {},
        close() {},
        onMessage: null,
      };
      const rl = {
        line: "",
        handlers: {},
        on(event, cb) {
          this.handlers[event] = cb;
        },
        prompt() {},
        close() {
          if (this.handlers.close) {
            this.handlers.close();
          }
        },
      };
      const running = this.runChat(session, "bob", () => rl);
      rl.handlers.line(".q");
      await running;
    };
    await C.chat.exec({ listen: true, args: ["bob"] });
    assert.isTrue(ran);
  });
});
