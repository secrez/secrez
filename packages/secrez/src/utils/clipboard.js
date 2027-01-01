const os = require("os");
const { execSync } = require("child_process");
const clipboardy = require("clipboardy");
const { HEADLESS_COMMAND, isHeadlessUser } = require("../headlessUser");

function isMacGuiSession() {
  if (os.platform() !== "darwin") {
    return false;
  }
  try {
    execSync("echo test | pbcopy", { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

async function writeClipboard(text) {
  if (isHeadlessUser()) {
    throw new Error(HEADLESS_COMMAND);
  }
  if (!isMacGuiSession()) {
    throw new Error("Clipboard is not available in this shell");
  }
  try {
    await clipboardy.write(text);
  } catch (e) {
    throw new Error(e.message);
  }
}

module.exports = {
  writeClipboard,
};
