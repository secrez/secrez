const { execSync } = require("child_process");
const { publishedVersion } = require("./published-version");
const fs = require("fs-extra");
const path = require("path");

let changes;
const toPublish = [];

let gitDiff = execSync("git diff --name-only").toString().split("\n");

if (gitDiff.length > 0 && gitDiff[0]) {
  console.error("The repo is not committed.");
  process.exit(1);
}

function checkIfMustBePublished(dir) {
  const pkg = dir === "secrez" ? "" : "@secrez/";
  console.debug(`Checking  ${pkg}${dir}`);
  const version = require(`../packages/${dir}/package.json`).version;
  const name = `${pkg}${dir}`;
  const currVersion = publishedVersion(name);
  if (currVersion == null || version !== currVersion) {
    const note = currVersion == null ? " (not on npm yet)" : "";
    console.log(`📦 MUST PUBLISH ${name} v${version}${note}`);
    toPublish.push({
      dir,
      beta: /beta/.test(version),
    });
    changes = true;
  }
}

checkIfMustBePublished("utils", "@secrez");
checkIfMustBePublished("test-helpers", "@secrez");
checkIfMustBePublished("crypto", "@secrez");
checkIfMustBePublished("eth", "@secrez");
checkIfMustBePublished("core", "@secrez");
checkIfMustBePublished("fs", "@secrez");
checkIfMustBePublished("prompt", "@secrez");
checkIfMustBePublished("chat", "@secrez");
// the deployed version is latest one
// checkIfMustBePublished('migrate', '@secrez')
checkIfMustBePublished("secrez");

if (!changes) {
  console.log("✅ No packages need to be published.");
} else {
  // Generate shell script
  const tmpPath = path.resolve(__dirname, "../tmp");
  fs.ensureDirSync(tmpPath);
  const scriptPath = path.resolve(tmpPath, "publish-packages.sh");
  const publishLines = toPublish.map((item, index) => {
    const dir = index === 0 ? `packages/${item.dir}` : `../${item.dir}`;
    const tag = item.beta ? " --tag beta" : "";
    return `cd ${dir} && pnpm publish${tag}`;
  });
  const scriptContent = `#!/bin/bash

# Auto-generated publish script for Secrez packages.
# Login and publish stay in this shell so npm can open the browser for FIDO2.

set -e

cd "$(dirname "$0")/.."

if ! npm whoami >/dev/null 2>&1; then
  echo "You are not logged in to npm. Starting login..."
  npm login
fi

echo "Logged in as $(npm whoami)"
echo "🚀 Starting package publishing..."

${publishLines.join("\n")}

echo "✅ All packages published successfully!"
`;

  fs.writeFileSync(scriptPath, scriptContent);
  fs.chmodSync(scriptPath, "755");

  console.log(`
🎯 Packages need to be published! A shell script has been generated at:
   ${scriptPath}

📋 To publish all packages, run:
   ${scriptPath}

⚠️  Run it in this terminal. npm may ask to confirm in the browser.
`);
}
