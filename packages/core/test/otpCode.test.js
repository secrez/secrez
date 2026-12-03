const chai = require("chai");
const assert = chai.assert;
const {
  ALPHABET,
  LENGTH,
  symbolFromByte,
  generateOtpCode,
} = require("../src/otpCode");

describe("#otpCode", function () {
  it("should use ten letters and skip I, L and O", function () {
    assert.equal(ALPHABET.length, 23);
    assert.equal(LENGTH, 10);
    assert.notInclude(ALPHABET, "I");
    assert.notInclude(ALPHABET, "L");
    assert.notInclude(ALPHABET, "O");
    assert.equal(symbolFromByte(0), "A");
    assert.equal(symbolFromByte(22), "Z");
    assert.equal(symbolFromByte(252), "Z");
    assert.equal(symbolFromByte(253), "");
    assert.equal(symbolFromByte(255), "");
  });

  it("should skip leftover bytes and still return ten letters", function () {
    let call = 0;
    const code = generateOtpCode(() => {
      call += 1;
      if (call === 1) {
        return [253, 254, 255];
      }
      return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    });
    assert.equal(code, "ABCDEFGHJK");
    assert.equal(code.length, LENGTH);
  });
});
