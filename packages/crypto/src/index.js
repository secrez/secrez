const crypto = require("crypto");
const nodeCrypto = crypto;
const { deprecate } = require("util");
const { Keccak } = require("sha3");
const basex = require("base-x");
const { bytesToBase64, base64ToBytes } = require("byte-base64");
const { TextEncoder, TextDecoder } = require("util");
const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();
const μs = require("microseconds");

const SAFE_ENC = {
  "+": "-",
  "/": "_",
  "=": "",
};

const SAFE_DEC = {
  "-": "+",
  _: "/",
};

const { box, secretbox, sign, randomBytes } = require("tweetnacl");

class Crypto {
  static toBase64(data) {
    return Buffer.from(data).toString("base64");
  }

  static fromBase64(data) {
    return Buffer.from(data, "base64").toString("utf-8");
  }

  static toBase58(data) {
    if (!Buffer.isBuffer(data)) {
      data = Buffer.from(data);
    }
    return Crypto.bs58.encode(data);
  }

  static fromBase58(data) {
    return Crypto.bs58.decode(data);
  }

  static toBase32(data) {
    if (!Buffer.isBuffer(data)) {
      data = Buffer.from(data);
    }
    return Crypto.bs32.encode(data);
  }

  static fromBase32(data) {
    return Crypto.bs32.decode(data);
  }

  static getRandomBase58String(size) {
    let i = Math.round(size / 2);
    let j = i + size;
    return Crypto.bs58
      .encode(Buffer.from(randomBytes(2 * size)))
      .substring(i, j);
  }

  static getRandomBase32String(size) {
    let i = Math.round(size / 2);
    let j = i + size;
    return Crypto.bs32
      .encode(Buffer.from(randomBytes(2 * size)))
      .substring(i, j);
  }

  static getRandomId(allIds) {
    let id;
    for (;;) {
      id = Crypto.getRandomBase58String(4);
      if (!/^[a-zA-Z]+/.test(id)) {
        continue;
      }
      if (allIds) {
        /* istanbul ignore if  */
        if (allIds[id]) {
          continue;
        }
        // allIds[id] = true
      }
      return id;
    }
  }

  static SHA3(data) {
    const hash = new Keccak(256);
    hash.update(data);
    return hash.digest();
  }

  static getRandomString(length = 12, encode = "hex") {
    return crypto.randomBytes(length).toString(encode);
  }

  static deriveKey(key, salt, iterations, size = 32, digest = "sha512") {
    return crypto.pbkdf2Sync(key, salt, iterations, size, digest);
  }

  /**
   * Memory-hard password KDF. `salt` is the public random salt.
   * Options N, r, p are the public cost parameters stored with the ciphertext.
   */
  static scryptKey(password, salt, options = {}) {
    const N = options.N;
    const r = options.r;
    const p = options.p;
    const keyLen = options.keyLen || 32;
    if (!Number.isInteger(N) || N < 2 || (N & (N - 1)) !== 0) {
      throw new Error("scrypt N must be a power of two");
    }
    if (!Number.isInteger(r) || r < 1 || !Number.isInteger(p) || p < 1) {
      throw new Error("Invalid scrypt parameters");
    }
    const pass = Buffer.isBuffer(password) ? password : Buffer.from(password);
    const saltBuf = Buffer.isBuffer(salt) ? salt : Buffer.from(salt);
    // OpenSSL rejects a maxmem equal to the raw scrypt buffer, so keep headroom.
    const maxmem = Math.max(32 * 1024 * 1024, 2 * 128 * N * r);
    return crypto.scryptSync(pass, saltBuf, keyLen, { N, r, p, maxmem });
  }

  static b58Hash(data, size) {
    if (!Buffer.isBuffer(data)) {
      data = Buffer.from(data);
    }
    return Crypto.bs58.encode(Crypto.SHA3(data)).substring(0, size);
  }

  static b64Hash(data, size) {
    return Crypto.bs64.encode(Crypto.SHA3(data)).substring(0, size);
  }

  static b32Hash(data, size) {
    if (!Buffer.isBuffer(data)) {
      data = Buffer.from(data);
    }
    return Crypto.bs32.encode(Crypto.SHA3(data)).substring(0, size);
  }

  static isValidB58Hash(hash) {
    return Crypto.bs58.decode(hash).length === 32;
  }

  static isValidB32Hash(hash) {
    return Crypto.bs32.decode(hash).length === 32;
  }

  static hexToUint8Array(hexStr) {
    if (hexStr.length % 2) {
      hexStr = "0" + hexStr;
    }
    return new Uint8Array(
      hexStr.match(/.{1,2}/g).map((byte) => parseInt(byte, 16))
    );
  }

  static bufferToUint8Array(buf) {
    return new Uint8Array(buf);
  }

  static uint8ArrayToHex(uint8) {
    return Buffer.from(uint8).toString("hex");
  }

  static newTimeBasedNonce(size, timestamp = Date.now()) {
    let nonce = randomBytes(size);
    timestamp = timestamp.toString(16);
    let ts = Crypto.hexToUint8Array(timestamp);
    for (let i = 0; i < 6; i++) {
      nonce[i] = ts[i];
    }
    return nonce;
  }

  static getTimestampFromNonce(nonce) {
    nonce = nonce.slice(0, 6);
    let ts = Crypto.uint8ArrayToHex(nonce);
    return parseInt(ts, 16);
  }

  static generateKey(noEncode, codec = "bs64") {
    let key = randomBytes(secretbox.keyLength);
    /* istanbul ignore if  */
    if (codec === "bs58") {
      key = Buffer.from(key);
    }
    return noEncode ? key : Crypto[codec].encode(key);
  }

  static isBase58String(str) {
    let re = RegExp(`[^${Crypto.base58Alphabet}]+`);
    return !re.test(str);
  }

  static isBase32String(str) {
    let re = RegExp(`[^${Crypto.zBase32Alphabet}]+`);
    return !re.test(str);
  }

  static isUint8Array(key) {
    return typeof key === "object" && key.constructor === Uint8Array;
  }

  static encrypt(
    message,
    key,
    nonce = Crypto.randomBytes(secretbox.nonceLength),
    getNonce,
    returnUint8Array,
    codec = "bs64"
  ) {
    let messageUint8 = Buffer.isBuffer(message)
      ? new Uint8Array(message)
      : typeof message === "string"
      ? Crypto.utf8ToArray(message)
      : message;
    const keyUint8Array =
      typeof key === "string" ? Crypto[codec].decode(key) : key;
    const box = secretbox(messageUint8, nonce, keyUint8Array);
    let fullMessage = new Uint8Array(nonce.length + box.length);
    fullMessage.set(nonce);
    fullMessage.set(box, nonce.length);
    /* istanbul ignore if  */
    if (codec === "bs58") {
      fullMessage = Buffer.from(fullMessage);
    }
    const encoded = returnUint8Array
      ? fullMessage
      : Crypto[codec].encode(fullMessage);
    if (getNonce) {
      return [nonce, encoded];
    } else {
      return encoded;
    }
  }

  static decrypt(messageWithNonce, key, returnUint8Array, codec = "bs64") {
    const messageWithNonceAsUint8Array =
      typeof messageWithNonce === "string"
        ? Crypto[codec].decode(messageWithNonce)
        : messageWithNonce;
    const keyUint8Array =
      typeof key === "string" ? Crypto[codec].decode(key) : key;
    const nonce = messageWithNonceAsUint8Array.slice(0, secretbox.nonceLength);
    const message = messageWithNonceAsUint8Array.slice(
      secretbox.nonceLength,
      messageWithNonceAsUint8Array.length
    );
    const decrypted = secretbox.open(message, nonce, keyUint8Array);
    /* istanbul ignore if */
    if (!decrypted) {
      throw new Error("Could not decrypt message");
    }
    return returnUint8Array ? decrypted : Crypto.arrayToUtf8(decrypted);
  }

  static getNonceFromMessage(messageWithNonce, codec = "bs64") {
    return Crypto[codec]
      .decode(messageWithNonce)
      .slice(0, secretbox.nonceLength);
  }

  static generateBoxKeyPair(hexEncode) {
    const pair = box.keyPair();
    if (hexEncode) {
      return {
        publicKey: Crypto.uint8ArrayToHex(pair.publicKey),
        secretKey: Crypto.uint8ArrayToHex(pair.secretKey),
      };
    } else {
      return pair;
    }
  }

  /**
   * @deprecated Insecure for password-based keys: uses a single SHA3 hash, not a
   *   password KDF. Kept for backward compatibility; Secrez does not use this in
   *   production. Prefer {@link Crypto.deriveKey} with PBKDF2 and a random salt.
   *   Planned removal in a future major release.
   */
  /* istanbul ignore next -- deprecated, unused by Secrez; exercised only if a caller still imports it */
  static seedFromPassphrase(passphrase) {
    if (typeof passphrase === "string" && passphrase.length > 0) {
      return Uint8Array.from(Crypto.SHA3(passphrase));
    } else {
      throw new Error("Not a valid string");
    }
  }

  static generateSignatureKeyPair(seed) {
    let pair;
    if (seed) {
      pair = sign.keyPair.fromSeed(seed);
    } else {
      pair = sign.keyPair();
    }
    return pair;
  }

  static isValidPublicKey(key) {
    if (key instanceof Uint8Array) {
      return key.length === 32;
    } else {
      return false;
    }
  }

  static isValidSecretKey(key) {
    if (key instanceof Uint8Array) {
      return key.length === 64;
    } else {
      return false;
    }
  }

  static getSharedSecret(theirPublicKey, mySecretKey) {
    return box.before(theirPublicKey, mySecretKey);
  }

  static boxEncrypt(
    secretOrSharedKey,
    message,
    key,
    nonce = randomBytes(box.nonceLength),
    getNonce,
    codec = "bs64"
  ) {
    const messageUint8 = Crypto.utf8ToArray(message);
    const keyUint8Array =
      typeof key === "string" ? Crypto.hexToUint8Array(key) : key;
    const secretKeyUint8Array =
      typeof secretOrSharedKey === "string"
        ? Crypto.hexToUint8Array(secretOrSharedKey)
        : secretOrSharedKey;
    const encrypted = keyUint8Array
      ? box(messageUint8, nonce, keyUint8Array, secretKeyUint8Array)
      : box.after(messageUint8, nonce, secretKeyUint8Array);
    let fullMessage = new Uint8Array(nonce.length + encrypted.length);
    fullMessage.set(nonce);
    fullMessage.set(encrypted, nonce.length);
    /* istanbul ignore if  */
    if (codec === "bs58") {
      fullMessage = Buffer.from(fullMessage);
    }
    const encoded = Crypto[codec].encode(fullMessage);
    if (getNonce) {
      return [nonce, encoded];
    } else {
      return encoded;
    }
  }

  static boxDecrypt(secretOrSharedKey, messageWithNonce, key, codec = "bs64") {
    const messageWithNonceAsUint8Array =
      typeof messageWithNonce === "string"
        ? Crypto[codec].decode(messageWithNonce)
        : messageWithNonce;
    const nonce = messageWithNonceAsUint8Array.slice(0, box.nonceLength);
    const message = messageWithNonceAsUint8Array.slice(
      box.nonceLength,
      messageWithNonceAsUint8Array.length
    );
    const keyUint8Array =
      typeof key === "string" ? Crypto.hexToUint8Array(key) : key;
    const secretKeyUint8Array =
      typeof secretOrSharedKey === "string"
        ? Crypto.hexToUint8Array(secretOrSharedKey)
        : secretOrSharedKey;
    const decrypted = keyUint8Array
      ? box.open(message, nonce, keyUint8Array, secretKeyUint8Array)
      : box.open.after(message, nonce, secretKeyUint8Array);
    /* istanbul ignore if */
    if (!decrypted) {
      throw new Error("Could not decrypt message");
    }
    return Crypto.arrayToUtf8(decrypted);
  }

  static getSignature(message, secretKey, codec = "bs64") {
    let signature = sign.detached(Crypto.utf8ToArray(message), secretKey);
    /* istanbul ignore if  */
    if (codec === "bs58") {
      signature = Buffer.from(signature);
    }
    return Crypto[codec].encode(signature);
  }

  static verifySignature(message, signature, publicKey, codec = "bs64") {
    let verified = sign.detached.verify(
      Crypto.utf8ToArray(message),
      Crypto[codec].decode(signature),
      publicKey
    );
    return verified;
  }

  static utf8ToArray(bytes) {
    return utf8Encoder.encode(bytes);
  }

  static arrayToUtf8(bytes) {
    return utf8Decoder.decode(bytes);
  }

  static parsePublicIdentity(pk) {
    if (typeof pk !== "string") {
      return null;
    }
    try {
      const parts = pk.split("$");
      if (parts.length === 2) {
        const box = Crypto.bs64.decode(parts[0]);
        const sign = Crypto.bs64.decode(parts[1]);
        if (Crypto.isValidPublicKey(box) && Crypto.isValidPublicKey(sign)) {
          return { version: 4, box, sign, raw: pk };
        }
        return null;
      }
      if (parts.length === 6 && parts[0] === "v5") {
        const body = parts.slice(0, 5).join("$");
        if (parts[5] !== Crypto.v5PublicKeyChecksum(body)) {
          return null;
        }
        const box = Crypto.bs64.decode(parts[1]);
        const sign = Crypto.bs64.decode(parts[2]);
        const kem = Crypto.bs64.decode(parts[3]);
        const pqsign = Crypto.bs64.decode(parts[4]);
        if (
          Crypto.isValidPublicKey(box) &&
          Crypto.isValidPublicKey(sign) &&
          kem &&
          kem.length &&
          pqsign &&
          pqsign.length
        ) {
          return {
            version: 5,
            box,
            sign,
            kem: parts[3],
            pqsign: parts[4],
            checksum: parts[5],
            raw: pk,
          };
        }
      }
    } catch (e) {}
    return null;
  }

  static getSignPublicKeyFromSecretPublicKey(publicKey) {
    const parsed = Crypto.parsePublicIdentity(publicKey);
    return parsed ? parsed.sign : null;
  }

  static getBoxPublicKeyFromSecretPublicKey(publicKey) {
    const parsed = Crypto.parsePublicIdentity(publicKey);
    return parsed ? parsed.box : null;
  }

  static v5PublicKeyChecksum(body) {
    return Crypto.b64Hash(body, 16);
  }

  static formatV5PublicKey(box, sign, kem, pqsign) {
    const body = ["v5", box, sign, kem, pqsign].join("$");
    return body + "$" + Crypto.v5PublicKeyChecksum(body);
  }

  static isValidSecrezPublicKey(pk) {
    return Boolean(Crypto.parsePublicIdentity(pk));
  }

  static isExchangePublicKey(pk) {
    const parsed = Crypto.parsePublicIdentity(pk);
    return Boolean(parsed && parsed.version === 5);
  }

  static exportShortId(pk) {
    const parsed = Crypto.parsePublicIdentity(pk);
    if (!parsed) {
      throw new Error("The public key is not a valid one");
    }
    if (parsed.version === 5) {
      return Crypto.b64Hash(pk, 16);
    }
    return pk.split("$")[0].substring(0, 16);
  }

  static generateMlKemKeyPair() {
    const pair = nodeCrypto.generateKeyPairSync("ml-kem-768");
    return {
      publicKey: pair.publicKey
        .export({ type: "spki", format: "der" })
        .toString("base64"),
      secretKey: pair.privateKey
        .export({ type: "pkcs8", format: "der" })
        .toString("base64"),
    };
  }

  static generateMlDsaKeyPair() {
    const pair = nodeCrypto.generateKeyPairSync("ml-dsa-65");
    return {
      publicKey: pair.publicKey
        .export({ type: "spki", format: "der" })
        .toString("base64"),
      secretKey: pair.privateKey
        .export({ type: "pkcs8", format: "der" })
        .toString("base64"),
    };
  }

  static mlKemPublicKey(derB64) {
    return nodeCrypto.createPublicKey({
      key: Buffer.from(derB64, "base64"),
      format: "der",
      type: "spki",
    });
  }

  static mlKemSecretKey(derB64) {
    return nodeCrypto.createPrivateKey({
      key: Buffer.from(derB64, "base64"),
      format: "der",
      type: "pkcs8",
    });
  }

  static encapsulateMlKem(publicKeyB64) {
    const encapsulated = nodeCrypto.encapsulate(
      Crypto.mlKemPublicKey(publicKeyB64)
    );
    return {
      ciphertext: encapsulated.ciphertext.toString("base64"),
      sharedKey: encapsulated.sharedKey,
    };
  }

  static decapsulateMlKem(secretKeyB64, ciphertextB64) {
    return nodeCrypto.decapsulate(
      Crypto.mlKemSecretKey(secretKeyB64),
      Buffer.from(ciphertextB64, "base64")
    );
  }

  static mlDsaPublicKey(derB64) {
    return nodeCrypto.createPublicKey({
      key: Buffer.from(derB64, "base64"),
      format: "der",
      type: "spki",
    });
  }

  static mlDsaSecretKey(derB64) {
    return nodeCrypto.createPrivateKey({
      key: Buffer.from(derB64, "base64"),
      format: "der",
      type: "pkcs8",
    });
  }

  static signMlDsa(message, secretKeyB64) {
    const signature = nodeCrypto.sign(
      null,
      Buffer.from(message),
      Crypto.mlDsaSecretKey(secretKeyB64)
    );
    return signature.toString("base64");
  }

  static verifyMlDsa(message, signatureB64, publicKeyB64) {
    return nodeCrypto.verify(
      null,
      Buffer.from(message),
      Crypto.mlDsaPublicKey(publicKeyB64),
      Buffer.from(signatureB64, "base64")
    );
  }

  static deriveExportWrapKey(
    x25519Shared,
    mlkemShared,
    ephemeralPublicKey,
    kemPublicKey,
    kemCiphertext
  ) {
    const info = Crypto.SHA3(
      Buffer.concat([
        Buffer.from("secrez-export-v4"),
        Buffer.from(kemPublicKey, "base64"),
        Buffer.from(kemCiphertext, "base64"),
        Buffer.from(ephemeralPublicKey, "base64"),
      ])
    );
    return new Uint8Array(
      nodeCrypto.hkdfSync(
        "sha256",
        Buffer.concat([Buffer.from(x25519Shared), Buffer.from(mlkemShared)]),
        Buffer.from(ephemeralPublicKey, "base64"),
        info,
        32
      )
    );
  }

  static getTimestampWithMicroseconds() {
    let now = Date.now();
    let micros = μs.parse(μs.now()).microseconds.toString();
    let pad = Math.max(0, 3 - micros.length);
    return [
      Math.floor(now / 1000),
      parseInt(now.toString().substr(-3) + "0".repeat(pad) + micros, 10),
    ];
  }

  static fromTsToDate(ts) {
    let [seconds, microseconds] = ts.split(".");
    let milliseconds = microseconds.substring(0, 3);
    let timestamp = parseInt(seconds) * 1000 + parseInt(milliseconds);
    return [
      new Date(timestamp).toISOString(),
      parseInt(microseconds.substring(3)),
    ];
  }

  static fromBase64ToFsSafeBase64(base64) {
    return base64.replace(/[+/=]/g, (m) => SAFE_ENC[m]);
  }

  static fromFsSafeBase64ToBase64(safeBase64) {
    while (safeBase64.length % 4 !== 0) {
      safeBase64 += "=";
    }
    return safeBase64.replace(/[-_]/g, (m) => SAFE_DEC[m]);
  }
}

Crypto.base58Alphabet =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
Crypto.bs58 = basex(Crypto.base58Alphabet);

Crypto.zBase32Alphabet = "ybndrfg8ejkmcpqxot1uwisza345h769";
Crypto.bs32 = basex(Crypto.zBase32Alphabet);

Crypto.bs64 = {
  encode: (data) => {
    return bytesToBase64(data);
  },

  decode: (data) => {
    return base64ToBytes(data);
  },
};

Crypto.randomBytes = randomBytes;

Crypto.seedFromPassphrase = deprecate(
  Crypto.seedFromPassphrase,
  "Crypto.seedFromPassphrase() is deprecated: a single SHA3 hash is not a secure password KDF. " +
    "Use Crypto.deriveKey() with PBKDF2 and a random salt instead. " +
    "This API will be removed in a future major release."
);

module.exports = Crypto;
