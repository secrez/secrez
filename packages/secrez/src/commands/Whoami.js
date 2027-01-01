const chalk = require("chalk");
const { writeClipboard } = require("../utils/clipboard");
const { formatPublicKeyDetails } = require("../utils/publicKeyDetails");
const { writePublicKeyFile } = require("../utils/publicKeyFile");

class Whoami extends require("../Command") {
  setHelpAndCompletion() {
    this.cliConfig.completion.whoami = {
      _func: this.selfCompletion(this, {
        external: true,
      }),
      _self: this,
    };
    this.cliConfig.completion.help.whoami = true;
    this.optionDefinitions = [
      {
        name: "help",
        alias: "h",
        type: Boolean,
      },
      {
        name: "copy",
        alias: "c",
        type: Boolean,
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
      description: ["Show your Secrez public key"],
      examples: [
        "whoami",
        ["whoami -c", "copies your public key to the clipboard"],
        ["whoami --details", "lists the fields of your public key"],
        [
          "whoami -p me.key",
          "writes your public key to a file in the external directory",
        ],
      ],
    };
  }

  async whoami(options) {
    let result = {
      publicKey: this.secrez.getPublicKey(),
    };
    if (options.asIs) {
      return result;
    }
    if (options.path) {
      await writePublicKeyFile(this.externalFs, options.path, result.publicKey);
      this.Logger.reset(`Wrote your public key to ${options.path}`);
      return;
    }
    if (options.copy) {
      await writeClipboard(result.publicKey);
      this.Logger.reset("Copied your public key to the clipboard");
      return;
    }
    if (options.details) {
      this.Logger.reset(formatPublicKeyDetails(result.publicKey));
      return;
    }
    this.Logger.reset(chalk.grey("Public key: ") + result.publicKey);
  }

  async exec(options = {}) {
    if (options.help) {
      return this.showHelp();
    }
    try {
      this.validate(options);
      await this.whoami(options);
    } catch (e) {
      this.Logger.red(e.message);
    }
    await this.prompt.run();
  }
}

module.exports = Whoami;
