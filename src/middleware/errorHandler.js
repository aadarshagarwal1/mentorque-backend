export function errorHandler(err, _req, res, _next) {
  console.error("[errorHandler]", err.name, err.message);
  
  // Database connection errors
  if (err.name === "PrismaClientInitializationError" || 
      (err.message && err.message.includes("Can't reach database server"))) {
    return res.status(503).json({ 
      error: "Database temporarily unavailable",
      message: "Please try again in a moment"
    });
  }
  
  const status = err.statusCode || 500;
  const message = err.message || "Internal server error";
  res.status(status).json({ error: message });
}
