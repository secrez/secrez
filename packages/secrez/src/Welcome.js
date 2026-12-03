const chalk = require("chalk");
const fs = require("fs-extra");
const Logger = require("./utils/Logger");
const Prompt = require("./prompts/Prompt");

function exitIfPromptClosed(error) {
  if (error && error.message === "The command was interrupted by the user.") {
    // eslint-disable-next-line no-process-exit
    process.exit(0);
  }
}

class Welcome {
  ensurePrompts() {
    if (!this.prompts) this.prompts = new Prompt(this);
    return this.prompts;
  }

  async start(secrez, options, prompts) {
    this.secrez = secrez;
    this.options = options;
    if (prompts) this.prompts = prompts;
    this.legacyLogin = false;
    if (await fs.pathExists(this.secrez.config.oldKeysPath)) {
      const oldConf = require(this.secrez.config.oldKeysPath);
      if (!oldConf.data.why) {
        Logger.red(
          chalk.bold(`
Your encrypted db is not compatible with this version of Secrez.
`)
        );
        Logger.reset(`Install secrez-migrate with

  ${chalk.bold("pnpm i -g @secrez/migrate")}

and run it to migrate the db. If you specify the container launching secrez, specify it also launching secrez-migrate. 
If you need to access your secrets now, revert to a compatible version with 

  ${chalk.bold("pnpm i -g secrez@0.10.8")}
  
and migrate your db later.
Thanks.`);
        // eslint-disable-next-line no-process-exit
        process.exit(0);
      }
    }

    const hasV4 = await fs.pathExists(this.secrez.config.keysPathV4);
    const hasV3 = await fs.pathExists(this.secrez.config.keysPath);
    if (hasV4 || hasV3) {
      this.legacyLogin = !hasV4;
      if (this.legacyLogin) {
        this.iterations = options.iterations || (await this.getIterations());
      }
      await this.login();
    } else {
      Logger.grey("Please signup to create your local account");
      await this.signup();
    }
  }

  async getIterations() {
    if (await fs.pathExists(this.secrez.config.envPath)) {
      let env = require(this.secrez.config.envPath);
      if (env.iterations) {
        return env.iterations;
      }
    }
    let { iterations } = await this.ensurePrompts().ask([
      {
        name: "iterations",
        type: "input",
        message: "Type the number of iterations for password derivation:",
        validate: (value) => {
          if (value.length && parseInt(value) > 0) {
            return true;
          } else {
            return "Please enter a valid number of iterations.";
          }
        },
      },
    ]);
    return parseInt(iterations);
  }

  async saveIterations() {
    if (this.options.saveIterations) {
      await this.secrez.saveIterations(this.iterations);
    }
  }

  async chooseSignIn() {
    if (this.legacyLogin) {
      return "password";
    }
    const files = await this.secrez.listOtpFiles();
    if (!files.length) {
      return "password";
    }
    let { method } = await this.ensurePrompts().ask([
      {
        name: "method",
        type: "list",
        message: "Sign in with:",
        choices: ["Master password", "One-time code"],
      },
    ]);
    return method === "One-time code" ? "otp" : "password";
  }

  async login() {
    for (;;) {
      try {
        const method = await this.chooseSignIn();
        if (method === "otp") {
          let { code } = await this.ensurePrompts().ask([
            {
              name: "code",
              type: "password",
              message: "Enter your one-time code:",
              validate: (value) => {
                if (value.length) {
                  return true;
                } else {
                  return "Please enter your one-time code.";
                }
              },
            },
          ]);
          try {
            await this.secrez.signinWithOtp(code);
            return 0;
          } catch (e) {
            Logger.red(`${e.message}.Try again or Ctrl - C to exit.`);
          }
          continue;
        }
        let { password } = await this.ensurePrompts().ask([
          {
            name: "password",
            type: "password",
            message: "Enter your master password:",
            validate: (value) => {
              if (value.length) {
                return true;
              } else {
                return "Please enter your master password.";
              }
            },
          },
        ]);
        try {
          await this.secrez.signin(
            password,
            this.legacyLogin ? this.iterations : undefined
          );
          if (this.secrez.masterKeyHash && this.legacyLogin) {
            await this.saveIterations();
          }
          if (this.secrez.keyMigrated) {
            Logger.yellow(
              "This vault's key was upgraded to version 4 (scrypt). Commit keys/version4.json and push it before opening this container on another computer. keys/default.json was left unchanged."
            );
          }
          return 0;
        } catch (e) {
          Logger.red(`${e.message}.Try again or Ctrl - C to exit.`);
        }
      } catch (e) {
        exitIfPromptClosed(e);
        Logger.red("Unrecognized error. Try again or Ctrl-c to exit.");
      }
    }
  }

  async signup() {
    for (;;) {
      try {
        let p = await this.ensurePrompts().ask([
          {
            name: "password",
            type: "password",
            message: "Enter your password:",
            validate: (value) => {
              if (value.length) {
                return true;
              } else {
                return "Please enter your password";
              }
            },
          },
          {
            name: "retype",
            type: "password",
            message: "Retype your password:",
            validate: (value) => {
              if (value.length) {
                return true;
              } else {
                return "Please enter your password";
              }
            },
          },
        ]);
        if (p.password === p.retype) {
          try {
            await this.secrez.signup(p.password);
            return;
          } catch (e) {
            Logger.red(e.message);
            break;
          }
        } else {
          Logger.red("The two passwords do not match. Try again");
        }
      } catch (e) {
        exitIfPromptClosed(e);
        Logger.red("Unrecognized error. Try again or Ctrl-c to exit.");
      }
    }
  }
}

const welcome = new Welcome();

module.exports = welcome;
