import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const local = (path) => fileURLToPath(new URL(path, import.meta.url));

export async function prepareOpenGym() {
  const source = process.env.SONGJIAN_SOURCE_ARCHIVE;
  if (process.env.SONGJIAN_PUBLIC_RELEASE === '1' && !source) {
    throw new Error('A public release requires SONGJIAN_SOURCE_ARCHIVE for this exact version.');
  }
  const viteEntry = pathToFileURL(local('../integrations/open-gym/upstream/frontend/node_modules/vite/dist/node/index.js')).href;
  const vite = await import(viteEntry)
    .catch(error => { throw new Error('Install the pinned openGym frontend dependencies first (see the root README).', { cause: error }); });
  await vite.build({ configFile: local('../integrations/open-gym/vite.config.mjs'), logLevel: 'warn' });
  await mkdir(local('../public/open-gym/'), { recursive: true });
  for (const name of ['LICENSE', 'NOTICE.md']) {
    await copyFile(local('../integrations/open-gym/upstream/' + name), local('../public/open-gym/' + name));
  }
  const guide = await readFile(local('../../docs/OPENGYM-MEDIA.md'), 'utf8');
  await writeFile(local('../public/open-gym/MEDIA.md'), guide
    .replace('../site/integrations/open-gym/upstream/NOTICE.md','./NOTICE.md')
    .replace('../site/public/training/workout-guide/ATTRIBUTION.md','/training/workout-guide/ATTRIBUTION.md'),'utf8');
  const template = await readFile(local('../integrations/open-gym/SOURCE.html'), 'utf8');
  const sourceMessage = source
    ? '<p><a href="./songjian-source.zip" download>下载此发行版的完整对应源码（ZIP）</a></p>'
    : '<p>这是本地开发构建，未提供发布归档。公开构建必须启用对应源码下载。</p>';
  if (source) {
    const input = resolve(source);
    if (!input.toLowerCase().endsWith('.zip') || !(await stat(input)).isFile()) {
      throw new Error('SONGJIAN_SOURCE_ARCHIVE must refer to the verified release source ZIP.');
    }
    await copyFile(input, local('../public/open-gym/songjian-source.zip'));
  }
  await writeFile(local('../public/open-gym/source.html'), template.replace('<!-- SONGJIAN_SOURCE_LINK -->',sourceMessage), 'utf8');
}
