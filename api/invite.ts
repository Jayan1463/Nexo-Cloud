import admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";
import crypto from "crypto";

const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "nexo-cloud-server";
const FIREBASE_DATABASE_ID = process.env.FIREBASE_DATABASE_ID || "(default)";

function parseServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed.private_key === "string") parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
    return parsed;
  } catch {
    return null;
  }
}

if (!admin.apps.length) {
  const serviceAccount = parseServiceAccount();
  if (serviceAccount) {
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount), projectId: FIREBASE_PROJECT_ID });
  } else {
    admin.initializeApp({ projectId: FIREBASE_PROJECT_ID });
  }
}

function getDb() {
  return FIREBASE_DATABASE_ID && FIREBASE_DATABASE_ID !== "(default)"
    ? getFirestore(admin.app(), FIREBASE_DATABASE_ID)
    : getFirestore(admin.app());
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON && !process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    return res.status(503).json({
      error: "Firebase Admin credentials missing. Set FIREBASE_SERVICE_ACCOUNT_JSON in Vercel env.",
    });
  }

  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) return res.status(401).json({ error: "Unauthorized" });

  const { email, orgId, role } = req.body || {};
  if (!email || !orgId) return res.status(400).json({ error: "email and orgId are required" });

  const normalizedEmail = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) return res.status(400).json({ error: "Invalid email format" });
  const normalizedRole = role === "admin" || role === "developer" || role === "viewer" ? role : "viewer";

  try {
    const decoded = await admin.auth().verifyIdToken(authHeader.slice("Bearer ".length).trim());
    const invitedBy = decoded.uid;
    const db = getDb();
    const orgRef = db.collection("organizations").doc(String(orgId));
    const orgSnap = await orgRef.get();
    if (!orgSnap.exists) return res.status(404).json({ error: "Organization not found" });
    const orgData = orgSnap.data() as any;

    const inviterMemberSnap = await db.collection(`organizations/${orgId}/members`).doc(String(invitedBy)).get();
    const inviterRole = String(inviterMemberSnap.data()?.role || "");
    const canInvite = String(orgData.ownerId || "") === String(invitedBy) || inviterRole === "admin";
    if (!canInvite) return res.status(403).json({ error: "Only owner/admin can send invites" });

    const token = crypto.randomBytes(24).toString("hex");
    const appUrl = String(process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
    const inviteRef = orgRef.collection("invites").doc();
    const inviteLink = `${appUrl}/accept-invite?orgId=${encodeURIComponent(orgId)}&inviteId=${encodeURIComponent(inviteRef.id)}&token=${encodeURIComponent(token)}`;

    await inviteRef.set({
      id: inviteRef.id,
      email: normalizedEmail,
      orgId,
      role: normalizedRole,
      invitedBy,
      status: "pending",
      inviteToken: token,
      inviteLink,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    const resendApiKey = process.env.RESEND_API_KEY;
    if (!resendApiKey) return res.status(503).json({ error: "RESEND_API_KEY is not configured" });
    const fromEmail = process.env.INVITE_FROM_EMAIL || "Nexo Cloud <onboarding@resend.dev>";
    const orgName = String(orgData?.name || "your organization");
    const subject = `You're invited to join ${orgName} on Nexo Cloud`;
    const text = `You were invited to join ${orgName} as ${normalizedRole}.\n\nAccept invite: ${inviteLink}`;
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: fromEmail, to: [normalizedEmail], subject, text }),
    });
    if (!resp.ok) {
      const details = await resp.text();
      return res.status(502).json({ error: `Invite created but email send failed: ${details}` });
    }

    return res.status(200).json({ success: true, inviteId: inviteRef.id });
  } catch (error) {
    console.error("Invite error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
}
