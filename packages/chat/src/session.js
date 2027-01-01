const Crypto = require("@secrez/crypto");
const { writeFrame } = require("./frame");
const { readChatPlain, wipe } = require("./keys");

class Session {
  constructor(socket, channelKey, peerIdentity) {
    this.socket = socket;
    this.channelKey = channelKey;
    this.peerIdentity = peerIdentity;
    this.sendSequence = 1;
    this.receiveSequence = 1;
    this.closed = false;
    this.onMessage = null;
    this.onClose = null;
  }

  send(text) {
    if (this.closed) {
      throw new Error("The chat is closed");
    }
    const plain = this.sendSequence + "\n" + text;
    this.sendSequence += 1;
    writeFrame(this.socket, {
      t: "msg",
      body: Crypto.encrypt(plain, this.channelKey),
    });
  }

  receive(frame) {
    if (this.closed || !frame || frame.t !== "msg" || !frame.body) {
      this.close();
      return;
    }
    try {
      const plain = Crypto.decrypt(frame.body, this.channelKey);
      const text = readChatPlain(plain, this.receiveSequence);
      this.receiveSequence += 1;
      if (this.onMessage) {
        this.onMessage(text);
      }
    } catch (e) {
      this.close();
    }
  }

  close() {
    if (this.closed) {
      return;
    }
    this.closed = true;
    wipe(this.channelKey);
    if (this.socket && !this.socket.destroyed) {
      this.socket.destroy();
    }
    if (this.onClose) {
      this.onClose();
    }
  }
}

module.exports = Session;
