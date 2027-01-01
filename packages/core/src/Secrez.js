const { homedir } = require("os");
const path = require("path");
const fs = require("fs-extra");
const _ = require("lodash");
const Crypto = require("@secrez/crypto");
const ConfigUtils = require("./config/ConfigUtils");
const VaultPermissions = require("./config/VaultPermissions");
const Entry = require("./Entry");
const { newAccountKdf } = require("./accountKdf");

const { DO_NOT_VERIFY, URL_SAFE } = require("./config/booleans");

module.exports = function () {
  let _secrez;
  const _Secrez = require("./_Secrez")();

  class Secrez {
    constructor() {
      this.config = _.clone(require("./config"));
      this.types = this.config.types;
    }

    async init(
      container = `${homedir()}/.secrez`,
      localWorkingDir = homedir()
    ) {
      if (
        process.env.NODE_ENV === "test" &&
        container === `${homedir()}/.secrez`
      ) {
        throw new Error(
          "You are not supposed to test Secrez in the default folder. This can lead to mistakes and loss of data."
        );
      }
      this.config = await ConfigUtils.setSecrez(
        this.config,
        container,
        localWorkingDir
      );
    }

    async hasAccount() {
      if (!this.config || !this.config.keysPath) {
        return false;
      }
      return (
        (await fs.pathExists(this.config.keysPathV5)) ||
        (await fs.pathExists(this.config.keysPathV4)) ||
        (await fs.pathExists(this.config.keysPath))
      );
    }

    async signup(password) {
      if (!this.config || !this.config.keysPath) {
        throw new Error("Secrez not initiated");
      }
      if (await this.hasAccount()) {
        throw new Error(
          "An account already exists. Please, sign in or chose a different container directory"
        );
      }
      const kdf = newAccountKdf();
      _secrez = new _Secrez(this);
      await _secrez.initV4(password, kdf);
      await this.persistNewAccount(kdf);
    }

    // Version 3 signup, kept so a vault can be opened and migrated.
    // New accounts use signup(), which writes version 5.
    async signupV3(password, iterations) {
      if (!this.config || !this.config.keysPath) {
        throw new Error("Secrez not initiated");
      }
      if (await this.hasAccount()) {
        throw new Error(
          "An account already exists. Please, sign in or chose a different container directory"
        );
      }
      _secrez = new _Secrez(this);
      await _secrez.init(password, iterations);
      const id = Crypto.b64Hash(Crypto.generateKey());
      const { sign, box, key, hash } = await _secrez.signup();
      this.masterKeyHash = hash;
      this.keyMigrated = false;
      const data = {
        id,
        sign,
        box,
        key,
        hash,
        when: _secrez.encrypt(Date.now().toString()),
        version: 3,
      };
      _secrez.setConf(
        await this.signAndSave(data, this.config.keysPath),
        DO_NOT_VERIFY
      );
    }

    async persistNewAccount(kdf, extras = {}) {
      const id = Crypto.b64Hash(Crypto.generateKey());
      const { sign, box, key, hash } = await _secrez.signup();
      sign.alg = "ed25519";
      box.alg = "x25519";
      const exchange = _secrez.addExchangeKeys();
      this.masterKeyHash = hash;
      this.keyMigrated = false;
      const data = Object.assign(
        {
          id,
          sign,
          box,
          kem: exchange.kem,
          pqsign: exchange.pqsign,
          key,
          hash,
          when: _secrez.encrypt(Date.now().toString()),
          version: 5,
          kdf,
          cipher: "xsalsa20-poly1305",
        },
        extras
      );
      _secrez.setConf(
        await this.signAndSave(data, this.config.keysPathV5),
        DO_NOT_VERIFY
      );
    }

    async signin(password, iterations) {
      if (!this.config || !this.config.keysPath) {
        throw new Error("Secrez not initiated");
      }
      this.keyMigrated = false;
      this.keyMigratedFrom = undefined;
      if (await fs.pathExists(this.config.keysPathV5)) {
        const conf = JSON.parse(
          await fs.readFile(this.config.keysPathV5, "utf8")
        );
        return this.signinWithConf(conf, password, { version: 5 });
      }
      if (await fs.pathExists(this.config.keysPathV4)) {
        const conf = JSON.parse(
          await fs.readFile(this.config.keysPathV4, "utf8")
        );
        await this.signinWithConf(conf, password, { version: 4 });
        await this.migrateToV5();
        return 0;
      }
      if (!(await fs.pathExists(this.config.keysPath))) {
        throw new Error("Account not set yet");
      }
      if (!iterations) {
        const env = await ConfigUtils.getEnv(this.config);
        iterations = env.iterations;
      }
      if (!iterations || iterations !== parseInt(iterations.toString())) {
        throw new Error("Iterations is missed");
      }
      iterations = parseInt(iterations);
      const conf = JSON.parse(await fs.readFile(this.config.keysPath, "utf8"));
      await this.signinWithConf(conf, password, {
        version: 3,
        iterations,
      });
      await this.migrateToV4();
      await this.migrateToV5();
      return 0;
    }

    async signinWithConf(conf, password, options) {
      const data = conf.data;
      _secrez = new _Secrez(this);
      if (options.version === 4 || options.version === 5) {
        await _secrez.initV4(password, data.kdf);
      } else {
        await _secrez.init(password, options.iterations);
      }
      /* istanbul ignore if  */
      if (!data.key) {
        throw new Error("No valid data found");
      }
      const masterKeyHash = await _secrez.signin(data);
      this.setMasterKeyHash(conf, masterKeyHash);
      return 0;
    }

    async migrateToV4() {
      const conf = _secrez.migrateToV4();
      await this.writeKeyFile(this.config.keysPathV4, conf);
      _secrez.setConf(conf, DO_NOT_VERIFY);
      this.keyMigrated = true;
      this.keyMigratedFrom = 3;
    }

    async migrateToV5() {
      const conf = _secrez.migrateToV5();
      await this.writeKeyFile(this.config.keysPathV5, conf);
      _secrez.setConf(conf, DO_NOT_VERIFY);
      this.keyMigrated = true;
      if (!this.keyMigratedFrom) {
        this.keyMigratedFrom = 4;
      }
    }

    async listOtpFiles() {
      if (!this.config || !this.config.otpPath) {
        return [];
      }
      if (!(await fs.pathExists(this.config.otpPath))) {
        return [];
      }
      const names = await fs.readdir(this.config.otpPath);
      return names
        .filter((name) => name.endsWith(".json"))
        .sort()
        .map((name) => path.join(this.config.otpPath, name));
    }

    async createOtps(count) {
      this.assertLoggedIn();
      if (!Number.isInteger(count) || count < 1 || count > 20) {
        throw new Error("The number of one-time codes must be from 1 to 20");
      }
      await VaultPermissions.ensureDir(this.config.otpPath);
      const codes = [];
      for (let i = 0; i < count; i++) {
        const created = _secrez.createOtp();
        const name = `${Crypto.uint8ArrayToHex(Crypto.randomBytes(12))}.json`;
        await this.writeKeyFile(
          path.join(this.config.otpPath, name),
          created.envelope
        );
        codes.push(created.code);
      }
      return codes;
    }

    async listOtps() {
      this.assertLoggedIn();
      const codes = [];
      for (const file of await this.listOtpFiles()) {
        const envelope = JSON.parse(await fs.readFile(file, "utf8"));
        codes.push(_secrez.readOtpCode(envelope));
      }
      return codes;
    }

    async signinWithOtp(code) {
      if (!this.config || !this.config.keysPath) {
        throw new Error("Secrez not initiated");
      }
      const keyPath = (await fs.pathExists(this.config.keysPathV5))
        ? this.config.keysPathV5
        : this.config.keysPathV4;
      if (!(await fs.pathExists(keyPath))) {
        throw new Error("A one-time code needs a version 4 key");
      }
      const files = await this.listOtpFiles();
      if (!files.length) {
        throw new Error("No one-time codes are available");
      }
      const conf = JSON.parse(await fs.readFile(keyPath, "utf8"));
      _secrez = new _Secrez(this);
      let matched = null;
      for (const file of files) {
        let envelope;
        try {
          envelope = JSON.parse(await fs.readFile(file, "utf8"));
        } catch (e) {
          continue;
        }
        if (_secrez.openWithOtp(code, envelope, conf.data)) {
          matched = file;
          break;
        }
      }
      if (!matched) {
        throw new Error("Wrong code");
      }
      this.setMasterKeyHash(conf, conf.data.hash);
      await fs.remove(matched);
      if (conf.data.version !== 5) {
        await this.migrateToV5();
      }
      return 0;
    }

    async derivePassword(password, iterations) {
      return await _Secrez.derivePassword(password, iterations);
    }

    async writeKeyFile(filePath, conf) {
      const tmp = path.join(
        this.config.tmpPath,
        `${path.basename(filePath)}.tmp`
      );
      await VaultPermissions.writeFile(tmp, JSON.stringify(conf));
      await fs.move(tmp, filePath, { overwrite: true });
      await fs.chmod(filePath, VaultPermissions.fileMode);
    }

    async signAndSave(data, filePath = this.config.keysPath) {
      const conf = _secrez.signData(data);
      await this.writeKeyFile(filePath, conf);
      return conf;
    }

    async saveIterations(iterations) {
      const env = await ConfigUtils.getEnv(this.config);
      env.iterations = iterations;
      await ConfigUtils.putEnv(this.config, env);
    }

    getConf() {
      this.assertLoggedIn();
      return _secrez.conf;
    }

    getPublicKey() {
      this.assertLoggedIn();
      const data = _secrez.conf.data;
      if (data.version === 5) {
        return Crypto.formatV5PublicKey(
          data.box.publicKey,
          data.sign.publicKey,
          data.kem.publicKey,
          data.pqsign.publicKey
        );
      }
      return data.box.publicKey + "$" + data.sign.publicKey;
    }

    async readConf() {
      if (!this.config || !this.config.keysPath) {
        throw new Error("Secrez not initiated");
      }
      const filePath = (await fs.pathExists(this.config.keysPathV5))
        ? this.config.keysPathV5
        : (await fs.pathExists(this.config.keysPathV4))
        ? this.config.keysPathV4
        : this.config.keysPath;
      if (await fs.pathExists(filePath)) {
        return JSON.parse(await fs.readFile(filePath, "utf8"));
      } else {
        throw new Error("Account not set yet");
      }
    }

    async upgradeAccount(password, iterations) {
      let data = await _secrez.changePassword(password, iterations);
      const filePath =
        data.version === 5
          ? this.config.keysPathV5
          : data.version === 4
          ? this.config.keysPathV4
          : this.config.keysPath;
      _secrez.setConf(await this.signAndSave(data, filePath), DO_NOT_VERIFY);
    }

    async verifyPassword(password) {
      return await _secrez.verifyPassword(password);
    }

    signMessage(message) {
      this.assertLoggedIn();
      return _secrez.signMessage(message);
    }

    verifySignedMessage(message, signature, publicKey) {
      return Crypto.verifySignature(
        message,
        signature,
        Crypto.bs64.decode(publicKey || this.getConf().data.sign.publicKey)
      );
    }

    setMasterKeyHash(conf, masterKeyHash) {
      /* istanbul ignore if  */
      if (!_secrez.setConf(conf)) {
        throw new Error("keys.json looks corrupted");
      }
      this.masterKeyHash = masterKeyHash;
    }

    assertLoggedIn() {
      if (!this.masterKeyHash) {
        throw new Error("User not logged");
      }
    }

    preserveEntry(prev, next) {
      let options = prev.get();
      for (let o in options) {
        if (!next[o]) {
          next.set(o, options[o]);
        }
      }
      return next;
    }

    encryptData(data, urlSafe) {
      this.assertLoggedIn();
      return _secrez.encrypt(data, urlSafe);
    }

    decryptData(encryptedData, urlSafe, returnUint8Array) {
      this.assertLoggedIn();
      return _secrez.decrypt(encryptedData, urlSafe, returnUint8Array);
    }

    preEncryptData(data) {
      this.assertLoggedIn();
      return _secrez.preEncrypt(data);
    }

    preDecryptData(encryptedData) {
      this.assertLoggedIn();
      return _secrez.preDecrypt(encryptedData);
    }

    encryptSharedData(data, publicKey) {
      this.assertLoggedIn();
      return _secrez.encryptShared(data, publicKey);
    }

    wrapExportKey(fileKey, recipientIdentity) {
      this.assertLoggedIn();
      return _secrez.wrapExportKey(fileKey, recipientIdentity);
    }

    unwrapExportKey(slot) {
      this.assertLoggedIn();
      return _secrez.unwrapExportKey(slot);
    }

    signExport(payload) {
      this.assertLoggedIn();
      return _secrez.signExport(payload);
    }

    verifyExport(payload, signature, pqSignature, senderIdentity) {
      const parsed = Crypto.parsePublicIdentity(senderIdentity);
      if (!parsed || parsed.version !== 5) {
        return false;
      }
      try {
        return (
          Crypto.verifySignature(payload, signature, parsed.sign) &&
          Crypto.verifyMlDsa(payload, pqSignature, parsed.pqsign)
        );
      } catch (e) {
        return false;
      }
    }

    decryptSharedData(encryptedData, publicKey) {
      this.assertLoggedIn();
      return _secrez.decryptShared(encryptedData, publicKey);
    }

    encryptEntry(entry, useTs) {
      if (!entry || entry.constructor.name !== "Entry") {
        throw new Error("An Entry instance is expected as parameter");
      }

      const { type, name, content, preserveContent, id } = entry.get();

      this.assertLoggedIn();
      if (!ConfigUtils.isValidType(type)) {
        throw new Error("Unsupported type");
      }

      let ts =
        useTs && entry.ts
          ? entry.ts
          : Crypto.getTimestampWithMicroseconds().join(".");
      let encryptedEntry = new Entry({
        id,
        type,
        ts,
      });
      if (name) {
        let encryptedName =
          type +
          _secrez.encrypt(
            JSON.stringify({
              i: id,
              t: ts,
              n: name,
            }),
            URL_SAFE
          );
        let extraName;
        if (encryptedName.length > 255) {
          extraName = encryptedName.substring(254);
          encryptedName = encryptedName.substring(0, 254) + "$";
        }

        encryptedEntry.set({
          encryptedName,
          extraName,
        });

        if (preserveContent) {
          encryptedEntry = this.preserveEntry(entry, encryptedEntry);
        }
      }
      if (content) {
        encryptedEntry.set({
          encryptedContent: _secrez.encrypt(
            JSON.stringify({
              i: id,
              t: ts,
              c: content,
            })
          ),
        });
        if (preserveContent) {
          encryptedEntry = this.preserveEntry(entry, encryptedEntry);
        }
      }
      return encryptedEntry;
    }

    decryptEntry(encryptedEntry, urlSafe) {
      if (!encryptedEntry || encryptedEntry.constructor.name !== "Entry") {
        throw new Error("An Entry instance is expected as parameter");
      }

      const {
        encryptedContent,
        extraName,
        encryptedName,
        preserveContent,
        nameId,
        nameTs,
      } = encryptedEntry.get();

      this.assertLoggedIn();
      try {
        if (encryptedName) {
          let data = encryptedName;
          if (extraName) {
            data = encryptedName.substring(0, 254) + extraName;
          }
          let type = parseInt(data[0]);
          let e = JSON.parse(_secrez.decrypt(data.substring(1), URL_SAFE));
          let id = e.i;
          let ts = e.t;
          let name = e.n;
          let content = "";

          // during the indexing internalFS reads only the names of the files
          if (encryptedContent) {
            let e = JSON.parse(_secrez.decrypt(encryptedContent));
            if (id !== e.i || ts !== e.t) {
              throw new Error("Data is corrupted");
            }
            content = e.c;
          }

          let decryptedEntry = new Entry({
            id,
            type,
            ts,
            name,
            content,
          });

          if (preserveContent) {
            decryptedEntry = this.preserveEntry(encryptedEntry, decryptedEntry);
          }

          return decryptedEntry;
        }

        // when the encryptedName has been already decrypted and we need only the content
        if (encryptedContent) {
          let e = JSON.parse(_secrez.decrypt(encryptedContent));

          if ((nameId && e.i !== nameId) || (nameTs && e.t !== nameTs)) {
            throw new Error("Content is corrupted");
          }

          let decryptedEntry = new Entry({
            id: e.i,
            ts: e.t,
            content: e.c,
          });

          if (preserveContent) {
            decryptedEntry = this.preserveEntry(encryptedEntry, decryptedEntry);
          }

          return decryptedEntry;
        }
      } catch (e) {
        if (e.message === "Data is corrupted") {
          throw e;
        } else if (e.message === "Content is corrupted") {
          throw e;
        }
        throw new Error("Fatal error during decryption");
      }

      throw new Error("Missing parameters");
    }

    signout() {
      if (this.masterKeyHash) {
        _secrez.clearSecrets();
        delete this.masterKeyHash;
        _secrez = undefined;
      } else {
        throw new Error("User not logged");
      }
    }
  }

  return Secrez;
};
