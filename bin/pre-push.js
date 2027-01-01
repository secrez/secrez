const { execSync } = require("child_process");
const { publishedVersion } = require("./published-version");

let changes;

function checkAndGetCoverage(dir) {
  const org = dir === "secrez" ? "" : "@secrez/";
  const pkg = `${org}${dir}`;
  console.debug(`Checking  ${pkg}`);
  const version = require(`../packages/${dir}/package.json`).version;
  const currVersion = publishedVersion(pkg);
  if (currVersion == null) {
    console.debug(`${pkg} is not on npm yet`);
  }
  if (version !== currVersion) {
    console.debug(`Getting coverage for ${pkg}`);
    try {
      execSync(`bin/get-coverage.sh ${dir} ${pkg}`, { stdio: "inherit" });
    } catch {
      console.error(
        `${pkg}: tests failed or the coverage is below the required threshold. Run npm run test to see the errors.`
      );
      process.exit(1);
    }
    changes = true;
  }
}

checkAndGetCoverage("utils");
checkAndGetCoverage("test-helpers");
checkAndGetCoverage("crypto");
checkAndGetCoverage("eth");
checkAndGetCoverage("core");
checkAndGetCoverage("fs");
checkAndGetCoverage("prompt");
checkAndGetCoverage("chat");
checkAndGetCoverage("secrez");

if (!changes) {
  console.debug("No upgrade needed.");
}
