/**
 * Two rules for installing this folder on its own (it has no lockfile):
 *
 * - Credentialing's packages come from this checkout (`../packages`, built first), not from npm.
 * - Every MemberJunction package is the one version `package.json` pins. The apps this folder depends on accept a range
 *   of versions, so a newer release would otherwise be installed beside the pinned one, and the two do not load
 *   together. Skyway is versioned on its own.
 */
const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

const version = require('./package.json').devDependencies['@memberjunction/core'];
const packages = join(__dirname, '..', 'packages');
const local = new Map(
  readdirSync(packages, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => [JSON.parse(readFileSync(join(packages, name, 'package.json'), 'utf8')).name, `file:${join(packages, name)}`]),
);

function pin(ranges, { allowLocal }) {
  for (const name of Object.keys(ranges ?? {})) {
    if (allowLocal && local.has(name)) {
      ranges[name] = local.get(name);
    } else if (name.startsWith('@memberjunction/') && !name.startsWith('@memberjunction/skyway-')) {
      ranges[name] = version;
    }
  }
}

module.exports = {
  hooks: {
    readPackage(pkg) {
      pin(pkg.dependencies, { allowLocal: true });
      pin(pkg.devDependencies, { allowLocal: true });
      pin(pkg.optionalDependencies, { allowLocal: true });
      pin(pkg.peerDependencies, { allowLocal: false });
      return pkg;
    },
  },
};
