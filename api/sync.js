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
    const state = await service.syncNow();
    return res.status(200).json(state);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}
