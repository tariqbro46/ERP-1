import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import PDFDocument from "pdfkit";
import admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";
import fs from "fs";
import { execFileSync } from "child_process";

const firebaseConfig = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "firebase-applet-config.json"), "utf8"));

// Initialize Firebase Admin (guarded to prevent duplicate app errors)
if (!admin.apps.length) {
  try {
    admin.initializeApp({
      credential: admin.credential.applicationDefault(),
      projectId: firebaseConfig.projectId,
    });
  } catch (error) {
    console.error("Firebase Admin initialization error:", error);
    if (!admin.apps.length) {
      admin.initializeApp({
        projectId: firebaseConfig.projectId,
      });
    }
  }
}

// Helper to access custom Firestore database instance
const getFirestoreInstance = () => {
  const app = admin.apps[0] || admin.app();
  const dbId = firebaseConfig.firestoreDatabaseId;
  return dbId && dbId !== "(default)" ? getFirestore(app, dbId) : getFirestore(app);
};

const isAdminPermissionDenied = (error: any): boolean => {
  const code = error?.code;
  const msg = String(error?.message || "");
  return (
    code === 7 ||
    code === "permission-denied" ||
    code === "auth/insufficient-permission" ||
    /PERMISSION_DENIED|Missing or insufficient permissions|Insufficient permission/i.test(msg)
  );
};

async function startServer() {
  const app = express();
  const PORT = 3000;

  if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
    console.warn("Notice: JWT_SECRET is not set; legacy JWT authentication remains disabled.");
  }
  if (!process.env.FOUNDER_EMAIL || !process.env.FOUNDER_EMAIL.trim()) {
    console.warn("Warning: FOUNDER_EMAIL env var is not set; falling back to default founder identity.");
  }

  app.use(express.json({ limit: "2mb" }));

  // Firebase Admin Auth Middleware
  const authenticateFirebase = async (req: any, res: any, next: any) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ error: "Unauthorized" });

    try {
      const decodedToken = await admin.auth().verifyIdToken(token);
      req.user = decodedToken;
      next();
    } catch (error) {
      res.status(403).json({ error: "Invalid Firebase Token" });
    }
  };

  interface VerifiedActor {
    uid: string;
    email: string;
    emailVerified: boolean;
    role: string;
    companyId: string;
    status: string;
    isFounder: boolean;
    isCompanyAdmin: boolean;
  }

  class HttpError extends Error {
    statusCode: number;
    constructor(statusCode: number, message: string) {
      super(message);
      this.statusCode = statusCode;
    }
  }

  const resolveVerifiedActor = async (req: any): Promise<VerifiedActor> => {
    const uid = typeof req.user?.uid === "string" ? req.user.uid : "";
    if (!uid) {
      throw new HttpError(401, "Unauthorized");
    }

    const tokenEmail = typeof req.user?.email === "string" ? req.user.email.trim().toLowerCase() : "";
    const emailVerified = req.user?.email_verified === true;
    const configuredFounderEmail = (process.env.FOUNDER_EMAIL || "sapientman46@gmail.com").trim().toLowerCase();
    const hasFounderClaim = emailVerified && String(req.user?.role || "").trim().toLowerCase() === "founder";
    const matchesConfiguredFounder = emailVerified && Boolean(configuredFounderEmail) && tokenEmail === configuredFounderEmail;

    let userData: Record<string, any> | null = null;
    let firestoreError = false;
    let iamPermissionDenied = false;

    try {
      const userSnap = await getFirestoreInstance().collection("users").doc(uid).get();
      if (userSnap.exists) {
        userData = userSnap.data() || null;
      }
    } catch (err: any) {
      firestoreError = true;
      iamPermissionDenied = isAdminPermissionDenied(err);
      if (iamPermissionDenied) {
        console.warn("Admin SDK Firestore IAM permission denied or still propagating while looking up caller profile.");
      } else {
        console.error("Failed to lookup caller user profile in Firestore:", err);
      }
    }

    if (userData && String(userData.status || "active").toLowerCase() === "disabled") {
      throw new HttpError(403, "Forbidden: account is disabled");
    }

    if (firestoreError && !hasFounderClaim && !matchesConfiguredFounder) {
      throw new HttpError(
        iamPermissionDenied ? 503 : 403,
        iamPermissionDenied
          ? "Server Firestore IAM permission is missing or still propagating. Please retry in a minute."
          : "Forbidden: unable to verify user role"
      );
    }

    const role = userData ? String(userData.role || "") : "";
    const companyId = userData ? String(userData.companyId || userData.company_id || "").trim() : "";
    const status = userData ? String(userData.status || "active").toLowerCase() : "active";

    const isFounder = hasFounderClaim || (emailVerified && role.toLowerCase() === "founder") || matchesConfiguredFounder;
    const isCompanyAdmin = !isFounder && emailVerified && status !== "disabled" && role.toLowerCase() === "admin" && Boolean(companyId);

    return {
      uid,
      email: tokenEmail,
      emailVerified,
      role: isFounder ? "Founder" : role,
      companyId,
      status,
      isFounder,
      isCompanyAdmin,
    };
  };

  const requireFounder = async (req: any, res: any, next: any) => {
    try {
      const actor = await resolveVerifiedActor(req);
      if (!actor.isFounder) {
        return res.status(403).json({ error: "Forbidden: Founder role required" });
      }
      req.actor = actor;
      next();
    } catch (err: any) {
      const status = err instanceof HttpError ? err.statusCode : 403;
      return res.status(status).json({ error: err.message || "Forbidden" });
    }
  };

  const requireFounderOrCompanyAdmin = async (req: any, res: any, next: any) => {
    try {
      const actor = await resolveVerifiedActor(req);
      if (!actor.isFounder && !actor.isCompanyAdmin) {
        return res.status(403).json({ error: "Forbidden: Founder or Company Admin role required" });
      }
      req.actor = actor;
      next();
    } catch (err: any) {
      const status = err instanceof HttpError ? err.statusCode : 403;
      return res.status(status).json({ error: err.message || "Forbidden" });
    }
  };

  const ALLOWED_USER_ROLES_MAP = new Map<string, string>([
    ["founder", "Founder"],
    ["admin", "Admin"],
    ["marketing manager", "Marketing Manager"],
    ["marketing", "Marketing"],
    ["manager", "Manager"],
    ["accountant", "Accountant"],
    ["sales", "Sales"],
    ["staff", "Staff"],
    ["viewer", "Viewer"],
    ["user", "Staff"],
  ]);

  const normalizeUserRole = (rawRole: unknown): string | null => {
    if (typeof rawRole !== "string") return null;
    const key = rawRole.trim().toLowerCase();
    return ALLOWED_USER_ROLES_MAP.get(key) || null;
  };

  const isValidDocId = (value: unknown): value is string =>
    typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value.trim());

  // API: Firebase User Management - Add User
  app.post("/api/admin/users", authenticateFirebase, requireFounderOrCompanyAdmin, async (req: any, res) => {
    const actor: VerifiedActor = req.actor;
    const { email, password, displayName, role, companyId } = req.body || {};

    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const cleanDisplayName = typeof displayName === "string" ? displayName.trim() : "";
    const requestedRole = normalizeUserRole(
      typeof role === "string" && role.trim() ? role : "Staff"
    );
    const requestedCompanyId = typeof companyId === "string" ? companyId.trim() : "";

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: "Valid email is required" });
    }
    if (typeof password !== "string" || password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: "Password must be between 6 and 128 characters" });
    }
    if (!cleanDisplayName || cleanDisplayName.length > 120) {
      return res.status(400).json({ error: "Valid displayName is required" });
    }
    if (!requestedRole) {
      return res.status(400).json({ error: "Invalid user role" });
    }
    if (requestedRole.toLowerCase() === "founder" && !actor.isFounder) {
      return res.status(403).json({ error: "Forbidden: Only a Founder can assign the Founder role" });
    }
    const configuredFounderEmail = (process.env.FOUNDER_EMAIL || "sapientman46@gmail.com").trim().toLowerCase();
    if (cleanEmail === configuredFounderEmail && !actor.isFounder) {
      return res.status(403).json({ error: "Forbidden: Cannot create an account with the Founder email" });
    }
    if (requestedRole.toLowerCase() === "admin" && !actor.isFounder) {
      return res.status(403).json({ error: "Forbidden: Only a Founder can create peer Company Admin accounts" });
    }

    const effectiveCompanyId = actor.isFounder ? requestedCompanyId : actor.companyId;
    if (!actor.isFounder) {
      if (!actor.companyId) {
        return res.status(403).json({ error: "Forbidden: Caller has no company scope" });
      }
      if (requestedCompanyId && requestedCompanyId !== actor.companyId) {
        return res.status(403).json({ error: "Forbidden: Cannot create users for another company" });
      }
    } else if (!effectiveCompanyId && requestedRole.toLowerCase() !== "founder") {
      return res.status(400).json({ error: "companyId is required" });
    }

    try {
      // 1. Create User in Firebase Auth (emailVerified starts false until user verifies)
      const userRecord = await admin.auth().createUser({
        email: cleanEmail,
        password,
        displayName: cleanDisplayName,
        emailVerified: false,
      });

      // 2. Create User Profile in Firestore
      await getFirestoreInstance().collection('users').doc(userRecord.uid).set({
        uid: userRecord.uid,
        email: cleanEmail,
        displayName: cleanDisplayName,
        role: requestedRole,
        companyId: effectiveCompanyId,
        emailVerified: false,
        status: 'active',
        createdBy: actor.uid,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      // 3. Best-effort email verification onboarding link
      const verificationLink = await admin.auth().generateEmailVerificationLink(cleanEmail).catch(() => null);

      res.status(201).json({
        uid: userRecord.uid,
        emailVerificationRequired: true,
        ...(verificationLink ? { verificationLink } : {}),
      });
    } catch (error: any) {
      if (isAdminPermissionDenied(error)) {
        return res.status(403).json({
          error: "Server Admin SDK lacks IAM permission for Auth/Firestore (still propagating or not granted yet). Please retry in a minute.",
        });
      }
      console.error("Error creating user:", error);
      res.status(500).json({ error: "Failed to create user" });
    }
  });

  // API: Firebase User Management - Delete User
  app.delete("/api/admin/users/:uid", authenticateFirebase, requireFounderOrCompanyAdmin, async (req: any, res) => {
    const actor: VerifiedActor = req.actor;
    const uid = typeof req.params?.uid === "string" ? req.params.uid.trim() : "";

    if (!isValidDocId(uid)) {
      return res.status(400).json({ error: "Invalid user ID" });
    }
    if (uid === actor.uid) {
      return res.status(403).json({ error: "Forbidden: Cannot delete your own account" });
    }

    try {
      const targetRef = getFirestoreInstance().collection('users').doc(uid);
      const targetSnap = await targetRef.get();
      const targetData = targetSnap.exists ? (targetSnap.data() || {}) : null;

      if (!targetData) {
        if (!actor.isFounder) {
          return res.status(403).json({ error: "Forbidden: Target user outside company scope" });
        }
        const authUser = await admin.auth().getUser(uid).catch(() => null);
        if (String(authUser?.customClaims?.role || "").trim().toLowerCase() === "founder") {
          return res.status(403).json({ error: "Forbidden: Founder accounts cannot be deleted here" });
        }
      } else {
        const targetRole = String(targetData.role || "").trim().toLowerCase();
        if (targetRole === "founder") {
          return res.status(403).json({ error: "Forbidden: Founder accounts cannot be deleted here" });
        }
        const targetCompanyId = String(targetData.companyId || targetData.company_id || "").trim();
        if (!actor.isFounder) {
          if (!targetCompanyId || targetCompanyId !== actor.companyId) {
            return res.status(403).json({ error: "Forbidden: Cannot delete users from another company" });
          }
          if (targetRole === "admin") {
            return res.status(403).json({ error: "Forbidden: Only a Founder can delete peer Admin accounts" });
          }
          const compSnap = await getFirestoreInstance().collection('companies').doc(targetCompanyId).get();
          const compOwnerId = compSnap.exists ? String(compSnap.data()?.ownerId || "").trim() : "";
          if (compOwnerId && compOwnerId === uid) {
            return res.status(403).json({ error: "Forbidden: Cannot delete the company owner account" });
          }
        }
      }

      // 1. Delete from Firebase Auth
      await admin.auth().deleteUser(uid);

      // 2. Delete from Firestore
      await targetRef.delete();

      res.json({ message: "User deleted successfully" });
    } catch (error: any) {
      if (isAdminPermissionDenied(error)) {
        return res.status(403).json({
          error: "Server Admin SDK lacks IAM permission for Auth/Firestore (still propagating or not granted yet). Please retry in a minute.",
        });
      }
      console.error("Error deleting user:", error);
      res.status(500).json({ error: "Failed to delete user" });
    }
  });

  // API: Firebase User Management - Reset Password
  app.post("/api/admin/users/:uid/reset-password", authenticateFirebase, requireFounderOrCompanyAdmin, async (req: any, res) => {
    const actor: VerifiedActor = req.actor;
    const uid = typeof req.params?.uid === "string" ? req.params.uid.trim() : "";
    const { newPassword } = req.body || {};

    if (!isValidDocId(uid)) {
      return res.status(400).json({ error: "Invalid user ID" });
    }
    if (typeof newPassword !== "string" || newPassword.length < 6 || newPassword.length > 128) {
      return res.status(400).json({ error: "newPassword must be between 6 and 128 characters" });
    }

    try {
      const targetSnap = await getFirestoreInstance().collection('users').doc(uid).get();
      const targetData = targetSnap.exists ? (targetSnap.data() || {}) : null;

      if (!targetData) {
        if (!actor.isFounder) {
          return res.status(403).json({ error: "Forbidden: Target user outside company scope" });
        }
      } else {
        const targetRole = String(targetData.role || "").trim().toLowerCase();
        if (targetRole === "founder" && !actor.isFounder) {
          return res.status(403).json({ error: "Forbidden: Cannot reset Founder account password" });
        }
        const targetCompanyId = String(targetData.companyId || targetData.company_id || "").trim();
        if (!actor.isFounder) {
          if (!targetCompanyId || targetCompanyId !== actor.companyId) {
            return res.status(403).json({ error: "Forbidden: Cannot reset password for another company user" });
          }
          if (targetRole === "admin" && uid !== actor.uid) {
            return res.status(403).json({ error: "Forbidden: Only a Founder can reset a peer Admin password" });
          }
          const compSnap = await getFirestoreInstance().collection('companies').doc(targetCompanyId).get();
          const compOwnerId = compSnap.exists ? String(compSnap.data()?.ownerId || "").trim() : "";
          if (compOwnerId && compOwnerId === uid && uid !== actor.uid) {
            return res.status(403).json({ error: "Forbidden: Cannot reset the company owner password" });
          }
        }
      }

      await admin.auth().updateUser(uid, {
        password: newPassword,
      });
      res.json({ message: "Password reset successfully" });
    } catch (error: any) {
      if (isAdminPermissionDenied(error)) {
        return res.status(403).json({
          error: "Server Admin SDK lacks IAM permission for Auth/Firestore (still propagating or not granted yet). Please retry in a minute.",
        });
      }
      console.error("Error resetting password:", error);
      res.status(500).json({ error: "Failed to reset password" });
    }
  });

  // Legacy insecure SQLite auth/user endpoints permanently disabled
  app.all(["/api/auth/*", "/api/users", "/api/users/*"], (_req, res) => {
    res.status(410).json({ error: "Legacy SQLite authentication endpoints are disabled. Use Firebase Authentication." });
  });

  // ===============================================================
  // API: Limit Upgrade Request Invite & Negotiation (Founder-Only, Admin Transaction)
  // ===============================================================
  const LIMIT_DIMENSION_LABELS: Record<string, string> = {
    ledgers: "Ledgers",
    vouchers: "Vouchers",
    items: "Items",
    users: "Users",
    godowns: "Godowns",
    employees: "Employees",
    storageMb: "Storage (MB)",
    quotaLimit: "Daily Ops Quota",
  };
  const ALLOWED_LIMIT_DIMENSIONS = new Set(Object.keys(LIMIT_DIMENSION_LABELS));

  const formatLimitForMessage = (val: number): string =>
    val === -1 ? "Unlimited" : Number(val).toLocaleString("en-US");

  const isValidLimitNumber = (val: unknown): val is number => {
    if (typeof val !== "number" || !Number.isFinite(val)) return false;
    if (!Number.isInteger(val)) return false;
    return val === -1 || (val >= 0 && val <= 100_000_000);
  };

  const mapAdminFirestoreError = (error: any, fallbackMessage: string) => {
    if (isAdminPermissionDenied(error)) {
      return {
        status: 403,
        error: "Server Admin SDK lacks Firestore IAM permission (PERMISSION_DENIED) or IAM changes are still propagating. Please wait a minute and retry; client-side bypass is disabled.",
      };
    }
    if (error instanceof HttpError) {
      return { status: error.statusCode, error: error.message };
    }
    return { status: 500, error: fallbackMessage };
  };

  app.post("/api/founder/limit-requests/invite", authenticateFirebase, requireFounder, async (req: any, res) => {
    const actor: VerifiedActor = req.actor;
    const companyId = typeof req.body?.companyId === "string" ? req.body.companyId.trim() : "";
    if (!isValidDocId(companyId)) {
      return res.status(400).json({ error: "Invalid companyId" });
    }

    const rawMessage = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (rawMessage.length > 1000) {
      return res.status(400).json({ error: "Invitation message must be 1000 characters or fewer" });
    }

    const rawDimensions: unknown[] = Array.isArray(req.body?.suggestedDimensions)
      ? req.body.suggestedDimensions
      : ["ledgers"];
    const suggestedDimensions = Array.from(
      new Set(
        rawDimensions
          .map((d) => (typeof d === "string" ? d.trim() : ""))
          .filter((d) => ALLOWED_LIMIT_DIMENSIONS.has(d))
      )
    ).slice(0, 8);
    if (suggestedDimensions.length === 0) {
      suggestedDimensions.push("ledgers");
    }

    const rawDays = Number(req.body?.expiresInDays);
    const expiresInDays = Number.isFinite(rawDays) ? Math.min(90, Math.max(1, Math.round(rawDays))) : 14;
    const expiresAtIso = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();

    const db = getFirestoreInstance();
    const serverTs = admin.firestore.FieldValue.serverTimestamp();

    try {
      const result = await db.runTransaction(async (tx) => {
        const companyRef = db.collection("companies").doc(companyId);
        const companySnap = await tx.get(companyRef);
        if (!companySnap.exists) {
          throw new HttpError(404, "Company not found");
        }
        const companyData = companySnap.data() || {};
        const companyName = String(companyData.name || companyId);

        const activeQuery = db
          .collection("limit_upgrade_requests")
          .where("companyId", "==", companyId)
          .where("status", "in", ["pending", "invited"])
          .limit(5);
        const activeSnap = await tx.get(activeQuery);
        if (!activeSnap.empty) {
          const existing = activeSnap.docs[0];
          const existingData = existing.data() || {};
          throw new HttpError(
            409,
            `Company already has an active '${existingData.status}' limit request (${existing.id}).`
          );
        }

        const planId = String(companyData.planId || "");
        let planLimits: Record<string, any> = {};
        if (planId) {
          const planSnap = await tx.get(db.collection("subscription_plans").doc(planId));
          if (planSnap.exists) {
            planLimits = planSnap.data()?.limits || {};
          }
        }
        const customLimits = companyData.customLimits || {};

        const resolveCurrent = (key: string): number => {
          if (key === "quotaLimit") {
            const q = companyData.quotaLimit;
            return typeof q === "number" && Number.isFinite(q) ? q : 10000;
          }
          const cVal = customLimits[key];
          if (typeof cVal === "number" && Number.isFinite(cVal)) return cVal;
          const pVal = planLimits[key];
          if (typeof pVal === "number" && Number.isFinite(pVal)) return pVal;
          return -1;
        };

        const items = suggestedDimensions.map((key) => {
          const cur = resolveCurrent(key);
          return {
            key,
            currentLimit: cur,
            requestedLimit: cur === -1 ? -1 : cur,
          };
        });

        const reqRef = db.collection("limit_upgrade_requests").doc();
        const histRef = db.collection("limit_upgrade_history").doc();
        const notifRef = db.collection("notifications").doc();
        const nowIso = new Date().toISOString();
        const inviteMsg =
          rawMessage ||
          "The Founder has enabled a Limit Upgrade Request form for your company. Please submit your required limits.";

        tx.set(reqRef, {
          id: reqRef.id,
          companyId,
          companyName,
          source: "founder_invited",
          status: "invited",
          requestedBy: actor.uid,
          requestedByName: "Founder Invitation",
          requestedByEmail: actor.email,
          reason: "",
          invitedMessage: inviteMsg,
          items,
          expiresAt: expiresAtIso,
          createdAt: serverTs,
          updatedAt: serverTs,
        });

        tx.set(
          companyRef,
          {
            limitRequestAccess: {
              enabled: true,
              invitedBy: actor.uid,
              invitedByEmail: actor.email,
              invitedAt: nowIso,
              message: inviteMsg,
              suggestedDimensions,
              activeRequestId: reqRef.id,
            },
            updatedAt: serverTs,
          },
          { merge: true }
        );

        tx.set(histRef, {
          id: histRef.id,
          companyId,
          companyName,
          requestId: reqRef.id,
          action: "invited",
          changes: [],
          reviewerUid: actor.uid,
          reviewerEmail: actor.email,
          decisionNote: inviteMsg,
          createdAt: serverTs,
        });

        const dimsLabel = suggestedDimensions.map((k) => LIMIT_DIMENSION_LABELS[k] || k).join(", ");
        tx.set(notifRef, {
          id: notifRef.id,
          title: "Limit Upgrade Form Enabled",
          message: `${inviteMsg} (Dimensions: ${dimsLabel})`,
          type: "info",
          targetType: "company",
          targetId: companyId,
          status: "sent",
          sentAt: serverTs,
          createdBy: actor.uid,
          createdAt: serverTs,
          updatedAt: serverTs,
          source: "limit_upgrade",
          readBy: [],
        });

        return {
          requestId: reqRef.id,
          historyId: histRef.id,
          notificationId: notifRef.id,
          companyId,
          expiresAt: expiresAtIso,
        };
      });

      return res.status(201).json(result);
    } catch (error: any) {
      const mapped = mapAdminFirestoreError(error, "Failed to invite company for limit upgrade request");
      if (mapped.status === 500) console.error("limit-requests/invite error:", error);
      return res.status(mapped.status).json({ error: mapped.error });
    }
  });

  app.post("/api/founder/limit-requests/:requestId/decide", authenticateFirebase, requireFounder, async (req: any, res) => {
    const actor: VerifiedActor = req.actor;
    const requestId = typeof req.params?.requestId === "string" ? req.params.requestId.trim() : "";
    if (!isValidDocId(requestId)) {
      return res.status(400).json({ error: "Invalid requestId" });
    }

    const decision = req.body?.decision === "approve" || req.body?.decision === "reject" ? req.body.decision : null;
    if (!decision) {
      return res.status(400).json({ error: "decision must be 'approve' or 'reject'" });
    }

    const decisionNote = typeof req.body?.decisionNote === "string" ? req.body.decisionNote.trim() : "";
    if (decisionNote.length > 1500) {
      return res.status(400).json({ error: "decisionNote must be 1500 characters or fewer" });
    }

    const rawOverrides =
      req.body?.overrides && typeof req.body.overrides === "object" && !Array.isArray(req.body.overrides)
        ? (req.body.overrides as Record<string, unknown>)
        : {};

    const cleanOverrides: Record<string, number> = {};
    if (decision === "approve") {
      for (const [key, rawVal] of Object.entries(rawOverrides)) {
        if (!ALLOWED_LIMIT_DIMENSIONS.has(key)) {
          return res.status(400).json({ error: `Unsupported limit dimension: ${key}` });
        }
        const numVal = Number(rawVal);
        if (!isValidLimitNumber(numVal)) {
          return res.status(400).json({ error: `Invalid limit value for ${key}. Must be an integer >= -1.` });
        }
        cleanOverrides[key] = numVal;
      }
    }

    const db = getFirestoreInstance();
    const serverTs = admin.firestore.FieldValue.serverTimestamp();

    try {
      const result = await db.runTransaction(async (tx) => {
        const reqRef = db.collection("limit_upgrade_requests").doc(requestId);
        const reqSnap = await tx.get(reqRef);
        if (!reqSnap.exists) {
          throw new HttpError(404, "Limit upgrade request not found");
        }

        const reqData = reqSnap.data() || {};
        if (reqData.status !== "pending") {
          throw new HttpError(
            409,
            `Request is already '${reqData.status}' and cannot be decided again.`
          );
        }

        const companyId = String(reqData.companyId || "").trim();
        if (!isValidDocId(companyId)) {
          throw new HttpError(400, "Request references an invalid companyId");
        }

        const companyRef = db.collection("companies").doc(companyId);
        const companySnap = await tx.get(companyRef);
        if (!companySnap.exists) {
          throw new HttpError(404, "Company not found");
        }

        const companyData = companySnap.data() || {};
        const companyName = String(companyData.name || reqData.companyName || companyId);
        const existingCustomLimits: Record<string, any> = { ...(companyData.customLimits || {}) };

        const planId = String(companyData.planId || "");
        let planLimits: Record<string, any> = {};
        if (planId) {
          const planSnap = await tx.get(db.collection("subscription_plans").doc(planId));
          if (planSnap.exists) {
            planLimits = planSnap.data()?.limits || {};
          }
        }

        const getOldValue = (key: string, fallback: number): number => {
          if (key === "quotaLimit") {
            return typeof companyData.quotaLimit === "number" && Number.isFinite(companyData.quotaLimit)
              ? companyData.quotaLimit
              : fallback;
          }
          if (typeof existingCustomLimits[key] === "number" && Number.isFinite(existingCustomLimits[key])) {
            return existingCustomLimits[key];
          }
          if (typeof planLimits[key] === "number" && Number.isFinite(planLimits[key])) {
            return planLimits[key];
          }
          return fallback;
        };

        const rawItems: any[] = Array.isArray(reqData.items) ? reqData.items : [];
        const histRef = db.collection("limit_upgrade_history").doc();
        const notifRef = db.collection("notifications").doc();
        const nowIso = new Date().toISOString();

        if (decision === "reject") {
          const changes = rawItems
            .filter((it) => it && ALLOWED_LIMIT_DIMENSIONS.has(String(it.key)))
            .map((it) => {
              const key = String(it.key);
              const oldValue = getOldValue(key, Number(it.currentLimit ?? -1));
              const requestedValue = Number(it.requestedLimit ?? oldValue);
              return { key, oldValue, requestedValue, newValue: oldValue };
            });

          tx.update(reqRef, {
            status: "rejected",
            founderNote: decisionNote,
            reviewedBy: actor.uid,
            reviewedByEmail: actor.email,
            reviewedAt: serverTs,
            updatedAt: serverTs,
          });

          const rejectTitle = "Limit Upgrade Request Rejected";
          const notePart = decisionNote ? ` Note: ${decisionNote}` : "";
          const rejectMessage = `Your limit upgrade request for ${companyName} was rejected.${notePart}`;

          tx.update(companyRef, {
            "limitRequestAccess.enabled": false,
            "limitRequestAccess.activeRequestId": admin.firestore.FieldValue.delete(),
            "limitRequestAccess.lastDecision": {
              decisionId: histRef.id,
              requestId,
              status: "rejected",
              title: rejectTitle,
              message: rejectMessage,
              decisionNote,
              changes,
              decidedAt: nowIso,
            },
            updatedAt: serverTs,
          });

          tx.set(histRef, {
            id: histRef.id,
            companyId,
            companyName,
            requestId,
            action: "rejected",
            changes,
            reviewerUid: actor.uid,
            reviewerEmail: actor.email,
            decisionNote,
            createdAt: serverTs,
          });

          tx.set(notifRef, {
            id: notifRef.id,
            title: rejectTitle,
            message: rejectMessage,
            type: "warning",
            targetType: "company",
            targetId: companyId,
            status: "sent",
            sentAt: serverTs,
            createdBy: actor.uid,
            createdAt: serverTs,
            updatedAt: serverTs,
            source: "limit_upgrade",
            readBy: [],
          });

          return {
            status: "rejected",
            requestId,
            historyId: histRef.id,
            notificationId: notifRef.id,
            companyId,
            changes,
          };
        }

        // Approve (with optional Founder overrides up or down)
        const updatedItemsMap = new Map<string, any>();
        let hasOverrideDiff = false;
        const changes: Array<{ key: string; oldValue: number; requestedValue: number; newValue: number }> = [];
        const companyPatch: Record<string, any> = { updatedAt: serverTs };
        let customLimitsModified = false;

        for (const it of rawItems) {
          const key = String(it?.key || "");
          if (!ALLOWED_LIMIT_DIMENSIONS.has(key)) continue;
          const oldValue = getOldValue(key, Number(it?.currentLimit ?? -1));
          const requestedValue = Number(it?.requestedLimit);
          if (!isValidLimitNumber(requestedValue)) {
            throw new HttpError(400, `Invalid requestedLimit in request for ${key}`);
          }
          const finalValue = Object.prototype.hasOwnProperty.call(cleanOverrides, key)
            ? cleanOverrides[key]
            : requestedValue;
          if (finalValue !== requestedValue) {
            hasOverrideDiff = true;
          }

          updatedItemsMap.set(key, {
            ...it,
            key,
            currentLimit: oldValue,
            requestedLimit: requestedValue,
            approvedLimit: finalValue,
          });

          changes.push({ key, oldValue, requestedValue, newValue: finalValue });
          if (key === "quotaLimit") {
            companyPatch.quotaLimit = finalValue;
          } else {
            existingCustomLimits[key] = finalValue;
            customLimitsModified = true;
          }
        }

        // Support Founder adding extra override dimensions during negotiation
        for (const [key, finalValue] of Object.entries(cleanOverrides)) {
          if (updatedItemsMap.has(key)) continue;
          const oldValue = getOldValue(key, -1);
          hasOverrideDiff = true;
          updatedItemsMap.set(key, {
            key,
            currentLimit: oldValue,
            requestedLimit: oldValue,
            approvedLimit: finalValue,
          });
          changes.push({ key, oldValue, requestedValue: oldValue, newValue: finalValue });
          if (key === "quotaLimit") {
            companyPatch.quotaLimit = finalValue;
          } else {
            existingCustomLimits[key] = finalValue;
            customLimitsModified = true;
          }
        }

        if (changes.length === 0) {
          throw new HttpError(400, "No valid limit dimensions to apply");
        }

        if (customLimitsModified) {
          companyPatch.customLimits = existingCustomLimits;
        }
        const finalStatus = hasOverrideDiff ? "partially_approved" : "approved";
        const updatedItems = Array.from(updatedItemsMap.values());
        const approveTitle =
          finalStatus === "partially_approved"
            ? "Limits Updated (Negotiated)"
            : "Limit Upgrade Approved";
        const diffSummary = changes
          .map((c) => `${LIMIT_DIMENSION_LABELS[c.key] || c.key}: ${formatLimitForMessage(c.oldValue)} -> ${formatLimitForMessage(c.newValue)}`)
          .join(", ");
        const notePart = decisionNote ? ` Note: ${decisionNote}` : "";
        const approveMessage = `${companyName} limits updated — ${diffSummary}.${notePart}`;

        companyPatch["limitRequestAccess.enabled"] = false;
        companyPatch["limitRequestAccess.lastApprovedAt"] = nowIso;
        companyPatch["limitRequestAccess.activeRequestId"] = admin.firestore.FieldValue.delete();
        companyPatch["limitRequestAccess.lastDecision"] = {
          decisionId: histRef.id,
          requestId,
          status: finalStatus,
          title: approveTitle,
          message: approveMessage,
          decisionNote,
          changes,
          decidedAt: nowIso,
        };

        tx.update(companyRef, companyPatch);

        tx.update(reqRef, {
          status: finalStatus,
          items: updatedItems,
          founderNote: decisionNote,
          reviewedBy: actor.uid,
          reviewedByEmail: actor.email,
          reviewedAt: serverTs,
          updatedAt: serverTs,
        });

        tx.set(histRef, {
          id: histRef.id,
          companyId,
          companyName,
          requestId,
          action: finalStatus,
          changes,
          reviewerUid: actor.uid,
          reviewerEmail: actor.email,
          decisionNote,
          createdAt: serverTs,
        });

        tx.set(notifRef, {
          id: notifRef.id,
          title: approveTitle,
          message: approveMessage,
          type: "success",
          targetType: "company",
          targetId: companyId,
          status: "sent",
          sentAt: serverTs,
          createdBy: actor.uid,
          createdAt: serverTs,
          updatedAt: serverTs,
          source: "limit_upgrade",
          readBy: [],
        });

        return {
          status: finalStatus,
          requestId,
          historyId: histRef.id,
          notificationId: notifRef.id,
          companyId,
          changes,
          items: updatedItems,
        };
      });

      return res.json(result);
    } catch (error: any) {
      const mapped = mapAdminFirestoreError(error, "Failed to process limit upgrade decision");
      if (mapped.status === 500) console.error("limit-requests/decide error:", error);
      return res.status(mapped.status).json({ error: mapped.error });
    }
  });

  // API: Health Check
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // API: Generate Invoice PDF (Server-Side, Authenticated)
  app.post("/api/reports/invoice", authenticateFirebase, async (req: any, res) => {
    try {
      await resolveVerifiedActor(req);
    } catch (err: any) {
      const status = err instanceof HttpError ? err.statusCode : 403;
      return res.status(status).json({ error: err?.message || "Forbidden" });
    }

    const { voucherNo, date, partyName, items, totalAmount, vatNo, currency } = req.body || {};

    if (items !== undefined && !Array.isArray(items)) {
      return res.status(400).json({ error: "items must be an array" });
    }

    const hasExplicitTotal = totalAmount !== undefined && totalAmount !== null && totalAmount !== "";
    const parsedTotal = hasExplicitTotal ? Number(totalAmount) : NaN;
    if (hasExplicitTotal && !Number.isFinite(parsedTotal)) {
      return res.status(400).json({ error: "totalAmount must be a valid finite number" });
    }

    const safeItems = Array.isArray(items) ? items : [];
    const computedTotal = safeItems.reduce((sum: number, item: any) => {
      const amt = Number(item?.amount);
      return sum + (Number.isFinite(amt) ? amt : 0);
    }, 0);
    const safeTotalAmount = Number.isFinite(parsedTotal) ? parsedTotal : computedTotal;
    const safeCurrency =
      typeof currency === "string" && currency.trim()
        ? currency.replace(/[\r\n\x00-\x1f]/g, "").trim().slice(0, 12)
        : "BDT";
    const safeVoucherNo = String(voucherNo || "INVOICE").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 64) || "INVOICE";
    const safeDateText = String(date || "").slice(0, 32);
    const safePartyName = String(partyName || "Customer").slice(0, 200);
    const safeVatNo = String(vatNo || "N/A").slice(0, 64);

    const doc = new PDFDocument({ margin: 50 });

    // Set response headers
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=invoice-${safeVoucherNo}.pdf`);

    doc.pipe(res);

    // Header
    doc.fontSize(20).text("TAX INVOICE", { align: 'center' });
    doc.moveDown();

    doc.fontSize(10).text(`Voucher No: ${String(voucherNo || "N/A").slice(0, 64)}`);
    doc.text(`Date: ${safeDateText}`);
    doc.text(`VAT Reg No: ${safeVatNo}`);
    doc.moveDown();

    doc.text(`Bill To: ${safePartyName}`);
    doc.moveDown();

    // Table Header helper for page 1 and continuation pages
    const renderTableHeader = (yPos: number) => {
      doc.font('Helvetica-Bold').fontSize(10);
      doc.text("Description", 50, yPos);
      doc.text("Qty", 300, yPos, { width: 50, align: 'right' });
      doc.text("Rate", 350, yPos, { width: 70, align: 'right' });
      doc.text("Amount", 420, yPos, { width: 100, align: 'right' });
      doc.moveTo(50, yPos + 15).lineTo(550, yPos + 15).stroke();
      doc.font('Helvetica');
      return yPos + 25;
    };

    const pageBottomLimit = doc.page.height - 95;
    let y = renderTableHeader(200);

    // Table Rows with automatic pagination and header re-render
    safeItems.forEach((item: any) => {
      if (y > pageBottomLimit) {
        doc.addPage();
        y = renderTableHeader(50);
      }
      const qtyNum = Number(item?.qty);
      const rateNum = Number(item?.rate);
      const amtNum = Number(item?.amount);
      const safeQty = Number.isFinite(qtyNum) ? qtyNum : 0;
      const safeRate = Number.isFinite(rateNum) ? rateNum : 0;
      const safeAmt = Number.isFinite(amtNum) ? amtNum : 0;

      doc.text(String(item?.name || 'Item').slice(0, 120), 50, y, { width: 245, ellipsis: true });
      doc.text(safeQty.toString(), 300, y, { width: 50, align: 'right' });
      doc.text(safeRate.toFixed(2), 350, y, { width: 70, align: 'right' });
      doc.text(safeAmt.toFixed(2), 420, y, { width: 100, align: 'right' });
      y += 20;
    });

    if (y > doc.page.height - 110) {
      doc.addPage();
      y = 50;
    }

    doc.moveTo(50, y).lineTo(550, y).stroke();
    y += 10;

    doc.font('Helvetica-Bold').fontSize(10);
    doc.text(`Total Amount (${safeCurrency}):`, 280, y);
    doc.text(safeTotalAmount.toFixed(2), 420, y, { width: 100, align: 'right' });

    doc.moveDown(4);
    doc.fontSize(8).text("This is a computer generated document.", { align: 'center' });

    doc.end();
  });

  // Helper to run git commands safely without spawning a shell
  const runGitArgs = (args: string[]): { success: boolean; output: string } => {
    try {
      const output = execFileSync("git", args, {
        cwd: process.cwd(),
        encoding: "utf8",
        stdio: ["pipe", "pipe", "pipe"],
      });
      return { success: true, output: (output || "").trim() };
    } catch (err: any) {
      const stderr = err.stderr ? err.stderr.toString() : "";
      const stdout = err.stdout ? err.stdout.toString() : "";
      return { success: false, output: (stderr || stdout || err.message || "Unknown error").trim() };
    }
  };

  const sanitizeRemoteUrl = (url: string): string =>
    url.replace(/\/\/[^@/\s]+@/, "//***@");

  const getPublicErrorMessage = (err: unknown, fallback: string): string => {
    if (err instanceof HttpError) return err.message;
    return fallback;
  };

  const findMatchingDelimiter = (
    src: string,
    openIndex: number,
    openChar: string,
    closeChar: string
  ): number => {
    let depth = 0;
    let inSingle = false;
    let inDouble = false;
    let inTemplate = false;
    let inLineComment = false;
    let inBlockComment = false;
    let escaped = false;

    for (let i = openIndex; i < src.length; i++) {
      const ch = src[i];
      const next = src[i + 1];

      if (inLineComment) {
        if (ch === "\n") inLineComment = false;
        continue;
      }
      if (inBlockComment) {
        if (ch === "*" && next === "/") {
          inBlockComment = false;
          i++;
        }
        continue;
      }
      if (inSingle || inDouble || inTemplate) {
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === "\\") {
          escaped = true;
          continue;
        }
        if (inSingle && ch === "'") inSingle = false;
        else if (inDouble && ch === '"') inDouble = false;
        else if (inTemplate && ch === "`") inTemplate = false;
        continue;
      }

      if (ch === "/" && next === "/") {
        inLineComment = true;
        i++;
        continue;
      }
      if (ch === "/" && next === "*") {
        inBlockComment = true;
        i++;
        continue;
      }
      if (ch === "'") {
        inSingle = true;
        continue;
      }
      if (ch === '"') {
        inDouble = true;
        continue;
      }
      if (ch === "`") {
        inTemplate = true;
        continue;
      }

      if (ch === openChar) depth++;
      else if (ch === closeChar) {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  };

  const replaceOrPrependReleaseEntry = (
    source: string,
    normalizedTag: string,
    serializedEntry: string
  ): string => {
    const markerMatch = source.match(/export\s+const\s+RELEASE_NOTES\s*(?::\s*ReleaseVersion\[\])?\s*=\s*\[/);
    if (!markerMatch || markerMatch.index === undefined) {
      throw new HttpError(500, "Release notes array anchor not found");
    }

    const arrayOpenIdx = markerMatch.index + markerMatch[0].length - 1;
    const arrayCloseIdx = findMatchingDelimiter(source, arrayOpenIdx, "[", "]");
    if (arrayCloseIdx === -1) {
      throw new HttpError(500, "Release notes array bounds could not be parsed");
    }

    const beforeArray = source.slice(0, arrayOpenIdx + 1);
    const arrayInner = source.slice(arrayOpenIdx + 1, arrayCloseIdx);
    const afterArray = source.slice(arrayCloseIdx);

    // Clear previous isLatest flags strictly inside the RELEASE_NOTES array body
    const clearedInner = arrayInner.replace(/(["']?isLatest["']?\s*:\s*)true/g, "$1false");

    // Walk top-level release object literals safely using brace-balanced scanning
    let pos = 0;
    let foundStart = -1;
    let foundEnd = -1;
    while (pos < clearedInner.length) {
      const ch = clearedInner[pos];
      const next = clearedInner[pos + 1];
      if (ch === "/" && next === "/") {
        const nl = clearedInner.indexOf("\n", pos + 2);
        pos = nl === -1 ? clearedInner.length : nl + 1;
        continue;
      }
      if (ch === "/" && next === "*") {
        const endC = clearedInner.indexOf("*/", pos + 2);
        pos = endC === -1 ? clearedInner.length : endC + 2;
        continue;
      }
      if (ch === "{") {
        const objEnd = findMatchingDelimiter(clearedInner, pos, "{", "}");
        if (objEnd === -1) {
          throw new HttpError(500, "Release notes entry bounds could not be parsed");
        }
        const objText = clearedInner.slice(pos, objEnd + 1);
        const versionMatch = objText.match(/^\{\s*["']?version["']?\s*:\s*["']([^"']+)["']/);
        if (versionMatch && versionMatch[1] === normalizedTag) {
          foundStart = pos;
          let endWithComma = objEnd + 1;
          while (endWithComma < clearedInner.length && (clearedInner[endWithComma] === " " || clearedInner[endWithComma] === "\t")) {
            endWithComma++;
          }
          if (clearedInner[endWithComma] === ",") endWithComma++;
          foundEnd = endWithComma;
          break;
        }
        pos = objEnd + 1;
        continue;
      }
      pos++;
    }

    let nextInner: string;
    if (foundStart !== -1 && foundEnd !== -1) {
      nextInner =
        clearedInner.slice(0, foundStart) +
        serializedEntry.trim() +
        clearedInner.slice(foundEnd);
    } else {
      const newlineMatch = clearedInner.match(/^\r?\n/);
      const lead = newlineMatch ? newlineMatch[0] : "\n";
      nextInner = `${lead}${serializedEntry}${clearedInner.slice(newlineMatch ? newlineMatch[0].length : 0)}`;
    }

    return beforeArray + nextInner + afterArray;
  };

  const validateSemverTag = (version: unknown): string => {
    if (typeof version !== "string") {
      throw new HttpError(400, "Invalid version format");
    }
    const trimmed = version.trim();
    if (!/^v?\d+\.\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*)?$/.test(trimmed)) {
      throw new HttpError(400, "Invalid semantic version format");
    }
    return trimmed.startsWith("v") ? trimmed : `v${trimmed}`;
  };

  const validateBranchName = (branch: unknown): string => {
    if (typeof branch !== "string") {
      throw new HttpError(400, "Invalid branch name");
    }
    const trimmed = branch.trim();
    if (
      !trimmed ||
      trimmed.startsWith("-") ||
      trimmed.includes("..") ||
      trimmed.endsWith(".lock") ||
      !/^[a-zA-Z0-9._/-]{1,64}$/.test(trimmed)
    ) {
      throw new HttpError(400, "Invalid git branch name");
    }
    return trimmed;
  };

  const validateGitRemoteUrl = (remoteUrl: unknown): string => {
    if (remoteUrl === undefined || remoteUrl === null || remoteUrl === "") {
      return "";
    }
    if (typeof remoteUrl !== "string") {
      throw new HttpError(400, "Invalid remoteUrl");
    }
    const trimmed = remoteUrl.trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("-")) {
      throw new HttpError(400, "Invalid remoteUrl");
    }
    const isHttpsGithub = /^https:\/\/github\.com\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+(?:\.git)?$/.test(trimmed);
    const isSshGithub = /^git@github\.com:[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+(?:\.git)?$/.test(trimmed);
    if (!isHttpsGithub && !isSshGithub) {
      throw new HttpError(400, "remoteUrl must be a valid GitHub HTTPS or SSH URL");
    }
    return trimmed;
  };

  const sanitizeGitText = (value: unknown, fallback: string, maxLen = 200): string => {
    const raw = typeof value === "string" ? value : "";
    const cleaned = raw.replace(/[\x00-\x1f\x7f]/g, " ").replace(/\s+/g, " ").trim();
    const bounded = (cleaned || fallback).slice(0, maxLen).trim();
    return bounded.startsWith("-") ? `Update ${bounded.replace(/^-+/, "").trim()}` : bounded;
  };

  // API: Get Git & Version Status (Founder Only)
  app.get("/api/github/status", authenticateFirebase, requireFounder, (req, res) => {
    try {
      const isGitRepo = fs.existsSync(path.resolve(process.cwd(), ".git"));
      const pkgPath = path.resolve(process.cwd(), "package.json");
      const pkg = fs.existsSync(pkgPath) ? JSON.parse(fs.readFileSync(pkgPath, "utf8")) : {};
      
      let currentBranch = "main";
      let remoteUrl = "";
      let hasChanges = false;
      let lastCommit = "";
      let gitTags: string[] = [];
      let statusLog = "";

      if (isGitRepo) {
        const branchRes = runGitArgs(["rev-parse", "--abbrev-ref", "HEAD"]);
        if (branchRes.success) currentBranch = branchRes.output || "main";

        const remoteRes = runGitArgs(["config", "--get", "remote.origin.url"]);
        if (remoteRes.success) remoteUrl = remoteRes.output;

        const statusRes = runGitArgs(["status", "--porcelain"]);
        if (statusRes.success) {
          hasChanges = statusRes.output.length > 0;
          statusLog = statusRes.output;
        }

        const logRes = runGitArgs(["log", "-1", "--format=%h - %s (%cr)"]);
        if (logRes.success) lastCommit = logRes.output;

        const tagRes = runGitArgs(["tag", "-l"]);
        if (tagRes.success && tagRes.output) {
          gitTags = tagRes.output.split("\n").filter(Boolean);
        }
      }

      // Read releaseNotes.ts latest version
      let releaseNotesLatest = "v" + (pkg.version || "1.9.9");
      try {
        const rnPath = path.resolve(process.cwd(), "src/data/releaseNotes.ts");
        if (fs.existsSync(rnPath)) {
          const content = fs.readFileSync(rnPath, "utf8");
          const match = content.match(/export const LATEST_VERSION = ["']([^"']+)["']/);
          if (match && match[1]) releaseNotesLatest = match[1];
        }
      } catch (e) {
        console.warn("[github/status] Failed to read releaseNotes.ts:", e);
      }

      res.json({
        isGitRepo,
        currentBranch,
        remoteUrl: sanitizeRemoteUrl(remoteUrl),
        hasChanges,
        lastCommit,
        gitTags,
        statusLog,
        appVersion: releaseNotesLatest,
        packageVersion: pkg.version || "1.9.9",
        timestamp: new Date().toISOString()
      });
    } catch (err: any) {
      console.error("Error reading GitHub status:", err);
      res.status(500).json({ error: "Failed to read repository status" });
    }
  });

  // API: Push Changes to GitHub
  // Helper function to update package.json, releaseNotes.ts and create Git commit & tag
  const applyReleaseUpdate = ({
    version = "v1.9.9",
    title = "",
    bnTitle = "",
    summary = "",
    bnSummary = "",
    newFeatures = [],
    improvements = [],
    bugFixes = [],
    commitMessage = ""
  }: any) => {
    const logs: string[] = [];
    const normalizedTag = validateSemverTag(version);
    const semVer = normalizedTag.replace(/^v/, "");
    const safeTitle = sanitizeGitText(title, "", 160);
    const safeCommitMsg = sanitizeGitText(commitMessage, "", 200);

    const writeFileAtomic = (targetPath: string, content: string) => {
      const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}`;
      let renamed = false;
      try {
        fs.writeFileSync(tmpPath, content, "utf8");
        fs.renameSync(tmpPath, targetPath);
        renamed = true;
      } finally {
        if (!renamed && fs.existsSync(tmpPath)) {
          try {
            fs.unlinkSync(tmpPath);
          } catch (cleanupErr) {
            console.error("[release] Failed to clean up temp file:", cleanupErr);
          }
        }
      }
    };

    // 1. Synchronize package.json version atomically
    logs.push(`Synchronizing package.json version to ${semVer}...`);
    const pkgPath = path.resolve(process.cwd(), "package.json");
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      pkg.version = semVer;
      writeFileAtomic(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
    }

    // 2. Synchronize release notes in src/data/releaseNotes.ts
    logs.push(`Synchronizing Release Notes for ${normalizedTag}...`);
    const rnPath = path.resolve(process.cwd(), "src/data/releaseNotes.ts");
    if (fs.existsSync(rnPath)) {
      let rnContent = fs.readFileSync(rnPath, "utf8");
      
      // Update LATEST_VERSION
      if (!/export const LATEST_VERSION = ["'][^"']+["'];/.test(rnContent)) {
        throw new HttpError(500, "LATEST_VERSION anchor not found in release notes");
      }
      rnContent = rnContent.replace(
        /export const LATEST_VERSION = ["'][^"']+["'];/,
        `export const LATEST_VERSION = "${normalizedTag}";`
      );

      const today = new Date();
      const enDate = today.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
      const bnMonths = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
      const bnNumbers = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
      const toBnNum = (n: number | string) => String(n).split('').map(c => bnNumbers[Number(c)] ?? c).join('');
      const bnDate = `${toBnNum(today.getDate())} ${bnMonths[today.getMonth()]}, ${toBnNum(today.getFullYear())}`;

      const formattedFeatures = (Array.isArray(newFeatures) && newFeatures.length > 0 ? newFeatures : [
        {
          id: `feat-${normalizedTag.replace(/\./g, '-')}-core`,
          title: title || `Version ${normalizedTag} Rollout`,
          bnTitle: bnTitle || `সংস্করণ ${normalizedTag} আপডেট`,
          description: summary || `Application upgraded to version ${normalizedTag} with new features.`,
          bnDescription: bnSummary || `সিস্টেমের নতুন সংস্করণ ${normalizedTag} কার্যকর করা হয়েছে।`,
          module: "Core & Version Control",
          badge: "NEW"
        }
      ]).map((f: any, idx: number) => ({
        id: f.id || `feat-${normalizedTag.replace(/\./g, '-')}-${idx + 1}`,
        title: f.title || "Feature Update",
        bnTitle: f.bnTitle || f.title || "ফিচার আপডেট",
        description: f.description || "",
        bnDescription: f.bnDescription || f.description || "",
        module: f.module || "Core",
        badge: f.badge || "NEW"
      }));

      const formattedImprovements = (Array.isArray(improvements) ? improvements : []).map((imp: any, idx: number) => ({
        id: imp.id || `imp-${normalizedTag.replace(/\./g, '-')}-${idx + 1}`,
        title: imp.title || "System Improvement",
        bnTitle: imp.bnTitle || imp.title || "সিস্টেম উন্নয়ন",
        description: imp.description || "",
        bnDescription: imp.bnDescription || imp.description || "",
        module: imp.module || "Performance",
        badge: imp.badge || "IMPROVEMENT"
      }));

      const formattedBugFixes = (Array.isArray(bugFixes) ? bugFixes : []).map((fix: any, idx: number) => ({
        id: fix.id || `fix-${normalizedTag.replace(/\./g, '-')}-${idx + 1}`,
        title: fix.title || "Bug Fix",
        bnTitle: fix.bnTitle || fix.title || "বাগ সমাধান",
        description: fix.description || "",
        bnDescription: fix.bnDescription || fix.description || "",
        module: fix.module || "Bug Fix",
        badge: fix.badge || "FIX"
      }));

      const newReleaseObj = {
        version: normalizedTag,
        releaseDate: enDate,
        bnReleaseDate: bnDate,
        title: title || `Version ${normalizedTag} Release`,
        bnTitle: bnTitle || `সংস্করণ ${normalizedTag} রিলিজ`,
        summary: summary || `Application upgraded to version ${normalizedTag} with system improvements.`,
        bnSummary: bnSummary || `সিস্টেমের সার্বিক পারফরম্যান্স ও ফিচার উন্নয়নসহ সংস্করণ ${normalizedTag} কার্যকর করা হয়েছে।`,
        isLatest: true,
        newFeatures: formattedFeatures,
        improvements: formattedImprovements,
        bugFixes: formattedBugFixes
      };

      const serializedEntry = "  " + JSON.stringify(newReleaseObj, null, 2).replace(/\n/g, "\n  ") + ",\n";

      // Replace existing entry or prepend safely using brace-balanced scanner
      rnContent = replaceOrPrependReleaseEntry(rnContent, normalizedTag, serializedEntry);

      // Atomic write via temp file with cleanup to prevent partial/corrupted releaseNotes.ts
      writeFileAtomic(rnPath, rnContent);
    }

    // 3. Git Stage & Commit locally
    logs.push(`Staging local changes and creating release commit for ${normalizedTag}...`);
    const addRes = runGitArgs(["add", "-A"]);
    if (!addRes.success) {
      console.error("[release] git add failed:", addRes.output);
      throw new HttpError(500, "Failed to stage release changes");
    }

    const finalCommitMsg = `Release ${normalizedTag}: ${safeCommitMsg || safeTitle || 'System updates and release notes'}`;
    const diffCheck = runGitArgs(["diff", "--cached", "--quiet"]);
    if (diffCheck.success) {
      logs.push(`No staged file changes detected for ${normalizedTag}; skipping empty commit.`);
    } else {
      const commitRes = runGitArgs(["commit", "-m", finalCommitMsg]);
      if (!commitRes.success) {
        console.error("[release] git commit failed:", commitRes.output);
        throw new HttpError(500, "Failed to commit release changes");
      }
    }

    const tagRes = runGitArgs(["tag", "-fa", normalizedTag, "-m", `Release ${normalizedTag}`]);
    if (!tagRes.success) {
      console.error("[release] git tag failed:", tagRes.output);
      throw new HttpError(500, "Failed to create release tag");
    }

    const hashRes = runGitArgs(["log", "-1", "--format=%h"]);

    return {
      success: true,
      normalizedTag,
      semVer,
      commitHash: hashRes.output || "HEAD",
      logs
    };
  };

  // API: Save and Publish Release Notes & Version Locally (Founder Only)
  app.post("/api/github/release", authenticateFirebase, requireFounder, (req, res) => {
    try {
      const result = applyReleaseUpdate(req.body || {});
      res.json({
        success: true,
        version: result.normalizedTag,
        commitHash: result.commitHash,
        message: `Version ${result.normalizedTag} & Release Notes successfully saved and committed! Click "Push changes to GitHub" in AI Studio to push to remote and deploy to Vercel.`,
        logs: result.logs.join("\n")
      });
    } catch (err: any) {
      const status = err instanceof HttpError ? err.statusCode : 500;
      console.error("Error in /api/github/release:", err);
      res.status(status).json({
        success: false,
        error: getPublicErrorMessage(err, "Failed to save release update")
      });
    }
  });

  // API: Push Changes to GitHub (Founder Only)
  app.post("/api/github/push", authenticateFirebase, requireFounder, (req, res) => {
    const { 
      version = "v1.9.9", 
      commitMessage = "Release update", 
      branch = "main", 
      remoteUrl = "",
      releaseNoteTitle = "",
      releaseNoteSummary = "",
      bnTitle = "",
      bnSummary = "",
      newFeatures = [],
      improvements = [],
      bugFixes = []
    } = req.body || {};

    const logs: string[] = [];

    try {
      const normalizedTag = validateSemverTag(version);
      const validBranch = validateBranchName(branch);
      const validRemote = validateGitRemoteUrl(remoteUrl);
      const gitAuthorName = (process.env.GIT_AUTHOR_NAME || "ERP Release Bot").trim();
      const gitAuthorEmail = (process.env.GIT_AUTHOR_EMAIL || "release-bot@localhost").trim();

      logs.push(`[1/5] Initializing Git & Environment for ${normalizedTag}...`);
      const isGitRepo = fs.existsSync(path.resolve(process.cwd(), ".git"));
      if (!isGitRepo) {
        const initRes = runGitArgs(["init"]);
        if (!initRes.success) console.error("git init failed:", initRes.output);
        logs.push(`git init: ${initRes.success ? "OK" : "Failed"}`);
      }

      runGitArgs(["config", "user.name", gitAuthorName]);
      runGitArgs(["config", "user.email", gitAuthorEmail]);
      runGitArgs(["branch", "-M", validBranch]);

      if (validRemote) {
        runGitArgs(["remote", "remove", "origin"]);
        const addRemoteRes = runGitArgs(["remote", "add", "origin", validRemote]);
        if (!addRemoteRes.success) console.error("git remote add failed:", addRemoteRes.output);
        logs.push(`Configured remote origin: ${addRemoteRes.success ? "OK" : "Failed"}`);
      }

      // 2. Synchronize release notes, package.json, and commit
      logs.push(`[2/5] Applying version bump and Release Notes synchronization...`);
      const updateResult = applyReleaseUpdate({
        version: normalizedTag,
        title: releaseNoteTitle,
        bnTitle,
        summary: releaseNoteSummary,
        bnSummary,
        newFeatures,
        improvements,
        bugFixes,
        commitMessage
      });
      logs.push(...updateResult.logs);

      // 3. Push to remote
      logs.push(`[3/5] Pushing to GitHub (${validBranch})...`);
      const remoteCheck = runGitArgs(["config", "--get", "remote.origin.url"]);
      let pushSuccess = false;
      let pushMessage = "";

      if (remoteCheck.success && remoteCheck.output) {
        const pushRes = runGitArgs(["push", "origin", validBranch, "--tags"]);
        if (pushRes.success) {
          pushSuccess = true;
          logs.push("git push: Succeeded");
          pushMessage = `Successfully pushed ${normalizedTag} to GitHub (${sanitizeRemoteUrl(remoteCheck.output)})`;
        } else {
          console.error("git push failed:", pushRes.output);
          logs.push("git push: Failed (see server logs for details)");
          pushMessage = `Local commit & release notes created for ${normalizedTag}, but remote push failed. Check server logs for details.`;
        }
      } else {
        pushMessage = `Version ${normalizedTag} and Release Notes committed locally. Set GitHub Remote URL or use AI Studio's "Push changes to GitHub" button to push to GitHub and trigger Vercel deployment.`;
        logs.push("No remote origin configured. Changes and release notes are committed and tagged locally.");
      }

      const hashRes = runGitArgs(["log", "-1", "--format=%h"]);

      res.json({
        success: true,
        pushSuccess,
        version: normalizedTag,
        commitHash: hashRes.output || "HEAD",
        message: pushMessage,
        logs: logs.join("\n")
      });
    } catch (err: any) {
      const status = err instanceof HttpError ? err.statusCode : 500;
      console.error("Error in /api/github/push:", err);
      const publicMsg = getPublicErrorMessage(err, "Failed to process GitHub push");
      logs.push(`Error: ${publicMsg}`);
      res.status(status).json({
        success: false,
        error: publicMsg,
        logs: logs.join("\n")
      });
    }
  });

  // Unknown API routes must return JSON 404 instead of SPA HTML fallback
  app.all("/api/*", (_req, res) => {
    res.status(404).json({ error: "API route not found" });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
