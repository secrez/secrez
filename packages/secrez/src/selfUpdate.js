const { spawn } = require("child_process");

const VERSION =
  /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

function parseVersion(value) {
  if (typeof value !== "string") return null;
  const match = VERSION.exec(value.trim());
  if (!match) return null;
  return {
    raw: match[0].replace(/^v/, "").replace(/\+.*$/, ""),
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    pre: match[4] ? match[4].split(".") : null,
  };
}

function comparePart(left, right) {
  const leftNumber = /^[0-9]+$/.test(left);
  const rightNumber = /^[0-9]+$/.test(right);
  if (leftNumber && rightNumber) {
    if (Number(left) < Number(right)) return -1;
    if (Number(left) > Number(right)) return 1;
    return 0;
  }
  if (leftNumber) return -1;
  if (rightNumber) return 1;
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function comparePre(left, right) {
  if (!left && !right) return 0;
  if (!left) return 1;
  if (!right) return -1;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    if (left[i] === undefined) return -1;
    if (right[i] === undefined) return 1;
    const gap = comparePart(left[i], right[i]);
    if (gap) return gap;
  }
  return 0;
}

function compareVersions(left, right) {
  if (left.major !== right.major) return left.major < right.major ? -1 : 1;
  if (left.minor !== right.minor) return left.minor < right.minor ? -1 : 1;
  if (left.patch !== right.patch) return left.patch < right.patch ? -1 : 1;
  return comparePre(left.pre, right.pre);
}

function latestOf(versions) {
  return versions.reduce((best, version) => {
    if (!best || compareVersions(version, best) > 0) return version;
    return best;
  }, null);
}

/**
 * A newer stable release is installed without asking.
 * A newer prerelease is installed without asking when this copy is already
 * a prerelease. It is offered only when this copy is the latest stable.
 */
function chooseUpdate(currentRaw, published) {
  const current = parseVersion(currentRaw);
  const versions = (published || []).map(parseVersion).filter(Boolean);
  if (!current || !versions.length) return { action: "error" };

  const latest = latestOf(versions);
  const latestStable = latestOf(versions.filter((version) => !version.pre));

  if (latestStable && compareVersions(latestStable, current) > 0) {
    return { action: "install", version: latestStable.raw, ask: false };
  }
  if (latest.pre && compareVersions(latest, current) > 0) {
    const onLatestStable =
      latestStable && compareVersions(current, latestStable) === 0;
    return {
      action: "install",
      version: latest.raw,
      ask: Boolean(onLatestStable),
    };
  }
  return {
    action: "none",
    ahead: compareVersions(current, latest) > 0,
    latest: latest.raw,
  };
}

function pathParts(execPath) {
  return String(execPath || "")
    .split(/[/\\]/)
    .filter(Boolean);
}

function isGlobalInstall(execPath) {
  const parts = pathParts(execPath);
  return parts.includes("node_modules") || parts.includes(".pnpm");
}

function installCommand(version) {
  return { cmd: "pnpm", args: ["install", "-g", `secrez@${version}`] };
}

function prereleaseLabel(version) {
  const parsed = parseVersion(version);
  const id = parsed && parsed.pre && parsed.pre[0];
  if (id === "alpha" || id === "beta" || id === "rc") return id;
  return "prerelease";
}

function parseVersionsOutput(stdout) {
  let data;
  try {
    data = JSON.parse(stdout);
  } catch (e) {
    throw new Error("Could not read the versions published on npm.");
  }
  if (Array.isArray(data)) {
    return data.filter((version) => typeof version === "string");
  }
  if (typeof data === "string") return [data];
  throw new Error("Could not read the versions published on npm.");
}

function runCommand(spawnFn, cmd, args, inherit) {
  return new Promise((resolve, reject) => {
    const child = spawnFn(cmd, args, {
      stdio: inherit ? "inherit" : ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    if (!inherit) {
      child.stdout.on("data", (chunk) => {
        stdout += chunk.toString("utf8");
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString("utf8");
      });
    }
    child.on("error", reject);
    child.on("exit", (code) => {
      resolve({ code: code == null ? 1 : code, stdout, stderr });
    });
  });
}

async function fetchNpmVersions(spawnFn) {
  let result;
  try {
    result = await runCommand(
      spawnFn,
      "npm",
      ["view", "secrez", "versions", "--json"],
      false
    );
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(
        "npm was not found, so the published versions could not be read."
      );
    }
    throw error;
  }
  if (result.code !== 0) {
    throw new Error(
      result.stderr ||
        result.stdout ||
        "Could not read the versions published on npm."
    );
  }
  return parseVersionsOutput(result.stdout);
}

async function installPackage(spawnFn, command) {
  try {
    const result = await runCommand(spawnFn, command.cmd, command.args, true);
    return result.code;
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(`${command.cmd} was not found.`);
    }
    throw error;
  }
}

async function runSelfUpdate(options) {
  const log = options.log || (() => {});
  const fail = options.fail || log;
  const spawnFn = options.spawn || spawn;
  if (!isGlobalInstall(options.execPath)) {
    fail(
      "Secrez is running from a source tree, not from a global install. Install it with pnpm, then run secrez --update."
    );
    return 1;
  }

  let versions;
  try {
    versions = await (options.fetchVersions
      ? options.fetchVersions()
      : fetchNpmVersions(spawnFn));
  } catch (error) {
    fail(error.message || "Could not read the versions published on npm.");
    return 1;
  }

  const choice = chooseUpdate(options.current, versions);
  if (choice.action === "error") {
    fail("Could not compare Secrez versions.");
    return 1;
  }
  if (choice.action === "none") {
    if (choice.ahead) {
      log(
        `Secrez v${options.current} is newer than the latest version on npm (v${choice.latest}).`
      );
    } else {
      log(`Secrez v${options.current} is up to date.`);
    }
    return 0;
  }

  if (choice.ask) {
    const kind = prereleaseLabel(choice.version);
    const yes = await options.ask(
      `The latest release is already installed. A newer ${kind} is available (${choice.version}). Install it?`
    );
    if (!yes) {
      log(`Staying on v${options.current}.`);
      return 0;
    }
  }

  const command = installCommand(choice.version);
  log(`Updating Secrez to ${choice.version} with pnpm.`);
  try {
    const code = options.install
      ? await options.install(command)
      : await installPackage(spawnFn, command);
    return code === 0 ? 0 : code || 1;
  } catch (error) {
    fail(error.message || "The update failed.");
    return 1;
  }
}

module.exports = {
  parseVersion,
  compareVersions,
  chooseUpdate,
  isGlobalInstall,
  installCommand,
  prereleaseLabel,
  parseVersionsOutput,
  fetchNpmVersions,
  installPackage,
  runSelfUpdate,
};
