const chalk = require("chalk");
const { yamlStringify, execAsync } = require("@secrez/utils");

class Git extends require("../Command") {
  setHelpAndCompletion() {
    this.cliConfig.completion.git = {
      _func: this.selfCompletion(this),
      _self: this,
    };
    this.cliConfig.completion.help.git = true;
    this.optionDefinitions = [
      {
        name: "help",
        alias: "h",
        type: Boolean,
      },
      {
        name: "status",
        alias: "s",
        type: Boolean,
      },
      {
        name: "push",
        alias: "p",
        type: Boolean,
      },
    ];
  }

  help() {
    return {
      description: [
        "Check a git repository status or push current changes and update the fingerprint.",
      ],
      examples: [
        ["git -s", "Check remote and local changes"],
        [
          "git -p",
          "Stage, commit (if needed), and push. Refused when the remote is ahead and there are local changes",
        ],
      ],
    };
  }

  async git(options = {}) {
    const isGit = await this.internalFs.gitConflictChecker.isGitRepository();
    if (isGit) {
      if (options.status) {
        let status = await this.internalFs.gitConflictChecker.getGitStatus();
        let warning =
          await this.internalFs.gitConflictChecker.getWarningMessage(status);
        const localNote = this.localChangesNote(status);
        if (warning && localNote) {
          return chalk.yellow(`${warning}\n\n${localNote}`);
        }
        if (warning) {
          return chalk.yellow(warning);
        }
        if (localNote) {
          return chalk.yellow(localNote);
        }
        return "No remote changes found.";
      }
      if (options.push) {
        const containerPath = this.secrez.config.container;
        // Get current status to know what to do
        const status = await this.internalFs.gitConflictChecker.getGitStatus();
        if (status && status.error) {
          return chalk.red(`Git status error: ${status.error}`);
        }

        if (this.mustAlignFirst(status)) {
          return chalk.red(this.alignByHandNote());
        }

        // No changes and not ahead: nothing to push
        if ((status?.uncommitted || 0) === 0 && (status?.ahead || 0) === 0) {
          return "No changes in the repository";
        }

        // If there are uncommitted changes, stage and commit
        if (status && status.uncommitted > 0) {
          const addRes = await execAsync("git", containerPath, ["add", "-A"]);
          if (addRes && addRes.error) {
            return chalk.red(`git add failed: ${addRes.error}`);
          }
          const commitRes = await execAsync("git", containerPath, [
            "commit",
            "-m",
            "Secrez: save changes",
          ]);
          if (commitRes && commitRes.error) {
            return chalk.red(`git commit failed: ${commitRes.error}`);
          }
        }

        // Try to push (even if there were no new commits but local might be ahead)
        const pushRes = await execAsync("git", containerPath, ["push"]);
        if (pushRes && pushRes.error) {
          return chalk.red(`git push failed: ${pushRes.error}`);
        }

        // Remember this push. The next write still fetches, so a later remote commit is seen.
        await this.internalFs.gitConflictChecker.refreshFingerprint();

        return "Pushed successfully. Fingerprint updated.";
      }
    } else {
      return "Not a git repository";
    }
  }

  hasLocalChanges(status) {
    return (status?.uncommitted || 0) > 0 || (status?.ahead || 0) > 0;
  }

  mustAlignFirst(status) {
    return (status?.behind || 0) > 0 && this.hasLocalChanges(status);
  }

  alignByHandNote() {
    return 'Quit Secrez and align the repository by hand. "git -p" will not run until then.';
  }

  localChangesNote(status) {
    if (!this.hasLocalChanges(status)) {
      return "";
    }
    if (this.mustAlignFirst(status)) {
      return this.alignByHandNote();
    }
    return 'There are local changes that have not been published. Run "git -p" to publish them.';
  }

  async exec(options = {}) {
    if (options.help) {
      return this.showHelp();
    }
    try {
      // if the user didn't pass any option, we default to options.status
      if (!Object.keys(options).length) {
        options.status = true;
      }
      this.validate(options);
      let result = await this.git(options);
      this.Logger.reset(result);
    } catch (e) {
      this.Logger.red(e.message);
    }
    await this.prompt.run();
  }
}

module.exports = Git;
