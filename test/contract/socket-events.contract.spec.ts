import { readFileSync } from 'fs';
import { resolve } from 'path';

import { extractSocketEvents } from './contract-inventory';

describe('Socket.IO event catalog', () => {
  it('matches the committed event catalog', () => {
    const catalogPath = resolve(__dirname, 'socket-events.catalog.md');
    const expected = [
      '# Socket.IO Event Catalog',
      '',
      '| Direction | Event | Source |',
      '| --- | --- | --- |',
      ...extractSocketEvents().map(
        (event) => `| ${event.direction} | ${event.event} | ${event.source} |`,
      ),
      '',
    ].join('\n');

    expect(readFileSync(catalogPath, 'utf8')).toBe(expected);
  });
});
