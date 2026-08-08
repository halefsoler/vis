import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ObjectStorageService } from '../objectStorage';

describe('ObjectStorageService.getObjectEntityUpload', () => {
  beforeEach(() => {
    process.env.PRIVATE_OBJECT_DIR = '/test-bucket/.private';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubSignedUrl(signedUrl: string) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ signed_url: signedUrl }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
  }

  it('derives objectPath from the generated id, not the signed URL host (storage.googleapis.com)', async () => {
    stubSignedUrl(
      'https://storage.googleapis.com/test-bucket/.private/uploads/some-id?sig=abc',
    );
    const svc = new ObjectStorageService();
    const { uploadURL, objectPath } = await svc.getObjectEntityUpload();
    expect(uploadURL).toContain('storage.googleapis.com');
    expect(objectPath).toMatch(/^\/objects\/uploads\/[0-9a-f-]{36}$/);
  });

  it('returns a canonical /objects/uploads/<uuid> path even for non-googleapis signed URL hosts', async () => {
    stubSignedUrl(
      'https://signed.other-storage-host.example.com/test-bucket/.private/uploads/some-id?sig=abc',
    );
    const svc = new ObjectStorageService();
    const { objectPath } = await svc.getObjectEntityUpload();
    expect(objectPath).toMatch(/^\/objects\/uploads\/[0-9a-f-]{36}$/);
    expect(objectPath).not.toContain('http');
    expect(objectPath).not.toContain('example.com');
  });
});
