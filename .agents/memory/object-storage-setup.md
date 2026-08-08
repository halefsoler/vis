---
name: Object storage signed-URL lesson
description: Why upload objectPath must never be parsed from the presigned URL
---
- Never derive the stored objectPath by parsing the presigned upload URL: the signing service is not guaranteed to return a `storage.googleapis.com` host, and the template's normalize helper passes unknown hosts through, silently persisting a full signed URL that can never be served back.
- **How to apply:** generate the object id server-side and return the canonical `/objects/uploads/<uuid>` alongside the signed URL in one response; clients persist `/api/storage` + that path.
- Never serve `PRIVATE_OBJECT_DIR` objects unconditionally: require an explicit finalize step that sets a public ACL policy, and have the GET route enforce `canAccessObject` — unfinalized objects must be denied.
