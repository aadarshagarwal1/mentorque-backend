import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error("JWT_SECRET is required");

/**
 * Verify JWT token using single JWT_SECRET.
 * Returns decoded payload or null if invalid.
 */
function verifyToken(token) {
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    return decoded;
  } catch (e) {
    console.error("[auth] JWT verify failed:", e.message);
    return null;
  }
}

/**
 * Map token role to application role.
 * Supports both new schema (role field) and legacy (isAdmin).
 */
function roleFromDecoded(decoded) {
  if (decoded.role === "USER" || decoded.role === "MENTOR" || decoded.role === "ADMIN") {
    return decoded.role;
  }
  return decoded.isAdmin ? "ADMIN" : "MENTOR";
}

/**
 * Authenticate middleware - validates JWT and loads user.
 * Returns 401 if no token or invalid. Returns 401 if user not found in DB.
 */
export async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7)
    : req.cookies?.token;

  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }

  const email = (decoded.email || "").trim().toLowerCase();
  const role = roleFromDecoded(decoded);

  if (!email) {
    return res.status(401).json({ error: "Invalid token: missing email" });
  }

  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) {
    return res.status(401).json({ error: "User not found. Please contact admin to create your account." });
  }

  req.userId = user.id;
  req.userRole = user.role;
  req.userEmail = user.email;

  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.userRole || !roles.includes(req.userRole)) {
      return res
        .status(403)
        .json({
          error: "Insufficient permissions",
          message: `This action requires one of: ${roles.join(", ")}. Your role: ${req.userRole || "none"}.`,
        });
    }
    next();
  };
}

export async function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : req.cookies?.token;
  if (!token) return next();
  try {
    const decoded = verifyToken(token);
    if (!decoded) return next();
    const email = (decoded.email || "").trim().toLowerCase();
    if (!email) return next();
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      req.userId = user.id;
      req.userRole = user.role;
      req.userEmail = user.email;
    }
  } catch {
    // ignore
  }
  next();
}