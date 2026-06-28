import { Router } from "express";
import { db } from "@workspace/db";
import { users } from "@workspace/db";
import { eq } from "drizzle-orm";
import { hashPassword, verifyPassword, createToken, requireAuth, AuthRequest } from "../lib/auth";

const router = Router();

// Registration is disabled — single-operator mode.
// To create your account, set LYBREXA_ADMIN_EMAIL and LYBREXA_ADMIN_PASSWORD env vars
// and hit POST /api/auth/init once on first deploy.
router.post("/init", async (req, res) => {
  const adminEmail = process.env.LYBREXA_ADMIN_EMAIL;
  const adminPassword = process.env.LYBREXA_ADMIN_PASSWORD;
  const adminName = process.env.LYBREXA_ADMIN_NAME ?? "Operator";

  if (!adminEmail || !adminPassword) {
    res.status(400).json({ error: "Set LYBREXA_ADMIN_EMAIL and LYBREXA_ADMIN_PASSWORD env vars first" });
    return;
  }
  const existing = await db.select().from(users).limit(1);
  if (existing.length > 0) {
    res.status(409).json({ error: "Operator already initialized. System is locked." });
    return;
  }
  const passwordHash = hashPassword(adminPassword);
  const [user] = await db.insert(users).values({ email: adminEmail, displayName: adminName, passwordHash }).returning();
  const token = createToken(user.id);
  res.status(201).json({
    message: "Operator initialized. Save your token.",
    token,
    user: { id: user.id, email: user.email, displayName: user.displayName },
  });
});

router.post("/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    res.status(400).json({ error: "email and password are required" });
    return;
  }
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  const token = createToken(user.id);
  res.json({
    token,
    user: { id: user.id, email: user.email, displayName: user.displayName, createdAt: user.createdAt },
  });
});

router.get("/me", requireAuth, async (req: AuthRequest, res) => {
  const [user] = await db.select().from(users).where(eq(users.id, req.userId!)).limit(1);
  if (!user) { res.status(404).json({ error: "Not found" }); return; }
  res.json({ id: user.id, email: user.email, displayName: user.displayName, createdAt: user.createdAt });
});

export default router;
