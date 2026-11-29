import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

// Portalen ligger i en undermapp till rutputs-repot; peka ut roten så att
// Next.js inte tar med sajtens filer.
const root = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  turbopack: { root },
  outputFileTracingRoot: root,
  // PGlite (lokal databas för utveckling och tester) laddar WASM-filer från
  // sitt eget paket och får inte buntas.
  serverExternalPackages: ['@electric-sql/pglite'],
  poweredByHeader: false,
};

export default nextConfig;
