const { ConfigUtils } = require("@secrez/core");

const chalk = require("chalk");

class Conf extends require("../Command") {
  setHelpAndCompletion() {
    this.cliConfig.completion.conf = {
      _self: this,
    };
    this.cliConfig.completion.help.conf = true;
    this.optionDefinitions = [
      {
        name: "help",
        alias: "h",
        type: Boolean,
      },
      {
        name: "show",
        alias: "s",
        type: Boolean,
      },
      {
        name: "new-password",
        type: Boolean,
      },
      {
        name: "otp",
        type: Boolean,
      },
      {
        name: "number",
        alias: "n",
        type: Number,
      },
      {
        name: "list",
        alias: "l",
        type: Boolean,
      },
    ];
  }

  help() {
    return {
      description: [
        "Shows the configuration, changes the master password, and manages one-time codes.",
      ],
      examples: [
        ["conf -s", "shows the general settings"],
        ["conf --new-password", "changes your password"],
        ["conf --otp -n 8", "creates 8 one-time codes of 10 letters each"],
        ["conf --otp -l", "lists the one-time codes that have not been used"],
      ],
    };
  }

  async showConf(options) {
    this.Logger.reset(chalk.grey("Container: ") + this.secrez.config.container);
    const data = this.secrez.getConf().data;
    if ((data.version === 4 || data.version === 5) && data.kdf) {
      this.Logger.reset(
        chalk.grey("KDF: ") +
          `${data.kdf.name} N=${data.kdf.N} r=${data.kdf.r} p=${data.kdf.p}`
      );
      return;
    }
    const env = await ConfigUtils.getEnv(this.secrez.config);
    this.Logger.reset(
      chalk.grey("Number of iterations: ") +
        (env.iterations || chalk.yellow("-- not saved locally --"))
    );
  }

  async saveAndOverwrite(p, spec, content, message) {
    try {
      await this.prompt.commands.rm.rm({
        path: p,
      });
    } catch (e) {}
    let node = await this.prompt.commands.touch.touch({
      path: p,
      content,
      versionIfExists: true,
    });
    this.Logger.reset(
      `For your convenience, ${message} has been saved in main:${node.getPath()}`
    );
  }

  async upgradeAccount() {
    let message = "Are you sure you want to upgrade your password?";
    let yes = await this.useConfirm({
      message,
      default: false,
    });
    if (yes) {
      let oldPassword = await this.useInput({
        message: "Type your existing password",
        type: "password",
      });
      if (oldPassword) {
        if (!(await this.secrez.verifyPassword(oldPassword))) {
          throw new Error("Wrong password. Try again");
        }
        let newPassword = await this.useInput({
          message: "Type your new password",
          type: "password",
        });
        if (newPassword) {
          let password = await this.useInput({
            message: "Retype your password",
            type: "password",
            name: "password",
            validate: (value, exitCode) => {
              if (value === newPassword) {
                return true;
              } else {
                return chalk.red(
                  `The two passwords do not match. Try again or cancel typing ${chalk.bold(
                    exitCode
                  )}`
                );
              }
            },
          });
          if (password) {
            await this.secrez.upgradeAccount(password);
            await this.saveAndOverwrite(
              "main:/.NEW_PASSWORD",
              "password",
              password,
              "the new password"
            );
            this.Logger.reset(
              'In case you have doubts about it, please, "cat" the file and take a look before exiting.'
            );
            return;
          }
        }
      }
    }
    this.Logger.grey("Operation canceled");
  }

  async createOtps(count) {
    const codes = await this.secrez.createOtps(count);
    this.Logger.reset("One-time codes. Each code works once:");
    for (const code of codes) {
      this.Logger.reset(code);
    }
  }

  async listOtps() {
    const codes = await this.secrez.listOtps();
    if (!codes.length) {
      this.Logger.grey("No one-time codes are active.");
      return;
    }
    this.Logger.reset("Active one-time codes:");
    for (const code of codes) {
      this.Logger.reset(code);
    }
  }

  async conf(options) {
    if (options.show) {
      await this.showConf(options);
    } else if (options.newPassword) {
      await this.upgradeAccount();
    } else if (options.otp) {
      if (options.number != null && options.list) {
        throw new Error("Use either -n or -l");
      }
      if (options.list) {
        await this.listOtps();
      } else if (options.number != null) {
        await this.createOtps(options.number);
      } else {
        throw new Error('Missing parameters. Run "conf -h" to see examples.');
      }
    } else {
      throw new Error('Missing parameters. Run "conf -h" to see examples.');
    }
  }

  async exec(options = {}) {
    if (options.help) {
      return this.showHelp();
    }
    try {
      this.validate(options);

      if (options.newPassword) {
        const shouldProceed = await this.checkGitConflictsBeforeOperation();
        if (!shouldProceed) {
          return;
        }
      }

      await this.conf(options);
    } catch (e) {
      this.Logger.red(e.message);
    }
    await this.prompt.run();
  }
}

module.exports = Conf;
