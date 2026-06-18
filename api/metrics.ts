import admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";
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

function numberInRange(value: unknown, min: number, max = Number.POSITIVE_INFINITY) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

function normalizeMetric(body: any) {
  const cpuPercent = numberInRange(body.cpuPercent ?? body.cpu, 0, 100);
  const memoryPercent = numberInRange(body.memoryPercent ?? body.memory, 0, 100);
  const diskPercent = numberInRange(body.diskPercent ?? body.disk, 0, 100) ?? 0;
  const network = numberInRange(body.network, 0) ?? 0;
  const metric = {
    cpuPercent,
    memoryPercent,
    diskPercent,
    diskRead: numberInRange(body.diskRead, 0) ?? 0,
    diskWrite: numberInRange(body.diskWrite, 0) ?? 0,
    diskLatency: numberInRange(body.diskLatency, 0) ?? 0,
    diskIops: numberInRange(body.diskIops, 0) ?? 0,
    networkIn: numberInRange(body.networkIn, 0) ?? network,
    networkOut: numberInRange(body.networkOut, 0) ?? 0,
    activeConnections: numberInRange(body.activeConnections, 0) ?? 0,
    processCount: numberInRange(body.processCount, 0) ?? 0,
    uptime: numberInRange(body.uptime, 0) ?? 0,
    loadAverage: Array.isArray(body.loadAverage) ? body.loadAverage.map(Number).filter(Number.isFinite).slice(0, 3) : [],
    openPorts: Array.isArray(body.openPorts) ? body.openPorts.map(Number).filter(Number.isFinite).slice(0, 200) : [],
    runningServices: Array.isArray(body.runningServices) ? body.runningServices.map(String).slice(0, 200) : [],
  };

  if (metric.cpuPercent === null || metric.memoryPercent === null) {
    throw new Error("cpuPercent and memoryPercent must be numbers between 0 and 100");
  }
  return metric as Omit<typeof metric, "cpuPercent" | "memoryPercent"> & { cpuPercent: number; memoryPercent: number };
}

function compare(actual: number, operator: string, expected: number) {
  if (operator === "lt") return actual < expected;
  if (operator === "eq") return actual === expected;
  return actual > expected;
}

async function evaluateRules(db: FirebaseFirestore.Firestore, projectId: string, serverId: string, serverName: string, metric: any) {
  const rulesSnap = await db.collection("projects").doc(projectId).collection("alertRules").where("enabled", "==", true).get();
  const checks: Record<string, number> = {
    cpu: metric.cpuPercent,
    memory: metric.memoryPercent,
    disk: metric.diskPercent,
    network: metric.networkIn + metric.networkOut,
  };

  for (const ruleDoc of rulesSnap.docs) {
    const rule = ruleDoc.data();
    const value = checks[String(rule.metric || "")];
    if (typeof value !== "number") continue;
    const threshold = Number(rule.threshold);
    if (!Number.isFinite(threshold) || !compare(value, String(rule.operator || "gt"), threshold)) continue;

    const alertRef = db.collection("projects").doc(projectId).collection("alerts").doc();
    const message = `${rule.name || "Alert rule"} triggered on ${serverName}: ${rule.metric} is ${value.toFixed(1)}`;
    await alertRef.set({
      id: alertRef.id,
      projectId,
      serverId,
      ruleId: ruleDoc.id,
      severity: rule.severity || "warning",
      status: "active",
      message,
      timestamp: new Date().toISOString(),
    });

    if ((rule.severity || "warning") === "critical") {
      const incidentRef = db.collection("projects").doc(projectId).collection("incidents").doc();
      await incidentRef.set({
        id: incidentRef.id,
        projectId,
        title: message,
        severity: "critical",
        status: "open",
        sourceAlertId: alertRef.id,
        timeline: [{ at: new Date().toISOString(), actor: "alert-engine", message: "Incident created from critical alert." }],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
  }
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
    const metric = normalizeMetric(body);
    const db = getDb();
    const serverSnap = await db.collection("servers").where("apiKey", "==", authHeader.slice("Bearer ".length).trim()).limit(1).get();
    if (serverSnap.empty) return res.status(401).json({ error: "Unauthorized: Invalid API key" });

    const serverDoc = serverSnap.docs[0];
    const server = serverDoc.data();
    const projectId = String(server.projectId || "");
    if (!projectId) return res.status(409).json({ error: "Server is missing projectId" });

    await serverDoc.ref.update({
      lastSeen: admin.firestore.FieldValue.serverTimestamp(),
      status: "online",
      agent: body.agent || null,
    });

    const metricRef = serverDoc.ref.collection("metrics").doc();
    const timestamp = typeof body.timestamp === "string" ? body.timestamp : new Date().toISOString();
    const metricData = {
      id: metricRef.id,
      serverId: serverDoc.id,
      projectId,
      ...metric,
      cpu: metric.cpuPercent,
      memory: metric.memoryPercent,
      network: metric.networkIn + metric.networkOut,
      timestamp,
      retentionClass: "raw",
      expiresAt: admin.firestore.Timestamp.fromDate(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)),
    };

    await metricRef.set(metricData);
    await db.collection("projects").doc(projectId).collection("metricSnapshots").doc(metricRef.id).set(metricData);

    if (metric.cpuPercent > 90 || metric.memoryPercent > 90 || metric.diskPercent > 90) {
      const kind = metric.cpuPercent > 90 ? "CPU" : metric.memoryPercent > 90 ? "Memory" : "Disk";
      const value = kind === "CPU" ? metric.cpuPercent : kind === "Memory" ? metric.memoryPercent : metric.diskPercent;
      const alertRef = db.collection("projects").doc(projectId).collection("alerts").doc();
      await alertRef.set({
        id: alertRef.id,
        projectId,
        serverId: serverDoc.id,
        severity: value > 95 ? "critical" : "warning",
        status: "active",
        message: `High ${kind} detected on ${server.name || serverDoc.id}: ${value.toFixed(1)}%`,
        timestamp,
      });
    }

    await evaluateRules(db, projectId, serverDoc.id, String(server.name || serverDoc.id), metric);
    return res.status(200).json({ success: true, serverId: serverDoc.id, metricId: metricRef.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to ingest metrics";
    return res.status(400).json({ error: message });
  }
}
