const readline = require("readline");

function listen(input, onKey) {
  const cleanups = [];
  // Turning raw mode off and on again makes the terminal resend the line
  // that was just submitted. Drop those keypresses before accepting input.
  let dropReplay = input && input.isTTY === true;
  const accept = (str, key) => {
    if (dropReplay) {
      const name = key && key.name;
      if (name !== "paste-start" && name !== "paste-end") return;
      dropReplay = false;
    }
    onKey(str, key);
  };
  if (input && typeof input.setRawMode === "function") {
    readline.emitKeypressEvents(input);
    if (typeof input.isRaw === "boolean") {
      const wasRaw = input.isRaw;
      try {
        input.setRawMode(true);
      } catch (e) {
        // stdin may already be closing
      }
      cleanups.push(() => {
        try {
          input.setRawMode(wasRaw);
        } catch (e) {
          // ignore
        }
      });
    }
    if (typeof input.resume === "function") input.resume();
  }
  if (dropReplay) {
    const arm = () => {
      setImmediate(() => {
        dropReplay = false;
      });
    };
    setImmediate(arm);
  }
  if (input && typeof input.on === "function") {
    input.on("keypress", accept);
    cleanups.push(() => {
      if (typeof input.off === "function") input.off("keypress", accept);
      else if (typeof input.removeListener === "function") {
        input.removeListener("keypress", accept);
      }
    });
  }
  return function stop() {
    dropReplay = false;
    for (const fn of cleanups) fn();
  };
}

module.exports = { listen };
