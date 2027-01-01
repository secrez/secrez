const assert = require("chai").assert;
const net = require("net");
const Crypto = require("@secrez/crypto");
const Chat = require("../src");
const { readChatPlain } = require("../src/keys");
const { writeFrame } = require("../src/frame");

function makeParty() {
  const box = Crypto.generateBoxKeyPair();
  const signPair = Crypto.generateSignatureKeyPair();
  const kem = Crypto.generateMlKemKeyPair();
  const pq = Crypto.generateMlDsaKeyPair();
  const identity = Crypto.formatV5PublicKey(
    Crypto.bs64.encode(box.publicKey),
    Crypto.bs64.encode(signPair.publicKey),
    kem.publicKey,
    pq.publicKey
  );
  let signs = 0;
  return {
    identity,
    box,
    signPair,
    get signs() {
      return signs;
    },
    sign(message) {
      signs += 1;
      return {
        signature: Crypto.getSignature(message, signPair.secretKey),
        pqSignature: Crypto.signMlDsa(message, pq.secretKey),
      };
    },
  };
}

function chatFor(party, allowed) {
  return new Chat({
    identity: party.identity,
    sign: (message) => party.sign(message),
    allowed,
  });
}

async function pair(listener, caller) {
  const listening = await listener.listen({ host: "127.0.0.1" });
  const callerSession = caller.call({
    identity: listener.identity,
    address: { host: "127.0.0.1", port: listening.port },
  });
  const listenerSession = await listening.session;
  return {
    listenerSession,
    callerSession: await callerSession,
  };
}

describe("#chat", function () {
  this.timeout(10000);

  it("completes the handshake and exchanges a message", async function () {
    const alice = makeParty();
    const bob = makeParty();
    const listener = chatFor(alice, [bob.identity]);
    const caller = chatFor(bob, [alice.identity]);
    const sessions = await pair(listener, caller);
    const received = new Promise((resolve) => {
      sessions.listenerSession.onMessage = resolve;
    });
    sessions.callerSession.send("Ciao sono stato al mare.");
    assert.equal(await received, "Ciao sono stato al mare.");
    sessions.listenerSession.close();
    sessions.callerSession.close();
  });

  it("closes an identity that is not allowed without signing", async function () {
    const alice = makeParty();
    const bob = makeParty();
    const stranger = makeParty();
    let listenerSigns = 0;
    const listener = new Chat({
      identity: alice.identity,
      sign(message) {
        listenerSigns += 1;
        return alice.sign(message);
      },
      allowed: [stranger.identity],
    });
    const caller = chatFor(bob, [alice.identity]);
    const listening = await listener.listen({ host: "127.0.0.1" });
    try {
      await caller.call({
        identity: alice.identity,
        address: { host: "127.0.0.1", port: listening.port },
      });
      assert.fail("should close");
    } catch (e) {
      assert.match(e.message, /closed|failed|allowed/);
    }
    try {
      await listening.session;
      assert.fail("should close");
    } catch (e) {
      assert.equal(e.message, "The identity is not allowed");
    }
    assert.equal(listenerSigns, 0);
  });

  it("rejects a box$sign key", function () {
    const party = makeParty();
    const old =
      Crypto.bs64.encode(party.box.publicKey) +
      "$" +
      Crypto.bs64.encode(party.signPair.publicKey);
    assert.throws(
      () =>
        new Chat({
          identity: old,
          sign: () => ({}),
          allowed: [],
        }),
      /public key/
    );
  });

  it("rejects a v5 key with a bad checksum", function () {
    const party = makeParty();
    const broken = party.identity.slice(0, -1) + "x";
    assert.throws(
      () =>
        new Chat({
          identity: broken,
          sign: () => ({}),
          allowed: [],
        }),
      /public key/
    );
  });

  it("rejects a handshake when only one signature is valid", async function () {
    const alice = makeParty();
    const bob = makeParty();
    const listener = chatFor(alice, [bob.identity]);
    const caller = new Chat({
      identity: bob.identity,
      sign(message) {
        const signed = bob.sign(message);
        signed.pqSignature = signed.signature;
        return signed;
      },
      allowed: [alice.identity],
    });
    const listening = await listener.listen({ host: "127.0.0.1" });
    try {
      await caller.call({
        identity: alice.identity,
        address: { host: "127.0.0.1", port: listening.port },
      });
      assert.fail("should close");
    } catch (e) {
      assert.ok(e);
    }
    try {
      await listening.session;
      assert.fail("should close");
    } catch (e) {
      assert.equal(e.message, "The handshake failed");
    }
  });

  it("rejects a transcript whose nonce was changed", async function () {
    const alice = makeParty();
    const bob = makeParty();
    const listener = chatFor(alice, [bob.identity]);
    const listening = await listener.listen({ host: "127.0.0.1" });
    const socket = net.connect(listening.port, "127.0.0.1");
    await new Promise((resolve) => socket.on("connect", resolve));
    const hello = await new Promise((resolve) => {
      let buffer = Buffer.alloc(0);
      socket.on("data", (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        if (buffer.length >= 4) {
          const length = buffer.readUInt32BE(0);
          if (buffer.length >= 4 + length) {
            resolve(JSON.parse(buffer.slice(4, 4 + length).toString("utf8")));
          }
        }
      });
    });
    const boxPair = Crypto.generateBoxKeyPair();
    const kem = Crypto.encapsulateMlKem(hello.kem);
    const callerX25519 = Crypto.bs64.encode(boxPair.publicKey);
    const nonce = Crypto.bs64.encode(Crypto.randomBytes(32));
    const text = [
      "secrez-chat-1",
      hello.nonce,
      nonce,
      alice.identity,
      bob.identity,
      hello.x25519,
      callerX25519,
      hello.kem,
      kem.ciphertext,
    ].join("\n");
    const signed = bob.sign(text);
    writeFrame(socket, {
      t: "call",
      nonce: Crypto.bs64.encode(Crypto.randomBytes(32)),
      x25519: callerX25519,
      kemCiphertext: kem.ciphertext,
      identity: bob.identity,
      signature: signed.signature,
      pqSignature: signed.pqSignature,
    });
    try {
      await listening.session;
      assert.fail("should close");
    } catch (e) {
      assert.equal(e.message, "The handshake failed");
    }
    socket.destroy();
  });

  it("rejects a tampered ML-KEM ciphertext", async function () {
    const alice = makeParty();
    const bob = makeParty();
    const listener = chatFor(alice, [bob.identity]);
    const listening = await listener.listen({ host: "127.0.0.1" });
    const socket = net.connect(listening.port, "127.0.0.1");
    await new Promise((resolve) => socket.on("connect", resolve));
    const hello = await new Promise((resolve) => {
      let buffer = Buffer.alloc(0);
      socket.on("data", (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        if (buffer.length >= 4) {
          const length = buffer.readUInt32BE(0);
          if (buffer.length >= 4 + length) {
            resolve(JSON.parse(buffer.slice(4, 4 + length).toString("utf8")));
          }
        }
      });
    });
    const boxPair = Crypto.generateBoxKeyPair();
    const kem = Crypto.encapsulateMlKem(hello.kem);
    const callerX25519 = Crypto.bs64.encode(boxPair.publicKey);
    const nonce = Crypto.bs64.encode(Crypto.randomBytes(32));
    const text = [
      "secrez-chat-1",
      hello.nonce,
      nonce,
      alice.identity,
      bob.identity,
      hello.x25519,
      callerX25519,
      hello.kem,
      kem.ciphertext,
    ].join("\n");
    const signed = bob.sign(text);
    const tampered =
      kem.ciphertext.slice(0, -2) + (kem.ciphertext.endsWith("A") ? "B" : "A");
    writeFrame(socket, {
      t: "call",
      nonce,
      x25519: callerX25519,
      kemCiphertext: tampered,
      identity: bob.identity,
      signature: signed.signature,
      pqSignature: signed.pqSignature,
    });
    try {
      await listening.session;
      assert.fail("should close");
    } catch (e) {
      assert.equal(e.message, "The handshake failed");
    }
    socket.destroy();
  });

  it("closes the chat when a message is tampered", async function () {
    const alice = makeParty();
    const bob = makeParty();
    const sessions = await pair(
      chatFor(alice, [bob.identity]),
      chatFor(bob, [alice.identity])
    );
    const closed = new Promise((resolve) => {
      sessions.listenerSession.onClose = resolve;
    });
    writeFrame(sessions.callerSession.socket, {
      t: "msg",
      body: "not-a-valid-blob",
    });
    await closed;
    assert.isTrue(sessions.listenerSession.closed);
    sessions.callerSession.close();
  });

  it("rejects a repeated sequence number", function () {
    assert.equal(readChatPlain("1\nciao", 1), "ciao");
    assert.throws(() => readChatPlain("1\nciao", 2), /sequence/);
  });
});
