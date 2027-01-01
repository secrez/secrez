const Crypto = require("@secrez/crypto");
const chalk = require("chalk");
const ContactManager = require("../utils/ContactManager");
const { writeClipboard } = require("../utils/clipboard");
const { formatPublicKeyDetails } = require("../utils/publicKeyDetails");
const {
  readPublicKeyFile,
  writePublicKeyFile,
} = require("../utils/publicKeyFile");

function normalizePublicKey(value) {
  return String(value || "")
    .trim()
    .replace(/^public key:\s*/i, "")
    .replace(/\s+/g, "");
}

class Contacts extends require("../Command") {
  setHelpAndCompletion() {
    this.cliConfig.completion.contacts = {
      _func: this.selfCompletion(this, {
        external: true,
      }),
      _self: this,
    };
    this.cliConfig.completion.help.contacts = true;
    this.optionDefinitions = [
      {
        name: "help",
        alias: "h",
        type: Boolean,
      },
      {
        name: "list",
        alias: "l",
        type: Boolean,
        default: true,
      },
      {
        name: "add",
        alias: "a",
        type: String,
      },
      {
        name: "update",
        alias: "u",
        type: String,
        completionType: "contact",
        isCompletable: true,
      },
      {
        name: "delete",
        alias: "d",
        type: String,
        completionType: "contact",
        isCompletable: true,
      },
      {
        name: "rename",
        alias: "r",
        type: String,
        multiple: true,
        completionType: "contact",
        isCompletable: true,
      },
      {
        name: "show",
        alias: "s",
        type: String,
        completionType: "contact",
        isCompletable: true,
      },
      {
        name: "copy",
        alias: "c",
        type: String,
        completionType: "contact",
        isCompletable: true,
      },
      {
        name: "details",
        type: Boolean,
      },
      {
        name: "path",
        completionType: "file",
        alias: "p",
        type: String,
        isCompletable: true,
      },
    ];
  }

  help() {
    return {
      description: ["Manages your contacts"],
      examples: [
        [
          "contacts -a pan",
          "adds a new trusted contact pan, asking for his public key",
        ],
        [
          "contacts -a pan -p pan.key",
          "adds pan reading the public key from a file in the external directory",
        ],
        ["contacts -u pan", "updates a contact"],
        [
          "contacts -u pan -p pan.key",
          "updates pan reading the public key from a file in the external directory",
        ],
        ["contacts -s pan", "returns pan's public key"],
        ["contacts -s pan --details", "lists the fields of pan's public key"],
        ["contacts -c pan", "copies pan's public key to the clipboard"],
        [
          "contacts -c pan -p pan.key",
          "writes pan's public key to a file in the external directory",
        ],
        ["contacts -d ema", "deletes ema's data"],
        ["contacts -r ema joe", "renames ema"],
        ["contacts", "lists the contact names"],
      ],
    };
  }

  async createContact(options) {
    const { name } = options;
    if (options.update) {
      await this.contactManager.remove(name);
    }
    await this.contactManager.create({
      name,
      publicKey: options.publicKey,
    });
  }

  async add(options) {
    let name = (options.name = options.add);
    let existingDataIfSo = this.contactManager.get(name);
    if (existingDataIfSo) {
      throw new Error(`A contact named "${name}" already exists`);
    }
    let publicKey;
    if (options.path) {
      publicKey = await readPublicKeyFile(this.externalFs, options.path);
    } else if (process.env.NODE_ENV === "test") {
      publicKey = options.publicKey;
    } else {
      publicKey = await this.useInput({
        name: "public key",
        message: `Paste ${name}'s public key`,
        type: "password",
        submitOnPaste: true,
      });
      if (!publicKey) {
        throw new Error("Operation canceled");
      }
    }
    publicKey = normalizePublicKey(publicKey);
    if (!Crypto.isValidSecrezPublicKey(publicKey)) {
      throw new Error("The public key is not a valid one");
    }
    this.checkIfAlreadyExists(name, publicKey);
    await this.createContact(Object.assign(options, { publicKey }));
    return `The contact "${name}" has been added to your trusted contacts`;
  }

  checkIfAlreadyExists(name, publicKey, updating = false) {
    let allContacts = this.contactManager.get();
    for (let contact in allContacts) {
      let content = JSON.parse(allContacts[contact].content);
      if (contact !== name) {
        if (publicKey && content.publicKey === publicKey) {
          throw new Error(
            `The contact "${contact}" is already associated to this public key`
          );
        }
      } else if (!updating && content.publicKey !== publicKey) {
        throw new Error(
          `"${contact}" is associated to a different public key. Verify your contact, please`
        );
      }
    }
  }

  async update(options) {
    let name = (options.name = options.update);
    let existingDataIfSo = this.contactManager.get(name);
    if (!existingDataIfSo) {
      throw new Error("Contact not found");
    }
    let publicKey;
    if (options.path) {
      publicKey = await readPublicKeyFile(this.externalFs, options.path);
    } else if (process.env.NODE_ENV === "test") {
      publicKey = options.publicKey;
    } else {
      publicKey = await this.useInput({
        name: "public key",
        message: `Paste ${name}'s public key`,
        type: "password",
        submitOnPaste: true,
      });
      if (!publicKey) {
        throw new Error("Operation canceled");
      }
    }
    if (!publicKey) {
      publicKey = JSON.parse(existingDataIfSo.content).publicKey;
    }
    publicKey = normalizePublicKey(publicKey);
    if (!Crypto.isValidSecrezPublicKey(publicKey)) {
      throw new Error("The public key is not a valid one");
    }
    this.checkIfAlreadyExists(name, publicKey, true);
    if (existingDataIfSo) {
      await this.contactManager.remove(name);
    }
    await this.createContact(Object.assign(options, { publicKey }));
    return `The contact "${name}" has been updated`;
  }

  async rename(options) {
    let [existentName, newName] = options.rename;
    if (!this.contactManager.get(existentName)) {
      throw new Error(`A contact named "${existentName}" does not exist`);
    }
    if (this.contactManager.get(newName)) {
      throw new Error(`A contact named "${newName}" already exists`);
    }
    let error = this.contactManager.validateName(newName);
    if (error) {
      throw new Error(error);
    }
    if (await this.contactManager.rename(existentName, newName)) {
      return chalk.grey(
        `The contact "${existentName}" has been renamed "${newName}"`
      );
    } else {
      throw new Error(`Could not rename "${existentName}"`);
    }
  }

  async delete(options) {
    let existentContact = options.delete;
    if (!this.contactManager.get(existentContact)) {
      throw new Error(`A contact named "${existentContact}" does not exist`);
    }
    if (await this.contactManager.remove(existentContact)) {
      return chalk.grey(`The contact "${existentContact}" has been deleted`);
    } else {
      throw new Error(`Could not delete "${existentContact}"`);
    }
  }

  async list(options) {
    let list = [];
    let contacts = this.contactManager.get();
    for (let contact in contacts) {
      let content = JSON.parse(contacts[contact].content);
      list.push([contact, content]);
    }
    return list;
  }

  formatContact(l) {
    return [
      chalk.bold(l[0]),
      "\n",
      chalk.grey("public key: "),
      l[1].publicKey,
    ].join("");
  }

  formatContactDetails(l) {
    return [chalk.bold(l[0]), formatPublicKeyDetails(l[1].publicKey)].join(
      "\n"
    );
  }

  async copyPublicKey(options) {
    let contact = options.copy;
    let content = ((await this.contactManager.get()[contact]) || {}).content;
    if (!content) {
      throw new Error(
        `A contact named "${contact}" is not in your trusted circle`
      );
    }
    content = JSON.parse(content);
    if (options.path) {
      await writePublicKeyFile(
        this.externalFs,
        options.path,
        content.publicKey
      );
      return `Wrote ${contact}'s public key to ${options.path}`;
    }
    await writeClipboard(content.publicKey);
    return `Copied ${contact}'s public key to the clipboard`;
  }

  async show(options) {
    let contact = options.show;
    let content = ((await this.contactManager.get()[contact]) || {}).content;
    if (!content) {
      throw new Error(
        `A contact named "${contact}" is not in your trusted circle`
      );
    }
    content = JSON.parse(content);
    if (options.asIs) {
      return Object.assign(content, { contact });
    }
    if (options.details) {
      return this.formatContactDetails([contact, content]);
    }
    return this.formatContact([contact, content]);
  }

  async contacts(options) {
    if (!this.contactManager) {
      this.contactManager = new ContactManager(this.secrez.cache);
    }
    if (options.copy) {
      return this.copyPublicKey(options);
    } else if (options.list) {
      let contacts = await this.list(options);
      if (options.asIs) {
        return contacts;
      }
      if (contacts.length) {
        return contacts.map((contact) => chalk.bold(contact[0]));
      } else {
        return "No contacts found";
      }
    } else if (options.add) {
      return this.add(options);
    } else if (options.update) {
      return this.update(options);
    } else if (options.show) {
      return this.show(options);
    } else if (options.rename) {
      return this.rename(options);
    } else if (options.delete) {
      return this.delete(options);
    } else {
      throw new Error('Missing parameters. Run "contacts -h" to see examples.');
    }
  }

  async exec(options = {}) {
    if (options.help) {
      return this.showHelp();
    }
    try {
      if (!Object.keys(options).length) {
        options.list = true;
      }
      this.validate(options);
      if (options.details && !options.show) {
        throw new Error(
          'Use "contacts -s <name> --details" to list the key fields'
        );
      }
      if (options.path && !options.add && !options.update && !options.copy) {
        throw new Error(
          'Use "contacts -a <name> -p <path>", "contacts -u <name> -p <path>", or "contacts -c <name> -p <path>"'
        );
      }

      // Check for git conflicts before adding/updating/deleting contacts
      if (options.add || options.update || options.delete || options.rename) {
        const shouldProceed = await this.checkGitConflictsBeforeOperation();
        if (!shouldProceed) {
          await this.prompt.run();
          return;
        }
      }

      let result = await this.contacts(options);
      if (!Array.isArray(result)) {
        result = [result];
      }
      for (let r of result) {
        this.Logger.reset(r);
      }
    } catch (e) {
      // console.log(e)
      this.Logger.red(e.message);
    }
    await this.prompt.run();
  }
}

module.exports = Contacts;
