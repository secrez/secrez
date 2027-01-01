# @secrez/core

Secrez is the secrets manager for the cryptocurrencies era.

@secrez/core is the basic library.

It exposes

- Secrez
- Crypto
- Entry
- config
- ConfigUtils

Those classes are used by other Secrez packages to interact with the encrypted database.

## TODO

API documentation

## History

**2.0.3**

- write `keys/version5.json` with ML-KEM-768 and ML-DSA-65. The password wrap stays the version 4 scrypt wrap
- `getPublicKey()` returns the `v5$` identity with its checksum
- a version 5 key file is valid only when both the Ed25519 signature and the ML-DSA-65 signature verify
- wrap and unwrap an export file key for another account, and sign that export with both keys
- require Node.js 24.22.1 or later (`engines.node >=24.22.1`)

**1.1.0**

- clear cryptographic secrets from memory on `signout` via `clearSecrets()` (best-effort buffer zeroing)
- guard crypto APIs with `assertLoggedIn()` after signout
- replace deprecated `homedir` package with `os.homedir()`
- require Node.js 22.23.4 or later (`engines.node >=22.23.4`)
- fix `decryptEntry` content-only path: set `ts` from `e.t` instead of `e.i` (SIG-4)
- vault permissions (FS-1): `VaultPermissions` — files `0o600`, dirs `0o700` on create; `secureVaultIfNeeded()` at login (probe `keys/default.json` or `keys/`)

**1.0.7**

- remove legacy shared-secret / second-factor authentication API (`sharedSignin`, `generateSharedSecrets`, `recoverSharedSecrets`, `removeSharedSecret`, `getSecondFactorData`, and related config); sign-in now requires only the master key

**0.8.5**

- improve \_Secrez and Secrez encapsulation of private data
- when changing the password, compares the existent password with the derivated one to avoid brute force attacks from inside Secrez (for example, in a future plugin)

## Test coverage

```
  86 passing (1s)

----------------------|---------|----------|---------|---------|-------------------
File                  | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s 
----------------------|---------|----------|---------|---------|-------------------
All files             |   99.55 |    94.11 |     100 |   99.55 |                   
 src                  |   99.44 |    95.09 |     100 |   99.44 |                   
  Entry.js            |     100 |    95.65 |     100 |     100 | 39                
  Secrez.js           |     100 |    96.83 |     100 |     100 | 303,340,355,475   
  _Secrez.js          |   98.61 |    91.02 |     100 |   98.61 | 13,16-17          
  accountKdf.js       |     100 |      100 |     100 |     100 |                   
  otpCode.js          |     100 |      100 |     100 |     100 |                   
 src/config           |     100 |    89.65 |     100 |     100 |                   
  ConfigUtils.js      |     100 |     90.9 |     100 |     100 | 106-111,162       
  VaultPermissions.js |     100 |       88 |     100 |     100 | 59,85,108         
  booleans.js         |     100 |      100 |     100 |     100 |                   
  index.js            |     100 |      100 |     100 |     100 |                   
----------------------|---------|----------|---------|---------|-------------------
```

## Copyright

(c) 2020-present [Francesco Sullo](https://francesco.sullo.co) (<francesco@sullo.co>)

## Licence

MIT
