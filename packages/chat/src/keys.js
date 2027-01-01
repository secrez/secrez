const crypto = require("crypto");
const Crypto = require("@secrez/crypto");

function assertExchangeIdentity(identity) {
  if (!Crypto.isExchangePublicKey(identity)) {
    throw new Error("Update this contact's public key before chatting");
  }
}

function transcript(parts) {
  return [
    "secrez-chat-1",
    parts.listenerNonce,
    parts.callerNonce,
    parts.listenerIdentity,
    parts.callerIdentity,
    parts.listenerX25519,
    parts.callerX25519,
    parts.listenerKem,
    parts.kemCiphertext,
  ].join("\n");
}

function verifyBoth(identity, message, signature, pqSignature) {
  const parsed = Crypto.parsePublicIdentity(identity);
  if (!parsed || parsed.version !== 5) {
    return false;
  }
  try {
    const ed = Crypto.verifySignature(
      message,
      signature,
      Crypto.getSignPublicKeyFromSecretPublicKey(identity)
    );
    const pq = Crypto.verifyMlDsa(message, pqSignature, parsed.pqsign);
    return Boolean(ed && pq);
  } catch (e) {
    return false;
  }
}

function deriveChannelKey(x25519Shared, mlkemShared, listenerX25519, text) {
  const info = Crypto.SHA3(Buffer.from(text));
  const secret = Buffer.concat([
    Buffer.from(x25519Shared),
    Buffer.from(mlkemShared),
  ]);
  return new Uint8Array(
    crypto.hkdfSync(
      "sha256",
      secret,
      Buffer.from(listenerX25519, "base64"),
      info,
      32
    )
  );
}

function wipe(value) {
  if (value && typeof value.fill === "function") {
    value.fill(0);
  }
}

function readChatPlain(plain, expected) {
  const split = plain.indexOf("\n");
  if (split < 1) {
    throw new Error("Bad sequence");
  }
  const sequence = Number(plain.slice(0, split));
  if (!Number.isInteger(sequence) || sequence !== expected) {
    throw new Error("Bad sequence");
  }
  return plain.slice(split + 1);
}

module.exports = {
  assertExchangeIdentity,
  transcript,
  verifyBoth,
  deriveChannelKey,
  wipe,
  readChatPlain,
};
