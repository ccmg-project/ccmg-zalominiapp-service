import { execFileSync } from 'child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { join, relative } from 'path';

const workspace = join(__dirname, '.tmp-data-ownership');
const repoRoot = join(__dirname, '../..');
const depcruiseBin = join(
  repoRoot,
  'node_modules/dependency-cruiser/bin/dependency-cruise.mjs',
);
const modulesRoot = join(repoRoot, 'src/modules');
const ownershipDoc = join(repoRoot, 'docs/collection-ownership.md');

function writeFixture(source: string) {
  rmSync(workspace, { recursive: true, force: true });
  mkdirSync(join(workspace, 'src/modules/orders/schemas'), {
    recursive: true,
  });
  mkdirSync(join(workspace, 'src/modules/users/schemas'), {
    recursive: true,
  });
  writeFileSync(
    join(workspace, '.dependency-cruiser.js'),
    `
module.exports = {
  forbidden: [{
    name: 'no-foreign-schema-imports-from-orders',
    severity: 'error',
    from: { path: '^src/modules/orders/' },
    to: { path: '^src/modules/(?!orders/)[^/]+/schemas/.*\\\\.schema\\\\.ts$' },
  }],
  options: {
    tsPreCompilationDeps: true,
    enhancedResolveOptions: { extensions: ['.ts', '.js'] },
  },
};
`,
  );
  writeFileSync(join(workspace, 'src/modules/orders/order.ts'), source);
  writeFileSync(
    join(workspace, 'src/modules/orders/schemas/order.schema.ts'),
    'export const OrderSchema = {};\n',
  );
  writeFileSync(
    join(workspace, 'src/modules/users/schemas/user.schema.ts'),
    'export type UserDocument = { id: string };\n',
  );
}

function runDepcruise(cwd = workspace) {
  return execFileSync(
    process.execPath,
    [
      depcruiseBin,
      '--config',
      '.dependency-cruiser.js',
      '--include-only',
      '^src',
      '--output-type',
      'err',
      'src',
    ],
    { cwd, encoding: 'utf8', stdio: 'pipe' },
  );
}

function listTsFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listTsFiles(fullPath));
      continue;
    }
    if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(fullPath);
    }
  }
  return files;
}

function findLiveForeignSchemaImports(): string[] {
  const offenders: string[] = [];
  const importPattern =
    /from\s+['"](?:\.\.\/)+([a-z0-9-]+)\/schemas\/[^'"]+\.schema['"]|from\s+['"]src\/modules\/([a-z0-9-]+)\/schemas\/[^'"]+\.schema['"]/g;

  for (const filePath of listTsFiles(modulesRoot)) {
    const relativePath = relative(modulesRoot, filePath).replace(/\\/g, '/');
    const owningModule = relativePath.split('/')[0];
    const source = readFileSync(filePath, 'utf8');
    for (const match of source.matchAll(importPattern)) {
      const importedModule = match[1] || match[2];
      if (importedModule && importedModule !== owningModule) {
        offenders.push(
          `${relativePath} imports foreign schema from module '${importedModule}'`,
        );
      }
    }
  }
  return offenders;
}

function parseOwnershipMap(): Array<{ collection: string; owner: string }> {
  const markdown = readFileSync(ownershipDoc, 'utf8');
  const rows: Array<{ collection: string; owner: string }> = [];
  for (const line of markdown.split(/\r?\n/)) {
    if (
      !line.startsWith('|') ||
      line.includes('---') ||
      line.includes('Collection')
    ) {
      continue;
    }
    const cells = line
      .split('|')
      .map((cell) => cell.trim())
      .filter(Boolean);
    if (cells.length < 2) {
      continue;
    }
    const ownerMatch = cells[1].match(/`([^`]+)`/);
    if (!ownerMatch) {
      continue;
    }
    const owner = ownerMatch[1];
    const collections = [...cells[0].matchAll(/`([^`]+)`/g)].map(
      (match) => match[1],
    );
    for (const collection of collections) {
      rows.push({ collection, owner });
    }
  }
  return rows;
}

describe('data ownership rules', () => {
  afterEach(() => rmSync(workspace, { recursive: true, force: true }));

  it('allows a module to import its own schemas', () => {
    writeFixture(
      "import { OrderSchema } from './schemas/order.schema';\nvoid OrderSchema;\n",
    );

    expect(() => runDepcruise()).not.toThrow();
  });

  it('fails a foreign schema import outside the waiver baseline', () => {
    writeFixture(
      "import { UserSchema } from '../users/schemas/user.schema';\nvoid UserSchema;\n",
    );

    expect(() => runDepcruise()).toThrow();
  });

  it('fails type-only foreign schema imports when tsPreCompilationDeps is enabled', () => {
    writeFixture(
      "import type { UserDocument } from '../users/schemas/user.schema';\nexport type X = UserDocument;\n",
    );

    expect(() => runDepcruise()).toThrow();
  });

  it('has zero live foreign schema imports under src/modules', () => {
    const offenders = findLiveForeignSchemaImports();
    expect(offenders).toEqual([]);
  });

  it('maps every documented collection to exactly one owning module', () => {
    expect(existsSync(ownershipDoc)).toBe(true);
    const rows = parseOwnershipMap();
    expect(rows.length).toBeGreaterThan(0);

    const ownersByCollection = new Map<string, Set<string>>();
    for (const row of rows) {
      const owners =
        ownersByCollection.get(row.collection) ?? new Set<string>();
      owners.add(row.owner);
      ownersByCollection.set(row.collection, owners);
    }

    const multiOwner = [...ownersByCollection.entries()]
      .filter(([, owners]) => owners.size !== 1)
      .map(
        ([collection, owners]) =>
          `${collection} -> [${[...owners].join(', ')}]`,
      );

    expect(multiOwner).toEqual([]);
  });
});
