import { Router } from "express";
import {
  listUsers,
  listMentors,
  createUser,
  getAvailabilityForUser,
  getOverlappingSlots,
  scheduleMeeting,
  updateMentorMetadata,
  updateUserMetadata,
  recommendMentors,
  syncAllEmbeddings,
  getAvailabilityOverlap,
} from "../controllers/adminController.js";
import { authenticate, requireRole } from "../middleware/auth.js";

export const adminRoutes = Router();

adminRoutes.use(authenticate);
adminRoutes.use(requireRole("ADMIN"));

// User and mentor management
adminRoutes.get("/users", listUsers);
adminRoutes.get("/mentors", listMentors);
adminRoutes.post("/create-user", createUser);
adminRoutes.patch("/mentors/:id/metadata", updateMentorMetadata);
adminRoutes.patch("/users/:id/metadata", updateUserMetadata);

// Availability
adminRoutes.get("/availability/:userId", getAvailabilityForUser);
adminRoutes.get("/availability/:userId/overlap", getOverlappingSlots);
adminRoutes.get("/availability/overlap", getAvailabilityOverlap);

// RAG recommendations
adminRoutes.get("/recommend", recommendMentors);
adminRoutes.post("/embed/sync", syncAllEmbeddings);

// Meetings
adminRoutes.post("/meetings", scheduleMeeting);
