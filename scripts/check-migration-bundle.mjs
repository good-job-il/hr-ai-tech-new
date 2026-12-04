import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readFile, realpath, stat} from 'node:fs/promises';
import {dirname, isAbsolute, relative, resolve, sep} from 'node:path';
import {pathToFileURL} from 'node:url';

import {validateMigrationBundle, validId} from '../lib/migration-bundle.mjs';

async function verifyFile(file, root) {
  if (!validId(file?.path) || isAbsolute(file.path) || !/^[a-f0-9]{64}$/i.test(file.sha256)
    || !Number.isSafeInteger(file.bytes) || file.bytes < 1) return false;

  try {
    const localPath = await realpath(resolve(root, file.path));
    const fromRoot = relative(root, localPath);
    if (!fromRoot || fromRoot === '..' || fromRoot.startsWith('..' + sep) || isAbsolute(fromRoot)) return false;
    const metadata = await stat(localPath);
    if (!metadata.isFile() || metadata.size !== file.bytes) return false;
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(localPath)) hash.update(chunk);
    return hash.digest('hex') === file.sha256.toLowerCase();
  } catch {
    return false;
  }
}

export async function checkMigrationBundle(manifestPath) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const root = await realpath(dirname(resolve(manifestPath)));
  return validateMigrationBundle(manifest, file => verifyFile(file, root));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node scripts/check-migration-bundle.mjs <manifest.json>');
    const report = await checkMigrationBundle(process.argv[2]);
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    process.exitCode = report.eligibleForDryRun ? 0 : 2;
  } catch {
    // Do not include paths, source identifiers or payload fragments in console output.
    process.stderr.write('Unable to read a version 1 migration manifest. Supply a local manifest.json file.\n');
    process.exitCode = 1;
  }
}
