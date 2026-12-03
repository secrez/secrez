// Letters only, so a phone keyboard never switches to numbers.
// I, L and O stay out: they are easy to misread on a note.
// 23 symbols is not a divisor of 256, so leftover bytes are discarded.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ";
const LENGTH = 10;

function symbolFromByte(byte) {
  const span = ALPHABET.length * Math.floor(256 / ALPHABET.length);
  if (byte >= span) {
    return "";
  }
  return ALPHABET[byte % ALPHABET.length];
}

function generateOtpCode(randomBytes) {
  let code = "";
  while (code.length < LENGTH) {
    for (const byte of randomBytes(LENGTH)) {
      code += symbolFromByte(byte);
      if (code.length === LENGTH) {
        return code;
      }
    }
  }
}

module.exports = {
  ALPHABET,
  LENGTH,
  symbolFromByte,
  generateOtpCode,
};
