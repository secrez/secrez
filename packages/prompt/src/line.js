const { listen } = require("./keys");
const { paint, visibleLength } = require("./text");

function wordLeft(line, cursor) {
  if (cursor <= 0) return 0;
  const leading = Array.from(line.slice(0, cursor)).reverse().join("");
  const match = /^\s*(?:[^\w\s]+|\w+)?/.exec(leading);
  return cursor - match[0].length;
}

function wordRight(line, cursor) {
  if (cursor >= line.length) return cursor;
  const match = /^(?:\s+|[^\w\s]+|\w+)\s*/.exec(line.slice(cursor));
  return cursor + match[0].length;
}

function wordDirection(info) {
  if (info.shift) return null;
  if (info.meta && !info.ctrl) {
    if (info.name === "left" || info.name === "b") return "left";
    if (info.name === "right" || info.name === "f") return "right";
  }
  if (
    info.ctrl &&
    !info.meta &&
    (info.name === "left" || info.name === "right")
  ) {
    return info.name;
  }
  return null;
}

function askLine(session, options) {
  const {
    message = "",
    mute = false,
    mask = false,
    validate,
    onKey,
    defaultValue,
    submitOnPaste = false,
  } = options;
  const input = session.input;
  const output = session.output;

  return new Promise((resolve, reject) => {
    let line = "";
    let cursor = 0;
    let stopped = false;
    let stop = () => {};
    let paste = null;
    let renderHandle = null;
    let pasteIdle = null;
    const bracketedPaste = Boolean(output && output.isTTY);

    const render = () => {
      const shown = mute ? (mask ? "*".repeat(line.length) : "") : line;
      paint(output, `\r\x1b[2K${message}${shown}`);
      if (output && typeof output.cursorTo === "function") {
        output.cursorTo(
          visibleLength(message) + Math.min(cursor, shown.length)
        );
      }
    };

    const cancelRender = () => {
      if (renderHandle) {
        clearImmediate(renderHandle);
        renderHandle = null;
      }
    };

    const cancelPasteIdle = () => {
      if (pasteIdle) {
        clearTimeout(pasteIdle);
        pasteIdle = null;
      }
    };

    // A pasted public key is thousands of characters. Redrawing the whole
    // line for each one freezes the terminal, so a burst is painted once.
    const scheduleRender = () => {
      if (stopped || renderHandle) return;
      renderHandle = setImmediate(() => {
        renderHandle = null;
        if (!stopped) render();
      });
    };

    const insert = (text) => {
      if (!text) return;
      line = line.slice(0, cursor) + text + line.slice(cursor);
      cursor += text.length;
    };

    const close = (fn) => {
      if (stopped) return;
      stopped = true;
      cancelRender();
      cancelPasteIdle();
      if (bracketedPaste) paint(output, "\x1b[?2004l");
      stop();
      session.rl = null;
      fn();
    };

    let finishing = false;

    const finish = async (value) => {
      if (stopped || finishing) return;
      finishing = true;
      if (validate) {
        const result = await validate(value);
        if (result !== true) {
          finishing = false;
          paint(
            output,
            `\n${
              typeof result === "string" ? result : "Please enter a value."
            }\n`
          );
          render();
          return;
        }
      }
      render();
      close(() => {
        paint(output, "\n");
        resolve(value);
      });
    };

    const setLine = (next, nextCursor) => {
      line = next == null ? "" : String(next);
      cursor = nextCursor == null ? line.length : nextCursor;
      render();
    };

    const onPress = async (str, key) => {
      if (stopped) return;
      const info = key || {};
      if (onKey) {
        const consumed = await onKey({
          str,
          key: info,
          get line() {
            return line;
          },
          setLine,
          submit: () => finish(line),
        });
        if (consumed) return;
      }
      if (info.ctrl && info.name === "c") {
        close(() => {
          paint(output, "\n");
          reject(new Error("The command was interrupted by the user."));
        });
        return;
      }
      const commitPaste = async () => {
        if (paste === null) return;
        cancelPasteIdle();
        insert(paste.replace(/[\r\n]+/g, ""));
        paste = null;
        if (submitOnPaste && line) {
          await finish(line);
          return;
        }
        scheduleRender();
      };

      const armPasteIdle = () => {
        if (!submitOnPaste) return;
        cancelPasteIdle();
        pasteIdle = setTimeout(() => {
          pasteIdle = null;
          if (stopped) return;
          if (paste !== null && paste) {
            commitPaste();
            return;
          }
          if (paste === null && line.length > 80) finish(line);
        }, 80);
      };

      if (info.name === "paste-start") {
        paste = "";
        armPasteIdle();
        return;
      }
      if (paste !== null) {
        if (info.name === "paste-end") {
          await commitPaste();
          return;
        }
        if (info.name === "return" || info.name === "enter") {
          if (paste) await commitPaste();
          return;
        }
        if (str && !info.ctrl) {
          paste += str;
          armPasteIdle();
        }
        return;
      }
      if (info.name === "return" || info.name === "enter") {
        if (submitOnPaste && !line) return;
        let value = line;
        if (!value && defaultValue != null) value = String(defaultValue);
        await finish(value);
        return;
      }
      if (info.name === "backspace") {
        if (cursor > 0) {
          line = line.slice(0, cursor - 1) + line.slice(cursor);
          cursor -= 1;
          render();
        }
        return;
      }
      if (info.name === "delete") {
        if (cursor < line.length) {
          line = line.slice(0, cursor) + line.slice(cursor + 1);
          render();
        }
        return;
      }
      const byWord = wordDirection(info);
      if (byWord) {
        cursor =
          byWord === "left" ? wordLeft(line, cursor) : wordRight(line, cursor);
        render();
        return;
      }
      if (info.name === "left" && !info.shift && !info.meta) {
        cursor = Math.max(0, cursor - 1);
        render();
        return;
      }
      if (info.name === "right" && !info.shift && !info.ctrl && !info.meta) {
        cursor = Math.min(line.length, cursor + 1);
        render();
        return;
      }
      if (info.name === "home" || (info.ctrl && info.name === "a")) {
        cursor = 0;
        render();
        return;
      }
      if (info.name === "end" || (info.ctrl && info.name === "e")) {
        cursor = line.length;
        render();
        return;
      }
      if (str && !info.ctrl && !info.meta) {
        insert(str);
        scheduleRender();
        if (submitOnPaste && line.length > 80) armPasteIdle();
      }
    };

    session.rl = {
      get line() {
        return line;
      },
      set line(value) {
        setLine(value);
      },
    };

    let chain = Promise.resolve();
    stop = listen(input, (str, key) => {
      chain = chain
        .then(() => onPress(str, key))
        .catch((err) => {
          close(() => reject(err));
        });
    });
    if (bracketedPaste) paint(output, "\x1b[?2004h");
    render();
  });
}

module.exports = { askLine };
