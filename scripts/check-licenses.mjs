#!/usr/bin/env node
/**
 * Verifies that all workspace packages and resolved production dependencies
 * use OSI-approved permissive licenses allowed by ADR-0002.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ALLOWLIST = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  '0BSD',
  'CC0-1.0',
  'Unlicense',
  'Python-2.0'
]);

/**
 * Temporary, explicitly tracked exceptions scheduled for removal in the implementation plan.
 * Any package not listed here MUST satisfy ALLOWLIST.
 */
const TRACKED_EXCEPTIONS = new Map([
  [
    '@isoflow/isopacks@0.0.10',
    'ADR-0002 / Phase 5 Stage 3: vendor cloud icon pack scheduled to move behind optional pluggable loader'
  ]
]);

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCKFILE_PATH = path.join(ROOT_DIR, 'package-lock.json');

/**
 * Evaluates a basic SPDX license expression (single ID, OR, or AND)
 * against the ADR-0002 permissive license allowlist.
 *
 * @param {string | undefined} rawLicense - SPDX license string from package metadata.
 * @returns {boolean} True when the license satisfies the allowlist.
 */
function isLicenseAllowed(rawLicense) {
  if (!rawLicense || typeof rawLicense !== 'string') {
    return false;
  }

  const trimmed = rawLicense
    .trim()
    .replace(/^\((.*)\)$/, '$1')
    .trim();
  if (ALLOWLIST.has(trimmed)) {
    return true;
  }

  if (/\s+OR\s+/i.test(trimmed)) {
    return trimmed.split(/\s+OR\s+/i).some((branch) => isLicenseAllowed(branch));
  }

  if (/\s+AND\s+/i.test(trimmed)) {
    return trimmed.split(/\s+AND\s+/i).every((branch) => isLicenseAllowed(branch));
  }

  return false;
}

/**
 * Extracts a normalized license string from a package.json or lockfile entry.
 *
 * @param {Record<string, unknown>} pkg - Parsed package metadata object.
 * @returns {string | undefined} License identifier if present.
 */
function extractLicense(pkg) {
  if (typeof pkg.license === 'string') {
    return pkg.license;
  }
  if (pkg.license && typeof pkg.license === 'object' && 'type' in pkg.license) {
    return String(pkg.license.type);
  }
  if (Array.isArray(pkg.licenses) && pkg.licenses.length > 0) {
    return pkg.licenses
      .map((item) => (typeof item === 'string' ? item : item?.type))
      .filter(Boolean)
      .join(' OR ');
  }
  return undefined;
}

function main() {
  if (!fs.existsSync(LOCKFILE_PATH)) {
    console.error(`Missing lockfile at ${LOCKFILE_PATH}`);
    process.exit(1);
  }

  const lockfile = JSON.parse(fs.readFileSync(LOCKFILE_PATH, 'utf8'));
  const packages = lockfile.packages ?? {};
  const violations = [];
  let checkedCount = 0;

  for (const [pkgPath, entry] of Object.entries(packages)) {
    // Skip root monorepo private manifest and dev-only dependencies
    if (pkgPath === '' || entry.dev === true || entry.devOptional === true) {
      continue;
    }
    // Skip workspace symlinks; workspace packages themselves are checked by directory entry
    if (entry.link === true) {
      continue;
    }

    let license = extractLicense(entry);
    if (!license) {
      const diskPkgJson = path.join(ROOT_DIR, pkgPath, 'package.json');
      if (fs.existsSync(diskPkgJson)) {
        const diskPkg = JSON.parse(fs.readFileSync(diskPkgJson, 'utf8'));
        license = extractLicense(diskPkg);
      }
    }

    checkedCount += 1;
    if (!isLicenseAllowed(license)) {
      const name = entry.name ?? pkgPath.replace(/^.*node_modules\//, '');
      const version = entry.version ?? 'workspace';
      const exceptionKey = `${name}@${version}`;
      const exceptionReason = TRACKED_EXCEPTIONS.get(exceptionKey);
      if (exceptionReason) {
        console.warn(
          `[license-check] Tracked exception: ${exceptionKey} (${license ?? 'MISSING'}) - ${exceptionReason}`
        );
        continue;
      }
      violations.push({
        name,
        version,
        path: pkgPath,
        license: license ?? 'MISSING'
      });
    }
  }

  if (violations.length > 0) {
    console.error(
      `License check failed: ${violations.length} production package(s) outside ADR-0002 allowlist (checked ${checkedCount}):`
    );
    for (const v of violations) {
      console.error(`  - ${v.name}@${v.version} (${v.path}): ${v.license}`);
    }
    process.exit(1);
  }

  console.log(
    `License check passed: ${checkedCount} production packages verified against ADR-0002 allowlist.`
  );
}

main();
