# @secrez/fs

Secrez is the secrets manager for the cryptocurrencies era.

This is the filesystem component.

@secrez/fs exposes:

- InternalFs
- ExternalFs
- FsUtils
- Tree
- Node
- DataCache
- FileCipher (starting from 1.0.3)

## TODO

API documentation

## History

**1.2.4**

- `FileCipher` writes format 4 when the export is for another account, and still reads formats 1, 2, and 3
- refuse an export to a contact that still has the old public key
- require Node.js 24.22.1 or later (`engines.node >=24.22.1`)
- a new tree index stores the first 8 characters of each encrypted file name. An older index with a shorter prefix still loads. A prefix that matches more than one file is left unmatched

**1.1.0**

- strengthen password-based export encryption in `FileCipher`: new **v2** format (PBKDF2, random salt in file, iterations out of band)
- write vault blobs and cache files with mode `0o600` via `VaultPermissions` (FS-1)
- add `fileCipherLegacy` module and `FileCipherLegacy` export for **v1** password-encrypted files (import compatibility and test fixtures)
- require Node.js 22.23.4 or later (`engines.node >=22.23.4`)

**1.0.3**

- Move `encryptFile` and `decryptFile` from ExternalFs to FileCipher

**1.0.2**

- Adds `encryptFile` and `decryptFile` to ExternalFs

## Test coverage

```
  121 passing (5s)

-----------------------|---------|----------|---------|---------|-----------------------------------
File                   | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
-----------------------|---------|----------|---------|---------|-----------------------------------
All files              |      84 |    71.55 |    88.5 |   83.71 |
 DataCache.js          |   89.53 |    74.07 |    90.9 |   89.41 | 18-24,123-124,150
 ExternalFs.js         |   94.02 |    76.92 |     100 |   93.93 | 9,29,35,54
 FileCipher.js         |   86.13 |    72.52 |     100 |   86.02 | ...45,261,271,275,293-295,311,316
 FsUtils.js            |     100 |      100 |     100 |     100 |
 GitConflictChecker.js |   84.87 |    81.65 |     100 |   84.87 | ...89,199,202,212,215,224,242,323
 InternalFs.js         |   87.73 |    73.26 |   88.88 |   87.64 | ...90,335,346,366,426-431,463,510
 Messages.js           |     100 |      100 |     100 |     100 |
 Node.js               |   68.96 |    58.33 |      80 |   68.11 | ...31,670-674,692,695,715-752,761
 Tree.js               |   89.71 |    75.91 |   85.36 |   89.57 | ...80,507,517,571,663,671,702-713
 fileCipherLegacy.js   |     100 |      100 |     100 |     100 |
 index.js              |     100 |      100 |     100 |     100 |
-----------------------|---------|----------|---------|---------|-----------------------------------
```

## Copyright

(c) 2020-present [Francesco Sullo](https://francesco.sullo.co) (<francesco@sullo.co>)

## Licence

MIT
