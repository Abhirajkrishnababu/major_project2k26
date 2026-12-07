// purpose: Loads environment variables (from .env)
//Imports all dependencies (libraries + your own code)
//Connects to MongoDB — before accepting any request
//Wires up middleware — code that runs on every request
//Mounts routes — where URLs map to your controllers
//Starts listening on a port

import express from "express"
import "dotenv/config"
import mongoose from "mongoose"
import cors from "cors" //tells the vite frontend (localhost:5173 talk to the backend (localhost:3000)) without it the browser
//blocks the requests

import cookieParser from "cookie-parser" //parses Cookie header into req.cookies. You need this so req.cookies.token works in authMiddleware
import morgan from "morgan" //Request logger. Prints POST /api/auth/login 200 45ms to your terminal. Dev convenience only.
import path from "node:path"
import { fileURLToPath } from "node:url"
import { connectToDatabase } from "./config/db.js"  //connects mongoose to mongo
import authRouter from "./routes/authRoutes.js"
import projectRouter from "./routes/projectRoutes.js"

const app = express() //creates an express application. uses methods like .get(), .post() .listen()
const isProduction = process.env.NODE_ENV === "production"
const clientDistPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../client/dist")

// Start the API even before local setup is complete so /api/health remains useful.
// Database-backed routes become available after MONGODB_URI is configured.
const mongoUri = process.env.MONGODB_URI?.trim();
if (mongoUri && !mongoUri.startsWith("replace-with-")) {
  try {
    await connectToDatabase()
  } catch (err) {
    console.error(`[Database] Connection failed: ${err.message}`)
  }
} else {
  console.warn("[Database] MONGODB_URI is missing; database-backed routes are unavailable.")
}

// CORS — safe default + multi-origin support
const origins = (process.env.ORIGINS || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())  //trims white space
  .filter(Boolean)   //removes empty strings

app.use(cors({ origin: origins, credentials: true })) //credentials: true is required for cookies to be sent cross-origin.
// auth is 100% cookie based.

//Middleware = functions that run in order between the request and your route handler.
app.use(express.json({ limit: "5mb" })) // reads the request's body if it is json and puts it in req.body
app.use(express.urlencoded({ extended: true, limit: "5mb" })) // same as above but for form-encoded bodies
// (Content-Type: application/x-www-form-urlencoded)

//Reads the Cookie header, parses it, and puts it on req.cookies. So a cookie named token becomes req.cookies.token. 
// Without this, authMiddleware would always see req.cookies = {} and reject every request.
app.use(cookieParser())

// Request logging in dev only. Condidtional middleware: only runs in dev
if (process.env.NODE_ENV !== "production") {
  app.use(morgan("dev"))  //morgan("dev") prints colorized one line logs
}

// In production, serve the built React app from the same origin as the API.
// This keeps the httpOnly login cookie working without cross-site cookie settings.
if (isProduction) {
  app.use(express.static(clientDistPath, { index: false }))
}

// Routes
app.get("/", (_req, res) => {
  if (isProduction) return res.sendFile(path.join(clientDistPath, "index.html"))
  res.send("server is live")
})
app.get("/api/health", (_req, res) => {
  const aiProvider = (process.env.AI_PROVIDER || "coarena").trim().toLowerCase()
  const aiConfigured = aiProvider === "coarena"
    ? Boolean(process.env.COARENA_API_KEY?.trim() && !process.env.COARENA_API_KEY.trim().startsWith("replace-with-"))
    : aiProvider === "gemini" && Boolean(process.env.GEMINI_API_KEY?.trim() && !process.env.GEMINI_API_KEY.trim().startsWith("replace-with-"))
  res.json({
    status: "ok",
    service: "SiteCraft AI API",
    databaseConnected: mongoose.connection.readyState === 1,
    aiProvider,
    aiModel: aiProvider === "coarena" ? (process.env.COARENA_MODEL || "deepseek-v4-1-flash-1017") : (process.env.GEMINI_MODEL || "gemini-3.7-flash"),
    aiConfigured,
  })
})
app.use("/api/auth", authRouter)
app.use("/api/projects", projectRouter)

// 404 for unknown routes. Catch all middleware with no path
app.use((req, res) => {
  // React Router needs the app shell for direct visits to routes such as /builder/:id.
  if (isProduction && req.method === "GET" && !req.path.startsWith("/api/")) {
    return res.sendFile(path.join(clientDistPath, "index.html"))
  }
  res.status(404).json({ error: "Not found" }) //JSON because the frontend uses axios with JSON parsing.
})

// Centralized error handler
app.use((err, _req, res, _next) => {
  console.error(`[Error] ${err.message}`)
  const status = err.status || err.statusCode || 500
  const isProd = process.env.NODE_ENV === "production"
  res.status(status).json({
    //In production, if it is 500 status error, don't leak the message it might contain sensitive info
    error: status === 500 && isProd ? "Internal server error" : err.message,
  })
})

const port = process.env.PORT || 3000
app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`)
})
