const readline = require("readline");
const Crypto = require("@secrez/crypto");
const ChatSession = require("@secrez/chat");
const ContactManager = require("../utils/ContactManager");

class Chat extends require("../Command") {
  setHelpAndCompletion() {
    this.cliConfig.completion.chat = {
      _func: this.selfCompletion(this),
      _self: this,
    };
    this.cliConfig.completion.help.chat = true;
    this.optionDefinitions = [
      {
        name: "help",
        alias: "h",
        type: Boolean,
      },
      {
        name: "listen",
        alias: "l",
        type: Boolean,
      },
      {
        name: "args",
        defaultOption: true,
        multiple: true,
        type: String,
        completionType: "contact",
      },
    ];
  }

  help() {
    return {
      description: ["Chats with one contact."],
      examples: [
        [
          "chat -l bob",
          "listens and prints the address. Tell Bob that address outside Secrez",
        ],
        ["chat bob 192.168.1.20:7777", "calls Bob at that address"],
      ],
    };
  }

  contactIdentity(name) {
    if (!this.contactManager) {
      this.contactManager = new ContactManager(this.secrez.cache);
    }
    const contact = this.contactManager.get(name);
    if (!contact) {
      throw new Error(`A contact named "${name}" does not exist`);
    }
    const { publicKey } = JSON.parse(contact.content);
    if (!Crypto.isExchangePublicKey(publicKey)) {
      throw new Error("Update this contact's public key before chatting");
    }
    return publicKey;
  }

  createChat(peerIdentity) {
    const identity = this.secrez.getPublicKey();
    if (!Crypto.isExchangePublicKey(identity)) {
      throw new Error("Update this account before chatting");
    }
    return new ChatSession({
      identity,
      sign: (message) => this.secrez.signExport(message),
      allowed: [peerIdentity],
    });
  }

  showLine(rl, text) {
    if (!rl || !process.stdout.isTTY) {
      console.log(text);
      return;
    }
    const draft = rl.line || "";
    readline.clearLine(process.stdout, 0);
    readline.cursorTo(process.stdout, 0);
    console.log(text);
    rl.prompt(true);
    if (draft) {
      rl.write(draft);
    }
  }

  runChat(session, contactName, readlineFactory) {
    const rl = readlineFactory
      ? readlineFactory()
      : readline.createInterface({
          input: process.stdin,
          output: process.stdout,
          prompt: "",
        });
    session.onMessage = (text) => {
      this.showLine(rl, contactName + ": " + text);
    };
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) {
          return;
        }
        done = true;
        session.close();
        if (rl.close) {
          rl.close();
        }
        resolve();
      };
      session.onClose = () => finish();
      rl.on("line", (line) => {
        if (line === ".q") {
          finish();
          return;
        }
        console.log("me: " + line);
        session.send(line);
      });
      rl.on("close", () => finish());
      rl.on("SIGINT", () => finish());
      if (rl.prompt) {
        rl.prompt();
      }
    });
  }

  async chat(options = {}, readlineFactory) {
    const args = options.args || [];
    const contactName = args[0];
    if (!contactName) {
      throw new Error("Missing contact");
    }
    if (options.listen && args[1]) {
      throw new Error("chat -l takes only the contact");
    }
    if (!options.listen && !args[1]) {
      throw new Error("Missing address");
    }
    const peerIdentity = this.contactIdentity(contactName);
    const chat = this.createChat(peerIdentity);
    let session;
    if (options.listen) {
      const listening = await chat.listen();
      this.Logger.reset("Listening on " + listening.host + ":" + listening.port);
      session = await listening.session;
    } else {
      session = await chat.call({
        identity: peerIdentity,
        hostPort: args[1],
      });
    }
    const previous = process.listeners("SIGINT").slice();
    process.removeAllListeners("SIGINT");
    try {
      await this.runChat(session, contactName, readlineFactory);
    } finally {
      process.removeAllListeners("SIGINT");
      for (const listener of previous) {
        process.on("SIGINT", listener);
      }
      session.close();
    }
  }

  async exec(options = {}) {
    if (options.help) {
      return this.showHelp();
    }
    try {
      this.validate(options);
      await this.chat(options);
    } catch (e) {
      this.Logger.red(e.message);
    }
    await this.prompt.run();
  }
}

module.exports = Chat;
