import express from "express";
import { authenticate } from "../middleware/auth.js";
import { updateMyProfile, getMyProfile } from "../controllers/userController.js";

export const userRoutes = express.Router();

// All user routes require authentication
userRoutes.use(authenticate);

// Profile management
userRoutes.get("/me", getMyProfile);
userRoutes.patch("/me/profile", updateMyProfile);
