#!/usr/bin/env node

const path = require("path");
const { homedir } = require("os");
const chalk = require("chalk");
const commandLineArgs = require("command-line-args");

const pkg = require("../package");

const MIN_NODE = [22, 23, 4];
const nodeParts = process.versions.node.split(".").map((n) => parseInt(n, 10));
const nodeTooOld =
  nodeParts[0] < MIN_NODE[0] ||
  (nodeParts[0] === MIN_NODE[0] && nodeParts[1] < MIN_NODE[1]) ||
  (nodeParts[0] === MIN_NODE[0] &&
    nodeParts[1] === MIN_NODE[1] &&
    (nodeParts[2] || 0) < MIN_NODE[2]);
if (nodeTooOld) {
  console.error(
    chalk.red(
      `Secrez requires Node.js ${MIN_NODE.join(".")} or later (current: ${
        process.versions.node
      }).`
    )
  );
  process.exit(1);
}

const MainPrompt = require("../src/prompts/MainPrompt");
const Logger = require("../src/utils/Logger");

const optionDefinitions = [
  {
    name: "help",
    alias: "h",
    type: Boolean,
  },
  {
    name: "version",
    alias: "v",
    type: Boolean,
  },
  {
    name: "iterations",
    alias: "i",
    type: Number,
  },
  {
    name: "container",
    alias: "c",
    type: String,
  },
  {
    name: "save-iterations",
    alias: "s",
    type: Boolean,
  },
  {
    name: "timeout",
    alias: "t",
    type: Number,
  },
  {
    name: "localDir",
    alias: "l",
    type: String,
  },
  {
    name: "update",
    alias: "u",
    type: Boolean,
  },
];

function error(message) {
  if (!Array.isArray(message)) {
    message = [message];
  }
  Logger.red(message[0]);
  if (message[1]) {
    Logger.log(message[1]);
  }
  /*eslint-disable-next-line*/
  process.exit(1);
}

let options = {};
try {
  options = commandLineArgs(optionDefinitions, {
    camelCase: true,
  });
} catch (e) {
  error(e.message);
}

if (options.version) {
  Logger.reset(`v${pkg.version}`);
  process.exit(0);
}

if (options.container) {
  options.container = options.container.replace(/\/+$/, "");
  if (!path.isAbsolute(options.container)) {
    if (/^~/.test(options.container)) {
      options.container = path.join(homedir(), options.container.substring(2));
    } else {
      error([
        "The path must be absolute or relative to home dir.",
        `If that path is relative to the current directory, you can absolutize it running, for example:
   secrez -c \`pwd\`/${options.container}      
      `,
      ]);
    }
  }
}

if (!options.localDir) {
  options.localDir = homedir();
}

Logger.log("bold", chalk.grey(`Secrez v${pkg.version}`));

if (options.iterations !== undefined) {
  Logger.yellow(
    "--iterations (-i) is deprecated since Secrez 2.2.0 and may be removed in a future version. It is only needed to open a version 3 vault."
  );
}

if (options.help) {
  Logger.log(
    "reset",
    `${pkg.description}

Options:
  -h, --help              This help.
  -v, --version           Print the installed version and exit.
  -c, --container         The data are saved in ~/.secrez by default. 
                          In you chose a different directory you must pass it 
                          anytime you run Secrez. The path must be absolute 
                          or relative to the home directory (~/.secrez). If the folder 
                          does not exist, it will be created, included the parents.
  -i, --iterations        Deprecated since 2.2.0 and may be removed in a future
                          version. Only needed to open a version 3 vault. A version 4
                          vault asks for the password only.
  -s, --save-iterations   Saves that iteration count in env.json (git-ignored)
                          for the version 3 login above. Do it only if this
                          computer is safe.               
  -l, --localDir          The local (out of the enctrypted fs) working dir. "~" by default.
  -t, --timeout           The timeout in seconds before the screen is cleared. By default it is 180 seconds.
  -u, --update            Look up newer versions on npm and install one with pnpm.
                          A newer stable release is installed directly. A beta or
                          alpha is offered only when this copy is already the latest
                          stable release.
                        
Examples:
  $ secrez
  $ secrez -c /var/my-secrets -i 787099 -l ~/Desktop
  $ secrez -si 1213672   (deprecated; version 3 vaults only)
  $ secrez -c ~/.secrez-archive -t 60
  $ secrez --version
  $ secrez --update
     
`
  );
  // eslint-disable-next-line no-process-exit
  process.exit(0);
}

(async () => {
  if (options.update) {
    const fs = require("fs");
    const { runSelfUpdate } = require("../src/selfUpdate");
    const Prompt = require("@secrez/prompt");
    let execPath = __dirname;
    try {
      execPath = fs.realpathSync(__dirname);
    } catch (e) {
      execPath = __dirname;
    }
    const code = await runSelfUpdate({
      current: pkg.version,
      execPath,
      log: (message) => Logger.reset(message),
      fail: (message) => Logger.red(message),
      ask: async (message) => {
        const prompt = new Prompt();
        const answers = await prompt.ask({
          name: "install",
          type: "confirm",
          message,
          default: false,
        });
        return answers.install === true;
      },
    });
    process.exit(code);
  }

  const prompt = new MainPrompt();
  await prompt.init(options);
  prompt.run(options);
})();
