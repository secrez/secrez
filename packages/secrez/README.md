# Secrez

<h1 align="center">
  <img align="center" src="https://raw.githubusercontent.com/secrez/secrez/master/assets/secrez_2.png" width="300"/>
</h1>

<p align="center">
  <a href="https://github.com/secrez/secrez/issues">
    <img src="https://img.shields.io/github/issues/secrez/secrez.svg">
  </a>

  <a href="https://github.com/secrez/secrez/pulls">
    <img src="https://img.shields.io/github/issues-pr/secrez/secrez.svg">
  </a>

  <a href="https://github.com/secrez/secrez/graphs/contributors">
    <img src="https://img.shields.io/github/contributors/secrez/secrez.svg">
  </a>

  <a href="LICENSE">
    <img src="https://img.shields.io/github/license/secrez/secrez.svg">
  </a>

  <a href="https://discord.gg/whsgXj">
    <img src="https://img.shields.io/badge/chat-on%20discord-brightgreen.svg">
  </a>

  <a href="https://gitter.im/secrez/secrez?utm_source=badge&utm_medium=badge&utm_campaign=pr-badge&utm_content=badge" alt="Join the chat at https://gitter.im/secrez/secrez">
    <img src="https://badges.gitter.im/secrez/secrez.svg">
  </a>

</p>

Secrez is a CLI secret manager that functions as an encrypted file system, as well as a decentralized, surveillance-resistant, end-to-end encrypted messaging system.

## Intro

At its core, Secrez is a command-line interface that manages an encrypted file system, with commands that work similarly to Unix commands like `cd`, `mkdir`, `ls`, `mv`, etc. The idea is to interact with encrypted virtual files as if they are just files in a standard file system.

## Why Secrez?

Secrez aims to provide a secure password management solution that is available everywhere. While online password managers like LastPass require you to trust a remote server, desktop tools like KeyPass are more secure but difficult to use on multiple computers. To address this, Secrez combines the security of KeyPass with the accessibility of LastPass.

To achieve its goal, Secrez uses several strategies. First, any secret is a local file. Second, any file, whether it's a tree version, a directory, a text file, or a binary file, is immutable. Finally, any change can be pulled/pushed to a remote private repository. You can either create a private repository on GitHub, BitBucket, etc. or set up your own self-hosted Git server.

Overall, Secrez offers a powerful and secure solution for managing your passwords and secrets, all from the command line.

## The structure

Secrez simulates an operating system, allowing you to execute commands like ls and mv when you load the environment, similar to what you would normally do in a Unix terminal.

Starting from version 0.6.0, Secrez organizes data into datasets, which act like separate disks, such as /dev/disk1 and /dev/disk2. By default, Secrez generates two datasets: main and trash. You can create more using the use -c command, such as use -c archive.
One of the primary goals of a secrets manager is to ensure that no data is ever lost. However, in some cases, secrets may exist in a folder but not be loaded if only the most recent index is read.

Here's an example: Alice uses Secrez on both computer A and B, and the two data sets are aligned. Suddenly, GitHub goes down, and she makes some changes on both computers. When GitHub comes back online, she pushes the master branch on computer A, and everything goes fine. However, when she pulls on computer B and pushes, the data online become inconsistent because the most recent tree (from B) does not contain the new changes that were previously saved on A. This means that some secrets are in one index, while others are in the other.

No problem. When Alice restarts Secrez, the system finds the extra secrets, reads their positions from the previous indexes, and puts them back in the tree. Since files are immutable, the recovery strategy is not always obvious. Here's what happens in different cases:

If the recovered secret is in a folder that does not exist in the "official" index, the entire path is added using the encrypted data of the recovered secret.
If the secret is a file in a folder that already exists, the file is added as is, but the folders with existing paths are trashed.
If the secret is a file and a file with the same name already exists in the same position, the system checks the content of the file. If it is the same, the secret is ignored. If it's different, it is added as a version.
Any unused or rewritten secrets (as versions) are trashed (you can check them in the trash dataset). In any case, all the contents are kept.

To avoid repeating the same process on the other computer (which will generate files with different IDs and more deleted items), Alice should align the repo on computer A before doing anything there. But if she doesn't, nothing will be lost anyway.

Thus said, **it is a good practice to align the repo before doing anything. You never know.**

## The name convention

In Secrez, file names follow a specific convention:

```
1VAnGLojzCDWhfZRK8PCYK203WBzJkAA28FhKHdS7DM5SkJaTgYdGfN1MAjTdfUYSzvtDVsMJvGodoHWzMuK6zr
```

The first character, 1, indicates the type of file. The remaining characters represent an encrypted message with a nonce, in Base58 format. The encrypted part consists of an ID, timestamp, and the actual filename.

During initialization, Secrez reads all file names and builds a tree of the entire file system. This is done using special files called trees. Once all data has been read, Secrez can determine the tree and add any missing secrets. Since everything is encrypted, it is not possible to deduce information from the files on disk, except for versioning and timestamps, which can be obtained from the Git repo.

To mitigate this risk, you can create a new Git repo, save everything as the first commit, and delete the previously used repo. This will result in losing the repo's history, but it will also prevent someone from accessing information about timestamps and versions.

## The tree

Secrez manages trees as single immutable files. During a session, temporary files are deleted to keep their number low, but at the exit, the last file remains in the repo.

## The cryptographic foundation

Secrez has used [NaCl](https://github.com/dchest/tweetnacl-js) since version 0.0.1. NaCl is a widely respected library, and its design has been rigorously reviewed by experts in the field. File contents are encrypted with XSalsa20-Poly1305 under a random 256-bit key, so that data has always been post-quantum ready. An export to another account wraps the file key with an ephemeral X25519 key and ML-KEM-768, and signs the file with Ed25519 and ML-DSA-65. The password, the login, and an export encrypted for yourself stay as they were.

## How to install it

Secrez requires Node.js 24.22.1 or later. If you have installed an older version, it may generate unclear errors and refuse to install or work properly. We recommend installing Node using nvm if possible. For more information, refer to [https://github.com/nvm-sh/nvm](https://github.com/nvm-sh/nvm).

Since this monorepo uses [Pnpm](https://pnpm.io/), it is better to install secrez using pnpm because the lock file will be used to avoid unexpected conflicts among modules. To install pnpm, run:

```
npm i -g pnpm
```

and then run:

```
pnpm i -g secrez
```

## How to use it

To get started with Secrez, simply run the command:

```
secrez
```

Upon first launch, Secrez asks for a master password. The password unwraps a random master key.

You can also set the initial external folder on your computer (`-l`) and the container, the folder where the encrypted data lives (`-c`). Both default to your home directory (`~`). To keep a separate database in another folder:

```
secrez -c ~/data/secrez
```

An account created before 2.2.0 still needs its iteration count at the first login on 2.2.x. That is described in the next section.

## Upgrading to 2.2.x from 2.1.x

Before 2.2.0, Secrez asked for a master password and an iteration count. The count was mixed into the salt, so you had to remember it. The usual range was 500,000 to 1,000,000. A count under 100,000 asked for confirmation. You passed the count with `-i`, or saved it with `-s` in a git-ignored file so you did not type it at every launch. A mistyped count does not open the vault.

The first login on 2.2.0 still needs that count, unless `-s` already saved it. That login wraps the same master key again with scrypt and a random salt, writes `keys/version4.json`, and leaves `keys/default.json` where it is. A new account asks for the password only. After `keys/version4.json` exists, `-i` remains only to open a version 3 vault, and `conf` no longer changes the iteration count.

If you keep the account in a git repo, commit `keys/version4.json` and push it before you open the same container on another computer. Each copy is signed on its own. Git cannot merge two of them, and a mixed file does not open the vault.

If `keys/version4.json` is already conflicted, and `keys/default.json` is still there, recover it on one computer:

1. Remove the conflicted `keys/version4.json` with `git rm keys/version4.json`.
2. Commit that deletion and push it.
3. Start Secrez. It writes a new `keys/version4.json` from `keys/default.json`. If it asks for the iteration count, use the one from the old key.
4. From the Secrez prompt, run `git -p`.

On every other computer, pull before you start Secrez. Do not run these steps on two computers: each one would write a different key file.

The first login after this change adds ML-KEM-768 and ML-DSA-65, writes `keys/version5.json`, and leaves `keys/version4.json` and the password wrap where they are. `whoami` then prints a key that starts with `v5$`. Ask each contact for that new key and update it with `contacts -u`. An export to a contact that still has the old key stops and asks for the update. Older exports, including those encrypted with a password, still import. Commit `keys/version5.json` and push it before you open the same container on another computer.

## The commands

Launching `help` you can list all available commands.

```
Available commands:
  alias     Create aliases of other commands.
  cat       Shows the content of a file.
  cd        Changes the working directory.
  chat      Chats with one contact.
  conf      Shows the current configuration and allows changing the password.
  contacts  Manages your contacts
  copy      Copy a text file to the clipboard.
  ds        Manages datasets
  edit      Edits a file containing a secret.
  export    Export encrypted data to the OS in the current local folder
  find      Find a secret.
  gen       Generates a strong random password.
  git       Checks if there is a repo and if there are conflict risks.
  help      This help.
  import    Import files from the OS into the current folder
  lcat      Similar to a standard cat in the external fs.
  lcd       Changes the external working directory.
  lls       Browses the external directories.
  lpwd      Shows the path of the external working directory.
  ls        Browses the directories.
  mkdir     Creates a directory.
  mv        Moves and renames files or folders.
  paste     Paste whatever is in the clipboard in an encrypted entries.
  pwd       Shows the path of the working directory.
  quit      Quits Secrez.
  rm        Removes one or more files and folders.
  shell     Execute a shell command in the current disk folder.
  show      Show a card field as a QR code.
  ssh       Opens a new tab and run ssh to connect to a remote server via SSH
  tag       Tags a file and shows existent tags.
  totp      Generate a TOTP code if a totp field exists in the card.
  touch     Creates a file.
  use       Uses a specific dataset.
  ver       Shows the version of Secrez.
  whoami    Show your Secrez public key
```

## Some example

To display the content of an encrypted file called myPrivateKey, run the following command:

```
cat myPrivateKey
```

By default, the latest version of the file will be displayed. However, you can use additional options to view a specific version or list all versions.

Secrez uses versioning to ensure data integrity and avoid conflicts when backing up and distributing data through Git. Each time a file is modified, a new encrypted file is created with metadata about its ID and timestamp. The timestamp is used to assign a version to the file, which is a 4-letter hash of the timestamp.

Another useful command is the import command. For example:

```
import ~/Desktop/myWallet.json -m
```

This command will encrypt the file myWallet.json located on your Desktop, save it in the encrypted file system, and then delete the original file using the -m option.

This is particularly useful if you have just downloaded a private key to access your crypto wallet and want to encrypt it as soon as possible. With Secrez, you can import the file and delete the cleartext version in one command.

### Exporting and importing encrypted files

You can export a file encrypted for use outside Secrez with:

```
export mySecret.yml -e
```

Secrez asks for a password. The exported file gets a `.secrez` extension (or `.secrezb` for binary files). Password-based exports use format **v3**: scrypt with public parameters and a random salt stored in the file. Import asks for the password only.

```
import mySecret.yml.secrez --password "your export password"
```

A **v2** file, exported since 2.2.0, still needs the iteration count you chose at export time:

```
import mySecret.yml.secrez --password "your export password" -i 500000
```

Files exported with older versions used format **v1**. You can still import them with the password only:

```
import old-backup.secrez --password "your export password"
```

Exports encrypted for contacts or for yourself inside Secrez (shared keys) are unchanged and do not require a password or iterations at import time.

## Aliases — where the fun begins :-)

Suppose you have a bank card and want to log in to your online account. You could copy the email and password to the clipboard to paste them in the browser. If you expect to be able to move from the terminal to the browser in 4 seconds, you could run the command:

```
copy bank.yml -f email password -d 4 2
```

This will copy the email field and give you 4 seconds to paste it in the browser. Then, it will emit a beep, and you have 2 seconds to paste the password. It sounds quite useful, but it can be even better.

If you use that login often, you could create an alias for it with:

```
alias b -c "copy bank.yml -f email password -d 4 2"
```

Next time, you can just type:

```
b
```

It looks great, right? Well, it can be even better.

Let’s say you're using a 2FA app like Google Authenticator to connect to a website, for example, GitHub. Suppose you have a file called github.yml with a field called totp, which is the secret that GitHub gave you when you activated 2FA. You could execute:

```
totp github.yml
```

to generate a TOTP token for GitHub. The token will be shown and copied to the clipboard. Now, you can create an alias like this:

```
alias G -c "copy github.yml -f username password -d 4 2 --wait && totp github.yml"
```

Can you guess what this will do?

It copies the username to the clipboard;
It waits 5 seconds, emits a beep, and copies the password;
It waits 3 seconds, emits a beep, and copies the TOTP token, keeping it in the clipboard.
You can also use parameters in aliases and create a macro like this:

```
alias M -c "copy $1 -f username password -d 4 2 --wait && totp $1"
```

and call it with:

```
M github.yml
```

It's fantastic, isn't it?

_Btw, using a TOTP factor in Secrez is a bit of a contradiction because you are converting a second factor (something that you have) into a first factor (something that you know). So, use this feature only when it makes sense._

## Importing from other password/secret managers

Secrez supports importing backups from other software. Suppose you have exported your passwords in a CSV file named export.csv like this:

```
Path,Username,Password,Web Site,Notes
twitter/nick1,nick1@example.com,938eyehddu373,"http://cssasasa.com"
facebook/account,fb@example.com,926734YYY,,personal
somePath,,s83832jedjdj,"http://262626626.com","Multi
line
notes"
```

A field named path is necessary because Secrez needs to know where to place the new data. The path should be relative, allowing you to import it into your favorite folder.

To import the CSV file into the 1PasswordData folder, for example, you can run:

```
import export.csv -e 1PasswordData -t
```

The parameter -e or --expand is necessary. If it's not provided, Secrez will import the file as a single file.

Internally, Secrez converts the CSV file to a JSON file like this:

```
 [
    {
      path: 'twitter/nick1',
      username: 'nick1@example.com',
      password: '938eyehddu373',
      web_site: 'http://cssasasa.com'
    },
    {
      path: 'facebook/account',
      username: 'fb@example.com',
      password: '926734YYY'
    },
    {
      path: 'somePath',
      password: 's83832jedjdj',
      web_site: 'http://262626626.com',
      notes: 'Multi\nline\nnotes'
    }
  ]
```

This means that you can also format your data as a JSON and import it directly using:

```
import export.json -e 1PasswordData
```

Each item in the JSON will generate a single YAML file. For example, the last element in the JSON will generate the file /1PasswordDate/somePath.yml with the following content:

```
password: s83832jedjdj
web_site: http://262626626.com
notes: |-
  Multi
  line
  notes
```

When you edit the new file, Secrez recognizes it as a card and asks you which field you want to edit (unless you explicitly specify it with, for example, -f password) and edits just that field.

At the end of the process, you can remove the original backup using the -m option. You can also simulate the process to see which files will be created using the -s option.

If the CSV file also contains a tags field, you can automatically tag any entries using the -t or --tags option. If you don't use this option, the tags will be saved in the YAML file like any other field.

### What if there is no path field?

Let's say you want to import a CSV file exported by LastPass, which doesn't have a path field. In this case, you can use other fields, such as grouping and name, to build the path instead. Starting from version 0.8.8, you can do this by running:

```
import ~/Downloads/lastpass_export.csv -e lastpass -P grouping name
```

Or, if you want to put everything in the folder `lastpass` without generating any subfolders, you can run:

```
import ~/Downloads/lastpass_export.csv -e lastpass -P name -m
```

By using only the name field, any entries with a slash in the name will create a subfolder. The -m option will remove the CSV file from the operating system after importing.

In both examples, make sure that all entries in the LastPass CSV file have a name. If not, the import will fail because Secrez won't know how to name the file.

### Best practices

For security reasons, it is better to export from your password manager and import into Secrez as quickly as possible, removing the exported file from your OS using -m.

However, if you need to edit the exported file to fix paths and names, it is more convenient to do it before importing the data, as it can take a lot more time to do so after the data is imported.

## FIDO2 second factor authentication?

It has been removed in version 0.11.0 due to potential critical issues with Python and the required libraries on MacOS (2FA may be restored if a pure Javascript library becomes available).

## Chat with one contact

`chat -l bob` listens and prints an address. Tell Bob that address outside Secrez. Bob runs `chat` with your contact name and that address, for example `chat alice 192.168.1.20:7777`. The two accounts must already have each other in Contacts, with a `v5$` public key. A line that is only `.q` closes the chat and returns to the prompt. This first version needs a direct path to the listening address: the same network, a reachable port, or a VPN that already connects the two machines.

Starting from version 0.8.0, Secrez allowed you to exchange encrypted messages with other users. To do so, it was using the packages `@secrez/courier`, `@secrez/hub`, `@secrez/tls` and `@secrez/tunnel`. Those four packages have been removed in version 2.0.0 since the feature was hard to maintain and not very used.

## Blog posts

[Secrez — a secrets manager in time of cryptocurrencies](https://sullof.medium.com/secrez-a-secrets-manager-in-time-of-cryptocurrencies-b15120c5aa14) - an intro to Secrez

[Send encrypted messages via Secrez](https://sullof.medium.com/send-encrypted-messages-via-secrez-a8321b561af3) - an intro to the experimental messaging

## Some thoughts

Secrez is not intended to compete with password managers, so do not expect it to have features like "form filling." The idea behind Secrez originated in 2017 when I was participating in many ICOs, and I had so many files to save, but any password manager I used was not very effective. Secrez is file-oriented and will likely remain so. However, it is open source, and someone is welcome to build a GUI or mobile app built on it.

## History

See [CHANGELOG.md](CHANGELOG.md) for the full release history.

## Contribute

Firs off, take a look at Secrez's [Code of conduct](https://github.com/secrez/secrez/blob/master/CODE_OF_CONDUCT.md)

Second, join the brand-new [Secrez's Discord group](https://discord.gg/whsgXj)

#### Fork this repo

#### Clone it

In my case, it would be:

```
git clone git@github.com:sullof/secrez.git
```

#### Install the requirements

```
npm i -g pnpm
```

#### Bootstrap the monorepo

```
npm run reset
```

#### Install OS requirements

To complete the tests, you must install some tools depending on your operating system.

The `copy` command does not work on Linux if `xsel` is not installed. So, if you are working on Ubuntu, install it with:

```
sudo apt install xsel
```

The `totp` command requires `pngpaste` on macOS. You can install it with:

```
brew install pngpaste
```

Please note that during the execution of Secrez, an error is generated if those tools have not been found. Please make sure to install them.

#### Testing

To run all the tests, navigate to the root directory of the project and run:

```
npm run test
```

If you are inside a package directory, running this command will only execute the package-specific tests. You can also skip coverage by running:

```
npm run test-only
```

This is useful during development.

#### Debugging

To see if Secrez works properly, you can execute your version of Secrez by running the following command from inside the `packages/secrez` directory:

```
npm run dev
```

You will create a dev account to play with it.

#### Pull Requests

Before submitting a pull request, you should realign the versions. You can do this by running the following command from the root directory:

```
npm run patch-versions
```

Then, you can prepare the README file by inserting the coverage. To do this, run:

```
npm run pre-push
```

Finally, you can push to GitHub.

Thank you for any contributions! 😉

## Test coverage

```
  294 passing (26s)

----------------------|---------|----------|---------|---------|------------------------------------
File                  | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
----------------------|---------|----------|---------|---------|------------------------------------
All files             |   87.17 |     76.7 |   87.81 |   87.62 |
 src                  |   79.47 |    74.72 |   79.76 |   80.64 |
  Command.js          |    72.6 |    74.42 |   68.57 |   72.81 | ...336,358,378-409,421-442,453-456
  PreCommand.js       |     100 |     87.5 |     100 |     100 | 6
  Welcome.js          |   76.08 |    69.07 |   70.58 |    77.2 | ...242,262,276-291,301-302,308-309
  cliConfig.js        |     100 |      100 |     100 |     100 |
  headlessUser.js     |   83.33 |    66.66 |     100 |   83.33 | 17,23,27
  selfUpdate.js       |   90.07 |    79.06 |   95.65 |   94.91 | 166,186,217-224
 src/commands         |   89.55 |       78 |   95.29 |   89.83 |
  Alias.js            |    88.6 |    78.68 |     100 |   88.46 | ...112,139,169,173,180,190,213-214
  Cat.js              |   98.91 |    88.88 |     100 |   98.91 | 152
  Cd.js               |   96.42 |    86.66 |     100 |   96.42 | 44
  Conf.js             |   93.05 |    78.57 |      90 |   93.05 | 67-68,115-118
  Contacts.js         |    87.5 |    79.09 |     100 |   87.41 | ...239,251,284,311,346,356,374-375
  Copy.js             |   87.12 |    72.13 |   72.72 |      87 | ...179,196,218-223,238-239,250,271
  Ds.js               |   94.28 |    89.13 |     100 |    94.2 | 103,120,142-143
  Edit.js             |   77.77 |    68.86 |    90.9 |   83.05 | ...143,155-165,208,212-213,259-269
  Export.js           |   90.67 |    79.51 |     100 |   90.67 | ...208,219,237-241,246,258,267,270
  Find.js             |   90.41 |     75.4 |     100 |   90.24 | ...286-306,375,427-430,445-448,455
  Gen.js              |   86.36 |    77.77 |     100 |   86.04 | ...221,227,233,238,252-260,307-308
  Git.js              |   91.66 |     87.5 |     100 |   91.66 | 69,85,93,100,148
  Help.js             |     100 |       80 |     100 |     100 | 29
  Import.js           |   91.18 |    83.67 |    92.3 |   91.11 | ...449,455,503,519-520,528-535,562
  Lcat.js             |     100 |    85.71 |     100 |     100 | 54
  Lcd.js              |   95.65 |    81.81 |     100 |   95.65 | 50
  Lls.js              |   95.45 |    72.72 |     100 |   95.45 | 97
  Lpwd.js             |    92.3 |      100 |     100 |    92.3 | 36
  Ls.js               |   91.54 |    76.31 |     100 |   91.04 | 103,114-116,130,185
  Mkdir.js            |   92.59 |       60 |     100 |   92.59 | 56-57
  Mv.js               |   86.59 |    71.66 |     100 |   86.31 | 93-99,133,155-156,165,175-182
  Paste.js            |   85.96 |    73.07 |     100 |   85.96 | 74,80,83,91,115,137-138,146
  Pwd.js              |    92.3 |      100 |     100 |    92.3 | 33
  Quit.js             |    92.3 |       50 |     100 |    92.3 | 27
  Rm.js               |   91.07 |       76 |     100 |    90.9 | 63,126-127,137,145
  Shell.js            |   86.66 |       40 |   88.88 |   86.66 | 15,21,65,82
  Show.js             |   72.54 |    45.45 |   57.14 |      74 | ...100,106-114,117,123-126,132,145
  Ssh.js              |   80.35 |    68.75 |    87.5 |   80.35 | 99,107,112,141,145,153-160
  Tag.js              |   96.26 |    91.37 |     100 |   96.22 | 122,171,204-205
  Totp.js             |   89.47 |    73.52 |    92.3 |   89.38 | ...200-204,244,254,299-304,318-319
  Touch.js            |   94.23 |     84.5 |     100 |   94.11 | 159,167,172,181,241,320
  Use.js              |   86.11 |     82.6 |     100 |   86.11 | 54,68,83-84,93
  Ver.js              |      90 |    66.66 |     100 |      90 | 25
  Whoami.js           |   93.54 |    81.81 |     100 |   93.54 | 60,87
  index.js            |    87.5 |       50 |     100 |   86.95 | 15,22,31
 src/prompts          |   73.68 |    48.48 |   57.89 |   73.68 |
  MainPromptMock.js   |   73.07 |    33.33 |   41.66 |   73.07 | 33-39,48-54
  Prompt.js           |   74.19 |    51.85 |   85.71 |   74.19 | 65-74
 src/utils            |    83.6 |    75.83 |   72.72 |    83.4 |
  AliasManager.js     |     100 |    91.66 |     100 |     100 | 47
  ContactManager.js   |   73.33 |       60 |   85.71 |   73.33 | 12,34-36
  HelpProto.js        |   89.07 |     82.6 |     100 |   88.88 | 49,135-137,153-154,171-176,195
  Logger.js           |    65.9 |    56.25 |    42.1 |   65.11 | ...,25,37-49,57,69,74,84,88,93,105
  clipboard.js        |   72.22 |       50 |     100 |   72.22 | 8,14,20,23,28
  publicKeyDetails.js |   88.23 |       50 |     100 |   88.23 | 8-9
  publicKeyFile.js    |   92.85 |    83.33 |     100 |   92.85 | 10
----------------------|---------|----------|---------|---------|------------------------------------
```

## Copyright

Secrez has been created by [Francesco Sullo](https://francesco.sullo.co) (<francesco@sullo.co>). Any opinion, help, suggestion, critic is very welcome.

## Licence

```
MIT License

Copyright (c) 2017-present, Francesco Sullo <francesco@sullo.co>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
