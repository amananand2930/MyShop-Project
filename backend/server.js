
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const connectDB = require("./config/db");
const productRoutes = require("./routes/productRoutes");
const authRoutes = require("./routes/authRoutes");
const orderRoutes = require("./routes/orderRoutes");

const app = express();

// CORS Configuration
app.use(cors({
  origin: [
    "http://localhost:5173",
    "https://myshop-project-1.onrender.com"
  ]
}));

app.use(express.json({
  verify: (req, res, buffer) => {
    // Keep the exact request bytes for Razorpay webhook HMAC verification.
    req.rawBody = Buffer.from(buffer);
  },
}));

// API Routes
app.use("/api/products", productRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/orders", orderRoutes);

// Keep API misses as JSON so browser clients do not mistake an HTML 404 for data.
app.use("/api", (req, res) =>
  res.status(404).json({ message: "API route not found." })
);

// Convert unexpected API errors to a safe JSON response without exposing internals.
app.use("/api", (error, req, res, next) => {
  if (res.headersSent) return next(error);

  console.error("API request failed", {
    code: error.code || "API_REQUEST_FAILED"
  });

  return res.status(error.status || 500).json({
    message: "API request could not be completed."
  });
});

// Home Route
app.get("/", (req, res) => {
  res.send("ShopZone backend is running!");
});

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();

    app.listen(PORT, () => {
      console.log(`ShopZone backend running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Backend start failed:", error.message);
    process.exit(1);
  }
};

startServer();
