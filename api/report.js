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
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    await ensureInitialized();
    const lastAttempt = service.state.lastAttemptAt;
    const stale = !lastAttempt || Date.now() - new Date(lastAttempt).getTime() >= 15000;
    if (stale) {
      await service.syncNow();
    }
    return res.status(200).json(service.getPublicState());
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}
