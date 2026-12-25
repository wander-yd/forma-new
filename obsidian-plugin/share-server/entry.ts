// What Cloudflare runs. (server.ts is everything; the version of Forma is put in when it is built: build.mjs.)
import { SharedSpace, worker } from './server';

declare const FORMA_VERSION: string;
export { SharedSpace };
export default worker(FORMA_VERSION);
