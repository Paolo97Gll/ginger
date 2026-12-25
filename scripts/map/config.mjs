import { fileURLToPath } from 'node:url';

/** Where the offline map files are written and served from. */
export const OUTPUT = fileURLToPath(new URL('../../public/map', import.meta.url));
/** Size of the chunks of the archive: Cloudflare refuses static files above 25 MiB. */
export const PART_SIZE = 20 * 2 ** 20;
