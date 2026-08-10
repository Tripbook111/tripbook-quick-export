import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { createClient } from "@supabase/supabase-js";

const serverDir = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.resolve(serverDir, "..");
const distDir = path.join(projectDir, "dist");
const packageInfo = JSON.parse(fs.readFileSync(path.join(projectDir, "package.json"), "utf8"));
const port = Number(process.env.PORT || 3000);
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const passwordHash = process.env.QUICK_EXPORT_PASSWORD_SHA256?.toLowerCase();
const sessionSecret = process.env.QUICK_EXPORT_SESSION_SECRET;
const secureCookie = process.env.QUICK_EXPORT_SECURE_COOKIE === "true";

if (!supabaseUrl || !supabaseKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
}
if (!passwordHash || !/^[a-f0-9]{64}$/.test(passwordHash)) {
  throw new Error("QUICK_EXPORT_PASSWORD_SHA256 must be a lowercase SHA-256 hex digest");
}
if (!sessionSecret || sessionSecret.length < 32) {
  throw new Error("QUICK_EXPORT_SESSION_SECRET must contain at least 32 characters");
}
if (!fs.existsSync(path.join(distDir, "index.html"))) {
  throw new Error("dist/index.html is missing; run npm run build first");
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const app = express();
const loginAttempts = new Map();
const sessionLifetimeSeconds = 60 * 60 * 24 * 7;

app.disable("x-powered-by");
app.set("trust proxy", process.env.TRUST_PROXY === "true");
app.use((_, response, next) => {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
  );
  next();
});
app.use(express.json({ limit: "15mb" }));

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");
const equalHex = (left, right) => {
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
};
const sign = (value) => crypto.createHmac("sha256", sessionSecret).update(value).digest("base64url");
const createSession = () => {
  const expiresAt = Math.floor(Date.now() / 1000) + sessionLifetimeSeconds;
  const value = `qtp:${expiresAt}`;
  return `${expiresAt}.${sign(value)}`;
};
const parseCookies = (request) => Object.fromEntries(
  String(request.headers.cookie || "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const separator = part.indexOf("=");
      return separator > 0
        ? [decodeURIComponent(part.slice(0, separator)), decodeURIComponent(part.slice(separator + 1))]
        : [part, ""];
    }),
);
const isAuthenticated = (request) => {
  const token = parseCookies(request).qtp_session;
  if (!token) return false;
  const [expiresText, signature] = token.split(".");
  const expiresAt = Number(expiresText);
  if (!Number.isFinite(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000) || !signature) return false;
  const expected = sign(`qtp:${expiresAt}`);
  if (signature.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
};
const sessionCookie = (token, maxAge = sessionLifetimeSeconds) => [
  `qtp_session=${encodeURIComponent(token)}`,
  "HttpOnly",
  "Path=/",
  "SameSite=Strict",
  `Max-Age=${maxAge}`,
  secureCookie ? "Secure" : "",
].filter(Boolean).join("; ");

const requireAuth = (request, response, next) => {
  if (!isAuthenticated(request)) {
    response.status(401).json({ error: "请先输入访问密码" });
    return;
  }
  if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method) && request.headers["x-qtp-request"] !== "1") {
    response.status(403).json({ error: "请求校验失败" });
    return;
  }
  next();
};

const jsonSize = (value) => Buffer.byteLength(JSON.stringify(value), "utf8");
const validateItem = (item) =>
  item && typeof item === "object" && typeof item.id === "string" && item.id.length > 0 && item.id.length <= 200;
const databaseError = (error) => {
  if (error?.code === "42P01" || /does not exist/i.test(error?.message || "")) {
    return new Error("快速导出数据库尚未初始化，请先执行服务器更新");
  }
  return new Error(error?.message || "数据库操作失败");
};
const unwrap = ({ data, error }) => {
  if (error) throw databaseError(error);
  return data ?? [];
};

const collections = {
  products: {
    table: "quick_export_products",
    row: (item) => ({ id: item.id, payload: item }),
  },
  templates: {
    table: "quick_export_templates",
    row: (item) => ({ id: item.id, payload: item }),
  },
  savedProposals: {
    table: "quick_export_saved_proposals",
    row: (item) => ({ id: item.id, payload: item, saved_at: item.savedAt || new Date().toISOString() }),
  },
  savedDirectQuotes: {
    table: "quick_export_saved_direct_quotes",
    row: (item) => ({
      id: item.id,
      group_id: item.groupId || null,
      payload: item,
      saved_at: item.savedAt || new Date().toISOString(),
    }),
  },
};

app.get("/api/health", async (_, response) => {
  const { error } = await supabase.from("quick_export_groups").select("id", { head: true, count: "exact" });
  response.status(error ? 503 : 200).json({
    ok: !error,
    service: "quick-tour-proposal",
    version: packageInfo.version,
    database: error ? "unavailable" : "ready",
  });
});

app.get("/api/auth/status", (request, response) => {
  response.json({ authenticated: isAuthenticated(request), version: packageInfo.version });
});

app.post("/api/auth/login", (request, response) => {
  const ip = request.ip || request.socket.remoteAddress || "unknown";
  const now = Date.now();
  const attempts = (loginAttempts.get(ip) || []).filter((timestamp) => now - timestamp < 10 * 60 * 1000);
  if (attempts.length >= 10) {
    response.status(429).json({ error: "尝试次数过多，请十分钟后再试" });
    return;
  }
  const password = typeof request.body?.password === "string" ? request.body.password : "";
  const suppliedHash = sha256(password);
  if (!equalHex(suppliedHash, passwordHash)) {
    loginAttempts.set(ip, [...attempts, now]);
    response.status(401).json({ error: "访问密码错误" });
    return;
  }
  loginAttempts.delete(ip);
  response.setHeader("Set-Cookie", sessionCookie(createSession()));
  response.json({ ok: true, version: packageInfo.version });
});

app.post("/api/auth/logout", requireAuth, (_, response) => {
  response.setHeader("Set-Cookie", sessionCookie("", 0));
  response.json({ ok: true });
});

app.get("/api/bootstrap", requireAuth, async (_, response, next) => {
  try {
    const [products, templates, savedProposals, savedDirectQuotes, settings, groups] = await Promise.all([
      supabase.from("quick_export_products").select("payload"),
      supabase.from("quick_export_templates").select("payload"),
      supabase.from("quick_export_saved_proposals").select("payload").order("saved_at", { ascending: false }),
      supabase.from("quick_export_saved_direct_quotes").select("payload, group_id").order("saved_at", { ascending: false }),
      supabase.from("quick_export_settings").select("payload").eq("key", "global").maybeSingle(),
      supabase.from("quick_export_groups").select("id, name, sort_order, created_at, updated_at").order("sort_order").order("created_at"),
    ]);
    response.json({
      products: unwrap(products).map((row) => row.payload),
      templates: unwrap(templates).map((row) => row.payload),
      savedProposals: unwrap(savedProposals).map((row) => row.payload),
      savedDirectQuotes: unwrap(savedDirectQuotes).map((row) => ({ ...row.payload, groupId: row.group_id || row.payload.groupId })),
      settings: settings.error ? (() => { throw databaseError(settings.error); })() : settings.data?.payload ?? null,
      groups: unwrap(groups).map((row) => ({
        id: row.id,
        name: row.name,
        sortOrder: row.sort_order,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })),
      version: packageInfo.version,
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/collections/:collection/upsert", requireAuth, async (request, response, next) => {
  try {
    const definition = collections[request.params.collection];
    if (!definition) {
      response.status(404).json({ error: "未知数据集合" });
      return;
    }
    const items = Array.isArray(request.body?.items) ? request.body.items : [];
    if (!items.length || items.length > 500 || !items.every(validateItem) || jsonSize(items) > 12 * 1024 * 1024) {
      response.status(400).json({ error: "提交的数据格式或大小无效" });
      return;
    }
    unwrap(await supabase.from(definition.table).upsert(items.map(definition.row), { onConflict: "id" }).select("id"));
    response.json({ ok: true, count: items.length });
  } catch (error) {
    next(error);
  }
});

app.post("/api/collections/:collection/delete", requireAuth, async (request, response, next) => {
  try {
    const definition = collections[request.params.collection];
    const ids = Array.isArray(request.body?.ids)
      ? request.body.ids.filter((id) => typeof id === "string" && id.length > 0 && id.length <= 200)
      : [];
    if (!definition || !ids.length || ids.length > 500) {
      response.status(400).json({ error: "删除请求无效" });
      return;
    }
    unwrap(await supabase.from(definition.table).delete().in("id", ids).select("id"));
    response.json({ ok: true, count: ids.length });
  } catch (error) {
    next(error);
  }
});

app.put("/api/settings", requireAuth, async (request, response, next) => {
  try {
    const payload = request.body?.settings;
    if (!payload || typeof payload !== "object" || jsonSize(payload) > 256 * 1024) {
      response.status(400).json({ error: "设置数据无效" });
      return;
    }
    unwrap(await supabase.from("quick_export_settings").upsert({ key: "global", payload }, { onConflict: "key" }).select("key"));
    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.post("/api/groups", requireAuth, async (request, response, next) => {
  try {
    const name = typeof request.body?.name === "string" ? request.body.name.trim().replace(/\s+/g, " ") : "";
    if (!name || name.length > 50) {
      response.status(400).json({ error: "分组名称应为 1–50 个字符" });
      return;
    }
    const id = crypto.randomUUID();
    const row = unwrap(await supabase
      .from("quick_export_groups")
      .insert({ id, name, sort_order: Number(request.body?.sortOrder) || 100 })
      .select("id, name, sort_order, created_at, updated_at")
      .single());
    response.json({
      id: row.id,
      name: row.name,
      sortOrder: row.sort_order,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  } catch (error) {
    next(error);
  }
});

app.put("/api/groups/:id", requireAuth, async (request, response, next) => {
  try {
    const id = request.params.id;
    const name = typeof request.body?.name === "string" ? request.body.name.trim().replace(/\s+/g, " ") : "";
    if (!id || !name || name.length > 50) {
      response.status(400).json({ error: "分组名称应为 1–50 个字符" });
      return;
    }
    const row = unwrap(await supabase
      .from("quick_export_groups")
      .update({ name })
      .eq("id", id)
      .select("id, name, sort_order, created_at, updated_at")
      .single());
    response.json({
      id: row.id,
      name: row.name,
      sortOrder: row.sort_order,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  } catch (error) {
    next(error);
  }
});

app.use("/api", (request, response) => {
  response.status(404).json({ error: `接口不存在：${request.method} ${request.path}` });
});

app.use("/templates", express.static(path.join(distDir, "templates"), {
  etag: true,
  index: false,
  maxAge: 0,
  setHeaders(response) {
    response.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    response.setHeader("Pragma", "no-cache");
    response.setHeader("Expires", "0");
  },
}));
app.use(express.static(distDir, {
  etag: true,
  index: false,
  maxAge: process.env.NODE_ENV === "production" ? "1h" : 0,
}));
app.use((request, response, next) => {
  if (request.method !== "GET") return next();
  response.setHeader("Cache-Control", "no-store");
  response.sendFile(path.join(distDir, "index.html"));
});

app.use((error, _request, response, _next) => {
  const message = error instanceof Error ? error.message : "服务器发生未知错误";
  const duplicate = error?.code === "23505" || /duplicate key|already exists/i.test(message);
  console.error(`[quick-export] ${message}`);
  response.status(duplicate ? 409 : 500).json({ error: duplicate ? "名称已存在，请换一个名称" : message });
});

app.listen(port, "0.0.0.0", () => {
  console.log(`[quick-export] listening on 0.0.0.0:${port}, version ${packageInfo.version}`);
});
