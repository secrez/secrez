# @secrez/chat

Secrez is the secrets manager for the cryptocurrencies era.

@secrez/chat opens one encrypted chat with one contact. It does not open the vault and it does not receive private keys.

## History

**0.1.0**

- first version. One chat listens or calls a direct address. The handshake uses the `v5$` identity, X25519 with ML-KEM-768, and Ed25519 with ML-DSA-65
- require Node.js 24.22.1 or later (`engines.node >=24.22.1`)
