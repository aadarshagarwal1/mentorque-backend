import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { authenticate, requireRole } from "../middleware/auth.js";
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

export const adminRoutes = Router();

adminRoutes.use(authenticate);
adminRoutes.use(requireRole("ADMIN"));

/**
 * ADMIN: Get all requests (with filters)
 * GET /api/admin/requests?status=PENDING
 */
adminRoutes.get("/requests", async (req, res, next) => {
  try {
    const { status, callType } = req.query;
    console.log("[admin/requests] Query params:", req.query, "User:", req.userId);

    const where = {};
    if (status) where.status = status;
    if (callType) where.callType = callType;

    console.log("[admin/requests] Where clause:", where);

    const requests = await prisma.mentoringRequest.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            tags: true,
            description: true,
          },
        },
        meeting: {
          select: {
            id: true,
            startTime: true,
            endTime: true,
            meetLink: true,
            mentor: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    console.log("[admin/requests] Found requests:", requests.length);
    res.json(requests);
  } catch (e) {
    console.error("[admin/requests] Error:", e.message);
    // If table doesn't exist yet, return empty array
    if (e.message.includes("does not exist") || e.message.includes("relation")) {
      return res.json([]);
    }
    next(e);
  }
});

/**
 * ADMIN: Get single request details
 * GET /api/admin/requests/:id
 */
adminRoutes.get("/requests/:id", async (req, res, next) => {
  try {
    const requestId = req.params.id;

    const request = await prisma.mentoringRequest.findUnique({
      where: { id: requestId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            tags: true,
            description: true,
          },
        },
        meeting: {
          select: {
            id: true,
            startTime: true,
            endTime: true,
            meetLink: true,
            mentor: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
      },
    });

    if (!request) {
      return res.status(404).json({ error: "Request not found" });
    }

    res.json(request);
  } catch (e) {
    console.error("[admin/requests/:id] Error:", e.message);
    next(e);
  }
});

/**
 * ADMIN: Fulfill request (link meeting to request)
 * POST /api/admin/requests/:id/fulfill
 */
adminRoutes.post("/requests/:id/fulfill", async (req, res, next) => {
  try {
    const requestId = req.params.id;
    const { meetingId } = req.body;

    if (!meetingId) {
      return res.status(400).json({ error: "meetingId is required" });
    }

    const request = await prisma.mentoringRequest.update({
      where: { id: requestId },
      data: {
        meetingId,
        status: "SCHEDULED",
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            tags: true,
            description: true,
          },
        },
        meeting: {
          select: {
            id: true,
            startTime: true,
            endTime: true,
            meetLink: true,
            mentor: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
      },
    });

    res.json(request);
  } catch (e) {
    console.error("[admin/requests/:id/fulfill] Error:", e.message);
    next(e);
  }
});

/**
 * ADMIN: Update request status
 * PATCH /api/admin/requests/:id/status
 */
adminRoutes.patch("/requests/:id/status", async (req, res, next) => {
  try {
    const requestId = req.params.id;
    const { status } = req.body;

    if (!status) {
      return res.status(400).json({ error: "status is required" });
    }

    const validStatuses = ["PENDING", "MATCHED", "SCHEDULED", "COMPLETED", "CANCELLED"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }

    const request = await prisma.mentoringRequest.update({
      where: { id: requestId },
      data: { status },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            tags: true,
            description: true,
          },
        },
        meeting: {
          select: {
            id: true,
            startTime: true,
            endTime: true,
            meetLink: true,
            mentor: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
      },
    });

    res.json(request);
  } catch (e) {
    console.error("[admin/requests/:id/status] Error:", e.message);
    next(e);
  }
});

// User and mentor management
adminRoutes.get("/users", listUsers);
adminRoutes.get("/mentors", listMentors);
adminRoutes.post("/create-user", createUser);
adminRoutes.patch("/mentors/:id/metadata", updateMentorMetadata);
adminRoutes.patch("/users/:id/metadata", updateUserMetadata);

// Availability
adminRoutes.get("/availability/overlap", getAvailabilityOverlap);
adminRoutes.get("/availability/:userId", getAvailabilityForUser);
adminRoutes.get("/availability/:userId/overlap", getOverlappingSlots);

// RAG recommendations
adminRoutes.get("/recommend", recommendMentors);
adminRoutes.post("/embed/sync", syncAllEmbeddings);

// Meetings
adminRoutes.post("/meetings", scheduleMeeting);
