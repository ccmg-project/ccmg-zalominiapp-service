import { execFileSync } from 'child_process';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';

const workspace = join(__dirname, '.tmp-boundaries');
const depcruiseBin = join(
  __dirname,
  '../../node_modules/dependency-cruiser/bin/dependency-cruise.mjs',
);

function writeFixture(importLine: string) {
  rmSync(workspace, { recursive: true, force: true });
  mkdirSync(join(workspace, 'src/modules/alpha'), { recursive: true });
  mkdirSync(join(workspace, 'src/modules/beta/internal'), {
    recursive: true,
  });
  writeFileSync(
    join(workspace, '.dependency-cruiser.js'),
    `
module.exports = {
  forbidden: [{
    name: 'no-cross-module-internals-from-alpha',
    severity: 'error',
    from: { path: '^src/modules/alpha/' },
    to: { path: '^src/modules/(?!alpha/)[^/]+/(?!public-api\\\\.ts$)' },
  }],
  options: {
    tsPreCompilationDeps: true,
    enhancedResolveOptions: { extensions: ['.ts', '.js'] },
  },
};
`,
  );
  writeFileSync(join(workspace, 'src/modules/alpha/alpha.ts'), importLine);
  writeFileSync(
    join(workspace, 'src/modules/beta/internal/thing.ts'),
    'export const thing = 1;\n',
  );
  writeFileSync(
    join(workspace, 'src/modules/beta/public-api.ts'),
    "export * from './internal/thing';\n",
  );
}

function runDepcruise() {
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
    { cwd: workspace, encoding: 'utf8', stdio: 'pipe' },
  );
}

describe('module boundary rules', () => {
  afterEach(() => rmSync(workspace, { recursive: true, force: true }));

  it('allows imports through public-api.ts', () => {
    writeFixture("import { thing } from '../beta/public-api';\nvoid thing;\n");

    expect(() => runDepcruise()).not.toThrow();
  });

  it('fails a new deep import into another module internals', () => {
    writeFixture(
      "import { thing } from '../beta/internal/thing';\nvoid thing;\n",
    );

    expect(() => runDepcruise()).toThrow();
  });

  it('fails type-only deep imports when tsPreCompilationDeps is enabled', () => {
    writeFixture(
      "import type { Thing } from '../beta/internal/thing';\nexport type X = Thing;\n",
    );
    writeFileSync(
      join(workspace, 'src/modules/beta/internal/thing.ts'),
      'export type Thing = { id: string };\n',
    );

    expect(() => runDepcruise()).toThrow();
  });
});
