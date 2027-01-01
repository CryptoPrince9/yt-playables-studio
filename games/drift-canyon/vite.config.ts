import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { createStudioViteConfig } from '../../tools/vite-dual-target.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(createStudioViteConfig(__dirname));
