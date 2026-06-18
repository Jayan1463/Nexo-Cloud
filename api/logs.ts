import admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";
import crypto from "crypto";
import { gunzipSync } from "zlib";

const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "nexo-cloud-server";
const FIREBASE_DATABASE_ID = process.env.FIREBASE_DATABASE_ID || "(default)";

export const config = { api: { bodyParser: false } };

function parseServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  if (typeof parsed.private_key === "string") parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
  return parsed;
}

if (!admin.apps.length) {
  const serviceAccount = parseServiceAccount();
  admin.initializeApp(serviceAccount
    ? { credential: admin.credential.cert(serviceAccount), projectId: FIREBASE_PROJECT_ID }
    : { projectId: FIREBASE_PROJECT_ID });
}

function getDb() {
  return FIREBASE_DATABASE_ID && FIREBASE_DATABASE_ID !== "(default)"
    ? getFirestore(admin.app(), FIREBASE_DATABASE_ID)
    : getFirestore(admin.app());
}

async function readBody(req: any) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const raw = Buffer.concat(chunks);
  const body = req.headers["content-encoding"] === "gzip" ? gunzipSync(raw).toString("utf8") : raw.toString("utf8");
  return JSON.parse(body || "{}");
}

function fingerprint(service: string, level: string, message: string) {
  const normalized = message.toLowerCase().replace(/[0-9a-f]{8,}/g, "{id}").replace(/\d+/g, "{number}").slice(0, 500);
  return crypto.createHash("sha256").update(`${service}:${level}:${normalized}`).digest("hex");
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON && !process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    return res.status(503).json({ error: "Firebase Admin credentials missing. Set FIREBASE_SERVICE_ACCOUNT_JSON in Vercel env." });
  }

  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) return res.status(401).json({ error: "Unauthorized: Missing API key" });

  try {
    const body = await readBody(req);
    const level = ["info", "warn", "error", "critical"].includes(String(body.level).toLowerCase())
      ? String(body.level).toLowerCase()
      : "info";
    const message = String(body.message || "").trim();
    const service = String(body.service || "system").trim();
    if (!message) return res.status(400).json({ error: "message is required" });

    const db = getDb();
    const serverSnap = await db.collection("servers").where("apiKey", "==", authHeader.slice("Bearer ".length).trim()).limit(1).get();
    if (serverSnap.empty) return res.status(401).json({ error: "Unauthorized: Invalid API key" });

    const serverDoc = serverSnap.docs[0];
    const server = serverDoc.data();
    const projectId = String(server.projectId || "");
    const timestamp = typeof body.timestamp === "string" ? body.timestamp : new Date().toISOString();
    const fp = fingerprint(service, level, message);
    const logRef = db.collection("projects").doc(projectId).collection("logs").doc();
    await logRef.set({
      id: logRef.id,
      projectId,
      serverId: serverDoc.id,
      level,
      message,
      service,
      fingerprint: fp,
      attributes: typeof body.attributes === "object" && body.attributes ? body.attributes : {},
      timestamp,
      expiresAt: admin.firestore.Timestamp.fromDate(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)),
    });

    const groupRef = db.collection("projects").doc(projectId).collection("logGroups").doc(fp);
    await db.runTransaction(async (tx) => {
      const groupSnap = await tx.get(groupRef);
      const existing = groupSnap.exists ? groupSnap.data() || {} : {};
      const servers = new Set<string>(Array.isArray(existing.affectedServers) ? existing.affectedServers : []);
      servers.add(serverDoc.id);
      tx.set(groupRef, {
        id: fp,
        projectId,
        fingerprint: fp,
        level,
        service,
        message,
        occurrenceCount: Number(existing.occurrenceCount || 0) + 1,
        affectedServers: Array.from(servers),
        firstSeen: existing.firstSeen || timestamp,
        lastSeen: timestamp,
      }, { merge: true });
    });

    if (level === "error" || level === "critical") {
      const alertRef = db.collection("projects").doc(projectId).collection("alerts").doc();
      await alertRef.set({
        id: alertRef.id,
        projectId,
        serverId: serverDoc.id,
        severity: level === "critical" ? "critical" : "warning",
        status: "active",
        message: `${level.toUpperCase()} log from ${server.name || serverDoc.id}: ${message.slice(0, 180)}`,
        timestamp,
      });
    }

    return res.status(200).json({ success: true, logId: logRef.id, fingerprint: fp });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to ingest log";
    return res.status(400).json({ error: message });
  }
}
