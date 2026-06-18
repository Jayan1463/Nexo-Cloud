import admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";

const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "nexo-cloud-server";
const FIREBASE_DATABASE_ID = process.env.FIREBASE_DATABASE_ID || "(default)";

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

async function deleteExpired(collectionId: string) {
  const db = getDb();
  const now = admin.firestore.Timestamp.now();
  const snapshot = await db.collectionGroup(collectionId).where("expiresAt", "<=", now).limit(400).get();
  if (snapshot.empty) return 0;
  const batch = db.batch();
  snapshot.docs.forEach(docSnap => batch.delete(docSnap.ref));
  await batch.commit();
  return snapshot.size;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON && !process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    return res.status(503).json({ error: "Firebase Admin credentials missing. Set FIREBASE_SERVICE_ACCOUNT_JSON in Vercel env." });
  }
  const expected = process.env.RETENTION_SECRET;
  if (!expected || req.headers.authorization !== `Bearer ${expected}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const deletedMetrics = await deleteExpired("metrics");
  const deletedLogs = await deleteExpired("logs");
  return res.status(200).json({ success: true, deletedMetrics, deletedLogs });
}
