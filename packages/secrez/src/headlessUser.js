const os = require("os");
const { execFileSync } = require("child_process");

const HEADLESS_COMMAND = "This command does not work for a headless user.";

let headlessUser;

function consoleUser() {
  return execFileSync("stat", ["-f", "%Su", "/dev/console"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

function detectHeadlessUser() {
  if (os.platform() !== "darwin") {
    return false;
  }
  let guiUser;
  try {
    guiUser = consoleUser();
  } catch (e) {
    return true;
  }
  const current = os.userInfo().username;
  if (guiUser === "root") {
    return current !== "root";
  }
  return guiUser !== current;
}

function isHeadlessUser() {
  if (headlessUser === undefined) {
    headlessUser = detectHeadlessUser();
  }
  return headlessUser;
}

function setHeadlessUser(value) {
  headlessUser = value;
}

module.exports = {
  HEADLESS_COMMAND,
  isHeadlessUser,
  setHeadlessUser,
};
