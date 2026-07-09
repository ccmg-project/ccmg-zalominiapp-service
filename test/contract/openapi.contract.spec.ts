import { readFileSync } from 'fs';
import { resolve } from 'path';

import { extractRestRoutes } from './contract-inventory';

describe('REST contract snapshot', () => {
  it('matches the golden route inventory', () => {
    const snapshotPath = resolve(
      __dirname,
      '__snapshots__/openapi.golden.json',
    );
    const golden = JSON.parse(readFileSync(snapshotPath, 'utf8'));

    expect({
      generatedFrom: 'static-controller-inventory',
      routes: extractRestRoutes(),
    }).toEqual(golden);
  });
});
