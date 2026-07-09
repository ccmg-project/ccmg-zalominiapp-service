import { execFileSync } from 'child_process';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';

const workspace = join(__dirname, '.tmp-data-ownership');
const depcruiseBin = join(
  __dirname,
  '../../node_modules/dependency-cruiser/bin/dependency-cruise.mjs',
);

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
  options: { enhancedResolveOptions: { extensions: ['.ts', '.js'] } },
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
    'export const UserSchema = {};\n',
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
});
