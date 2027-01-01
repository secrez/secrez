const chai = require("chai");
const assert = chai.assert;
const fs = require("fs-extra");
const path = require("path");
const { Secrez } = require("@secrez/core");

const Crypto = require("@secrez/crypto");
const FileCipher = require("../src/FileCipher");
const legacy = require("../src/fileCipherLegacy");

describe("#FileCipher", function () {
  let secrez, secrez2;
  let fileCipher, fileCipher2;
  let container = path.resolve(__dirname, "../tmp/test/.secrez");
  let localDir = path.resolve(__dirname, ".");
  let somePassword = "I have seen the double green light";
  const exportIterations = 1000;

  before(async function () {
    await fs.emptyDir(container);
    secrez = new (Secrez())();
    await secrez.init(container, localDir);
    await secrez.signup(somePassword, 1000);
    fileCipher = new FileCipher(secrez);

    let currDir = container + 1;
    await fs.emptyDir(currDir);
    secrez2 = new (Secrez())();
    await secrez2.init(currDir);
    await secrez2.signup(somePassword, 1000);
    fileCipher2 = new FileCipher(secrez2);
  });

  describe("encrypt/decrypt external file", async function () {
    let content = "Some secret content";

    it("should encrypt a file using a specific password (v3)", async function () {
      let password = "some unique weirdness";

      let encryptedContent = fileCipher.encryptFile(content, {
        password,
      });
      assert.equal(encryptedContent[0], "3");
      assert.equal(
        fileCipher.decryptFile(encryptedContent, {
          password,
        }),
        content
      );
    });

    it("should decrypt v2 password-encrypted files", async function () {
      let password = "v2 password";
      const randomSaltB64 = Crypto.bs64.encode(Crypto.generateKey());
      const key = Crypto.generateKey();
      const derived = fileCipher.deriveExportPasswordKey(
        password,
        exportIterations,
        randomSaltB64
      );
      const encryptedContent = [
        "2",
        Crypto.encrypt(content, key),
        randomSaltB64,
        Crypto.encrypt(key, derived),
      ];
      assert.equal(
        fileCipher.decryptFile(encryptedContent, {
          password,
          iterations: exportIterations,
        }),
        content
      );
    });

    it("should decrypt v1 password-encrypted files", async function () {
      let password = "legacy password";

      let encryptedContent = legacy.encryptWithPassword(content, password);
      assert.equal(encryptedContent[0], "1");
      assert.equal(
        fileCipher.decryptFile(encryptedContent, { password }),
        content
      );
    });

    it("should encrypt a file using a shared key", async function () {
      let publicKey0 = secrez2.getPublicKey();

      let encryptedContent = fileCipher.encryptFile(content, {
        publicKeys: [publicKey0],
      });
      assert.equal(encryptedContent[0], "4");

      assert.equal(
        fileCipher2.decryptFile(encryptedContent, {
          contactsPublicKeys: [secrez.getPublicKey()],
        }),
        content
      );

      assert.equal(
        fileCipher2.decryptFile(encryptedContent, {
          contactPublicKey: secrez.getPublicKey(),
        }),
        content
      );
    });

    it("should reject a format 4 file with a changed signature", async function () {
      let encryptedContent = fileCipher.encryptFile(content, {
        publicKeys: [secrez2.getPublicKey()],
      });
      encryptedContent[4] = encryptedContent[4].slice(0, -2) + "aa";
      try {
        fileCipher2.decryptFile(encryptedContent, {
          contactPublicKey: secrez.getPublicKey(),
        });
        assert.fail("changed signature");
      } catch (e) {
        assert.equal(e.message, "The export signature is not valid");
      }
    });

    it("should refuse to export to a contact that still has the old key", async function () {
      const oldKey =
        secrez2.getConf().data.box.publicKey +
        "$" +
        secrez2.getConf().data.sign.publicKey;
      try {
        fileCipher.encryptFile(content, { publicKeys: [oldKey] });
        assert.fail("old contact key");
      } catch (e) {
        assert.match(e.message, /Update this contact's public key/);
      }
    });

    it("should still import a format 1 file from an old contact key", async function () {
      const key = Crypto.generateKey();
      const senderOld =
        secrez.getConf().data.box.publicKey +
        "$" +
        secrez.getConf().data.sign.publicKey;
      const recipientOld =
        secrez2.getConf().data.box.publicKey +
        "$" +
        secrez2.getConf().data.sign.publicKey;
      const encryptedContent = [
        "1",
        Crypto.encrypt(content, key),
        fileCipher.shortPublicKey(senderOld),
        fileCipher.shortPublicKey(recipientOld) +
          secrez.encryptSharedData(key, recipientOld),
      ];
      assert.equal(
        fileCipher2.decryptFile(encryptedContent, {
          contactPublicKey: senderOld,
        }),
        content
      );
    });

    it("should keep the sender identity in a format 4 file", async function () {
      let encryptedContent = fileCipher.encryptFile(content, {
        publicKeys: [secrez2.getPublicKey(), secrez.getPublicKey()],
      });
      assert.equal(encryptedContent[0], "4");
      assert.equal(encryptedContent[3], secrez.getPublicKey());
      assert.equal(
        fileCipher2.decryptFile(encryptedContent, {
          contactsPublicKeys: [secrez.getPublicKey()],
        }),
        content
      );
    });

    it("should encrypt a file using user's own public key", async function () {
      let encryptedContent = fileCipher.encryptFile(content, {
        publicKeys: [secrez.getPublicKey()],
      });

      assert.equal(encryptedContent[0], "1");
      assert.equal(fileCipher.decryptFile(encryptedContent, {}), content);
    });
  });
});
