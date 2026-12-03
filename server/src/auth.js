import jwt from "jsonwebtoken";

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured.");
  }

  return secret;
}

export function createAuthToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      sessionVersion: user.sessionVersion || 0
    },
    getJwtSecret(),
    {
      expiresIn: "7d"
    }
  );
}

export function verifyAuthToken(token) {
  return jwt.verify(token, getJwtSecret());
}

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    res.status(401).json({ message: "Authentication required." });
    return;
  }

  try {
    const token = header.slice(7);
    req.auth = verifyAuthToken(token);
    const { User } = await import("./models/User.js");
    const user = await User.findById(req.auth.sub).select("isActive sessionVersion");
    if (!user || user.isActive === false || (req.auth.sessionVersion || 0) !== (user.sessionVersion || 0)) {
      res.status(401).json({ message: "This account session is no longer active." });
      return;
    }
    next();
  } catch (_error) {
    res.status(401).json({ message: "Invalid or expired token." });
  }
}
