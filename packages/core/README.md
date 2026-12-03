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
  72 passing (436ms)

----------------------|---------|----------|---------|---------|----------------------
File                  | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s    
----------------------|---------|----------|---------|---------|----------------------
All files             |    98.6 |     92.3 |   98.92 |    98.6 |                      
 src                  |   98.39 |    94.44 |   98.61 |   98.39 |                      
  Entry.js            |     100 |    95.65 |     100 |     100 | 39                   
  Secrez.js           |     100 |    97.32 |     100 |     100 | 195,324              
  _Secrez.js          |   95.86 |    86.04 |   96.55 |   95.86 | 12,15-16,152,333-334 
  accountKdf.js       |     100 |      100 |     100 |     100 |                      
 src/config           |   99.21 |    85.18 |     100 |   99.21 |                      
  ConfigUtils.js      |   98.59 |    84.84 |     100 |   98.59 | 144                  
  VaultPermissions.js |     100 |    85.71 |     100 |     100 | 56,82,105            
  booleans.js         |     100 |      100 |     100 |     100 |                      
  index.js            |     100 |      100 |     100 |     100 |                      
----------------------|---------|----------|---------|---------|----------------------
```

## Copyright

(c) 2020-present [Francesco Sullo](https://francesco.sullo.co) (<francesco@sullo.co>)

## Licence

MIT
