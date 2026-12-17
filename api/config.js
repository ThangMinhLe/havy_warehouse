import { SyncService } from "../lib/syncService.js";

const service = new SyncService();
let initPromise = null;

async function ensureInitialized() {
  if (!initPromise) {
    initPromise = service.init(false).catch((error) => {
      initPromise = null;
      throw error;
    });
  }
  await initPromise;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    await ensureInitialized();
    const body = typeof req.body === "object" && req.body
      ? req.body
      : JSON.parse(await readBody(req));
    service.setConfig(body);
    if (body.spreadsheetUrlOrId) {
      await service.syncNow();
    }
    return res.status(200).json(service.getPublicState());
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
}

async function readBody(req) {
  if (typeof req.text === "function") {
    return req.text();
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8").trim();
}
