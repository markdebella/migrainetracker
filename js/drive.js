/**
 * drive.js — All Google Drive API interactions
 *
 * Uses the GAPI client (already initialized in auth.js).
 * All files live inside a single folder in the user's Drive.
 *
 * File layout inside MigraineTracker/:
 *   manifest.json          — lightweight index of all incidents
 *   settings.json          — user preferences and custom lists
 *   incident-{uuid}.json   — one file per incident
 */

const Drive = (() => {
  const FOLDER_NAME = CONFIG.driveFolderName;
  const MIME_JSON   = 'application/json';
  const MIME_FOLDER = 'application/vnd.google-apps.folder';

  let folderId = localStorage.getItem('mt_folder_id') || null;
  const fileIds = new Map();   // file name → Drive file id (avoids a lookup per save)
  let indexed = false;

  // ── Internal helpers ────────────────────────────────────────────────────────

  async function request(method, path, params = {}, body = null) {
    const req = { method, path, params };
    if (body !== null) {
      req.headers = { 'Content-Type': MIME_JSON };
      req.body    = JSON.stringify(body);
    }
    const response = await gapi.client.request(req);
    return response.result;
  }

  async function multipartUpload(metadata, content, fileId = null) {
    const boundary  = '-------mt_boundary';
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const body =
      delimiter +
      'Content-Type: application/json\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      `Content-Type: ${MIME_JSON}\r\n\r\n` +
      JSON.stringify(content) +
      closeDelimiter;

    const path  = fileId
      ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}`
      : 'https://www.googleapis.com/upload/drive/v3/files';
    const method = fileId ? 'PATCH' : 'POST';

    const response = await gapi.client.request({
      method,
      path,
      params: { uploadType: 'multipart' },
      headers: { 'Content-Type': `multipart/related; boundary="${boundary}"` },
      body,
    });
    return response.result;
  }

  async function downloadFile(id) {
    const response = await gapi.client.request({
      method: 'GET',
      path: `https://www.googleapis.com/drive/v3/files/${id}`,
      params: { alt: 'media' },
    });
    // response.result may already be parsed if JSON; otherwise parse it
    if (typeof response.result === 'object') return response.result;
    return JSON.parse(response.body);
  }

  /** List every file in the folder once and cache name → id. */
  async function indexFolder() {
    if (indexed || !folderId) return;
    let pageToken;
    do {
      const result = await request('GET', 'https://www.googleapis.com/drive/v3/files', {
        q: `'${folderId}' in parents and trashed=false`,
        fields: 'nextPageToken, files(id,name)',
        pageSize: 1000,
        pageToken,
      });
      for (const f of result.files ?? []) if (!fileIds.has(f.name)) fileIds.set(f.name, f.id);
      pageToken = result.nextPageToken;
    } while (pageToken);
    indexed = true;
  }

  /** Resolve a file id inside our folder, using the cache when possible. */
  async function idFor(name) {
    if (fileIds.has(name)) return fileIds.get(name);
    await indexFolder();
    if (fileIds.has(name)) return fileIds.get(name);
    const f = await findFile(name, folderId);   // fallback for files created elsewhere since indexing
    if (f) fileIds.set(name, f.id);
    return f?.id ?? null;
  }

  /** Create or update a JSON file in the folder. */
  async function writeJSON(name, content) {
    const id = await idFor(name);
    if (id) {
      try {
        await multipartUpload({ name }, content, id);
        return;
      } catch (e) {
        if (e?.status !== 404) throw e;
        fileIds.delete(name);    // stale id (file deleted in Drive) — recreate below
      }
    }
    const created = await multipartUpload({ name, parents: [folderId] }, content);
    if (created?.id) fileIds.set(name, created.id);
  }

  async function readJSON(name) {
    const id = await idFor(name);
    if (!id) return null;
    return await downloadFile(id);
  }

  async function findFile(name, parentId = null) {
    const q = parentId
      ? `name='${name}' and '${parentId}' in parents and trashed=false`
      : `name='${name}' and trashed=false`;
    const result = await request('GET', 'https://www.googleapis.com/drive/v3/files', {
      q,
      spaces: 'drive',
      fields: 'files(id,name)',
      pageSize: 1,
    });
    return result.files?.[0] ?? null;
  }

  // ── Public API ───────────────────────────────────────────────────────────────

  return {
    // ── Folder bootstrap ──────────────────────────────────────────────────────

    /** Ensure the MigraineTracker folder exists; cache its ID. */
    async bootstrapFolder() {
      if (folderId) return folderId;

      const found = await request('GET', 'https://www.googleapis.com/drive/v3/files', {
        q: `name='${FOLDER_NAME}' and mimeType='${MIME_FOLDER}' and trashed=false`,
        spaces: 'drive', fields: 'files(id,name)', pageSize: 1,
      });
      const existing = found.files?.[0] ?? null;
      if (existing) {
        folderId = existing.id;
      } else {
        const result = await request('POST', 'https://www.googleapis.com/drive/v3/files', {}, {
          name: FOLDER_NAME,
          mimeType: MIME_FOLDER,
        });
        folderId = result.id;
      }
      localStorage.setItem('mt_folder_id', folderId);
      return folderId;
    },

    getFolderId() { return folderId; },

    /** Id of any file in our folder by exact name (e.g. the Claude inbox sheet). */
    async fileIdByName(name) { return await idFor(name); },

    rememberFile(name, id) { fileIds.set(name, id); },

    /** Move a file this app created (e.g. a new Google Sheet) into our folder. */
    async moveIntoFolder(id) {
      const f = await request('GET', `https://www.googleapis.com/drive/v3/files/${id}`, { fields: 'parents' });
      await request('PATCH', `https://www.googleapis.com/drive/v3/files/${id}`, {
        addParents: folderId, removeParents: (f.parents ?? []).join(','), fields: 'id',
      }, {});
    },

    /** Forget cached ids (e.g. on sign-out). */
    reset() { folderId = null; fileIds.clear(); indexed = false; },

    // ── Manifest ──────────────────────────────────────────────────────────────

    async loadManifest() { return await readJSON('manifest.json'); },

    async saveManifest(manifest) {
      manifest.updatedAt = Utils.nowISO();
      await writeJSON('manifest.json', manifest);
    },

    // ── Settings ──────────────────────────────────────────────────────────────

    async loadSettings() { return await readJSON('settings.json'); },

    async saveSettings(settings) { await writeJSON('settings.json', settings); },

    // ── Incidents ─────────────────────────────────────────────────────────────

    /** Load one incident, upgraded to the current pain-zone schema. */
    async loadIncident(id) {
      const inc = await readJSON(`incident-${id}.json`);
      if (!inc) throw new Error(`Incident ${id} not found`);
      return Zones.migrateIncident(inc);
    },

    async saveIncident(incident) {
      incident.updatedAt = Utils.nowISO();
      await writeJSON(`incident-${incident.id}.json`, incident);
    },

    async deleteIncident(id) {
      const name = `incident-${id}.json`;
      const fid = await idFor(name);
      if (fid) {
        await request('DELETE', `https://www.googleapis.com/drive/v3/files/${fid}`);
        fileIds.delete(name);
      }
    },

    /** Load all full incidents (analytics). Runs a few downloads in parallel. */
    async loadAllIncidents(manifest, onProgress) {
      await indexFolder();
      const entries = manifest.incidents;
      const results = new Array(entries.length);
      let next = 0, done = 0;
      const worker = async () => {
        while (next < entries.length) {
          const i = next++;
          try { results[i] = await this.loadIncident(entries[i].id); }
          catch (e) { console.warn(`Could not load incident ${entries[i].id}:`, e); }
          onProgress?.(++done, entries.length);
        }
      };
      await Promise.all(Array.from({ length: 4 }, worker));
      return results.filter(Boolean);
    },

    // ── Batch write (seeder) ──────────────────────────────────────────────────

    /** Write an array of incidents to Drive with a delay between writes. */
    async batchWriteIncidents(incidents, onProgress) {
      for (let i = 0; i < incidents.length; i++) {
        await this.saveIncident(incidents[i]);
        if (onProgress) onProgress(i + 1, incidents.length);
        await new Promise(r => setTimeout(r, 100));
      }
    },
  };
})();
