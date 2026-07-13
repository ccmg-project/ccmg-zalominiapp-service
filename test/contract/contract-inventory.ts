import { readdirSync, readFileSync, statSync } from 'fs';
import { relative, resolve } from 'path';

export interface RestRouteContract {
  method: string;
  path: string;
  source: string;
}

export interface SocketEventContract {
  direction: 'emit' | 'subscribe';
  event: string;
  source: string;
}

const repoRoot = resolve(__dirname, '../..');
const modulesRoot = resolve(repoRoot, 'src/modules');

// Keep contract tests fast and DB-free by deriving public edges from controllers and gateways.
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const fullPath = resolve(dir, entry);
    return statSync(fullPath).isDirectory() ? walk(fullPath) : [fullPath];
  });
}

function normalizePath(...parts: string[]): string {
  return `/${parts
    .filter(Boolean)
    .join('/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/+/g, '/')}`;
}

export function extractRestRoutes(): RestRouteContract[] {
  return walk(modulesRoot)
    .filter((file) => file.endsWith('.controller.ts'))
    .flatMap((file) => {
      const source = relative(repoRoot, file).replace(/\\/g, '/');
      const lines = readFileSync(file, 'utf8').split(/\r?\n/);
      const controllerPrefix =
        lines
          .map((line) => line.trim())
          .find(
            (line) => !line.startsWith('//') && line.startsWith('@Controller'),
          )
          ?.match(/@Controller\(['"`]([^'"`]*)['"`]\)/)?.[1] ?? '';

      return lines
        .map((line) => line.trim())
        .filter((line) => !line.startsWith('//'))
        .map((line) =>
          line.match(
            /@(Get|Post|Put|Patch|Delete)\((?:['"`]([^'"`]*)['"`])?\)/,
          ),
        )
        .filter((match): match is RegExpMatchArray => Boolean(match))
        .map((match) => ({
          method: match[1].toUpperCase(),
          path: normalizePath(controllerPrefix, match[2] ?? ''),
          source,
        }));
    })
    .sort((left, right) =>
      `${left.method} ${left.path}`.localeCompare(
        `${right.method} ${right.path}`,
      ),
    );
}

export function extractSocketEvents(): SocketEventContract[] {
  return walk(modulesRoot)
    .filter((file) => file.endsWith('.gateway.ts'))
    .flatMap((file) => {
      const source = relative(repoRoot, file).replace(/\\/g, '/');
      const content = readFileSync(file, 'utf8');
      const emitted = [...content.matchAll(/\.emit\(['"`]([^'"`]*)['"`]/g)].map(
        (match) => ({
          direction: 'emit' as const,
          event: match[1],
          source,
        }),
      );
      const subscribed = [
        ...content.matchAll(/@SubscribeMessage\(['"`]([^'"`]*)['"`]\)/g),
      ].map((match) => ({
        direction: 'subscribe' as const,
        event: match[1],
        source,
      }));

      return [...emitted, ...subscribed];
    })
    .sort((left, right) =>
      `${left.direction} ${left.event}`.localeCompare(
        `${right.direction} ${right.event}`,
      ),
    );
}
