import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createServerApp } from '../app.js';
import {
  CURATED_PACKS,
  FileSystemPackManager,
  type InstalledIconPack,
  PackFetchError,
  type PackSummary,
  UnknownCuratedPackError
} from '../packs/packManager.js';
import { FileSystemStorage, InvalidIdError } from '../storage/fsStorage.js';

const RAW_POD_SVG =
  '<?xml version="1.0" encoding="UTF-8"?>\n<!-- CC BY-ND 4.0 Original -->\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M8 8h48v48H8z" fill="#326ce5"/></svg>\n';
const RAW_INGRESS_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="20" fill="#0ea5e9"/></svg>';
const RAW_README =
  '# Cloud Native Isometric Icons\n\nLicensed under CC BY-ND 4.0 by Florian Judith & Marie Dao.\n';

const decodeSvgDataUrl = (dataUrl: string): string => {
  const prefix = 'data:image/svg+xml;charset=utf-8,';
  expect(dataUrl.startsWith(prefix)).toBe(true);
  return decodeURIComponent(dataUrl.slice(prefix.length));
};

const createMockFetch = (options: { failIconify?: boolean } = {}): typeof fetch => {
  return async (input) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    if (url === 'https://api.github.com/repos/fjudith/cloud-native-isometric-icons/contents/svg') {
      return new Response(
        JSON.stringify([
          {
            name: 'pod.svg',
            type: 'file',
            download_url:
              'https://raw.githubusercontent.com/fjudith/cloud-native-isometric-icons/main/svg/pod.svg'
          },
          {
            name: 'ingress.svg',
            type: 'file',
            download_url:
              'https://raw.githubusercontent.com/fjudith/cloud-native-isometric-icons/main/svg/ingress.svg'
          },
          {
            name: 'notes.txt',
            type: 'file',
            download_url:
              'https://raw.githubusercontent.com/fjudith/cloud-native-isometric-icons/main/svg/notes.txt'
          }
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (
      url ===
      'https://raw.githubusercontent.com/fjudith/cloud-native-isometric-icons/main/README.md'
    ) {
      return new Response(RAW_README, { status: 200, headers: { 'Content-Type': 'text/plain' } });
    }

    if (
      url ===
      'https://raw.githubusercontent.com/fjudith/cloud-native-isometric-icons/main/svg/pod.svg'
    ) {
      return new Response(RAW_POD_SVG, {
        status: 200,
        headers: { 'Content-Type': 'image/svg+xml' }
      });
    }

    if (
      url ===
      'https://raw.githubusercontent.com/fjudith/cloud-native-isometric-icons/main/svg/ingress.svg'
    ) {
      return new Response(RAW_INGRESS_SVG, {
        status: 200,
        headers: { 'Content-Type': 'image/svg+xml' }
      });
    }

    if (url.startsWith('https://api.iconify.design/')) {
      if (options.failIconify) {
        return new Response('Upstream Unavailable', { status: 503 });
      }
      const slug = path.basename(new URL(url).pathname, '.svg');
      return new Response(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" data-slug="${slug}"><rect width="24" height="24"/></svg>`,
        { status: 200, headers: { 'Content-Type': 'image/svg+xml' } }
      );
    }

    return new Response('Not Found', { status: 404 });
  };
};

describe('FileSystemPackManager & /api/packs', () => {
  const tempDirs: string[] = [];

  const createTempDir = async (): Promise<string> => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fossflow-packs-test-'));
    tempDirs.push(dir);
    return dir;
  };

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        await fs.rm(dir, { recursive: true, force: true });
      }
    }
  });

  it('installs cloud-native-isometric with byte-for-byte unmodified SVGs, README, and CC BY-ND 4.0 attribution', async () => {
    const dataDir = await createTempDir();
    const manager = new FileSystemPackManager({
      dataDir,
      fetchFn: createMockFetch()
    });

    const installed = await manager.installCuratedPack('cloud-native-isometric');

    expect(installed.id).toBe('cloud-native-isometric');
    expect(installed.license).toBe('CC BY-ND 4.0');
    expect(installed.licenseUrl).toBe('https://creativecommons.org/licenses/by-nd/4.0/');
    expect(installed.attribution).toBe(
      'Florian Judith & Marie Dao (github.com/fjudith/cloud-native-isometric-icons)'
    );
    expect(installed.noDerivatives).toBe(true);
    expect(installed.readme).toBe(RAW_README);
    expect(installed.icons).toHaveLength(2);

    const podIcon = installed.icons.find((icon) => icon.id === 'cloud-native-isometric:pod');
    const ingressIcon = installed.icons.find(
      (icon) => icon.id === 'cloud-native-isometric:ingress'
    );
    expect(podIcon).toBeDefined();
    expect(ingressIcon).toBeDefined();
    expect(podIcon?.isIsometric).toBe(true);
    expect(decodeSvgDataUrl(podIcon?.url ?? '')).toBe(RAW_POD_SVG);
    expect(decodeSvgDataUrl(ingressIcon?.url ?? '')).toBe(RAW_INGRESS_SVG);

    const persisted = await manager.getInstalledPack('cloud-native-isometric');
    expect(persisted).toEqual(installed);
  });

  it('installs simple-icons-infra and open-tech-logos, reports listPacks counts, and removes packs cleanly', async () => {
    const dataDir = await createTempDir();
    const manager = new FileSystemPackManager({
      dataDir,
      fetchFn: createMockFetch()
    });

    const initialPacks = await manager.listPacks();
    expect(initialPacks).toHaveLength(CURATED_PACKS.length);
    expect(initialPacks.every((pack) => !pack.installed && pack.iconCount === 0)).toBe(true);

    const simpleIcons = await manager.installCuratedPack('simple-icons-infra');
    expect(simpleIcons.license).toBe('CC0-1.0');
    expect(simpleIcons.noDerivatives).toBe(false);
    expect(simpleIcons.icons).toHaveLength(24);
    expect(simpleIcons.icons[0]?.isIsometric).toBe(false);

    const openLogos = await manager.installCuratedPack('open-tech-logos');
    expect(openLogos.license).toBe('CC0-1.0');
    expect(openLogos.icons).toHaveLength(18);

    const customPack = await manager.saveCustomPack({
      id: 'team-custom-pack',
      name: 'Team Custom Pack',
      description: 'Internal architecture symbols',
      license: 'MIT',
      licenseUrl: 'https://opensource.org/licenses/MIT',
      attribution: 'Internal Team',
      sourceUrl: 'https://example.com/team-icons',
      noDerivatives: false,
      installedAt: new Date().toISOString(),
      icons: [
        {
          id: 'team-custom-pack:gateway',
          name: 'Gateway',
          category: 'network',
          keywords: ['gateway'],
          url: 'data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3C%2Fsvg%3E',
          isIsometric: false
        }
      ]
    });
    expect(customPack.id).toBe('team-custom-pack');

    const afterInstall = await manager.listPacks();
    const simpleSummary = afterInstall.find((pack) => pack.id === 'simple-icons-infra');
    const customSummary = afterInstall.find((pack) => pack.id === 'team-custom-pack');
    expect(simpleSummary?.installed).toBe(true);
    expect(simpleSummary?.iconCount).toBe(24);
    expect(simpleSummary?.installedAt).toBe(simpleIcons.installedAt);
    expect(customSummary?.curated).toBe(false);
    expect(customSummary?.installed).toBe(true);
    expect(customSummary?.iconCount).toBe(1);

    const removed = await manager.removePack('simple-icons-infra');
    expect(removed).toBe(true);
    expect(await manager.removePack('simple-icons-infra')).toBe(false);
    expect(await manager.getInstalledPack('simple-icons-infra')).toBeNull();

    const afterRemove = await manager.listPacks();
    const removedSummary = afterRemove.find((pack) => pack.id === 'simple-icons-infra');
    expect(removedSummary?.installed).toBe(false);
    expect(removedSummary?.iconCount).toBe(0);
  });

  it('rejects path traversal IDs, unknown curated IDs, and upstream fetch failures', async () => {
    const dataDir = await createTempDir();
    const manager = new FileSystemPackManager({
      dataDir,
      fetchFn: createMockFetch({ failIconify: true })
    });

    await expect(manager.getInstalledPack('../evil')).rejects.toBeInstanceOf(InvalidIdError);
    await expect(manager.installCuratedPack('../evil')).rejects.toBeInstanceOf(InvalidIdError);
    await expect(manager.removePack('../evil')).rejects.toBeInstanceOf(InvalidIdError);
    await expect(manager.installCuratedPack('nonexistent-pack')).rejects.toBeInstanceOf(
      UnknownCuratedPackError
    );
    await expect(manager.installCuratedPack('simple-icons-infra')).rejects.toBeInstanceOf(
      PackFetchError
    );
  });

  it('serves /api/packs CRUD endpoints and enforces Bearer AUTH_TOKEN when configured', async () => {
    const dataDir = await createTempDir();
    const storage = new FileSystemStorage(dataDir);
    const packManager = new FileSystemPackManager({
      dataDir,
      fetchFn: createMockFetch()
    });
    const app = createServerApp({
      storage,
      packManager,
      silent: true
    });

    // List packs initially
    const listRes = await app.request('/api/packs');
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { packs: PackSummary[] };
    expect(listBody.packs).toHaveLength(3);
    expect(listBody.packs.every((pack) => !pack.installed)).toBe(true);

    // Install curated pack
    const installRes = await app.request('/api/packs/cloud-native-isometric/install', {
      method: 'POST'
    });
    expect(installRes.status).toBe(201);
    const installed = (await installRes.json()) as InstalledIconPack;
    expect(installed.id).toBe('cloud-native-isometric');
    expect(installed.license).toBe('CC BY-ND 4.0');
    expect(installed.readme).toBe(RAW_README);

    // Get installed pack
    const getRes = await app.request('/api/packs/cloud-native-isometric');
    expect(getRes.status).toBe(200);
    const fetched = (await getRes.json()) as InstalledIconPack;
    expect(fetched.icons).toHaveLength(2);

    // Error handling: unknown curated pack (404), invalid ID (400)
    const unknownInstallRes = await app.request('/api/packs/does-not-exist/install', {
      method: 'POST'
    });
    expect(unknownInstallRes.status).toBe(404);

    const invalidIdRes = await app.request('/api/packs/..%2Fevil');
    expect(invalidIdRes.status).toBe(400);

    // Delete installed pack
    const deleteRes = await app.request('/api/packs/cloud-native-isometric', {
      method: 'DELETE'
    });
    expect(deleteRes.status).toBe(204);

    const getMissingRes = await app.request('/api/packs/cloud-native-isometric');
    expect(getMissingRes.status).toBe(404);

    const deleteMissingRes = await app.request('/api/packs/cloud-native-isometric', {
      method: 'DELETE'
    });
    expect(deleteMissingRes.status).toBe(404);

    // Upstream failure maps to 502
    const failingApp = createServerApp({
      storage,
      packManager: new FileSystemPackManager({
        dataDir,
        fetchFn: createMockFetch({ failIconify: true })
      }),
      silent: true
    });
    const upstreamFailRes = await failingApp.request('/api/packs/simple-icons-infra/install', {
      method: 'POST'
    });
    expect(upstreamFailRes.status).toBe(502);

    // Auth enforcement
    const authApp = createServerApp({
      storage,
      packManager,
      authToken: 'secret-pack-token',
      silent: true
    });

    const unauthList = await authApp.request('/api/packs');
    expect(unauthList.status).toBe(401);
    expect(unauthList.headers.get('www-authenticate')).toBe('Bearer');

    const unauthInstall = await authApp.request('/api/packs/cloud-native-isometric/install', {
      method: 'POST'
    });
    expect(unauthInstall.status).toBe(401);

    const authHeaders = { Authorization: 'Bearer secret-pack-token' };
    const authInstall = await authApp.request('/api/packs/cloud-native-isometric/install', {
      method: 'POST',
      headers: authHeaders
    });
    expect(authInstall.status).toBe(201);

    const authGet = await authApp.request('/api/packs/cloud-native-isometric', {
      headers: authHeaders
    });
    expect(authGet.status).toBe(200);

    const authDelete = await authApp.request('/api/packs/cloud-native-isometric', {
      method: 'DELETE',
      headers: authHeaders
    });
    expect(authDelete.status).toBe(204);
  });
});
