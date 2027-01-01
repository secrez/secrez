const MAX_FRAME = 64 * 1024;

function writeFrame(socket, value) {
  const body = Buffer.from(JSON.stringify(value), "utf8");
  if (body.length > MAX_FRAME) {
    throw new Error("Frame is too long");
  }
  const header = Buffer.alloc(4);
  header.writeUInt32BE(body.length, 0);
  socket.write(Buffer.concat([header, body]));
}

function createFrameReader(socket) {
  let buffer = Buffer.alloc(0);
  const queue = [];
  const waiters = [];
  let failure = null;

  const fail = (error) => {
    if (failure) {
      return;
    }
    failure = error;
    while (waiters.length) {
      waiters.shift().reject(error);
    }
  };

  const onData = (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 4) {
      const length = buffer.readUInt32BE(0);
      if (length > MAX_FRAME) {
        fail(new Error("Frame is too long"));
        socket.destroy();
        return;
      }
      if (buffer.length < 4 + length) {
        return;
      }
      const body = buffer.slice(4, 4 + length);
      buffer = buffer.slice(4 + length);
      try {
        const frame = JSON.parse(body.toString("utf8"));
        if (waiters.length) {
          waiters.shift().resolve(frame);
        } else {
          queue.push(frame);
        }
      } catch (e) {
        fail(e);
        socket.destroy();
        return;
      }
    }
  };

  socket.on("data", onData);
  socket.on("error", fail);
  socket.on("close", () => fail(new Error("The chat closed")));

  return {
    next() {
      if (queue.length) {
        return Promise.resolve(queue.shift());
      }
      if (failure) {
        return Promise.reject(failure);
      }
      return new Promise((resolve, reject) => {
        waiters.push({ resolve, reject });
      });
    },
    onFrame(handler, onFail) {
      const pump = () => {
        this.next().then((frame) => {
          handler(frame);
          if (!socket.destroyed) {
            pump();
          }
        }, onFail);
      };
      while (queue.length) {
        handler(queue.shift());
      }
      if (!socket.destroyed) {
        pump();
      }
    },
  };
}

module.exports = {
  MAX_FRAME,
  writeFrame,
  createFrameReader,
};
