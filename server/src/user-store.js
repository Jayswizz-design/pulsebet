import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { createAuthToken } from "./auth.js";
import { User } from "./models/User.js";

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

function serializeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    balance: user.balance
  };
}

export async function registerUser({ name, email, password }) {
  const normalizedEmail = normalizeEmail(email);
  const existingUser = await User.findOne({ email: normalizedEmail });

  if (existingUser) {
    return { error: "An account with that email already exists." };
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    passwordHash
  });

  return {
    user: serializeUser(user),
    token: createAuthToken({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      sessionVersion: user.sessionVersion
    })
  };
}

export async function loginUser({ email, password }) {
  const normalizedEmail = normalizeEmail(email);
  const user = await User.findOne({ email: normalizedEmail });

  if (!user) {
    return { error: "Invalid email or password." };
  }

  const isValid = await bcrypt.compare(password, user.passwordHash);
  if (!isValid) {
    return { error: "Invalid email or password." };
  }

  if (user.isActive === false) return { error: "This account is deactivated.", code: "ACCOUNT_DEACTIVATED" };

  return {
    user: serializeUser(user),
    token: createAuthToken({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      sessionVersion: user.sessionVersion
    })
  };
}

export async function reactivateUser({ email, password }) {
  const user = await User.findOne({ email: normalizeEmail(email) });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) return { error: "Invalid email or password." };
  user.isActive = true;
  user.sessionVersion = (user.sessionVersion || 0) + 1;
  await user.save();
  return { user: serializeUser(user), token: createAuthToken({ id: user._id.toString(), name: user.name, email: user.email, sessionVersion: user.sessionVersion }) };
}

export async function deactivateUser(userId) {
  const user = await User.findById(userId);
  if (!user) return false;
  user.isActive = false;
  user.sessionVersion = (user.sessionVersion || 0) + 1;
  await user.save();
  return true;
}

export async function createPasswordReset(email) {
  const user = await User.findOne({ email: normalizeEmail(email) });
  if (!user) return null;
  const token = randomBytes(32).toString("hex");
  user.passwordResetTokenHash = createHash("sha256").update(token).digest("hex");
  user.passwordResetExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await user.save();
  return { token, email: user.email, name: user.name };
}

export async function resetPassword({ token, password }) {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const user = await User.findOne({ passwordResetTokenHash: tokenHash, passwordResetExpiresAt: { $gt: new Date() } });
  if (!user) return false;
  user.passwordHash = await bcrypt.hash(password, 12);
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  user.sessionVersion = (user.sessionVersion || 0) + 1;
  await user.save();
  return true;
}

export async function getUserById(userId) {
  const user = await User.findById(userId);
  return user ? serializeUser(user) : null;
}
