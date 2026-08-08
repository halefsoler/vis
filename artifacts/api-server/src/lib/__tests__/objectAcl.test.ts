import type { File } from '@google-cloud/storage';
import { describe, expect, it } from 'vitest';

import { canAccessObject, ObjectPermission } from '../objectAcl';

function fakeFile(metadata: Record<string, unknown> | undefined): File {
  return {
    getMetadata: async () => [{ metadata }],
  } as unknown as File;
}

describe('private object serving ACL', () => {
  it('denies read access when the object has no ACL policy (unfinalized upload)', async () => {
    const file = fakeFile(undefined);
    await expect(
      canAccessObject({
        objectFile: file,
        requestedPermission: ObjectPermission.READ,
      }),
    ).resolves.toBe(false);
  });

  it('allows anonymous read access when the object was finalized as public', async () => {
    const file = fakeFile({
      'custom:aclPolicy': JSON.stringify({
        owner: 'video-studio',
        visibility: 'public',
      }),
    });
    await expect(
      canAccessObject({
        objectFile: file,
        requestedPermission: ObjectPermission.READ,
      }),
    ).resolves.toBe(true);
  });

  it('denies anonymous write access even on public objects', async () => {
    const file = fakeFile({
      'custom:aclPolicy': JSON.stringify({
        owner: 'video-studio',
        visibility: 'public',
      }),
    });
    await expect(
      canAccessObject({
        objectFile: file,
        requestedPermission: ObjectPermission.WRITE,
      }),
    ).resolves.toBe(false);
  });
});
