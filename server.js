const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const HOST = "127.0.0.1";
const PORT = process.env.PORT || 3000;
const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const CUSTOMER_DETAILS_FILE = path.join(DATA_DIR, "customer-details.json");
const SESSION_TTL_MS = 1000 * 60 * 60 * 8;
const DEFAULT_ADMIN = {
  id: "rr-default-admin",
  email: "admin@rrglobalexports.com",
  password: "Admin@123",
  name: "RR Global Admin",
  role: "admin"
};

const sessions = new Map();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon"
};

function ensureDataStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(USERS_FILE)) {
    fs.writeFileSync(USERS_FILE, "[]");
  }

  if (!fs.existsSync(CUSTOMER_DETAILS_FILE)) {
    fs.writeFileSync(CUSTOMER_DETAILS_FILE, "[]");
  }

  let users = [];

  try {
    users = JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
  } catch (error) {
    users = [];
  }

  if (!Array.isArray(users) || users.length === 0) {
    const defaultAdmin = {
      id: DEFAULT_ADMIN.id,
      email: DEFAULT_ADMIN.email.toLowerCase(),
      passwordHash: createPasswordHash(DEFAULT_ADMIN.password),
      name: DEFAULT_ADMIN.name,
      role: DEFAULT_ADMIN.role,
      createdAt: new Date().toISOString()
    };

    fs.writeFileSync(USERS_FILE, JSON.stringify([defaultAdmin], null, 2));
  }
}

function createPasswordHash(password, salt = crypto.randomBytes(16).toString("hex")) {
  const derivedKey = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derivedKey}`;
}

function verifyPassword(password, storedHash) {
  const [salt, hash] = storedHash.split(":");
  const passwordHash = crypto.scryptSync(password, salt, 64);
  const storedBuffer = Buffer.from(hash, "hex");

  if (passwordHash.length !== storedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(passwordHash, storedBuffer);
}

function createUserRecord({ email, password, name, role }) {
  return {
    id: crypto.randomUUID(),
    email: email.toLowerCase(),
    passwordHash: createPasswordHash(password),
    name,
    role,
    createdAt: new Date().toISOString()
  };
}

function readUsers() {
  ensureDataStore();
  return JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
}

function writeUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt
  };
}

function readCustomerDetails() {
  ensureDataStore();
  return JSON.parse(fs.readFileSync(CUSTOMER_DETAILS_FILE, "utf8"));
}

function writeCustomerDetails(details) {
  fs.writeFileSync(CUSTOMER_DETAILS_FILE, JSON.stringify(details, null, 2));
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";

  fs.readFile(filePath, (err, content) => {
    if (err) {
      sendJson(res, 404, { ok: false, message: "File not found." });
      return;
    }

    res.writeHead(200, { "Content-Type": contentType });
    res.end(content);
  });
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";

    req.on("data", (chunk) => {
      raw += chunk.toString();

      if (raw.length > 1e6) {
        reject(new Error("Request body too large."));
        req.destroy();
      }
    });

    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(new Error("Invalid JSON payload."));
      }
    });

    req.on("error", reject);
  });
}

function createSession(user) {
  const token = crypto.randomBytes(24).toString("hex");
  sessions.set(token, {
    userId: user.id,
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL_MS
  });
  return token;
}

function getSessionUser(req) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";

  if (!token || !sessions.has(token)) {
    return null;
  }

  const session = sessions.get(token);
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    return null;
  }

  if (session.userId === DEFAULT_ADMIN.id) {
    return {
      token,
      user: {
        id: DEFAULT_ADMIN.id,
        name: DEFAULT_ADMIN.name,
        email: DEFAULT_ADMIN.email,
        role: DEFAULT_ADMIN.role
      }
    };
  }

  const user = readUsers().find((entry) => entry.id === session.userId);
  if (!user) {
    sessions.delete(token);
    return null;
  }

  return {
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    }
  };
}

async function handleApi(req, res, pathname) {
  if (req.method === "POST" && pathname === "/api/customers/register") {
    try {
      const body = await parseBody(req);
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (!name || !email || !password) {
        sendJson(res, 400, { ok: false, message: "Name, email and password are required." });
        return;
      }

      if (password.length < 6) {
        sendJson(res, 400, { ok: false, message: "Password must be at least 6 characters." });
        return;
      }

      const users = readUsers();
      const exists = users.some((entry) => entry.email === email);

      if (exists || email === DEFAULT_ADMIN.email) {
        sendJson(res, 409, { ok: false, message: "This email is already registered." });
        return;
      }

      const customer = createUserRecord({
        email,
        password,
        name,
        role: "customer"
      });

      users.push(customer);
      writeUsers(users);

      sendJson(res, 201, {
        ok: true,
        message: "Customer account created successfully.",
        user: sanitizeUser(customer)
      });
      return;
    } catch (error) {
      sendJson(res, 400, { ok: false, message: error.message });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/customer-details") {
    try {
      const body = await parseBody(req);
      const record = {
        id: crypto.randomUUID(),
        name: String(body.name || "").trim(),
        email: String(body.email || "").trim().toLowerCase(),
        phone: String(body.phone || "").trim(),
        company: String(body.company || "").trim(),
        country: String(body.country || "").trim(),
        productInterest: String(body.productInterest || "").trim(),
        message: String(body.message || "").trim(),
        createdAt: new Date().toISOString()
      };

      if (!record.name || !record.email || !record.phone) {
        sendJson(res, 400, { ok: false, message: "Name, email and phone are required." });
        return;
      }

      const details = readCustomerDetails();
      details.push(record);
      writeCustomerDetails(details);

      sendJson(res, 201, {
        ok: true,
        message: "Customer details saved successfully."
      });
      return;
    } catch (error) {
      sendJson(res, 400, { ok: false, message: error.message });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/login") {
    try {
      const body = await parseBody(req);
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (!email || !password) {
        sendJson(res, 400, { ok: false, message: "Email and password are required." });
        return;
      }

      const users = readUsers();
      const user = users.find((entry) => entry.email === email);

      if (email === DEFAULT_ADMIN.email && password === DEFAULT_ADMIN.password) {
        const fallbackAdmin = {
          id: DEFAULT_ADMIN.id,
          email: DEFAULT_ADMIN.email,
          name: DEFAULT_ADMIN.name,
          role: DEFAULT_ADMIN.role
        };

        const token = createSession(fallbackAdmin);
        sendJson(res, 200, {
          ok: true,
          message: "Login successful.",
          token,
          user: {
            name: fallbackAdmin.name,
            email: fallbackAdmin.email,
            role: fallbackAdmin.role
          }
        });
        return;
      }

      if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
        sendJson(res, 401, { ok: false, message: "Invalid email or password." });
        return;
      }

      const token = createSession(user);
      sendJson(res, 200, {
        ok: true,
        message: "Login successful.",
        token,
        user: {
          name: user.name,
          email: user.email,
          role: user.role
        }
      });
      return;
    } catch (error) {
      sendJson(res, 400, { ok: false, message: error.message });
      return;
    }
  }

  if (req.method === "GET" && pathname === "/api/me") {
    const session = getSessionUser(req);

    if (!session) {
      sendJson(res, 401, { ok: false, message: "Unauthorized." });
      return;
    }

    sendJson(res, 200, { ok: true, user: session.user });
    return;
  }

  if (req.method === "POST" && pathname === "/api/logout") {
    const session = getSessionUser(req);

    if (session) {
      sessions.delete(session.token);
    }

    sendJson(res, 200, { ok: true, message: "Logged out." });
    return;
  }

  if (req.method === "GET" && pathname === "/api/admin/customers") {
    const session = getSessionUser(req);

    if (!session || session.user.role !== "admin") {
      sendJson(res, 403, { ok: false, message: "Admin access required." });
      return;
    }

    const customers = readCustomerDetails()
      .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt));

    sendJson(res, 200, { ok: true, customers });
    return;
  }

  sendJson(res, 404, { ok: false, message: "API route not found." });
}

function getSafeFilePath(pathname) {
  const requestedPath = pathname === "/" ? "/index.html" : pathname;
  const decodedPath = decodeURIComponent(requestedPath);
  const normalizedPath = path.normalize(decodedPath).replace(/^(\.\.[/\\])+/, "");
  const resolvedPath = path.join(ROOT_DIR, normalizedPath);

  if (!resolvedPath.startsWith(ROOT_DIR)) {
    return null;
  }

  return resolvedPath;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;

  if (pathname.startsWith("/api/")) {
    await handleApi(req, res, pathname);
    return;
  }

  const filePath = getSafeFilePath(pathname);
  if (!filePath) {
    sendJson(res, 403, { ok: false, message: "Access denied." });
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err) {
      sendJson(res, 404, { ok: false, message: "Page not found." });
      return;
    }

    if (stats.isDirectory()) {
      sendFile(res, path.join(filePath, "index.html"));
      return;
    }

    sendFile(res, filePath);
  });
});

ensureDataStore();

server.listen(PORT, HOST, () => {
  console.log(`RR Global Exports server running at http://${HOST}:${PORT}`);
  console.log("Default admin login: admin@rrglobalexports.com / Admin@123");
});
