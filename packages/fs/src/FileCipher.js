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
    return pk.split("$")[0].substring(0, 16);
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
    const key = Crypto.generateKey();
    const result = ["1", Crypto.encrypt(content, key)];
    const myShort = this.shortPublicKey(this.secrez.getPublicKey());
    result[2] = myShort;
    if (options.publicKeys) {
      for (let publicKey of options.publicKeys) {
        let short = this.shortPublicKey(publicKey);
        let encKey =
          short === myShort
            ? this.secrez.encryptData(key)
            : this.secrez.encryptSharedData(key, publicKey);
        result.push(short + encKey);
      }
    }
    return result;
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
    throw new Error("Unsupported version");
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
