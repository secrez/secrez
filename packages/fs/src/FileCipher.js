const Crypto = require("@secrez/crypto");
const { newAccountKdf } = require("@secrez/core/src/accountKdf");
const legacy = require("./fileCipherLegacy");

class FileCipher {
  constructor(secrez) {
    if (secrez.constructor.name === "Secrez") {
      this.secrez = secrez;
    } else {
      throw new Error(
        "FileCipher requires a Secrez instance during construction"
      );
    }
  }

  shortPublicKey(pk) {
    const box = Crypto.getBoxPublicKeyFromSecretPublicKey(pk);
    if (!box) {
      throw new Error("The public key is not a valid one");
    }
    return Crypto.bs64.encode(box).substring(0, 16);
  }

  deriveExportPasswordKey(password, iterations, randomSaltB64) {
    const passwordKey = Crypto.SHA3(password);
    const salt = Crypto.SHA3(
      passwordKey + iterations.toString() + randomSaltB64
    );
    return Crypto.bufferToUint8Array(
      Crypto.deriveKey(passwordKey, salt, iterations, 32)
    );
  }

  normalizeExportPassword(password) {
    if (typeof password !== "string" || password.length === 0) {
      throw new Error("A password is required");
    }
    return password.normalize("NFKC");
  }

  deriveExportV3Key(password, kdf) {
    const salt = Crypto.bs64.decode(kdf.salt);
    return Crypto.bufferToUint8Array(
      Crypto.scryptKey(this.normalizeExportPassword(password), salt, {
        N: kdf.N,
        r: kdf.r,
        p: kdf.p,
        keyLen: kdf.keyLen || 32,
      })
    );
  }

  encryptFile(content, options) {
    if (options.password) {
      return this.encryptFileWithPassword(content, options);
    }
    return this.encryptFileWithPublicKeys(content, options);
  }

  encryptFileWithPassword(content, options) {
    const kdf = newAccountKdf();
    const key = Crypto.generateKey();
    const derivedPassword = this.deriveExportV3Key(options.password, kdf);
    return [
      "3",
      Crypto.encrypt(content, key),
      kdf.salt,
      String(kdf.N),
      String(kdf.r),
      String(kdf.p),
      String(kdf.keyLen),
      Crypto.encrypt(key, derivedPassword),
    ];
  }

  encryptFileWithPublicKeys(content, options) {
    const myPublicKey = this.secrez.getPublicKey();
    const publicKeys = options.publicKeys || [];
    const forSomeoneElse = publicKeys.some(
      (publicKey) => publicKey !== myPublicKey
    );
    if (forSomeoneElse) {
      return this.encryptFileV4(content, publicKeys, myPublicKey);
    }
    const key = Crypto.generateKey();
    const result = ["1", Crypto.encrypt(content, key)];
    const myShort = this.shortPublicKey(myPublicKey);
    result[2] = myShort;
    for (let publicKey of publicKeys) {
      let short = this.shortPublicKey(publicKey);
      let encKey =
        short === myShort
          ? this.secrez.encryptData(key)
          : this.secrez.encryptSharedData(key, publicKey);
      result.push(short + encKey);
    }
    return result;
  }

  encryptFileV4(content, publicKeys, myPublicKey) {
    for (const publicKey of publicKeys) {
      if (publicKey !== myPublicKey && !Crypto.isExchangePublicKey(publicKey)) {
        throw new Error("Update this contact's public key before exporting");
      }
    }
    const key = Crypto.generateKey();
    const encryptedContent = Crypto.encrypt(content, key);
    const slots = [];
    for (const publicKey of publicKeys) {
      const short = Crypto.exportShortId(publicKey);
      if (publicKey === myPublicKey) {
        slots.push(short, "self", this.secrez.encryptData(key));
      } else {
        const wrapped = this.secrez.wrapExportKey(key, publicKey);
        slots.push(
          short,
          "hybrid",
          wrapped.ephemeralPublicKey,
          wrapped.kemCiphertext,
          wrapped.wrappedKey
        );
      }
    }
    const unsigned = [
      "4",
      encryptedContent,
      Crypto.exportShortId(myPublicKey),
      myPublicKey,
      String(publicKeys.length),
      ...slots,
    ];
    const signed = this.secrez.signExport(unsigned.join(","));
    return [
      "4",
      encryptedContent,
      Crypto.exportShortId(myPublicKey),
      myPublicKey,
      signed.signature,
      signed.pqSignature,
      String(publicKeys.length),
      ...slots,
    ];
  }

  decryptFile(encryptedContent, options) {
    if (typeof encryptedContent === "string") {
      encryptedContent = encryptedContent.split(",");
    }
    const version = encryptedContent[0];
    if (version === "3") {
      return this.decryptFileV3(encryptedContent, options);
    }
    if (version === "2") {
      return this.decryptFileV2(encryptedContent, options);
    }
    if (version === "1") {
      return this.decryptFileV1(encryptedContent, options);
    }
    if (version === "4") {
      return this.decryptFileV4(encryptedContent, options);
    }
    throw new Error("Unsupported version");
  }

  decryptFileV4(encryptedContent, options) {
    const [
      ,
      content,
      senderShort,
      senderIdentity,
      signature,
      pqSignature,
      recipientCount,
      ...slots
    ] = encryptedContent;
    const unsigned = [
      "4",
      content,
      senderShort,
      senderIdentity,
      recipientCount,
      ...slots,
    ].join(",");
    if (
      !this.secrez.verifyExport(
        unsigned,
        signature,
        pqSignature,
        senderIdentity
      )
    ) {
      throw new Error("The export signature is not valid");
    }
    const myPublicKey = this.secrez.getPublicKey();
    const trusted =
      senderIdentity === myPublicKey ||
      options.contactPublicKey === senderIdentity ||
      (options.contactsPublicKeys || []).indexOf(senderIdentity) !== -1;
    if (!trusted) {
      throw new Error("The sender is not a trusted contact");
    }
    if (
      options.contactPublicKey &&
      options.contactPublicKey !== senderIdentity &&
      senderIdentity !== myPublicKey
    ) {
      throw new Error("The sender is not a trusted contact");
    }
    const myShort = Crypto.exportShortId(myPublicKey);
    const count = parseInt(recipientCount, 10);
    let index = 0;
    let key;
    for (let n = 0; n < count; n++) {
      const short = slots[index++];
      const kind = slots[index++];
      if (kind === "self") {
        const wrapped = slots[index++];
        if (short === myShort) {
          key = this.secrez.decryptData(wrapped);
        }
      } else if (kind === "hybrid") {
        const ephemeralPublicKey = slots[index++];
        const kemCiphertext = slots[index++];
        const wrappedKey = slots[index++];
        if (short === myShort) {
          key = this.secrez.unwrapExportKey({
            ephemeralPublicKey,
            kemCiphertext,
            wrappedKey,
          });
        }
      } else {
        throw new Error("Unsupported version");
      }
    }
    if (!key) {
      throw new Error("The sender didn't encrypt the data for you");
    }
    return Crypto.decrypt(content, key, options.returnUint8Array);
  }

  decryptFileV3(encryptedContent, options) {
    const [, content, salt, n, r, p, keyLen, encryptedKey] = encryptedContent;
    if (!options.password) {
      throw new Error("A password is required");
    }
    const kdf = {
      salt,
      N: parseInt(n, 10),
      r: parseInt(r, 10),
      p: parseInt(p, 10),
      keyLen: parseInt(keyLen, 10),
    };
    if (
      !kdf.salt ||
      !Number.isInteger(kdf.N) ||
      !Number.isInteger(kdf.r) ||
      !Number.isInteger(kdf.p) ||
      !Number.isInteger(kdf.keyLen)
    ) {
      throw new Error("Unsupported version");
    }
    const derivedPassword = this.deriveExportV3Key(options.password, kdf);
    const key = Crypto.decrypt(encryptedKey, derivedPassword);
    return Crypto.decrypt(content, key, options.returnUint8Array);
  }

  decryptFileV2(encryptedContent, options) {
    const [, content, randomSaltB64, encryptedKey] = encryptedContent;
    if (!options.password) {
      throw new Error("A password is required");
    }
    const iterations = parseInt(options.iterations, 10);
    if (!iterations || iterations < 1) {
      throw new Error("A positive number of iterations is required");
    }
    const derivedPassword = this.deriveExportPasswordKey(
      options.password,
      iterations,
      randomSaltB64
    );
    const key = Crypto.decrypt(encryptedKey, derivedPassword);
    return Crypto.decrypt(content, key, options.returnUint8Array);
  }

  decryptFileV1(encryptedContent, options) {
    const [, content, passwordOrShortPublicKey, ...keys] = encryptedContent;
    if (keys && keys.length) {
      let myShort = this.shortPublicKey(this.secrez.getPublicKey());
      let contactPublicKey = options.contactPublicKey;
      if (!contactPublicKey) {
        for (let pk of options.contactsPublicKeys || []) {
          if (this.shortPublicKey(pk) === passwordOrShortPublicKey) {
            contactPublicKey = pk;
            break;
          }
        }
      }
      let key;
      for (let item of keys) {
        let short = item.substring(0, 16);
        item = item.substring(16);
        if (myShort === short) {
          key =
            myShort === passwordOrShortPublicKey
              ? this.secrez.decryptData(item)
              : this.secrez.decryptSharedData(item, contactPublicKey, true);
        }
      }
      if (!key) {
        throw new Error("The sender didn't encrypt the data for you");
      }
      return Crypto.decrypt(content, key);
    }
    if (!options.password) {
      throw new Error("A password is required");
    }
    return legacy.decryptWithPassword(
      content,
      passwordOrShortPublicKey,
      options.password,
      options.returnUint8Array
    );
  }
}

module.exports = FileCipher;
