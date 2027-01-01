const chai = require("chai");
const assert = chai.assert;
const path = require("path");
const Crypto = require("@secrez/crypto");
const Secrez = require("../src/Secrez")();
const Secrez2 = require("../src/Secrez")();

const Entry = require("../src/Entry");
const fs = require("fs-extra");
const config = require("../src/config");
const {
  accountScryptParams,
  PROD_N,
  newAccountKdf,
} = require("../src/accountKdf");
const _Secrez = require("../src/_Secrez")();

const {
  password,
  newPassword,
  iterations,
  hash23456iterationsNoSalt,
} = require("./fixtures");

describe("#Secrez", function () {
  let rootDir = path.resolve(__dirname, "../tmp/test/secrez");
  let rootDir2 = path.resolve(__dirname, "../tmp/test/secrez2");

  let secrez;
  let secrez2;
  let masterKeyHash;

  const D = config.types.DIR;
  const F = config.types.TEXT;

  describe("default secrez dir", function () {
    it("should throw trying to test in the default ~/.secrez folder", async function () {
      try {
        secrez = new Secrez();
        await secrez.init();
        assert.isTrue(false);
      } catch (e) {
        assert.equal(
          e.message,
          "You are not supposed to test Secrez in the default folder. This can lead to mistakes and loss of data."
        );
      }
    });
  });

  describe("custom (testing) secrez dir", function () {
    before(async function () {
      await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
      secrez = new Secrez();
      await secrez.init(rootDir);
      secrez2 = new Secrez2();
      await secrez2.init(rootDir2);
    });

    describe("accountScryptParams", function () {
      it("should use the production cost outside tests", function () {
        const previous = process.env.NODE_ENV;
        process.env.NODE_ENV = "production";
        try {
          assert.equal(accountScryptParams().N, PROD_N);
        } finally {
          process.env.NODE_ENV = previous;
        }
      });
    });

    describe("derivePassword", async function () {
      it("should derive a password and obtain a predeterminded hash", async function () {
        let derivedPassword = await secrez.derivePassword(password, iterations);
        assert.equal(
          Crypto.b64Hash(derivedPassword),
          hash23456iterationsNoSalt
        );
      });
    });

    describe("signup and signin", async function () {
      beforeEach(async function () {
        await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
        secrez = new Secrez();
      });

      it("should signup the user and signin without saving the iterations", async function () {
        await secrez.init(rootDir);
        await secrez.signup(password, iterations);

        assert.isTrue(await fs.pathExists(secrez.config.keysPathV5));
        masterKeyHash = secrez.masterKeyHash;
        secrez.signout();
        assert.isUndefined(secrez.masterKeyHash);
        await secrez.signin(password, iterations);
        assert.equal(masterKeyHash, secrez.masterKeyHash);
      });

      it("should signup in two instances without conflicts", async function () {
        await secrez.init(rootDir);
        await secrez.signup(password, iterations);

        await secrez2.init(rootDir2);
        await secrez2.signup(password, iterations);

        assert.notEqual(secrez.getConf().data.id, secrez2.getConf().data.id);
      });

      it("should signup the user and signin saved the iterations", async function () {
        await secrez.init(rootDir);
        await secrez.signup(password, iterations);
        await secrez.saveIterations(iterations);
        assert.isTrue(await fs.pathExists(secrez.config.keysPathV5));
        assert.isTrue(await fs.pathExists(secrez.config.envPath));
        masterKeyHash = secrez.masterKeyHash;
        secrez.signout();
        assert.isUndefined(secrez.masterKeyHash);
        await secrez.signin(password);
        assert.equal(masterKeyHash, secrez.masterKeyHash);
      });

      it("should signup with version one, and signin and upgrade to version two", async function () {
        await secrez.init(rootDir);
        await secrez.signup(password, iterations, "1");
        await secrez.saveIterations(iterations);
        masterKeyHash = secrez.masterKeyHash;
        secrez.signout();
        await secrez.signin(password);
        secrez.signout();
        await secrez.signin(password);
        assert.equal(masterKeyHash, secrez.masterKeyHash);
      });

      it("should signup the user, change password and signin", async function () {
        await secrez.init(rootDir);
        await secrez.signup(password, iterations);
        await secrez.saveIterations(iterations);
        masterKeyHash = secrez.masterKeyHash;
        await secrez.upgradeAccount(newPassword);
        secrez.signout();
        assert.isUndefined(secrez.masterKeyHash);
        await secrez.signin(newPassword);
        assert.equal(masterKeyHash, secrez.masterKeyHash);
      });

      it("should refuse to change the iteration count of a version 4 key", async function () {
        await secrez.init(rootDir);
        await secrez.signup(password, iterations);
        try {
          await secrez.upgradeAccount(undefined, iterations + 100);
          assert.isFalse(true);
        } catch (e) {
          assert.match(e.message, /iteration count/);
        }
        secrez.signout();
        await secrez.signin(password);
        assert.isOk(secrez.getPublicKey());
      });

      it("should refuse to change password and iterations together on version 4", async function () {
        await secrez.init(rootDir);
        await secrez.signup(password, iterations);
        try {
          await secrez.upgradeAccount(newPassword, iterations + 100);
          assert.isFalse(true);
        } catch (e) {
          assert.match(e.message, /iteration count/);
        }
        assert.isTrue(await secrez.verifyPassword(password));
      });

      it("should clear secrets from memory on signout", async function () {
        await secrez.init(rootDir);
        await secrez.signup(password, iterations);
        const encrypted = secrez.encryptData("some secret");
        secrez2 = new Secrez2();
        await secrez2.init(rootDir2);
        await secrez2.signup(password, iterations);
        secrez.encryptSharedData("shared secret", secrez2.getPublicKey());
        secrez.signout();
        assert.isUndefined(secrez.masterKeyHash);
        assert.throws(() => secrez.encryptData("x"), /User not logged/);
        await secrez.signin(password, iterations);
        assert.equal(secrez.decryptData(encrypted), "some secret");
      });

      it("should report whether the inner account is initiated", async function () {
        const inner = new _Secrez({});
        assert.isFalse(await inner.isInitiated());
        await inner.initV4(password, newAccountKdf());
        assert.isTrue(await inner.isInitiated());
      });

      it("should return the old public key format for a version 3 account", async function () {
        await secrez.init(rootDir);
        await secrez.signupV3(password, iterations);
        const publicKey = secrez.getPublicKey();
        assert.equal(publicKey.split("$").length, 2);
        assert.isTrue(Crypto.isValidSecrezPublicKey(publicKey));
        assert.isFalse(Crypto.isExchangePublicKey(publicKey));
      });

      it("should migrate a version 4 key file to version 5", async function () {
        await secrez.init(rootDir);
        await secrez.signupV3(password, iterations);
        secrez.signout();
        await secrez.signin(password, iterations);
        const hash = secrez.masterKeyHash;
        secrez.signout();
        await fs.remove(secrez.config.keysPathV5);
        await secrez.signin(password);
        assert.equal(hash, secrez.masterKeyHash);
        assert.isTrue(secrez.keyMigrated);
        assert.equal(secrez.keyMigratedFrom, 4);
        assert.isTrue(await fs.pathExists(secrez.config.keysPathV5));
        assert.isTrue(Crypto.isExchangePublicKey(secrez.getPublicKey()));
      });

      it("should open a version 4 account with a one-time code and migrate it", async function () {
        await secrez.init(rootDir);
        await secrez.signupV3(password, iterations);
        secrez.signout();
        await secrez.signin(password, iterations);
        const hash = secrez.masterKeyHash;
        const [code] = await secrez.createOtps(1);
        secrez.signout();
        await fs.remove(secrez.config.keysPathV5);
        const again = new Secrez();
        await again.init(rootDir);
        await again.signinWithOtp(code);
        assert.equal(hash, again.masterKeyHash);
        assert.equal(again.keyMigratedFrom, 4);
        assert.isTrue(await fs.pathExists(again.config.keysPathV5));
      });

      it("should open the account with a one-time code and delete that file", async function () {
        await secrez.init(rootDir);
        await secrez.signup(password);
        const encrypted = secrez.encryptData("otp secret");
        const hash = secrez.masterKeyHash;
        const codes = await secrez.createOtps(2);
        assert.equal(codes.length, 2);
        assert.match(codes[0], /^[A-HJKMNP-Z]{10}$/);
        const files = await secrez.listOtpFiles();
        assert.equal(files.length, 2);
        const raw = await fs.readFile(files[0], "utf8");
        assert.notInclude(raw, codes[0]);
        assert.notInclude(raw, codes[1]);
        const stat = await fs.stat(files[0]);
        assert.equal(stat.mode & 0o777, 0o600);
        assert.sameMembers(await secrez.listOtps(), codes);
        secrez.signout();
        try {
          await secrez.signinWithOtp("");
          assert.fail("an empty code should be rejected");
        } catch (e) {
          assert.equal(e.message, "Wrong code");
        }
        try {
          await secrez.signinWithOtp("nope");
          assert.fail("wrong code should be rejected");
        } catch (e) {
          assert.equal(e.message, "Wrong code");
        }
        assert.equal((await secrez.listOtpFiles()).length, 2);
        const badFile = path.join(secrez.config.otpPath, "000-bad.json");
        await fs.writeFile(badFile, "{");
        await secrez.signinWithOtp(codes[0].toLowerCase());
        assert.equal(secrez.masterKeyHash, hash);
        assert.equal(secrez.decryptData(encrypted), "otp secret");
        assert.isTrue(await fs.pathExists(badFile));
        await fs.remove(badFile);
        assert.deepEqual(await secrez.listOtps(), [codes[1]]);
        secrez.signout();
        try {
          await secrez.signinWithOtp(codes[0]);
          assert.fail("a used code should be rejected");
        } catch (e) {
          assert.equal(e.message, "Wrong code");
        }
        await secrez.signinWithOtp(codes[1]);
        secrez.signout();
        try {
          await secrez.signinWithOtp(codes[1]);
          assert.fail("no codes should be left");
        } catch (e) {
          assert.equal(e.message, "No one-time codes are available");
        }
      });

      it("should reject a one-time code that unwraps a different key", async function () {
        await secrez.init(rootDir);
        await secrez.signup(password);
        const [code] = await secrez.createOtps(1);
        const [file] = await secrez.listOtpFiles();
        const envelope = JSON.parse(await fs.readFile(file, "utf8"));
        const derived = Crypto.bs64.encode(
          Crypto.scryptKey(code, Crypto.bs64.decode(envelope.kdf.salt), {
            N: envelope.kdf.N,
            r: envelope.kdf.r,
            p: envelope.kdf.p,
            keyLen: envelope.kdf.keyLen,
          })
        );
        envelope.key = Crypto.encrypt(Crypto.generateKey(), derived);
        await fs.writeFile(file, JSON.stringify(envelope));
        secrez.signout();
        try {
          await secrez.signinWithOtp(code);
          assert.fail("a mismatched key should be rejected");
        } catch (e) {
          assert.equal(e.message, "Wrong code");
        }
        assert.isTrue(await fs.pathExists(file));
        assert.isUndefined(secrez.masterKeyHash);
      });

      it("should refuse an out of range one-time code count", async function () {
        const bare = new Secrez();
        assert.deepEqual(await bare.listOtpFiles(), []);
        try {
          await bare.signinWithOtp("WR3TXXLR");
          assert.fail("not initiated");
        } catch (e) {
          assert.equal(e.message, "Secrez not initiated");
        }
        await secrez.init(rootDir);
        assert.deepEqual(await secrez.listOtpFiles(), []);
        await secrez.signup(password);
        try {
          await secrez.createOtps(0);
          assert.fail("zero codes");
        } catch (e) {
          assert.match(e.message, /from 1 to 20/);
        }
        try {
          await secrez.createOtps(21);
          assert.fail("too many codes");
        } catch (e) {
          assert.match(e.message, /from 1 to 20/);
        }
        secrez.signout();
        try {
          await secrez.createOtps(1);
          assert.fail("signed out");
        } catch (e) {
          assert.equal(e.message, "User not logged");
        }
      });

      it("should refuse a one-time code before the key is version 4", async function () {
        await secrez.init(rootDir);
        await secrez.signupV3(password, iterations);
        secrez.signout();
        try {
          await secrez.signinWithOtp("WR3TXXLR");
          assert.fail("version 3");
        } catch (e) {
          assert.match(e.message, /version 4/);
        }
      });

      it("should accept a password in either unicode form", async function () {
        await secrez.init(rootDir);
        const composed = "caf\u00e9";
        const decomposed = "cafe\u0301";
        await secrez.signup(composed);
        const hash = secrez.masterKeyHash;
        secrez.signout();
        await secrez.signin(decomposed);
        assert.equal(hash, secrez.masterKeyHash);
      });

      it("should migrate a version 3 key and keep the master key", async function () {
        await secrez.init(rootDir);
        await secrez.signupV3(password, iterations);
        const hash = secrez.masterKeyHash;
        const savedV3 = JSON.parse(
          await fs.readFile(secrez.config.keysPath, "utf8")
        );
        secrez.signout();
        await secrez.signin(password, iterations);
        assert.isTrue(secrez.keyMigrated);
        assert.equal(hash, secrez.masterKeyHash);
        assert.isTrue(await fs.pathExists(secrez.config.keysPath));
        const v3After = JSON.parse(
          await fs.readFile(secrez.config.keysPath, "utf8")
        );
        assert.deepEqual(v3After, savedV3);
        const v4 = JSON.parse(
          await fs.readFile(secrez.config.keysPathV4, "utf8")
        );
        assert.equal(v4.data.version, 4);
        assert.equal(v4.data.migratedFrom, 3);
        assert.equal(v4.data.kdf.name, "scrypt");
        assert.equal(v4.data.cipher, "xsalsa20-poly1305");
        assert.equal(v4.data.sign.alg, "ed25519");
        assert.equal(v4.data.box.alg, "x25519");
        assert.equal(v4.data.hash, hash);
        assert.isTrue(await fs.pathExists(secrez.config.keysPathV5));
        const v5 = JSON.parse(
          await fs.readFile(secrez.config.keysPathV5, "utf8")
        );
        assert.equal(v5.data.version, 5);
        assert.equal(v5.data.kdf.salt, v4.data.kdf.salt);
        assert.equal(v5.data.key, v4.data.key);
        assert.equal(v5.data.kem.alg, "ml-kem-768");
        assert.equal(v5.data.pqsign.alg, "ml-dsa-65");
        assert.isOk(v5.signature);
        assert.isOk(v5.pqSignature);
        secrez.signout();
        await secrez.signin(password);
        assert.isFalse(secrez.keyMigrated);
        assert.equal(hash, secrez.masterKeyHash);
      });

      it("should change a version 3 password wrapping before migration", async function () {
        await secrez.init(rootDir);
        await secrez.signupV3(password, iterations);
        assert.isTrue(await secrez.verifyPassword(password));
        const hash = secrez.masterKeyHash;
        await secrez.upgradeAccount(undefined, iterations + 100);
        secrez.signout();
        await secrez.signin(password, iterations + 100);
        assert.equal(hash, secrez.masterKeyHash);
      });

      it("should read a saved iteration count when migrating", async function () {
        await secrez.init(rootDir);
        await secrez.signupV3(password, iterations);
        await secrez.saveIterations(iterations);
        const hash = secrez.masterKeyHash;
        secrez.signout();
        await secrez.signin(password);
        assert.equal(hash, secrez.masterKeyHash);
        assert.isTrue(await fs.pathExists(secrez.config.keysPathV4));
      });

      it("should reject an empty password", async function () {
        await secrez.init(rootDir);
        try {
          await secrez.signup("");
          assert.isFalse(true);
        } catch (e) {
          assert.equal(e.message, "Not a valid string");
        }
      });

      it("should not write version 4 when the version 3 password is wrong", async function () {
        await secrez.init(rootDir);
        await secrez.signupV3(password, iterations);
        secrez.signout();
        try {
          await secrez.signin("wrongPassword", iterations);
          assert.isFalse(true);
        } catch (e) {
          assert.equal(
            e.message,
            "Wrong password or wrong number of iterations"
          );
        }
        assert.isFalse(await fs.pathExists(secrez.config.keysPathV4));
      });

      describe("should throw an error", async function () {
        it("trying to signup if Secrez has not been initiated", async function () {
          try {
            await secrez.signup(password, iterations);
            assert.isFalse(true);
          } catch (e) {
            assert.equal(e.message, "Secrez not initiated");
          }
          try {
            await secrez.signupV3(password, iterations);
            assert.isFalse(true);
          } catch (e) {
            assert.equal(e.message, "Secrez not initiated");
          }
          assert.isFalse(await secrez.hasAccount());
        });

        it("trying to signin if Secrez has not been initiated", async function () {
          try {
            await secrez.signin(password, iterations);
            assert.isFalse(true);
          } catch (e) {
            assert.equal(e.message, "Secrez not initiated");
          }
        });

        it("trying to signup if account already exists", async function () {
          await secrez.init(rootDir);
          await secrez.signup(password, iterations);
          try {
            await secrez.signup(password, iterations);
            assert.isFalse(true);
          } catch (e) {
            assert.equal(
              e.message,
              "An account already exists. Please, sign in or chose a different container directory"
            );
          }
          try {
            await secrez.signupV3(password, iterations);
            assert.isFalse(true);
          } catch (e) {
            assert.equal(
              e.message,
              "An account already exists. Please, sign in or chose a different container directory"
            );
          }
        });

        it("trying to migrate without the iteration count", async function () {
          await secrez.init(rootDir);
          await secrez.signupV3(password, iterations);
          secrez.signout();
          try {
            await secrez.signin(password);
            assert.isFalse(true);
          } catch (e) {
            assert.equal(e.message, "Iterations is missed");
          }
          assert.isFalse(await fs.pathExists(secrez.config.keysPathV4));
        });

        it("trying to signin if account is not set yet", async function () {
          await secrez.init(rootDir);
          try {
            await secrez.signin(password, iterations);
            assert.isFalse(true);
          } catch (e) {
            assert.equal(e.message, "Account not set yet");
          }
        });

        it("should sign in to a version 4 account without an iteration count", async function () {
          await secrez.init(rootDir);
          await secrez.signup(password, iterations);
          const hash = secrez.masterKeyHash;
          secrez.signout();
          await secrez.signin(password);
          assert.equal(hash, secrez.masterKeyHash);
        });

        it("trying to signin with the wrong password", async function () {
          await secrez.init(rootDir);
          await secrez.signup(password, iterations);
          try {
            await secrez.signin("wrongPassword", iterations);
            assert.isFalse(true);
          } catch (e) {
            assert.equal(e.message, "Wrong password");
          }
        });

        it("should ignore a wrong iteration count on a version 4 account", async function () {
          await secrez.init(rootDir);
          await secrez.signup(password, iterations);
          const hash = secrez.masterKeyHash;
          secrez.signout();
          await secrez.signin(password, iterations - 1);
          assert.equal(hash, secrez.masterKeyHash);
        });

        it("trying to signin with the right password but using a wrong hash on file", async function () {
          await secrez.init(rootDir);
          await secrez.signup(password, iterations);
          let conf = JSON.parse(
            await fs.readFile(secrez.config.keysPathV5, "utf8")
          );
          conf.data.hash = hash23456iterationsNoSalt;
          await fs.writeFile(secrez.config.keysPathV5, JSON.stringify(conf));
          try {
            await secrez.signin(password, iterations);
            assert.isFalse(true);
          } catch (e) {
            assert.equal(
              e.message,
              "Hash on file does not match the master key"
            );
          }
        });

        it("should refuse a version 5 key file whose signature was changed", async function () {
          await secrez.init(rootDir);
          await secrez.signup(password, iterations);
          let conf = JSON.parse(
            await fs.readFile(secrez.config.keysPathV5, "utf8")
          );
          const signature = Crypto.bs64.decode(conf.signature);
          signature[0] = signature[0] ^ 1;
          conf.signature = Crypto.bs64.encode(signature);
          await fs.writeFile(secrez.config.keysPathV5, JSON.stringify(conf));
          secrez.signout();
          try {
            await secrez.signin(password);
            assert.isFalse(true);
          } catch (e) {
            assert.equal(e.message, "The configuration file is corrupted");
          }
        });

        it("should refuse a version 5 key file that is missing the second signature", async function () {
          await secrez.init(rootDir);
          await secrez.signup(password, iterations);
          let conf = JSON.parse(
            await fs.readFile(secrez.config.keysPathV5, "utf8")
          );
          delete conf.pqSignature;
          await fs.writeFile(secrez.config.keysPathV5, JSON.stringify(conf));
          secrez.signout();
          try {
            await secrez.signin(password);
            assert.isFalse(true);
          } catch (e) {
            assert.equal(e.message, "The configuration file is corrupted");
          }
        });

        it("trying to sign out if never signed-in", async function () {
          await secrez.init(rootDir);
          try {
            secrez.signout();
            assert.isFalse(true);
          } catch (e) {
            assert.equal(e.message, "User not logged");
          }
        });
      });
    });

    describe("encryptEntry and decryptEntry", async function () {
      beforeEach(async function () {
        await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
        secrez = new Secrez();
        await secrez.init(rootDir);
      });

      it("should encrypt a name and decrypt it", async function () {
        await secrez.signup(password, iterations);
        let name = "some random data";
        let id = Crypto.getRandomId();
        let encryptedData = secrez.encryptEntry(
          new Entry({ id, type: D, name, preserveContent: true })
        );
        let decryptedData = secrez.decryptEntry(encryptedData);
        assert.equal(name, decryptedData.name);
        assert.equal(id, decryptedData.id);
      });

      it("should encrypt a very long name and decrypt it", async function () {
        await secrez.signup(password, iterations);
        let name =
          "山东恒美百特新能源环保设备有限公司是国内大型的新能源环保设备制造商，注册商标“恒美百特”。公司集研发、生产、销售、服务四位于";
        let id = Crypto.getRandomId();
        let encryptedData = secrez.encryptEntry(
          new Entry({ id, type: D, name, preserveContent: true })
        );
        let decryptedData = secrez.decryptEntry(encryptedData);
        assert.equal(name, decryptedData.name);
        assert.equal(id, decryptedData.id);
      });

      it("should encrypt name and content and decrypt it", async function () {
        await secrez.signup(password, iterations);
        let name = "some random data";
        let content = "some random content";
        let id = Crypto.getRandomId();
        let encryptedData = secrez.encryptEntry(
          new Entry({ id, type: F, name, content })
        );
        encryptedData.preserveContent = true;
        assert.equal(name, secrez.decryptEntry(encryptedData).name);
        assert.equal(content, secrez.decryptEntry(encryptedData).content);
      });

      it("should encrypt only the content and decrypt it", async function () {
        await secrez.signup(password, iterations);
        let content = "some random content";
        let id = Crypto.getRandomId();
        let encryptedData = secrez.encryptEntry(
          new Entry({ id, type: F, content, preserveContent: true })
        );
        encryptedData.set({ preserveContent: true });
        assert.equal(content, secrez.decryptEntry(encryptedData).content);
      });

      it("should decrypt content-only entry with the bound timestamp", async function () {
        await secrez.signup(password, iterations);
        const name = "some random data";
        const content = "some random content";
        const id = Crypto.getRandomId();
        const encryptedData = secrez.encryptEntry(
          new Entry({ id, type: F, name, content })
        );
        const { ts } = encryptedData.get(["ts"]);
        encryptedData.set({
          nameId: id,
          nameTs: ts,
        });
        encryptedData.unset(["encryptedName"]);
        const decryptedData = secrez.decryptEntry(encryptedData);
        assert.equal(id, decryptedData.id);
        assert.equal(ts, decryptedData.ts);
        assert.notEqual(decryptedData.ts, decryptedData.id);
        assert.equal(content, decryptedData.content);
      });

      it("should re-encrypt the content and decrypt it", async function () {
        await secrez.signup(password, iterations);
        let name = "some random data";
        let content = "some random content";
        let id = Crypto.getRandomId();
        let entry = new Entry({
          id,
          type: F,
          name,
          content,
        });
        let encryptedData = secrez.encryptEntry(entry);
        let decryptedData = secrez.decryptEntry(encryptedData);
        assert.equal(name, decryptedData.name);
        assert.equal(content, decryptedData.content);
        content = "some modified content";
        encryptedData = secrez.encryptEntry(
          new Entry({ id, type: F, name, content })
        );
        decryptedData = secrez.decryptEntry(encryptedData);
        assert.equal(name, decryptedData.name);
        assert.equal(content, decryptedData.content);
      });

      it("should throw if the user is not logged in", async function () {
        try {
          let data = new Entry();
          secrez.encryptEntry(data);
          assert.isFalse(true);
        } catch (e) {
          assert.equal(e.message, "User not logged");
        }

        try {
          secrez.decryptEntry(new Entry({ name: "some encrypted data" }));
          assert.isFalse(true);
        } catch (e) {
          assert.equal(e.message, "User not logged");
        }
      });

      it("should throw if wrong type", async function () {
        try {
          await secrez.signup(password, iterations);
          let name = "some random data";
          let content = "some random content";
          let id = Crypto.getRandomId();
          let entry = new Entry({
            id,
            type: 9,
            name,
            content,
          });
          secrez.encryptEntry(entry);
          assert.isFalse(true);
        } catch (e) {
          assert.equal(e.message, "Unsupported type");
        }
      });

      it("should throw if no entry is passed", async function () {
        await secrez.signup(password, iterations);

        try {
          let name = "some random data";
          let content = "some random content";
          let id = Crypto.getRandomId();
          let obj = {
            id,
            type: 3,
            name,
            content,
          };
          secrez.encryptEntry(obj);
          assert.isFalse(true);
        } catch (e) {
          assert.equal(e.message, "An Entry instance is expected as parameter");
        }

        try {
          let name = "some random data";
          let content = "some random content";
          let id = Crypto.getRandomId();
          let entry = new Entry({
            id,
            type: F,
            name,
            content,
          });
          secrez.decryptEntry(entry.get());
          assert.isFalse(true);
        } catch (e) {
          assert.equal(e.message, "An Entry instance is expected as parameter");
        }
      });

      it("should throw if encrypted data are corrupted", async function () {
        try {
          await secrez.signup(password, iterations);
          let name = "some random data";
          let id = Crypto.getRandomId();
          let entry = new Entry({
            id,
            type: 1,
            name,
          });
          let encryptedData = secrez.encryptEntry(entry);
          encryptedData.encryptedName =
            encryptedData.encryptedName.substring(
              0,
              encryptedData.encryptedName.length - 10
            ) + "SANqTUj5gj";
          secrez.decryptEntry(encryptedData);
          assert.isFalse(true);
        } catch (e) {
          assert.equal(e.message, "Fatal error during decryption");
        }
      });

      it("should throw if content has not the same id of the name", async function () {
        await secrez.signup(password, iterations);
        try {
          let name = "some random data";
          let content = "some random content";
          let id = Crypto.getRandomId();
          let encryptedData = secrez.encryptEntry(
            new Entry({ id, type: F, name })
          );
          id = Crypto.getRandomId([id]);
          let encryptedData2 = secrez.encryptEntry(
            new Entry({ id, type: F, content })
          );
          encryptedData.encryptedContent = encryptedData2.encryptedContent;
          secrez.decryptEntry(encryptedData);
          assert.isFalse(true);
        } catch (e) {
          assert.equal(e.message, "Data is corrupted");
        }

        try {
          let name = "some random data";
          let content = "some random content";
          let id = Crypto.getRandomId();
          let encryptedData = secrez.encryptEntry(
            new Entry({ id, type: F, name })
          );
          id = Crypto.getRandomId([id]);
          let encryptedData2 = secrez.encryptEntry(
            new Entry({ id, type: F, content })
          );
          encryptedData.encryptedContent = encryptedData2.encryptedContent;
          encryptedData.set({
            nameId: id,
            nameTs: encryptedData.ts,
          });
          encryptedData.unset(["encryptedName"]);
          secrez.decryptEntry(encryptedData);
          assert.isFalse(true);
        } catch (e) {
          assert.equal(e.message, "Content is corrupted");
        }
      });

      it("should throw if parameters are missed", async function () {
        try {
          await secrez.signup(password, iterations);
          secrez.decryptEntry(new Entry());
          assert.isFalse(true);
        } catch (e) {
          assert.equal(e.message, "Missing parameters");
        }
      });
    });

    describe("encryptData and decryptData", async function () {
      beforeEach(async function () {
        await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
        secrez = new Secrez();
        await secrez.init(rootDir);
      });

      it("should encrypt some data and decrypt it", async function () {
        await secrez.signup(password, iterations);
        let name = "some random data";
        let encryptedData = secrez.encryptData(name);
        let decryptedData = secrez.decryptData(encryptedData);
        assert.equal(name, decryptedData);
      });

      it("should throw trying to get box and sign secret keys", async function () {
        await secrez.signup(password, iterations);
        let conf = await secrez.getConf();
        let conf2 = await secrez.readConf();
        assert.deepEqual(conf.data, conf2.data);
        try {
          secrez.decryptData(conf.data.sign.secretKey);
          assert.isTrue(false);
        } catch (e) {
          assert.equal(e.message, "Forbidden");
        }

        try {
          secrez.decryptData(conf.data.box.secretKey);
          assert.isTrue(false);
        } catch (e) {
          assert.equal(e.message, "Forbidden");
        }
      });
    });

    describe("preEncryptData and preDecryptData", async function () {
      beforeEach(async function () {
        await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
        secrez = new Secrez();
        await secrez.init(rootDir);
      });

      it("should encrypt some data with the derivedPassword and decrypt it", async function () {
        await secrez.signup(password, iterations);
        let name = "some random data";
        let encryptedData = secrez.preEncryptData(name);
        let decryptedData = secrez.preDecryptData(encryptedData);
        assert.equal(name, decryptedData);
      });

      it("should throw trying to get the master key", async function () {
        await secrez.signup(password, iterations);
        let conf = await secrez.getConf();
        try {
          secrez.preDecryptData(conf.data.key);
          assert.isTrue(false);
        } catch (e) {
          assert.equal(e.message, "Forbidden");
        }
      });
    });

    describe("#readConf", async function () {
      beforeEach(async function () {
        await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
        secrez = new Secrez();
        // await secrez.init(rootDir)
      });

      it("should encrypt some data with the derivedPassword and decrypt it", async function () {
        await secrez.init(rootDir);
        await secrez.signup(password, iterations);
        assert.isDefined(await secrez.readConf());
      });

      it("should throw trying to get the master key", async function () {
        await secrez.init(rootDir);
        try {
          await secrez.readConf();
          assert.isTrue(false);
        } catch (e) {
          assert.equal(e.message, "Account not set yet");
        }
      });

      it("should throw trying to get the master key", async function () {
        try {
          await secrez.readConf();
          assert.isTrue(false);
        } catch (e) {
          assert.equal(e.message, "Secrez not initiated");
        }
      });
    });

    describe("#signMessage", async function () {
      beforeEach(async function () {
        await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
        secrez = new Secrez();
        // await secrez.init(rootDir)
      });

      it("should sign a message and verify it", async function () {
        await secrez.init(rootDir);
        await secrez.signup(password, iterations);
        assert.isTrue(await fs.pathExists(secrez.config.keysPathV5));
        masterKeyHash = secrez.masterKeyHash;
        secrez.signout();
        assert.isUndefined(secrez.masterKeyHash);
        await secrez.signin(password, iterations);
        assert.equal(masterKeyHash, secrez.masterKeyHash);

        let signature = secrez.signMessage("message");
        assert.isTrue(secrez.verifySignedMessage("message", signature));
      });
    });

    describe("#getPublicKey", async function () {
      beforeEach(async function () {
        await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
        secrez = new Secrez();
        // await secrez.init(rootDir)
      });

      it("should sign a message and verify it", async function () {
        await secrez.init(rootDir);
        await secrez.signup(password, iterations);
        assert.isTrue(await fs.pathExists(secrez.config.keysPathV5));
        masterKeyHash = secrez.masterKeyHash;
        secrez.signout();
        assert.isUndefined(secrez.masterKeyHash);
        await secrez.signin(password, iterations);
        assert.equal(masterKeyHash, secrez.masterKeyHash);

        let publicKey = secrez.getPublicKey();
        assert.isTrue(Crypto.isValidSecrezPublicKey(publicKey));
        assert.isTrue(Crypto.isExchangePublicKey(publicKey));
        assert.isFalse(Crypto.isValidSecrezPublicKey([1, 2, 3, 4]));

        let signPublicKey =
          Crypto.getSignPublicKeyFromSecretPublicKey(publicKey);
        let boxPublicKey = Crypto.getBoxPublicKeyFromSecretPublicKey(publicKey);
        const parts = publicKey.split("$");
        assert.equal(parts[0], "v5");
        assert.equal(parts.length, 6);
        assert.equal(
          parts[5],
          Crypto.v5PublicKeyChecksum(parts.slice(0, 5).join("$"))
        );
        assert.equal(
          Crypto.bs64.decode(parts[1]).toString(),
          boxPublicKey.toString()
        );
        assert.equal(
          Crypto.bs64.decode(parts[2]).toString(),
          signPublicKey.toString()
        );
      });
    });

    describe("#encrypt and decrypt shared data", async function () {
      it("should get a shared ket", async function () {
        await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
        secrez = new Secrez();
        await secrez.init(rootDir);
        await secrez.signup(password, iterations);

        secrez2 = new Secrez2();
        await secrez2.init(rootDir + "1");
        await secrez2.signup(password, iterations);

        let message = "Some message";
        let encryptedMessage = secrez.encryptSharedData(
          message,
          secrez2.getPublicKey()
        );
        let decryptedMessage = secrez2.decryptSharedData(
          encryptedMessage,
          secrez.getPublicKey()
        );

        assert.equal(decryptedMessage, message);
      });
    });

    describe("#export wrap", async function () {
      it("should wrap and unwrap an export key and verify the signature", async function () {
        await fs.emptyDir(path.resolve(__dirname, "../tmp/test"));
        secrez = new Secrez();
        await secrez.init(rootDir);
        await secrez.signup(password, iterations);

        secrez2 = new Secrez2();
        await secrez2.init(rootDir + "1");
        await secrez2.signup(password, iterations);

        const fileKey = Crypto.generateKey();
        const slot = secrez.wrapExportKey(fileKey, secrez2.getPublicKey());
        const opened = secrez2.unwrapExportKey(slot);
        assert.equal(
          Buffer.from(opened).toString("hex"),
          Buffer.from(fileKey).toString("hex")
        );

        const signed = secrez.signExport("payload");
        assert.isTrue(
          secrez2.verifyExport(
            "payload",
            signed.signature,
            signed.pqSignature,
            secrez.getPublicKey()
          )
        );
        assert.isFalse(
          secrez2.verifyExport(
            "payload",
            signed.signature.slice(0, -2) + "aa",
            signed.pqSignature,
            secrez.getPublicKey()
          )
        );
        assert.isFalse(
          secrez2.verifyExport(
            "payload",
            signed.signature,
            signed.pqSignature,
            "not-a-key"
          )
        );

        const oldKey =
          secrez2.getConf().data.box.publicKey +
          "$" +
          secrez2.getConf().data.sign.publicKey;
        try {
          secrez.wrapExportKey(fileKey, oldKey);
          assert.fail("old key");
        } catch (e) {
          assert.equal(
            e.message,
            "Update this contact's public key before exporting"
          );
        }
      });
    });
  });
});
