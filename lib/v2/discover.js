'use strict';

/*
 * Discovery for the restructured source workspace (2026-11, branch
 * align/smp-upstream): one kernel repository holding the whole test harness,
 * the ports and device packages one folder deeper, by architecture.
 *
 *   <source>/micro-os-plus-iii/                 kernel + tests/ (the harness)
 *   <source>/<arch>/micro-os-plus-iii-<arch>/   ports
 *   <source>/<dir>/micro-os-plus-iii-devices-* (folders): device packages
 *
 * The SMP suite (micro-os-plus-iii-suite, 2026-12) is read the same way:
 *
 *   <source>/rtos/                              kernel + tests/ (the harness)
 *   <source>/targets/architectures/<arch>/      ports
 *   <source>/targets/devices/<name>/            device packages
 *   <source>/external/<vendor>/<name>/          third-party xPacks (smp-development-8.1)
 *   <source>/3rd-party/<vendor>/<name>/         third-party xPacks (branch smp; lwIP on 8.1)
 *
 * A package is known by its package.json name. A workspace made from the
 * suite keeps the first layout (see workspaceDir), so it does not depend on
 * which of the two it was made from.
 *
 * A platform is micro-os-plus-iii/tests/platforms/<platform>/. Its tests are
 * its own tests/<test>/ folders plus the shared tests/sources/<test>/ named
 * in UOS_TESTS_SOURCES and UOS_TESTS_SUITES of its CMakeLists.txt (in the
 * suite, its cmake/artefacts.cmake). Its
 * configurations are the non-hidden entries of tests/package.json whose
 * platformName is the platform. See docs/specs/2026-11-24-new-source-layout-analysis.md.
 */

const fs = require('node:fs');
const path = require('node:path');

const { gitInfo, isDirectory, isFile, readJson } = require('../util');

/** The kernel's folder in a workspace. */
const KERNEL_DIR = 'micro-os-plus-iii';
/** The kernel's folder in a source: the workspace layout, or the SMP suite's. */
const KERNEL_SOURCE_DIRS = [KERNEL_DIR, 'rtos'];
const PORT_ARCHS = ['aarch32', 'aarch64', 'cortexm', 'posix-arch', 'riscv'];
/** The suite's package groups (folders of package folders). */
const SUITE_GROUPS = ['targets/architectures', 'targets/devices', 'external', '3rd-party'];
/** Where a device package goes in a workspace (the micro-os-plus-iii-smp2 folders). */
const DEVICE_GROUPS = { rk3506: 'aarch32', bcm283x: 'common', storage: 'common', rp2xxx: 'cortexm', stm32f4: 'cortexm' };
const OWN_SCOPE = '@micro-os-plus/';

function hasHarness(kernelDir) {
  return (
    isDirectory(path.join(kernelDir, 'tests', 'platforms')) &&
    isDirectory(path.join(kernelDir, 'tests', 'board-tests')) &&
    isFile(path.join(kernelDir, 'tests', 'package.json'))
  );
}

/** The source's kernel folder (relative), or null. */
function kernelSourceDir(source) {
  return KERNEL_SOURCE_DIRS.find((dir) => hasHarness(path.join(source, dir))) ?? null;
}

/** True when `source` has the new layout (or is the SMP suite). */
function isV2Source(source) {
  return kernelSourceDir(source) !== null;
}

/**
 * The id a package is linked by: micro-os-plus-iii-<x> for the µOS++
 * packages (build/<C>/xpacks/@micro-os-plus/<id>), the full npm name for
 * the others (build/<C>/xpacks/@scope/<name>).
 */
function packageId(npmName) {
  return npmName.startsWith(OWN_SCOPE) ? npmName.slice(OWN_SCOPE.length) : npmName;
}

/** Where a package goes in a workspace: the micro-os-plus-iii-smp2 folders. */
function workspaceDir(id, sourceDir) {
  const suffix = id.startsWith('micro-os-plus-iii-') ? id.slice('micro-os-plus-iii-'.length) : null;
  if (suffix && PORT_ARCHS.includes(suffix)) return `${suffix}/${id}`;
  if (suffix?.startsWith('devices-')) return `${DEVICE_GROUPS[suffix.slice('devices-'.length)] ?? 'devices'}/${id}`;
  return sourceDir;
}

function read(file) {
  return isFile(file) ? fs.readFileSync(file, 'utf8') : '';
}

function stripComments(text) {
  return text.replace(/#[^\n]*/g, '');
}

/**
 * The files of a platform that name its tests and register its CTest
 * cases: CMakeLists.txt, and cmake/artefacts.cmake in the SMP suite (where
 * the lists and the add_test calls moved). Absolute paths of those present.
 */
function platformCmakeFiles(platformDir) {
  return [path.join(platformDir, 'CMakeLists.txt'), path.join(platformDir, 'cmake', 'artefacts.cmake')].filter(isFile);
}

/** The words of `set (NAME ...)` in a CMake file, or [] when it is absent. */
function cmakeList(text, name) {
  const match = new RegExp(`\\bset\\s*\\(\\s*${name}\\b([^)]*)\\)`, 'm').exec(stripComments(text));
  if (!match) return [];
  return match[1].split(/\s+/).filter((word) => word && !word.startsWith('$'));
}

/**
 * Every package folder with a package.json: <source>/<dir>/micro-os-plus-iii-*\/
 * (the source workspace's layout, by architecture), or
 * <source>/micro-os-plus-iii-*\/ beside the kernel (git URLs are cloned as
 * siblings), or the suite's <group>/<name>/ (SUITE_GROUPS). A package found
 * twice is taken once, from the first folder. `dir` is the package's folder
 * in a workspace, `srcDir` in the source.
 */
function discoverPackages(source, kernelSrcDir) {
  const packages = [];
  // `suite`: found in a suite folder, so placed by workspaceDir (); the
  // other layouts are mirrored as they are.
  const add = (dir, relative, suite = false) => {
    const json = readJson(path.join(dir, 'package.json'), null);
    if (!json?.name) return;
    const id = packageId(json.name);
    if (packages.some((p) => p.id === id)) return;
    const suffix = id.startsWith('micro-os-plus-iii-') ? id.slice('micro-os-plus-iii-'.length) : '';
    packages.push({
      id,
      npmName: json.name,
      version: json.version ?? null,
      dir: suite ? workspaceDir(id, relative) : relative,
      srcDir: relative,
      kind: suffix.startsWith('devices-') ? 'devices' : PORT_ARCHS.includes(suffix) ? 'port' : 'other',
      arch: PORT_ARCHS.includes(suffix) ? suffix : null,
      git: gitInfo(dir),
    });
  };
  const subdirs = (dir) =>
    isDirectory(dir)
      ? fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.'))
      : [];
  for (const group of SUITE_GROUPS) {
    const groupDir = path.join(source, group);
    for (const entry of subdirs(groupDir)) {
      const dir = path.join(groupDir, entry.name);
      if (isFile(path.join(dir, 'package.json'))) add(dir, `${group}/${entry.name}`, true);
      // external/<vendor>/<name>/ or 3rd-party/<vendor>/<name>/
      else for (const inner of subdirs(dir)) add(path.join(dir, inner.name), `${group}/${entry.name}/${inner.name}`, true);
    }
  }
  const top = subdirs(source).filter((e) => !KERNEL_SOURCE_DIRS.includes(e.name) && e.name !== kernelSrcDir);
  for (const group of top) {
    const groupDir = path.join(source, group.name);
    for (const entry of subdirs(groupDir)) {
      if (entry.name.startsWith('micro-os-plus-iii-')) add(path.join(groupDir, entry.name), `${group.name}/${entry.name}`);
    }
  }
  for (const entry of top) {
    if (entry.name.startsWith('micro-os-plus-iii-')) add(path.join(source, entry.name), entry.name);
  }
  return packages.sort((a, b) => a.dir.localeCompare(b.dir));
}

/**
 * What a platform's dependencies-folders.cmake names. A library it takes
 * from build/<C>/xpacks/ that the source carries (the suite's external/)
 * is a package, copied and linked like a port; the others come from the
 * xPack store (buildXpacks).
 */
function platformDependencies(platformDir, sourcePackages = []) {
  const text = stripComments(read(path.join(platformDir, 'cmake', 'dependencies-folders.cmake')));
  const packages = [...text.matchAll(/xpacks\/@micro-os-plus\/(micro-os-plus-iii-[a-z0-9-]+)/g)].map((m) => m[1]);
  const sources = [...text.matchAll(/\$\{CMAKE_SOURCE_DIR\}\/sources\/([A-Za-z0-9_.-]+)/g)].map((m) => m[1]);
  const testXpacks = [...text.matchAll(/\$\{CMAKE_SOURCE_DIR\}\/xpacks\/(@[a-z0-9-]+\/[A-Za-z0-9_.-]+)/g)].map((m) => m[1]);
  const buildXpacks = [];
  for (const m of text.matchAll(/\$\{CMAKE_BINARY_DIR\}\/xpacks\/(@[a-z0-9-]+\/[A-Za-z0-9_.-]+)/g)) {
    const name = m[1];
    if (name.startsWith(OWN_SCOPE)) continue;
    if (sourcePackages.some((p) => p.id === name)) packages.push(name);
    else buildXpacks.push(name);
  }
  return {
    packages: [...new Set(packages)],
    sources: [...new Set(sources)],
    testXpacks: [...new Set(testXpacks)],
    buildXpacks: [...new Set(buildXpacks)],
  };
}

/** Resolve one configuration of tests/package.json, following `inherit`. */
function resolveConfiguration(all, name, seen = new Set()) {
  const entry = all[name];
  if (!entry || seen.has(name)) return { properties: {}, devDependencies: {}, actions: {} };
  seen.add(name);
  const merged = { properties: {}, devDependencies: {}, actions: {} };
  for (const parent of entry.inherit ?? []) {
    const base = resolveConfiguration(all, parent, seen);
    Object.assign(merged.properties, base.properties);
    Object.assign(merged.devDependencies, base.devDependencies);
    Object.assign(merged.actions, base.actions);
  }
  Object.assign(merged.properties, entry.properties ?? {});
  Object.assign(merged.devDependencies, entry.devDependencies ?? {});
  Object.assign(merged.actions, entry.actions ?? {});
  return merged;
}

function discoverConfigurations(testsDir) {
  const json = readJson(path.join(testsDir, 'package.json'), {});
  const all = json.xpack?.buildConfigurations ?? {};
  const byPlatform = new Map();
  for (const [name, entry] of Object.entries(all)) {
    if (entry.hidden) continue;
    const resolved = resolveConfiguration(all, name);
    const platform = resolved.properties.platformName;
    if (!platform) continue;
    const configuration = {
      name,
      platform,
      buildType: resolved.properties.buildType ?? 'Debug',
      toolchainFileName: resolved.properties.toolchainFileName ?? null,
      inherit: entry.inherit ?? [],
      // Tools the configuration pins (compiler, QEMU, OpenOCD) and packages.
      devDependencies: Object.fromEntries(
        Object.entries(resolved.devDependencies).map(([key, value]) => [
          key,
          typeof value === 'string' ? value : value?.specifier ?? null,
        ])
      ),
      testAction: resolved.actions.test ?? null,
    };
    if (!byPlatform.has(platform)) byPlatform.set(platform, []);
    byPlatform.get(platform).push(configuration);
  }
  for (const list of byPlatform.values()) list.sort((a, b) => a.name.localeCompare(b.name));
  return { byPlatform, rootDevDependencies: json.xpack?.devDependencies ?? {} };
}

/**
 * A board test folder: sources of its own, or a group of tests two levels
 * down that the board builder also builds (the Pi 4 B's tutor:
 * tutor/<lesson>/<1cpu|4cpu>/main.cpp, one CTest case each). A group is
 * listed, selected and pruned as one test.
 */
function isTestFolder(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  if (entries.some((e) => e.isFile() && /\.(c|cc|cpp)$/.test(e.name))) return true;
  return entries
    .filter((e) => e.isDirectory())
    .some((lesson) =>
      fs
        .readdirSync(path.join(dir, lesson.name), { withFileTypes: true })
        .some((e) => e.isDirectory() && isFile(path.join(dir, lesson.name, e.name, 'main.cpp'))),
    );
}

function discoverPlatform(testsDir, id, sourcePackages) {
  const dir = path.join(testsDir, 'platforms', id);
  const cmakeText = platformCmakeFiles(dir).map(read).join('\n');
  const usesBuilder = /add_subdirectory\s*\([^)]*board-tests/.test(stripComments(cmakeText));
  const ownDir = path.join(dir, 'tests');
  const own = isDirectory(ownDir)
    ? fs
        .readdirSync(ownDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !['include', 'src'].includes(entry.name))
        .filter((entry) => isTestFolder(path.join(ownDir, entry.name)))
        .map((entry) => entry.name)
        .sort()
    : [];
  const portable = cmakeList(cmakeText, 'UOS_TESTS_SOURCES');
  const suites = cmakeList(cmakeText, 'UOS_TESTS_SUITES');
  const dependencies = platformDependencies(dir, sourcePackages);
  const tests = [
    ...own.map((app) => ({ app, kind: 'board', path: `tests/platforms/${id}/tests/${app}` })),
    ...portable.filter((app) => !own.includes(app)).map((app) => ({ app, kind: 'portable', path: `tests/sources/${app}` })),
    ...suites.filter((app) => !own.includes(app) && !portable.includes(app)).map((app) => ({ app, kind: 'suite', path: `tests/sources/${app}` })),
  ];
  const port = dependencies.packages.find((name) => PORT_ARCHS.includes(name.slice('micro-os-plus-iii-'.length)));
  return {
    id,
    dir: `tests/platforms/${id}`,
    usesBuilder,
    // AArch: uos_tests_add_qemu/_hwd; Cortex-M: an inline add_test on
    // qemu-system-arm, and uos_tests_add_openocd for the board.
    hasQemu: /uos_tests_add_qemu\s*\(|\$\{PLATFORM_NAME\}-\$\{_app\}-qemu/.test(stripComments(cmakeText)),
    // The helpers (OpenOCD), or a plain add_test labelled "hwd" (the MangoPi's
    // xfel runs).
    hasHwd: /uos_tests_add_(hwd|openocd)\s*\(|LABELS\s+"hwd"/.test(stripComments(cmakeText)),
    port: port ?? null,
    arch: port ? port.slice('micro-os-plus-iii-'.length) : null,
    packages: dependencies.packages,
    sources: dependencies.sources,
    testXpacks: dependencies.testXpacks,
    buildXpacks: dependencies.buildXpacks,
    tests,
  };
}

/**
 * The model of a new-layout source workspace. Selection ids: `<p>` for a
 * platform (1-based, sorted) and `<p>.<t>` for a test of it.
 */
function discoverV2(source) {
  const sourceRoot = path.resolve(source);
  const kernelSrcDir = kernelSourceDir(sourceRoot) ?? KERNEL_DIR;
  const kernelDir = path.join(sourceRoot, kernelSrcDir);
  const testsDir = path.join(kernelDir, 'tests');
  const kernelJson = readJson(path.join(kernelDir, 'package.json'), {});
  const { byPlatform, rootDevDependencies } = discoverConfigurations(testsDir);
  const packages = discoverPackages(sourceRoot, kernelSrcDir);
  const platforms = fs
    .readdirSync(path.join(testsDir, 'platforms'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => discoverPlatform(testsDir, entry.name, packages))
    .sort((a, b) => a.id.localeCompare(b.id));
  platforms.forEach((platform, index) => {
    platform.selectionId = String(index + 1);
    platform.configurations = byPlatform.get(platform.id) ?? [];
    platform.tests.forEach((test, t) => {
      test.selectionId = `${platform.selectionId}.${t + 1}`;
    });
  });
  return {
    layout: 'v2',
    sourceRoot,
    // The source repository's own commit (the suite's: it records which
    // commit of each submodule goes with which).
    sourceGit: gitInfo(sourceRoot),
    kernel: {
      id: KERNEL_DIR,
      dir: KERNEL_DIR,
      srcDir: kernelSrcDir,
      npmName: kernelJson.name ?? null,
      version: kernelJson.version ?? null,
      git: gitInfo(kernelDir),
    },
    packages,
    platforms,
    testsDevDependencies: rootDevDependencies,
  };
}

function printDiscoveryV2(discovery, log = console.log) {
  const k = discovery.kernel;
  log(`Source workspace (new layout): ${discovery.sourceRoot}`);
  log(`  kernel  ${k.srcDir}  ${k.npmName ?? ''} ${k.version ?? ''}${k.git?.commit ? ` @${k.git.commit}` : ''}`);
  for (const pkg of discovery.packages) {
    log(`  ${pkg.kind.padEnd(7)} ${pkg.srcDir}  ${pkg.version ?? ''}${pkg.git?.commit ? ` @${pkg.git.commit}` : ''}`);
  }
  log('');
  log(`Platforms (${k.srcDir}/tests/platforms/):`);
  for (const platform of discovery.platforms) {
    const flags = [platform.hasQemu ? 'qemu' : null, platform.hasHwd ? 'hwd' : null].filter(Boolean).join('+') || 'host/upstream';
    log(
      `  ${platform.selectionId.padStart(3)}  ${platform.id.padEnd(30)} ${(platform.arch ?? '-').padEnd(10)} ${flags.padEnd(9)} ` +
        `${platform.tests.length} tests, ${platform.configurations.length} configurations`
    );
    for (const test of platform.tests) {
      log(`         ${test.selectionId.padEnd(7)} ${test.app}  (${test.kind})`);
    }
  }
}

module.exports = {
  isV2Source,
  kernelSourceDir,
  platformCmakeFiles,
  discoverV2,
  printDiscoveryV2,
  cmakeList,
  resolveConfiguration,
  KERNEL_DIR,
};
