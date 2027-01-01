const net = require("net");
const os = require("os");
const Crypto = require("@secrez/crypto");
const { writeFrame, createFrameReader } = require("./frame");
const Session = require("./session");
const {
  assertExchangeIdentity,
  transcript,
  verifyBoth,
  deriveChannelKey,
  wipe,
} = require("./keys");

const HANDSHAKE_MS = 8000;

function b64(bytes) {
  return Crypto.bs64.encode(bytes);
}

function decode(value) {
  return Crypto.bs64.decode(value);
}

function nonce() {
  return b64(Crypto.randomBytes(32));
}

function localAddress() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const netInfo of nets[name] || []) {
      if (netInfo.family === "IPv4" && !netInfo.internal) {
        return netInfo.address;
      }
    }
  }
  return "127.0.0.1";
}

function parseAddress(value) {
  const split = String(value || "").lastIndexOf(":");
  if (split <= 0) {
    throw new Error("The address must be host:port");
  }
  const host = value.slice(0, split);
  const port = parseInt(value.slice(split + 1), 10);
  if (!host || !port) {
    throw new Error("The address must be host:port");
  }
  return { host, port };
}

async function waitForFrame(reader, socket, predicate) {
  let timer;
  try {
    const frame = await Promise.race([
      reader.next(),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          socket.destroy();
          reject(new Error("The handshake timed out"));
        }, HANDSHAKE_MS);
      }),
    ]);
    if (!predicate(frame)) {
      socket.destroy();
      throw new Error("The handshake failed");
    }
    return frame;
  } finally {
    clearTimeout(timer);
  }
}

function startSession(socket, channelKey, peerIdentity, reader) {
  const session = new Session(socket, channelKey, peerIdentity);
  reader.onFrame(
    (frame) => session.receive(frame),
    () => session.close()
  );
  return session;
}

class Chat {
  constructor(options = {}) {
    this.identity = options.identity;
    this.sign = options.sign;
    this.allowed = options.allowed || [];
    assertExchangeIdentity(this.identity);
    if (typeof this.sign !== "function") {
      throw new Error("A signing function is required");
    }
    for (const identity of this.allowed) {
      assertExchangeIdentity(identity);
    }
  }

  listen(options = {}) {
    const host = options.host || "0.0.0.0";
    const port = options.port || 0;
    return new Promise((resolve, reject) => {
      const server = net.createServer();
      server.on("error", reject);
      server.listen(port, host, () => {
        const address = server.address();
        let settled = false;
        let rejectSession;
        const session = new Promise((sessionResolve, sessionReject) => {
          rejectSession = sessionReject;
          server.once("connection", (socket) => {
            settled = true;
            server.close();
            const reader = createFrameReader(socket);
            this.accept(socket, reader).then(sessionResolve, (error) => {
              socket.destroy();
              sessionReject(error);
            });
          });
        });
        resolve({
          host: options.advertise || localAddress(),
          port: address.port,
          close: () => {
            server.close();
            if (!settled) {
              settled = true;
              rejectSession(new Error("The chat closed"));
            }
          },
          session,
        });
      });
    });
  }

  accept(socket, reader = createFrameReader(socket)) {
    const listenerNonce = nonce();
    const boxPair = Crypto.generateBoxKeyPair();
    const kemPair = Crypto.generateMlKemKeyPair();
    const listenerX25519 = b64(boxPair.publicKey);
    writeFrame(socket, {
      t: "hello",
      nonce: listenerNonce,
      x25519: listenerX25519,
      kem: kemPair.publicKey,
    });
    return waitForFrame(reader, socket, (frame) => frame && frame.t === "call").then(
      (frame) => {
        const text = transcript({
          listenerNonce,
          callerNonce: frame.nonce,
          listenerIdentity: this.identity,
          callerIdentity: frame.identity,
          listenerX25519,
          callerX25519: frame.x25519,
          listenerKem: kemPair.publicKey,
          kemCiphertext: frame.kemCiphertext,
        });
        if (
          !verifyBoth(
            frame.identity,
            text,
            frame.signature,
            frame.pqSignature
          )
        ) {
          socket.destroy();
          throw new Error("The handshake failed");
        }
        if (this.allowed.indexOf(frame.identity) === -1) {
          socket.destroy();
          throw new Error("The identity is not allowed");
        }
        const x25519Shared = Crypto.getSharedSecret(
          decode(frame.x25519),
          boxPair.secretKey
        );
        const kemShared = Crypto.decapsulateMlKem(
          kemPair.secretKey,
          frame.kemCiphertext
        );
        const channelKey = deriveChannelKey(
          x25519Shared,
          kemShared,
          listenerX25519,
          text
        );
        wipe(boxPair.secretKey);
        wipe(x25519Shared);
        wipe(kemShared);
        const signed = this.sign(text);
        writeFrame(socket, {
          t: "accept",
          identity: this.identity,
          signature: signed.signature,
          pqSignature: signed.pqSignature,
        });
        return startSession(socket, channelKey, frame.identity, reader);
      }
    );
  }

  call(options = {}) {
    const peerIdentity = options.identity;
    assertExchangeIdentity(peerIdentity);
    if (this.allowed.indexOf(peerIdentity) === -1) {
      throw new Error("The identity is not allowed");
    }
    const address = options.address || parseAddress(options.hostPort);
    return new Promise((resolve, reject) => {
      const socket = net.connect(address.port, address.host);
      socket.on("error", reject);
      socket.on("connect", () => {
        const reader = createFrameReader(socket);
        this.finishCall(socket, peerIdentity, reader).then(resolve, (error) => {
          socket.destroy();
          reject(error);
        });
      });
    });
  }

  finishCall(socket, peerIdentity, reader = createFrameReader(socket)) {
    return waitForFrame(reader, socket, (frame) => frame && frame.t === "hello").then(
      (hello) => {
        const callerNonce = nonce();
        const boxPair = Crypto.generateBoxKeyPair();
        const kem = Crypto.encapsulateMlKem(hello.kem);
        const callerX25519 = b64(boxPair.publicKey);
        const text = transcript({
          listenerNonce: hello.nonce,
          callerNonce,
          listenerIdentity: peerIdentity,
          callerIdentity: this.identity,
          listenerX25519: hello.x25519,
          callerX25519,
          listenerKem: hello.kem,
          kemCiphertext: kem.ciphertext,
        });
        const signed = this.sign(text);
        writeFrame(socket, {
          t: "call",
          nonce: callerNonce,
          x25519: callerX25519,
          kemCiphertext: kem.ciphertext,
          identity: this.identity,
          signature: signed.signature,
          pqSignature: signed.pqSignature,
        });
        return waitForFrame(
          reader,
          socket,
          (frame) => frame && frame.t === "accept"
        ).then((accept) => {
          if (
            accept.identity !== peerIdentity ||
            !verifyBoth(
              accept.identity,
              text,
              accept.signature,
              accept.pqSignature
            )
          ) {
            socket.destroy();
            throw new Error("The handshake failed");
          }
          const x25519Shared = Crypto.getSharedSecret(
            decode(hello.x25519),
            boxPair.secretKey
          );
          const channelKey = deriveChannelKey(
            x25519Shared,
            kem.sharedKey,
            hello.x25519,
            text
          );
          wipe(boxPair.secretKey);
          wipe(x25519Shared);
          wipe(kem.sharedKey);
          return startSession(socket, channelKey, accept.identity, reader);
        });
      }
    );
  }
}

module.exports = Chat;
module.exports.parseAddress = parseAddress;
module.exports.localAddress = localAddress;
