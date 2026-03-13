import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import { createServer as createViteServer } from "vite";
import multer from "multer";
import path from "path";
import fs from "fs";
import { v4 as uuidv4 } from "uuid";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  console.log('Starting server, NODE_ENV:', process.env.NODE_ENV);
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    maxHttpBufferSize: 1e8, // 100MB
    cors: {
      origin: "*",
    },
  });

  const PORT = process.env.PORT || 3000;
  const UPLOAD_DIR = path.join(process.cwd(), "uploads");
  const DATA_DIR = path.join(process.cwd(), "data");

  // Ensure directories exist
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const BRIDGES_FILE = path.join(DATA_DIR, "bridges.json");
  const TEXTS_FILE = path.join(DATA_DIR, "texts.json");
  const CLASSES_FILE = path.join(DATA_DIR, "classes.json");

  // Persistence Helpers
  const saveData = (file: string, data: any) => {
    try {
      fs.writeFileSync(file, JSON.stringify(data, null, 2));
    } catch (err) {
      console.error(`Error saving data to ${file}:`, err);
    }
  };

  const loadData = (file: string, defaultValue: any) => {
    try {
      if (fs.existsSync(file)) {
        return JSON.parse(fs.readFileSync(file, "utf-8"));
      }
    } catch (err) {
      console.error(`Error loading data from ${file}:`, err);
    }
    return defaultValue;
  };

  // Load initial data
  const bridges: Record<string, any[]> = loadData(BRIDGES_FILE, {});
  const bridgeTexts: Record<string, string> = loadData(TEXTS_FILE, {});
  const bridgeClasses: Record<string, any[]> = loadData(CLASSES_FILE, {});
  const shortCodes = new Map<string, string>(); // Map 4-digit code to bridgeId

  // Configure Multer for file storage
  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, UPLOAD_DIR);
    },
    filename: (req, file, cb) => {
      const uniqueName = `${Date.now()}-${uuidv4()}-${file.originalname}`;
      cb(null, uniqueName);
    },
  });

  const upload = multer({ storage });

  app.use(express.json());

  // Allow iframing and cross-origin
  app.use((req, res, next) => {
    res.setHeader("Content-Security-Policy", "frame-ancestors *");
    res.setHeader("X-Frame-Options", "ALLOWALL");
    res.setHeader("Access-Control-Allow-Origin", "*");
    next();
  });

  // API Routes
  app.get("/api/resolve-shortcode/:code", (req, res) => {
    const { code } = req.params;
    const bridgeId = shortCodes.get(code);
    if (bridgeId) {
      res.json({ bridgeId });
    } else {
      res.status(404).json({ error: "Invalid or expired code" });
    }
  });
  app.post("/api/upload/:bridgeId", upload.array("files"), (req, res) => {
    const { bridgeId } = req.params;
    const files = req.files as Express.Multer.File[];

    console.log(`Upload request for bridge: ${bridgeId}, files count: ${files?.length || 0}`);

    if (!files || files.length === 0) {
      return res.status(400).json({ error: "No files uploaded" });
    }

    if (!bridges[bridgeId]) {
      bridges[bridgeId] = [];
    }

    const newFiles = files.map((file) => ({
      id: uuidv4(),
      name: file.originalname,
      size: file.size,
      type: file.mimetype,
      path: file.filename,
      timestamp: Date.now(),
    }));

    bridges[bridgeId].push(...newFiles);
    saveData(BRIDGES_FILE, bridges);

    // Notify all clients in the bridge
    io.to(bridgeId).emit("files-updated", bridges[bridgeId]);

    res.json({ success: true, files: newFiles });
  });

  app.get("/api/files/:bridgeId", (req, res) => {
    const { bridgeId } = req.params;
    res.json(bridges[bridgeId] || []);
  });

  app.delete("/api/files/:bridgeId/:fileId", (req, res) => {
    const { bridgeId, fileId } = req.params;
    if (bridges[bridgeId]) {
      const fileIndex = bridges[bridgeId].findIndex(f => f.id === fileId);
      if (fileIndex !== -1) {
        const file = bridges[bridgeId][fileIndex];
        const filePath = path.join(UPLOAD_DIR, file.path);
        
        // Delete from filesystem
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
        
        // Remove from list
        bridges[bridgeId].splice(fileIndex, 1);
        saveData(BRIDGES_FILE, bridges);
        
        // Notify clients
        io.to(bridgeId).emit("files-updated", bridges[bridgeId]);
        return res.json({ success: true });
      }
    }
    res.status(404).json({ error: "File not found" });
  });

  app.post("/api/files/:bridgeId/delete-multiple", (req, res) => {
    const { bridgeId } = req.params;
    const { fileIds } = req.body;
    
    if (bridges[bridgeId] && Array.isArray(fileIds)) {
      bridges[bridgeId] = bridges[bridgeId].filter(file => {
        if (fileIds.includes(file.id)) {
          const filePath = path.join(UPLOAD_DIR, file.path);
          if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
          }
          return false;
        }
        return true;
      });
      saveData(BRIDGES_FILE, bridges);
      
      io.to(bridgeId).emit("files-updated", bridges[bridgeId]);
      return res.json({ success: true });
    }
    res.status(400).json({ error: "Invalid request" });
  });

  app.get("/api/download/:bridgeId/:fileId", (req, res) => {
    const { bridgeId, fileId } = req.params;
    if (bridges[bridgeId]) {
      const file = bridges[bridgeId].find(f => f.id === fileId);
      if (file) {
        const filePath = path.join(UPLOAD_DIR, file.path);
        if (fs.existsSync(filePath)) {
          return res.download(filePath, file.name);
        }
      }
    }
    res.status(404).send("File not found");
  });

  app.delete("/api/delete/:bridgeId/:fileId", (req, res) => {
    const { bridgeId, fileId } = req.params;
    if (bridges[bridgeId]) {
      const fileIndex = bridges[bridgeId].findIndex(f => f.id === fileId);
      if (fileIndex !== -1) {
        const file = bridges[bridgeId][fileIndex];
        const filePath = path.join(UPLOAD_DIR, file.path);
        
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
        
        bridges[bridgeId].splice(fileIndex, 1);
        saveData(BRIDGES_FILE, bridges);
        io.to(bridgeId).emit("files-updated", bridges[bridgeId]);
        return res.json({ success: true });
      }
    }
    res.status(404).json({ error: "File not found" });
  });

  // Socket.io logic
  io.on("connection", (socket) => {
    const bridgeId = socket.handshake.query.bridgeId as string;
    if (bridgeId) {
      socket.join(bridgeId);
      console.log(`User joined bridge via query: ${bridgeId}`);
      socket.emit("files-updated", bridges[bridgeId] || []);
      socket.emit("text-updated", bridgeTexts[bridgeId] || "");
      socket.emit("classes-updated", bridgeClasses[bridgeId] || []);
    }

    socket.on("join-bridge", (id) => {
      socket.join(id);
      console.log(`User joined bridge via event: ${id}`);
      socket.emit("files-updated", bridges[id] || []);
      socket.emit("text-updated", bridgeTexts[id] || "");
      socket.emit("classes-updated", bridgeClasses[id] || []);
    });

    socket.on("generate-shortcode", (id) => {
      // Generate a random 4-digit code
      const code = Math.floor(1000 + Math.random() * 9000).toString();
      shortCodes.set(code, id);
      socket.emit("shortcode-generated", code);
      console.log(`Shortcode generated: ${code} -> ${id}`);
      
      // Expire code after 5 minutes
      setTimeout(() => {
        shortCodes.delete(code);
        console.log(`Shortcode expired: ${code}`);
      }, 5 * 60 * 1000);
    });

    socket.on("update-text", ({ bridgeId, text }) => {
      bridgeTexts[bridgeId] = text;
      saveData(TEXTS_FILE, bridgeTexts);
      socket.to(bridgeId).emit("text-updated", text);
    });

    socket.on("update-classes", ({ bridgeId, classes }) => {
      bridgeClasses[bridgeId] = classes;
      saveData(CLASSES_FILE, bridgeClasses);
      socket.to(bridgeId).emit("classes-updated", classes);
    });

    socket.on("disconnect", () => {
      console.log("User disconnected");
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);

    app.get("*", async (req, res, next) => {
      const url = req.originalUrl;
      if (url.startsWith('/api') || url.startsWith('/debug') || url.startsWith('/test-html')) {
        return next();
      }
      
      try {
        let template = fs.readFileSync(path.join(__dirname, "index.html"), "utf-8");
        template = await vite.transformIndexHtml(url, template);
        res.status(200).set({ "Content-Type": "text/html" }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    app.use(express.static("dist"));
    app.get("*", (req, res) => {
      res.sendFile(path.join(process.cwd(), "dist", "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log('Server initialization complete');
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
});
